"""Autenticación del panel: login con Google (OpenID Connect) o GitHub (OAuth) y datos del usuario.

Política de acceso:
- Google: registro abierto. Un email verificado sin cuenta crea un padre nuevo (sin contraseña, sin
  staff). Cada padre solo ve sus propios hijos/as y dispositivos: todas las vistas filtran por
  `parent=request.user`.
- GitHub: solo *identifica* a un padre que ya existe; no crea cuentas.
"""
import logging

import requests
from django.db.models import Q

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
        github = bool(settings.GITHUB_OAUTH_CLIENT_ID and settings.GITHUB_OAUTH_CLIENT_SECRET)
        return Response({
            "google_client_id": settings.GOOGLE_OAUTH_CLIENT_ID or None,
            "github_client_id": settings.GITHUB_OAUTH_CLIENT_ID if github else None,
        })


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

        # Se miran también las cuentas desactivadas: a un padre bloqueado no se le crea otra.
        users = list(User.objects.filter(email__iexact=email)[:2])
        if len(users) > 1:
            # Email ambiguo: no se adivina a quién pertenece.
            security_event("oauth_denied", request, provider="google", reason="ambiguous_email")
            return Response({"detail": DENIED}, status=status.HTTP_403_FORBIDDEN)
        if users and not users[0].is_active:
            security_event("oauth_denied", request, provider="google", reason="inactive_user")
            return Response({"detail": DENIED}, status=status.HTTP_403_FORBIDDEN)

        if users:
            user = users[0]
        else:
            user = create_parent_from_google(email, info)
            security_event("oauth_signup", request, level=logging.INFO, provider="google", user_id=user.pk)
        refresh = RefreshToken.for_user(user)
        security_event("oauth_login", request, level=logging.INFO, provider="google", user_id=user.pk)
        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": user_payload(user, picture=info.get("picture", "")),
        })


def unique_username(email: str) -> str:
    """Username a partir del email (parte local), con sufijo numérico si ya existe."""
    max_len = User._meta.get_field(User.USERNAME_FIELD).max_length
    base = "".join(c for c in email.split("@")[0].lower() if c.isalnum() or c in "._-")[: max_len - 6] or "parent"
    candidate, n = base, 1
    while User.objects.filter(**{f"{User.USERNAME_FIELD}__iexact": candidate}).exists():
        n += 1
        candidate = f"{base}{n}"
    return candidate


def create_parent_from_google(email: str, info: dict):
    """Padre nuevo: sin contraseña (solo entra con Google) y nunca staff ni superusuario."""
    user = User(
        username=unique_username(email),
        email=email,
        first_name=(info.get("given_name") or "")[:150],
        last_name=(info.get("family_name") or "")[:150],
        is_staff=False,
        is_superuser=False,
    )
    user.set_unusable_password()
    user.save()
    return user


GITHUB_DENIED = "This GitHub account does not have access to the dashboard."
GITHUB_TIMEOUT = 10


class GitHubCodeSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=512)


def github_redirect_uri(request) -> str:
    """Callback del panel. Lo calcula el servidor (no el cliente) y debe coincidir con el de la OAuth App."""
    return request.build_absolute_uri("/login/github")


class GitHubLoginView(APIView):
    """Canjea el `code` de la OAuth App de GitHub por el JWT del panel.

    El `state` (anti-CSRF) lo genera y comprueba el panel antes de llamar aquí; el client secret
    solo vive en el servidor.
    """

    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [OAuthThrottle]

    def post(self, request):
        client_id, secret = settings.GITHUB_OAUTH_CLIENT_ID, settings.GITHUB_OAUTH_CLIENT_SECRET
        if not (client_id and secret):
            return Response({"detail": "GitHub sign-in is not configured."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        s = GitHubCodeSerializer(data=request.data)
        s.is_valid(raise_exception=True)

        try:
            token_resp = requests.post(
                "https://github.com/login/oauth/access_token",
                data={"client_id": client_id, "client_secret": secret, "code": s.validated_data["code"],
                      "redirect_uri": github_redirect_uri(request)},
                headers={"Accept": "application/json"},
                timeout=GITHUB_TIMEOUT,
            )
            access_token = token_resp.json().get("access_token") if token_resp.ok else None
            if not access_token:
                # Código caducado, ya usado o de otra app: GitHub responde 200 con {"error": ...}.
                security_event("oauth_invalid_token", request, provider="github")
                return Response({"detail": "The GitHub account could not be verified."}, status=status.HTTP_401_UNAUTHORIZED)

            gh = {"Authorization": f"Bearer {access_token}", "Accept": "application/vnd.github+json"}
            emails_resp = requests.get("https://api.github.com/user/emails", headers=gh, timeout=GITHUB_TIMEOUT)
            profile_resp = requests.get("https://api.github.com/user", headers=gh, timeout=GITHUB_TIMEOUT)
            emails_resp.raise_for_status()
            emails = emails_resp.json()
            profile = profile_resp.json() if profile_resp.ok else {}
        except (requests.RequestException, ValueError):
            security_event("oauth_provider_error", request, provider="github")
            return Response({"detail": "GitHub is not responding. Try again."}, status=status.HTTP_502_BAD_GATEWAY)

        # Solo emails que GitHub ha verificado; uno sin verificar lo podría haber añadido cualquiera.
        verified = [e["email"].strip() for e in emails if isinstance(e, dict) and e.get("verified") is True and e.get("email")]
        if not verified:
            security_event("oauth_unverified_email", request, provider="github")
            return Response({"detail": GITHUB_DENIED}, status=status.HTTP_403_FORBIDDEN)

        match = Q()
        for email in verified:
            match |= Q(email__iexact=email)
        users = list(User.objects.filter(match, is_active=True).distinct()[:2])
        if len(users) != 1:
            # 0: no es un padre registrado. 2+: los emails apuntan a varias cuentas, no se adivina cuál.
            security_event("oauth_denied", request, provider="github", reason="no_user" if not users else "ambiguous_email")
            return Response({"detail": GITHUB_DENIED}, status=status.HTTP_403_FORBIDDEN)

        user = users[0]
        refresh = RefreshToken.for_user(user)
        security_event("oauth_login", request, level=logging.INFO, provider="github", user_id=user.pk)
        avatar = profile.get("avatar_url") or ""
        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": user_payload(user, picture=avatar if avatar.startswith("https://") else ""),
        })
