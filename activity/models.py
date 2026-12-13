from django.db import models

from devices.models import Child, Device


class AppUsage(models.Model):
    """Tiempo en primer plano por app y día (el agente envía el acumulado del día)."""

    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="app_usage")
    date = models.DateField()
    package_name = models.CharField(max_length=255)
    app_label = models.CharField(max_length=120, blank=True)
    foreground_seconds = models.PositiveIntegerField(default=0)
    last_used = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "uso de app"
        verbose_name_plural = "uso de apps"
        ordering = ["-date", "-foreground_seconds"]
        constraints = [models.UniqueConstraint(fields=["device", "date", "package_name"], name="uniq_usage_day")]

    def __str__(self):
        return f"{self.date} {self.package_name}: {self.foreground_seconds // 60} min"


class DnsEvent(models.Model):
    class Source(models.TextChoices):
        NEXTDNS = "nextdns", "NextDNS"
        PIHOLE = "pihole", "Pi-hole"
        AGENT = "agent", "Agente"

    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name="dns_events")
    device = models.ForeignKey(Device, null=True, blank=True, on_delete=models.SET_NULL, related_name="dns_events")
    timestamp = models.DateTimeField(db_index=True)
    domain = models.CharField(max_length=253, db_index=True)
    blocked = models.BooleanField(default=False)
    category = models.CharField(max_length=60, blank=True)
    reason = models.CharField(max_length=120, blank=True)
    source = models.CharField(max_length=10, choices=Source.choices, default=Source.NEXTDNS)

    class Meta:
        verbose_name = "consulta DNS"
        verbose_name_plural = "consultas DNS"
        ordering = ["-timestamp"]
        indexes = [models.Index(fields=["child", "-timestamp"]), models.Index(fields=["child", "blocked", "-timestamp"])]

    def __str__(self):
        return f"{'⛔' if self.blocked else '✓'} {self.domain}"


class AgentEvent(models.Model):
    """Eventos crudos reportados por el agente (instalaciones, intentos de manipulación, etc.)."""

    class Type(models.TextChoices):
        APP_INSTALLED = "app_installed", "App instalada"
        APP_REMOVED = "app_removed", "App desinstalada"
        BLOCKED_APP_OPENED = "blocked_app_opened", "Intentó abrir app bloqueada"
        LIMIT_REACHED = "limit_reached", "Límite de tiempo alcanzado"
        TAMPER_ATTEMPT = "tamper_attempt", "Intento de manipulación"
        BOOT = "boot", "Encendido"
        OTHER = "other", "Otro"

    device = models.ForeignKey(Device, on_delete=models.CASCADE, related_name="events")
    type = models.CharField(max_length=30, choices=Type.choices)
    timestamp = models.DateTimeField()
    data = models.JSONField(default=dict, blank=True)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "evento del agente"
        verbose_name_plural = "eventos del agente"
        ordering = ["-timestamp"]

    def __str__(self):
        return f"{self.get_type_display()} @ {self.timestamp:%Y-%m-%d %H:%M}"


class Alert(models.Model):
    class Kind(models.TextChoices):
        APP_APPROVAL = "app_approval", "Aprobar app"
        DOMAIN_BLOCKED = "domain_blocked", "Sitio bloqueado"
        LIMIT_REACHED = "limit_reached", "Límite alcanzado"
        TAMPER = "tamper", "Intento de manipulación"
        DEVICE_OFFLINE = "device_offline", "Tablet sin conexión"
        INFO = "info", "Info"

    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name="alerts")
    device = models.ForeignKey(Device, null=True, blank=True, on_delete=models.SET_NULL, related_name="alerts")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    title = models.CharField(max_length=160)
    message = models.TextField(blank=True)
    data = models.JSONField(default=dict, blank=True)
    is_read = models.BooleanField(default=False)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolution = models.CharField(max_length=20, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "alerta"
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["child", "is_read", "-created_at"])]

    def __str__(self):
        return self.title
