"""Güvenlik korumalarının gerçek kayıt ve token akışı üzerinden birlikte testi."""
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from .models import Content, CustomUser, Subtopic, Unit, UserBadge, UserProgress
from .surveys import SURVEY_CONTRACT


class SecurityLifecycleTests(TestCase):
    password = 'IntegratedJourney!739x'

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.unit = Unit.objects.create(title='Integration', target_grade='HIGH', badge_name='Finished')
        topic = Subtopic.objects.create(unit=self.unit, title='Topic')
        self.video = Content.objects.create(subtopic=topic, title='Video', content_type='VIDEO', order=1)
        self.game = Content.objects.create(
            subtopic=topic, title='Detective', content_type='GAME', game_code='financial_detective', order=2,
        )

    def post(self, client, path, payload, expected=200):
        response = client.post(path, payload, format='json')
        self.assertEqual(response.status_code, expected, response.content)
        return response.json()

    def register(self, email, role='STUDENT'):
        client = APIClient()
        self.post(client, '/api/register/', {
            'email': email, 'password': self.password, 'role': role, 'grade_level': 'HIGH',
            'is_staff': True, 'is_superuser': True,
        }, 201)
        token = self.post(client, '/api/login/', {'username': email, 'password': self.password})['token']
        client.credentials(HTTP_AUTHORIZATION=f'Token {token}')
        user = CustomUser.objects.get(username=email)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        return client, user

    def survey(self, client, kind):
        for question, options in SURVEY_CONTRACT[kind].items():
            self.post(client, f'/api/survey/{kind}/answer/', {
                'question_id': question, 'selected_option': options[0],
            })
        return self.post(client, f'/api/survey/{kind}/complete/', {})

    def test_registration_training_surveys_teacher_and_admin_reset_work_together(self):
        student, user = self.register('journey@example.test')
        teacher, _ = self.register('teacher@example.test', 'TEACHER')
        other_teacher, _ = self.register('other.teacher@example.test', 'TEACHER')
        self.assertEqual(student.get('/api/users/').status_code, 403)
        self.post(teacher, '/api/progress/', {'content_id': self.video.id}, 403)
        self.post(teacher, '/api/survey/pre_survey/answer/', {'question_id': 'q1', 'selected_option': 'A'}, 403)
        self.post(teacher, '/api/classrooms/', {'name': 'Integration class', 'grade_level': 'HIGH'}, 201)
        classroom_id = teacher.get('/api/classrooms/').json()[0]['id']
        self.post(teacher, f'/api/classrooms/{classroom_id}/add_student/', {'student_code': user.student_code})
        self.assertEqual(other_teacher.get(f'/api/student/{user.pk}/detail/').status_code, 404)

        self.post(student, '/api/survey/post_survey/complete/', {}, 403)
        self.survey(student, 'pre_survey')
        self.post(student, '/api/progress/', {'content_id': self.game.id, 'score': 260}, 403)
        self.post(student, '/api/progress/', {'content_id': self.video.id})
        self.post(student, '/api/progress/', {'content_id': self.game.id, 'score': 999999}, 400)
        self.assertFalse(UserProgress.objects.filter(student=user, content=self.game).exists())
        self.post(student, '/api/survey/post_survey/complete/', {}, 403)
        self.post(student, '/api/progress/', {'content_id': self.game.id, 'score': 260})
        replay = self.post(student, '/api/progress/', {'content_id': self.game.id, 'score': 0})
        self.assertEqual((replay['score'], replay['play_count']), (260, 2))
        self.assertEqual(UserBadge.objects.filter(student=user, unit=self.unit).count(), 1)
        self.assertEqual(student.get('/api/me/').json()['user']['completed_count'], 2)
        self.assertEqual(teacher.get(f'/api/student/{user.pk}/detail/').json()['progress_percent'], 100)

        self.survey(student, 'post_survey')
        user.refresh_from_db()
        completed_at = user.program_completed_at
        self.assertIsNotNone(completed_at)
        self.post(student, '/api/survey/post_survey/complete/', {})
        self.post(student, '/api/survey/post_survey/answer/', {'question_id': 'q1', 'selected_option': 'B'}, 409)
        user.refresh_from_db()
        self.assertEqual(user.program_completed_at, completed_at)
        self.post(student, '/api/survey/post_survey/reset/', {'student_id': user.pk}, 403)

        admin_user = CustomUser.objects.create_user(username='integration_admin', password=self.password, role='ADMIN')
        admin = APIClient()
        token = self.post(admin, '/api/login/', {'username': admin_user.username, 'password': self.password})['token']
        admin.credentials(HTTP_AUTHORIZATION=f'Token {token}')
        self.post(admin, '/api/survey/pre_survey/reset/', {'student_id': user.pk}, 409)
        self.post(admin, '/api/survey/post_survey/reset/', {'student_id': user.pk})
        user.refresh_from_db()
        self.assertIsNone(user.program_completed_at)
        self.assertTrue(student.get('/api/survey/post_survey/status/').json()['can_answer'])
        self.post(admin, '/api/survey/pre_survey/reset/', {'student_id': user.pk})
        self.assertFalse(student.get('/api/survey/post_survey/status/').json()['can_answer'])
        self.assertEqual(UserProgress.objects.filter(student=user).count(), 2)

    def test_original_exploits_remain_rejected_after_registration_and_login(self):
        anonymous = APIClient(enforce_csrf_checks=True)
        self.assertEqual(anonymous.post('/register/', {'role': 'ADMIN'}).status_code, 404)
        self.post(anonymous, '/api/register/', {'email': 'weak@example.test', 'password': '1'}, 400)
        self.post(anonymous, '/api/register/', {
            'email': 'admin@example.test', 'password': self.password, 'role': 'ADMIN',
        }, 400)
        self.assertFalse(CustomUser.objects.exists())
        student, user = self.register('attacks@example.test')
        foreign_unit = Unit.objects.create(title='Other grade', target_grade='PRIMARY', badge_name='Other')
        topic = Subtopic.objects.create(unit=foreign_unit, title='Other')
        foreign_content = Content.objects.create(subtopic=topic, title='Other', content_type='GAME', game_code='risk_hunter')
        self.post(student, '/api/progress/', {'content_id': foreign_content.id, 'score': 999999}, 403)
        for index in range(12):
            self.post(student, '/api/survey/post_survey/answer/', {
                'question_id': f'fake{index}', 'selected_option': 'Z',
            }, 400)
        self.post(student, '/api/survey/post_survey/complete/', {}, 403)
        user.refresh_from_db()
        self.assertIsNone(user.program_completed_at)
        self.assertFalse(user.survey_responses.exists())
        self.assertFalse(UserProgress.objects.filter(student=user).exists())
        self.assertFalse(UserBadge.objects.filter(student=user).exists())
