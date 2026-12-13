from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path

admin.site.site_header = "GuardLy · Parental Control"
admin.site.site_title = "GuardLy"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("guardly.api_urls")),
]

if settings.DEBUG and settings.GUARDLY_FRONTEND_DEV_URL:
    # Desarrollo: el resto de rutas (panel React) se reenvían a Vite. Ver guardly/dev_frontend.py.
    from guardly.dev_frontend import vite_proxy

    # Grupos sin captura: uno con captura se pasaría como argumento extra a la vista.
    urlpatterns.append(re_path(r"^(?!(?:api|admin|static)(?:/|$)).*$", vite_proxy))
elif settings.GUARDLY_SERVE_FRONTEND:
    # Producción sin nginx: el panel (React SPA) responde cualquier otra ruta con su index.html.
    from django.views.decorators.cache import never_cache
    from django.views.static import serve

    # never_cache: index.html apunta a los assets con hash del último build; si el navegador lo
    # guardara en caché, tras un despliegue pediría assets que ya no existen (pantalla en blanco).
    urlpatterns.append(
        re_path(r"^(?!(?:api|admin|static)(?:/|$)).*$", never_cache(serve),
                {"path": "index.html", "document_root": settings.WHITENOISE_ROOT})
    )
