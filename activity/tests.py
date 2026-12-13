import threading
from datetime import timedelta
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from activity.models import AgentEvent, Alert, AppUsage, DnsEvent
from devices.models import Child, Device
from rules.models import AppRule

User = get_user_model()
TODAY = "2026-12-13"


def usage(package="com.game", seconds=60, **extra):
    return {"date": TODAY, "package_name": package, "foreground_seconds": seconds, **extra}


def event(type_="boot", ts="2026-12-13T10:00:00Z", **data):
    return {"type": type_, "timestamp": ts, "data": data}


class ActivityTestBase(APITestCase):
    def setUp(self):
        cache.clear()
        self.parent = User.objects.create_user("papa", password="x-segura-123")
        self.child = Child.objects.create(parent=self.parent, name="Hija")
        self.device = Device.objects.create(child=self.child, name="Tablet")
        self.token = self.device.issue_token()

    def as_agent(self):
        self.client.force_authenticate(None)
        self.client.credentials(HTTP_AUTHORIZATION=f"Device {self.token}")

    def as_parent(self, user=None):
        self.client.credentials()
        self.client.force_authenticate(user or self.parent)


class AppUsageTests(ActivityTestBase):
    def post_usage(self, items):
        self.as_agent()
        r = self.client.post("/api/agent/usage/", items, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        return r

    def stored(self, package="com.game"):
        return AppUsage.objects.get(device=self.device, package_name=package)

    def test_never_reduces_stored_value(self):
        self.post_usage([usage(seconds=600)])
        self.post_usage([usage(seconds=300)])  # reenvío viejo o reloj atrasado
        self.assertEqual(self.stored().foreground_seconds, 600)
        self.post_usage([usage(seconds=900)])
        self.assertEqual(self.stored().foreground_seconds, 900)

    def test_duplicate_package_in_same_batch_keeps_max_in_one_row(self):
        self.post_usage([usage(seconds=500), usage(seconds=200)])
        self.assertEqual(AppUsage.objects.filter(device=self.device).count(), 1)
        self.assertEqual(self.stored().foreground_seconds, 500)

    def test_label_only_overwritten_when_sent(self):
        self.post_usage([usage(app_label="Juego")])
        self.post_usage([usage(seconds=120)])
        self.assertEqual(self.stored().app_label, "Juego")

    def test_out_of_range_values_rejected_atomically(self):
        self.as_agent()
        r = self.client.post("/api/agent/usage/", [usage(package="ok"), usage(seconds=86401)], format="json")
        self.assertEqual(r.status_code, 400)
        self.assertFalse(AppUsage.objects.exists())

    def test_list_is_paginated_and_scoped_to_parent(self):
        AppUsage.objects.create(device=self.device, date=TODAY, package_name="mine", foreground_seconds=1)
        other = Device.objects.create(child=Child.objects.create(parent=User.objects.create_user("o"), name="O"), name="T")
        AppUsage.objects.create(device=other, date=TODAY, package_name="theirs", foreground_seconds=1)
        self.as_parent()
        r = self.client.get("/api/usage/")
        self.assertEqual(r.data["count"], 1)
        self.assertEqual(r.data["results"][0]["package_name"], "mine")


class AppUsageConcurrencyTests(TransactionTestCase):
    """select_for_update: envíos simultáneos del mismo contador no pierden el máximo."""

    def test_concurrent_posts_keep_the_max(self):
        parent = User.objects.create_user("papa")
        device = Device.objects.create(child=Child.objects.create(parent=parent, name="H"), name="T")
        token = device.issue_token()
        values = [100, 700, 300, 500, 200, 600]
        barrier = threading.Barrier(len(values))
        errors = []

        def send(seconds):
            try:
                client = APIClient()
                client.credentials(HTTP_AUTHORIZATION=f"Device {token}")
                barrier.wait()
                r = client.post("/api/agent/usage/", [usage(seconds=seconds)], format="json")
                if r.status_code != 200:
                    errors.append(r.status_code)
            finally:
                connection.close()

        with mock.patch("devices.throttling.DeviceRateThrottle.allow_request", return_value=True):
            threads = [threading.Thread(target=send, args=(v,)) for v in values]
            for t in threads:
                t.start()
            for t in threads:
                t.join()
        self.assertEqual(errors, [])
        rows = AppUsage.objects.filter(device=device)
        self.assertEqual(rows.count(), 1)
        self.assertEqual(rows.get().foreground_seconds, max(values))


class AgentEventTests(ActivityTestBase):
    def post_events(self, items, expected=201):
        self.as_agent()
        r = self.client.post("/api/agent/events/", items, format="json")
        self.assertEqual(r.status_code, expected, r.data)
        return r

    def test_resent_batch_is_not_duplicated(self):
        batch = [event("tamper_attempt", detail="adb"), event("boot", ts="2026-12-13T11:00:00Z")]
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.post_events(batch).data, {"saved": 2, "duplicates": 0})
        r = self.post_events(batch)
        self.assertEqual(r.data, {"saved": 0, "duplicates": 2})
        self.assertEqual(AgentEvent.objects.count(), 2)
        self.assertEqual(Alert.objects.filter(kind=Alert.Kind.TAMPER).count(), 1)

    def test_same_type_different_timestamp_is_kept(self):
        self.post_events([event("boot"), event("boot", ts="2026-12-13T10:00:01Z")])
        self.assertEqual(AgentEvent.objects.count(), 2)

    def test_unknown_type_or_bad_payload_rejected(self):
        self.post_events([event("hackeo")], expected=400)
        self.post_events([{"type": "boot", "timestamp": "ayer"}], expected=400)
        self.post_events([{"type": "boot", "timestamp": "2026-12-13T10:00:00Z", "data": ["no", "dict"]}], expected=400)
        self.post_events({"type": "boot"}, expected=400)  # no es lista
        self.assertFalse(AgentEvent.objects.exists())

    def test_malformed_app_installed_does_not_crash(self):
        self.post_events([
            event("app_installed", package=["no", "texto"]),
            event("app_installed", ts="2026-12-13T10:00:01Z", package=""),
            event("app_installed", ts="2026-12-13T10:00:02Z", package=None),
        ])
        self.assertFalse(AppRule.objects.exists())
        self.assertEqual(AgentEvent.objects.count(), 3)  # se guardan crudos igualmente

    def test_long_strings_are_truncated(self):
        self.post_events([event("app_installed", package="p" * 400, label="L" * 400)])
        rule = AppRule.objects.get()
        self.assertEqual((len(rule.package_name), len(rule.app_label)), (255, 120))
        self.assertLessEqual(len(Alert.objects.get().title), 160)

    def test_system_flag_must_be_true_boolean(self):
        self.post_events([event("app_installed", package="com.a", system="false")])
        self.assertEqual(AppRule.objects.get().status, AppRule.Status.PENDING)

    def test_failing_side_effect_does_not_lose_batch(self):
        with mock.patch("devices.agent_views.handle_agent_event", side_effect=[RuntimeError("boom"), None]):
            with self.assertLogs("guardly.agent", "ERROR"):
                r = self.post_events([event("boot"), event("boot", ts="2026-12-13T12:00:00Z")])
        self.assertEqual(r.data["saved"], 2)
        self.assertEqual(AgentEvent.objects.count(), 2)

    def test_tamper_attempt_logged_as_security_event(self):
        with self.assertLogs("guardly.security", "WARNING") as logs:
            self.post_events([event("tamper_attempt", detail="Intentó desactivar admin")])
        self.assertTrue(any("tamper_attempt" in line for line in logs.output))

    def test_limit_reached_alert_deduped_per_day(self):
        self.post_events([event("limit_reached"), event("limit_reached", ts="2026-12-13T18:00:00Z")])
        self.assertEqual(Alert.objects.filter(kind=Alert.Kind.LIMIT_REACHED).count(), 1)


@override_settings(GUARDLY_DNS_INGEST_KEY="k")
class DnsEventTests(ActivityTestBase):
    def ingest(self, events, device=None):
        self.client.force_authenticate(None)
        body = {"device_id": (device or self.device).pk, "source": "nextdns", "events": events}
        return self.client.post("/api/ingest/dns/", body, format="json", HTTP_X_INGEST_KEY="k")

    def test_domains_normalized_and_blocked_alert_deduped(self):
        ts = timezone.now().isoformat()
        r = self.ingest([
            {"timestamp": ts, "domain": "Casino.COM.", "blocked": True, "category": "gambling"},
            {"timestamp": ts, "domain": "casino.com", "blocked": True},
            {"timestamp": ts, "domain": "wiki.org"},
        ])
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(sorted(DnsEvent.objects.values_list("domain", flat=True)), ["casino.com", "casino.com", "wiki.org"])
        self.assertEqual(Alert.objects.filter(kind=Alert.Kind.DOMAIN_BLOCKED).count(), 1)

    def test_unknown_device_404_and_batch_cap(self):
        self.assertEqual(self.client.post("/api/ingest/dns/", {"device_id": 999999, "events": []}, format="json",
                                          HTTP_X_INGEST_KEY="k").status_code, 404)
        many = [{"timestamp": timezone.now().isoformat(), "domain": "a.com"}] * 1001
        self.assertEqual(self.ingest(many).status_code, 400)

    def test_history_filters_and_parent_isolation(self):
        now = timezone.now()
        DnsEvent.objects.create(child=self.child, timestamp=now, domain="bad.com", blocked=True)
        DnsEvent.objects.create(child=self.child, timestamp=now - timedelta(days=2), domain="good.com")
        DnsEvent.objects.create(child=Child.objects.create(parent=User.objects.create_user("o"), name="O"),
                                timestamp=now, domain="ajeno.com")
        self.as_parent()
        self.assertEqual(self.client.get("/api/dns-events/").data["count"], 2)
        self.assertEqual([e["domain"] for e in self.client.get("/api/dns-events/?blocked=true").data["results"]], ["bad.com"])
        self.assertEqual(self.client.get("/api/dns-events/?q=goo").data["count"], 1)

    def test_pagination_default_and_cap(self):
        now = timezone.now()
        DnsEvent.objects.bulk_create(
            DnsEvent(child=self.child, timestamp=now - timedelta(seconds=i), domain=f"d{i}.com") for i in range(510)
        )
        self.as_parent()
        r = self.client.get("/api/dns-events/")
        self.assertEqual((r.data["count"], len(r.data["results"])), (510, 100))
        r = self.client.get("/api/dns-events/?limit=100000")
        self.assertEqual(len(r.data["results"]), 500)  # max_limit


class StatisticsTests(ActivityTestBase):
    URL = "/api/statistics/"

    def setUp(self):
        super().setUp()
        self.today = timezone.localdate()
        self.as_parent()

    def at(self, days_ago, hour=10):
        d = self.today - timedelta(days=days_ago)
        return timezone.make_aware(timezone.datetime(d.year, d.month, d.day, hour, 0))

    def test_period_aggregates(self):
        from rules.models import ScreenTimeLimit

        ScreenTimeLimit.objects.create(child=self.child, weekday=self.today.weekday(), minutes=90)
        AppRule.objects.create(child=self.child, package_name="com.school", always_allowed=True)
        AppUsage.objects.create(device=self.device, date=self.today, package_name="com.game", app_label="Game", foreground_seconds=3600)
        AppUsage.objects.create(device=self.device, date=self.today - timedelta(days=1), package_name="com.game", foreground_seconds=1200)
        AppUsage.objects.create(device=self.device, date=self.today, package_name="com.school", foreground_seconds=6000)
        AppUsage.objects.create(device=self.device, date=self.today - timedelta(days=9), package_name="com.old", foreground_seconds=9000)
        for days_ago in (0, 0, 1, 3):
            DnsEvent.objects.create(child=self.child, timestamp=self.at(days_ago, 9), domain="youtube.com")
        DnsEvent.objects.create(child=self.child, timestamp=self.at(0, 21), domain="casino.com", blocked=True)
        DnsEvent.objects.create(child=self.child, timestamp=self.at(10), domain="old.com")

        r = self.client.get(self.URL, {"child": self.child.pk})
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["days"], 7)
        self.assertEqual(len(r.data["daily"]), 7)
        today = r.data["daily"][-1]
        self.assertEqual(today, {"date": self.today.isoformat(), "minutes": 60, "limit_minutes": 90})  # com.school exenta
        self.assertEqual(r.data["totals"]["screen_minutes"], 80)
        self.assertEqual(r.data["totals"]["avg_daily_minutes"], 80 // 7)
        self.assertEqual(r.data["totals"]["lookups"], 5)  # old.com queda fuera del periodo
        self.assertEqual(r.data["totals"]["blocked"], 1)
        self.assertEqual(r.data["totals"]["unique_domains"], 2)
        self.assertEqual([a["package_name"] for a in r.data["top_apps"]], ["com.school", "com.game"])
        self.assertEqual(r.data["top_apps"][1], {"package_name": "com.game", "app_label": "Game", "minutes": 80, "days": 2})
        yt, casino = r.data["recurring_sites"]
        self.assertEqual((yt["domain"], yt["visits"], yt["days"], yt["blocked_visits"]), ("youtube.com", 4, 3, 0))
        self.assertEqual((casino["domain"], casino["blocked_visits"]), ("casino.com", 1))
        self.assertEqual(r.data["hourly"][9], 4)
        self.assertEqual(r.data["hourly"][21], 1)
        self.assertEqual(sum(r.data["hourly"]), 5)

    def test_days_param_and_fallback(self):
        self.assertEqual(len(self.client.get(self.URL, {"child": self.child.pk, "days": 30}).data["daily"]), 30)
        for bad in ("365", "abc", "-1"):
            self.assertEqual(self.client.get(self.URL, {"child": self.child.pk, "days": bad}).data["days"], 7)

    def test_only_own_children(self):
        other = Child.objects.create(parent=User.objects.create_user("otro"), name="Otro")
        self.assertEqual(self.client.get(self.URL, {"child": other.pk}).status_code, 404)
        self.assertEqual(self.client.get(self.URL).status_code, 404)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.URL, {"child": self.child.pk}).status_code, 401)
