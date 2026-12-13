from rest_framework import serializers

from .models import AgentEvent, Alert, AppUsage, DnsEvent


class AppUsageSerializer(serializers.ModelSerializer):
    class Meta:
        model = AppUsage
        fields = ["id", "device", "date", "package_name", "app_label", "foreground_seconds", "last_used"]


class DnsEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = DnsEvent
        fields = ["id", "child", "device", "timestamp", "domain", "blocked", "category", "reason", "source"]


class AgentEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = AgentEvent
        fields = ["id", "device", "type", "timestamp", "data", "received_at"]


class AlertSerializer(serializers.ModelSerializer):
    class Meta:
        model = Alert
        fields = ["id", "child", "device", "kind", "title", "message", "data", "is_read", "resolved_at", "resolution", "created_at"]
        read_only_fields = fields


class ResolveAlertSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(choices=["allow", "block", "dismiss"])


# --- Entrada del agente / DNS ---

class UsageItemSerializer(serializers.Serializer):
    date = serializers.DateField()
    package_name = serializers.CharField(max_length=255)
    app_label = serializers.CharField(max_length=120, required=False, allow_blank=True)
    foreground_seconds = serializers.IntegerField(min_value=0, max_value=86400)
    last_used = serializers.DateTimeField(required=False, allow_null=True)


class EventItemSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=AgentEvent.Type.choices)
    timestamp = serializers.DateTimeField()
    data = serializers.DictField(required=False, default=dict)


class DnsItemSerializer(serializers.Serializer):
    timestamp = serializers.DateTimeField()
    domain = serializers.CharField(max_length=253)
    blocked = serializers.BooleanField(default=False)
    category = serializers.CharField(max_length=60, required=False, allow_blank=True, default="")
    reason = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")


class DnsIngestSerializer(serializers.Serializer):
    device_id = serializers.IntegerField()
    source = serializers.ChoiceField(choices=DnsEvent.Source.choices, default=DnsEvent.Source.NEXTDNS)
    events = DnsItemSerializer(many=True, max_length=1000)
