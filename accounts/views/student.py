"""Giriş yapmış kullanıcının kendi verisi: /api/me/ (dashboard) ve
/api/profile/."""
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ..models import Unit, UserProgress
from ..serializers import UnitSerializer, UserSerializer
from ..surveys import completed_required_content_ids, required_content_ids


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def current_user_dashboard_api(request):
    user = request.user

    if user.role == 'STUDENT':
        user.update_streak()

    user_data = dict(UserSerializer(user).data)

    user_data['total_score'] = user.total_score
    user_data['earned_badges'] = user.earned_badges
    user_data['streak_days'] = user.streak_days
    user_data['date_joined'] = user.date_joined.strftime('%d.%m.%Y')
    user_data['program_completed_at'] = user.program_completed_at.isoformat() if user.program_completed_at else None

    if user.role == 'STUDENT':
        # Yalnızca öğrencinin kendi seviyesine ait içerikler sayılır — başka
        # seviyedeki ilerlemeler son anket koşulunu karşılamadığı gibi
        # (bkz. accounts/surveys.py) buradaki sayaca da eklenmez.
        required_ids = required_content_ids(user)
        user_data['completed_count'] = len(completed_required_content_ids(user, required_ids))
        user_data['total_content_count'] = len(required_ids)

    units = Unit.objects.filter(target_grade=user.grade_level).order_by('order', 'id').prefetch_related('subtopics__contents')
    units_data = UnitSerializer(units, many=True).data

    return Response({
        'user': user_data,
        'units': units_data
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_profile_view(request):
    user = request.user
    required_ids = required_content_ids(user)
    completed_count = len(completed_required_content_ids(user, required_ids))
    total_count = len(required_ids)
    completed_units = 0
    completed_content_ids = set(UserProgress.objects.filter(student=user, is_completed=True).values_list('content_id', flat=True))
    units = Unit.objects.filter(target_grade=user.grade_level).prefetch_related('subtopics__contents')
    for unit in units:
        unit_content_ids = [c.id for s in unit.subtopics.all() for c in s.contents.all()]
        if unit_content_ids and all(cid in completed_content_ids for cid in unit_content_ids):
            completed_units += 1

    return Response({
        'first_name': user.first_name,
        'last_name': user.last_name,
        'email': user.email,
        'role': user.role,
        'grade_level': user.grade_level,
        'student_code': user.student_code,
        'total_score': user.total_score,
        'earned_badges': user.earned_badges,
        'streak_days': user.streak_days,
        'date_joined': user.date_joined.strftime('%d.%m.%Y'),
        'completed_count': completed_count,
        'total_content_count': total_count,
        'completed_units': completed_units,
        'total_units': units.count(),
    })
