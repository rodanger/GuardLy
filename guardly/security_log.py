"""Formato JSON para logs y helper para eventos de seguridad."""
import json
import logging
from datetime import datetime, timezone

_STD_ATTRS = set(vars(logging.LogRecord("", 0, "", 0, "", (), None))) | {"message", "asctime"}

security_logger = logging.getLogger("guardly.security")


class JsonFormatter(logging.Formatter):
    """Una línea JSON por registro; los campos pasados en `extra=` se incluyen tal cual."""

    def format(self, record):
        out = {
            "ts": datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "msg": record.getMessage(),
        }
        out.update({k: v for k, v in vars(record).items() if k not in _STD_ATTRS and not k.startswith("_")})
        if record.exc_info:
            out["exc"] = self.formatException(record.exc_info)
        return json.dumps(out, default=str, ensure_ascii=False)


def client_ip(request) -> str:
    """IP del cliente respetando REST_FRAMEWORK['NUM_PROXIES'] (misma lógica que los throttles)."""
    from rest_framework.throttling import BaseThrottle

    return BaseThrottle().get_ident(request)


def security_event(event: str, request=None, level=logging.WARNING, **fields) -> None:
    """Registra un evento de seguridad. Nunca pasar tokens ni claves en `fields`."""
    if request is not None:
        fields.setdefault("ip", client_ip(request))
        fields.setdefault("path", request.path)
    security_logger.log(level, event, extra={"event": event, **fields})
