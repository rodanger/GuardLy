from django.db import transaction
from django.utils import timezone

from notifications.push import notify_parent
from guardly.security_log import security_event
from rules.models import AppRule, Policy

from .models import AgentEvent, Alert


def create_alert(child, kind, title, message="", device=None, data=None, dedupe_today_key=None) -> Alert | None:
    """Crea una alerta y avisa al padre. Con dedupe_today_key no repite la misma alerta abierta el mismo día."""
    data = data or {}
    if dedupe_today_key:
        data["dedupe"] = dedupe_today_key
        start = timezone.localtime().replace(hour=0, minute=0, second=0, microsecond=0)
        if Alert.objects.filter(
            child=child, kind=kind, resolved_at__isnull=True, created_at__gte=start, data__dedupe=dedupe_today_key
        ).exists():
            return None
    title = title[:Alert._meta.get_field("title").max_length]
    alert = Alert.objects.create(child=child, device=device, kind=kind, title=title, message=message, data=data)
    transaction.on_commit(lambda: notify_parent(alert))
    return alert


def _text(value, max_len: int) -> str:
    """`data` llega del agente sin esquema: solo se aceptan cadenas, recortadas al tamaño de la columna."""
    return value.strip()[:max_len] if isinstance(value, str) else ""


def handle_agent_event(event: AgentEvent) -> None:
    device = event.device
    child = device.child
    data = event.data if isinstance(event.data, dict) else {}
    T = AgentEvent.Type

    if event.type == T.APP_INSTALLED:
        package = _text(data.get("package"), AppRule._meta.get_field("package_name").max_length)
        if not package:
            return
        label = _text(data.get("label"), AppRule._meta.get_field("app_label").max_length)
        policy, _ = Policy.objects.get_or_create(child=child)
        rule, created = AppRule.objects.get_or_create(
            child=child,
            package_name=package,
            defaults={
                "app_label": label,
                # Las apps de sistema (Chrome, YouTube preinstalado…) quedan permitidas; el padre puede bloquearlas.
                "status": AppRule.Status.PENDING
                if policy.require_app_approval and data.get("system") is not True
                else AppRule.Status.ALLOWED,
            },
        )
        if rule.status == AppRule.Status.PENDING:
            create_alert(
                child, Alert.Kind.APP_APPROVAL, f"{child} installed {label or package}",
                "The app stays blocked until you approve it.", device=device,
                data={"app_rule_id": rule.pk, "package": package}, dedupe_today_key=f"app:{package}",
            )

    elif event.type == T.LIMIT_REACHED:
        create_alert(
            child, Alert.Kind.LIMIT_REACHED, f"{child} reached their time limit",
            device=device, data=data, dedupe_today_key="limit",
        )

    elif event.type == T.TAMPER_ATTEMPT:
        detail = _text(data.get("detail"), 1000)
        security_event("tamper_attempt", device_id=device.pk, child_id=child.pk, detail=detail)
        create_alert(
            child, Alert.Kind.TAMPER, f"Tampering attempt on {device.name}",
            detail, device=device, data=data,
        )


def alert_blocked_domain(child, domain, category="", device=None) -> None:
    create_alert(
        child, Alert.Kind.DOMAIN_BLOCKED, f"{domain} was blocked",
        f"Category: {category}" if category else "", device=device,
        data={"domain": domain, "category": category}, dedupe_today_key=f"domain:{domain}",
    )
