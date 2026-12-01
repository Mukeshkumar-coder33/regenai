package com.mukeshkumar_coder33.regen_mobile

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import org.json.JSONObject

class DeclineCallActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        @Suppress("DEPRECATION")
        overridePendingTransition(0, 0)

        val callId = intent?.getStringExtra(CallNotificationHelper.EXTRA_CALL_ID)?.trim().orEmpty()
        val callerId = intent?.getStringExtra("callerId")?.trim().orEmpty()
        val isMeeting = intent?.getBooleanExtra("isMeeting", false) ?: false
        android.util.Log.i(
            "REGEN_CALL_PRESENT_DEBUG",
            "DeclineCallActivity.onCreate callId=$callId callerId=$callerId isMeeting=$isMeeting mainRunning=${MainActivity.isRunning}"
        )

        if (callId.isEmpty()) {
            finishSafely()
            return
        }

        CallActionReceiver.handleDeclineBroadcast(applicationContext, callId, callerId, isMeeting)

        val handler = Handler(Looper.getMainLooper())
        var finished = false
        val finishOnce = Runnable {
            if (!finished) {
                finished = true
                finishSafely()
            }
        }
        handler.postDelayed(finishOnce, 4500L)

        Thread {
            var restOk = false
            try {
                restOk = CallActionReceiver.sendRejectRequest(applicationContext, callId)
            } finally {
                if (!restOk && !MainActivity.isRunning) {
                    val payload = JSONObject().apply {
                        put("type", if (isMeeting) "team_meeting" else "call")
                        put("callId", callId)
                        if (isMeeting) put("meetingId", callId)
                        if (callerId.isNotEmpty()) put("callerId", callerId)
                        put("actionId", "decline_call")
                    }
                    val fallbackIntent = Intent(applicationContext, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION
                        putExtra(CallNotificationHelper.EXTRA_CALL_PAYLOAD, payload.toString())
                    }
                    startActivity(fallbackIntent)
                }
                handler.post(finishOnce)
            }
        }.start()
    }

    private fun finishSafely() {
        if (!isFinishing && !isDestroyed) {
            finish()
            @Suppress("DEPRECATION")
            overridePendingTransition(0, 0)
        }
    }
}
