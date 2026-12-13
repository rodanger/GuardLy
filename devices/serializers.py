from rest_framework import serializers

from .models import Child, Device, DeviceCommand


class ChildSerializer(serializers.ModelSerializer):
    class Meta:
        model = Child
        fields = ["id", "name", "birth_date", "created_at"]


class OwnedChildField(serializers.PrimaryKeyRelatedField):
    """Solo acepta hijos/as del usuario autenticado."""

    def get_queryset(self):
        return Child.objects.filter(parent=self.context["request"].user)


class DeviceSerializer(serializers.ModelSerializer):
    child = OwnedChildField()
    is_online = serializers.BooleanField(read_only=True)
    is_enrolled = serializers.SerializerMethodField()

    class Meta:
        model = Device
        fields = [
            "id", "child", "name", "model", "android_version", "agent_version",
            "is_enrolled", "enrolled_at", "is_device_owner", "is_locked", "is_online", "last_seen",
            "battery_level", "storage_total_bytes", "storage_free_bytes", "foreground_app", "created_at",
        ]
        read_only_fields = [
            "model", "android_version", "agent_version", "enrolled_at", "is_device_owner", "is_locked",
            "last_seen", "battery_level", "storage_total_bytes", "storage_free_bytes", "foreground_app",
        ]

    def get_is_enrolled(self, obj):
        return obj.token_hash is not None


class DeviceCommandSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeviceCommand
        fields = ["id", "device", "type", "payload", "status", "result", "created_at", "delivered_at", "completed_at"]
        read_only_fields = fields


# --- Agente ---

class EnrollSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=12)
    model = serializers.CharField(max_length=120, required=False, allow_blank=True)
    android_version = serializers.CharField(max_length=20, required=False, allow_blank=True)
    agent_version = serializers.CharField(max_length=20, required=False, allow_blank=True)
    fcm_token = serializers.CharField(required=False, allow_blank=True)
    is_device_owner = serializers.BooleanField(required=False)


class HeartbeatSerializer(serializers.Serializer):
    battery_level = serializers.IntegerField(min_value=0, max_value=100, required=False)
    storage_total_bytes = serializers.IntegerField(min_value=0, required=False)
    storage_free_bytes = serializers.IntegerField(min_value=0, required=False)
    foreground_app = serializers.CharField(max_length=255, required=False, allow_blank=True)
    fcm_token = serializers.CharField(required=False, allow_blank=True)
    agent_version = serializers.CharField(max_length=20, required=False, allow_blank=True)
    android_version = serializers.CharField(max_length=20, required=False, allow_blank=True)
    is_device_owner = serializers.BooleanField(required=False)
    policy_version = serializers.CharField(max_length=32, required=False, allow_blank=True)


class CommandAckSerializer(serializers.Serializer):
    success = serializers.BooleanField()
    result = serializers.CharField(required=False, allow_blank=True)
