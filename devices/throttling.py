"""Throttles del agente y de la ingesta. Los contadores viven en la caché por defecto
(ver DJANGO_CACHE_BACKEND: con varios workers hay que usar una caché compartida)."""
from rest_framework.throttling import SimpleRateThrottle

from guardly.security_log import security_event

from .models import Device


class LoggedThrottleMixin:
    def allow_request(self, request, view):
        allowed = super().allow_request(request, view)
        if not allowed:
            device = request.auth if isinstance(request.auth, Device) else None
            security_event("throttled", request, scope=self.scope, device_id=device.pk if device else None)
        return allowed


class EnrollThrottle(LoggedThrottleMixin, SimpleRateThrottle):
    """Por IP: limita la fuerza bruta sobre los códigos de vinculación."""

    scope = "enroll"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class DeviceRateThrottle(LoggedThrottleMixin, SimpleRateThrottle):
    """Por dispositivo autenticado: un token filtrado no puede saturar el servidor.
    El agente legítimo hace ~4 peticiones/min (heartbeat, órdenes, uso, eventos)."""

    scope = "agent"

    def get_cache_key(self, request, view):
        if not isinstance(request.auth, Device):
            return None
        return self.cache_format % {"scope": self.scope, "ident": request.auth.pk}


class DnsIngestThrottle(EnrollThrottle):
    scope = "dns_ingest"


class OAuthThrottle(EnrollThrottle):
    """Por IP: intentos de login con Google."""

    scope = "oauth"
