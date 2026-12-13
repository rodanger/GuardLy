from django.contrib import admin

from .models import AgentEvent, Alert, AppUsage, DnsEvent


@admin.register(AppUsage)
class AppUsageAdmin(admin.ModelAdmin):
    list_display = ["date", "device", "package_name", "app_label", "foreground_seconds"]
    list_filter = ["device", "date"]
    search_fields = ["package_name", "app_label"]


@admin.register(DnsEvent)
class DnsEventAdmin(admin.ModelAdmin):
    list_display = ["timestamp", "domain", "blocked", "category", "child", "source"]
    list_filter = ["blocked", "child", "source"]
    search_fields = ["domain"]
    date_hierarchy = "timestamp"


@admin.register(AgentEvent)
class AgentEventAdmin(admin.ModelAdmin):
    list_display = ["timestamp", "type", "device"]
    list_filter = ["type", "device"]


@admin.register(Alert)
class AlertAdmin(admin.ModelAdmin):
    list_display = ["created_at", "kind", "title", "child", "is_read", "resolution"]
    list_filter = ["kind", "is_read", "child"]
