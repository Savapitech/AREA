package dev.area.kotlinpoc

import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

class Api(private val baseUrl: String) {
    @Serializable private data class Credentials(val email: String, val password: String)
    @Serializable private data class Token(@SerialName("access_token") val accessToken: String)
    @Serializable private data class Me(val email: String)
    @Serializable private data class Event(val source: String, val externalId: String)

    private val client = HttpClient {
        expectSuccess = true // 4xx and 5xx throw
        install(ContentNegotiation) { json(Json { ignoreUnknownKeys = true }) }
    }
    private var token: String? = null

    suspend fun register(email: String, password: String) {
        client.post("$baseUrl/auth/register") {
            contentType(ContentType.Application.Json)
            setBody(Credentials(email, password))
        }
    }

    suspend fun login(email: String, password: String) {
        token = client.post("$baseUrl/auth/login") {
            contentType(ContentType.Application.Json)
            setBody(Credentials(email, password))
        }.body<Token>().accessToken
    }

    suspend fun me(): String = client.get("$baseUrl/auth/me") { bearerAuth(token!!) }.body<Me>().email

    suspend fun events(): List<String> =
        client.get("$baseUrl/hooks/events") { bearerAuth(token!!) }.body<List<Event>>().map { "${it.source} ${it.externalId}" }
}
