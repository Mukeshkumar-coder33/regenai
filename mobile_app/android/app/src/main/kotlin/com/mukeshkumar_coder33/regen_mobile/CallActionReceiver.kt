package com.mukeshkumar_coder33.regen_mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

class CallActionReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_DECLINE_CALL = "com.mukeshkumar_coder33.regen_mobile.ACTION_DECLINE_CALL"
        private const val DEFAULT_COMPANY_URL = "https://regen.krishub.in"

        fun handleDeclineBroadcast(context: Context, callId: String, callerId: String, isMeeting: Boolean) {
            if (callId.isEmpty()) return
            android.util.Log.i(
                "REGEN_CALL_PRESENT_DEBUG",
                "handleDeclineBroadcast callId=$callId callerId=$callerId isMeeting=$isMeeting"
            )
            CallNotificationHelper.markCallRejected(context, callId)
            CallNotificationHelper.cancelCallNotification(context, callId)

            val localIntent = Intent(CallNotificationHelper.ACTION_CALL_DECLINED_LOCAL).apply {
                setPackage(context.packageName)
                putExtra(CallNotificationHelper.EXTRA_CALL_ID, callId)
                putExtra("callerId", callerId)
                putExtra("isMeeting", isMeeting)
            }
            context.sendBroadcast(localIntent)
        }

        fun sendRejectRequest(context: Context, callId: String): Boolean {
            val nativePrefs = context.getSharedPreferences("regen_native_calls", Context.MODE_PRIVATE)
            val prefs = context.getSharedPreferences("FlutterSharedPreferences", Context.MODE_PRIVATE)
            val userJsonStr = prefs.getString("flutter.regen_user_session", null)
            val userJson = try {
                if (!userJsonStr.isNullOrEmpty()) JSONObject(userJsonStr) else JSONObject()
            } catch (_: Exception) {
                JSONObject()
            }

            val token = nativePrefs.getString("auth_token", null)?.trim().orEmpty()
                .ifEmpty { userJson.optString("token", "") }
                .ifEmpty { prefs.getString("flutter.regen_jwt_token", "").orEmpty() }
            if (token.isEmpty()) {
                android.util.Log.w("REGEN_CALL_PRESENT_DEBUG", "sendRejectRequest skipped: empty token callId=$callId")
                return false
            }

            val nativeBase = nativePrefs.getString("auth_base_url", null)?.trim().orEmpty()
            val sessionServer = prefs.getString("flutter.regen_session_server_url", null)?.trim().orEmpty()
            val serverMode = prefs.getString("flutter.regen_server_mode", null)?.trim().orEmpty()
            val localServer = prefs.getString("flutter.regen_local_server_url", null)?.trim().orEmpty()
            val legacyServer = prefs.getString("flutter.regen_custom_backend_url", null)?.trim().orEmpty()

            val rawBase = when {
                nativeBase.isNotEmpty() -> nativeBase
                sessionServer.isNotEmpty() -> sessionServer
                serverMode == "local" && localServer.isNotEmpty() -> localServer
                legacyServer.isNotEmpty() -> legacyServer
                else -> DEFAULT_COMPANY_URL
            }
            val baseUrl = rawBase.trimEnd('/')

            val role = nativePrefs.getString("auth_role", null)?.trim().orEmpty()
                .ifEmpty { userJson.optString("role", "staff") }
            val portalView = if (role == "param") "superadmin" else "ems"
            val endpoint = "$baseUrl/api/notifications/calls/$callId/reject"
            android.util.Log.i("REGEN_CALL_PRESENT_DEBUG", "sendRejectRequest POST $endpoint portalView=$portalView")

            for (attempt in 0..1) {
                var conn: HttpURLConnection? = null
                try {
                    conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 8000
                        readTimeout = 8000
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json")
                        setRequestProperty("Accept", "application/json")
                        setRequestProperty("Authorization", "Bearer $token")
                        setRequestProperty("x-portal-view", portalView)
                    }
                    OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                        writer.write("""{"reason":"declined"}""")
                        writer.flush()
                    }
                    val code = conn.responseCode
                    android.util.Log.i("REGEN_CALL_PRESENT_DEBUG", "sendRejectRequest response code=$code attempt=$attempt")
                    if (code in 200..299 || code == 409) {
                        return true
                    }
                    if (code == 404) {
                        return false
                    }
                } catch (e: Exception) {
                    android.util.Log.w("REGEN_CALL_PRESENT_DEBUG", "sendRejectRequest error attempt=$attempt: ${e.message}")
                } finally {
                    conn?.disconnect()
                }
                if (attempt == 0) {
                    try {
                        Thread.sleep(500)
                    } catch (_: InterruptedException) {
                        return false
                    }
                }
            }
            return false
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_DECLINE_CALL) return
        val callId = intent.getStringExtra(CallNotificationHelper.EXTRA_CALL_ID)?.trim().orEmpty()
        if (callId.isEmpty()) return
        val callerId = intent.getStringExtra("callerId")?.trim().orEmpty()
        val isMeeting = intent.getBooleanExtra("isMeeting", false)

        handleDeclineBroadcast(context, callId, callerId, isMeeting)

        val pendingResult = goAsync()
        Thread {
            try {
                sendRejectRequest(context, callId)
            } finally {
                pendingResult.finish()
            }
        }.start()
    }
}
