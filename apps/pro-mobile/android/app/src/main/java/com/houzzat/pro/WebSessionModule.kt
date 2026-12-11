package com.houzzat.pro

import android.webkit.CookieManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Clears the app WebView cookie jar.
 * Cookie values are never read or returned to JavaScript.
 */
class WebSessionModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "HouzzatProWebSession"

    @ReactMethod
    fun clear(promise: Promise) {
        val manager = CookieManager.getInstance()
        manager.removeAllCookies {
            manager.flush()
            promise.resolve(true)
        }
    }
}
