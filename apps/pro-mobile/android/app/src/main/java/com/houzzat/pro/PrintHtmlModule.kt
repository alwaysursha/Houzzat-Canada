package com.houzzat.pro

import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Prints HTML that the app already built in memory.
 * Nothing is uploaded.
 */
class PrintHtmlModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "HouzzatProPrint"

    @ReactMethod
    fun printHtml(title: String, html: String, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Printing needs the open app screen.")
            return
        }
        activity.runOnUiThread {
            val webView = WebView(activity)
            webView.webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView, url: String) {
                    val manager = activity.getSystemService(android.content.Context.PRINT_SERVICE) as PrintManager
                    val adapter = webView.createPrintDocumentAdapter(title)
                    manager.print(title, adapter, PrintAttributes.Builder().build())
                    promise.resolve(true)
                }
            }
            webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
        }
    }
}
