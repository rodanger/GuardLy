from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import AccessToken

User = get_user_model()
VERIFY = "guardly.auth_views.id_token.verify_oauth2_token"


def google_info(email="papa@example.com", verified=True, **extra):
    return {"email": email, "email_verified": verified, "picture": "https://lh3.googleusercontent.com/a/x", **extra}


@override_settings(GOOGLE_OAUTH_CLIENT_ID="cliente.apps.googleusercontent.com")
class GoogleLoginTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("papa", email="Papa@Example.com", password="x-segura-123", first_name="Rodrigo")

    def google(self, info=None, side_effect=None):
        with mock.patch(VERIFY, return_value=info, side_effect=side_effect) as verify:
            r = self.client.post("/api/auth/google/", {"credential": "jwt-de-google"}, format="json")
        return r, verify

    def test_existing_user_gets_jwt(self):
        r, verify = self.google(google_info())
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(int(AccessToken(r.data["access"])["user_id"]), self.user.pk)
        self.assertEqual(r.data["user"]["name"], "Rodrigo")
        self.assertTrue(r.data["user"]["picture"].startswith("https://"))
        # Se verifica contra NUESTRO client ID (audiencia).
        self.assertEqual(verify.call_args.args[2], "cliente.apps.googleusercontent.com")
        # El JWT sirve para la API del panel.
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
        self.assertEqual(self.client.get("/api/auth/me/").data["username"], "papa")

    def test_invalid_google_token(self):
        with self.assertLogs("guardly.security", "WARNING") as logs:
            r, _ = self.google(side_effect=ValueError("bad signature"))
        self.assertEqual(r.status_code, 401)
        self.assertTrue(any("oauth_invalid_token" in line for line in logs.output))

    def test_unverified_email_denied(self):
        r, _ = self.google(google_info(verified=False))
        self.assertEqual(r.status_code, 403)
        r, _ = self.google(google_info(verified="true"))  # solo vale el booleano True
        self.assertEqual(r.status_code, 403)

    def test_unknown_email_cannot_self_register(self):
        r, _ = self.google(google_info(email="extrano@example.com"))
        self.assertEqual(r.status_code, 403)
        self.assertEqual(User.objects.count(), 1)

    def test_ambiguous_email_denied(self):
        User.objects.create_user("otro", email="papa@example.com")
        r, _ = self.google(google_info())
        self.assertEqual(r.status_code, 403)

    def test_inactive_user_denied(self):
        self.user.is_active = False
        self.user.save()
        r, _ = self.google(google_info())
        self.assertEqual(r.status_code, 403)

    def test_same_message_for_every_denial(self):
        a, _ = self.google(google_info(email="extrano@example.com"))
        b, _ = self.google(google_info(verified=False))
        self.assertEqual(a.data, b.data)  # no revela si el email tiene cuenta

    def test_missing_credential(self):
        r = self.client.post("/api/auth/google/", {}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_throttled(self):
        for _ in range(20):
            self.google(google_info(email="x@example.com"))
        r, _ = self.google(google_info())
        self.assertEqual(r.status_code, 429)

    def test_config_exposes_client_id(self):
        self.assertEqual(self.client.get("/api/auth/config/").data["google_client_id"], "cliente.apps.googleusercontent.com")


@override_settings(GOOGLE_OAUTH_CLIENT_ID="")
class GoogleDisabledTests(APITestCase):
    def test_disabled_without_client_id(self):
        self.assertIsNone(self.client.get("/api/auth/config/").data["google_client_id"])
        r = self.client.post("/api/auth/google/", {"credential": "x"}, format="json")
        self.assertEqual(r.status_code, 503)


class MeTests(APITestCase):
    def test_requires_auth(self):
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)

    def test_returns_user(self):
        u = User.objects.create_user("mama", email="m@example.com", first_name="Ana", last_name="Pérez")
        self.client.force_authenticate(u)
        self.assertEqual(self.client.get("/api/auth/me/").data,
                         {"username": "mama", "email": "m@example.com", "name": "Ana Pérez", "picture": ""})


class FakeResponse:
    def __init__(self, data, status=200):
        self._data, self.status_code, self.ok = data, status, status < 400

    def json(self):
        return self._data

    def raise_for_status(self):
        if not self.ok:
            import requests
            raise requests.HTTPError(self.status_code)


def github_emails(*emails, verified=True):
    return [{"email": e, "verified": verified, "primary": i == 0} for i, e in enumerate(emails)]


@override_settings(GITHUB_OAUTH_CLIENT_ID="gh-client", GITHUB_OAUTH_CLIENT_SECRET="gh-secret")
class GitHubLoginTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("papa", email="Papa@Example.com", password="x-segura-123")

    def github(self, emails=None, token="gho_token", profile=None):
        token_data = {"access_token": token} if token else {"error": "bad_verification_code"}
        profile = profile if profile is not None else {"avatar_url": "https://avatars.githubusercontent.com/u/1"}

        def fake_get(url, **kwargs):
            return FakeResponse(emails if url.endswith("/user/emails") else profile)

        with mock.patch("guardly.auth_views.requests.post", return_value=FakeResponse(token_data)) as post, \
             mock.patch("guardly.auth_views.requests.get", side_effect=fake_get):
            r = self.client.post("/api/auth/github/", {"code": "codigo"}, format="json")
        return r, post

    def test_config_exposes_client_id_only_when_complete(self):
        self.assertEqual(self.client.get("/api/auth/config/").data["github_client_id"], "gh-client")
        with override_settings(GITHUB_OAUTH_CLIENT_SECRET=""):
            self.assertIsNone(self.client.get("/api/auth/config/").data["github_client_id"])

    def test_existing_user_gets_jwt(self):
        r, post = self.github(github_emails("papa@example.com"))
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(int(AccessToken(r.data["access"])["user_id"]), self.user.pk)
        self.assertTrue(r.data["user"]["picture"].startswith("https://"))
        sent = post.call_args.kwargs["data"]
        self.assertEqual((sent["client_id"], sent["client_secret"]), ("gh-client", "gh-secret"))
        self.assertEqual(sent["redirect_uri"], "http://testserver/login/github")

    def test_secondary_verified_email_matches(self):
        r, _ = self.github(github_emails("otro@example.com", "papa@example.com"))
        self.assertEqual(r.status_code, 200, r.data)

    def test_invalid_code(self):
        with self.assertLogs("guardly.security", "WARNING") as logs:
            r, _ = self.github(github_emails("papa@example.com"), token=None)
        self.assertEqual(r.status_code, 401)
        self.assertTrue(any("oauth_invalid_token" in line for line in logs.output))

    def test_unverified_email_denied(self):
        r, _ = self.github(github_emails("papa@example.com", verified=False))
        self.assertEqual(r.status_code, 403)

    def test_unknown_email_cannot_self_register(self):
        r, _ = self.github(github_emails("extrano@example.com"))
        self.assertEqual(r.status_code, 403)
        self.assertEqual(User.objects.count(), 1)

    def test_emails_of_two_accounts_denied(self):
        User.objects.create_user("otro", email="otro@example.com")
        r, _ = self.github(github_emails("papa@example.com", "otro@example.com"))
        self.assertEqual(r.status_code, 403)

    def test_inactive_user_denied(self):
        self.user.is_active = False
        self.user.save()
        r, _ = self.github(github_emails("papa@example.com"))
        self.assertEqual(r.status_code, 403)

    def test_github_down(self):
        import requests
        with mock.patch("guardly.auth_views.requests.post", side_effect=requests.ConnectionError):
            r = self.client.post("/api/auth/github/", {"code": "codigo"}, format="json")
        self.assertEqual(r.status_code, 502)

    @override_settings(GITHUB_OAUTH_CLIENT_SECRET="")
    def test_not_configured(self):
        r = self.client.post("/api/auth/github/", {"code": "codigo"}, format="json")
        self.assertEqual(r.status_code, 503)
