"""Endpoints que consume el GuardLy Agent (tablet). Auth: `Authorization: Device <token>`."""
import logging

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from activity.models import AgentEvent, AppUsage
from activity.serializers import EventItemSerializer, UsageItemSerializer
from activity.services import handle_agent_event
from guardly.security_log import security_event
from rules.policy import build_policy

from .authentication import DeviceTokenAuthentication, IsDevice
from .models import Device, DeviceCommand, hash_enrollment_code
from .serializers import CommandAckSerializer, DeviceCommandSerializer, EnrollSerializer, HeartbeatSerializer
from .throttling import DeviceRateThrottle, EnrollThrottle

# Tope de elementos por lote (uso/eventos). El agente envía decenas; sin tope, un solo POST con
# millones de elementos bloquearía un worker y la base de datos.
MAX_BATCH_ITEMS = 500

logger = logging.getLogger("guardly.agent")


class AgentView(APIView):
    authentication_classes = [DeviceTokenAuthentication]
    permission_classes = [IsDevice]
    throttle_classes = [DeviceRateThrottle]

    @property
    def device(self) -> Device:
        return self.request.auth


class EnrollView(APIView):
    """Canjea el código de vinculación por el token permanente del dispositivo."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [EnrollThrottle]

    def post(self, request):
        s = EnrollSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        with transaction.atomic():
            # Se busca por hash (el código no se guarda en claro) y se bloquea la fila: dos canjes
            # simultáneos del mismo código no pueden emitir dos tokens (el segundo ya no lo encuentra).
            device = Device.objects.select_for_update().filter(
                enrollment_code_hash=hash_enrollment_code(d["code"]), enrollment_expires_at__gt=timezone.now()
            ).first()
            if not device:
                security_event("enroll_invalid_code", request)
                return Response({"detail": "Código inválido o caducado."}, status=status.HTTP_400_BAD_REQUEST)
            for f in ("model", "android_version", "agent_version", "fcm_token", "is_device_owner"):
                if f in d:
                    setattr(device, f, d[f])
            device.last_seen = timezone.now()
            device.save()
            token = device.issue_token()
        security_event("device_enrolled", request, level=logging.INFO, device_id=device.pk)
        return Response(
            {"device_id": device.pk, "token": token, "policy": build_policy(device)},
            status=status.HTTP_201_CREATED,
        )


class HeartbeatView(AgentView):
    def post(self, request):
        s = HeartbeatSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = dict(s.validated_data)
        their_version = d.pop("policy_version", None)
        device = self.device
        for f, v in d.items():
            setattr(device, f, v)
        device.last_seen = timezone.now()
        device.save()
        policy = build_policy(device)
        pending = device.commands.filter(status=DeviceCommand.Status.PENDING).count()
        return Response({
            "policy_version": policy["version"],
            "policy_changed": their_version != policy["version"],
            "is_locked": device.is_locked,
            "pending_commands": pending,
            "today": policy["today"],
        })


class PolicyView(AgentView):
    def get(self, request):
        return Response(build_policy(self.device))


class UsageView(AgentView):
    """Recibe el acumulado del día por app. Nunca reduce un valor ya guardado."""

    def post(self, request):
        s = UsageItemSerializer(data=request.data, many=True, max_length=MAX_BATCH_ITEMS)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            for item in s.validated_data:
                obj, _ = AppUsage.objects.select_for_update().get_or_create(
                    device=self.device, date=item["date"], package_name=item["package_name"]
                )
                obj.foreground_seconds = max(obj.foreground_seconds, item["foreground_seconds"])
                if item.get("app_label"):
                    obj.app_label = item["app_label"]
                if item.get("last_used"):
                    obj.last_used = item["last_used"]
                obj.save()
        return Response({"saved": len(s.validated_data)})


class EventsView(AgentView):
    def post(self, request):
        s = EventItemSerializer(data=request.data, many=True, max_length=MAX_BATCH_ITEMS)
        s.is_valid(raise_exception=True)
        saved = duplicates = 0
        with transaction.atomic():
            for item in s.validated_data:
                # El agente reintenta el lote si no recibe respuesta: un evento con el mismo
                # (dispositivo, tipo, timestamp) ya guardado es un reenvío y no se duplica (ni su alerta).
                if AgentEvent.objects.filter(device=self.device, type=item["type"], timestamp=item["timestamp"]).exists():
                    duplicates += 1
                    continue
                event = AgentEvent.objects.create(device=self.device, **item)
                saved += 1
                # Un efecto secundario que falle (alerta, regla) no debe tumbar el lote entero:
                # si devolviéramos 500, el agente reenviaría el mismo lote para siempre.
                try:
                    with transaction.atomic():
                        handle_agent_event(event)
                except Exception:
                    logger.exception("Error procesando evento %s del dispositivo %s", event.pk, self.device.pk)
        return Response({"saved": saved, "duplicates": duplicates}, status=status.HTTP_201_CREATED)


class CommandsView(AgentView):
    """Órdenes por ejecutar (respaldo si no llega el push)."""

    def get(self, request):
        S = DeviceCommand.Status
        qs = self.device.commands.filter(status__in=[S.PENDING, S.DELIVERED]).order_by("created_at")
        data = DeviceCommandSerializer(qs, many=True).data
        qs.filter(status=S.PENDING).update(status=S.DELIVERED, delivered_at=timezone.now())
        return Response(data)


class CommandAckView(AgentView):
    def post(self, request, pk):
        cmd = self.device.commands.filter(pk=pk).first()
        if not cmd:
            return Response({"detail": "No encontrada."}, status=status.HTTP_404_NOT_FOUND)
        s = CommandAckSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        cmd.status = DeviceCommand.Status.DONE if s.validated_data["success"] else DeviceCommand.Status.FAILED
        cmd.result = s.validated_data.get("result", "")
        cmd.completed_at = timezone.now()
        cmd.delivered_at = cmd.delivered_at or cmd.completed_at
        cmd.save()
        return Response(DeviceCommandSerializer(cmd).data)
