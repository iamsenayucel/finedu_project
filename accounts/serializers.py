from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import translation
from rest_framework import serializers
from .models import CustomUser, Unit, Subtopic, Content, UserProgress, SupportOrganization, StudentSupportPreference
from .game_registry import game_choices

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomUser
        fields = ['id', 'username', 'email', 'first_name', 'last_name', 'role', 'grade_level', 'student_code']


class RegisterSerializer(serializers.Serializer):
    # Public kayıt yalnızca STUDENT/TEACHER oluşturabilir. ADMIN buradan asla
    # üretilemez (bkz. production security audit — privilege escalation fix).
    PUBLIC_ROLES = ('STUDENT', 'TEACHER')

    email = serializers.EmailField()
    # trim_whitespace=False: DRF CharField varsayılanı baştaki/sondaki
    # boşlukları sessizce kırpar; kullanıcı " parola " yazdıysa hash'lenen
    # değer "parola" olur ve kullanıcının yazdığı parola ile giriş yapılamaz.
    # Parola metni olduğu gibi korunur (Django'nun SetPasswordForm /
    # UserCreationForm'u ve DRF'in AuthTokenSerializer'ı da strip etmez).
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    first_name = serializers.CharField(required=False, allow_blank=True, default='')
    last_name = serializers.CharField(required=False, allow_blank=True, default='')
    role = serializers.ChoiceField(choices=PUBLIC_ROLES, default='STUDENT')
    grade_level = serializers.ChoiceField(
        choices=CustomUser.GRADE_CHOICES, required=False, allow_null=True, default=None
    )

    def validate(self, attrs):
        # Parola politikasının tek kaynağı settings.AUTH_PASSWORD_VALIDATORS'tır;
        # burada ayrı bir kural tanımlanmaz. Benzerlik kontrolünün
        # (UserAttributeSimilarityValidator) çalışması için kayıt verisinden
        # henüz kaydedilmemiş bir kullanıcı nesnesi kurulur. Yalnızca açıkça
        # izin verilen alanlar kullanılır — is_staff/is_superuser vb. asla
        # istemciden alınmaz; role PUBLIC_ROLES ile sınırlıdır.
        user = CustomUser(
            username=attrs['email'],  # username = email eşlemesi
            email=attrs['email'],
            first_name=attrs.get('first_name', ''),
            last_name=attrs.get('last_name', ''),
            role=attrs['role'],
            grade_level=attrs.get('grade_level'),
        )
        # Platform dili Türkçe; LANGUAGE_CODE'u global değiştirmeden
        # Django'nun kendi Türkçe çevirilerini kullanıyoruz. Mesajlar
        # override bloğu içinde metne çevrilir (lazy verbose_name dahil).
        with translation.override('tr'):
            try:
                validate_password(attrs['password'], user=user)
            except DjangoValidationError as exc:
                messages = [str(m) for m in exc.messages]
                raise serializers.ValidationError({'password': messages})

        attrs['user'] = user
        return attrs


class ContentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Content
        # DİKKAT: 'video_file' buraya eklendi!
        fields = ['id', 'title', 'content_type', 'video_file', 'game_file_path', 'order', 'game_code']

# Yeni: Alt Başlıkları JSON'a Çevirici
class SubtopicSerializer(serializers.ModelSerializer):
    contents = ContentSerializer(many=True, read_only=True) # İçerikleri alt başlığa bağladık
    class Meta:
        model = Subtopic
        fields = ['id', 'title', 'order', 'contents']

# Güncellenmiş Ünite Çevirici
class UnitSerializer(serializers.ModelSerializer):
    subtopics = SubtopicSerializer(many=True, read_only=True) # Alt başlıkları üniteye bağladık
    class Meta:
        model = Unit
        fields = ['id', 'title', 'target_grade', 'badge_name', 'badge_image', 'subtopics']

class UserProgressSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProgress
        fields = ['id', 'student', 'content', 'is_completed', 'score', 'date_completed']


# --- WRITE ENDPOINT INPUT CONTRACT'LARI ---
# Bu serializer'lar business logic taşımaz; yalnızca ilgili view'ın kabul
# ettiği alanları, tiplerini ve (varsa) choice kısıtlarını doğrulanabilir
# hale getirir. Asıl akış (nesne oluşturma/güncelleme, 404/403 kararları)
# view içinde, öncekiyle aynı şekilde kalır.

class SubtopicCreateSerializer(serializers.Serializer):
    unitId = serializers.IntegerField()
    title = serializers.CharField(max_length=200)


class ContentCreateSerializer(serializers.Serializer):
    subtopicId = serializers.IntegerField()
    contentTitle = serializers.CharField(max_length=200)
    contentType = serializers.ChoiceField(choices=Content.CONTENT_TYPES)
    # game_code isteğe bağlı: VIDEO içerikte gönderilmeyebilir/boş gönderilebilir.
    game_code = serializers.ChoiceField(
        choices=game_choices(), required=False, allow_null=True, allow_blank=True,
    )


class ContentUpdateSerializer(serializers.Serializer):
    # PUT burada halihazırda kısmi güncelleme gibi davranıyor (yalnızca
    # gönderilen alanlar değişir) — bu davranış korunuyor, tüm alanlar
    # isteğe bağlı bırakıldı.
    contentTitle = serializers.CharField(max_length=200, required=False)
    contentType = serializers.ChoiceField(choices=Content.CONTENT_TYPES, required=False)
    game_code = serializers.ChoiceField(
        choices=game_choices(), required=False, allow_null=True, allow_blank=True,
    )


class ReorderItemSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    order = serializers.IntegerField()


class ReorderSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=['UNIT', 'SUBTOPIC', 'CONTENT'])
    # Boş/eksik 'items' önceki davranışta no-op (200) sayılıyordu; bu
    # davranış korunuyor.
    items = ReorderItemSerializer(many=True, required=False, default=list)


class StrictIntegerField(serializers.IntegerField):
    """Yalnızca gerçek JSON tam sayısını kabul eder.

    DRF'nin IntegerField'ı "50", 50.0 ve True gibi değerleri sessizce int'e
    çeviriyor; ilerleme/puan yazımında bu, yanlış tipteki verinin kabul
    edilmesi demek. Frontend her zaman JSON number gönderiyor.
    """

    def to_internal_value(self, data):
        if isinstance(data, bool) or not isinstance(data, int):
            self.fail('invalid')
        return super().to_internal_value(data)


class ProgressCreateSerializer(serializers.Serializer):
    # Yalnızca tip/temel aralık kontrolü. İçeriğe bağlı kurallar (sınıf
    # seviyesi, sıralı kilit, oyuna özgü azami puan, videoda puan yasağı)
    # veritabanı gerektirdiği ve farklı HTTP durum kodları döndüğü için
    # views.user_progress_api içinde uygulanıyor.
    content_id = StrictIntegerField(min_value=1)
    score = StrictIntegerField(min_value=0, required=False, allow_null=True)


class SupportOrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = SupportOrganization
        fields = ['id', 'name', 'description', 'impact_text', 'logo_url', 'display_order']


class StudentSupportPreferenceSerializer(serializers.ModelSerializer):
    organization = SupportOrganizationSerializer(read_only=True)

    class Meta:
        model = StudentSupportPreference
        fields = ['id', 'organization', 'selected_at']

class StrictStringField(serializers.CharField):
    """Yalnızca JSON string kabul eder.

    DRF CharField sayı/float değerleri sessizce string'e çevirir (1 -> "1");
    anket sözleşmesinde yanlış veri tipi açıkça reddedilmelidir. Boşluk
    kırpma da kapalıdır: " A " geçerli bir seçenek anahtarı değildir.
    """

    default_error_messages = {'invalid': 'Metin (string) bekleniyor.'}

    def __init__(self, **kwargs):
        kwargs.setdefault('trim_whitespace', False)
        super().__init__(**kwargs)

    def to_internal_value(self, data):
        if not isinstance(data, str):
            self.fail('invalid')
        return super().to_internal_value(data)


class SurveyAnswerSerializer(serializers.Serializer):
    """Ön/son anket cevabı. survey_type context ile verilir.

    Soru kimliği ve seçenek anahtarı accounts/surveys.py SURVEY_CONTRACT'a
    göre doğrulanır.
    """

    question_id = StrictStringField(max_length=10)
    selected_option = StrictStringField(max_length=5)

    def validate(self, attrs):
        from .surveys import SURVEY_CONTRACT

        questions = SURVEY_CONTRACT[self.context['survey_type']]
        question_id = attrs['question_id']
        if question_id not in questions:
            raise serializers.ValidationError({'question_id': 'Bu ankette böyle bir soru yok.'})
        if attrs['selected_option'] not in questions[question_id]:
            raise serializers.ValidationError({'selected_option': 'Bu seçenek bu soruya ait değil.'})
        return attrs


class SurveyResetSerializer(serializers.Serializer):
    student_id = StrictIntegerField(min_value=1)
