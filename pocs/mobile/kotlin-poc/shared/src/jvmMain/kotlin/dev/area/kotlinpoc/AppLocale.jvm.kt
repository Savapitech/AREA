package dev.area.kotlinpoc

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ProvidedValue
import androidx.compose.runtime.staticCompositionLocalOf
import java.util.Locale

actual object LocalAppLocale {
    private val default = Locale.getDefault().toString()
    private val local = staticCompositionLocalOf { default }

    actual val current: String
        @Composable get() = local.current

    @Composable
    actual infix fun provides(value: String?): ProvidedValue<*> {
        val tag = value ?: default
        Locale.setDefault(Locale.forLanguageTag(tag))
        return local.provides(tag)
    }
}
