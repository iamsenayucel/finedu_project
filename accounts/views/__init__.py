"""accounts uygulamasının view'ları, alana göre modüllere bölünmüş:

    auth.py         giriş / çıkış / kayıt / sağlık kontrolü
    student.py      /api/me/, /api/profile/
    progress.py     /api/progress/ (tamamlama, puan sözleşmesi, rozet)
    content.py      Unit / Subtopic / Content yönetimi, video yükleme, sıralama
    teacher.py      sınıflar, öğrenci detayı, analitik
    admin_panel.py  kullanıcı yönetimi, admin raporu
    surveys.py      ön/son anket API'leri + admin anket sonuçları
    support.py      Değerler Köprüsü (destek tercihi)
    chatbot.py      AI asistan
    legacy.py       eski server-rendered view'lar (şablonları yok)

Yeni bir view ilgili modüle eklenir ve buradan da export edilir; böylece
accounts/urls.py ve finedu_core/urls.py ``from .views import ...`` ile
çalışmaya devam eder. Bir modül içindeki sabiti testte patch'lerken modülün
kendisini hedefleyin (ör. ``accounts.views.content.MAX_VIDEO_UPLOAD_BYTES``)
— bu paketteki yeniden-export'u patch'lemek view'ı etkilemez.
"""
from .admin_panel import api_admin_report_view, api_user_detail_view, api_users_view
from .auth import (
    LoginRateThrottle, ThrottledObtainAuthToken, api_health_view, api_logout_view,
    api_register_view,
)
from .chatbot import ChatbotRateThrottle, api_chatbot_view
from .content import (
    api_add_content_view, api_add_subtopic_view, api_content_detail_view, api_reorder_view,
    api_subtopic_detail_view, api_unit_detail_view, api_units_view,
)
from .legacy import dashboard_view, login_view, logout_view, unit_detail_view
from .progress import user_progress_api
from .student import api_profile_view, current_user_dashboard_api
from .support import (
    api_admin_support_preferences_view, api_admin_support_stats_view,
    api_student_support_preference_view, api_support_organizations_view,
)
from .surveys import (
    api_admin_survey_results_view, api_admin_survey_stats_view, api_survey_answer_view,
    api_survey_complete_view, api_survey_reset_view, api_survey_status_view,
)
from .teacher import (
    api_add_student_to_class, api_analytics_view, api_classrooms_view, api_student_detail_view,
)

__all__ = [
    # auth
    'LoginRateThrottle', 'ThrottledObtainAuthToken', 'api_health_view', 'api_logout_view',
    'api_register_view',
    # legacy
    'dashboard_view', 'login_view', 'logout_view', 'unit_detail_view',
    # student
    'api_profile_view', 'current_user_dashboard_api',
    # progress
    'user_progress_api',
    # content
    'api_add_content_view', 'api_add_subtopic_view', 'api_content_detail_view', 'api_reorder_view',
    'api_subtopic_detail_view', 'api_unit_detail_view', 'api_units_view',
    # teacher
    'api_add_student_to_class', 'api_analytics_view', 'api_classrooms_view', 'api_student_detail_view',
    # admin_panel
    'api_admin_report_view', 'api_user_detail_view', 'api_users_view',
    # surveys
    'api_admin_survey_results_view', 'api_admin_survey_stats_view', 'api_survey_answer_view',
    'api_survey_complete_view', 'api_survey_reset_view', 'api_survey_status_view',
    # support
    'api_admin_support_preferences_view', 'api_admin_support_stats_view',
    'api_student_support_preference_view', 'api_support_organizations_view',
    # chatbot
    'ChatbotRateThrottle', 'api_chatbot_view',
]
