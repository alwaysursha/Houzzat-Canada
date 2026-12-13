package com.houzzat.pro

import android.content.Intent
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PageRange
import android.print.PrintManager
import android.util.Base64
import androidx.core.content.FileProvider
import java.io.FileInputStream
import java.io.FileOutputStream
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File

/**
 * Stage 5.12B — write CMA PDF to app cache and share via FileProvider content URI.
 * No broad storage permissions; no public upload.
 */
class PdfShareModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "HouzzatProPdf"

    private fun writePdfFile(filename: String, base64: String): File {
        val safeName = filename
            .replace(Regex("[^a-zA-Z0-9._-]"), "-")
            .ifBlank { "CMA.pdf" }
            .let { if (it.endsWith(".pdf", ignoreCase = true)) it else "$it.pdf" }

        val dir = File(reactContext.cacheDir, "cma-pdf").apply { mkdirs() }
        val file = File(dir, safeName)
        val bytes = Base64.decode(base64, Base64.DEFAULT)
        FileOutputStream(file).use { it.write(bytes) }
        return file
    }

    @ReactMethod
    fun savePdf(filename: String, base64: String, promise: Promise) {
        try {
            val file = writePdfFile(filename, base64)
            val uri = FileProvider.getUriForFile(
                reactContext,
                "${reactContext.packageName}.fileprovider",
                file,
            )
            promise.resolve(uri.toString())
        } catch (e: Exception) {
            promise.reject("PDF_SAVE_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun sharePdf(filename: String, base64: String, promise: Promise) {
        try {
            val file = writePdfFile(filename, base64)
            val uri = FileProvider.getUriForFile(
                reactContext,
                "${reactContext.packageName}.fileprovider",
                file,
            )
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "application/pdf"
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, filename)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(intent, "Share CMA PDF").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            reactContext.startActivity(chooser)
            promise.resolve(uri.toString())
        } catch (e: Exception) {
            promise.reject("PDF_SHARE_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun printPdf(filename: String, base64: String, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Printing needs the open app screen.")
            return
        }
        activity.runOnUiThread {
            try {
                val file = writePdfFile(filename, base64)
                val manager = activity.getSystemService(android.content.Context.PRINT_SERVICE) as PrintManager
                val adapter = object : PrintDocumentAdapter() {
                    override fun onLayout(
                        oldAttributes: PrintAttributes?,
                        newAttributes: PrintAttributes?,
                        cancellationSignal: CancellationSignal?,
                        callback: LayoutResultCallback,
                        extras: android.os.Bundle?,
                    ) {
                        if (cancellationSignal?.isCanceled == true) {
                            callback.onLayoutCancelled()
                            return
                        }
                        callback.onLayoutFinished(
                            PrintDocumentInfo.Builder(file.name)
                                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                                .setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN)
                                .build(),
                            true,
                        )
                    }

                    override fun onWrite(
                        pages: Array<PageRange>,
                        destination: ParcelFileDescriptor,
                        cancellationSignal: CancellationSignal,
                        callback: WriteResultCallback,
                    ) {
                        FileInputStream(file).use { input ->
                            FileOutputStream(destination.fileDescriptor).use { output ->
                                input.copyTo(output)
                            }
                        }
                        callback.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
                    }
                }
                manager.print(file.name, adapter, PrintAttributes.Builder().build())
                promise.resolve(true)
            } catch (e: Exception) {
                promise.reject("PRINT_FAILED", e.message, e)
            }
        }
    }
}
