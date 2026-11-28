package dev.area.kotlinpoc

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import dev.area.kotlinpoc.resources.Res
import dev.area.kotlinpoc.resources.email
import dev.area.kotlinpoc.resources.log_in
import dev.area.kotlinpoc.resources.logged_in_as
import dev.area.kotlinpoc.resources.other_language
import dev.area.kotlinpoc.resources.password
import dev.area.kotlinpoc.resources.register
import dev.area.kotlinpoc.resources.server
import dev.area.kotlinpoc.resources.title
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

@Composable
fun App() {
    var locale by remember { mutableStateOf<String?>(null) } // null: follow the phone language
    CompositionLocalProvider(LocalAppLocale provides locale) {
        key(locale) {
            MaterialTheme {
                Surface(Modifier.fillMaxSize()) {
                    HomePage(onSwitchLanguage = { current -> locale = if (current.startsWith("fr")) "en" else "fr" })
                }
            }
        }
    }
}

@Composable
private fun HomePage(onSwitchLanguage: (String) -> Unit) {
    val scope = rememberCoroutineScope()
    var server by remember { mutableStateOf("http://10.0.2.2:13000") }
    var email by remember { mutableStateOf("mobile@area.dev") }
    var password by remember { mutableStateOf("mobile-password") }
    var user by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf("") }
    var events by remember { mutableStateOf(emptyList<String>()) }
    val currentLocale = LocalAppLocale.current

    fun run(action: suspend (Api) -> Unit) = scope.launch {
        val api = Api(server.trim())
        try {
            action(api)
            api.login(email, password)
            user = api.me()
            events = api.events()
            error = ""
        } catch (e: Exception) {
            error = e.toString()
        }
    }

    Column(
        Modifier.verticalScroll(rememberScrollState()).padding(16.dp).padding(top = 48.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(stringResource(Res.string.title), style = MaterialTheme.typography.headlineSmall)
        TextButton(onClick = { onSwitchLanguage(currentLocale) }) { Text(stringResource(Res.string.other_language)) }
        TextField(server, { server = it }, Modifier.fillMaxWidth(), label = { Text(stringResource(Res.string.server)) })
        TextField(email, { email = it }, Modifier.fillMaxWidth(), label = { Text(stringResource(Res.string.email)) })
        TextField(
            password, { password = it }, Modifier.fillMaxWidth(),
            label = { Text(stringResource(Res.string.password)) },
            visualTransformation = PasswordVisualTransformation(),
        )
        Button(onClick = { run {} }, Modifier.fillMaxWidth()) { Text(stringResource(Res.string.log_in)) }
        OutlinedButton(onClick = { run { it.register(email, password) } }, Modifier.fillMaxWidth()) {
            Text(stringResource(Res.string.register))
        }
        user?.let { Text(stringResource(Res.string.logged_in_as, it)) }
        Text(error)
        events.forEach { Text(it) }
    }
}
