package com.mukeshkumar_coder33.regen_mobile

import android.app.KeyguardManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.io.File
import java.io.FileInputStream
import java.io.OutputStream

class MainActivity : FlutterActivity() {
    companion object {
        private const val MEDIA_CHANNEL = "com.mukeshkumar_coder33.regen_mobile/media_download"
        private const val NATIVE_CALL_CHANNEL = "com.mukeshkumar_coder33.regen_mobile/native_call"
        @Volatile
        var isRunning: Boolean = false
            private set
        private var instanceRef: java.lang.ref.WeakReference<MainActivity>? = null

        fun enableShowWhenLockedForActiveCall() {
            val act = instanceRef?.get() ?: return
            act.runOnUiThread {
                act.lockScreenCallActive = true
                act.setLockScreenCallWindowEnabled(true)
            }
        }
    }

    private var nativeCallChannel: MethodChannel? = null
    private var pendingCallPayloadJson: String? = null
    private var lockScreenCallActive: Boolean = false
    private var userPresentReceiverRegistered: Boolean = false
    private var declineReceiverRegistered: Boolean = false

    private val callDeclinedReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val callId = intent.getStringExtra(CallNotificationHelper.EXTRA_CALL_ID).orEmpty()
            val callerId = intent.getStringExtra("callerId").orEmpty()
            val isMeeting = intent.getBooleanExtra("isMeeting", false)
            android.util.Log.i(
                "REGEN_CALL_PRESENT_DEBUG",
                "MainActivity.callDeclinedReceiver callId=$callId callerId=$callerId isMeeting=$isMeeting"
            )
            if (callId.isNotEmpty()) {
                runOnUiThread {
                    nativeCallChannel?.invokeMethod(
                        "onCallDeclined",
                        mapOf(
                            "callId" to callId,
                            "callerId" to callerId,
                            "isMeeting" to isMeeting
                        )
                    )
                }
            }
        }
    }

    private val userPresentReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action == Intent.ACTION_USER_PRESENT && lockScreenCallActive) {
                lockScreenCallActive = false
                setLockScreenCallWindowEnabled(false)
                runOnUiThread {
                    nativeCallChannel?.invokeMethod("onLockScreenCallModeChanged", false)
                }
            }
        }
    }

    private fun isDeviceLocked(): Boolean {
        val km = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager ?: return false
        return km.isKeyguardLocked
    }

    private fun setLockScreenCallWindowEnabled(enabled: Boolean) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(enabled)
            setTurnScreenOn(enabled)
        } else {
            @Suppress("DEPRECATION")
            if (enabled) {
                window.addFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                )
            } else {
                window.clearFlags(
                    WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                )
            }
        }
    }

    private fun enrichPayloadWithLockState(rawJson: String, locked: Boolean): String {
        return try {
            val obj = org.json.JSONObject(rawJson)
            obj.put("lockScreenCall", locked)
            obj.toString()
        } catch (_: Exception) {
            rawJson
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        isRunning = true
        instanceRef = java.lang.ref.WeakReference(this)

        val initialPayload = intent?.getStringExtra(CallNotificationHelper.EXTRA_CALL_PAYLOAD)
        if (!initialPayload.isNullOrEmpty()) {
            CallRingtoneService.stop(applicationContext)
            val locked = isDeviceLocked()
            lockScreenCallActive = locked
            setLockScreenCallWindowEnabled(locked)
            pendingCallPayloadJson = enrichPayloadWithLockState(initialPayload, locked)
        } else {
            lockScreenCallActive = false
            setLockScreenCallWindowEnabled(false)
        }

        val filter = IntentFilter(Intent.ACTION_USER_PRESENT)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(userPresentReceiver, filter, Context.RECEIVER_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(userPresentReceiver, filter)
        }
        userPresentReceiverRegistered = true

        val declineFilter = IntentFilter(CallNotificationHelper.ACTION_CALL_DECLINED_LOCAL)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(callDeclinedReceiver, declineFilter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(callDeclinedReceiver, declineFilter)
        }
        declineReceiverRegistered = true
        android.util.Log.i(
            "REGEN_CALL_PRESENT_DEBUG",
            "MainActivity.onCreate lockScreenCallActive=$lockScreenCallActive hasPayload=${!initialPayload.isNullOrEmpty()}"
        )
    }

    override fun onResume() {
        super.onResume()
        if (lockScreenCallActive && !isDeviceLocked()) {
            lockScreenCallActive = false
            setLockScreenCallWindowEnabled(false)
            nativeCallChannel?.invokeMethod("onLockScreenCallModeChanged", false)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val payload = intent.getStringExtra(CallNotificationHelper.EXTRA_CALL_PAYLOAD)
        if (!payload.isNullOrEmpty()) {
            CallRingtoneService.stop(applicationContext)
            val locked = isDeviceLocked()
            lockScreenCallActive = locked
            setLockScreenCallWindowEnabled(locked)
            val enriched = enrichPayloadWithLockState(payload, locked)
            if (nativeCallChannel != null) {
                runOnUiThread {
                    nativeCallChannel?.invokeMethod("onLockScreenCallModeChanged", locked)
                    nativeCallChannel?.invokeMethod("onCallPayload", enriched)
                }
            } else {
                pendingCallPayloadJson = enriched
            }
        } else {
            lockScreenCallActive = false
            setLockScreenCallWindowEnabled(false)
            runOnUiThread {
                nativeCallChannel?.invokeMethod("onLockScreenCallModeChanged", false)
            }
        }
    }

    override fun onDestroy() {
        isRunning = false
        if (instanceRef?.get() === this) {
            instanceRef = null
        }
        if (userPresentReceiverRegistered) {
            try {
                unregisterReceiver(userPresentReceiver)
            } catch (_: Exception) {
            }
            userPresentReceiverRegistered = false
        }
        if (declineReceiverRegistered) {
            try {
                unregisterReceiver(callDeclinedReceiver)
            } catch (_: Exception) {
            }
            declineReceiverRegistered = false
        }
        super.onDestroy()
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        nativeCallChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, NATIVE_CALL_CHANNEL).apply {
            setMethodCallHandler { call, result ->
                when (call.method) {
                    "showIncomingCall" -> {
                        val callId = call.argument<String>("callId").orEmpty()
                        val callerId = call.argument<String>("callerId").orEmpty()
                        val callerName = call.argument<String>("callerName") ?: "Someone"
                        val mediaType = call.argument<String>("mediaType") ?: "voice"
                        val meetingTitle = call.argument<String>("meetingTitle")
                        val isMeeting = call.argument<Boolean>("isMeeting") ?: false
                        val silent = call.argument<Boolean>("silent") ?: false
                        CallNotificationHelper.showIncomingCallNotification(
                            context = applicationContext,
                            callId = callId,
                            callerId = callerId,
                            callerName = callerName,
                            mediaType = mediaType,
                            meetingTitle = meetingTitle,
                            isMeeting = isMeeting,
                            silent = silent
                        )
                        result.success(true)
                    }
                    "cancelIncomingCall" -> {
                        val callId = call.argument<String>("callId").orEmpty()
                        CallNotificationHelper.cancelCallNotification(applicationContext, callId)
                        result.success(true)
                    }
                    "isCallRejected" -> {
                        val callId = call.argument<String>("callId").orEmpty()
                        result.success(CallNotificationHelper.isCallRejected(applicationContext, callId))
                    }
                    "markCallRejected" -> {
                        val callId = call.argument<String>("callId").orEmpty()
                        CallNotificationHelper.markCallRejected(applicationContext, callId)
                        result.success(true)
                    }
                    "takePendingCallPayload" -> {
                        val p = pendingCallPayloadJson
                        pendingCallPayloadJson = null
                        result.success(p)
                    }
                    "syncAuthContext" -> {
                        val token = call.argument<String>("token").orEmpty()
                        val baseUrl = call.argument<String>("baseUrl").orEmpty()
                        val role = call.argument<String>("role") ?: "staff"
                        CallNotificationHelper.syncAuthContext(applicationContext, token, baseUrl, role)
                        result.success(true)
                    }
                    "isDeviceLocked" -> {
                        result.success(isDeviceLocked())
                    }
                    "exitLockScreenCall" -> {
                        lockScreenCallActive = false
                        setLockScreenCallWindowEnabled(false)
                        if (isDeviceLocked()) {
                            moveTaskToBack(true)
                        }
                        result.success(true)
                    }
                    else -> result.notImplemented()
                }
            }
        }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, MEDIA_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "getSdkInt" -> result.success(Build.VERSION.SDK_INT)
                    "saveMediaFile" -> {
                        val tempPath = call.argument<String>("tempPath")
                        val fileName = call.argument<String>("fileName") ?: "file"
                        val mimeType = call.argument<String>("mimeType") ?: "application/octet-stream"
                        val kind = call.argument<String>("kind") ?: "document"
                        if (tempPath.isNullOrEmpty()) {
                            result.error("INVALID_ARGS", "Missing temporary file path", null)
                            return@setMethodCallHandler
                        }
                        Thread {
                            try {
                                val saved = saveToPublicMediaStore(File(tempPath), fileName, mimeType, kind)
                                runOnUiThread { result.success(saved) }
                            } catch (e: Exception) {
                                runOnUiThread {
                                    result.error("SAVE_FAILED", e.message ?: "Failed to save file", null)
                                }
                            }
                        }.start()
                    }
                    "openSavedFile" -> {
                        val uriStr = call.argument<String>("uri")
                        val filePath = call.argument<String>("filePath")
                        val mimeType = call.argument<String>("mimeType") ?: "*/*"
                        try {
                            val opened = openTargetFile(uriStr, filePath, mimeType)
                            result.success(opened)
                        } catch (e: Exception) {
                            result.error("OPEN_FAILED", e.message ?: "Cannot open file", null)
                        }
                    }
                    "shareSavedFile" -> {
                        val uriStr = call.argument<String>("uri")
                        val filePath = call.argument<String>("filePath")
                        val mimeType = call.argument<String>("mimeType") ?: "*/*"
                        val title = call.argument<String>("title") ?: "Share File"
                        try {
                            val targetUri = resolveTargetUri(uriStr, filePath)
                            if (targetUri == null) {
                                result.success(false)
                            } else {
                                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                    type = mimeType
                                    putExtra(Intent.EXTRA_STREAM, targetUri)
                                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                }
                                val chooser = Intent.createChooser(sendIntent, title).apply {
                                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                }
                                startActivity(chooser)
                                result.success(true)
                            }
                        } catch (e: Exception) {
                            result.success(false)
                        }
                    }
                    "showPdfDownloadNotification" -> {
                        val uriStr = call.argument<String>("uri")
                        val filePath = call.argument<String>("filePath")
                        val fileName = call.argument<String>("fileName") ?: "Payslip.pdf"
                        val title = call.argument<String>("title") ?: "Payslip Downloaded"
                        val body = call.argument<String>("body")
                            ?: "Successfully downloaded $fileName. Tap to open."
                        try {
                            val shown = showPdfDownloadNotification(uriStr, filePath, title, body)
                            result.success(shown)
                        } catch (e: Exception) {
                            result.error("NOTIFY_FAILED", e.message ?: "Notification failed", null)
                        }
                    }
                    "openExternalUri" -> {
                        val uriStr = call.argument<String>("uri")
                        try {
                            if (uriStr.isNullOrEmpty()) {
                                result.success(false)
                            } else {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uriStr)).apply {
                                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                }
                                startActivity(intent)
                                result.success(true)
                            }
                        } catch (e: Exception) {
                            result.success(false)
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }

    private fun saveToPublicMediaStore(
        sourceFile: File,
        fileName: String,
        mimeType: String,
        kind: String
    ): Map<String, String> {
        if (!sourceFile.exists() || sourceFile.length() <= 0L) {
            throw IllegalStateException("Downloaded file is empty or missing")
        }

        val subFolder = when (kind) {
            "image" -> Environment.DIRECTORY_PICTURES
            "video" -> Environment.DIRECTORY_MOVIES
            else -> Environment.DIRECTORY_DOWNLOADS
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val collectionUri: Uri = when (kind) {
                "image" -> MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                "video" -> MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                else -> MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            }

            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, fileName)
                put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
                put(MediaStore.MediaColumns.RELATIVE_PATH, "$subFolder/ReGen")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }

            val resolver = applicationContext.contentResolver
            val insertedUri = resolver.insert(collectionUri, values)
                ?: throw IllegalStateException("MediaStore failed to create destination entry")

            try {
                resolver.openOutputStream(insertedUri)?.use { out ->
                    copyStream(sourceFile, out)
                } ?: throw IllegalStateException("Failed to open MediaStore output stream")

                val doneValues = ContentValues().apply {
                    put(MediaStore.MediaColumns.IS_PENDING, 0)
                }
                resolver.update(insertedUri, doneValues, null, null)
            } catch (e: Exception) {
                resolver.delete(insertedUri, null, null)
                throw e
            }

            return mapOf(
                "uri" to insertedUri.toString(),
                "displayName" to fileName,
                "location" to "$subFolder/ReGen",
                "mimeType" to mimeType
            )
        }

        // Android 9 (API 28) and earlier: write to public directory & trigger MediaScanner
        val publicBase = Environment.getExternalStoragePublicDirectory(subFolder)
        val targetDir = File(publicBase, "ReGen")
        if (!targetDir.exists()) targetDir.mkdirs()

        val destFile = resolveUniqueFile(targetDir, fileName)
        FileInputStream(sourceFile).use { input ->
            destFile.outputStream().use { out ->
                val buf = ByteArray(16 * 1024)
                var read: Int
                while (input.read(buf).also { read = it } != -1) {
                    out.write(buf, 0, read)
                }
                out.flush()
            }
        }

        MediaScannerConnection.scanFile(
            applicationContext,
            arrayOf(destFile.absolutePath),
            arrayOf(mimeType),
            null
        )

        return mapOf(
            "uri" to "",
            "filePath" to destFile.absolutePath,
            "displayName" to destFile.name,
            "location" to "$subFolder/ReGen",
            "mimeType" to mimeType
        )
    }

    private fun resolveUniqueFile(dir: File, rawName: String): File {
        var candidate = File(dir, rawName)
        if (!candidate.exists()) return candidate
        val dotIdx = rawName.lastIndexOf('.')
        val stem = if (dotIdx > 0) rawName.substring(0, dotIdx) else rawName
        val ext = if (dotIdx > 0) rawName.substring(dotIdx) else ""
        var counter = 1
        while (candidate.exists()) {
            candidate = File(dir, "${stem}_($counter)$ext")
            counter++
        }
        return candidate
    }

    private fun copyStream(sourceFile: File, out: OutputStream) {
        FileInputStream(sourceFile).use { input ->
            val buf = ByteArray(16 * 1024)
            var bytesRead: Int
            while (input.read(buf).also { bytesRead = it } != -1) {
                out.write(buf, 0, bytesRead)
            }
            out.flush()
        }
    }

    private fun resolveTargetUri(uriStr: String?, filePath: String?): Uri? {
        return when {
            !uriStr.isNullOrEmpty() -> Uri.parse(uriStr)
            !filePath.isNullOrEmpty() -> {
                val file = File(filePath)
                if (!file.exists()) null
                else FileProvider.getUriForFile(
                    applicationContext,
                    "${applicationContext.packageName}.fileprovider",
                    file
                )
            }
            else -> null
        }
    }

    private fun openTargetFile(uriStr: String?, filePath: String?, mimeType: String): Boolean {
        val targetUri = resolveTargetUri(uriStr, filePath) ?: return false
        val safeMime = if (mimeType.contains("/")) mimeType else "*/*"

        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(targetUri, safeMime)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (safeMime == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
            try {
                val excelIntent = Intent(intent).apply {
                    setPackage("com.microsoft.office.excel")
                }
                startActivity(excelIntent)
                return true
            } catch (_: Exception) {}
        }
        return try {
            val chooser = Intent.createChooser(intent, "Open with").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(chooser)
            true
        } catch (_: Exception) {
            try {
                val fallback = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(targetUri, "*/*")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                startActivity(Intent.createChooser(fallback, "Open with").apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                })
                true
            } catch (_: Exception) {
                false
            }
        }
    }

    private fun showPdfDownloadNotification(
        uriStr: String?,
        filePath: String?,
        title: String,
        body: String
    ): Boolean {
        val targetUri = resolveTargetUri(uriStr, filePath) ?: return false
        val channelId = "regen_pdf_downloads"
        val notificationManager =
            getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Payslip Downloads",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Notifications for downloaded payroll payslips"
            }
            notificationManager.createNotificationChannel(channel)
        }

        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(targetUri, "application/pdf")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
        val notificationId = (System.currentTimeMillis() and 0x7FFFFFFF).toInt()
        val pendingIntent = PendingIntent.getActivity(
            applicationContext,
            notificationId,
            viewIntent,
            pendingFlags
        )

        val notification = NotificationCompat.Builder(applicationContext, channelId)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        notificationManager.notify(notificationId, notification)
        return true
    }
}
