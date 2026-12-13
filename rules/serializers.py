from rest_framework import serializers

from devices.serializers import OwnedChildField

from .models import AppRule, DomainRule, ExtraTimeGrant, Policy, Schedule, ScreenTimeLimit


class PolicySerializer(serializers.ModelSerializer):
    class Meta:
        model = Policy
        fields = [
            "id", "child", "require_app_approval", "block_unknown_sources", "block_factory_reset",
            "block_safe_mode", "safe_search", "blocked_categories", "updated_at",
        ]
        read_only_fields = ["child"]


class AppRuleSerializer(serializers.ModelSerializer):
    child = OwnedChildField()

    class Meta:
        model = AppRule
        fields = ["id", "child", "package_name", "app_label", "status", "daily_limit_minutes", "always_allowed", "updated_at"]


class DomainRuleSerializer(serializers.ModelSerializer):
    child = OwnedChildField()

    class Meta:
        model = DomainRule
        fields = ["id", "child", "domain", "action", "note", "updated_at"]

    def validate_domain(self, value):
        value = value.strip().lower().rstrip(".")
        if value.startswith(("http://", "https://")) or "/" in value or " " in value:
            raise serializers.ValidationError("Use only the domain, e.g. example.com")
        return value


class ScreenTimeLimitSerializer(serializers.ModelSerializer):
    child = OwnedChildField()

    class Meta:
        model = ScreenTimeLimit
        fields = ["id", "child", "weekday", "minutes"]


class ScheduleSerializer(serializers.ModelSerializer):
    child = OwnedChildField()

    class Meta:
        model = Schedule
        fields = ["id", "child", "name", "weekdays", "start", "end", "enabled"]

    def validate_weekdays(self, value):
        if not isinstance(value, list) or any(not isinstance(d, int) or not 0 <= d <= 6 for d in value):
            raise serializers.ValidationError("List of integers 0–6 (0 = Monday).")
        return sorted(set(value))


class ExtraTimeGrantSerializer(serializers.ModelSerializer):
    child = OwnedChildField()

    class Meta:
        model = ExtraTimeGrant
        fields = ["id", "child", "date", "minutes", "reason", "created_at"]
        read_only_fields = ["date"]
