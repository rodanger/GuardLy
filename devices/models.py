import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import models
from django.utils import timezone


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def hash_enrollment_code(code: str) -> str:
    """Normaliza (espacios, mayúsculas) y hashea el código que teclea el padre en la tablet."""
    return hash_token(code.strip().upper())


class Child(models.Model):
    parent = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="children")
    name = models.CharField(max_length=80)
    birth_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "hijo/a"
        verbose_name_plural = "hijos/as"
        ordering = ["name"]

    def __str__(self):
        return self.name


class Device(models.Model):
    """Tablet/teléfono con el GuardLy Agent instalado."""

    ENROLLMENT_TTL = timedelta(minutes=15)

    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name="devices")
    name = models.CharField(max_length=80)
    model = models.CharField(max_length=120, blank=True)
    android_version = models.CharField(max_length=20, blank=True)
    agent_version = models.CharField(max_length=20, blank=True)

    # Autenticación del agente: solo se guarda el hash del token.
    token_hash = models.CharField(max_length=64, unique=True, null=True, blank=True, editable=False)
    # Solo el SHA-256 del código de vinculación (como con el token): no se guarda en claro.
    enrollment_code_hash = models.CharField(max_length=64, unique=True, null=True, blank=True, editable=False)
    enrollment_expires_at = models.DateTimeField(null=True, blank=True, editable=False)
    enrolled_at = models.DateTimeField(null=True, blank=True)

    fcm_token = models.TextField(blank=True)
    is_device_owner = models.BooleanField(default=False)
    is_locked = models.BooleanField(default=False)

    # Último estado reportado por heartbeat
    last_seen = models.DateTimeField(null=True, blank=True)
    battery_level = models.PositiveSmallIntegerField(null=True, blank=True)
    storage_total_bytes = models.BigIntegerField(null=True, blank=True)
    storage_free_bytes = models.BigIntegerField(null=True, blank=True)
    foreground_app = models.CharField(max_length=255, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "dispositivo"
        ordering = ["child__name", "name"]

    def __str__(self):
        return f"{self.name} ({self.child})"

    @property
    def is_online(self) -> bool:
        if not self.last_seen:
            return False
        return (timezone.now() - self.last_seen).total_seconds() < settings.GUARDLY_OFFLINE_AFTER

    def new_enrollment_code(self) -> str:
        code = "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(8))
        self.enrollment_code_hash = hash_enrollment_code(code)
        self.enrollment_expires_at = timezone.now() + self.ENROLLMENT_TTL
        self.save(update_fields=["enrollment_code_hash", "enrollment_expires_at"])
        return code

    def issue_token(self) -> str:
        """Genera un token nuevo (invalida el anterior). Devuelve el valor en claro una sola vez."""
        raw = secrets.token_urlsafe(40)
        self.token_hash = hash_token(raw)
        self.enrollment_code_hash = None
        self.enrollment_expires_at = None
        self.enrolled_at = timezone.now()
        self.save(update_fields=["token_hash", "enrollment_code_hash", "enrollment_expires_at", "enrolled_at"])
        return raw


class DeviceCommand(models.Model):
    class Type(models.TextChoices):
        LOCK = "lock", "Bloquear ahora"
        UNLOCK = "unlock", "Desbloquear"
        SYNC_POLICY = "sync_policy", "Sincronizar reglas"

    class Status(models.TextChoices):
        PENDING = "pending", "Pendiente"
        DELIVERED = "delivered", "Entregada"
        DONE = "done", "Ejecutada"
        FAILED = "failed", "Fallida"

    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="commands")
    type = models.CharField(max_length=20, choices=Type.choices)
    payload = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    result = models.TextField(blank=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    delivered_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "orden"
        verbose_name_plural = "órdenes"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["device", "status"])]

    def __str__(self):
        return f"{self.get_type_display()} → {self.device} [{self.status}]"
