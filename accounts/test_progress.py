"""/api/progress/ POST doğrulama regresyon testleri (güvenlik adımı 2).

Önceden bir öğrenci, sınıf seviyesi dışındaki ve kilitli bir içeriğe istediği
puanı (ör. 999999) kaydedebiliyordu. Bu testler sunucunun artık rolü, sınıf
seviyesini, ünite içi sıralamayı, gövde tiplerini ve oyun puan sözleşmesini
uyguladığını; reddedilen isteklerin hiçbir kayıt bırakmadığını doğrular.

Not: accounts/tests.py ile aynı runner tarafından keşfedilir (test*.py).
"""
import re
from pathlib import Path
from unittest.mock import patch

from django.test import TestCase
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from .game_scoring import GAME_MAX_SCORES
from .models import Content, CustomUser, Subtopic, Unit, UserBadge, UserProgress

URL = '/api/progress/'


def _user(role, username, grade_level=None):
    return CustomUser.objects.create_user(
        username=username, password='testpass123', role=role, grade_level=grade_level,
    )


def _client_for(user):
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f'Token {Token.objects.create(user=user).key}')
    return client


class ProgressTestBase(TestCase):
    """HIGH ünitesi; id sırası kasıtlı olarak görüntülenme sırasından farklı.

      sub_a (order=0, küçük id): video (order=0) → game_dd (order=0, büyük id)
      sub_b (order=0, büyük id): game_first (order=0) → game_late (order=1,
                                 ama game_first'ten ÖNCE oluşturuldu)

    Düz (kilit) sırası: video → game_dd → game_first → game_late.
    """

    def setUp(self):
        self.student = _user('STUDENT', 'prog_student', 'HIGH')
        self.client_s = _client_for(self.student)

        self.unit = Unit.objects.create(title='Lise Ünitesi', target_grade='HIGH', badge_name='Lise Rozeti')
        self.sub_a = Subtopic.objects.create(unit=self.unit, title='A', order=0)
        self.sub_b = Subtopic.objects.create(unit=self.unit, title='B', order=0)  # eşit order → id sırası

        self.video = Content.objects.create(subtopic=self.sub_a, title='Video', content_type='VIDEO', order=0)
        self.game_dd = Content.objects.create(
            subtopic=self.sub_a, title='İstek/İhtiyaç', content_type='GAME', game_code='drag_drop_needs', order=0,
        )
        # game_late, game_first'ten ÖNCE oluşturuluyor (daha küçük id) ama
        # daha büyük order değeri yüzünden sonra geliyor.
        self.game_late = Content.objects.create(
            subtopic=self.sub_b, title='Gelecek', content_type='GAME', game_code='future_choice', order=1,
        )
        self.game_first = Content.objects.create(
            subtopic=self.sub_b, title='Risk', content_type='GAME', game_code='risk_hunter', order=0,
        )

    def post(self, payload, client=None):
        return (client or self.client_s).post(URL, payload, format='json')

    def complete(self, content, score=None):
        payload = {'content_id': content.id}
        if score is not None:
            payload['score'] = score
        res = self.post(payload)
        self.assertEqual(res.status_code, 200, res.content)
        return res

    def assert_nothing_written(self, student=None):
        student = student or self.student
        self.assertEqual(UserProgress.objects.filter(student=student).count(), 0)
        self.assertEqual(UserBadge.objects.filter(student=student).count(), 0)


class ProgressPermissionTests(ProgressTestBase):

    def test_anonymous_cannot_write_progress(self):
        res = APIClient().post(URL, {'content_id': self.video.id}, format='json')
        self.assertEqual(res.status_code, 401)
        self.assertEqual(UserProgress.objects.count(), 0)

    def test_teacher_and_admin_cannot_write_progress(self):
        for role in ('TEACHER', 'ADMIN'):
            user = _user(role, f'prog_{role.lower()}', 'HIGH')
            res = self.post({'content_id': self.video.id, 'score': None}, client=_client_for(user))
            self.assertEqual(res.status_code, 403, role)
            self.assert_nothing_written(user)

    def test_non_student_can_still_read_own_progress_list(self):
        teacher = _user('TEACHER', 'prog_reader')
        res = _client_for(teacher).get(URL)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), [])

    def test_student_only_writes_own_progress(self):
        # İstemci 'student' alanı gönderse bile kayıt istek sahibine yazılır.
        other = _user('STUDENT', 'prog_other', 'HIGH')
        self.post({'content_id': self.video.id, 'student': other.id})
        self.assertTrue(UserProgress.objects.filter(student=self.student, content=self.video).exists())
        self.assertFalse(UserProgress.objects.filter(student=other).exists())


class ProgressGradeLevelTests(ProgressTestBase):

    def test_primary_student_cannot_complete_high_school_content(self):
        # Doğrulanan orijinal açık: ilkokul öğrencisi lise içeriğine 999999 puan.
        primary = _user('STUDENT', 'prog_primary', 'PRIMARY')
        client = _client_for(primary)
        for payload in (
            {'content_id': self.game_dd.id, 'score': 999999},
            {'content_id': self.game_dd.id, 'score': 10},
            {'content_id': self.video.id},
        ):
            res = self.post(payload, client=client)
            self.assertEqual(res.status_code, 403, payload)
            self.assertEqual(res.json()['code'], 'grade_mismatch')
        self.assert_nothing_written(primary)
        self.assertEqual(primary.total_score, 0)

    def test_student_without_grade_level_is_rejected(self):
        nograde = _user('STUDENT', 'prog_nograde', None)
        res = self.post({'content_id': self.video.id}, client=_client_for(nograde))
        self.assertEqual(res.status_code, 403)
        self.assert_nothing_written(nograde)


class ProgressSequenceTests(ProgressTestBase):

    def test_second_content_rejected_before_first_completed(self):
        res = self.post({'content_id': self.game_dd.id, 'score': 50})
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()['code'], 'content_locked')
        self.assert_nothing_written()

    def test_first_content_of_unit_is_always_open(self):
        self.complete(self.video)

    def test_subtopic_tie_on_order_uses_id(self):
        # sub_a ve sub_b'nin order'ı eşit; id'si küçük olan sub_a önce gelir,
        # bu yüzden sub_b'nin ilk içeriği sub_a'nın son içeriğine bağlı.
        self.complete(self.video)
        res = self.post({'content_id': self.game_first.id, 'score': 10})
        self.assertEqual(res.status_code, 403)
        self.complete(self.game_dd, 10)
        self.complete(self.game_first, 10)

    def test_content_order_takes_precedence_over_id(self):
        self.complete(self.video)
        self.complete(self.game_dd, 10)
        # game_late'in id'si daha küçük ama order=1 → game_first (order=0) önce.
        res = self.post({'content_id': self.game_late.id, 'score': 30})
        self.assertEqual(res.status_code, 403)
        self.assertEqual(res.json()['code'], 'content_locked')
        self.assertFalse(UserProgress.objects.filter(student=self.student, content=self.game_late).exists())
        self.complete(self.game_first, 10)
        self.complete(self.game_late, 30)

    def test_backend_order_matches_unit_detail_api_order(self):
        # Backend kilit sırası, frontend'in UnitDetail.tsx'te düzleştirdiği
        # /api/units/<id>/ yanıtının sırasıyla aynı olmalı.
        res = self.client_s.get(f'/api/units/{self.unit.id}/')
        api_order = [c['id'] for st in res.json()['subtopics'] for c in st['contents']]
        self.assertEqual(api_order, [self.video.id, self.game_dd.id, self.game_first.id, self.game_late.id])

    def test_no_cross_unit_lock(self):
        # Üniteler arası kilit yok: ikinci ünitenin ilk içeriği, ilk ünite
        # hiç başlanmamışken de tamamlanabilir.
        unit2 = Unit.objects.create(title='İkinci', target_grade='HIGH', badge_name='R2', order=2)
        sub = Subtopic.objects.create(unit=unit2, title='X')
        first = Content.objects.create(subtopic=sub, title='V2', content_type='VIDEO')
        self.complete(first)


class ProgressPayloadValidationTests(ProgressTestBase):

    def assert_rejected(self, payload, status=400, code='invalid_payload'):
        res = self.post(payload)
        self.assertEqual(res.status_code, status, f'{payload} → {res.content}')
        body = res.json()
        self.assertEqual(body['code'], code)
        self.assertTrue(body['error'])
        self.assert_nothing_written()
        return body

    def test_missing_or_malformed_content_id(self):
        for payload in ({}, {'content_id': None}, {'content_id': 'abc'}, {'content_id': str(self.video.id)},
                        {'content_id': True}, {'content_id': 1.5}, {'content_id': 0}, {'content_id': -3},
                        {'content_id': [self.video.id]}):
            self.assert_rejected(payload)

    def test_nonexistent_content(self):
        self.assert_rejected({'content_id': 987654}, status=404, code='content_not_found')

    def test_malformed_scores(self):
        self.complete(self.video)
        for bad in (-1, 'abc', '50', 12.5, True, [10], {'v': 1}):
            res = self.post({'content_id': self.game_dd.id, 'score': bad})
            self.assertEqual(res.status_code, 400, bad)
            self.assertEqual(res.json()['code'], 'invalid_payload')
        self.assertFalse(UserProgress.objects.filter(student=self.student, content=self.game_dd).exists())

    def test_score_above_game_maximum(self):
        self.complete(self.video)
        max_dd = GAME_MAX_SCORES['drag_drop_needs']
        for bad in (999999, max_dd + 1):
            res = self.post({'content_id': self.game_dd.id, 'score': bad})
            self.assertEqual(res.status_code, 400)
            self.assertEqual(res.json()['code'], 'score_out_of_range')
            self.assertEqual(res.json()['max_score'], max_dd)
        self.assertFalse(UserProgress.objects.filter(student=self.student, content=self.game_dd).exists())

    def test_per_game_maximum_is_not_assumed_100(self):
        # drag_drop_needs'in gerçek azamisi 120: 120 kabul edilmeli.
        self.complete(self.video)
        res = self.complete(self.game_dd, 120)
        self.assertEqual(res.json()['score'], 120)
        # risk_hunter'ın azamisi 80: 100 reddedilmeli.
        res = self.post({'content_id': self.game_first.id, 'score': 100})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()['code'], 'score_out_of_range')

    def test_video_completion_cannot_carry_score(self):
        for score in (0, 10, 999999):
            body = self.assert_rejected({'content_id': self.video.id, 'score': score}, code='score_not_allowed')
            self.assertIn('Video', body['error'])

    def test_score_for_game_without_contract_is_rejected(self):
        stock = Content.objects.create(
            subtopic=self.sub_a, title='Borsa', content_type='GAME', game_code='stock_market', order=-1,
        )
        res = self.post({'content_id': stock.id, 'score': 10})
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()['code'], 'game_not_scoreable')
        self.assert_nothing_written()
        # Puansız tamamlama (mevcut puan göndermeyen akış) yine çalışır.
        res = self.complete(stock)
        self.assertIsNone(res.json()['score'])


class ProgressValidCompletionTests(ProgressTestBase):

    def test_valid_video_completion(self):
        res = self.complete(self.video)
        body = res.json()
        self.assertEqual(body['status'], 'success')
        self.assertTrue(body['first_completion'])
        self.assertIsNone(body['score'])
        progress = UserProgress.objects.get(student=self.student, content=self.video)
        self.assertTrue(progress.is_completed)
        self.assertIsNone(progress.score)
        self.assertEqual(progress.play_count, 1)

    def test_video_completion_with_explicit_null_score(self):
        self.complete(self.video, None)
        res = self.post({'content_id': self.video.id, 'score': None})
        self.assertEqual(res.status_code, 200)

    def test_valid_game_completion_with_boundary_scores(self):
        self.complete(self.video)
        res = self.complete(self.game_dd, 0)
        self.assertEqual(res.json()['score'], 0)
        self.complete(self.game_first, GAME_MAX_SCORES['risk_hunter'])
        progress = UserProgress.objects.get(student=self.student, content=self.game_first)
        self.assertEqual(progress.score, 80)
        self.assertEqual(self.student.total_score, 80)

    def test_game_completion_without_score_is_accepted(self):
        self.complete(self.video)
        res = self.complete(self.game_dd)
        self.assertIsNone(res.json()['score'])

    def test_completion_updates_streak(self):
        res = self.complete(self.video)
        self.assertEqual(res.json()['streak_days'], 1)
        self.student.refresh_from_db()
        self.assertIsNotNone(self.student.last_activity_date)


class ProgressReplayAndBadgeTests(ProgressTestBase):

    def complete_unit(self):
        self.complete(self.video)
        self.complete(self.game_dd, 70)
        self.complete(self.game_first, 40)
        return self.complete(self.game_late, 30)

    def test_replay_keeps_first_score_and_increments_play_count(self):
        self.complete(self.video)
        self.complete(self.game_dd, 70)
        for attempt, new_score in enumerate((120, 0, None), start=2):
            payload = {'content_id': self.game_dd.id}
            if new_score is not None:
                payload['score'] = new_score
            res = self.post(payload)
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertFalse(body['first_completion'])
            self.assertEqual(body['score'], 70)
            self.assertEqual(body['play_count'], attempt)
        self.assertEqual(UserProgress.objects.filter(student=self.student, content=self.game_dd).count(), 1)
        progress = UserProgress.objects.get(student=self.student, content=self.game_dd)
        self.assertEqual((progress.score, progress.play_count), (70, 4))

    def test_replay_does_not_backfill_missing_first_score(self):
        self.complete(self.video)
        self.complete(self.game_dd)  # puansız ilk tamamlama
        res = self.complete(self.game_dd, 120)
        self.assertIsNone(res.json()['score'])
        self.assertIsNone(UserProgress.objects.get(student=self.student, content=self.game_dd).score)

    def test_replay_still_validates_score_range(self):
        self.complete(self.video)
        self.complete(self.game_dd, 70)
        res = self.post({'content_id': self.game_dd.id, 'score': 999999})
        self.assertEqual(res.status_code, 400)
        progress = UserProgress.objects.get(student=self.student, content=self.game_dd)
        self.assertEqual((progress.score, progress.play_count), (70, 1))

    def test_badge_awarded_once_when_unit_completed(self):
        res = self.complete_unit()
        self.assertTrue(res.json()['earned_new_badge'])
        self.assertEqual(UserBadge.objects.filter(student=self.student, unit=self.unit).count(), 1)
        # Herhangi bir içeriğin tekrarı yeni rozet üretmez.
        for content in (self.game_late, self.video):
            res = self.complete(content)
            self.assertFalse(res.json()['earned_new_badge'])
        self.assertEqual(UserBadge.objects.filter(student=self.student, unit=self.unit).count(), 1)

    def test_no_badge_before_unit_is_complete(self):
        self.complete(self.video)
        res = self.complete(self.game_dd, 10)
        self.assertFalse(res.json()['earned_new_badge'])
        self.assertEqual(UserBadge.objects.count(), 0)

    def test_rejected_final_request_creates_no_progress_score_or_badge(self):
        self.complete(self.video)
        self.complete(self.game_dd, 70)
        self.complete(self.game_first, 40)
        before_total = self.student.total_score
        # Son içerik: sınır dışı puan ve yanlış tip → ikisi de reddedilmeli.
        for bad in (31, '30', -5):
            res = self.post({'content_id': self.game_late.id, 'score': bad})
            self.assertEqual(res.status_code, 400, bad)
        self.assertFalse(UserProgress.objects.filter(student=self.student, content=self.game_late).exists())
        self.assertEqual(UserBadge.objects.filter(student=self.student).count(), 0)
        self.assertEqual(self.student.total_score, before_total)

    def test_failure_mid_write_rolls_back_everything(self):
        # update_streak, progress ve rozet yazıldıktan SONRA çalışıyor; orada
        # bir hata olursa transaction tümüyle geri alınmalı (kısmi kayıt yok).
        self.complete(self.video)
        self.complete(self.game_dd, 70)
        self.complete(self.game_first, 40)
        self.client_s.raise_request_exception = False
        with patch.object(CustomUser, 'update_streak', side_effect=RuntimeError('boom')):
            res = self.post({'content_id': self.game_late.id, 'score': 30})
        self.assertEqual(res.status_code, 500)
        self.assertFalse(UserProgress.objects.filter(student=self.student, content=self.game_late).exists())
        self.assertEqual(UserBadge.objects.filter(student=self.student).count(), 0)

    def test_failure_mid_replay_does_not_lose_or_half_apply_counter(self):
        self.complete(self.video)
        self.client_s.raise_request_exception = False
        with patch.object(CustomUser, 'update_streak', side_effect=RuntimeError('boom')):
            res = self.post({'content_id': self.video.id})
        self.assertEqual(res.status_code, 500)
        self.assertEqual(UserProgress.objects.get(student=self.student, content=self.video).play_count, 1)


class GameScoreContractTests(TestCase):
    """Sözleşme, admin panelinde seçilebilen her oyunu kapsamalı; aksi halde
    yeni eklenen oyunun puanı sunucuda 'game_not_scoreable' ile reddedilir."""

    def test_every_selectable_game_has_a_score_contract(self):
        registry = (
            Path(__file__).resolve().parent.parent
            / 'arayuz' / 'src' / 'components' / 'games' / 'gameRegistry.ts'
        ).read_text(encoding='utf-8')
        frontend_codes = set(re.findall(r'value:\s*"([^"]+)"', registry))
        self.assertGreater(len(frontend_codes), 0)
        self.assertEqual(frontend_codes - set(GAME_MAX_SCORES), set())

    def test_contract_codes_are_valid_backend_choices_with_positive_int_maxima(self):
        backend_codes = {code for code, _ in Content.GAME_CHOICES}
        self.assertEqual(set(GAME_MAX_SCORES) - backend_codes, set())
        for code, max_score in GAME_MAX_SCORES.items():
            self.assertIsInstance(max_score, int, code)
            self.assertNotIsInstance(max_score, bool, code)
            self.assertGreater(max_score, 0, code)

    def test_frontend_data_contract_copy_matches_server(self):
        # gameScoreContract.test.ts, veri dosyalarından hesaplanan azami
        # puanları kendi SERVER_CONTRACT kopyasıyla karşılaştırıyor; o kopya
        # da buradaki tabloyla aynı olmalı (zincir: veri → TS kopya → Python).
        source = (
            Path(__file__).resolve().parent.parent
            / 'arayuz' / 'src' / 'components' / 'games' / 'gameScoreContract.test.ts'
        ).read_text(encoding='utf-8')
        block = re.search(r'const SERVER_CONTRACT[^{]*\{(.*?)\};', source, re.S)
        self.assertIsNotNone(block)
        frontend = {k: int(v) for k, v in re.findall(r'(\w+):\s*(\d+)', block.group(1))}
        self.assertGreater(len(frontend), 0)
        for code, max_score in frontend.items():
            self.assertEqual(GAME_MAX_SCORES.get(code), max_score, code)

    def test_maxima_are_not_all_assumed_100(self):
        self.assertGreater(len(set(GAME_MAX_SCORES.values())), 1)
