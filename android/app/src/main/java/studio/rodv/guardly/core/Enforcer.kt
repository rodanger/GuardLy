package studio.rodv.guardly.core

import android.Manifest
import android.app.ActivityManager
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.UserManager
import android.util.Log
import studio.rodv.guardly.ui.LockActivity

/** Aplica decisiones con DevicePolicyManager. Sin Device Owner no hace nada (solo informa). */
class Enforcer(private val ctx: Context) {
    private val dpm = ctx.getSystemService(DevicePolicyManager::class.java)
    private val admin = ComponentName(ctx, AdminReceiver::class.java)
    private val prefs = Prefs(ctx)

    val isDeviceOwner: Boolean get() = dpm.isDeviceOwnerApp(ctx.packageName)

    /** Restricciones de base. Nunca bloquea la depuración USB (es la vía de rescate por adb). */
    fun applyBaseline(settings: PolicySettings) {
        if (!isDeviceOwner) return
        restrict(UserManager.DISALLOW_FACTORY_RESET, settings.blockFactoryReset)
        restrict(UserManager.DISALLOW_SAFE_BOOT, settings.blockSafeMode)
        restrict(UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES, settings.blockUnknownSources)
        restrict(UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES_GLOBALLY, settings.blockUnknownSources)
        restrict(UserManager.DISALLOW_ADD_USER, true)
        // Impide saltarse horarios cambiando la hora.
        restrict(UserManager.DISALLOW_CONFIG_DATE_TIME, true)
        runCatching { dpm.setAutoTimeEnabled(admin, true) }
        runCatching { dpm.setUninstallBlocked(admin, ctx.packageName, true) }
        // En modo bloqueo solo se permite el menú de apagado.
        runCatching { dpm.setLockTaskFeatures(admin, DevicePolicyManager.LOCK_TASK_FEATURE_GLOBAL_ACTIONS) }
        if (Build.VERSION.SDK_INT >= 33) {
            runCatching {
                dpm.setPermissionGrantState(admin, ctx.packageName, Manifest.permission.POST_NOTIFICATIONS,
                    DevicePolicyManager.PERMISSION_GRANT_STATE_GRANTED)
            }
        }
    }

    private fun restrict(key: String, on: Boolean) = runCatching {
        if (on) dpm.addUserRestriction(admin, key) else dpm.clearUserRestriction(admin, key)
    }.onFailure { Log.w(TAG, "restricción $key: ${it.message}") }

    /** Suspende/reactiva apps y activa o quita la pantalla de bloqueo. */
    fun apply(d: Decision) {
        if (!isDeviceOwner) return

        val previous = prefs.suspended
        val toSuspend = d.suspend - previous
        val toRelease = previous - d.suspend
        val failed = mutableSetOf<String>()
        if (toRelease.isNotEmpty()) {
            dpm.setPackagesSuspended(admin, toRelease.toTypedArray(), false)
        }
        if (toSuspend.isNotEmpty()) {
            failed += dpm.setPackagesSuspended(admin, toSuspend.toTypedArray(), true)
            if (failed.isNotEmpty()) Log.w(TAG, "No se pudieron suspender: $failed")
        }
        prefs.suspended = d.suspend - failed

        val am = ctx.getSystemService(ActivityManager::class.java)
        val inLockTask = am.lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
        if (d.lock != LockReason.NONE) {
            dpm.setLockTaskPackages(admin, (d.alwaysAllowed + ctx.packageName).toTypedArray())
            // Si ya está en modo bloqueo (pantalla de bloqueo o una app «Siempre»), no la interrumpimos.
            if (!inLockTask) {
                ctx.startActivity(Intent(ctx, LockActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
        } else if (dpm.getLockTaskPackages(admin).isNotEmpty()) {
            // Vaciar la lista termina el modo bloqueo aunque la pantalla de bloqueo esté en segundo plano.
            dpm.setLockTaskPackages(admin, emptyArray())
        }
    }

    companion object { private const val TAG = "GuardLy.Enforcer" }
}
