package com.mukeshkumar_coder33.regen_mobile

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import org.json.JSONObject

object CallNotificationHelper {
    const val CALL_CHANNEL_ID = "regen_incoming_calls_v4"
    const val CALL_CHANNEL_NAME = "Incoming Voice & Video Calls"
    const val CALL_SILENT_CHANNEL_ID = "regen_incoming_calls_silent_v2"
    const val CALL_SILENT_CHANNEL_NAME = "Incoming Calls (In-App Ringtone)"

    const val EXTRA_CALL_PAYLOAD = "regen_call_payload"
    const val ACTION_CALL_DECLINED_LOCAL = "com.mukeshkumar_coder33.regen_mobile.ACTION_CALL_DECLINED_LOCAL"
    const val EXTRA_CALL_ID = "callId"

    private const val PREFS_NATIVE_CALLS = "regen_native_calls"
    private const val KEY_REJECTED_IDS = "rejected_call_ids"
    private const val KEY_AUTH_TOKEN = "auth_token"
    private const val KEY_AUTH_BASE_URL = "auth_base_url"
    private const val KEY_AUTH_ROLE = "auth_role"

    fun syncAuthContext(context: Context, token: String, baseUrl: String, role: String) {
        val prefs = context.getSharedPreferences(PREFS_NATIVE_CALLS, Context.MODE_PRIVATE)
        prefs.edit()
            .putString(KEY_AUTH_TOKEN, token)
            .putString(KEY_AUTH_BASE_URL, baseUrl.trimEnd('/'))
            .putString(KEY_AUTH_ROLE, role)
            .apply()
    }

    fun getAuthRole(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NATIVE_CALLS, Context.MODE_PRIVATE)
        return prefs.getString(KEY_AUTH_ROLE, "")?.trim().orEmpty()
    }

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        val ringtoneUri = Uri.parse("android.resource://${context.packageName}/raw/regen_ringtone")
        val ringtoneAttrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()

        val callChannel = NotificationChannel(
            CALL_CHANNEL_ID,
            CALL_CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Real-time incoming voice and video calls when app is backgrounded or terminated"
            setSound(ringtoneUri, ringtoneAttrs)
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 1000, 800, 1000, 800, 1000)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        val silentChannel = NotificationChannel(
            CALL_SILENT_CHANNEL_ID,
            CALL_SILENT_CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Visual incoming call notification when in-app ringtone is active"
            setSound(null, null)
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }

        nm.createNotificationChannel(callChannel)
        nm.createNotificationChannel(silentChannel)
    }

    fun isAppInForeground(context: Context): Boolean {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
        val procs = am.runningAppProcesses ?: return false
        val pkg = context.packageName
        for (p in procs) {
            if (p.processName == pkg &&
                p.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
            ) {
                return true
            }
        }
        return false
    }

    fun markCallRejected(context: Context, callId: String) {
        if (callId.isEmpty()) return
        val prefs = context.getSharedPreferences(PREFS_NATIVE_CALLS, Context.MODE_PRIVATE)
        val existing = prefs.getStringSet(KEY_REJECTED_IDS, emptySet())?.toMutableSet() ?: mutableSetOf()
        if (existing.size > 50) {
            existing.clear()
        }
        existing.add(callId)
        prefs.edit().putStringSet(KEY_REJECTED_IDS, existing).apply()
    }

    fun isCallRejected(context: Context, callId: String): Boolean {
        if (callId.isEmpty()) return false
        val prefs = context.getSharedPreferences(PREFS_NATIVE_CALLS, Context.MODE_PRIVATE)
        val existing = prefs.getStringSet(KEY_REJECTED_IDS, emptySet()) ?: return false
        return existing.contains(callId)
    }

    fun notificationIdFor(callId: String): Int =
        ("call:$callId").hashCode() and 0x7FFFFFFF

    fun cancelCallNotification(context: Context, callId: String) {
        IncomingCallActivity.finishIfMatching(callId)
        CallRingtoneService.stop(context)
        val nm = NotificationManagerCompat.from(context)
        nm.cancel(CallRingtoneService.FOREGROUND_NOTIF_ID)
        if (callId.isEmpty()) return
        nm.cancel(notificationIdFor(callId))
        nm.cancel("call:$callId", 0)
        nm.cancel(callId.hashCode() and 0x7FFFFFFF)
    }

    fun buildIncomingCallNotification(
        context: Context,
        callId: String,
        callerId: String,
        callerName: String,
        mediaType: String,
        meetingTitle: String?,
        isMeeting: Boolean,
        silent: Boolean
    ): Notification {
        ensureChannels(context)

        val channelId = if (silent) CALL_SILENT_CHANNEL_ID else CALL_CHANNEL_ID
        val customTitle = meetingTitle?.trim().orEmpty()
        val title = if (isMeeting) {
            if (customTitle.isNotEmpty()) customTitle
            else "Group ${if (mediaType == "voice") "Voice" else "Video"} Call"
        } else {
            "Incoming ${if (mediaType == "video") "Video" else "Voice"} Call"
        }
        val body = if (isMeeting) {
            "$callerName started a group call"
        } else {
            "$callerName is calling you..."
        }

        val basePayload = JSONObject().apply {
            put("type", if (isMeeting) "team_meeting" else "call")
            put("callId", callId)
            if (isMeeting) put("meetingId", callId)
            put("callerId", callerId)
            put("callerName", callerName)
            put("mediaType", mediaType)
        }

        val openPayload = JSONObject(basePayload.toString())
        val acceptPayload = JSONObject(basePayload.toString()).apply {
            put("actionId", "accept_call")
        }

        val immutableFlag = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val baseReqCode = ("call:$callId").hashCode() and 0x0FFFFFFF

        val openIntent = Intent(context, MainActivity::class.java).apply {
            action = "com.mukeshkumar_coder33.regen_mobile.ACTION_OPEN_CALL"
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_CALL_PAYLOAD, openPayload.toString())
        }
        val openPending = PendingIntent.getActivity(context, baseReqCode, openIntent, immutableFlag)

        val acceptIntent = Intent(context, MainActivity::class.java).apply {
            action = "com.mukeshkumar_coder33.regen_mobile.ACTION_ACCEPT_CALL"
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_CALL_PAYLOAD, acceptPayload.toString())
        }
        val answerPending = PendingIntent.getActivity(context, baseReqCode + 1, acceptIntent, immutableFlag)

        val declineIntent = Intent(context, DeclineCallActivity::class.java).apply {
            action = CallActionReceiver.ACTION_DECLINE_CALL
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION
            putExtra(EXTRA_CALL_ID, callId)
            putExtra("callerId", callerId)
            putExtra("isMeeting", isMeeting)
        }
        val declinePending = PendingIntent.getActivity(context, baseReqCode + 2, declineIntent, immutableFlag)

        val lockScreenIntent = Intent(context, IncomingCallActivity::class.java).apply {
            action = "com.mukeshkumar_coder33.regen_mobile.ACTION_LOCKSCREEN_INCOMING_CALL"
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION
            putExtra(EXTRA_CALL_ID, callId)
            putExtra("callerId", callerId)
            putExtra("callerName", callerName)
            putExtra("mediaType", mediaType)
            putExtra("meetingTitle", meetingTitle ?: "")
            putExtra("isMeeting", isMeeting)
        }
        val fullScreenPending = PendingIntent.getActivity(context, baseReqCode + 3, lockScreenIntent, immutableFlag)

        val canFullScreen = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.canUseFullScreenIntent()
        } else {
            true
        }
        android.util.Log.i(
            "REGEN_CALL_PRESENT_DEBUG",
            "buildNotif callId=$callId callerName=$callerName mediaType=$mediaType isMeeting=$isMeeting silent=$silent canFullScreen=$canFullScreen fullScreenTarget=IncomingCallActivity"
        )

        val callerPerson = Person.Builder()
            .setName(if (isMeeting) title else callerName)
            .setImportant(true)
            .build()

        val ringtoneUri = Uri.parse("android.resource://${context.packageName}/raw/regen_ringtone")

        val builder = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(false)
            .setTimeoutAfter(46000L)
            .setContentIntent(openPending)
            .setFullScreenIntent(fullScreenPending, true)
            .setVibrate(longArrayOf(0, 1000, 800, 1000, 800, 1000))
            .setStyle(
                NotificationCompat.CallStyle.forIncomingCall(
                    callerPerson,
                    declinePending,
                    answerPending
                ).setIsVideo(mediaType == "video")
            )

        if (!silent) {
            builder.setSound(ringtoneUri)
        } else {
            builder.setSilent(true)
        }

        val notification = builder.build()
        if (!silent) {
            notification.flags = notification.flags or Notification.FLAG_INSISTENT
        }
        return notification
    }

    fun showIncomingCallNotification(
        context: Context,
        callId: String,
        callerId: String,
        callerName: String,
        mediaType: String,
        meetingTitle: String?,
        isMeeting: Boolean,
        silent: Boolean
    ) {
        if (callId.isEmpty()) return
        if (isCallRejected(context, callId)) return

        if (CallRingtoneService.activeCallId == callId) {
            return
        }

        if (!silent) {
            try {
                CallRingtoneService.start(
                    context = context,
                    callId = callId,
                    callerId = callerId,
                    callerName = callerName,
                    mediaType = mediaType,
                    meetingTitle = meetingTitle,
                    isMeeting = isMeeting
                )
                return
            } catch (_: Exception) {
            }
        }

        val notification = buildIncomingCallNotification(
            context = context,
            callId = callId,
            callerId = callerId,
            callerName = callerName,
            mediaType = mediaType,
            meetingTitle = meetingTitle,
            isMeeting = isMeeting,
            silent = silent
        )
        try {
            NotificationManagerCompat.from(context).notify(notificationIdFor(callId), notification)
        } catch (_: SecurityException) {
        }
    }
}
