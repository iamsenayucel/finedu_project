"""Öğretmen uç noktaları: sınıflar, sınıfa öğrenci ekleme, öğrenci detayı ve
içerik tamamlama analitiği. Öğretmen yalnızca kendi sınıflarını görür."""
from django.db.models import Count, Prefetch, Q, Sum
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ..models import Classroom, Content, CustomUser, Unit, UserProgress
from ..permissions import IsTeacher


@api_view(['GET', 'POST'])
@permission_classes([IsTeacher])
def api_classrooms_view(request):
    if request.method == 'GET':
        # N+1 düzeltmesi (düzeltme öncesi ölçüm: 3 öğrenci=12 sorgu, 20 öğrenci=63 sorgu
        # — öğrenci başına 3 sorgu: completed count, grade seviyesine göre
        # toplam içerik sayısı, total_score). Öğrenci başına sorgu yerine:
        # - completed/total_score tek annotate edilmiş prefetch sorgusunda,
        # - grade_level başına toplam içerik sayısı yalnızca bir kez
        #   hesaplanıp (aynı seviyedeki tüm öğrenciler arasında paylaşılıp)
        #   önbelleğe alınıyor.
        classrooms = list(
            Classroom.objects.filter(teacher=request.user).order_by('-created_at').prefetch_related(
                Prefetch(
                    'students',
                    queryset=CustomUser.objects.annotate(
                        completed_count=Count('userprogress', filter=Q(userprogress__is_completed=True), distinct=True),
                        computed_total_score=Sum('userprogress__score'),
                    ),
                )
            )
        )

        grade_levels = {s.grade_level for c in classrooms for s in c.students.all()}
        content_count_by_grade = {
            grade: Content.objects.filter(subtopic__unit__target_grade=grade).count()
            for grade in grade_levels
        }

        data = []
        for c in classrooms:
            students_data = []
            for s in c.students.all():
                total = content_count_by_grade.get(s.grade_level, 0)
                prog = int((s.completed_count / total) * 100) if total > 0 else 0

                students_data.append({
                    'id': s.id, 'first_name': s.first_name, 'last_name': s.last_name,
                    'student_code': s.student_code, 'progress': prog,
                    'total_score': s.computed_total_score or 0, 'streak_days': s.streak_days,
                })
            data.append({'id': c.id, 'name': c.name, 'grade_level': c.grade_level, 'students': students_data})
        return Response(data)
        
    elif request.method == 'POST':
        Classroom.objects.create(name=request.data.get('name'), grade_level=request.data.get('grade_level'), teacher=request.user)
        return Response({'message': 'Sınıf oluşturuldu!'}, status=201)

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def api_add_student_to_class(request, pk):
    classroom = get_object_or_404(Classroom, pk=pk, teacher=request.user)
    try:
        student = CustomUser.objects.get(student_code=request.data.get('student_code'), role='STUDENT')
        classroom.students.add(student)
        return Response({'message': f'{student.first_name} sınıfa başarıyla eklendi!'})
    except CustomUser.DoesNotExist:
        return Response({'error': 'Bu koda sahip bir öğrenci bulunamadı.'}, status=404)

@api_view(['GET'])
@permission_classes([IsTeacher])
def api_student_detail_view(request, student_id):
    # Ownership zorunlu: teacher yalnızca kendi classroom'una kayıtlı
    # öğrencinin detayını görebilir (bkz. api_add_student_to_class'taki
    # aynı desen — Classroom.teacher=request.user).
    student = get_object_or_404(
        CustomUser.objects.filter(role='STUDENT', enrolled_classes__teacher=request.user).distinct(),
        id=student_id,
    )
    
    # DÜZELTME: user=student yerine student=student yapıldı
    completed_qs = UserProgress.objects.filter(student=student, is_completed=True)
    completed_titles = [p.content.title for p in completed_qs if p.content]
    
    # DÜZELTME: user=student yerine student=student yapıldı
    last_prog = UserProgress.objects.filter(student=student).last()
    last_watched = last_prog.content.title if last_prog and last_prog.content else "Henüz bir eğitime başlamadı."
    
    # Kazanılan Rozetler (Eğer ünitedeki tüm içerikler bittiyse)
    earned_badges = []
    completed_content_ids = set(completed_qs.values_list('content_id', flat=True))
    units = Unit.objects.filter(target_grade=student.grade_level).prefetch_related('subtopics__contents')
    for unit in units:
        unit_content_ids = [c.id for s in unit.subtopics.all() for c in s.contents.all()]
        if unit_content_ids and all(cid in completed_content_ids for cid in unit_content_ids):
            if unit.badge_name: earned_badges.append(unit.badge_name)
                
    total_contents = Content.objects.filter(subtopic__unit__target_grade=student.grade_level).count()
    progress_percent = int((len(completed_titles) / total_contents) * 100) if total_contents > 0 else 0
    
    return Response({
        'first_name': student.first_name, 'last_name': student.last_name,
        'completed_contents': completed_titles, 'last_watched': last_watched,
        'earned_badges': earned_badges, 'progress_percent': progress_percent
    })

@api_view(['GET'])
@permission_classes([IsTeacher])
def api_analytics_view(request):
    classrooms = Classroom.objects.filter(teacher=request.user)
    students = CustomUser.objects.filter(enrolled_classes__in=classrooms, role='STUDENT').distinct()

    if not students.exists():
        return Response([])

    grade_levels = students.values_list('grade_level', flat=True).distinct()
    contents = Content.objects.filter(subtopic__unit__target_grade__in=grade_levels).select_related('subtopic__unit').annotate(
        completed=Count('userprogress', filter=Q(userprogress__student__in=students, userprogress__is_completed=True))
    )[:30]

    student_count = students.count()
    result = []
    for content in contents:
        rate = round((content.completed / student_count) * 100) if student_count > 0 else 0
        result.append({
            'content_id': content.id,
            'content_title': content.title,
            'content_type': content.content_type,
            'unit_title': content.subtopic.unit.title,
            'completed_count': content.completed,
            'total_students': student_count,
            'completion_rate': rate,
        })

    result.sort(key=lambda x: x['completion_rate'])
    return Response(result[:15])
