package dev.area.kotlinpoc

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ProvidedValue

/**
 * Compose resources follow the system language and have no setting to force
 * another one: each platform overrides its own locale (JetBrains' documented approach).
 */
expect object LocalAppLocale {
    val current: String @Composable get
    @Composable infix fun provides(value: String?): ProvidedValue<*>
}
