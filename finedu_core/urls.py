from django.contrib import admin
from django.urls import path, include
from accounts.views import dashboard_view, login_view, logout_view, unit_detail_view, ThrottledObtainAuthToken
from django.conf import settings
from django.conf.urls.static import static


# Kök URL'ler. React uygulaması yalnızca /api/ altındaki JSON uçlarını
# (accounts/urls.py) ve /api/login/'i kullanıyor. /admin/ Django'nun kendi
# yönetim paneli. login/, logout/, dashboard/, unit/ ise projenin ilk
# sürümünden kalan sunucu tarafı sayfalar; şablonları artık repoda olmadığı
# için fiilen kullanılmıyorlar.
urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('accounts.urls')),

    # GÜVENLİK: Eski server-rendered '/register/' yolu (register_view +
    # role alanını istemciden kabul eden CustomUserCreationForm) kaldırıldı —
    # anonim kullanıcı bu yolla ADMIN hesabı oluşturabiliyordu. Herkese açık
    # tek kayıt yolu /api/register/'dır (RegisterSerializer: yalnızca
    # STUDENT/TEACHER). Geri eklemeyin; bkz. accounts.tests.LegacyRegisterRouteClosedTests.
    path('login/', login_view, name='login'),
    path('logout/', logout_view, name='logout'),
    path('dashboard/', dashboard_view, name='dashboard'),
    path('unit/<int:unit_id>/', unit_detail_view, name='unit_detail'),
    # DRF'nin ObtainAuthToken'ı brute-force koruması için throttle'lı alt
    # sınıf üzerinden bağlanıyor (bkz. accounts.views.ThrottledObtainAuthToken).
    path('api/login/', ThrottledObtainAuthToken.as_view(), name='api_token_auth'),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)