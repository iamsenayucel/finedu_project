"""Ön anket / son anket API'leri ve admin anket sonuçları. İş kuralları
(sözleşme, uygunluk, kilitleme, sıfırlama) accounts/surveys.py'de."""
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ..models import CustomUser, SurveyResponse, SurveyStatus
from ..permissions import IsAdmin, IsStudent
from ..serializers import SurveyAnswerSerializer, SurveyResetSerializer
from ..surveys import (
    VALID_SURVEY_TYPES, SurveyRuleError, answer_block_reason, complete_survey,
    reset_survey, save_answer, valid_answers,
)


# --- ÖN ANKET / SON ANKET API'LERİ ---
# Kurallar (sözleşme, uygunluk, kilitleme, sıfırlama) accounts/surveys.py'de;
# Django admin sıfırlaması da aynı fonksiyonu kullanır.

def _survey_error(exc):
    return Response(exc.as_response_data(), status=exc.status)


def _invalid_survey_type_response():
    return Response({'error': 'Geçersiz anket tipi.', 'code': 'invalid_survey_type'}, status=400)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_survey_status_view(request, survey_type):
    if survey_type not in VALID_SURVEY_TYPES:
        return _invalid_survey_type_response()

    status_obj = SurveyStatus.objects.filter(student=request.user, survey_type=survey_type).first()
    is_completed = bool(status_obj and status_obj.is_completed)
    block = None if is_completed else answer_block_reason(request.user, survey_type)

    return Response({
        'survey_type': survey_type,
        'is_completed': is_completed,
        'completed_at': status_obj.completed_at.isoformat() if status_obj and status_obj.completed_at else None,
        # Yalnızca sözleşmeye uyan cevaplar döner; uyumsuz eski kayıtlar
        # silinmez ama "cevaplanmış" gibi de gösterilmez.
        'answers': valid_answers(request.user, survey_type),
        'can_answer': not is_completed and block is None,
        'blocked_reason': block.code if block else None,
    })


@api_view(['POST'])
@permission_classes([IsStudent])
def api_survey_answer_view(request, survey_type):
    if survey_type not in VALID_SURVEY_TYPES:
        return _invalid_survey_type_response()

    serializer = SurveyAnswerSerializer(data=request.data, context={'survey_type': survey_type})
    if not serializer.is_valid():
        return Response(
            {'error': 'Geçersiz cevap.', 'code': 'invalid_answer', 'details': serializer.errors},
            status=400,
        )

    question_id = serializer.validated_data['question_id']
    selected_option = serializer.validated_data['selected_option']
    try:
        save_answer(request.user, survey_type, question_id, selected_option)
    except SurveyRuleError as exc:
        return _survey_error(exc)
    return Response({'status': 'saved', 'question_id': question_id, 'selected_option': selected_option})


@api_view(['POST'])
@permission_classes([IsStudent])
def api_survey_complete_view(request, survey_type):
    if survey_type not in VALID_SURVEY_TYPES:
        return _invalid_survey_type_response()

    try:
        status_obj, newly_completed = complete_survey(request.user, survey_type)
    except SurveyRuleError as exc:
        return _survey_error(exc)

    return Response({
        'status': 'completed' if newly_completed else 'already_completed',
        'completed_at': status_obj.completed_at.isoformat() if status_obj.completed_at else None,
    })


@api_view(['POST'])
@permission_classes([IsAdmin])
def api_survey_reset_view(request, survey_type):
    # Yalnızca sistem yöneticileri, test/gerekli durumlarda bir öğrencinin anket
    # sonuçlarını sıfırlayabilir (öğrenci kendi sonucunu asla değiştiremez).
    if survey_type not in VALID_SURVEY_TYPES:
        return _invalid_survey_type_response()

    serializer = SurveyResetSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(
            {'error': 'Geçersiz istek.', 'code': 'invalid_request', 'details': serializer.errors},
            status=400,
        )

    student = get_object_or_404(CustomUser, id=serializer.validated_data['student_id'], role='STUDENT')
    try:
        reset_survey(student, survey_type)
    except SurveyRuleError as exc:
        return _survey_error(exc)
    return Response({'status': 'reset'})


@api_view(['GET'])
@permission_classes([IsAdmin])
def api_admin_survey_results_view(request, survey_type):
    if survey_type not in VALID_SURVEY_TYPES:
        return Response({'error': 'Geçersiz anket tipi.'}, status=400)

    statuses = SurveyStatus.objects.filter(survey_type=survey_type).select_related('student')

    student_query = request.query_params.get('student')
    if student_query:
        statuses = statuses.filter(
            Q(student__first_name__icontains=student_query) |
            Q(student__last_name__icontains=student_query) |
            Q(student__email__icontains=student_query) |
            Q(student__student_code__icontains=student_query)
        )

    grade_level = request.query_params.get('grade_level')
    if grade_level:
        statuses = statuses.filter(student__grade_level=grade_level)

    completed_only = request.query_params.get('completed_only')
    if completed_only == 'true':
        statuses = statuses.filter(is_completed=True)

    statuses = statuses.order_by('-completed_at')

    try:
        page = max(1, int(request.query_params.get('page', 1)))
    except (TypeError, ValueError):
        page = 1
    try:
        page_size = min(100, max(1, int(request.query_params.get('page_size', 20))))
    except (TypeError, ValueError):
        page_size = 20

    total_count = statuses.count()
    start = (page - 1) * page_size
    page_items = list(statuses[start:start + page_size])

    responses = SurveyResponse.objects.filter(
        survey_type=survey_type,
        student_id__in=[s.student_id for s in page_items],
    ).values('student_id', 'question_id', 'selected_option')
    answers_by_student: dict = {}
    for r in responses:
        answers_by_student.setdefault(r['student_id'], {})[r['question_id']] = r['selected_option']

    results = [{
        'student_id': s.student_id,
        'student_name': f"{s.student.first_name} {s.student.last_name}".strip() or s.student.username,
        'student_email': s.student.email,
        'student_code': s.student.student_code,
        'grade_level': s.student.grade_level,
        'is_completed': s.is_completed,
        'completed_at': s.completed_at.isoformat() if s.completed_at else None,
        'answers': answers_by_student.get(s.student_id, {}),
    } for s in page_items]

    return Response({
        'results': results,
        'count': total_count,
        'page': page,
        'page_size': page_size,
        'total_pages': (total_count + page_size - 1) // page_size if total_count else 0,
    })


@api_view(['GET'])
@permission_classes([IsAdmin])
def api_admin_survey_stats_view(request, survey_type):
    if survey_type not in VALID_SURVEY_TYPES:
        return Response({'error': 'Geçersiz anket tipi.'}, status=400)

    total_started = SurveyStatus.objects.filter(survey_type=survey_type).count()
    total_completed = SurveyStatus.objects.filter(survey_type=survey_type, is_completed=True).count()

    completed_student_ids = SurveyStatus.objects.filter(
        survey_type=survey_type, is_completed=True
    ).values_list('student_id', flat=True)

    option_counts = (
        SurveyResponse.objects
        .filter(survey_type=survey_type, student_id__in=completed_student_ids)
        .values('question_id', 'selected_option')
        .annotate(count=Count('id'))
        .order_by('question_id', 'selected_option')
    )

    by_question: dict = {}
    for row in option_counts:
        by_question.setdefault(row['question_id'], []).append({
            'option': row['selected_option'],
            'count': row['count'],
        })

    return Response({
        'survey_type': survey_type,
        'total_started': total_started,
        'total_completed': total_completed,
        'by_question': by_question,
    })
