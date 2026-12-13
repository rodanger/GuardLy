package studio.rodv.guardly.ui

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.format.DateUtils
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import studio.rodv.guardly.BuildConfig
import studio.rodv.guardly.core.AgentService
import studio.rodv.guardly.core.AgentState
import studio.rodv.guardly.core.Api
import studio.rodv.guardly.core.ApiException
import studio.rodv.guardly.core.Enforcer
import studio.rodv.guardly.core.LockReason
import studio.rodv.guardly.core.Prefs

class MainActivity : ComponentActivity() {
    private val enrolled = mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            GuardLyTheme {
                Scaffold(containerColor = Ink) { pad ->
                    Column(
                        Modifier.fillMaxSize().padding(pad).verticalScroll(rememberScrollState()).padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Column(Modifier.widthIn(max = 560.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                            Header()
                            if (enrolled.value) StatusScreen() else EnrollScreen { enrolled.value = true }
                        }
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        val prefs = Prefs(this)
        enrolled.value = prefs.isEnrolled
        if (prefs.isEnrolled || prefs.policyJson != null) AgentService.start(this, tick = true)
    }

    @Composable
    private fun Header() {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("🛡️", fontSize = 32.sp)
            Column {
                Text("GuardLy", fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                Text("Control parental", color = Muted, fontSize = 13.sp)
            }
        }
    }

    @Composable
    private fun EnrollScreen(onDone: () -> Unit) {
        val prefs = remember { Prefs(this) }
        var url by remember { mutableStateOf(prefs.serverUrl ?: "http://") }
        var code by remember { mutableStateOf("") }
        var busy by remember { mutableStateOf(false) }
        var error by remember { mutableStateOf<String?>(null) }
        val scope = rememberCoroutineScope()
        val isOwner = remember { Enforcer(this).isDeviceOwner }

        PanelCard {
            Text("Vincular esta tablet", fontWeight = FontWeight.SemiBold, fontSize = 18.sp)
            Text("En el panel: Dispositivos → Crear y obtener código.", color = Muted, fontSize = 14.sp)
            OutlinedTextField(url, { url = it.trim() }, label = { Text("Servidor") }, singleLine = true,
                modifier = Modifier.fillMaxWidth(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri))
            OutlinedTextField(code, { code = it.uppercase().take(8) }, label = { Text("Código") }, singleLine = true,
                modifier = Modifier.fillMaxWidth(),
                textStyle = androidx.compose.ui.text.TextStyle(fontFamily = FontFamily.Monospace, fontSize = 22.sp, letterSpacing = 4.sp),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters))
            error?.let { Text(it, color = Rose, fontSize = 14.sp) }
            Button(
                enabled = !busy && code.length == 8 && url.length > 8,
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    busy = true; error = null
                    scope.launch {
                        try {
                            val res = withContext(Dispatchers.IO) {
                                Api(url.trimEnd('/'), null).enroll(mapOf(
                                    "code" to code,
                                    "model" to "${Build.MANUFACTURER} ${Build.MODEL}",
                                    "android_version" to Build.VERSION.RELEASE,
                                    "agent_version" to BuildConfig.VERSION_NAME,
                                    "is_device_owner" to isOwner,
                                ))
                            }
                            prefs.serverUrl = url
                            prefs.token = res.token
                            prefs.deviceId = res.deviceId
                            prefs.policyJson = Api.gson.toJson(res.policy)
                            AgentService.start(this@MainActivity, tick = true)
                            onDone()
                        } catch (e: ApiException) {
                            error = e.message
                        } catch (e: Exception) {
                            error = "No se pudo conectar con $url"
                        } finally {
                            busy = false
                        }
                    }
                },
            ) { Text(if (busy) "Vinculando…" else "Vincular") }
        }
        if (!isOwner) OwnerWarning()
    }

    @Composable
    private fun StatusScreen() {
        val s by AgentState.ui.collectAsState()

        PanelCard {
            Text("TIEMPO DE PANTALLA HOY", color = Muted, fontSize = 12.sp, letterSpacing = 1.sp)
            if (s.limitMinutes == null) {
                Text(minutes(s.usedMinutes), fontSize = 40.sp, fontWeight = FontWeight.SemiBold)
                Text("Sin límite para hoy", color = Muted)
            } else {
                Text(
                    if (s.remainingMinutes == 0) "Se acabó el tiempo" else "Te quedan ${minutes(s.remainingMinutes)}",
                    fontSize = 32.sp, fontWeight = FontWeight.SemiBold,
                    color = when { s.remainingMinutes == 0 -> Rose; (s.remainingMinutes ?: 99) < 15 -> Amber; else -> Mint },
                )
                LinearProgressIndicator(
                    progress = { (s.usedMinutes.toFloat() / (s.limitMinutes ?: 1).coerceAtLeast(1)).coerceIn(0f, 1f) },
                    modifier = Modifier.fillMaxWidth(), color = Sky, trackColor = Edge,
                )
                Text("${minutes(s.usedMinutes)} usados de ${minutes(s.limitMinutes)}", color = Muted, fontSize = 14.sp)
            }
            if (s.lock == LockReason.SCHEDULE) Text("🌙 Ahora es «${s.scheduleName}»", color = Amber)
        }

        PanelCard {
            Text("CONTROLES ACTIVOS EN ESTA TABLET", color = Muted, fontSize = 12.sp, letterSpacing = 1.sp)
            listOf(
                "🌐 Algunos sitios web pueden estar bloqueados",
                "📦 Las apps nuevas necesitan aprobación",
                "⏰ Límite de tiempo y hora de dormir",
                "📊 Se registra cuánto tiempo usas cada app y qué sitios visitas",
                "🔒 No se leen tus mensajes, fotos ni archivos",
            ).forEach { Text(it, fontSize = 15.sp) }
            if (s.suspendedCount > 0) Text("${s.suspendedCount} apps en pausa ahora mismo", color = Muted, fontSize = 13.sp)
        }

        if (!s.isDeviceOwner) OwnerWarning()
        if (!s.hasUsageAccess) {
            PanelCard {
                Text("⚠️ Falta el acceso a uso de apps", color = Amber, fontWeight = FontWeight.SemiBold)
                Text("Sin él no se puede medir el tiempo de pantalla.", color = Muted, fontSize = 14.sp)
                OutlinedButton(onClick = { startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) }) { Text("Abrir ajustes") }
            }
        }

        Text(
            buildString {
                append("Última sincronización: ")
                append(if (s.lastSync == 0L) "nunca" else DateUtils.getRelativeTimeSpanString(s.lastSync).toString())
                s.lastError?.let { append(" · $it") }
            },
            color = Muted, fontSize = 12.sp,
        )
    }

    @Composable
    private fun OwnerWarning() {
        PanelCard {
            Text("⚠️ GuardLy no es Device Owner", color = Amber, fontWeight = FontWeight.SemiBold)
            Text("Sin ese permiso no puede bloquear apps ni la tablet. Desde el ordenador:", color = Muted, fontSize = 14.sp)
            Text("adb shell dpm set-device-owner studio.rodv.guardly/.core.AdminReceiver",
                fontFamily = FontFamily.Monospace, fontSize = 12.sp, color = Sky)
        }
    }
}
