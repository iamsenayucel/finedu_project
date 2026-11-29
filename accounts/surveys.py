"""Ön / Son anket sözleşmesi ve sunucu tarafı kuralları.

Bu modül anket API'sinin (accounts/views/surveys.py) ve Django admin sıfırlama
işleminin (accounts/admin.py) TEK kural kaynağıdır.

SÖZLEŞME: Soru metinleri ve seçenek etiketleri frontend'de
(arayuz/src/app/data/surveyQuestions.ts) durur; backend yalnızca her
sorunun kimliğini ve izin verilen seçenek anahtarlarını bilir. İki taraf
arasındaki uyum accounts.tests.SurveyContractConsistencyTests ile otomatik
doğrulanır — bir soru/seçenek eklenir veya çıkarılırsa iki dosya birlikte
güncellenmelidir.

KİLİTLEME: Bir öğrencinin anket cevabı kaydı, anket tamamlama ve anket
sıfırlama işlemleri, o öğrencinin CustomUser satırı üzerinde
select_for_update() ile serileştirilir. Kullanıcı satırı her zaman vardır
(SurveyStatus satırı henüz oluşmamış olabilir) ve program_completed_at de
bu satırdadır; böylece "tamamlandı" kontrolü ile cevap yazımı arasında
yarış koşulu oluşamaz. (SQLite'ta select_for_update no-op'tur; SQLite
yazımları zaten veritabanı düzeyinde tek tek yapar. Üretim Postgres'tir.)
"""

from django.db import transaction
from django.utils import timezone

from .models import Content, CustomUser, SurveyResponse, SurveyStatus, UserProgress


PRE_SURVEY = 'pre_survey'
POST_SURVEY = 'post_survey'

_ABC = ('A', 'B', 'C')
_ABCD = ('A', 'B', 'C', 'D')

# survey_type -> {question_id: izin verilen seçenek anahtarları}
SURVEY_CONTRACT = {
    PRE_SURVEY: {
        'q1': _ABC,
        'q2': _ABCD,
        'q3': _ABC,
        'q4': _ABC,
        'q5': _ABC,
        'q6': _ABC,
        'q7': _ABC,
        'q8': _ABC,
        'q9': _ABC,
        'q10': _ABC,
        'q11': _ABC,
        'q12': _ABCD,
    },
    POST_SURVEY: {
        'q1': _ABC,
        'q2': _ABC,
        'q3': _ABC,
        'q4': _ABC,
        'q5': _ABC,
        'q6': _ABC,
        'q7': _ABC,
        'q8': _ABC,
        'q9': _ABC,
        'q10': _ABC,
        'q11': _ABC,
        'q12': _ABC,
    },
}

VALID_SURVEY_TYPES = frozenset(SURVEY_CONTRACT)


class SurveyRuleError(Exception):
    """Bir anket kuralı ihlal edildiğinde fırlatılır.

    `code` frontend'in Türkçe mesaj eşlemesi için sabit bir anahtardır;
    `status` view katmanının döneceği HTTP durum kodudur.
    """

    def __init__(self, code, message, status=400, extra=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.extra = extra or {}

    def as_response_data(self):
        return {'error': self.message, 'code': self.code, **self.extra}


# --- Okuma yardımcıları -----------------------------------------------------

def is_valid_answer(survey_type, question_id, selected_option):
    options = SURVEY_CONTRACT.get(survey_type, {}).get(question_id)
    return options is not None and selected_option in options


def valid_answers(student, survey_type):
    """Öğrencinin sözleşmeye uyan cevapları ({question_id: option}).

    Eski/uyumsuz kayıtlar (tanımsız soru veya o soruya ait olmayan seçenek)
    veritabanından SİLİNMEZ, yalnızca burada yok sayılır.
    """
    rows = SurveyResponse.objects.filter(student=student, survey_type=survey_type).values_list(
        'question_id', 'selected_option'
    )
    return {q: o for q, o in rows if is_valid_answer(survey_type, q, o)}


def missing_questions(student, survey_type):
    answered = valid_answers(student, survey_type)
    return [q for q in SURVEY_CONTRACT[survey_type] if q not in answered]


def is_survey_completed(student, survey_type):
    return SurveyStatus.objects.filter(student=student, survey_type=survey_type, is_completed=True).exists()


def required_content_ids(student):
    """Öğrencinin sınıf seviyesine ait, tamamlanması zorunlu içerikler."""
    if not student.grade_level:
        return set()
    return set(
        Content.objects.filter(subtopic__unit__target_grade=student.grade_level).values_list('id', flat=True)
    )


def completed_required_content_ids(student, required_ids=None):
    if required_ids is None:
        required_ids = required_content_ids(student)
    return set(
        UserProgress.objects.filter(
            student=student, is_completed=True, content_id__in=required_ids
        ).values_list('content_id', flat=True)
    )


def post_survey_block_reason(student):
    """Son ankete katılımı engelleyen ilk koşul, yoksa None.

    - Ön anket tamamlanmış olmalı.
    - Öğrencinin seviyesine ait gerekli içerik kümesi boş olmamalı (boş küme
      "her şey bitti" sayılmaz).
    - Bu kümenin TAMAMI tamamlanmış olmalı; başka seviyelerdeki ilerlemeler
      sayılmaz (sorgu content_id__in=required ile sınırlı).
    """
    if not is_survey_completed(student, PRE_SURVEY):
        return SurveyRuleError(
            'pre_survey_incomplete', 'Son ankete geçmeden önce ön anketi tamamlamalısın.', status=403
        )
    required = required_content_ids(student)
    if not required:
        return SurveyRuleError(
            'no_required_content',
            'Sınıf seviyene ait tamamlanması gereken eğitim içeriği bulunamadı; son anket henüz açılamaz.',
            status=403,
        )
    if completed_required_content_ids(student, required) != required:
        return SurveyRuleError(
            'training_incomplete', 'Son ankete geçmeden önce tüm eğitim içeriklerini tamamlamalısın.', status=403
        )
    return None


def answer_block_reason(student, survey_type):
    """Öğrencinin bu ankete cevap verip veremeyeceği (status ucunda gösterilir)."""
    if student.role != 'STUDENT':
        return SurveyRuleError('not_student', 'Anketleri yalnızca öğrenciler doldurabilir.', status=403)
    if survey_type == POST_SURVEY:
        return post_survey_block_reason(student)
    return None


# --- Yazma işlemleri ---------------------------------------------------------

def _lock_student(student):
    return CustomUser.objects.select_for_update().get(pk=student.pk)


def _ensure_not_completed(student, survey_type):
    if is_survey_completed(student, survey_type):
        raise SurveyRuleError(
            'survey_already_completed', 'Bu anket zaten tamamlandı, cevaplar değiştirilemez.', status=409
        )


def save_answer(student, survey_type, question_id, selected_option):
    """Doğrulanmış bir cevabı kaydeder. Çağıran serializer ile şekli doğrulamış olmalıdır."""
    if not is_valid_answer(survey_type, question_id, selected_option):
        # Savunma amaçlı: serializer'ı atlayan bir çağrı geçersiz veri yazamaz.
        raise SurveyRuleError('invalid_answer', 'Geçersiz soru veya seçenek.', status=400)

    with transaction.atomic():
        student = _lock_student(student)
        _ensure_not_completed(student, survey_type)
        if survey_type == POST_SURVEY:
            block = post_survey_block_reason(student)
            if block:
                raise block

        SurveyResponse.objects.update_or_create(
            student=student,
            survey_type=survey_type,
            question_id=question_id,
            defaults={'selected_option': selected_option},
        )
        # "Başladı" bilgisi (admin istatistiklerindeki total_started) için
        # tamamlanmamış bir durum satırı aç; tamamlanmış satıra dokunulmaz.
        SurveyStatus.objects.get_or_create(student=student, survey_type=survey_type)


def complete_survey(student, survey_type):
    """Anketi tamamlar. Dönüş: (status_obj, newly_completed: bool).

    Tekrarlanan istek idempotenttir: completed_at ve program_completed_at
    değiştirilmez.
    """
    with transaction.atomic():
        student = _lock_student(student)
        existing = SurveyStatus.objects.filter(student=student, survey_type=survey_type).first()
        if existing and existing.is_completed:
            return existing, False

        if survey_type == POST_SURVEY:
            block = post_survey_block_reason(student)
            if block:
                raise block

        missing = missing_questions(student, survey_type)
        if missing:
            raise SurveyRuleError(
                'survey_incomplete',
                'Tüm sorular geçerli şekilde cevaplanmadan anket tamamlanamaz.',
                status=400,
                extra={'missing_questions': missing},
            )

        now = timezone.now()
        status_obj, _ = SurveyStatus.objects.get_or_create(student=student, survey_type=survey_type)
        status_obj.is_completed = True
        status_obj.completed_at = now
        status_obj.save(update_fields=['is_completed', 'completed_at'])

        # program_completed_at YALNIZCA geçerli bir son anket tamamlamasında
        # yazılır; zaten doluysa (ör. eski kayıt) üzerine yazılmaz.
        if survey_type == POST_SURVEY and not student.program_completed_at:
            student.program_completed_at = now
            student.save(update_fields=['program_completed_at'])

        return status_obj, True


def reset_survey(student, survey_type):
    """API (api_survey_reset_view) ve Django admin için ortak sıfırlama.

    - Son anket sıfırlanınca cevaplar + durum silinir ve program_completed_at
      temizlenir.
    - Ön anket, öğrencinin herhangi bir son anket verisi (cevap/durum) veya
      program_completed_at değeri varken sıfırlanamaz (409). Gerekçe: son
      anket ön anketin tamamlanmış olmasına bağlıdır; ön anketi sessizce
      silmek "ön anketsiz tamamlanmış son anket" gibi tutarsız bir durum
      bırakır, otomatik zincirleme silme ise araştırma verisi olan son
      anketi yöneticinin açık kararı olmadan yok eder. Yönetici önce son
      anketi, ardından ön anketi bilinçli olarak sıfırlamalıdır.
    """
    if survey_type not in VALID_SURVEY_TYPES:
        raise SurveyRuleError('invalid_survey_type', 'Geçersiz anket tipi.', status=400)

    with transaction.atomic():
        student = _lock_student(student)
        if survey_type == PRE_SURVEY:
            has_post_data = (
                SurveyStatus.objects.filter(student=student, survey_type=POST_SURVEY).exists()
                or SurveyResponse.objects.filter(student=student, survey_type=POST_SURVEY).exists()
                or student.program_completed_at is not None
            )
            if has_post_data:
                raise SurveyRuleError(
                    'post_survey_exists',
                    'Bu öğrencinin son anket verisi var; önce son anketi sıfırlayın, ardından ön anketi sıfırlayın.',
                    status=409,
                )

        SurveyResponse.objects.filter(student=student, survey_type=survey_type).delete()
        SurveyStatus.objects.filter(student=student, survey_type=survey_type).delete()

        if survey_type == POST_SURVEY and student.program_completed_at is not None:
            student.program_completed_at = None
            student.save(update_fields=['program_completed_at'])
