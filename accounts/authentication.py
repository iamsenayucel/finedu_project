"""Absolute token lifetime; expiry never slides on API reads."""
from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from rest_framework.authentication import TokenAuthentication
from rest_framework.exceptions import AuthenticationFailed


def token_expires_at(token):
    return token.created + timedelta(seconds=settings.AUTH_TOKEN_TTL_SECONDS)


# DRF'nin hazır TokenAuthentication'ı token'ı sonsuza kadar geçerli sayıyor.
# Ben token'a, oluşturulduğu andan itibaren AUTH_TOKEN_TTL_SECONDS (varsayılan
# 8 saat) kadar ömür veriyorum. Süre her istekte uzamıyor: okul bilgisayarında
# açık unutulan bir oturum, kullanılmaya devam etse bile en geç bu sürede
# kapanıyor. Süresi dolan token'ı da veritabanından siliyorum.
class ExpiringTokenAuthentication(TokenAuthentication):
    def authenticate_credentials(self, key):
        user, token = super().authenticate_credentials(key)
        if timezone.now() >= token_expires_at(token):
            # Delete only the presented key, never a newer login's token.
            self.get_model().objects.filter(key=key).delete()
            raise AuthenticationFailed('Oturum süresi doldu. Lütfen yeniden giriş yapın.', code='token_expired')
        return user, token
