from django.contrib import admin

from .models import AppRule, DomainRule, ExtraTimeGrant, Policy, Schedule, ScreenTimeLimit


@admin.register(Policy)
class PolicyAdmin(admin.ModelAdmin):
    list_display = ["child", "require_app_approval", "block_unknown_sources", "safe_search", "updated_at"]


@admin.register(AppRule)
class AppRuleAdmin(admin.ModelAdmin):
    list_display = ["package_name", "app_label", "child", "status", "daily_limit_minutes", "always_allowed"]
    list_filter = ["child", "status"]
    search_fields = ["package_name", "app_label"]


@admin.register(DomainRule)
class DomainRuleAdmin(admin.ModelAdmin):
    list_display = ["domain", "action", "child", "note"]
    list_filter = ["child", "action"]
    search_fields = ["domain"]


@admin.register(ScreenTimeLimit)
class ScreenTimeLimitAdmin(admin.ModelAdmin):
    list_display = ["child", "weekday", "minutes"]


@admin.register(Schedule)
class ScheduleAdmin(admin.ModelAdmin):
    list_display = ["name", "child", "start", "end", "weekdays", "enabled"]


@admin.register(ExtraTimeGrant)
class ExtraTimeGrantAdmin(admin.ModelAdmin):
    list_display = ["child", "date", "minutes", "reason", "granted_by"]
