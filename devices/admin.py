from django.contrib import admin

from .models import Child, Device, DeviceCommand


@admin.register(Child)
class ChildAdmin(admin.ModelAdmin):
    list_display = ["name", "parent", "birth_date", "created_at"]


@admin.register(Device)
class DeviceAdmin(admin.ModelAdmin):
    list_display = ["name", "child", "model", "is_locked", "is_device_owner", "last_seen", "battery_level"]
    list_filter = ["child", "is_locked"]
    readonly_fields = ["enrollment_expires_at", "enrolled_at", "last_seen", "created_at"]


@admin.register(DeviceCommand)
class DeviceCommandAdmin(admin.ModelAdmin):
    list_display = ["type", "device", "status", "created_at", "completed_at"]
    list_filter = ["type", "status", "device"]
