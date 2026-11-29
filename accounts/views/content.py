"""İçerik hiyerarşisi yönetimi: Unit → Subtopic → Content (VIDEO/GAME)
listeleme, ekleme (video yükleme doğrulamasıyla), düzenleme, silme ve
sıralama."""
import logging
import os

from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from ..models import Content, Subtopic, Unit
from ..permissions import IsAdmin
from ..serializers import (
    ContentCreateSerializer, ContentUpdateSerializer, ReorderSerializer,
    SubtopicCreateSerializer, UnitSerializer,
)

logger = logging.getLogger(__name__)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def api_units_view(request):
    # GET: Tüm üniteleri listele
    if request.method == 'GET':
        units = Unit.objects.all().prefetch_related('subtopics__contents')
        serializer = UnitSerializer(units, many=True)
        return Response(serializer.data)
    
    # POST: Yeni ünite ekle
    elif request.method == 'POST':
        if request.user.role != 'ADMIN':
            return Response({'error': 'Yetkiniz yok'}, status=403)

        serializer = UnitSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=201)
        else:
            return Response(serializer.errors, status=400)


# Alt Başlık (Subtopic) Ekleme API'si
@api_view(['POST'])
@permission_classes([IsAdmin])
def api_add_subtopic_view(request):
    serializer = SubtopicCreateSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=400)
    data = serializer.validated_data
    try:
        unit = Unit.objects.get(id=data['unitId'])
        subtopic = Subtopic.objects.create(
            unit=unit,
            title=data['title'],
            order=1
        )
        return Response({'message': 'Alt başlık eklendi!', 'id': subtopic.id}, status=201)
    except Unit.DoesNotExist:
        return Response({'error': 'Ünite bulunamadı.'}, status=404)
    except Exception:
        logger.exception('Alt başlık eklenirken beklenmeyen hata oluştu.')
        return Response({'error': 'Alt başlık eklenirken bir hata oluştu.'}, status=400)


# Video yükleme kontratı: mevcut frontend (AdminPanel.tsx) <input type="file">
# için accept="video/mp4,video/x-m4v,video/*" kullanıyor — yani en azından
# mp4/m4v açıkça destekleniyor, "video/*" ile tarayıcı genel video türlerine
# izin veriyor. Ürün için kesin/nihai format listesi başka bir yerde
# belgelenmediğinden, bu genel web-uyumlu (HTML5 <video> ile oynatılabilen)
# formatlarla sınırlı güvenli bir allow-list kullanılıyor. Format desteği
# genişletilmek istenirse bu liste güncellenmelidir (OPEN QUESTION: nihai
# ürün kararı repository dışında netleştirilmeli).
ALLOWED_VIDEO_EXTENSIONS = {'.mp4', '.webm', '.mov', '.m4v'}
ALLOWED_VIDEO_CONTENT_TYPES = {
    'video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v',
}
# 100MB: repository içinde belgelenmiş bir ürün limiti yok (OPEN QUESTION).
# Bu, tipik bir ders videosu için makul ama üst sınıra yakın olmayan,
# muhafazakar bir varsayılan değerdir; kesin değer ürün kararı gerektirir.
MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024


def _validate_video_file(video_file):
    """Geçersizse kullanıcıya gösterilecek hata metnini, geçerliyse None döner.

    NOT: content_type tarayıcı/istemci tarafından bildiriliyor, yani tek
    başına güvenilir bir güvenlik sınırı değil — bu yüzden extension ve
    boyut kontrolüyle birlikte katmanlı olarak kullanılıyor.
    """
    ext = os.path.splitext(video_file.name or '')[1].lower()
    if ext not in ALLOWED_VIDEO_EXTENSIONS:
        return 'Desteklenmeyen video formatı. İzin verilenler: ' + ', '.join(sorted(ALLOWED_VIDEO_EXTENSIONS))
    if video_file.content_type not in ALLOWED_VIDEO_CONTENT_TYPES:
        return 'Desteklenmeyen dosya türü.'
    if video_file.size > MAX_VIDEO_UPLOAD_BYTES:
        return f'Dosya çok büyük. Maksimum boyut: {MAX_VIDEO_UPLOAD_BYTES // (1024 * 1024)}MB.'
    return None


# İçerik (Video/Oyun) Ekleme API'si (GERÇEK DOSYA YÜKLEMELİ)
@api_view(['POST'])
@permission_classes([IsAdmin])
def api_add_content_view(request):
    serializer = ContentCreateSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=400)
    data = serializer.validated_data
    try:
        subtopic = Subtopic.objects.get(id=data['subtopicId'])
        video_file = request.FILES.get('video_file')
        game_code = data.get('game_code')

        # Backend, frontend validation'ına güvenmez: video_file varsa
        # sunucu tarafında da doğrulanır. Geçersiz dosya durumunda hiçbir
        # Content satırı oluşturulmaz (bkz. AŞAMA 1 upload regression testleri).
        if video_file is not None:
            validation_error = _validate_video_file(video_file)
            if validation_error:
                return Response({'error': validation_error}, status=400)

        Content.objects.create(
            subtopic=subtopic,
            title=data.get('contentTitle'),
            content_type=data.get('contentType'),
            video_file=video_file,
            game_code=game_code,
            order=1
        )
        return Response({'message': 'İçerik başarıyla eklendi!'}, status=201)

    except Subtopic.DoesNotExist:
        return Response({'error': 'Seçilen alt başlık bulunamadı.'}, status=404)
    except Exception:
        logger.exception('İçerik eklenirken beklenmeyen hata oluştu.')
        return Response({'error': 'İçerik eklenirken bir hata oluştu.'}, status=400)
    
    
# Ünite Detay, Düzenleme ve Silme
@api_view(['GET', 'PUT', 'DELETE']) # GET eklendi
@permission_classes([IsAuthenticated])
def api_unit_detail_view(request, pk):
    unit = get_object_or_404(Unit, pk=pk)
    
    # 1. OKUMA (GET): Öğrenci, Öğretmen veya Admin fark etmeksizin herkes okuyabilir
    if request.method == 'GET':
        serializer = UnitSerializer(unit)
        return Response(serializer.data)
        
    # 2. GÜNCELLEME ve SİLME: Sadece ADMIN yapabilir
    if request.user.role != 'ADMIN': 
        return Response({'error': 'Yetkisiz işlem!'}, status=403)
        
    if request.method == 'PUT':
        serializer = UnitSerializer(unit, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data)
        return Response(serializer.errors, status=400)
        
    elif request.method == 'DELETE':
        unit.delete()
        return Response(status=204)

# Alt Başlık Düzenleme ve Silme
@api_view(['PUT', 'DELETE'])
@permission_classes([IsAdmin])
def api_subtopic_detail_view(request, pk):
    subtopic = get_object_or_404(Subtopic, pk=pk)

    if request.method == 'PUT':
        subtopic.title = request.data.get('title', subtopic.title)
        subtopic.save()
        return Response({'message': 'Alt başlık güncellendi'})

    elif request.method == 'DELETE':
        subtopic.delete()
        return Response(status=204)

# İçerik Düzenleme ve Silme
@api_view(['PUT', 'DELETE'])
@permission_classes([IsAdmin])
def api_content_detail_view(request, pk):
    content = get_object_or_404(Content, pk=pk)

    if request.method == 'PUT':
        serializer = ContentUpdateSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=400)
        data = serializer.validated_data
        if 'contentTitle' in data:
            content.title = data['contentTitle']
        if 'contentType' in data:
            content.content_type = data['contentType']
        # NOT: Content modelinde artık 'video_url' alanı yok (bkz. migration
        # 0004_remove_content_video_url_content_video_file) — video yalnızca
        # video_file üzerinden yönetiliyor. Var olmayan alana yazmak
        # AttributeError/500 üretiyordu, bu satır bu yüzden kaldırıldı.
        # YENİ: Düzenleme yaparken de oyun kodunu güncelle
        if 'game_code' in data:
            content.game_code = data['game_code']
        content.save()
        return Response({'message': 'İçerik güncellendi'})

    elif request.method == 'DELETE':
        content.delete()
        return Response(status=204)


@api_view(['POST'])
@permission_classes([IsAdmin])
def api_reorder_view(request):
    serializer = ReorderSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=400)

    item_type = serializer.validated_data['type']
    items = serializer.validated_data['items']
    model_by_type = {'UNIT': Unit, 'SUBTOPIC': Subtopic, 'CONTENT': Content}
    model = model_by_type[item_type]

    try:
        for item in items:
            model.objects.filter(id=item['id']).update(order=item['order'])
        return Response({'message': 'Sıralama başarıyla kaydedildi!'})
    except Exception:
        logger.exception('Sıralama kaydedilirken beklenmeyen hata oluştu.')
        return Response({'error': 'Sıralama kaydedilirken bir hata oluştu.'}, status=400)
