from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import Child, Device, DeviceCommand
from .serializers import ChildSerializer, DeviceCommandSerializer, DeviceSerializer
from .services import send_command


class ChildViewSet(viewsets.ModelViewSet):
    serializer_class = ChildSerializer

    def get_queryset(self):
        return Child.objects.filter(parent=self.request.user)

    def perform_create(self, serializer):
        serializer.save(parent=self.request.user)

    @action(detail=False, methods=["get"])
    def overview(self, request):
        """Resumen de hoy por hijo/a para las tarjetas del panel: tiempo de pantalla, dispositivos y alertas."""
        from activity.models import Alert
        from rules.policy import screen_time_for

        out = []
        for child in self.get_queryset().prefetch_related("devices"):
            enrolled = [d for d in child.devices.all() if d.token_hash is not None]
            out.append({
                "id": child.pk,
                "name": child.name,
                "screen_time": screen_time_for(child),
                "devices": len(enrolled),
                "devices_online": sum(1 for d in enrolled if d.is_online),
                "open_alerts": Alert.objects.filter(child=child, resolved_at__isnull=True).count(),
            })
        return Response(out)


class DeviceViewSet(viewsets.ModelViewSet):
    """Dispositivos del padre + acciones remotas."""

    serializer_class = DeviceSerializer

    def get_queryset(self):
        qs = Device.objects.filter(child__parent=self.request.user).select_related("child")
        if child := self.request.query_params.get("child"):
            qs = qs.filter(child_id=child)
        return qs

    @action(detail=True, methods=["post"], url_path="enrollment-code")
    def enrollment_code(self, request, pk=None):
        """Genera un código de 8 caracteres (15 min) para vincular el agente. Revoca el token anterior."""
        device = self.get_object()
        device.token_hash = None
        device.save(update_fields=["token_hash"])
        code = device.new_enrollment_code()
        return Response({"code": code, "expires_at": device.enrollment_expires_at})

    def _command(self, request, type_, payload=None):
        device = self.get_object()
        if device.token_hash is None:
            return Response({"detail": "The device is not linked."}, status=status.HTTP_409_CONFLICT)
        cmd = send_command(device, type_, payload, user=request.user)
        return Response(DeviceCommandSerializer(cmd).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def lock(self, request, pk=None):
        return self._command(request, DeviceCommand.Type.LOCK)

    @action(detail=True, methods=["post"])
    def unlock(self, request, pk=None):
        return self._command(request, DeviceCommand.Type.UNLOCK)

    @action(detail=True, methods=["post"])
    def sync(self, request, pk=None):
        return self._command(request, DeviceCommand.Type.SYNC_POLICY)

    @action(detail=True, methods=["get"])
    def commands(self, request, pk=None):
        device = self.get_object()
        page = self.paginate_queryset(device.commands.all())
        return self.get_paginated_response(DeviceCommandSerializer(page, many=True).data)
