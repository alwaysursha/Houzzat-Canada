package com.houzzat.pro

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.firebase.messaging.FirebaseMessaging

/**
 * Stage 5.11 — thin FCM bridge for HouzzatPRO native (shell = houzzatpro).
 * Reuses existing Firebase project houzzat-aa1b0 / com.houzzat.pro.
 */
class FcmModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "HouzzatProFcm"

    @ReactMethod
    fun ensureProAlertsChannel(promise: Promise) {
        try {
            ensureChannel(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CHANNEL_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun getToken(promise: Promise) {
        if (!BuildConfig.PUSH_ENABLED) {
            promise.reject("PUSH_DISABLED", "Push is disabled in this build")
            return
        }
        try {
            FirebaseMessaging.getInstance().token
                .addOnSuccessListener { token ->
                    if (token.isNullOrBlank()) {
                        promise.reject("TOKEN_EMPTY", "Empty FCM token")
                    } else {
                        promise.resolve(token)
                    }
                }
                .addOnFailureListener { e ->
                    promise.reject("TOKEN_FAILED", e.message, e)
                }
        } catch (e: Exception) {
            promise.reject("TOKEN_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun getInitialNotification(promise: Promise) {
        try {
            promise.resolve(takePendingMap())
        } catch (e: Exception) {
            promise.reject("INITIAL_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // RN NativeEventEmitter compatibility
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // RN NativeEventEmitter compatibility
    }

    companion object {
        const val CHANNEL_ID = "houzzat_pro_alerts"
        const val CHANNEL_NAME = "HouzzatPro alerts"
        const val CHANNEL_DESCRIPTION =
            "New leads, tasks, appointments, and CRM desk alerts"
        const val EXTRA_HANDLED = "houzzat_pro_push_handled"

        private data class PendingOpen(
            val href: String,
            val type: String,
            val leadId: String,
            val conversationId: String,
            val messageId: String,
        )

        @Volatile
        private var pendingOpen: PendingOpen? = null

        @Volatile
        private var reactContextRef: ReactApplicationContext? = null

        /**
         * Remember a notification tap before the React instance is attached.
         * Cold start reads this later. A newer tap replaces an unread one.
         */
        fun captureIntent(intent: Intent?) {
            if (intent == null) return
            val href = intent.getStringExtra("href").orEmpty()
            val type = intent.getStringExtra("type").orEmpty()
            val leadId = intent.getStringExtra("leadId").orEmpty()
            val conversationId = intent.getStringExtra("conversationId").orEmpty()
            val messageId = intent.getStringExtra("messageId").orEmpty()
            if (href.isBlank() && type.isBlank() && leadId.isBlank()) return
            if (intent.getBooleanExtra(EXTRA_HANDLED, false)) return
            pendingOpen = PendingOpen(href, type, leadId, conversationId, messageId)
            intent.putExtra(EXTRA_HANDLED, true)
            emitNotificationOpened(href, type, leadId, conversationId, messageId)
        }

        fun takePendingMap(): WritableMap? {
            val pending = pendingOpen ?: return null
            pendingOpen = null
            return Arguments.createMap().apply {
                putString("href", pending.href)
                putString("type", pending.type)
                putString("leadId", pending.leadId)
                putString("conversationId", pending.conversationId)
                putString("messageId", pending.messageId)
            }
        }

        fun attach(context: ReactApplicationContext) {
            reactContextRef = context
        }

        fun emitTokenRefresh(token: String) {
            val ctx = reactContextRef ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putString("token", token)
            }
            ctx
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("houzzatpro_fcm_token", map)
        }

        fun emitNotificationOpened(
            href: String?,
            type: String?,
            leadId: String? = null,
            conversationId: String? = null,
            messageId: String? = null,
        ) {
            val ctx = reactContextRef ?: return
            if (!ctx.hasActiveReactInstance()) return
            val map = Arguments.createMap().apply {
                putString("href", href ?: "")
                putString("type", type ?: "")
                putString("leadId", leadId ?: "")
                putString("conversationId", conversationId ?: "")
                putString("messageId", messageId ?: "")
            }
            ctx
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("houzzatpro_fcm_opened", map)
        }

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val mgr =
                context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (mgr.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = CHANNEL_DESCRIPTION
                setShowBadge(true)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PRIVATE
                enableVibration(true)
            }
            mgr.createNotificationChannel(channel)
        }

        fun extrasToMap(extras: Bundle?): WritableMap? {
            if (extras == null) return null
            val href = extras.getString("href")
            val type = extras.getString("type")
            if (href.isNullOrBlank() && type.isNullOrBlank()) return null
            if (extras.getBoolean(EXTRA_HANDLED, false)) return null
            return Arguments.createMap().apply {
                putString("href", href ?: "")
                putString("type", type ?: "")
            }
        }
    }

    init {
        attach(reactContext)
    }
}
