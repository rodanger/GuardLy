from django.db import transaction

from notifications.push import push_to_device

from .models import Device, DeviceCommand


def send_command(device: Device, type_: str, payload=None, user=None) -> DeviceCommand:
    """Crea una orden pendiente y despierta al agente por push al confirmar la transacción."""
    if type_ == DeviceCommand.Type.SYNC_POLICY:
        # No acumular syncs: si ya hay uno pendiente basta con volver a despertar al agente.
        cmd = device.commands.filter(type=type_, status=DeviceCommand.Status.PENDING).first()
        if cmd:
            transaction.on_commit(lambda: push_to_device(device, {"kind": "command", "command_id": cmd.pk}))
            return cmd

    if type_ in (DeviceCommand.Type.LOCK, DeviceCommand.Type.UNLOCK):
        # Estado deseado: la política también lo refleja, por si la orden se pierde.
        device.is_locked = type_ == DeviceCommand.Type.LOCK
        device.save(update_fields=["is_locked"])

    cmd = DeviceCommand.objects.create(device=device, type=type_, payload=payload or {}, created_by=user)
    transaction.on_commit(lambda: push_to_device(device, {"kind": "command", "command_id": cmd.pk}))
    return cmd


def sync_child_devices(child) -> None:
    for device in child.devices.filter(token_hash__isnull=False):
        send_command(device, DeviceCommand.Type.SYNC_POLICY)
