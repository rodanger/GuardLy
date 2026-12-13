"""Envío de notificaciones push.

Backends (settings.GUARDLY_PUSH_BACKEND):
  - "log": solo registra en el log lo que se enviaría (desarrollo / Fase 1).
  - "fcm": Firebase Cloud Messaging — se implementa en la Fase 2 junto con el agente Android.
"""
import logging

from django.conf import settings

logger = logging.getLogger("guardly.push")


def push_to_device(device, data: dict) -> bool:
    """Despierta al agente para que recoja órdenes / política. Devuelve True si se envió."""
    backend = settings.GUARDLY_PUSH_BACKEND
    if backend == "log":
        logger.info("[push→device %s] %s (fcm_token=%s)", device.pk, data, "sí" if device.fcm_token else "no")
        return True
    raise NotImplementedError(f"Backend de push '{backend}' aún no implementado")


def notify_parent(alert) -> bool:
    """Avisa al padre de una alerta nueva."""
    backend = settings.GUARDLY_PUSH_BACKEND
    if backend == "log":
        logger.info("[alerta→padre %s] %s: %s", alert.child.parent_id, alert.kind, alert.title)
        return True
    raise NotImplementedError(f"Backend de push '{backend}' aún no implementado")
