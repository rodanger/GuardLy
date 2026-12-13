package studio.rodv.guardly.core

import com.google.gson.annotations.SerializedName

// Todos los parámetros tienen valor por defecto: así Gson usa el constructor vacío
// y los campos que falten en el JSON conservan su default.

data class Policy(
    val version: String = "",
    @SerializedName("is_locked") val isLocked: Boolean = false,
    val rules: Rules = Rules(),
    val today: Today? = null,
)

data class Rules(
    val settings: PolicySettings = PolicySettings(),
    val apps: List<AppRule> = emptyList(),
    @SerializedName("screen_time_limits") val screenTimeLimits: Map<String, Int> = emptyMap(),
    val schedules: List<Schedule> = emptyList(),
)

data class PolicySettings(
    @SerializedName("require_app_approval") val requireAppApproval: Boolean = true,
    @SerializedName("block_unknown_sources") val blockUnknownSources: Boolean = true,
    @SerializedName("block_factory_reset") val blockFactoryReset: Boolean = true,
    @SerializedName("block_safe_mode") val blockSafeMode: Boolean = true,
)

data class AppRule(
    @SerializedName("package") val pkg: String = "",
    val status: String = "allowed", // allowed | blocked | pending
    @SerializedName("daily_limit_minutes") val dailyLimitMinutes: Int? = null,
    @SerializedName("always_allowed") val alwaysAllowed: Boolean = false,
)

data class Schedule(
    val name: String = "",
    val weekdays: List<Int> = emptyList(), // 0 = lunes
    val start: String = "00:00",
    val end: String = "00:00",
)

data class Today(
    val date: String = "",
    @SerializedName("limit_minutes") val limitMinutes: Int? = null,
    @SerializedName("extra_minutes") val extraMinutes: Int = 0,
    @SerializedName("used_minutes") val usedMinutes: Int = 0,
    @SerializedName("remaining_minutes") val remainingMinutes: Int? = null,
)

data class EnrollResponse(
    @SerializedName("device_id") val deviceId: Long = 0,
    val token: String = "",
    val policy: Policy = Policy(),
)

data class HeartbeatResponse(
    @SerializedName("policy_version") val policyVersion: String = "",
    @SerializedName("policy_changed") val policyChanged: Boolean = false,
    @SerializedName("is_locked") val isLocked: Boolean = false,
    @SerializedName("pending_commands") val pendingCommands: Int = 0,
)

data class Command(
    val id: Long = 0,
    val type: String = "",
)
