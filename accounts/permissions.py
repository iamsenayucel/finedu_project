from rest_framework.permissions import BasePermission, SAFE_METHODS


# Bu sınıflar yalnızca global rol kontrolünü (request.user.role) merkezileştirir.
# Kaynak sahipliği (ör. bir öğretmenin yalnızca kendi sınıfındaki öğrenciye
# erişebilmesi) burada DEĞİL, ilgili view içindeki scoped queryset/filter
# üzerinden sağlanmaya devam eder — bkz. accounts/views.py
# api_student_detail_view (Classroom.teacher=request.user ile scoped queryset).


class IsAdmin(BasePermission):
    message = 'Yetkiniz yok'

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == 'ADMIN')


class IsTeacher(BasePermission):
    message = 'Yetkiniz yok'

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == 'TEACHER')


class IsStudent(BasePermission):
    message = 'Yetkiniz yok'

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == 'STUDENT')


class ReadAuthenticatedWriteStudent(BasePermission):
    """Okuma (GET/HEAD/OPTIONS): kimliği doğrulanmış herkes.
    Yazma: yalnızca STUDENT. Kaynak sahipliği view içinde
    (student=request.user ile) sağlanır."""
    message = 'Yalnızca öğrenciler ilerleme kaydedebilir.'

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        if request.method in SAFE_METHODS:
            return True
        return request.user.role == 'STUDENT'
