from datetime import timedelta
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient
from .models import CustomUser


class SessionLifecycleTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.user = CustomUser.objects.create_user(username='session', password='SessionPass!739', role='STUDENT')
        self.client = APIClient()

    def login(self):
        response = self.client.post('/api/login/', {'username': 'session', 'password': 'SessionPass!739'})
        self.assertEqual(response.status_code, 200)
        self.assertIn('expires_at', response.data)
        self.assertEqual(response['Cache-Control'], 'no-store')
        return response.data['token']

    def authorize(self, key):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {key}')

    def test_login_rotates_and_logout_revokes(self):
        old = self.login()
        self.authorize(old)
        new = self.login()
        self.assertNotEqual(old, new)
        self.assertEqual(self.client.get('/api/profile/').status_code, 401)
        self.assertEqual(self.client.post('/api/logout/').status_code, 401)
        self.authorize(new)
        self.assertEqual(self.client.get('/api/profile/').status_code, 200)
        self.assertEqual(self.client.post('/api/logout/').status_code, 204)
        self.assertEqual(self.client.get('/api/profile/').status_code, 401)

    @override_settings(AUTH_TOKEN_TTL_SECONDS=60)
    def test_expiry_and_fresh_login_with_expired_header(self):
        key = self.login()
        Token.objects.filter(key=key).update(created=timezone.now()-timedelta(seconds=61))
        self.authorize(key)
        self.assertEqual(self.client.get('/api/profile/').status_code, 401)
        self.assertFalse(Token.objects.filter(key=key).exists())
        self.authorize(self.login())
        self.assertEqual(self.client.get('/api/profile/').status_code, 200)

    def test_password_change_revokes_token(self):
        key = self.login()
        self.user.set_password('ChangedPass!739')
        self.user.save(update_fields=['password'])
        self.authorize(key)
        self.assertEqual(self.client.get('/api/profile/').status_code, 401)

    def test_deactivation_revokes_token(self):
        key = self.login()
        self.user.is_active = False
        self.user.save(update_fields=['is_active'])
        self.assertFalse(Token.objects.filter(key=key).exists())

    def test_django_session_cannot_bypass_api_token_expiry(self):
        self.client.force_login(self.user)
        self.assertEqual(self.client.get('/api/profile/').status_code, 401)
        self.assertEqual(self.client.get('/api/logout/').status_code, 401)
