package studio.rodv.guardly.core

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.Process
import android.os.StatFs
import java.time.LocalDate
import java.time.ZoneId

data class UsageSnapshot(
    val secondsByPkg: Map<String, Long>,
    val lastUsed: Map<String, Long>,
    val foreground: String?,
)

object DeviceInfo {

    fun hasUsageAccess(ctx: Context): Boolean {
        val ops = ctx.getSystemService(AppOpsManager::class.java)
        @Suppress("DEPRECATION")
        val mode = ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        return mode == AppOpsManager.MODE_ALLOWED
    }

    /** Tiempo en primer plano por app desde la medianoche local, a partir de los eventos de uso. */
    fun usageToday(ctx: Context): UsageSnapshot {
        if (!hasUsageAccess(ctx)) return UsageSnapshot(emptyMap(), emptyMap(), null)
        val usm = ctx.getSystemService(UsageStatsManager::class.java)
        val start = LocalDate.now().atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        val now = System.currentTimeMillis()
        val events = usm.queryEvents(start, now)
        val e = UsageEvents.Event()

        val open = HashMap<String, Long>()          // "pkg/clase" → inicio
        val totals = HashMap<String, Long>()        // pkg → ms
        val last = HashMap<String, Long>()
        var current: String? = null

        fun close(key: String, ts: Long) {
            val begin = open.remove(key) ?: return
            val pkg = key.substringBefore('/')
            totals[pkg] = (totals[pkg] ?: 0) + (ts - begin).coerceAtLeast(0)
            last[pkg] = ts
        }

        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            val key = "${e.packageName}/${e.className}"
            when (e.eventType) {
                UsageEvents.Event.ACTIVITY_RESUMED -> {
                    open.putIfAbsent(key, e.timeStamp)
                    current = e.packageName
                }
                UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> {
                    close(key, e.timeStamp)
                    if (current == e.packageName && open.keys.none { it.startsWith("${e.packageName}/") }) current = null
                }
                UsageEvents.Event.SCREEN_NON_INTERACTIVE, UsageEvents.Event.DEVICE_SHUTDOWN -> {
                    open.keys.toList().forEach { close(it, e.timeStamp) }
                    current = null
                }
            }
        }
        open.keys.toList().forEach { close(it, now) }

        return UsageSnapshot(
            secondsByPkg = totals.mapValues { (it.value / 1000).coerceAtMost(86_400) },
            lastUsed = last,
            foreground = current,
        )
    }

    /** Apps con icono en el launcher. */
    fun launchableApps(ctx: Context): List<InstalledApp> {
        val pm = ctx.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return queryActivities(pm, intent)
            .map { it.activityInfo.applicationInfo }
            .distinctBy { it.packageName }
            .map { ai ->
                InstalledApp(
                    pkg = ai.packageName,
                    label = pm.getApplicationLabel(ai).toString(),
                    isSystem = ai.flags and ApplicationInfo.FLAG_SYSTEM != 0,
                )
            }
    }

    /** Paquetes que nunca se cuentan ni se suspenden: este agente, launchers y la UI del sistema. */
    fun exemptPackages(ctx: Context): Set<String> {
        val pm = ctx.packageManager
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val launchers = queryActivities(pm, home).map { it.activityInfo.packageName }
        return setOf(ctx.packageName, "com.android.systemui", "com.android.settings") + launchers
    }

    fun label(ctx: Context, pkg: String): String = runCatching {
        val pm = ctx.packageManager
        val info = if (Build.VERSION.SDK_INT >= 33) pm.getApplicationInfo(pkg, PackageManager.ApplicationInfoFlags.of(0))
        else @Suppress("DEPRECATION") pm.getApplicationInfo(pkg, 0)
        pm.getApplicationLabel(info).toString()
    }.getOrDefault("")

    private fun queryActivities(pm: PackageManager, intent: Intent) =
        if (Build.VERSION.SDK_INT >= 33) pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0))
        else @Suppress("DEPRECATION") pm.queryIntentActivities(intent, 0)

    fun battery(ctx: Context): Int? =
        ctx.getSystemService(BatteryManager::class.java)
            .getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            .takeIf { it in 0..100 }

    fun storage(): Pair<Long, Long> {
        val st = StatFs(Environment.getDataDirectory().path)
        return st.totalBytes to st.availableBytes
    }
}
