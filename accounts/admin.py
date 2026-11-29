from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin
from .models import (
    CustomUser, Classroom, Unit, Subtopic, Content, UserProgress, UserBadge,
    SurveyResponse, SurveyStatus, SupportOrganization, StudentSupportPreference,
)
from .surveys import POST_SURVEY, SurveyRuleError, reset_survey

# CustomUser modelimizi Django'nun standart kullanıcı paneline uyarlıyoruz
@admin.register(CustomUser)
class CustomUserAdmin(UserAdmin):
    # Kendi eklediğimiz alanları (role, grade_level vb.) panele dahil ediyoruz
    fieldsets = UserAdmin.fieldsets + (
        ('FinEdu Özel Bilgiler', {'fields': ('role', 'grade_level', 'student_code')}),
    )
    # Listede görünmesini istediğimiz sütunlar
    list_display = ('username', 'email', 'role', 'grade_level', 'student_code')

# Diğer tüm modellerimizi basitçe panele kaydediyoruz
admin.site.register(Classroom)
admin.site.register(Unit)
admin.site.register(Subtopic)
admin.site.register(Content)
admin.site.register(UserProgress)
admin.site.register(UserBadge)


class _ReadOnlySurveyAdminMixin:
    """Anket kayıtları admin'de yalnızca görüntülenir.

    Doğrudan ekleme/düzenleme/silme, API'nin uyguladığı kuralları (sözleşme
    doğrulaması, tamamlanmış anketin değiştirilememesi, program_completed_at
    tutarlılığı) atlatırdı. Değişiklik için tek yol, accounts.surveys.reset_survey
    kullanan "sıfırla" eylemidir (API sıfırlamasıyla aynı kurallar).
    """

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(SurveyResponse)
class SurveyResponseAdmin(_ReadOnlySurveyAdminMixin, admin.ModelAdmin):
    list_display = ('student', 'survey_type', 'question_id', 'selected_option', 'answered_at')
    list_filter = ('survey_type', 'question_id')
    search_fields = ('student__username', 'student__student_code')


@admin.register(SurveyStatus)
class SurveyStatusAdmin(_ReadOnlySurveyAdminMixin, admin.ModelAdmin):
    list_display = ('student', 'survey_type', 'is_completed', 'completed_at')
    list_filter = ('survey_type', 'is_completed')
    search_fields = ('student__username', 'student__student_code')
    actions = ['reset_survey']

    def has_reset_permission(self, request):
        # Model silme yetkisi olan yöneticiler sıfırlayabilir (superuser dahil).
        opts = self.opts
        return request.user.has_perm(f'{opts.app_label}.delete_{opts.model_name}')

    @admin.action(description="Seçili anket durumlarını sıfırla (cevaplarla birlikte)", permissions=['reset'])
    def reset_survey(self, request, queryset):
        # Aynı öğrencinin hem son hem ön anketi seçildiyse önce son anket
        # sıfırlanır; böylece ön anket sıfırlaması kuralı (son anket verisi
        # varken ön anket sıfırlanamaz) gereksiz yere tetiklenmez.
        targets = sorted(
            {(s.student_id, s.survey_type) for s in queryset},
            key=lambda t: (t[0], 0 if t[1] == POST_SURVEY else 1),
        )
        students = {u.pk: u for u in CustomUser.objects.filter(pk__in={t[0] for t in targets})}

        done, refused = 0, []
        for student_id, survey_type in targets:
            student = students[student_id]
            try:
                reset_survey(student, survey_type)
                done += 1
            except SurveyRuleError as exc:
                refused.append(f"{student.username} ({survey_type}): {exc.message}")

        if done:
            self.message_user(request, f"{done} anket kaydı sıfırlandı.", messages.SUCCESS)
        for line in refused:
            self.message_user(request, f"Sıfırlanmadı — {line}", messages.WARNING)


@admin.register(SupportOrganization)
class SupportOrganizationAdmin(admin.ModelAdmin):
    list_display = ('name', 'is_active', 'display_order', 'updated_at')
    list_filter = ('is_active',)
    search_fields = ('name',)
    ordering = ('display_order', 'id')


@admin.register(StudentSupportPreference)
class StudentSupportPreferenceAdmin(admin.ModelAdmin):
    list_display = ('student', 'organization', 'is_active', 'selected_at')
    list_filter = ('is_active', 'organization')
    search_fields = ('student__username', 'student__student_code', 'student__email')