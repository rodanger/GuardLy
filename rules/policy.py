import hashlib
import json

from django.conf import settings
from django.db.models import Sum
from django.utils import timezone

from .models import AppRule, Policy


def screen_time_for(child, day=None) -> dict:
    """Minutos de pantalla de un día sumando todos los dispositivos del hijo/a."""
    from activity.models import AppUsage

    day = day or timezone.localdate()
    limit = child.screen_time_limits.filter(weekday=day.weekday()).values_list("minutes", flat=True).first()
    extra = child.extra_time.filter(date=day).aggregate(t=Sum("minutes"))["t"] or 0
    exempt = AppRule.objects.filter(child=child, always_allowed=True).values_list("package_name", flat=True)
    used_s = (
        AppUsage.objects.filter(device__child=child, date=day)
        .exclude(package_name__in=list(exempt))
        .aggregate(t=Sum("foreground_seconds"))["t"]
        or 0
    )
    used = used_s // 60
    return {
        "date": day.isoformat(),
        "limit_minutes": limit,
        "extra_minutes": extra,
        "used_minutes": used,
        "remaining_minutes": None if limit is None else max(0, limit + extra - used),
    }


def build_policy(device) -> dict:
    child = device.child
    policy, _ = Policy.objects.get_or_create(child=child)
    rules = {
        "settings": {
            "require_app_approval": policy.require_app_approval,
            "block_unknown_sources": policy.block_unknown_sources,
            "block_factory_reset": policy.block_factory_reset,
            "block_safe_mode": policy.block_safe_mode,
            "safe_search": policy.safe_search,
            "blocked_categories": policy.blocked_categories,
        },
        "apps": [
            {
                "package": r.package_name,
                "status": r.status,
                "daily_limit_minutes": r.daily_limit_minutes,
                "always_allowed": r.always_allowed,
            }
            for r in child.app_rules.order_by("package_name")
        ],
        "domains": {
            "allow": sorted(child.domain_rules.filter(action="allow").values_list("domain", flat=True)),
            "block": sorted(child.domain_rules.filter(action="block").values_list("domain", flat=True)),
        },
        "screen_time_limits": {str(l.weekday): l.minutes for l in child.screen_time_limits.all()},
        "schedules": [
            {"name": s.name, "weekdays": s.weekdays, "start": s.start.strftime("%H:%M"), "end": s.end.strftime("%H:%M")}
            for s in child.schedules.filter(enabled=True).order_by("pk")
        ],
    }
    version = hashlib.sha256(json.dumps(rules, sort_keys=True).encode()).hexdigest()[:16]
    return {
        "version": version,
        "server_time": timezone.now().isoformat(),
        "timezone": settings.TIME_ZONE,
        "is_locked": device.is_locked,
        "rules": rules,
        "today": screen_time_for(child),
    }
