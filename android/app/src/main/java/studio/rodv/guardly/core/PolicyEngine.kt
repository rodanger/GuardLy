package studio.rodv.guardly.core

import java.time.LocalDateTime
import java.time.LocalTime

enum class LockReason { NONE, PARENT, SCHEDULE, LIMIT }

data class InstalledApp(val pkg: String, val label: String, val isSystem: Boolean)

data class Decision(
    val lock: LockReason,
    val scheduleName: String?,
    val limitMinutes: Int?,
    val remainingMinutes: Int?,
    val usedMinutes: Int,
    /** Paquetes que deben quedar suspendidos. */
    val suspend: Set<String>,
    /** Apps permitidas también durante el bloqueo. */
    val alwaysAllowed: Set<String>,
)

/** Lógica pura (sin Android) que decide qué aplicar. */
object PolicyEngine {

    fun decide(
        policy: Policy,
        now: LocalDateTime,
        usageSeconds: Map<String, Long>,
        installed: Collection<InstalledApp>,
        /** Paquetes que nunca cuentan como tiempo de pantalla ni se suspenden (este agente, launcher, systemui). */
        exempt: Set<String>,
    ): Decision {
        val rules = policy.rules.apps.associateBy { it.pkg }
        val alwaysAllowed = policy.rules.apps.filter { it.alwaysAllowed && it.status == "allowed" }.map { it.pkg }.toSet()

        // --- Tiempo de pantalla ---
        val countable = usageSeconds.filterKeys { it !in exempt && it !in alwaysAllowed }
        val localUsed = (countable.values.sum() / 60).toInt()
        val today = policy.today?.takeIf { it.date == now.toLocalDate().toString() }
        val used = maxOf(localUsed, today?.usedMinutes ?: 0)
        val limit = policy.rules.screenTimeLimits[(now.dayOfWeek.value - 1).toString()]
        val extra = today?.extraMinutes ?: 0
        val remaining = limit?.let { maxOf(0, it + extra - used) }

        // --- Bloqueo total (prioridad: padre > horario > límite) ---
        val schedule = policy.rules.schedules.firstOrNull { isActive(it, now) }
        val lock = when {
            policy.isLocked -> LockReason.PARENT
            schedule != null -> LockReason.SCHEDULE
            remaining == 0 -> LockReason.LIMIT
            else -> LockReason.NONE
        }

        // --- Apps suspendidas ---
        val suspend = mutableSetOf<String>()
        for (app in installed) {
            if (app.pkg in exempt) continue
            val rule = rules[app.pkg]
            when {
                rule == null -> if (!app.isSystem && policy.rules.settings.requireAppApproval) suspend += app.pkg
                rule.status == "blocked" || rule.status == "pending" -> suspend += app.pkg
                rule.dailyLimitMinutes != null && (usageSeconds[app.pkg] ?: 0) >= rule.dailyLimitMinutes * 60L -> suspend += app.pkg
            }
        }

        return Decision(
            lock = lock,
            scheduleName = schedule?.name,
            limitMinutes = limit?.let { it + extra },
            remainingMinutes = remaining,
            usedMinutes = used,
            suspend = suspend,
            alwaysAllowed = alwaysAllowed,
        )
    }

    /** Franja activa; `weekdays` son los días en que EMPIEZA (puede cruzar medianoche). */
    fun isActive(s: Schedule, now: LocalDateTime): Boolean {
        val start = parse(s.start) ?: return false
        val end = parse(s.end) ?: return false
        val t = now.toLocalTime()
        val today = now.dayOfWeek.value - 1
        val yesterday = (today + 6) % 7
        return if (start < end) {
            today in s.weekdays && t >= start && t < end
        } else if (start > end) {
            (today in s.weekdays && t >= start) || (yesterday in s.weekdays && t < end)
        } else {
            false
        }
    }

    private fun parse(hhmm: String): LocalTime? = runCatching { LocalTime.parse(hhmm.take(5)) }.getOrNull()
}
