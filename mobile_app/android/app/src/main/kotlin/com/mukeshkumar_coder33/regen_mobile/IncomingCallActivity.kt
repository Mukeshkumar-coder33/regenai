package com.mukeshkumar_coder33.regen_mobile

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.lang.ref.WeakReference

class IncomingCallActivity : Activity() {
    companion object {
        private var currentRef: WeakReference<IncomingCallActivity>? = null
        @Volatile
        private var currentCallId: String? = null

        fun finishIfMatching(callId: String) {
            if (callId.isEmpty() || currentCallId == callId) {
                val act = currentRef?.get() ?: return
                act.runOnUiThread {
                    if (!act.isFinishing && !act.isDestroyed) {
                        act.finish()
                    }
                }
            }
        }
    }

    private var callId: String = ""
    private var callerId: String = ""
    private var callerName: String = "Colleague"
    private var mediaType: String = "voice"
    private var meetingTitle: String = ""
    private var isMeeting: Boolean = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
            )
        }

        callId = intent?.getStringExtra(CallNotificationHelper.EXTRA_CALL_ID)?.trim().orEmpty()
        callerId = intent?.getStringExtra("callerId")?.trim().orEmpty()
        callerName = intent?.getStringExtra("callerName")?.trim().orEmpty().ifEmpty { "Colleague" }
        mediaType = intent?.getStringExtra("mediaType")?.trim().orEmpty().ifEmpty { "voice" }
        meetingTitle = intent?.getStringExtra("meetingTitle")?.trim().orEmpty()
        isMeeting = intent?.getBooleanExtra("isMeeting", false) ?: false

        android.util.Log.i(
            "REGEN_CALL_PRESENT_DEBUG",
            "IncomingCallActivity.onCreate callId=$callId callerName=$callerName mediaType=$mediaType isMeeting=$isMeeting"
        )

        if (callId.isEmpty() || CallNotificationHelper.isCallRejected(applicationContext, callId)) {
            finish()
            return
        }

        currentCallId = callId
        currentRef = WeakReference(this)
        buildLockScreenCallUi()
    }

    private fun buildLockScreenCallUi() {
        val density = resources.displayMetrics.density
        fun dp(v: Int): Int = (v * density).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#FF0A1411"))
            setPadding(dp(24), dp(48), dp(24), dp(48))
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(28), dp(24), dp(28))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#FF132620"))
                cornerRadius = dp(28).toFloat()
                setStroke(dp(1), Color.parseColor("#33FFFFFF"))
            }
        }

        val badgeText = if (isMeeting) {
            if (meetingTitle.isNotEmpty()) meetingTitle
            else "Group ${if (mediaType == "voice") "Voice" else "Video"} Call"
        } else {
            if (mediaType == "video") "Incoming Video Call" else "Incoming Voice Call"
        }

        val badge = TextView(this).apply {
            text = badgeText
            setTextColor(Color.WHITE)
            textSize = 12f
            setTypeface(null, Typeface.BOLD)
            setPadding(dp(14), dp(6), dp(14), dp(6))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#591F6B52"))
                cornerRadius = dp(99).toFloat()
            }
        }
        card.addView(badge)

        val initials = callerName
            .split(Regex("\\s+"))
            .filter { it.isNotEmpty() }
            .take(2)
            .joinToString("") { it.first().uppercaseChar().toString() }
            .ifEmpty { "U" }

        val avatar = TextView(this).apply {
            text = initials
            setTextColor(Color.WHITE)
            textSize = 28f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#FF1F6B52"))
            }
        }
        card.addView(
            avatar,
            LinearLayout.LayoutParams(dp(92), dp(92)).apply {
                topMargin = dp(22)
                bottomMargin = dp(16)
            }
        )

        val nameView = TextView(this).apply {
            text = callerName
            setTextColor(Color.WHITE)
            textSize = 22f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
        }
        card.addView(nameView)

        val subtitleView = TextView(this).apply {
            text = if (isMeeting) "$callerName started a group call" else "is calling you via ReGen Messenger..."
            setTextColor(Color.parseColor("#B3FFFFFF"))
            textSize = 13f
            gravity = Gravity.CENTER
        }
        card.addView(
            subtitleView,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(6)
                bottomMargin = dp(28)
            }
        )

        val actionsRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
        }

        val declineBtn = TextView(this).apply {
            text = "Decline"
            setTextColor(Color.WHITE)
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#FFDC2626"))
                cornerRadius = dp(99).toFloat()
            }
            setOnClickListener { handleDeclineTap() }
        }
        actionsRow.addView(
            declineBtn,
            LinearLayout.LayoutParams(dp(124), dp(52)).apply {
                marginEnd = dp(16)
            }
        )

        val acceptBtn = TextView(this).apply {
            text = "Accept"
            setTextColor(Color.WHITE)
            textSize = 15f
            setTypeface(null, Typeface.BOLD)
            gravity = Gravity.CENTER
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#FF16A34A"))
                cornerRadius = dp(99).toFloat()
            }
            setOnClickListener { handleAcceptTap() }
        }
        actionsRow.addView(
            acceptBtn,
            LinearLayout.LayoutParams(dp(124), dp(52))
        )

        card.addView(actionsRow)
        root.addView(
            card,
            LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        )
        setContentView(root)
    }

    private fun handleDeclineTap() {
        android.util.Log.i("REGEN_CALL_PRESENT_DEBUG", "IncomingCallActivity.handleDeclineTap callId=$callId")
        val declineIntent = Intent(this, DeclineCallActivity::class.java).apply {
            action = CallActionReceiver.ACTION_DECLINE_CALL
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION
            putExtra(CallNotificationHelper.EXTRA_CALL_ID, callId)
            putExtra("callerId", callerId)
            putExtra("isMeeting", isMeeting)
        }
        startActivity(declineIntent)
        finish()
    }

    private fun handleAcceptTap() {
        android.util.Log.i("REGEN_CALL_PRESENT_DEBUG", "IncomingCallActivity.handleAcceptTap callId=$callId")
        CallRingtoneService.stop(applicationContext)
        CallNotificationHelper.cancelCallNotification(applicationContext, callId)
        MainActivity.enableShowWhenLockedForActiveCall()

        val payload = JSONObject().apply {
            put("type", if (isMeeting) "team_meeting" else "call")
            put("callId", callId)
            if (isMeeting) put("meetingId", callId)
            put("callerId", callerId)
            put("callerName", callerName)
            put("mediaType", mediaType)
            put("actionId", "accept_call")
            put("lockScreenCall", true)
        }

        val acceptIntent = Intent(this, MainActivity::class.java).apply {
            action = "com.mukeshkumar_coder33.regen_mobile.ACTION_ACCEPT_CALL"
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(CallNotificationHelper.EXTRA_CALL_PAYLOAD, payload.toString())
        }
        startActivity(acceptIntent)
        finish()
    }

    override fun onDestroy() {
        if (currentCallId == callId) {
            currentCallId = null
        }
        super.onDestroy()
    }
}
