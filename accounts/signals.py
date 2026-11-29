"""Invalidate API credentials when saved account credentials are changed.

Bir kullanıcının parolası değiştiğinde ya da hesabı pasife alındığında, o
hesabın açık oturumlarının (API token'ının) hemen geçersiz olmasını istedim.
pre_save'de neyin değiştiğine bakıyorum, kayıt başarılı olursa post_save'de
token'ı siliyorum. Not: QuerySet.update() sinyal tetiklemediği için parola veya
is_active değişikliklerini her zaman model.save() ile yapıyorum.
"""
from django.conf import settings
from django.db.models.signals import pre_save, post_save
from django.dispatch import receiver
from rest_framework.authtoken.models import Token


@receiver(pre_save, sender=settings.AUTH_USER_MODEL)
def remember_credential_change(sender, instance, raw=False, using='default', update_fields=None, **kwargs):
    instance._revoke_api_token = False
    if raw or not instance.pk:
        return
    fields = {'password', 'is_active'}
    if update_fields is not None:
        fields &= set(update_fields)
    if not fields:
        return
    previous = sender.objects.using(using).filter(pk=instance.pk).values(*fields).first()
    if previous:
        instance._revoke_api_token = (
            ('password' in fields and previous['password'] != instance.password)
            or ('is_active' in fields and not instance.is_active)
        )


@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def revoke_changed_credentials(sender, instance, raw=False, using='default', **kwargs):
    if not raw and getattr(instance, '_revoke_api_token', False):
        Token.objects.using(using).filter(user_id=instance.pk).delete()
        instance._revoke_api_token = False
