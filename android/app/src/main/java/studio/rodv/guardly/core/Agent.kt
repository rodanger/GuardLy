package studio.rodv.guardly.core

import android.content.Context
import android.os.Build
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import studio.rodv.guardly.BuildConfig
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

/** Un ciclo del agente: sincroniza con el servidor (si puede) y aplica la política guardada. */
class Agent(context: Context) {
    private val ctx = context.applicationContext
    private val prefs = Prefs(ctx)
    private val enforcer = Enforcer(ctx)

    companion object {
        private const val TAG = "GuardLy.Agent"
        private val mutex = Mutex()
    }

    suspend fun tick() = mutex.withLock {
        withContext(Dispatchers.IO) {
            val usage = DeviceInfo.usageToday(ctx)
            val installed = DeviceInfo.launchableApps(ctx)
            val exempt = DeviceInfo.exemptPackages(ctx)

            // 1) Red: órdenes, heartbeat y política. Si falla, seguimos con la política guardada.
            var commands = emptyList<Command>()
            val api = prefs.token?.let { t -> prefs.serverUrl?.let { Api(it, t) } }
            if (api != null) {
                try {
                    commands = api.commands()
                    val (total, free) = DeviceInfo.storage()
                    val hb = api.heartbeat(mapOf(
                        "battery_level" to DeviceInfo.battery(ctx),
                        "storage_total_bytes" to total,
                        "storage_free_bytes" to free,
                        "foreground_app" to (usage.foreground ?: ""),
                        "agent_version" to BuildConfig.VERSION_NAME,
                        "android_version" to Build.VERSION.RELEASE,
                        "is_device_owner" to enforcer.isDeviceOwner,
                        "policy_version" to (prefs.policy()?.version ?: ""),
                    ))
                    if (hb.policyChanged || commands.isNotEmpty() || prefs.policyJson == null) {
                        val (raw, _) = api.policy()
                        prefs.policyJson = raw
                    }
                    prefs.lastSync = System.currentTimeMillis()
                    prefs.lastError = null
                } catch (e: ApiException) {
                    Log.w(TAG, "API ${e.code}: ${e.message}")
                    prefs.lastError = e.message
                    if (e.code == 401) prefs.token = null // revinculado o eliminado desde el panel
                } catch (e: Exception) {
                    Log.w(TAG, "Sin conexión: ${e.message}")
                    prefs.lastError = "Sin conexión con el servidor"
                }
            }

            // 2) Aplicar (funciona sin conexión).
            val policy = prefs.policy()
            var decision: Decision? = null
            if (policy != null) {
                decision = PolicyEngine.decide(policy, LocalDateTime.now(), usage.secondsByPkg, installed, exempt)
            }
            // Publicar antes de aplicar: la pantalla de bloqueo lee este estado al abrirse.
            publish(decision, installed)
            if (policy != null && decision != null) {
                enforcer.applyBaseline(policy.rules.settings)
                enforcer.apply(decision)
            }

            // 3) Subidas y confirmaciones.
            if (api != null && prefs.token != null) {
                runCatching { reportNewApps(api, installed, policy, exempt) }.onFailure { Log.w(TAG, "eventos: ${it.message}") }
                runCatching { uploadUsage(api, usage, exempt) }.onFailure { Log.w(TAG, "uso: ${it.message}") }
                commands.forEach { c -> runCatching { api.ack(c.id, success = enforcer.isDeviceOwner, result = if (enforcer.isDeviceOwner) "" else "La app no es Device Owner") } }
            }
        }
    }

    private fun publish(d: Decision?, installed: List<InstalledApp>) {
        AgentState.update(UiState(
            lock = d?.lock ?: LockReason.NONE,
            scheduleName = d?.scheduleName,
            limitMinutes = d?.limitMinutes,
            remainingMinutes = d?.remainingMinutes,
            usedMinutes = d?.usedMinutes ?: 0,
            alwaysAllowed = installed.filter { d != null && it.pkg in d.alwaysAllowed }.sortedBy { it.label },
            suspendedCount = d?.suspend?.size ?: 0,
            isDeviceOwner = enforcer.isDeviceOwner,
            hasUsageAccess = DeviceInfo.hasUsageAccess(ctx),
            lastSync = prefs.lastSync,
            lastError = prefs.lastError,
        ))
    }

    /** Informa al servidor de apps que aún no tienen regla (una sola vez por app). */
    private fun reportNewApps(api: Api, installed: List<InstalledApp>, policy: Policy?, exempt: Set<String>) {
        val known = policy?.rules?.apps?.map { it.pkg }?.toSet() ?: return
        // Las que ya tienen regla salen de la lista: si el padre borra la regla, se vuelve a notificar.
        val reported = prefs.reportedApps - known
        prefs.reportedApps = reported
        val fresh = installed.filter { it.pkg !in known && it.pkg !in reported && it.pkg !in exempt }
        if (fresh.isEmpty()) return
        val now = Instant.now().toString()
        api.events(fresh.map {
            mapOf("type" to "app_installed", "timestamp" to now,
                "data" to mapOf("package" to it.pkg, "label" to it.label, "system" to it.isSystem))
        })
        prefs.reportedApps = reported + fresh.map { it.pkg }
    }

    private fun uploadUsage(api: Api, usage: UsageSnapshot, exempt: Set<String>) {
        val today = LocalDate.now().toString()
        val items = usage.secondsByPkg.filter { it.key !in exempt && it.value > 0 }.map { (pkg, sec) ->
            mapOf(
                "date" to today,
                "package_name" to pkg,
                "app_label" to DeviceInfo.label(ctx, pkg),
                "foreground_seconds" to sec,
                "last_used" to usage.lastUsed[pkg]?.let { Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).toOffsetDateTime().toString() },
            )
        }
        if (items.isNotEmpty()) api.usage(items)
    }
}
