"""Kimlik doğrulama ve herkese açık uç noktalar: giriş (token rotasyonu +
IP throttle), çıkış (token iptali), kayıt (yalnızca STUDENT/TEACHER) ve
sağlık kontrolü (Render cold-start ısıtması)."""
import logging

from django.db import transaction
from rest_framework.authtoken.models import Token
from rest_framework.authtoken.views import ObtainAuthToken
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import AuthenticationFailed
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from ..authentication import token_expires_at
from ..models import CustomUser
from ..serializers import RegisterSerializer

logger = logging.getLogger(__name__)


class LoginRateThrottle(AnonRateThrottle):
    # /api/login/ brute-force koruması. AnonRateThrottle IP'ye (get_ident)
    # göre sınırlar ve yalnızca authenticate OLMAMIŞ istekleri sayar — login
    # denemesi zaten her zaman anonim olduğu için bu tam uyuyor. Oran
    # DEFAULT_THROTTLE_RATES['login'] içinde tanımlı (bkz. settings.py).
    scope = 'login'


class ThrottledObtainAuthToken(ObtainAuthToken):
    # Validate credentials with DRF, then rotate the account token atomically.
    throttle_classes = [LoginRateThrottle]
    # A stale Authorization header or Django session must not block a fresh login
    # or bypass the anonymous IP throttle.
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        authenticated = serializer.validated_data['user']
        with transaction.atomic():
            user = CustomUser.objects.select_for_update().get(pk=authenticated.pk)
            if not user.is_active or user.password != authenticated.password:
                raise AuthenticationFailed('Hesap bilgileri değişti. Lütfen yeniden giriş yapın.')
            Token.objects.filter(user=user).delete()
            token = Token.objects.create(user=user)
        response = Response({'token': token.key, 'expires_at': token_expires_at(token).isoformat()})
        response['Cache-Control'] = 'no-store'
        return response


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_logout_view(request):
    # Lock the same row as login. An old request can never delete a new key.
    with transaction.atomic():
        CustomUser.objects.select_for_update().get(pk=request.user.pk)
        Token.objects.filter(key=request.auth.key, user=request.user).delete()
    response = Response(status=204)
    response['Cache-Control'] = 'no-store'
    return response


# Not: Eski server-rendered register_view (ve accounts/forms.py'deki role
# kabul eden CustomUserCreationForm) güvenlik nedeniyle kaldırıldı —
# herkese açık kayıt yalnızca api_register_view (/api/register/) üzerinden.


# KULLANICI KAYIT API'Sİ (Herkese açık kayıt — yalnızca STUDENT/TEACHER oluşturabilir)
@api_view(['POST'])
@permission_classes([AllowAny]) # Herkesin kayıt olabilmesi için açık bırakıyoruz
def api_register_view(request):
    # Güvenlik: role dahil hiçbir alan request.data'dan ham okunmaz. Role
    # RegisterSerializer.PUBLIC_ROLES ile sınırlıdır — bu uç noktadan asla
    # ADMIN hesabı oluşturulamaz.
    serializer = RegisterSerializer(data=request.data)
    if not serializer.is_valid():
        errors = serializer.errors
        first_field = next(iter(errors))
        body = {'error': str(errors[first_field][0])}
        # Parola hataları (settings.AUTH_PASSWORD_VALIDATORS ihlalleri dahil)
        # tek tip döner: 'password_errors' listesi + okunabilir 'error' özeti.
        # Ham parola hiçbir zaman yanıta yazılmaz.
        if 'password' in errors:
            password_errors = [str(m) for m in errors['password']]
            body['password_errors'] = password_errors
            if first_field == 'password':
                body['error'] = ' '.join(password_errors)
        return Response(body, status=400)

    validated = serializer.validated_data
    try:
        # Serializer'ın parola politikasına karşı doğruladığı, yalnızca izin
        # verilen alanlardan kurulmuş kaydedilmemiş kullanıcı nesnesi.
        # set_password Django'nun yapılandırılmış hasher'ıyla hash'ler.
        user = validated['user']
        user.set_password(validated['password'])
        with transaction.atomic():
            user.save()
        return Response({'message': 'Kullanıcı başarıyla oluşturuldu!', 'user_id': user.id}, status=201)
    except Exception:
        # Örn. e-posta zaten kayıtlıysa (username=email üzerinden unique
        # constraint) burada IntegrityError yakalanır — ham DB hata metni
        # (ör. "UNIQUE constraint failed: ...") istemciye asla sızdırılmaz.
        logger.exception('Kullanıcı kaydı sırasında beklenmeyen hata oluştu.')
        return Response({'error': 'Kayıt işlemi gerçekleştirilemedi.'}, status=400)


@api_view(['GET'])
@permission_classes([AllowAny])
def api_health_view(request):
    return Response({'status': 'ok'})
