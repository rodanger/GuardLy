from datetime import time, timedelta

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APITestCase

from activity.models import AppUsage
from devices.models import Child, Device, DeviceCommand
from rules.models import AppRule, DomainRule, ExtraTimeGrant, Policy, Schedule, ScreenTimeLimit
from rules.policy import build_policy, screen_time_for

User = get_user_model()


class RulesTestBase(APITestCase):
    def setUp(self):
        self.parent = User.objects.create_user("papa", password="x-segura-123")
        self.child = Child.objects.create(parent=self.parent, name="Hija")
        self.device = Device.objects.create(child=self.child, name="Tablet")
        self.device.issue_token()  # vinculado: recibe SYNC_POLICY
        self.stranger = User.objects.create_user("otro", password="x-segura-123")
        self.stranger_child = Child.objects.create(parent=self.stranger, name="Ajeno")
        self.client.force_authenticate(self.parent)

    def rules(self):
        return build_policy(self.device)["rules"]

    def pending_syncs(self):
        return self.device.commands.filter(type=DeviceCommand.Type.SYNC_POLICY, status=DeviceCommand.Status.PENDING).count()


class PolicyTests(RulesTestBase):
    def test_update_changes_version_and_queues_single_sync(self):
        v1 = build_policy(self.device)["version"]
        policy_id = self.child.policy.pk
        with self.captureOnCommitCallbacks(execute=True):
            r = self.client.patch(f"/api/policies/{policy_id}/", {"safe_search": False}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertNotEqual(build_policy(self.device)["version"], v1)
        with self.captureOnCommitCallbacks(execute=True):
            self.client.patch(f"/api/policies/{policy_id}/", {"block_safe_mode": False}, format="json")
        self.assertEqual(self.pending_syncs(), 1)  # no se acumulan

    def test_version_is_stable_without_changes(self):
        self.assertEqual(build_policy(self.device)["version"], build_policy(self.device)["version"])

    def test_child_cannot_be_reassigned_and_other_parents_policy_hidden(self):
        r = self.client.patch(f"/api/policies/{self.child.policy.pk}/", {"child": self.stranger_child.pk}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(Policy.objects.get(pk=self.child.policy.pk).child, self.child)
        self.assertEqual(self.client.get(f"/api/policies/{self.stranger_child.policy.pk}/").status_code, 404)

    def test_build_policy_recreates_missing_policy(self):
        Policy.objects.filter(child=self.child).delete()
        self.assertTrue(self.rules()["settings"]["require_app_approval"])


class AppRuleTests(RulesTestBase):
    def test_cannot_create_rule_for_other_parents_child(self):
        r = self.client.post("/api/app-rules/", {"child": self.stranger_child.pk, "package_name": "x", "status": "allowed"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertFalse(AppRule.objects.filter(child=self.stranger_child).exists())

    def test_unique_per_child_and_status_filter(self):
        body = {"child": self.child.pk, "package_name": "com.game", "status": "blocked"}
        self.assertEqual(self.client.post("/api/app-rules/", body, format="json").status_code, 201)
        self.assertEqual(self.client.post("/api/app-rules/", body, format="json").status_code, 400)
        AppRule.objects.create(child=self.child, package_name="com.ok", status="allowed")
        r = self.client.get("/api/app-rules/?status=blocked")
        self.assertEqual([a["package_name"] for a in r.data["results"]], ["com.game"])

    def test_rules_in_policy_are_sorted_and_complete(self):
        AppRule.objects.create(child=self.child, package_name="b.app", status="blocked", daily_limit_minutes=30)
        AppRule.objects.create(child=self.child, package_name="a.app", status="allowed", always_allowed=True)
        apps = self.rules()["apps"]
        self.assertEqual([a["package"] for a in apps], ["a.app", "b.app"])
        self.assertEqual(apps[1], {"package": "b.app", "status": "blocked", "daily_limit_minutes": 30, "always_allowed": False})

    def test_always_allowed_apps_do_not_count_toward_screen_time(self):
        today = timezone.localdate()
        AppRule.objects.create(child=self.child, package_name="school", status="allowed", always_allowed=True)
        AppUsage.objects.create(device=self.device, date=today, package_name="school", foreground_seconds=3600)
        AppUsage.objects.create(device=self.device, date=today, package_name="game", foreground_seconds=1200)
        self.assertEqual(screen_time_for(self.child)["used_minutes"], 20)


class DomainRuleTests(RulesTestBase):
    def test_domain_is_normalized(self):
        r = self.client.post("/api/domain-rules/", {"child": self.child.pk, "domain": "  Ejemplo.COM. ", "action": "block"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["domain"], "ejemplo.com")
        # El modelo normaliza también fuera de la API (admin, servicios).
        self.assertEqual(DomainRule.objects.create(child=self.child, domain="OTRO.org.", action="allow").domain, "otro.org")

    def test_urls_rejected(self):
        for bad in ("https://ejemplo.com", "ejemplo.com/ruta", "mal dominio.com"):
            r = self.client.post("/api/domain-rules/", {"child": self.child.pk, "domain": bad, "action": "block"}, format="json")
            self.assertEqual(r.status_code, 400, bad)

    def test_policy_splits_allow_and_block_sorted(self):
        for d, a in (("z.com", "block"), ("a.com", "block"), ("kids.org", "allow")):
            DomainRule.objects.create(child=self.child, domain=d, action=a)
        self.assertEqual(self.rules()["domains"], {"allow": ["kids.org"], "block": ["a.com", "z.com"]})


class ScheduleTests(RulesTestBase):
    """La decisión de si un horario está activo la toma el agente (PolicyEngine.isActive, con su
    test scheduleCrossingMidnight). El backend debe aceptar y transmitir intacta la franja."""

    def test_schedule_crossing_midnight_is_accepted_and_sent_to_agent(self):
        body = {"child": self.child.pk, "name": "Dormir", "weekdays": [4, 0, 0, 1], "start": "20:30", "end": "07:00"}
        r = self.client.post("/api/schedules/", body, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["weekdays"], [0, 1, 4])  # ordenado y sin duplicados
        self.assertEqual(
            self.rules()["schedules"],
            [{"name": "Dormir", "weekdays": [0, 1, 4], "start": "20:30", "end": "07:00"}],
        )

    def test_invalid_weekdays_rejected(self):
        for bad in ([7], [-1], ["lunes"], "0,1"):
            body = {"child": self.child.pk, "weekdays": bad, "start": "21:00", "end": "07:00"}
            self.assertEqual(self.client.post("/api/schedules/", body, format="json").status_code, 400, bad)

    def test_disabled_schedules_not_sent(self):
        Schedule.objects.create(child=self.child, name="Off", weekdays=[0], start=time(22), end=time(6), enabled=False)
        self.assertEqual(self.rules()["schedules"], [])

    def test_schedule_change_changes_version(self):
        s = Schedule.objects.create(child=self.child, weekdays=[0], start=time(21), end=time(7))
        v1 = build_policy(self.device)["version"]
        s.end = time(6, 30)
        s.save()
        self.assertNotEqual(build_policy(self.device)["version"], v1)


class ScreenTimeAndExtraTimeTests(RulesTestBase):
    def test_limit_unique_per_weekday(self):
        ScreenTimeLimit.objects.create(child=self.child, weekday=0, minutes=60)
        r = self.client.post("/api/screen-time-limits/", {"child": self.child.pk, "weekday": 0, "minutes": 90}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_no_limit_means_no_remaining(self):
        self.assertIsNone(screen_time_for(self.child)["remaining_minutes"])

    def test_extra_time_is_always_for_today_and_adds_up(self):
        today = timezone.localdate()
        ScreenTimeLimit.objects.create(child=self.child, weekday=today.weekday(), minutes=60)
        AppUsage.objects.create(device=self.device, date=today, package_name="game", foreground_seconds=3600)
        self.assertEqual(screen_time_for(self.child)["remaining_minutes"], 0)

        yesterday = (today - timedelta(days=1)).isoformat()
        r = self.client.post("/api/extra-time/", {"child": self.child.pk, "minutes": 15, "date": yesterday}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["date"], today.isoformat())  # la fecha enviada se ignora
        self.client.post("/api/extra-time/", {"child": self.child.pk, "minutes": 10}, format="json")
        st = screen_time_for(self.child)
        self.assertEqual((st["extra_minutes"], st["remaining_minutes"]), (25, 25))
        self.assertEqual(ExtraTimeGrant.objects.filter(granted_by=self.parent).count(), 2)

    def test_extra_time_from_other_day_does_not_count(self):
        ExtraTimeGrant.objects.create(child=self.child, date=timezone.localdate() - timedelta(days=1), minutes=30)
        self.assertEqual(screen_time_for(self.child)["extra_minutes"], 0)

    def test_extra_time_goes_in_today_not_in_version(self):
        v1 = build_policy(self.device)["version"]
        ExtraTimeGrant.objects.create(child=self.child, date=timezone.localdate(), minutes=30)
        p = build_policy(self.device)
        self.assertEqual(p["version"], v1)
        self.assertEqual(p["today"]["extra_minutes"], 30)

    def test_extra_time_cannot_be_granted_to_other_parents_child(self):
        r = self.client.post("/api/extra-time/", {"child": self.stranger_child.pk, "minutes": 30}, format="json")
        self.assertEqual(r.status_code, 400)
