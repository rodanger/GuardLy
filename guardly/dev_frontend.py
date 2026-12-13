"""Solo desarrollo (DEBUG): sirve el panel desde el mismo puerto que Django.

Todo lo que no sea /api/, /admin/ o /static/ se reenvía al servidor de Vite, así el panel se
abre en http://localhost:8000. La recarga en caliente (websocket) va directa a Vite en :5173,
porque runserver no puede reenviar websockets (ver server.hmr.clientPort en vite.config.ts).
En producción el panel lo sirve nginx y esta vista ni siquiera se registra.
"""
import urllib.error
import urllib.request

from django.conf import settings
from django.http import HttpResponse
from django.views.decorators.http import require_safe

# Cabeceras de la respuesta de Vite que vale la pena conservar.
_PASS_HEADERS = ("Cache-Control", "ETag", "Last-Modified")


@require_safe
def vite_proxy(request):
    base = settings.GUARDLY_FRONTEND_DEV_URL.rstrip("/")
    req = urllib.request.Request(
        base + request.get_full_path(),
        # Host fijo: Vite rechaza hosts que no conoce (p. ej. "frontend" dentro de Docker).
        headers={"Accept": request.headers.get("Accept", "*/*"), "Host": "localhost"},
    )
    try:
        resp = urllib.request.urlopen(req, timeout=15)
    except urllib.error.HTTPError as e:  # 404, 500… de Vite: se devuelven tal cual
        resp = e
    except (urllib.error.URLError, TimeoutError):
        return HttpResponse(
            f"El panel (Vite) no responde en {base}.\n"
            "Arráncalo con `python manage.py runserver` (lo lanza solo) o `npm run dev` en frontend/.",
            status=502,
            content_type="text/plain; charset=utf-8",
        )
    with resp:
        out = HttpResponse(resp.read(), status=resp.status, content_type=resp.headers.get("Content-Type"))
        for h in _PASS_HEADERS:
            if resp.headers.get(h):
                out[h] = resp.headers[h]
    return out
