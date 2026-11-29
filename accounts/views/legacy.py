"""Eski server-rendered Django view'ları (finedu_core/urls.py). Şablonları
repoda yok; React uygulaması bunları kullanmaz — fiilen ölü kod, yalnızca
URL'ler kırılmasın diye duruyor."""
from django.contrib.auth import login, logout
from django.contrib.auth.forms import AuthenticationForm
from django.shortcuts import get_object_or_404, redirect, render

from ..models import Unit


# Kullanıcı Giriş Sayfası
def login_view(request):
    if request.method == 'POST':
        form = AuthenticationForm(request, data=request.POST)
        if form.is_valid():
            user = form.get_user()
            login(request, user)
            return redirect('dashboard')
    else:
        form = AuthenticationForm()
    
    # Form elemanlarına Bootstrap class'ı ekliyoruz
    for field in form.fields:
        form.fields[field].widget.attrs.update({'class': 'form-control'})
        
    return render(request, 'login.html', {'form': form})

# Kullanıcı Çıkış İşlemi
def logout_view(request):
    logout(request)
    return redirect('login') # Çıkış yapınca giriş sayfasına at

def dashboard_view(request):
    # Eğer giriş yapılmamışsa login'e gönder
    if not request.user.is_authenticated:
        return redirect('login')

    context = {}

    # EĞER GİREN KİŞİ ÖĞRENCİ İSE:
    if request.user.role == 'STUDENT':

        # Öğrencinin seviyesine (İlkokul) uygun üniteleri filtrele
        student_units = Unit.objects.filter(target_grade=request.user.grade_level)
        context['units'] = student_units

    return render(request, 'dashboard.html', context)

def unit_detail_view(request, unit_id):
    if not request.user.is_authenticated:
        return redirect('login')
    
    # URL'den gelen ID'ye göre o spesifik üniteyi buluruz
    unit = get_object_or_404(Unit, id=unit_id)
    
    context = {
        'unit': unit,
    }
    return render(request, 'unit_detail.html', context)
