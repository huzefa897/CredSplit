from django.conf import settings
from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import SimpleRouter

from accounts.views import me
from groups.views import GroupViewSet

from .views import health_check, readiness_check

# Register viewsets here: router.register("things", ThingViewSet, basename="thing").
router = SimpleRouter()
router.register("groups", GroupViewSet, basename="group")

urlpatterns = [
    path(settings.ADMIN_PATH, admin.site.urls),
    path("api/v1/health/", health_check, name="health"),
    path("api/v1/ready/", readiness_check, name="ready"),
    path("api/v1/me/", me, name="me"),
    path("api/v1/", include("statements.urls")),
    path("api/v1/", include("assignments.urls")),
    path("api/v1/", include(router.urls)),
]
