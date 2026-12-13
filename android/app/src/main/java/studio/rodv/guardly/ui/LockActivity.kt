package studio.rodv.guardly.ui

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import studio.rodv.guardly.core.AgentState
import studio.rodv.guardly.core.LockReason

/** Pantalla de bloqueo. Con Device Owner entra sola en modo kiosko (lockTaskMode=if_whitelisted). */
class LockActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() { /* no se puede salir */ }
        })
        setContent {
            GuardLyTheme {
                val s by AgentState.ui.collectAsState()
                LaunchedEffect(s.lock) {
                    if (s.lock == LockReason.NONE) {
                        runCatching { stopLockTask() }
                        finish()
                    }
                }
                val (icon, title, subtitle) = when (s.lock) {
                    LockReason.SCHEDULE -> Triple("🌙", "Es hora de descansar", "«${s.scheduleName}». La tablet se desbloqueará sola al terminar.")
                    LockReason.LIMIT -> Triple("⏰", "Se acabó el tiempo de hoy", "Has usado ${minutes(s.usedMinutes)}. Mañana tendrás más tiempo.")
                    else -> Triple("🔒", "Tablet en pausa", "Tu papá/mamá ha pausado la tablet por ahora.")
                }
                Column(
                    Modifier.fillMaxSize().padding(32.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(icon, fontSize = 72.sp)
                    Spacer(Modifier.height(16.dp))
                    Text(title, fontSize = 30.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
                    Spacer(Modifier.height(8.dp))
                    Text(subtitle, color = Muted, fontSize = 17.sp, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 480.dp))
                    if (s.alwaysAllowed.isNotEmpty()) {
                        Spacer(Modifier.height(32.dp))
                        Text("Puedes seguir usando:", color = Muted)
                        Spacer(Modifier.height(8.dp))
                        s.alwaysAllowed.forEach { app ->
                            OutlinedButton(onClick = {
                                packageManager.getLaunchIntentForPackage(app.pkg)?.let { startActivity(it) }
                            }, modifier = Modifier.padding(4.dp)) { Text(app.label) }
                        }
                    }
                }
            }
        }
    }
}
