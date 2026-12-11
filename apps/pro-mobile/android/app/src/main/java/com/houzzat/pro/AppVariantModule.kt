package com.houzzat.pro

import android.content.Context
import android.webkit.CookieManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Flavor facts for the shared JavaScript bundle.
 * Cookie values are never read.
 */
class AppVariantModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "HouzzatProVariant"

    override fun getConstants(): MutableMap<String, Any> {
        return mutableMapOf(
            "devFlavor" to BuildConfig.DEV_FLAVOR,
            "perfLogs" to BuildConfig.PERF_LOGS,
            "appName" to reactContext.getString(R.string.app_name),
            "stagingWebOrigin" to BuildConfig.STAGING_WEB_ORIGIN,
        )
    }

    /**
     * One-time WebView cookie-jar reset for an upgrade from the Capacitor app.
     * The flag lives outside secure auth storage and outside Capacitor preferences.
     */
    @ReactMethod
    fun consumeLegacyWebSessionReset(promise: Promise) {
        try {
            val prefs = reactContext.getSharedPreferences(INSTALL_PREFS, Context.MODE_PRIVATE)
            if (prefs.getBoolean(WEBVIEW_JAR_RESET, false)) {
                promise.resolve(false)
                return
            }
            val manager = CookieManager.getInstance()
            manager.removeAllCookies {
                manager.flush()
                prefs.edit().putBoolean(WEBVIEW_JAR_RESET, true).apply()
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.reject("WEBVIEW_RESET_FAILED", e.message, e)
        }
    }

    companion object {
        private const val INSTALL_PREFS = "houzzat_pro_rn_install"
        private const val WEBVIEW_JAR_RESET = "webview_jar_reset"
    }
}
