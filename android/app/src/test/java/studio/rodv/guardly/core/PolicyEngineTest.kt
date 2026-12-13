package studio.rodv.guardly.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDateTime

class PolicyEngineTest {
    // 2026-12-07 es lunes (weekday 0)
    private val mondayNoon = LocalDateTime.of(2026, 12, 7, 12, 0)
    private val exempt = setOf("studio.rodv.guardly", "launcher")

    private fun policy(
        apps: List<AppRule> = emptyList(),
        limits: Map<String, Int> = emptyMap(),
        schedules: List<Schedule> = emptyList(),
        locked: Boolean = false,
        today: Today? = null,
        approval: Boolean = true,
    ) = Policy(
        isLocked = locked,
        rules = Rules(PolicySettings(requireAppApproval = approval), apps, limits, schedules),
        today = today,
    )

    private fun app(pkg: String, system: Boolean = false) = InstalledApp(pkg, pkg, system)

    @Test fun parentLockWins() {
        val d = PolicyEngine.decide(policy(locked = true, schedules = listOf(Schedule("x", (0..6).toList(), "00:00", "23:59"))),
            mondayNoon, emptyMap(), emptyList(), exempt)
        assertEquals(LockReason.PARENT, d.lock)
    }

    @Test fun scheduleCrossingMidnight() {
        val bed = Schedule("Dormir", listOf(0, 1, 2, 3, 4), "20:30", "07:00")
        assertTrue(PolicyEngine.isActive(bed, LocalDateTime.of(2026, 12, 7, 21, 0)))   // lunes noche
        assertTrue(PolicyEngine.isActive(bed, LocalDateTime.of(2026, 12, 8, 6, 59)))   // martes madrugada (empezó lunes)
        assertFalse(PolicyEngine.isActive(bed, LocalDateTime.of(2026, 12, 8, 7, 0)))
        assertFalse(PolicyEngine.isActive(bed, LocalDateTime.of(2026, 12, 7, 6, 0)))   // lunes madrugada: domingo no está
        assertTrue(PolicyEngine.isActive(bed, LocalDateTime.of(2026, 12, 12, 6, 0)))   // sábado madrugada (empezó viernes)
        assertFalse(PolicyEngine.isActive(bed, LocalDateTime.of(2026, 12, 12, 21, 0))) // sábado noche
    }

    @Test fun limitReachedLocksAndIgnoresExemptAndAlwaysAllowed() {
        val p = policy(
            apps = listOf(AppRule("school", "allowed", alwaysAllowed = true)),
            limits = mapOf("0" to 60),
        )
        val usage = mapOf("youtube" to 3600L, "school" to 5000L, "launcher" to 9000L)
        val d = PolicyEngine.decide(p, mondayNoon, usage, emptyList(), exempt)
        assertEquals(60, d.usedMinutes)
        assertEquals(0, d.remainingMinutes)
        assertEquals(LockReason.LIMIT, d.lock)
        assertEquals(setOf("school"), d.alwaysAllowed)
    }

    @Test fun extraTimeOnlyCountsForToday() {
        val usage = mapOf("youtube" to 3600L)
        val sameDay = PolicyEngine.decide(policy(limits = mapOf("0" to 60), today = Today("2026-12-07", 60, 30, 0)),
            mondayNoon, usage, emptyList(), exempt)
        assertEquals(30, sameDay.remainingMinutes)
        assertEquals(LockReason.NONE, sameDay.lock)
        val stale = PolicyEngine.decide(policy(limits = mapOf("0" to 60), today = Today("2026-12-06", 60, 30, 0)),
            mondayNoon, usage, emptyList(), exempt)
        assertEquals(0, stale.remainingMinutes)
    }

    @Test fun serverUsageFromOtherDevicesCounts() {
        val d = PolicyEngine.decide(policy(limits = mapOf("0" to 60), today = Today("2026-12-07", 60, 0, 50)),
            mondayNoon, mapOf("youtube" to 600L), emptyList(), exempt)
        assertEquals(50, d.usedMinutes)
        assertEquals(10, d.remainingMinutes)
    }

    @Test fun suspensionRules() {
        val p = policy(apps = listOf(
            AppRule("blocked", "blocked"),
            AppRule("pending", "pending"),
            AppRule("ok", "allowed"),
            AppRule("capped", "allowed", dailyLimitMinutes = 30),
        ))
        val installed = listOf(app("blocked"), app("pending"), app("ok"), app("capped"),
            app("new.user.app"), app("chrome", system = true), app("studio.rodv.guardly"))
        val d = PolicyEngine.decide(p, mondayNoon, mapOf("capped" to 1800L), installed, exempt)
        assertEquals(setOf("blocked", "pending", "capped", "new.user.app"), d.suspend)
    }

    @Test fun withoutApprovalNewAppsAreNotSuspended() {
        val d = PolicyEngine.decide(policy(approval = false), mondayNoon, emptyMap(), listOf(app("new.app")), exempt)
        assertTrue(d.suspend.isEmpty())
    }

    @Test fun noLimitMeansNoLock() {
        val d = PolicyEngine.decide(policy(), mondayNoon, mapOf("youtube" to 50_000L), emptyList(), exempt)
        assertEquals(null, d.remainingMinutes)
        assertEquals(LockReason.NONE, d.lock)
    }
}
