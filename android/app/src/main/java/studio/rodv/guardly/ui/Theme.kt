package studio.rodv.guardly.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

val Ink = Color(0xFF070B14)
val Panel = Color(0xFF0E1524)
val Edge = Color(0xFF1C2740)
val Sky = Color(0xFF38BDF8)
val Mint = Color(0xFF34D399)
val Rose = Color(0xFFFB7185)
val Amber = Color(0xFFFBBF24)
val Muted = Color(0xFF94A3B8)

@Composable
fun GuardLyTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Sky, onPrimary = Ink, background = Ink, surface = Panel,
            onBackground = Color(0xFFE2E8F0), onSurface = Color(0xFFE2E8F0), error = Rose,
        ),
        content = content,
    )
}

@Composable
fun PanelCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Panel),
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
    }
}

fun minutes(m: Int?): String = when {
    m == null -> "—"
    m >= 60 && m % 60 == 0 -> "${m / 60} h"
    m >= 60 -> "${m / 60} h ${m % 60} min"
    else -> "$m min"
}
