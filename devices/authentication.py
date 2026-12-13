from rest_framework import authentication, exceptions, permissions

from guardly.security_log import security_event

from .models import Device, hash_token


class DeviceIdentity:
    """'Usuario' que representa a un dispositivo autenticado."""

    is_authenticated = True
    is_anonymous = False
    is_staff = False

    def __init__(self, device: Device):
        self.device = device
        self.pk = None

    def __str__(self):
        return f"device:{self.device.pk}"


class DeviceTokenAuthentication(authentication.BaseAuthentication):
    """Cabecera: `Authorization: Device <token>`."""

    keyword = "Device"

    def authenticate(self, request):
        header = authentication.get_authorization_header(request).split()
        if not header or header[0].lower() != self.keyword.lower().encode():
            return None
        if len(header) != 2:
            security_event("device_auth_malformed", request)
            raise exceptions.AuthenticationFailed("Cabecera Device inválida.")
        try:
            raw = header[1].decode()
        except UnicodeError:
            security_event("device_auth_malformed", request)
            raise exceptions.AuthenticationFailed("Token inválido.")
        # Se busca por SHA-256 del token: un ataque de timing sobre esta búsqueda solo revelaría
        # prefijos del hash, que no permiten reconstruir un token de 320 bits.
        device = Device.objects.select_related("child").filter(token_hash=hash_token(raw)).first()
        if not device:
            security_event("device_auth_invalid_token", request)
            raise exceptions.AuthenticationFailed("Token de dispositivo inválido.")
        return DeviceIdentity(device), device

    def authenticate_header(self, request):
        return self.keyword


class IsDevice(permissions.BasePermission):
    def has_permission(self, request, view):
        return isinstance(request.auth, Device)
