package studio.rodv.guardly.core

import android.content.Context
import androidx.core.content.edit

/** Estado persistente del agente (almacenamiento privado de la app). */
class Prefs(context: Context) {
    private val sp = context.applicationContext.getSharedPreferences("guardly", Context.MODE_PRIVATE)

    var serverUrl: String?
        get() = sp.getString("server_url", null)
        set(v) = sp.edit { putString("server_url", v?.trimEnd('/')) }

    /** Token del dispositivo, cifrado con una clave del Android Keystore (ver TokenCipher). */
    var token: String?
        get() {
            sp.getString("token_enc", null)?.let { return TokenCipher.decrypt(it) }
            // Migración: versiones anteriores lo guardaban en claro en "token".
            val legacy = sp.getString("token", null) ?: return null
            runCatching { token = legacy }
            return legacy
        }
        set(v) = sp.edit {
            if (v == null) remove("token_enc") else putString("token_enc", TokenCipher.encrypt(v))
            remove("token")
        }

    var deviceId: Long
        get() = sp.getLong("device_id", 0)
        set(v) = sp.edit { putLong("device_id", v) }

    /** Última política recibida: se sigue aplicando aunque no haya conexión. */
    var policyJson: String?
        get() = sp.getString("policy", null)
        set(v) = sp.edit { putString("policy", v) }

    var suspended: Set<String>
        get() = sp.getStringSet("suspended", emptySet())!!.toSet()
        set(v) = sp.edit { putStringSet("suspended", v) }

    /** Apps ya notificadas al servidor como instaladas. */
    var reportedApps: Set<String>
        get() = sp.getStringSet("reported_apps", emptySet())!!.toSet()
        set(v) = sp.edit { putStringSet("reported_apps", v) }

    var lastSync: Long
        get() = sp.getLong("last_sync", 0)
        set(v) = sp.edit { putLong("last_sync", v) }

    var lastError: String?
        get() = sp.getString("last_error", null)
        set(v) = sp.edit { putString("last_error", v) }

    val isEnrolled get() = !serverUrl.isNullOrBlank() && !token.isNullOrBlank()

    fun policy(): Policy? = policyJson?.let { runCatching { Api.gson.fromJson(it, Policy::class.java) }.getOrNull() }
}
