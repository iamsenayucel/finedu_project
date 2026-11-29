"""/api/progress/: içerik tamamlama, puan sözleşmesi, ünite içi sıra kilidi,
rozet ve seri (streak) güncellemesi. Testler: accounts/test_progress.py."""
from django.db import IntegrityError, transaction
from django.db.models import F
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from ..game_registry import get_max_score
from ..models import Content, CustomUser, UserBadge, UserProgress
from ..permissions import ReadAuthenticatedWriteStudent
from ..serializers import ProgressCreateSerializer


def _progress_error(status, code, message, **extra):
    # /api/progress/ reddetme yanıtları: Türkçe 'error' (doğrudan kullanıcıya
    # gösterilebilir) + makinece okunabilir 'code' (frontend ayrımı için).
    return Response({'error': message, 'code': code, **extra}, status=status)


def _ordered_unit_content_ids(unit_id):
    # UnitDetail.tsx'teki kilit sırasının birebir aynısı: frontend
    # /api/units/<id>/ yanıtındaki alt konuları (Subtopic.Meta.ordering =
    # ['order', 'id']) ve her alt konunun içeriklerini (Content.Meta.ordering
    # = ['order', 'id']) bu sırayla düzleştirip index N'yi N-1'e bağlıyor.
    # Eşit 'order' değerlerinde id sırası belirleyici.
    return list(
        Content.objects.filter(subtopic__unit_id=unit_id)
        .order_by('subtopic__order', 'subtopic__id', 'order', 'id')
        .values_list('id', flat=True)
    )


@api_view(['GET', 'POST'])
@permission_classes([ReadAuthenticatedWriteStudent])
def user_progress_api(request):
    if request.method == 'GET':
        # Öğrencinin tamamladığı içeriklerin detaylarını (Puanlarıyla birlikte) gönder
        progress_data = UserProgress.objects.filter(student=request.user, is_completed=True).values('content_id', 'score', 'content__title')
        return Response(list(progress_data))

    # --- POST: yalnızca STUDENT (ReadAuthenticatedWriteStudent) ---
    # Kurallar (sırasıyla; ilk ihlal edilen kural yanıtı belirler ve HİÇBİR
    # kayıt yazılmaz):
    #   1) Gövde tipi/biçimi: content_id pozitif tam sayı, score yoksa/null
    #      ya da negatif olmayan tam sayı (400).
    #   2) İçerik var olmalı (404).
    #   3) İçeriğin ünitesi öğrencinin grade_level'ı ile aynı olmalı (403).
    #   4) Puan sözleşmesi: VIDEO puan alamaz; GAME puanı
    #      0..GAME_MAX_SCORES[game_code] aralığında olmalı (400).
    #   5) İlk tamamlamada ünite içi sıradaki bir önceki içerik tamamlanmış
    #      olmalı (403). Zaten tamamlanmış içeriğin tekrarı bu kontrole
    #      takılmaz (yeni kayıt oluşturmaz, yalnızca play_count artar).
    #      Üniteler arası kilit YOK (frontend'de de yok).
    serializer = ProgressCreateSerializer(data=request.data)
    if not serializer.is_valid():
        return _progress_error(
            400, 'invalid_payload',
            'Geçersiz ilerleme verisi: içerik kimliği ve puan tam sayı olmalıdır.',
            fields=serializer.errors,
        )
    content_id = serializer.validated_data['content_id']
    score = serializer.validated_data.get('score')

    content = Content.objects.select_related('subtopic__unit').filter(pk=content_id).first()
    if content is None:
        return _progress_error(404, 'content_not_found', 'İçerik bulunamadı.')
    unit = content.subtopic.unit

    if not request.user.grade_level or unit.target_grade != request.user.grade_level:
        return _progress_error(403, 'grade_mismatch', 'Bu içerik sınıf seviyene uygun değil.')

    if score is not None:
        if content.content_type != 'GAME':
            return _progress_error(400, 'score_not_allowed', 'Video içerikleri puan kazandırmaz.')
        max_score = get_max_score(content.game_code)
        if max_score is None:
            return _progress_error(400, 'game_not_scoreable', 'Bu oyun için puan kaydı tanımlı değil.')
        if score > max_score:
            return _progress_error(
                400, 'score_out_of_range',
                f'Bu oyunun puanı 0 ile {max_score} arasında olmalıdır.',
                max_score=max_score,
            )

    with transaction.atomic():
        # Öğrenci satırını kilitle: aynı öğrencinin eşzamanlı ilerleme
        # istekleri (çift tıklama, iki sekme) sıra kontrolü, ilk-puan yazımı
        # ve rozet sayımı boyunca sıraya girer (PostgreSQL). SQLite'ta
        # select_for_update etkisizdir ama SQLite yazmaları zaten serileştirir.
        student = CustomUser.objects.select_for_update().get(pk=request.user.pk)

        ordered_ids = _ordered_unit_content_ids(unit.id)
        progress = UserProgress.objects.filter(student=student, content=content).first()
        already_completed = progress is not None and progress.is_completed

        if not already_completed:
            index = ordered_ids.index(content.id)
            if index > 0:
                previous_done = UserProgress.objects.filter(
                    student=student, content_id=ordered_ids[index - 1], is_completed=True,
                ).exists()
                if not previous_done:
                    return _progress_error(
                        403, 'content_locked',
                        'Bu içeriği tamamlamak için önce bir önceki içeriği tamamlamalısın.',
                    )

        first_completion = False
        if progress is None:
            try:
                # İç atomic = savepoint: unique constraint ihlali dış
                # transaction'ı bozmadan yakalanabilsin.
                with transaction.atomic():
                    progress = UserProgress.objects.create(
                        student=student, content=content, is_completed=True, score=score,
                    )
                first_completion = True
            except IntegrityError:
                # Kilidin olmadığı bir backend'de eşzamanlı istek satırı
                # bizden önce oluşturdu → bu istek bir tekrar sayılır.
                progress = UserProgress.objects.get(student=student, content=content)
                already_completed = progress.is_completed
        elif not progress.is_completed:
            # Satır var ama tamamlanmamış (API dışı oluşturulmuş olabilir):
            # bu ilk tamamlamadır. Varsa mevcut puan korunur.
            progress.is_completed = True
            if progress.score is None:
                progress.score = score
            progress.save(update_fields=['is_completed', 'score'])
            first_completion = True

        if not first_completion:
            # Tekrar oynama: puan ASLA değişmez (ilk puan korunur, None da
            # olsa sonradan doldurulmaz). Sayaç DB seviyesinde atomik artırılır
            # — read-modify-write yarışında artış kaybolmaz.
            UserProgress.objects.filter(pk=progress.pk).update(play_count=F('play_count') + 1)

        # --- ROZET: ünitedeki TÜM içerikler tamamlandıysa (bir kez) ---
        earned_new_badge = False
        if ordered_ids:
            completed_in_unit = UserProgress.objects.filter(
                student=student, content_id__in=ordered_ids, is_completed=True,
            ).count()
            if completed_in_unit == len(ordered_ids):
                # Unique constraint + get_or_create (kendi savepoint'iyle)
                # mükerrer rozeti engeller.
                _, earned_new_badge = UserBadge.objects.get_or_create(student=student, unit=unit)

        student.update_streak()
        progress.refresh_from_db(fields=['score', 'play_count'])

    return Response({
        'status': 'success',
        'content_id': content.id,
        'first_completion': first_completion,
        'score': progress.score,
        'play_count': progress.play_count,
        'earned_new_badge': earned_new_badge,
        'streak_days': student.streak_days,
    })
