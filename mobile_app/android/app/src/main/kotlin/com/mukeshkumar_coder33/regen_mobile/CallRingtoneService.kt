package com.mukeshkumar_coder33.regen_mobile

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationManagerCompat

class CallRingtoneService : Service() {
    companion object {
        private const val ACTION_START = "com.mukeshkumar_coder33.regen_mobile.RINGTONE_START"
        private const val ACTION_STOP = "com.mukeshkumar_coder33.regen_mobile.RINGTONE_STOP"
        const val FOREGROUND_NOTIF_ID = 994411
        @Volatile
        var activeCallId: String? = null
            private set

        private const val EXTRA_CALL_ID = "callId"
        private const val EXTRA_CALLER_ID = "callerId"
        private const val EXTRA_CALLER_NAME = "callerName"
        private const val EXTRA_MEDIA_TYPE = "mediaType"
        private const val EXTRA_MEETING_TITLE = "meetingTitle"
        private const val EXTRA_IS_MEETING = "isMeeting"

        fun start(
            context: Context,
            callId: String,
            callerId: String,
            callerName: String,
            mediaType: String,
            meetingTitle: String?,
            isMeeting: Boolean
        ) {
            activeCallId = callId
            val intent = Intent(context, CallRingtoneService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_CALL_ID, callId)
                putExtra(EXTRA_CALLER_ID, callerId)
                putExtra(EXTRA_CALLER_NAME, callerName)
                putExtra(EXTRA_MEDIA_TYPE, mediaType)
                putExtra(EXTRA_MEETING_TITLE, meetingTitle)
                putExtra(EXTRA_IS_MEETING, isMeeting)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            try {
                context.stopService(Intent(context, CallRingtoneService::class.java))
            } catch (_: Exception) {
            }
        }
    }

    private var mediaPlayer: MediaPlayer? = null
    private val handler = Handler(Looper.getMainLooper())
    private val timeoutRunnable = Runnable {
        stopRingtone()
        stopSelf()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopRingtone()
            stopSelf()
            return START_NOT_STICKY
        }

        val callId = intent?.getStringExtra(EXTRA_CALL_ID).orEmpty()
        val callerId = intent?.getStringExtra(EXTRA_CALLER_ID).orEmpty()
        val callerName = intent?.getStringExtra(EXTRA_CALLER_NAME) ?: "Someone"
        val mediaType = intent?.getStringExtra(EXTRA_MEDIA_TYPE) ?: "voice"
        val meetingTitle = intent?.getStringExtra(EXTRA_MEETING_TITLE)
        val isMeeting = intent?.getBooleanExtra(EXTRA_IS_MEETING, false) ?: false
        activeCallId = callId

        val notification = CallNotificationHelper.buildIncomingCallNotification(
            context = applicationContext,
            callId = callId,
            callerId = callerId,
            callerName = callerName,
            mediaType = mediaType,
            meetingTitle = meetingTitle,
            isMeeting = isMeeting,
            silent = false
        )

        val notifId = CallNotificationHelper.notificationIdFor(callId)
        val serviceNotif = buildRingtoneServiceNotification(callerName)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                FOREGROUND_NOTIF_ID,
                serviceNotif,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            )
        } else {
            startForeground(FOREGROUND_NOTIF_ID, serviceNotif)
        }

        try {
            NotificationManagerCompat.from(applicationContext).notify(notifId, notification)
        } catch (_: Exception) {
        }

        if (callId.isEmpty() || CallNotificationHelper.isCallRejected(applicationContext, callId)) {
            stopRingtone()
            stopSelf()
            return START_NOT_STICKY
        }

        startRingtone()
        handler.removeCallbacks(timeoutRunnable)
        handler.postDelayed(timeoutRunnable, 46_000L)

        return START_NOT_STICKY
    }

    private fun startRingtone() {
        stopRingtone()
        try {
            val mp = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                val afd = resources.openRawResourceFd(R.raw.regen_ringtone)
                setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                afd.close()
                isLooping = true
                prepare()
                start()
            }
            mediaPlayer = mp
        } catch (_: Exception) {
        }
    }

    private fun stopRingtone() {
        activeCallId = null
        handler.removeCallbacks(timeoutRunnable)
        try {
            mediaPlayer?.let { mp ->
                if (mp.isPlaying) mp.stop()
                mp.release()
            }
        } catch (_: Exception) {
        } finally {
            mediaPlayer = null
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(true)
            }
        } catch (_: Exception) {
        }
    }

    private fun buildRingtoneServiceNotification(callerName: String): Notification {
        val channelId = "regen_call_ringtone_service_v1"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(channelId) == null) {
                val ch = NotificationChannel(
                    channelId,
                    "Incoming Call Ringtone",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    setSound(null, null)
                    enableVibration(false)
                }
                nm.createNotificationChannel(ch)
            }
        }
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, channelId)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        return builder
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("ReGen Call")
            .setContentText("Ringing from $callerName")
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        stopRingtone()
        super.onDestroy()
    }
}
