from django.urls import path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from guardly.auth_views import AuthConfigView, GitHubLoginView, GoogleLoginView, MeView
from activity.views import AlertViewSet, AppUsageViewSet, DnsEventViewSet, DnsIngestView, StatisticsView
from devices import agent_views
from devices.views import ChildViewSet, DeviceViewSet
from rules.views import (
    AppRuleViewSet, DomainRuleViewSet, ExtraTimeGrantViewSet, PolicyViewSet, ScheduleViewSet, ScreenTimeLimitViewSet,
)

router = DefaultRouter()
# Panel padre (JWT)
router.register("children", ChildViewSet, basename="child")
router.register("devices", DeviceViewSet, basename="device")
router.register("policies", PolicyViewSet, basename="policy")
router.register("app-rules", AppRuleViewSet, basename="app-rule")
router.register("domain-rules", DomainRuleViewSet, basename="domain-rule")
router.register("screen-time-limits", ScreenTimeLimitViewSet, basename="screen-time-limit")
router.register("schedules", ScheduleViewSet, basename="schedule")
router.register("extra-time", ExtraTimeGrantViewSet, basename="extra-time")
router.register("usage", AppUsageViewSet, basename="usage")
router.register("dns-events", DnsEventViewSet, basename="dns-event")
router.register("alerts", AlertViewSet, basename="alert")

urlpatterns = [
    path("auth/token/", TokenObtainPairView.as_view(), name="token_obtain"),
    path("auth/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("auth/config/", AuthConfigView.as_view(), name="auth_config"),
    path("auth/google/", GoogleLoginView.as_view(), name="auth_google"),
    path("auth/github/", GitHubLoginView.as_view(), name="auth_github"),
    path("auth/me/", MeView.as_view(), name="auth_me"),
    # GuardLy Agent (Authorization: Device <token>)
    path("agent/enroll/", agent_views.EnrollView.as_view(), name="agent-enroll"),
    path("agent/heartbeat/", agent_views.HeartbeatView.as_view(), name="agent-heartbeat"),
    path("agent/policy/", agent_views.PolicyView.as_view(), name="agent-policy"),
    path("agent/usage/", agent_views.UsageView.as_view(), name="agent-usage"),
    path("agent/events/", agent_views.EventsView.as_view(), name="agent-events"),
    path("agent/commands/", agent_views.CommandsView.as_view(), name="agent-commands"),
    path("agent/commands/<int:pk>/ack/", agent_views.CommandAckView.as_view(), name="agent-command-ack"),
    # Fase 3: logs DNS (X-Ingest-Key)
    path("ingest/dns/", DnsIngestView.as_view(), name="ingest-dns"),
    path("statistics/", StatisticsView.as_view(), name="statistics"),
] + router.urls
