from django.utils import timezone
from rest_framework import mixins, viewsets

from .models import AppRule, DomainRule, ExtraTimeGrant, Policy, Schedule, ScreenTimeLimit
from .serializers import (
    AppRuleSerializer, DomainRuleSerializer, ExtraTimeGrantSerializer, PolicySerializer,
    ScheduleSerializer, ScreenTimeLimitSerializer,
)


class ChildScopedMixin:
    """Limita el queryset a los hijos/as del usuario; filtro opcional ?child=<id>."""

    model = None

    def get_queryset(self):
        qs = self.model.objects.filter(child__parent=self.request.user)
        if child := self.request.query_params.get("child"):
            qs = qs.filter(child_id=child)
        return qs


class PolicyViewSet(ChildScopedMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                    mixins.UpdateModelMixin, viewsets.GenericViewSet):
    model = Policy
    serializer_class = PolicySerializer


class AppRuleViewSet(ChildScopedMixin, viewsets.ModelViewSet):
    model = AppRule
    serializer_class = AppRuleSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        if st := self.request.query_params.get("status"):
            qs = qs.filter(status=st)
        return qs


class DomainRuleViewSet(ChildScopedMixin, viewsets.ModelViewSet):
    model = DomainRule
    serializer_class = DomainRuleSerializer


class ScreenTimeLimitViewSet(ChildScopedMixin, viewsets.ModelViewSet):
    model = ScreenTimeLimit
    serializer_class = ScreenTimeLimitSerializer


class ScheduleViewSet(ChildScopedMixin, viewsets.ModelViewSet):
    model = Schedule
    serializer_class = ScheduleSerializer


class ExtraTimeGrantViewSet(ChildScopedMixin, mixins.ListModelMixin, mixins.CreateModelMixin,
                            mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """POST {child, minutes, reason} concede tiempo extra para HOY."""

    model = ExtraTimeGrant
    serializer_class = ExtraTimeGrantSerializer

    def perform_create(self, serializer):
        serializer.save(date=timezone.localdate(), granted_by=self.request.user)
