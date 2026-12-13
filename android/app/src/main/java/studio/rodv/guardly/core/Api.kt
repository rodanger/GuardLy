package studio.rodv.guardly.core

import com.google.gson.Gson
import com.google.gson.JsonParser
import com.google.gson.reflect.TypeToken
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

class ApiException(val code: Int, message: String) : Exception(message)

/** Cliente de /api/agent/. Llamadas bloqueantes: usar desde Dispatchers.IO. */
class Api(private val baseUrl: String, private val token: String?) {

    companion object {
        val gson = Gson()
        private val JSON = "application/json".toMediaType()
        private val http = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .build()
    }

    private fun call(path: String, method: String = "GET", body: Any? = null): String {
        val builder = Request.Builder().url("$baseUrl/api/agent/$path")
        token?.let { builder.header("Authorization", "Device $it") }
        val reqBody = body?.let { gson.toJson(it).toRequestBody(JSON) }
        builder.method(method, if (method == "GET") null else reqBody ?: "{}".toRequestBody(JSON))
        http.newCall(builder.build()).execute().use { r ->
            val text = r.body?.string().orEmpty()
            if (!r.isSuccessful) {
                val detail = runCatching { JsonParser.parseString(text).asJsonObject.get("detail")?.asString }.getOrNull()
                throw ApiException(r.code, detail ?: "HTTP ${r.code}")
            }
            return text
        }
    }

    fun enroll(info: Map<String, Any?>): EnrollResponse =
        gson.fromJson(call("enroll/", "POST", info), EnrollResponse::class.java)

    fun heartbeat(body: Map<String, Any?>): HeartbeatResponse =
        gson.fromJson(call("heartbeat/", "POST", body), HeartbeatResponse::class.java)

    /** Devuelve el JSON crudo (para guardarlo) y la política parseada. */
    fun policy(): Pair<String, Policy> {
        val raw = call("policy/")
        return raw to gson.fromJson(raw, Policy::class.java)
    }

    fun usage(items: List<Map<String, Any?>>) { call("usage/", "POST", items) }

    fun events(items: List<Map<String, Any?>>) { call("events/", "POST", items) }

    fun commands(): List<Command> =
        gson.fromJson(call("commands/"), object : TypeToken<List<Command>>() {}.type)

    fun ack(id: Long, success: Boolean, result: String = "") {
        call("commands/$id/ack/", "POST", mapOf("success" to success, "result" to result))
    }
}
