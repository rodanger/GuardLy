package studio.rodv.guardly.core

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class UiState(
    val lock: LockReason = LockReason.NONE,
    val scheduleName: String? = null,
    val limitMinutes: Int? = null,
    val remainingMinutes: Int? = null,
    val usedMinutes: Int = 0,
    val alwaysAllowed: List<InstalledApp> = emptyList(),
    val suspendedCount: Int = 0,
    val isDeviceOwner: Boolean = false,
    val hasUsageAccess: Boolean = false,
    val lastSync: Long = 0,
    val lastError: String? = null,
)

/** Estado compartido entre el servicio y las pantallas (mismo proceso). */
object AgentState {
    private val _ui = MutableStateFlow(UiState())
    val ui: StateFlow<UiState> = _ui.asStateFlow()

    fun update(state: UiState) { _ui.value = state }
}
