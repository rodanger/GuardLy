from datetime import time

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from activity.models import Alert
from devices.models import Child, Device, DeviceCommand
from rules.models import AppRule, DomainRule, Schedule, ScreenTimeLimit

User = get_user_model()


class GuardLyFlowTests(APITestCase):
    def setUp(self):
        self.parent = User.objects.create_user("papa", password="x-segura-123")
        self.other = User.objects.create_user("otro", password="x-segura-123")
        self.child = Child.objects.create(parent=self.parent, name="Hija")
        self.device = Device.objects.create(child=self.child, name="Tablet")

    # helpers
    def login(self, user):
        self.client.force_authenticate(user)

    def enroll(self):
        self.login(self.parent)
        code = self.client.post(f"/api/devices/{self.device.pk}/enrollment-code/").data["code"]
        self.client.force_authenticate(None)
        r = self.client.post("/api/agent/enroll/", {"code": code, "model": "Tab", "is_device_owner": True}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        return r.data["token"]

    def agent(self, token):
        self.client.force_authenticate(None)
        self.client.credentials(HTTP_AUTHORIZATION=f"Device {token}")

    # tests
    def test_policy_created_with_child(self):
        self.assertTrue(hasattr(self.child, "policy"))

    def test_enroll_and_policy(self):
        token = self.enroll()
        self.device.refresh_from_db()
        self.assertTrue(self.device.is_device_owner)
        self.assertIsNone(self.device.enrollment_code_hash)
        self.agent(token)
        r = self.client.get("/api/agent/policy/")
        self.assertEqual(r.status_code, 200)
        self.assertIn("version", r.data)
        # El código no se puede reutilizar
        self.client.credentials()
        self.assertEqual(self.client.post("/api/agent/enroll/", {"code": "XXXXXXXX"}, format="json").status_code, 400)

    def test_bad_device_token_rejected(self):
        self.agent("token-falso")
        self.assertEqual(self.client.get("/api/agent/policy/").status_code, 401)

    def test_parent_jwt_cannot_use_agent_api(self):
        self.login(self.parent)
        self.assertEqual(self.client.get("/api/agent/policy/").status_code, 403)

    def test_parent_isolation(self):
        self.login(self.other)
        self.assertEqual(self.client.get(f"/api/devices/{self.device.pk}/").status_code, 404)
        r = self.client.post("/api/domain-rules/", {"child": self.child.pk, "domain": "x.com", "action": "block"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_rule_change_queues_sync_and_changes_version(self):
        token = self.enroll()
        self.agent(token)
        v1 = self.client.get("/api/agent/policy/").data["version"]
        self.client.credentials()
        self.login(self.parent)
        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.post("/api/domain-rules/", {"child": self.child.pk, "domain": "TikTok.com.", "action": "block"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(DomainRule.objects.get().domain, "tiktok.com")
        self.assertTrue(self.device.commands.filter(type="sync_policy", status="pending").exists())
        self.agent(token)
        hb = self.client.post("/api/agent/heartbeat/", {"policy_version": v1, "battery_level": 80}, format="json").data
        self.assertTrue(hb["policy_changed"])
        self.assertEqual(self.client.get("/api/agent/policy/").data["rules"]["domains"]["block"], ["tiktok.com"])

    def test_lock_command_roundtrip(self):
        token = self.enroll()
        self.client.credentials()
        self.login(self.parent)
        r = self.client.post(f"/api/devices/{self.device.pk}/lock/")
        self.assertEqual(r.status_code, 201)
        self.device.refresh_from_db()
        self.assertTrue(self.device.is_locked)
        self.agent(token)
        cmds = self.client.get("/api/agent/commands/").data
        lock = next(c for c in cmds if c["type"] == "lock")
        r = self.client.post(f"/api/agent/commands/{lock['id']}/ack/", {"success": True}, format="json")
        self.assertEqual(r.data["status"], "done")
        self.assertTrue(self.client.get("/api/agent/policy/").data["is_locked"])

    def test_lock_requires_enrolled_device(self):
        self.login(self.parent)
        self.assertEqual(self.client.post(f"/api/devices/{self.device.pk}/lock/").status_code, 409)

    def test_app_install_approval_flow(self):
        token = self.enroll()
        self.agent(token)
        ev = [{"type": "app_installed", "timestamp": timezone.now().isoformat(), "data": {"package": "com.roblox.client", "label": "Roblox"}}]
        self.assertEqual(self.client.post("/api/agent/events/", ev, format="json").status_code, 201)
        self.client.post("/api/agent/events/", ev, format="json")  # duplicado → sin segunda alerta
        rule = AppRule.objects.get(package_name="com.roblox.client")
        self.assertEqual(rule.status, "pending")
        self.assertEqual(Alert.objects.filter(kind="app_approval").count(), 1)
        self.client.credentials()
        self.login(self.parent)
        alert = Alert.objects.get()
        r = self.client.post(f"/api/alerts/{alert.pk}/resolve/", {"decision": "allow"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        rule.refresh_from_db()
        self.assertEqual(rule.status, "allowed")
        self.assertEqual(self.client.post(f"/api/alerts/{alert.pk}/resolve/", {"decision": "allow"}, format="json").status_code, 409)

    def test_system_app_is_allowed_without_alert(self):
        token = self.enroll()
        self.agent(token)
        ev = [{"type": "app_installed", "timestamp": timezone.now().isoformat(),
               "data": {"package": "com.android.chrome", "label": "Chrome", "system": True}}]
        self.client.post("/api/agent/events/", ev, format="json")
        self.assertEqual(AppRule.objects.get(package_name="com.android.chrome").status, "allowed")
        self.assertFalse(Alert.objects.exists())

    def test_screen_time_and_usage(self):
        token = self.enroll()
        today = timezone.localdate()
        ScreenTimeLimit.objects.create(child=self.child, weekday=today.weekday(), minutes=60)
        AppRule.objects.create(child=self.child, package_name="com.school", status="allowed", always_allowed=True)
        Schedule.objects.create(child=self.child, weekdays=[0, 1, 2, 3, 4], start=time(20, 30), end=time(7, 0))
        self.agent(token)
        usage = [
            {"date": today.isoformat(), "package_name": "com.youtube", "foreground_seconds": 1800},
            {"date": today.isoformat(), "package_name": "com.school", "foreground_seconds": 3000},
        ]
        self.client.post("/api/agent/usage/", usage, format="json")
        # Un envío atrasado con menos tiempo no reduce el acumulado
        self.client.post("/api/agent/usage/", [dict(usage[0], foreground_seconds=600)], format="json")
        self.client.credentials()
        self.login(self.parent)
        self.client.post("/api/extra-time/", {"child": self.child.pk, "minutes": 30}, format="json")
        st = self.client.get(f"/api/usage/summary/?child={self.child.pk}").data["screen_time"]
        self.assertEqual(st["used_minutes"], 30)
        self.assertEqual(st["remaining_minutes"], 60)  # 60 + 30 extra - 30 usados

    @override_settings(GUARDLY_DNS_INGEST_KEY="k")
    def test_dns_ingest_and_domain_approval(self):
        payload = {"device_id": self.device.pk, "events": [
            {"timestamp": timezone.now().isoformat(), "domain": "juegos.com", "blocked": True, "category": "games"},
            {"timestamp": timezone.now().isoformat(), "domain": "juegos.com", "blocked": True, "category": "games"},
            {"timestamp": timezone.now().isoformat(), "domain": "wikipedia.org"},
        ]}
        self.assertEqual(self.client.post("/api/ingest/dns/", payload, format="json").status_code, 403)
        r = self.client.post("/api/ingest/dns/", payload, format="json", HTTP_X_INGEST_KEY="k")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(Alert.objects.filter(kind="domain_blocked").count(), 1)
        self.login(self.parent)
        self.assertEqual(len(self.client.get("/api/dns-events/?blocked=true").data["results"]), 2)
        alert = Alert.objects.get()
        self.client.post(f"/api/alerts/{alert.pk}/resolve/", {"decision": "allow"}, format="json")
        self.assertEqual(DomainRule.objects.get(domain="juegos.com").action, "allow")

    def test_jwt_login(self):
        r = self.client.post("/api/auth/token/", {"username": "papa", "password": "x-segura-123"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {r.data['access']}")
        self.assertEqual(self.client.get("/api/children/").status_code, 200)


class ChildrenOverviewTests(APITestCase):
    URL = "/api/children/overview/"

    def setUp(self):
        from activity.models import AppUsage

        self.parent = User.objects.create_user("papa", password="x-segura-123")
        self.a = Child.objects.create(parent=self.parent, name="Ana")
        self.b = Child.objects.create(parent=self.parent, name="Beto")
        online = Device.objects.create(child=self.a, name="Tablet", last_seen=timezone.now())
        online.issue_token()
        Device.objects.create(child=self.a, name="Sin vincular")  # no cuenta
        ScreenTimeLimit.objects.create(child=self.a, weekday=timezone.localdate().weekday(), minutes=60)
        AppUsage.objects.create(device=online, date=timezone.localdate(), package_name="com.game", foreground_seconds=1800)
        Alert.objects.create(child=self.a, kind=Alert.Kind.INFO, title="x")
        Alert.objects.create(child=self.a, kind=Alert.Kind.INFO, title="y", resolved_at=timezone.now())
        Child.objects.create(parent=User.objects.create_user("otro"), name="Ajeno")

    def test_overview_per_child(self):
        self.client.force_authenticate(self.parent)
        r = self.client.get(self.URL)
        self.assertEqual(r.status_code, 200, r.data)
        by_name = {c["name"]: c for c in r.data}
        self.assertEqual(set(by_name), {"Ana", "Beto"})  # nunca hijos de otro padre
        ana = by_name["Ana"]
        self.assertEqual((ana["devices"], ana["devices_online"], ana["open_alerts"]), (1, 1, 1))
        self.assertEqual((ana["screen_time"]["used_minutes"], ana["screen_time"]["remaining_minutes"]), (30, 30))
        beto = by_name["Beto"]
        self.assertEqual((beto["devices"], beto["open_alerts"], beto["screen_time"]["limit_minutes"]), (0, 0, None))

    def test_requires_auth(self):
        self.assertEqual(self.client.get(self.URL).status_code, 401)
