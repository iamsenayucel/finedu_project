"""Admin paneli: kullanıcı listeleme/silme ve platform raporu
(/api/admin-report/). Anket ve Değerler Köprüsü admin uç noktaları kendi
modüllerinde (surveys.py, support.py)."""
from datetime import timedelta

from django.db.models import Avg, Count, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from ..models import Content, CustomUser, UserProgress
from ..permissions import IsAdmin
from ..serializers import UserSerializer


@api_view(['GET'])
@permission_classes([IsAdmin])
def api_users_view(request):
    users = CustomUser.objects.all()
    serializer = UserSerializer(users, many=True)
    return Response(serializer.data)


@api_view(['DELETE'])
@permission_classes([IsAdmin])
def api_user_detail_view(request, pk):
    user_to_delete = get_object_or_404(CustomUser, pk=pk)
    
    # Adminin yanlışlıkla kendisini silmesini engelliyoruz
    if user_to_delete.id == request.user.id:
        return Response({'error': 'Kendinizi silemezsiniz!'}, status=400)
        
    user_to_delete.delete()
    return Response(status=204)


@api_view(['GET'])
@permission_classes([IsAdmin])
def api_admin_report_view(request):
    today = timezone.now().date()
    week_ago = today - timedelta(days=7)

    students = CustomUser.objects.filter(role='STUDENT')
    total_students = students.count()
    active_this_week = students.filter(last_activity_date__gte=week_ago).count()

    all_progress = UserProgress.objects.filter(is_completed=True)
    total_completions = all_progress.count()
    avg_score = all_progress.aggregate(avg=Avg('score'))['avg']
    avg_score = round(avg_score, 1) if avg_score else 0

    # --- Son 7 günlük aktivite ---
    daily_activity = []
    for i in range(6, -1, -1):
        day = today - timedelta(days=i)
        count = UserProgress.objects.filter(
            is_completed=True,
            date_completed__date=day
        ).count()
        daily_activity.append({'date': day.strftime('%d.%m'), 'count': count})

    # --- İçerik performansı (tüm içerikler) ---
    # N+1 fix (AŞAMA 4, MEASURED): önceki hali her Content için 3 ayrı sorgu
    # (count + Sum aggregate + Avg aggregate) çalıştırıyordu. Aynı üç değer
    # artık tek bir annotate edilmiş sorguda hesaplanıyor — sonuç kontratı
    # (content_stats öğelerinin alanları/anlamı) değişmedi.
    contents = Content.objects.select_related('subtopic__unit').annotate(
        completions=Count('userprogress', filter=Q(userprogress__is_completed=True), distinct=True),
        play_count=Sum('userprogress__play_count', filter=Q(userprogress__is_completed=True)),
        avg_score_raw=Avg('userprogress__score', filter=Q(userprogress__is_completed=True)),
    )
    content_stats = []
    for c in contents:
        content_stats.append({
            'id': c.id,
            'title': c.title,
            'type': c.content_type,
            'unit': c.subtopic.unit.title,
            'completions': c.completions,
            'play_count': c.play_count or 0,
            'avg_score': round(c.avg_score_raw, 1) if c.avg_score_raw else 0,
        })
    content_stats.sort(key=lambda x: x['completions'], reverse=True)

    # --- Risk altındaki öğrenciler (7+ gün inaktif veya hiç giriş yapmamış) ---
    at_risk = students.filter(
        last_activity_date__lt=week_ago
    ).values('id', 'first_name', 'last_name', 'email', 'last_activity_date', 'grade_level')
    never_active = students.filter(last_activity_date__isnull=True).values(
        'id', 'first_name', 'last_name', 'email', 'last_activity_date', 'grade_level'
    )

    at_risk_list = []
    for s in list(at_risk) + list(never_active):
        last = s['last_activity_date']
        at_risk_list.append({
            'id': s['id'],
            'name': f"{s['first_name']} {s['last_name']}".strip() or s['email'],
            'email': s['email'],
            'grade_level': s['grade_level'],
            'last_active': last.strftime('%d.%m.%Y') if last else 'Hiç giriş yapmadı',
            'days_inactive': (today - last).days if last else None,
        })
    at_risk_list.sort(key=lambda x: (x['days_inactive'] is None, x['days_inactive'] or 999), reverse=True)

    # --- Sınıf seviyesi dağılımı ---
    grade_dist = list(
        students.values('grade_level')
        .annotate(count=Count('id'))
        .order_by('-count')
    )
    grade_labels = {
        'PRIMARY': 'İlkokul', 'MIDDLE': 'Ortaokul', 'HIGH': 'Lise',
        'UNIVERSITY_FINANCE': 'Üniversite (Finans)', 'UNIVERSITY_GENERAL': 'Üniversite (Genel)',
        None: 'Belirtilmemiş',
    }
    for g in grade_dist:
        g['label'] = grade_labels.get(g['grade_level'], g['grade_level'])

    # --- Top 10 öğrenci ---
    # N+1 fix (AŞAMA 4, MEASURED): `s.total_score` property'si her öğrenci
    # için ayrı bir aggregate sorgusu çalıştırıyordu. CustomUser.total_score
    # ile birebir aynı hesaplama (is_completed filtresi yok, bkz. models.py)
    # artık tek bir annotate edilmiş sorguda yapılıyor.
    top_students = []
    for s in students.annotate(computed_total_score=Sum('userprogress__score')):
        top_students.append({
            'name': f"{s.first_name} {s.last_name}".strip() or s.username,
            'total_score': s.computed_total_score or 0,
            'streak_days': s.streak_days,
            'grade_level': grade_labels.get(s.grade_level, s.grade_level),
        })
    top_students.sort(key=lambda x: x['total_score'], reverse=True)
    top_students = top_students[:10]

    return Response({
        'summary': {
            'total_students': total_students,
            'active_this_week': active_this_week,
            'total_completions': total_completions,
            'avg_score': avg_score,
        },
        'daily_activity': daily_activity,
        'content_stats': content_stats[:20],
        'at_risk': at_risk_list[:20],
        'grade_distribution': grade_dist,
        'top_students': top_students,
    })
