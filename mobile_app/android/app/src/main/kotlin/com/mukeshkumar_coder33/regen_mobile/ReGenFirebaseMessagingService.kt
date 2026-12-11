package com.mukeshkumar_coder33.regen_mobile

import com.google.firebase.messaging.RemoteMessage
import io.flutter.plugins.firebase.messaging.FlutterFirebaseMessagingService

class ReGenFirebaseMessagingService : FlutterFirebaseMessagingService() {
    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        val data = remoteMessage.data
        val type = data["type"].orEmpty()
        val callId = (data["callId"] ?: data["meetingId"]).orEmpty()

        if (type == "voice_call" ||
            type == "video_call" ||
            type == "team_meeting" ||
            type == "call" ||
            type == "meeting"
        ) {
            if (callId.isNotEmpty()) {
                val sentAt = data["sentAt"]?.toLongOrNull()
                if (sentAt != null && System.currentTimeMillis() - sentAt > 600_000L) {
                    return
                }
                if (CallNotificationHelper.isCallRejected(applicationContext, callId)) {
                    return
                }

                // Enforce Super Admin vs Company role isolation on native call pushes
                val targetRole = data["targetRole"]?.trim()?.lowercase().orEmpty()
                val currentRole = CallNotificationHelper.getAuthRole(applicationContext).lowercase()
                if (targetRole.isNotEmpty() && currentRole.isNotEmpty()) {
                    val isMismatch = (targetRole == "param" && currentRole != "param") ||
                        (targetRole == "user" && currentRole == "param")
                    if (isMismatch) {
                        return
                    }
                }

                // When app is backgrounded or terminated, post the native call notification immediately
                // without waiting for a headless FlutterEngine to boot.
                if (!CallNotificationHelper.isAppInForeground(applicationContext)) {
                    val callerName = (data["callerName"] ?: data["title"] ?: "Someone")
                    val callerId = (data["callerId"] ?: data["senderId"]).orEmpty()
                    val mediaType = data["mediaType"] ?: if (type == "video_call") "video" else "voice"
                    val isMeeting = type == "team_meeting" || type == "meeting"
                    CallNotificationHelper.showIncomingCallNotification(
                        context = applicationContext,
                        callId = callId,
                        callerId = callerId,
                        callerName = callerName,
                        mediaType = mediaType,
                        meetingTitle = data["title"],
                        isMeeting = isMeeting,
                        silent = false
                    )
                    return
                }
            }
            super.onMessageReceived(remoteMessage)
            return
        }

        if (type == "call_cancelled" ||
            type == "call_ended" ||
            type == "call_accepted" ||
            type == "call_rejected" ||
            type == "missed_call"
        ) {
            if (callId.isNotEmpty()) {
                CallNotificationHelper.cancelCallNotification(applicationContext, callId)
            }
        }

        super.onMessageReceived(remoteMessage)
    }
}
