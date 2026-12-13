from django.conf import settings
from django.db import models

from devices.models import Child


class Policy(models.Model):
    """Ajustes generales por hijo/a (uno a uno)."""

    child = models.OneToOneField(Child, on_delete=models.CASCADE, related_name="policy")
    require_app_approval = models.BooleanField(default=True, help_text="Apps nuevas quedan bloqueadas hasta aprobarlas.")
    block_unknown_sources = models.BooleanField(default=True, help_text="Impide instalar APKs fuera de Play Store.")
    block_factory_reset = models.BooleanField(default=True)
    block_safe_mode = models.BooleanField(default=True)
    safe_search = models.BooleanField(default=True)
    blocked_categories = models.JSONField(default=list, blank=True, help_text='Ej: ["porn", "gambling", "dating"]')
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "política"
        verbose_name_plural = "políticas"

    def __str__(self):
        return f"Política de {self.child}"


class AppRule(models.Model):
    class Status(models.TextChoices):
        ALLOWED = "allowed", "Permitida"
        BLOCKED = "blocked", "Bloqueada"
        PENDING = "pending", "Pendiente de aprobación"

    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name="app_rules")
    package_name = models.CharField(max_length=255)
    app_label = models.CharField(max_length=120, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    daily_limit_minutes = models.PositiveIntegerField(null=True, blank=True, help_text="Vacío = sin límite propio.")
    always_allowed = models.BooleanField(default=False, help_text="Disponible incluso fuera de horario (p. ej. teléfono, escuela).")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "regla de app"
        verbose_name_plural = "reglas de apps"
        ordering = ["app_label", "package_name"]
        constraints = [models.UniqueConstraint(fields=["child", "package_name"], name="uniq_app_rule")]

    def __str__(self):
        return f"{self.app_label or self.package_name}: {self.status}"


class DomainRule(models.Model):
    class Action(models.TextChoices):
        ALLOW = "allow", "Permitir"
        BLOCK = "block", "Bloquear"

    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name="domain_rules")
    domain = models.CharField(max_length=253)
    action = models.CharField(max_length=5, choices=Action.choices)
    note = models.CharField(max_length=200, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "regla de dominio"
        verbose_name_plural = "reglas de dominios"
        ordering = ["domain"]
        constraints = [models.UniqueConstraint(fields=["child", "domain"], name="uniq_domain_rule")]

    def save(self, *args, **kwargs):
        self.domain = self.domain.strip().lower().rstrip(".")
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.action} {self.domain}"


class ScreenTimeLimit(models.Model):
    """Minutos diarios totales de pantalla por día de la semana (0 = lunes)."""

    WEEKDAYS = [(0, "Lunes"), (1, "Martes"), (2, "Miércoles"), (3, "Jueves"), (4, "Viernes"), (5, "Sábado"), (6, "Domingo")]

    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name="screen_time_limits")
    weekday = models.PositiveSmallIntegerField(choices=WEEKDAYS)
    minutes = models.PositiveIntegerField()

    class Meta:
        verbose_name = "límite diario"
        verbose_name_plural = "límites diarios"
        ordering = ["weekday"]
        constraints = [models.UniqueConstraint(fields=["child", "weekday"], name="uniq_limit_weekday")]

    def __str__(self):
        return f"{self.get_weekday_display()}: {self.minutes} min"


class Schedule(models.Model):
    """Franja en la que la tablet queda bloqueada (salvo apps always_allowed). Puede cruzar medianoche."""

    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name="schedules")
    name = models.CharField(max_length=60, default="Hora de dormir")
    weekdays = models.JSONField(default=list, help_text="Días en que empieza la franja, 0 = lunes. Ej: [0,1,2,3,4]")
    start = models.TimeField()
    end = models.TimeField()
    enabled = models.BooleanField(default=True)

    class Meta:
        verbose_name = "horario"
        ordering = ["start"]

    def __str__(self):
        return f"{self.name} {self.start:%H:%M}-{self.end:%H:%M}"


class ExtraTimeGrant(models.Model):
    child = models.ForeignKey(Child, on_delete=models.CASCADE, related_name="extra_time")
    date = models.DateField()
    minutes = models.PositiveIntegerField()
    reason = models.CharField(max_length=200, blank=True)
    granted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "tiempo extra"
        verbose_name_plural = "tiempo extra"
        ordering = ["-created_at"]

    def __str__(self):
        return f"+{self.minutes} min ({self.date})"
