package studio.rodv.guardly.core

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.ServiceCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import studio.rodv.guardly.R
import studio.rodv.guardly.ui.MainActivity

/** Servicio en primer plano: ejecuta el ciclo del agente cada minuto. */
class AgentService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var loop: Job? = null

    private val screenOn = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { tickNow() }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 34) {
            val exempted = Enforcer(this).isDeviceOwner && runCatching {
                ServiceCompat.startForeground(this, NOTIF_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED)
            }.onFailure { Log.w(TAG, "systemExempted rechazado: ${it.message}") }.isSuccess
            if (!exempted) {
                ServiceCompat.startForeground(this, NOTIF_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            }
        } else {
            ServiceCompat.startForeground(this, NOTIF_ID, notification(), 0)
        }
        registerReceiver(screenOn, IntentFilter(Intent.ACTION_SCREEN_ON))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (loop?.isActive != true) {
            loop = scope.launch {
                while (isActive) {
                    runCatching { Agent(this@AgentService).tick() }.onFailure { Log.e(TAG, "tick", it) }
                    delay(INTERVAL_MS)
                }
            }
        } else if (intent?.action == ACTION_TICK) {
            tickNow()
        }
        return START_STICKY
    }

    private fun tickNow() {
        scope.launch { runCatching { Agent(this@AgentService).tick() }.onFailure { Log.e(TAG, "tick", it) } }
    }

    override fun onDestroy() {
        unregisterReceiver(screenOn)
        scope.cancel()
        super.onDestroy()
    }

    private fun notification(): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(CHANNEL, "Control parental activo", NotificationManager.IMPORTANCE_MIN)
        )
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("GuardLy activo")
            .setContentText("Los controles parentales están funcionando.")
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }

    companion object {
        private const val TAG = "GuardLy.Service"
        private const val CHANNEL = "agent"
        private const val NOTIF_ID = 1
        private const val INTERVAL_MS = 60_000L
        const val ACTION_TICK = "studio.rodv.guardly.TICK"

        fun start(ctx: Context, tick: Boolean = false) {
            val i = Intent(ctx, AgentService::class.java)
            if (tick) i.action = ACTION_TICK
            ctx.startForegroundService(i)
        }
    }
}
