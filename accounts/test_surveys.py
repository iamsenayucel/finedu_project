"""Ön/son anket ve program tamamlama — sunucu tarafı doğrulama regresyon testleri.

Kurallar accounts/surveys.py'de; bu dosya hem API'yi hem de Django admin
sıfırlamasını uçtan uca doğrular. Testler yerel test veritabanında çalışır,
hiçbir dış servise dokunmaz.
"""

import re
from pathlib import Path
from unittest.mock import patch

from django.test import Client, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from . import surveys as survey_rules
from .models import Content, CustomUser, Subtopic, SurveyResponse, SurveyStatus, Unit, UserProgress


def make_user(role, **kwargs):
    kwargs.setdefault('password', 'testpass123')
    return CustomUser.objects.create_user(role=role, **kwargs)


def _parse_frontend_survey_contract():
    """surveyQuestions.ts'ten {survey_type: {question_id: (option keys...)}} çıkarır."""
    path = Path(__file__).resolve().parent.parent / 'arayuz' / 'src' / 'app' / 'data' / 'surveyQuestions.ts'
    source = path.read_text(encoding='utf-8')

    def block(const_name):
        start = source.index(f'export const {const_name}: SurveyQuestion[] = [')
        end = source.index('\n];', start)
        return source[start:end]

    def parse(text):
        result = {}
        # Her soru nesnesi `id: "qN"` ile başlar; bir sonraki id'ye kadar olan
        # kısımdaki `key: "X"` değerleri o sorunun seçenekleridir.
        for chunk in re.split(r'\bid:\s*"', text)[1:]:
            qid = chunk.split('"', 1)[0]
            if qid in result:
                raise AssertionError(f'{qid} iki kez tanımlanmış')
            result[qid] = tuple(re.findall(r'\bkey:\s*"([^"]+)"', chunk))
        return result

    return {
        'pre_survey': parse(block('PRE_SURVEY_QUESTIONS')),
        'post_survey': parse(block('POST_SURVEY_QUESTIONS')),
    }


class SurveyContractConsistencyTests(TestCase):
    """Frontend (surveyQuestions.ts) ile backend (SURVEY_CONTRACT) arasında
    soru kimliği / seçenek anahtarı uyumu. Biri değişip diğeri
    güncellenmezse bu test kırılır."""

    def test_frontend_and_backend_contracts_match_exactly(self):
        frontend = _parse_frontend_survey_contract()
        backend = {
            st: {q: tuple(opts) for q, opts in qs.items()}
            for st, qs in survey_rules.SURVEY_CONTRACT.items()
        }
        self.assertEqual(set(frontend), set(backend))
        for survey_type in backend:
            self.assertEqual(
                frontend[survey_type], backend[survey_type],
                f'{survey_type}: frontend ve backend anket sözleşmesi uyuşmuyor.',
            )

    def test_contract_is_not_trivially_empty(self):
        for survey_type, questions in survey_rules.SURVEY_CONTRACT.items():
            self.assertEqual(len(questions), 12, survey_type)
            for qid, options in questions.items():
                self.assertGreaterEqual(len(options), 2, f'{survey_type}.{qid}')

    def test_survey_types_match_model_choices(self):
        model_types = {c[0] for c in SurveyResponse.SURVEY_TYPE_CHOICES}
        self.assertEqual(set(survey_rules.SURVEY_CONTRACT), model_types)


class SurveyFixtureMixin:
    """HIGH seviyesinde 2 zorunlu içerik + MIDDLE seviyesinde 2 içerik."""

    def setUp(self):
        self.student = make_user('STUDENT', username='survey_student', grade_level='HIGH')
        self.client = self._client_for(self.student)

        high_unit = Unit.objects.create(title='High Unit', target_grade='HIGH', badge_name='High Badge')
        high_sub = Subtopic.objects.create(unit=high_unit, title='High Sub')
        self.high_contents = [
            Content.objects.create(subtopic=high_sub, title=f'High {i}', content_type='VIDEO', order=i)
            for i in range(2)
        ]
        middle_unit = Unit.objects.create(title='Middle Unit', target_grade='MIDDLE', badge_name='Middle Badge')
        middle_sub = Subtopic.objects.create(unit=middle_unit, title='Middle Sub')
        self.middle_contents = [
            Content.objects.create(subtopic=middle_sub, title=f'Middle {i}', content_type='VIDEO', order=i)
            for i in range(2)
        ]

    @staticmethod
    def _client_for(user):
        client = APIClient()
        client.force_authenticate(user=user)
        return client

    def answer(self, survey_type, question_id, option, client=None):
        return (client or self.client).post(
            f'/api/survey/{survey_type}/answer/',
            {'question_id': question_id, 'selected_option': option},
            format='json',
        )

    def complete(self, survey_type, client=None):
        return (client or self.client).post(f'/api/survey/{survey_type}/complete/', format='json')

    def status_of(self, survey_type, client=None):
        return (client or self.client).get(f'/api/survey/{survey_type}/status/')

    def answer_all(self, survey_type, client=None):
        for qid, options in survey_rules.SURVEY_CONTRACT[survey_type].items():
            res = self.answer(survey_type, qid, options[0], client=client)
            self.assertEqual(res.status_code, 200, res.content)

    def finish_pre_survey(self, student=None):
        client = self._client_for(student) if student else self.client
        self.answer_all('pre_survey', client=client)
        res = self.complete('pre_survey', client=client)
        self.assertEqual(res.status_code, 200, res.content)

    def finish_training(self, contents=None, student=None):
        for content in (self.high_contents if contents is None else contents):
            UserProgress.objects.update_or_create(
                student=student or self.student, content=content, defaults={'is_completed': True}
            )

    def complete_program(self, student=None, client=None):
        student = student or self.student
        client = client or (self.client if student == self.student else self._client_for(student))
        self.answer_all('pre_survey', client=client)
        self.assertEqual(self.complete('pre_survey', client=client).status_code, 200)
        self.finish_training(student=student)
        self.answer_all('post_survey', client=client)
        self.assertEqual(self.complete('post_survey', client=client).status_code, 200)
        student.refresh_from_db()
        self.assertIsNotNone(student.program_completed_at)

    def snapshot(self, student=None):
        """Bir öğrencinin anket/tamamlama durumunun karşılaştırılabilir görüntüsü."""
        student = student or self.student
        student.refresh_from_db()
        return (
            sorted(SurveyResponse.objects.filter(student=student).values_list(
                'survey_type', 'question_id', 'selected_option')),
            sorted(SurveyStatus.objects.filter(student=student).values_list(
                'survey_type', 'is_completed', 'completed_at')),
            student.program_completed_at,
        )


class SurveyWriteAuthorizationTests(SurveyFixtureMixin, TestCase):

    def test_anonymous_writes_are_rejected(self):
        anon = APIClient()
        for survey_type in ('pre_survey', 'post_survey'):
            self.assertEqual(self.answer(survey_type, 'q1', 'A', client=anon).status_code, 401)
            self.assertEqual(self.complete(survey_type, client=anon).status_code, 401)
        self.assertFalse(SurveyResponse.objects.exists())
        self.assertFalse(SurveyStatus.objects.exists())

    def test_teacher_and_admin_cannot_answer_or_complete(self):
        for role in ('TEACHER', 'ADMIN'):
            user = make_user(role, username=f'survey_{role.lower()}')
            client = self._client_for(user)
            for survey_type in ('pre_survey', 'post_survey'):
                self.assertEqual(self.answer(survey_type, 'q1', 'A', client=client).status_code, 403)
                self.assertEqual(self.complete(survey_type, client=client).status_code, 403)
            self.assertFalse(SurveyResponse.objects.filter(student=user).exists())
            self.assertFalse(SurveyStatus.objects.filter(student=user).exists())
            user.refresh_from_db()
            self.assertIsNone(user.program_completed_at)

    def test_non_student_status_reports_cannot_answer(self):
        teacher = make_user('TEACHER', username='survey_status_teacher')
        data = self.status_of('pre_survey', client=self._client_for(teacher)).json()
        self.assertFalse(data['can_answer'])
        self.assertEqual(data['blocked_reason'], 'not_student')

    def test_student_only_touches_own_records(self):
        other = make_user('STUDENT', username='survey_other', grade_level='HIGH')
        SurveyResponse.objects.create(student=other, survey_type='pre_survey', question_id='q1', selected_option='B')
        before = self.snapshot(other)
        # İstek gövdesine başka öğrencinin kimliğini koymak etkisizdir.
        res = self.client.post('/api/survey/pre_survey/answer/', {
            'question_id': 'q1', 'selected_option': 'A', 'student': other.pk, 'student_id': other.pk,
        }, format='json')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(before, self.snapshot(other))
        self.assertEqual(SurveyResponse.objects.get(student=self.student, question_id='q1').selected_option, 'A')

        # Öğrenci başkasının (ya da kendi) anketini sıfırlayamaz.
        self.assertEqual(
            self.client.post('/api/survey/pre_survey/reset/', {'student_id': other.pk}, format='json').status_code,
            403,
        )
        self.assertEqual(before, self.snapshot(other))


class SurveyAnswerValidationTests(SurveyFixtureMixin, TestCase):

    def assert_rejected(self, payload, survey_type='pre_survey', status=400):
        before = self.snapshot()
        res = self.client.post(f'/api/survey/{survey_type}/answer/', payload, format='json')
        self.assertEqual(res.status_code, status, f'{payload!r} -> {res.status_code} {res.content!r}')
        self.assertIn('error', res.json())
        self.assertEqual(before, self.snapshot(), f'{payload!r} reddedildi ama durum değişti')
        return res

    def test_undefined_question_is_rejected(self):
        for qid in ('q13', 'q0', 'Q1', 'q1 ', 'x', ''):
            res = self.assert_rejected({'question_id': qid, 'selected_option': 'A'})
            self.assertEqual(res.json()['code'], 'invalid_answer')

    def test_option_not_belonging_to_question_is_rejected(self):
        # pre q1 yalnızca A-C; D başka sorularda (q2/q12) var ama q1'e ait değil.
        self.assert_rejected({'question_id': 'q1', 'selected_option': 'D'})
        for opt in ('a', 'E', ' A', 'A ', 'AB', ''):
            self.assert_rejected({'question_id': 'q2', 'selected_option': opt})

    def test_post_survey_option_d_is_rejected(self):
        # Ön ankette q2/q12 D seçeneğine sahip; son ankette hiçbir soruda D yok.
        self.finish_pre_survey()
        self.finish_training()
        for qid in ('q2', 'q12'):
            self.assert_rejected({'question_id': qid, 'selected_option': 'D'}, survey_type='post_survey')

    def test_wrong_types_are_rejected(self):
        for payload in (
            {'question_id': 1, 'selected_option': 'A'},
            {'question_id': 'q1', 'selected_option': 1},
            {'question_id': True, 'selected_option': 'A'},
            {'question_id': 'q1', 'selected_option': ['A']},
            {'question_id': {'id': 'q1'}, 'selected_option': 'A'},
            {'question_id': None, 'selected_option': 'A'},
            {'question_id': 'q1', 'selected_option': None},
        ):
            self.assert_rejected(payload)

    def test_missing_fields_are_rejected(self):
        self.assert_rejected({})
        self.assert_rejected({'question_id': 'q1'})
        self.assert_rejected({'selected_option': 'A'})

    def test_non_object_body_is_rejected(self):
        for body in (['q1', 'A'], 'q1=A', 5):
            self.assert_rejected(body)

    def test_invalid_survey_type_is_rejected(self):
        res = self.assert_rejected({'question_id': 'q1', 'selected_option': 'A'}, survey_type='mid_survey')
        self.assertEqual(res.json()['code'], 'invalid_survey_type')
        self.assertEqual(self.complete('mid_survey').status_code, 400)
        self.assertEqual(self.status_of('mid_survey').status_code, 400)

    def test_service_layer_rejects_invalid_answer_even_without_serializer(self):
        with self.assertRaises(survey_rules.SurveyRuleError):
            survey_rules.save_answer(self.student, 'pre_survey', 'q99', 'A')
        self.assertFalse(SurveyResponse.objects.exists())

    def test_valid_answer_is_saved_and_can_be_changed_before_completion(self):
        self.assertEqual(self.answer('pre_survey', 'q2', 'D').status_code, 200)
        self.assertEqual(self.answer('pre_survey', 'q2', 'B').status_code, 200)
        self.assertEqual(
            SurveyResponse.objects.get(student=self.student, survey_type='pre_survey', question_id='q2').selected_option,
            'B',
        )
        status = SurveyStatus.objects.get(student=self.student, survey_type='pre_survey')
        self.assertFalse(status.is_completed)


class SurveyCompletionRuleTests(SurveyFixtureMixin, TestCase):

    def test_cannot_complete_with_missing_answers(self):
        for qid in list(survey_rules.SURVEY_CONTRACT['pre_survey'])[:11]:
            self.answer('pre_survey', qid, 'A')
        before = self.snapshot()
        res = self.complete('pre_survey')
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()['code'], 'survey_incomplete')
        self.assertEqual(res.json()['missing_questions'], ['q12'])
        self.assertEqual(before, self.snapshot())

    def test_cannot_complete_with_no_answers_and_no_status_is_created(self):
        res = self.complete('pre_survey')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(SurveyStatus.objects.filter(student=self.student).exists())

    def test_twelve_fabricated_records_do_not_complete_pre_survey(self):
        # Bildirilen açık: 12 uydurma soru + geçersiz seçenek ile tamamlanabiliyordu.
        for i in range(12):
            SurveyResponse.objects.create(
                student=self.student, survey_type='pre_survey', question_id=f'fake{i}', selected_option='Z'
            )
        before = self.snapshot()
        res = self.complete('pre_survey')
        self.assertEqual(res.status_code, 400)
        self.assertEqual(len(res.json()['missing_questions']), 12)
        # Eski kayıtlar silinmez / dönüştürülmez; durum da değişmez.
        self.assertEqual(before, self.snapshot())

    def test_legacy_invalid_option_does_not_satisfy_completion(self):
        self.answer_all('pre_survey')
        # Eski bir kayıt: q1 için geçersiz seçenek (doğrudan DB'ye yazılmış).
        SurveyResponse.objects.filter(student=self.student, survey_type='pre_survey', question_id='q1') \
            .update(selected_option='Z')
        res = self.complete('pre_survey')
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()['missing_questions'], ['q1'])
        # Status ucu geçersiz kaydı cevaplanmış gibi göstermez ama silmez de.
        self.assertNotIn('q1', self.status_of('pre_survey').json()['answers'])
        self.assertEqual(
            SurveyResponse.objects.get(student=self.student, survey_type='pre_survey', question_id='q1').selected_option,
            'Z',
        )
        # Geçerli bir cevapla üzerine yazılınca tamamlanabilir.
        self.assertEqual(self.answer('pre_survey', 'q1', 'C').status_code, 200)
        self.assertEqual(self.complete('pre_survey').status_code, 200)

    def test_valid_pre_survey_completion_does_not_set_program_completed_at(self):
        self.answer_all('pre_survey')
        res = self.complete('pre_survey')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['status'], 'completed')
        self.assertTrue(survey_rules.is_survey_completed(self.student, 'pre_survey'))
        self.student.refresh_from_db()
        self.assertIsNone(self.student.program_completed_at)

    def test_completed_survey_answers_cannot_be_changed(self):
        self.finish_pre_survey()
        before = self.snapshot()
        for qid, opt in (('q1', 'B'), ('q1', 'A'), ('q2', 'D')):
            res = self.answer('pre_survey', qid, opt)
            self.assertEqual(res.status_code, 409)
            self.assertEqual(res.json()['code'], 'survey_already_completed')
        self.assertEqual(before, self.snapshot())

    def test_repeated_pre_completion_keeps_original_date(self):
        self.finish_pre_survey()
        before = self.snapshot()
        res = self.complete('pre_survey')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['status'], 'already_completed')
        self.assertEqual(before, self.snapshot())


class PostSurveyGateTests(SurveyFixtureMixin, TestCase):

    def assert_post_blocked(self, code, student=None):
        client = self._client_for(student) if student else self.client
        student = student or self.student
        before = self.snapshot(student)
        res = self.answer('post_survey', 'q1', 'A', client=client)
        self.assertEqual(res.status_code, 403, res.content)
        self.assertEqual(res.json()['code'], code)
        res = self.complete('post_survey', client=client)
        self.assertEqual(res.status_code, 403, res.content)
        self.assertEqual(res.json()['code'], code)
        status = self.status_of('post_survey', client=client).json()
        self.assertFalse(status['can_answer'])
        self.assertEqual(status['blocked_reason'], code)
        self.assertEqual(before, self.snapshot(student))

    def test_post_survey_rejected_without_pre_survey(self):
        self.finish_training()
        self.assert_post_blocked('pre_survey_incomplete')

    def test_post_survey_rejected_when_pre_survey_only_partially_answered(self):
        self.finish_training()
        self.answer_all('pre_survey')  # cevaplandı ama "tamamla" çağrılmadı
        self.assert_post_blocked('pre_survey_incomplete')

    def test_post_survey_rejected_with_incomplete_training(self):
        self.finish_pre_survey()
        self.finish_training(self.high_contents[:1])
        self.assert_post_blocked('training_incomplete')

    def test_post_survey_rejected_with_no_training(self):
        self.finish_pre_survey()
        self.assert_post_blocked('training_incomplete')

    def test_incomplete_progress_row_does_not_count(self):
        self.finish_pre_survey()
        self.finish_training(self.high_contents[:1])
        UserProgress.objects.create(student=self.student, content=self.high_contents[1], is_completed=False)
        self.assert_post_blocked('training_incomplete')

    def test_other_grade_progress_does_not_compensate(self):
        self.finish_pre_survey()
        self.finish_training(self.high_contents[:1])
        # Toplamda 3 tamamlanmış içerik >= 2 zorunlu içerik, ama HIGH'tan biri eksik.
        self.finish_training(self.middle_contents)
        self.assert_post_blocked('training_incomplete')
        me = self.client.get('/api/me/').json()['user']
        self.assertEqual((me['completed_count'], me['total_content_count']), (1, 2))
        profile = self.client.get('/api/profile/').json()
        self.assertEqual((profile['completed_count'], profile['total_content_count']), (1, 2))

    def test_empty_required_content_set_does_not_complete_program(self):
        uni = make_user('STUDENT', username='survey_uni', grade_level='UNIVERSITY_GENERAL')
        self.finish_pre_survey(student=uni)
        # Başka seviyelerdeki her şeyi bitirmiş olsa bile kendi seviyesinde içerik yok.
        self.finish_training(self.high_contents + self.middle_contents, student=uni)
        self.assert_post_blocked('no_required_content', student=uni)

    def test_student_without_grade_level_cannot_complete_program(self):
        nograde = make_user('STUDENT', username='survey_nograde', grade_level=None)
        self.finish_pre_survey(student=nograde)
        self.finish_training(self.high_contents, student=nograde)
        self.assert_post_blocked('no_required_content', student=nograde)

    def test_valid_flow_completes_program(self):
        self.finish_pre_survey()
        self.finish_training()
        status = self.status_of('post_survey').json()
        self.assertTrue(status['can_answer'])
        self.assertIsNone(status['blocked_reason'])

        self.answer_all('post_survey')
        self.student.refresh_from_db()
        self.assertIsNone(self.student.program_completed_at)  # cevaplamak tamamlamak değildir

        res = self.complete('post_survey')
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual(res.json()['status'], 'completed')

        self.student.refresh_from_db()
        post_status = SurveyStatus.objects.get(student=self.student, survey_type='post_survey')
        self.assertTrue(post_status.is_completed)
        self.assertIsNotNone(self.student.program_completed_at)
        self.assertEqual(self.student.program_completed_at, post_status.completed_at)

        status = self.status_of('post_survey').json()
        self.assertTrue(status['is_completed'])
        self.assertFalse(status['can_answer'])
        self.assertEqual(len(status['answers']), 12)

    def test_post_survey_with_fabricated_answers_does_not_complete_program(self):
        self.finish_pre_survey()
        self.finish_training()
        self.answer('post_survey', 'q1', 'A')
        for i in range(11):
            SurveyResponse.objects.create(
                student=self.student, survey_type='post_survey', question_id=f'zz{i}', selected_option='A'
            )
        before = self.snapshot()
        res = self.complete('post_survey')
        self.assertEqual(res.status_code, 400)
        self.assertEqual(before, self.snapshot())
        self.assertIsNone(self.student.program_completed_at)

    def test_repeated_post_completion_keeps_dates(self):
        self.complete_program()
        before = self.snapshot()
        res = self.complete('post_survey')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['status'], 'already_completed')
        self.assertEqual(before, self.snapshot())

    def test_completed_post_survey_answers_cannot_be_changed(self):
        self.complete_program()
        before = self.snapshot()
        res = self.answer('post_survey', 'q3', 'C')
        self.assertEqual(res.status_code, 409)
        self.assertEqual(before, self.snapshot())

    def test_finishing_training_alone_never_sets_program_completed_at(self):
        self.finish_pre_survey()
        for content in self.high_contents:
            self.client.post('/api/progress/', {'content_id': content.id}, format='json')
        self.student.refresh_from_db()
        self.assertIsNone(self.student.program_completed_at)


class SurveyConcurrencyTests(SurveyFixtureMixin, TestCase):
    """Tamamlanma/uygunluk kontrolü öğrenci satırı kilitlendikten SONRA yapılmalı.

    Gerçek iki-bağlantılı yarışı SQLite test veritabanında deterministik
    olarak üretemiyoruz; bunun yerine "kilit beklenirken başka bir istek
    anketi tamamladı/sıfırladı ve commit etti" senaryosunu, kilit alındığı
    ana araya girerek simüle ediyoruz. Eski kod (kilitsiz, önce kontrol
    sonra yaz) bu senaryoda tamamlanmış ankete cevap yazardı.
    """

    def _interleave_on_lock(self, side_effect):
        original = survey_rules._lock_student
        fired = []

        def wrapper(student):
            locked = original(student)
            if not fired:
                fired.append(True)
                side_effect()
            return locked

        return patch.object(survey_rules, '_lock_student', side_effect=wrapper)

    def test_answer_racing_with_completion_is_rejected(self):
        self.answer_all('pre_survey')
        before = self.snapshot()

        with self._interleave_on_lock(lambda: survey_rules.complete_survey(self.student, 'pre_survey')):
            res = self.answer('pre_survey', 'q1', 'B')
        self.assertEqual(res.status_code, 409)
        responses, _, _ = self.snapshot()
        self.assertEqual(before[0], responses)

    def test_completion_racing_with_reset_does_not_complete_on_deleted_answers(self):
        self.finish_pre_survey()
        self.finish_training()
        self.answer_all('post_survey')

        with self._interleave_on_lock(lambda: survey_rules.reset_survey(self.student, 'post_survey')):
            res = self.complete('post_survey')
        self.assertEqual(res.status_code, 400)
        self.student.refresh_from_db()
        self.assertIsNone(self.student.program_completed_at)
        self.assertFalse(survey_rules.is_survey_completed(self.student, 'post_survey'))

    def test_all_write_paths_lock_the_student_row(self):
        with patch.object(survey_rules, '_lock_student', wraps=survey_rules._lock_student) as lock:
            self.answer('pre_survey', 'q1', 'A')
            self.complete('pre_survey')
            survey_rules.reset_survey(self.student, 'pre_survey')
        self.assertEqual(lock.call_count, 3)


class SurveyApiResetTests(SurveyFixtureMixin, TestCase):

    def setUp(self):
        super().setUp()
        self.admin_client = self._client_for(make_user('ADMIN', username='survey_admin'))

    _DEFAULT = object()

    def api_reset(self, survey_type, student_id=_DEFAULT, client=None):
        return (client or self.admin_client).post(
            f'/api/survey/{survey_type}/reset/',
            {'student_id': self.student.pk if student_id is self._DEFAULT else student_id},
            format='json',
        )

    def test_only_admin_can_reset_via_api(self):
        self.complete_program()
        before = self.snapshot()
        teacher = self._client_for(make_user('TEACHER', username='survey_reset_teacher'))
        for client in (APIClient(), self.client, teacher):
            self.assertIn(self.api_reset('post_survey', client=client).status_code, (401, 403))
        self.assertEqual(before, self.snapshot())

    def test_reset_request_validation(self):
        self.complete_program()
        before = self.snapshot()
        for bad in ('abc', str(self.student.pk), float(self.student.pk), -1, 0, None, [1], True):
            self.assertEqual(self.api_reset('post_survey', student_id=bad).status_code, 400, bad)
        self.assertEqual(
            self.admin_client.post('/api/survey/post_survey/reset/', {}, format='json').status_code, 400
        )
        self.assertEqual(self.api_reset('post_survey', student_id=999999).status_code, 404)
        teacher = make_user('TEACHER', username='survey_reset_target_teacher')
        self.assertEqual(self.api_reset('post_survey', student_id=teacher.pk).status_code, 404)
        self.assertEqual(self.api_reset('nope').status_code, 400)
        self.assertEqual(before, self.snapshot())

    def test_post_reset_clears_program_completion_and_keeps_pre(self):
        self.complete_program()
        self.assertEqual(self.api_reset('post_survey').status_code, 200)
        self.student.refresh_from_db()
        self.assertIsNone(self.student.program_completed_at)
        self.assertFalse(SurveyResponse.objects.filter(student=self.student, survey_type='post_survey').exists())
        self.assertFalse(SurveyStatus.objects.filter(student=self.student, survey_type='post_survey').exists())
        self.assertTrue(survey_rules.is_survey_completed(self.student, 'pre_survey'))

        # Öğrenci son anketi yeniden doldurabilir; program tarihi yeniden yazılır.
        self.answer_all('post_survey')
        self.assertEqual(self.complete('post_survey').status_code, 200)
        self.student.refresh_from_db()
        self.assertIsNotNone(self.student.program_completed_at)

    def test_pre_reset_blocked_while_post_data_exists(self):
        self.complete_program()
        before = self.snapshot()
        res = self.api_reset('pre_survey')
        self.assertEqual(res.status_code, 409)
        self.assertEqual(res.json()['code'], 'post_survey_exists')
        self.assertEqual(before, self.snapshot())

    def test_pre_reset_blocked_by_partial_post_answers(self):
        self.finish_pre_survey()
        self.finish_training()
        self.answer('post_survey', 'q1', 'A')
        before = self.snapshot()
        self.assertEqual(self.api_reset('pre_survey').status_code, 409)
        self.assertEqual(before, self.snapshot())

    def test_pre_reset_blocked_by_legacy_program_completed_at(self):
        self.finish_pre_survey()
        CustomUser.objects.filter(pk=self.student.pk).update(program_completed_at=timezone.now())
        before = self.snapshot()
        self.assertEqual(self.api_reset('pre_survey').status_code, 409)
        self.assertEqual(before, self.snapshot())

    def test_post_then_pre_reset_succeeds_and_relocks_post_survey(self):
        self.complete_program()
        self.assertEqual(self.api_reset('post_survey').status_code, 200)
        self.assertEqual(self.api_reset('pre_survey').status_code, 200)
        self.assertEqual(self.snapshot(), ([], [], None))
        self.assertEqual(self.status_of('post_survey').json()['blocked_reason'], 'pre_survey_incomplete')

    def test_pre_reset_without_post_data(self):
        self.finish_pre_survey()
        self.assertEqual(self.api_reset('pre_survey').status_code, 200)
        self.assertEqual(self.snapshot(), ([], [], None))
        self.assertFalse(self.status_of('pre_survey').json()['is_completed'])

    def test_reset_never_touches_other_students(self):
        other = make_user('STUDENT', username='survey_bystander', grade_level='HIGH')
        self.complete_program(student=other)
        self.complete_program()
        before = self.snapshot(other)
        self.api_reset('post_survey')
        self.assertEqual(before, self.snapshot(other))


class SurveyDjangoAdminResetTests(SurveyFixtureMixin, TestCase):
    CHANGELIST = '/admin/accounts/surveystatus/'

    def setUp(self):
        super().setUp()
        superuser = CustomUser.objects.create_superuser(
            username='survey_root', email='root@example.com', password='rootpass123', role='ADMIN'
        )
        self.web = Client()
        self.web.force_login(superuser)

    def status_id(self, survey_type, student=None):
        return SurveyStatus.objects.get(student=student or self.student, survey_type=survey_type).pk

    def admin_reset(self, *status_ids):
        return self.web.post(self.CHANGELIST, {
            'action': 'reset_survey', '_selected_action': [str(i) for i in status_ids],
        }, follow=True)

    def test_admin_post_reset_clears_program_completion(self):
        self.complete_program()
        res = self.admin_reset(self.status_id('post_survey'))
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, '1 anket kaydı sıfırlandı.')
        self.student.refresh_from_db()
        self.assertIsNone(self.student.program_completed_at)
        self.assertFalse(SurveyResponse.objects.filter(student=self.student, survey_type='post_survey').exists())
        self.assertTrue(survey_rules.is_survey_completed(self.student, 'pre_survey'))

    def test_admin_pre_reset_refused_while_post_data_exists(self):
        self.complete_program()
        before = self.snapshot()
        res = self.admin_reset(self.status_id('pre_survey'))
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, 'Sıfırlanmadı')
        self.assertEqual(before, self.snapshot())

    def test_admin_selecting_both_resets_post_first_then_pre(self):
        self.complete_program()
        self.admin_reset(self.status_id('pre_survey'), self.status_id('post_survey'))
        self.assertEqual(self.snapshot(), ([], [], None))

    def test_admin_cannot_bypass_rules_by_editing_or_deleting(self):
        self.complete_program()
        before = self.snapshot()
        status_pk = self.status_id('post_survey')
        response_pk = SurveyResponse.objects.filter(student=self.student, survey_type='post_survey').first().pk

        # Toplu silme eylemi sunulmaz.
        self.web.post(self.CHANGELIST, {
            'action': 'delete_selected', '_selected_action': [str(status_pk)], 'post': 'yes',
        })
        # Düzenleme / silme / ekleme formları kapalı.
        self.assertEqual(self.web.post(f'{self.CHANGELIST}{status_pk}/change/', {
            'student': self.student.pk, 'survey_type': 'post_survey', 'is_completed': '',
        }).status_code, 403)
        self.assertEqual(self.web.post(f'/admin/accounts/surveyresponse/{response_pk}/change/', {
            'student': self.student.pk, 'survey_type': 'post_survey', 'question_id': 'q1', 'selected_option': 'Z',
        }).status_code, 403)
        self.assertEqual(self.web.post(f'{self.CHANGELIST}{status_pk}/delete/', {'post': 'yes'}).status_code, 403)
        self.assertEqual(self.web.post('/admin/accounts/surveyresponse/add/', {}).status_code, 403)
        self.assertEqual(before, self.snapshot())

        # Görüntüleme açık kalır.
        self.assertEqual(self.web.get(self.CHANGELIST).status_code, 200)
        self.assertEqual(self.web.get('/admin/accounts/surveyresponse/').status_code, 200)

    def test_api_and_admin_reset_produce_same_state(self):
        twin = make_user('STUDENT', username='survey_twin', grade_level='HIGH')
        self.complete_program()
        self.complete_program(student=twin)

        self.admin_reset(self.status_id('post_survey'))
        admin_api = APIClient()
        admin_api.force_authenticate(make_user('ADMIN', username='survey_api_admin'))
        self.assertEqual(
            admin_api.post('/api/survey/post_survey/reset/', {'student_id': twin.pk}, format='json').status_code,
            200,
        )

        def shape(student):
            responses, statuses, program = self.snapshot(student)
            return [r[:2] for r in responses], [s[:2] for s in statuses], program

        self.assertEqual(shape(self.student), shape(twin))
        self.assertIsNone(shape(twin)[2])

        # İkisinde de ön anket sıfırlaması aynı kuralla çalışır.
        self.admin_reset(self.status_id('pre_survey'))
        admin_api.post('/api/survey/pre_survey/reset/', {'student_id': twin.pk}, format='json')
        self.assertEqual(self.snapshot(), ([], [], None))
        self.assertEqual(self.snapshot(twin), ([], [], None))

    def test_non_staff_cannot_use_admin_reset(self):
        self.complete_program()
        before = self.snapshot()
        web = Client()
        web.force_login(make_user('ADMIN', username='survey_not_staff'))  # role=ADMIN ama is_staff=False
        res = web.post(self.CHANGELIST, {
            'action': 'reset_survey', '_selected_action': [str(self.status_id('post_survey'))],
        })
        self.assertEqual(res.status_code, 302)  # admin login'e yönlendirilir
        self.assertEqual(before, self.snapshot())
