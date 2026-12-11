package com.houzzat.pro

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.util.Base64
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream

/**
 * Copies one chosen image into the app cache. Does not upload it.
 */
class ProfilePhotoModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ActivityEventListener {

    private var pending: Promise? = null
    private var previous: File? = null

    init {
        reactContext.addActivityEventListener(this)
    }

    override fun getName(): String = "HouzzatProPhoto"

    @ReactMethod
    fun pick(promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Photo selection needs the open app screen.")
            return
        }
        if (pending != null) {
            promise.reject("BUSY", "A photo selection is already open.")
            return
        }
        pending = promise
        val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
            type = "image/*"
            addCategory(Intent.CATEGORY_OPENABLE)
        }
        try {
            activity.startActivityForResult(intent, REQUEST)
        } catch (error: Exception) {
            pending = null
            promise.reject("PICK_FAILED", error.message)
        }
    }

    override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode != REQUEST) return
        val promise = pending
        pending = null
        if (promise == null) return
        if (resultCode != Activity.RESULT_OK || data?.data == null) {
            promise.resolve(null)
            return
        }
        try {
            val uri = data.data!!
            previous?.delete()
            val dest = File(reactContext.cacheDir, "houzzat-portrait-${System.currentTimeMillis()}")
            previous = dest
            reactContext.contentResolver.openInputStream(uri).use { input ->
                if (input == null) {
                    promise.reject("PICK_FAILED", "Could not read the photo.")
                    return
                }
                FileOutputStream(dest).use { output ->
                    val buffer = ByteArray(16 * 1024)
                    var total = 0
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        total += read
                        if (total > MAX_BYTES) {
                            dest.delete()
                            promise.reject("TOO_LARGE", "Photo must be 5 MB or smaller.")
                            return
                        }
                        output.write(buffer, 0, read)
                    }
                }
            }
            val mime = reactContext.contentResolver.getType(uri) ?: "image/jpeg"
            val payload = Arguments.createMap()
            payload.putString("path", dest.absolutePath)
            payload.putString("mimeType", mime)
            promise.resolve(payload)
        } catch (error: Exception) {
            promise.reject("PICK_FAILED", error.message)
        }
    }

    @ReactMethod
    fun readBase64(path: String, promise: Promise) {
        try {
            val raw = if (path.startsWith("file://")) path.removePrefix("file://") else path
            val file = File(raw)
            val cache = reactContext.cacheDir.canonicalPath
            if (!file.canonicalPath.startsWith(cache) || !file.isFile) {
                promise.reject("READ_FAILED", "Photo file is missing.")
                return
            }
            if (file.length() > MAX_BYTES) {
                promise.reject("TOO_LARGE", "Photo must be 5 MB or smaller.")
                return
            }
            promise.resolve(Base64.encodeToString(file.readBytes(), Base64.NO_WRAP))
        } catch (error: Exception) {
            promise.reject("READ_FAILED", error.message)
        }
    }

    @ReactMethod
    fun readSize(path: String, promise: Promise) {
        try {
            val file = cacheFile(path) ?: run {
                promise.reject("READ_FAILED", "Photo file is missing.")
                return
            }
            val bounds = BitmapFactory.Options()
            bounds.inJustDecodeBounds = true
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                promise.reject("READ_FAILED", "Could not read that photo.")
                return
            }
            val payload = Arguments.createMap()
            payload.putInt("width", bounds.outWidth)
            payload.putInt("height", bounds.outHeight)
            promise.resolve(payload)
        } catch (error: Exception) {
            promise.reject("READ_FAILED", error.message)
        }
    }

    /**
     * 1200×1600 JPEG. focusX/focusY are the circle center as fractions of the
     * image. focusW is the circle diameter as a fraction of the image width.
     * That circle becomes the center of the portrait, which is what the round
     * cover shows.
     */
    @ReactMethod
    fun cropPortrait(
        path: String,
        focusX: Double,
        focusY: Double,
        focusW: Double,
        promise: Promise,
    ) {
        var source: Bitmap? = null
        var output: Bitmap? = null
        try {
            val file = cacheFile(path) ?: run {
                promise.reject("CROP_FAILED", "Photo file is missing.")
                return
            }
            val bounds = BitmapFactory.Options()
            bounds.inJustDecodeBounds = true
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
                promise.reject("CROP_FAILED", "Could not read that photo.")
                return
            }
            val decode = BitmapFactory.Options()
            decode.inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight)
            source = BitmapFactory.decodeFile(file.absolutePath, decode)
            if (source == null) {
                promise.reject("CROP_FAILED", "Could not read that photo.")
                return
            }
            val bmpW = source.width.toDouble()
            val bmpH = source.height.toDouble()
            val cx = focusX.coerceIn(0.0, 1.0) * bmpW
            val cy = focusY.coerceIn(0.0, 1.0) * bmpH
            val diameter = focusW.coerceIn(0.08, 1.2) * bmpW
            val scale = OUTPUT_WIDTH / diameter
            val destCx = OUTPUT_WIDTH / 2.0
            val destCy = OUTPUT_HEIGHT / 2.0
            output = Bitmap.createBitmap(OUTPUT_WIDTH, OUTPUT_HEIGHT, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(output)
            canvas.drawColor(Color.WHITE)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
            canvas.drawBitmap(
                source,
                null,
                RectF(
                    (destCx - cx * scale).toFloat(),
                    (destCy - cy * scale).toFloat(),
                    (destCx + (bmpW - cx) * scale).toFloat(),
                    (destCy + (bmpH - cy) * scale).toFloat(),
                ),
                paint,
            )
            val dest = File(reactContext.cacheDir, "houzzat-portrait-crop-${System.currentTimeMillis()}.jpg")
            dest.outputStream().use { stream ->
                if (!output.compress(Bitmap.CompressFormat.JPEG, 92, stream)) {
                    dest.delete()
                    promise.reject("CROP_FAILED", "Could not prepare the photo.")
                    return
                }
            }
            val payload = Arguments.createMap()
            payload.putString("path", dest.absolutePath)
            promise.resolve(payload)
        } catch (error: Exception) {
            promise.reject("CROP_FAILED", error.message)
        } finally {
            source?.recycle()
            output?.recycle()
        }
    }

    @ReactMethod
    fun persistPortrait(path: String, promise: Promise) {
        try {
            val source = cacheFile(path) ?: run {
                promise.reject("SAVE_FAILED", "Photo file is missing.")
                return
            }
            val dest = portraitFile()
            source.inputStream().use { input ->
                dest.outputStream().use { output -> input.copyTo(output) }
            }
            promise.resolve(dest.absolutePath)
        } catch (error: Exception) {
            promise.reject("SAVE_FAILED", error.message)
        }
    }

    @ReactMethod
    fun savedPortrait(promise: Promise) {
        val dest = portraitFile()
        if (dest.isFile && dest.length() > 0L) promise.resolve(dest.absolutePath)
        else promise.resolve(null)
    }

    @ReactMethod
    fun clearPortrait(promise: Promise) {
        portraitFile().delete()
        promise.resolve(true)
    }

    private fun portraitFile(): File = File(reactContext.filesDir, "houzzat-self-portrait.jpg")

    private fun cacheFile(path: String): File? {
        val raw = if (path.startsWith("file://")) path.removePrefix("file://") else path
        val file = File(raw)
        val cache = reactContext.cacheDir.canonicalPath
        if (!file.canonicalPath.startsWith(cache) || !file.isFile) return null
        return file
    }

    private fun sampleSize(width: Int, height: Int): Int {
        var sample = 1
        while (width / sample > 2400 || height / sample > 2400) sample *= 2
        return sample
    }

    override fun onNewIntent(intent: Intent) = Unit

    companion object {
        private const val REQUEST = 44121
        private const val MAX_BYTES = 5 * 1024 * 1024
        private const val OUTPUT_WIDTH = 1200
        private const val OUTPUT_HEIGHT = 1600
    }
}
