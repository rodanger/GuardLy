import hmac
from datetime import date as date_cls
from datetime import datetime, time, timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Max, Q, Sum
from django.db.models.functions import ExtractHour, TruncDate
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from devices.models import Child, Device
from devices.throttling import DnsIngestThrottle
from guardly.security_log import security_event
from rules.models import AppRule, DomainRule
from rules.policy import screen_time_for

from .models import Alert, AppUsage, DnsEvent
from .serializers import AlertSerializer, AppUsageSerializer, DnsEventSerializer, DnsIngestSerializer, ResolveAlertSerializer
from .services import alert_blocked_domain


def _parse_date(value):
    try:
        return date_cls.fromisoformat(value)
    except (TypeError, ValueError):
        return None


class AppUsageViewSet(viewsets.ReadOnlyModelViewSet):
    """?child=&device=&date=YYYY-MM-DD"""

    serializer_class = AppUsageSerializer

    def get_queryset(self):
        qs = AppUsage.objects.filter(device__child__parent=self.request.user)
        p = self.request.query_params
        if p.get("child"):
            qs = qs.filter(device__child_id=p["child"])
        if p.get("device"):
            qs = qs.filter(device_id=p["device"])
        if d := _parse_date(p.get("date")):
            qs = qs.filter(date=d)
        return qs

    @action(detail=False, methods=["get"])
    def summary(self, request):
        """Resumen de un día para un hijo/a: ?child=<id>&date=YYYY-MM-DD (por defecto hoy)."""
        child = get_object_or_404(Child, pk=request.query_params.get("child") or 0, parent=request.user)
        day = _parse_date(request.query_params.get("date")) or timezone.localdate()
        apps = (
            AppUsage.objects.filter(device__child=child, date=day)
            .values("package_name")
            .annotate(seconds=Sum("foreground_seconds"))
            .order_by("-seconds")
        )
        labels = dict(AppUsage.objects.filter(device__child=child).exclude(app_label="").values_list("package_name", "app_label"))
        return Response({
            "child": child.pk,
            "screen_time": screen_time_for(child, day),
            "apps": [
                {"package_name": a["package_name"], "app_label": labels.get(a["package_name"], ""), "minutes": a["seconds"] // 60}
                for a in apps
            ],
        })


STATS_DAYS = (7, 14, 30)


class StatisticsView(APIView):
    """Estadísticas de un periodo para un hijo/a: ?child=<id>&days=7|14|30 (por defecto 7).

    Incluye: tiempo de pantalla por día, apps más usadas, sitios recurrentes (por número de días
    distintos en que se visitaron) y consultas DNS por hora del día.
    """

    def get(self, request):
        child = get_object_or_404(Child, pk=request.query_params.get("child") or 0, parent=request.user)
        try:
            days = int(request.query_params.get("days", 7))
        except ValueError:
            days = 7
        if days not in STATS_DAYS:
            days = 7
        tz = timezone.get_current_timezone()
        end = timezone.localdate()
        start = end - timedelta(days=days - 1)
        since = timezone.make_aware(datetime.combine(start, time.min), tz)

        # Tiempo de pantalla por día (misma regla que el límite: no cuentan las apps «always_allowed»).
        exempt = list(AppRule.objects.filter(child=child, always_allowed=True).values_list("package_name", flat=True))
        usage = AppUsage.objects.filter(device__child=child, date__gte=start, date__lte=end)
        per_day = dict(
            usage.exclude(package_name__in=exempt).values("date").annotate(s=Sum("foreground_seconds")).values_list("date", "s")
        )
        limits = dict(child.screen_time_limits.values_list("weekday", "minutes"))
        daily = []
        for i in range(days):
            d = start + timedelta(days=i)
            daily.append({"date": d.isoformat(), "minutes": (per_day.get(d) or 0) // 60, "limit_minutes": limits.get(d.weekday())})

        labels = dict(AppUsage.objects.filter(device__child=child).exclude(app_label="").values_list("package_name", "app_label"))
        top_apps = [
            {"package_name": a["package_name"], "app_label": labels.get(a["package_name"], ""),
             "minutes": a["s"] // 60, "days": a["days"]}
            for a in usage.values("package_name")
            .annotate(s=Sum("foreground_seconds"), days=Count("date", distinct=True))
            .order_by("-s")[:10]
        ]

        dns = DnsEvent.objects.filter(child=child, timestamp__gte=since)
        recurring = [
            {"domain": r["domain"], "visits": r["visits"], "days": r["days"],
             "blocked_visits": r["blocked_visits"], "last_seen": r["last_seen"]}
            for r in dns.values("domain")
            .annotate(
                visits=Count("id"),
                days=Count(TruncDate("timestamp", tzinfo=tz), distinct=True),
                blocked_visits=Count("id", filter=Q(blocked=True)),
                last_seen=Max("timestamp"),
            )
            .order_by("-days", "-visits", "domain")[:25]
        ]
        by_hour = dict(dns.annotate(h=ExtractHour("timestamp", tzinfo=tz)).values("h").annotate(n=Count("id")).values_list("h", "n"))
        totals = dns.aggregate(lookups=Count("id"), blocked=Count("id", filter=Q(blocked=True)), unique_domains=Count("domain", distinct=True))
        screen_total = sum(d["minutes"] for d in daily)

        return Response({
            "child": child.pk,
            "days": days,
            "start": start.isoformat(),
            "end": end.isoformat(),
            "since": since.isoformat(),
            "totals": {
                "screen_minutes": screen_total,
                "avg_daily_minutes": screen_total // days,
                **totals,
            },
            "daily": daily,
            "top_apps": top_apps,
            "recurring_sites": recurring,
            "hourly": [by_hour.get(h, 0) for h in range(24)],
        })


class DnsEventViewSet(viewsets.ReadOnlyModelViewSet):
    """?child=&blocked=true&q=texto&since=ISO"""

    serializer_class = DnsEventSerializer

    def get_queryset(self):
        qs = DnsEvent.objects.filter(child__parent=self.request.user)
        p = self.request.query_params
        if p.get("child"):
            qs = qs.filter(child_id=p["child"])
        if p.get("blocked") in ("true", "1"):
            qs = qs.filter(blocked=True)
        if p.get("q"):
            qs = qs.filter(domain__icontains=p["q"])
        if p.get("since"):
            qs = qs.filter(timestamp__gte=p["since"])
        return qs

    @action(detail=False, methods=["get"], url_path="top-domains")
    def top_domains(self, request):
        rows = self.get_queryset().values("domain").annotate(hits=Count("id")).order_by("-hits")[:50]
        return Response(list(rows))


class AlertViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """?child=&unread=true&open=true"""

    serializer_class = AlertSerializer

    def get_queryset(self):
        qs = Alert.objects.filter(child__parent=self.request.user)
        p = self.request.query_params
        if p.get("child"):
            qs = qs.filter(child_id=p["child"])
        if p.get("unread") in ("true", "1"):
            qs = qs.filter(is_read=False)
        if p.get("open") in ("true", "1"):
            qs = qs.filter(resolved_at__isnull=True)
        return qs

    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        alert = self.get_object()
        alert.is_read = True
        alert.save(update_fields=["is_read"])
        return Response(AlertSerializer(alert).data)

    @action(detail=False, methods=["post"], url_path="read-all")
    def read_all(self, request):
        n = self.get_queryset().filter(is_read=False).update(is_read=True)
        return Response({"updated": n})

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        """{decision: allow|block|dismiss}. En apps/dominios crea o actualiza la regla correspondiente."""
        alert = self.get_object()
        if alert.resolved_at:
            return Response({"detail": "This alert is already resolved."}, status=status.HTTP_409_CONFLICT)
        s = ResolveAlertSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        decision = s.validated_data["decision"]

        with transaction.atomic():
            if decision != "dismiss":
                if alert.kind == Alert.Kind.APP_APPROVAL and alert.data.get("package"):
                    AppRule.objects.update_or_create(
                        child=alert.child, package_name=alert.data["package"],
                        defaults={"status": AppRule.Status.ALLOWED if decision == "allow" else AppRule.Status.BLOCKED},
                    )
                elif alert.kind == Alert.Kind.DOMAIN_BLOCKED and alert.data.get("domain"):
                    DomainRule.objects.update_or_create(
                        child=alert.child, domain=alert.data["domain"],
                        defaults={"action": DomainRule.Action.ALLOW if decision == "allow" else DomainRule.Action.BLOCK},
                    )
                else:
                    return Response({"detail": "This alert only supports 'dismiss'."}, status=status.HTTP_400_BAD_REQUEST)
            alert.is_read = True
            alert.resolved_at = timezone.now()
            alert.resolution = decision
            alert.save(update_fields=["is_read", "resolved_at", "resolution"])
        return Response(AlertSerializer(alert).data)


class DnsIngestView(APIView):
    """Importa logs DNS (Fase 3: NextDNS / Pi-hole). Auth: cabecera `X-Ingest-Key`."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [DnsIngestThrottle]

    def post(self, request):
        key = settings.GUARDLY_DNS_INGEST_KEY
        if not key:
            return Response({"detail": "Ingesta DNS deshabilitada."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        # Comparación en tiempo constante y en bytes: con str, una cabecera no ASCII lanzaría TypeError (500).
        given = request.headers.get("X-Ingest-Key", "").encode()
        if not hmac.compare_digest(given, key.encode()):
            security_event("dns_ingest_invalid_key", request)
            return Response({"detail": "Clave inválida."}, status=status.HTTP_403_FORBIDDEN)
        s = DnsIngestSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        device = get_object_or_404(Device.objects.select_related("child"), pk=d["device_id"])
        with transaction.atomic():
            DnsEvent.objects.bulk_create([
                DnsEvent(child=device.child, device=device, source=d["source"],
                         domain=e["domain"].strip().lower().rstrip("."),
                         **{k: e[k] for k in ("timestamp", "blocked", "category", "reason")})
                for e in d["events"]
            ])
            for e in d["events"]:
                if e["blocked"]:
                    alert_blocked_domain(device.child, e["domain"].strip().lower().rstrip("."), e["category"], device)
        return Response({"saved": len(d["events"])}, status=status.HTTP_201_CREATED)
