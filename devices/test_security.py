"""Tests de la revisión de seguridad: throttles, código de vinculación, aislamiento entre dispositivos."""
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APITestCase

from devices.models import Child, Device, DeviceCommand, hash_enrollment_code
from devices.throttling import DeviceRateThrottle

User = get_user_model()


class SecurityTests(APITestCase):
    def setUp(self):
        cache.clear()  # contadores de throttle
        self.parent = User.objects.create_user("papa", password="x-segura-123")
        self.child = Child.objects.create(parent=self.parent, name="Hija")
        self.device = Device.objects.create(child=self.child, name="Tablet")
        self.other_child = Child.objects.create(parent=User.objects.create_user("otro", password="x"), name="Otro")
        self.other_device = Device.objects.create(child=self.other_child, name="Ajena")

    def token_for(self, device):
        return device.issue_token()

    def as_device(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f"Device {token}")

    # --- código de vinculación ---

    def test_enrollment_code_stored_only_as_hash(self):
        code = self.device.new_enrollment_code()
        self.device.refresh_from_db()
        self.assertEqual(self.device.enrollment_code_hash, hash_enrollment_code(code))
        self.assertNotIn(code, self.device.enrollment_code_hash)

    def test_enrollment_code_normalized_and_single_use(self):
        code = self.device.new_enrollment_code()
        r = self.client.post("/api/agent/enroll/", {"code": f"  {code.lower()} "}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        r = self.client.post("/api/agent/enroll/", {"code": code}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_enroll_throttle_ignores_spoofed_forwarded_for(self):
        # Con NUM_PROXIES=0 la IP es REMOTE_ADDR: cambiar X-Forwarded-For no da intentos nuevos.
        for i in range(10):
            r = self.client.post("/api/agent/enroll/", {"code": "AAAAAAAA"}, format="json", HTTP_X_FORWARDED_FOR=f"10.0.0.{i}")
            self.assertEqual(r.status_code, 400)
        r = self.client.post("/api/agent/enroll/", {"code": "AAAAAAAA"}, format="json", HTTP_X_FORWARDED_FOR="10.9.9.9")
        self.assertEqual(r.status_code, 429)

    def test_failed_enroll_is_logged(self):
        with self.assertLogs("guardly.security", "WARNING") as logs:
            self.client.post("/api/agent/enroll/", {"code": "ZZZZZZZZ"}, format="json")
        self.assertTrue(any("enroll_invalid_code" in line for line in logs.output))

    # --- token del dispositivo ---

    def test_invalid_token_rejected_and_logged(self):
        self.as_device("no-existe")
        with self.assertLogs("guardly.security", "WARNING") as logs:
            r = self.client.post("/api/agent/heartbeat/", {}, format="json")
        self.assertEqual(r.status_code, 401)
        self.assertTrue(any("device_auth_invalid_token" in line for line in logs.output))

    def test_device_token_cannot_use_parent_api(self):
        self.as_device(self.token_for(self.device))
        for url in ("/api/children/", "/api/devices/", "/api/dns-events/", "/api/usage/"):
            self.assertEqual(self.client.get(url).status_code, 401, url)

    def test_parent_jwt_cannot_use_agent_api(self):
        self.client.force_authenticate(self.parent)
        self.assertIn(self.client.get("/api/agent/policy/").status_code, (401, 403))

    # --- throttling del agente ---

    def test_agent_throttle_is_per_device(self):
        with mock.patch.object(DeviceRateThrottle, "THROTTLE_RATES", {"agent": "3/min"}):
            self.as_device(self.token_for(self.device))
            codes = [self.client.post("/api/agent/heartbeat/", {}, format="json").status_code for _ in range(4)]
            self.assertEqual(codes, [200, 200, 200, 429])
            # Otro dispositivo tiene su propio contador.
            self.as_device(self.token_for(self.other_device))
            self.assertEqual(self.client.post("/api/agent/heartbeat/", {}, format="json").status_code, 200)

    def test_batch_size_is_capped(self):
        self.as_device(self.token_for(self.device))
        item = {"date": "2026-12-13", "package_name": "x", "foreground_seconds": 1}
        r = self.client.post("/api/agent/usage/", [item] * 501, format="json")
        self.assertEqual(r.status_code, 400)
        ev = {"type": "boot", "timestamp": "2026-12-13T10:00:00Z"}
        r = self.client.post("/api/agent/events/", [ev] * 501, format="json")
        self.assertEqual(r.status_code, 400)

    # --- aislamiento entre dispositivos ---

    def test_device_cannot_see_or_ack_other_devices_commands(self):
        foreign = DeviceCommand.objects.create(device=self.other_device, type=DeviceCommand.Type.LOCK)
        self.as_device(self.token_for(self.device))
        self.assertEqual(self.client.get("/api/agent/commands/").data, [])
        r = self.client.post(f"/api/agent/commands/{foreign.pk}/ack/", {"success": True}, format="json")
        self.assertEqual(r.status_code, 404)
        foreign.refresh_from_db()
        self.assertEqual(foreign.status, DeviceCommand.Status.PENDING)

    def test_usage_is_always_saved_on_own_device(self):
        self.as_device(self.token_for(self.device))
        item = {"date": "2026-12-13", "package_name": "x", "foreground_seconds": 60, "device": self.other_device.pk}
        self.client.post("/api/agent/usage/", [item], format="json")
        self.assertFalse(self.other_device.app_usage.exists())
        self.assertTrue(self.device.app_usage.exists())

    # --- ingesta DNS ---

    @override_settings(GUARDLY_DNS_INGEST_KEY="clave-buena")
    def test_dns_ingest_rejects_wrong_and_non_ascii_keys(self):
        body = {"device_id": self.device.pk, "events": []}
        for key in ("mala", "clave-ñ", ""):
            r = self.client.post("/api/ingest/dns/", body, format="json", HTTP_X_INGEST_KEY=key)
            self.assertEqual(r.status_code, 403, key)
        r = self.client.post("/api/ingest/dns/", body, format="json", HTTP_X_INGEST_KEY="clave-buena")
        self.assertEqual(r.status_code, 201)

    @override_settings(GUARDLY_DNS_INGEST_KEY="")
    def test_dns_ingest_disabled_without_key(self):
        r = self.client.post("/api/ingest/dns/", {}, format="json", HTTP_X_INGEST_KEY="")
        self.assertEqual(r.status_code, 503)
