"""Autenticación del panel: login con Google (OAuth / OpenID Connect) y datos del usuario.

Política de acceso: Google solo sirve para *identificar* a un padre que ya existe en guardly.
Nadie puede crearse una cuenta entrando con Google (el panel controla la tablet de una menor).
"""
import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from devices.throttling import OAuthThrottle
from guardly.security_log import security_event

User = get_user_model()

# Mismo mensaje para todos los rechazos de identidad: no revela si un email tiene cuenta.
DENIED = "This Google account does not have access to the dashboard."


def user_payload(user, picture: str = "") -> dict:
    return {
        "username": user.get_username(),
        "email": user.email,
        "name": user.get_full_name() or user.get_username(),
        "picture": picture,
    }


class AuthConfigView(APIView):
    """Público: qué métodos de login ofrece el servidor (el panel decide si muestra el botón de Google)."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"google_client_id": settings.GOOGLE_OAUTH_CLIENT_ID or None})


class MeView(APIView):
    def get(self, request):
        return Response(user_payload(request.user))


class GoogleCredentialSerializer(serializers.Serializer):
    credential = serializers.CharField(max_length=4096)


class GoogleLoginView(APIView):
    """Canjea el ID token de Google Identity Services por el JWT del panel."""

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [OAuthThrottle]

    def post(self, request):
        client_id = settings.GOOGLE_OAUTH_CLIENT_ID
        if not client_id:
            return Response({"detail": "Google sign-in is not configured."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        s = GoogleCredentialSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        try:
            # Verifica firma (claves públicas de Google), audiencia = nuestro client ID, emisor y caducidad.
            info = id_token.verify_oauth2_token(s.validated_data["credential"], google_requests.Request(), client_id)
        except ValueError:
            security_event("oauth_invalid_token", request, provider="google")
            return Response({"detail": "The Google account could not be verified."}, status=status.HTTP_401_UNAUTHORIZED)

        email = (info.get("email") or "").strip()
        if not email or info.get("email_verified") is not True:
            security_event("oauth_unverified_email", request, provider="google")
            return Response({"detail": DENIED}, status=status.HTTP_403_FORBIDDEN)

        users = list(User.objects.filter(email__iexact=email, is_active=True)[:2])
        if len(users) != 1:
            # 0: no es un padre registrado. 2+: email ambiguo, no se adivina a quién pertenece.
            security_event("oauth_denied", request, provider="google", reason="no_user" if not users else "ambiguous_email")
            return Response({"detail": DENIED}, status=status.HTTP_403_FORBIDDEN)

        user = users[0]
        refresh = RefreshToken.for_user(user)
        security_event("oauth_login", request, level=logging.INFO, provider="google", user_id=user.pk)
        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": user_payload(user, picture=info.get("picture", "")),
        })
