package dev.area.kotlinpoc

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.runComposeUiTest
import java.util.Locale
import kotlin.test.Test

@OptIn(ExperimentalTestApi::class)
class AppTest {
    @Test
    fun switchesTheScreenFromEnglishToFrench() = runComposeUiTest {
        Locale.setDefault(Locale.ENGLISH)
        setContent { App() }
        onNodeWithText("Français").performClick()
        onNodeWithText("Se connecter").assertExists()
    }
}
