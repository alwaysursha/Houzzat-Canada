package com.houzzat.pro

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import android.util.Base64
import java.io.File

/**
 * Records and plays one voice note at a time.
 * No foreground service and no timer unless a note is recording or playing.
 */
class VoiceNoteModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private var recorder: MediaRecorder? = null
    private var recordFile: File? = null
    private var recordStartedAt = 0L
    private var player: MediaPlayer? = null
    private var playbackFile: File? = null
    private val handler = Handler(Looper.getMainLooper())
    private val audioManager =
        reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var focusRequest: AudioFocusRequest? = null
    private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
        if (
            change == AudioManager.AUDIOFOCUS_LOSS ||
            change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT
        ) {
            cancelRecordingInternal()
            stopPlaybackInternal(true)
        }
    }
    private val progressTick = object : Runnable {
        override fun run() {
            val current = player ?: return
            if (!current.isPlaying) return
            val payload = Arguments.createMap()
            payload.putInt("positionMs", current.currentPosition)
            payload.putInt("durationMs", current.duration.coerceAtLeast(0))
            reactContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("HouzzatProVoiceProgress", payload)
            handler.postDelayed(this, 250)
        }
    }

    override fun getName(): String = "HouzzatProVoice"

    @ReactMethod
    fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) = Unit

    @ReactMethod
    fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Int) = Unit

    @ReactMethod
    fun startRecording(promise: Promise) {
        try {
            cancelRecordingInternal()
            val file = File(reactContext.cacheDir, "houzzat-voice-${System.currentTimeMillis()}.m4a")
            val next = if (Build.VERSION.SDK_INT >= 31) {
                MediaRecorder(reactContext)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }
            next.setAudioSource(MediaRecorder.AudioSource.MIC)
            next.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            next.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            next.setMaxDuration(120_000)
            next.setMaxFileSize((5 * 1024 * 1024).toLong())
            next.setOutputFile(file.absolutePath)
            if (!requestAudioFocus()) {
                next.release()
                promise.reject("AUDIO_FOCUS", "Another app is using audio.")
                return
            }
            next.prepare()
            next.start()
            recorder = next
            recordFile = file
            recordStartedAt = System.currentTimeMillis()
            promise.resolve(file.absolutePath)
        } catch (error: Exception) {
            cancelRecordingInternal()
            promise.reject("RECORD_FAILED", error.message)
        }
    }

    @ReactMethod
    fun stopRecording(promise: Promise) {
        val file = recordFile
        val started = recordStartedAt
        try {
            recorder?.stop()
        } catch (_: Exception) {
            // The recorder already stopped when it reached 120 seconds.
        }
        try {
            recorder?.release()
        } catch (_: Exception) {
        }
        recorder = null
        if (file == null || !file.exists()) {
            promise.reject("RECORD_FAILED", "Recording file is missing.")
            return
        }
        val payload = Arguments.createMap()
        payload.putString("path", file.absolutePath)
        payload.putDouble("durationMs", (System.currentTimeMillis() - started).toDouble())
        payload.putDouble("byteSize", file.length().toDouble())
        recordFile = null
        promise.resolve(payload)
    }

    @ReactMethod
    fun cancelRecording(promise: Promise) {
        cancelRecordingInternal()
        promise.resolve(true)
    }

    @ReactMethod
    fun writeCache(base64: String, extension: String, promise: Promise) {
        try {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            if (bytes.size > 5 * 1024 * 1024) {
                promise.reject("TOO_LARGE", "Voice note must be 5 MB or smaller.")
                return
            }
            val safeExt = if (extension == "m4a") "m4a" else "m4a"
            playbackFile?.delete()
            val file = File(reactContext.cacheDir, "houzzat-play-${System.currentTimeMillis()}.$safeExt")
            file.writeBytes(bytes)
            playbackFile = file
            promise.resolve(file.absolutePath)
        } catch (error: Exception) {
            promise.reject("WRITE_FAILED", error.message)
        }
    }

    @ReactMethod
    fun play(path: String, promise: Promise) {
        try {
            stopPlaybackInternal(false, path)
            val next = MediaPlayer()
            next.setDataSource(path)
            next.setOnCompletionListener {
                stopPlaybackInternal(true)
            }
            if (!requestAudioFocus()) {
                next.release()
                promise.reject("AUDIO_FOCUS", "Another app is using audio.")
                return
            }
            next.prepare()
            next.start()
            player = next
            handler.post(progressTick)
            promise.resolve(true)
        } catch (error: Exception) {
            stopPlaybackInternal(false)
            promise.reject("PLAY_FAILED", error.message)
        }
    }

    @ReactMethod
    fun setSpeed(speed: Double, promise: Promise) {
        val current = player
        if (current == null || Build.VERSION.SDK_INT < 23) {
            promise.resolve(false)
            return
        }
        try {
            val safe = when {
                speed >= 1.75 -> 2f
                speed >= 1.25 -> 1.5f
                else -> 1f
            }
            val params = current.playbackParams
            params.speed = safe
            current.playbackParams = params
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("SPEED_FAILED", error.message)
        }
    }

    @ReactMethod
    fun seekTo(positionMs: Double, promise: Promise) {
        val current = player
        if (current == null) {
            promise.resolve(false)
            return
        }
        try {
            current.setOnSeekCompleteListener {
                emitProgress(false)
            }
            current.seekTo(positionMs.toInt().coerceAtLeast(0))
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("SEEK_FAILED", error.message)
        }
    }

    @ReactMethod
    fun pause(promise: Promise) {
        player?.takeIf { it.isPlaying }?.pause()
        handler.removeCallbacks(progressTick)
        promise.resolve(true)
    }

    @ReactMethod
    fun resume(promise: Promise) {
        val current = player
        if (current == null) {
            promise.resolve(false)
            return
        }
        current.start()
        handler.post(progressTick)
        promise.resolve(true)
    }

    @ReactMethod
    fun stop(promise: Promise) {
        stopPlaybackInternal(true)
        promise.resolve(true)
    }

    @ReactMethod
    fun readBase64(path: String, promise: Promise) {
        try {
            val raw = if (path.startsWith("file://")) path.removePrefix("file://") else path
            val file = File(raw)
            val cache = reactContext.cacheDir.canonicalPath
            if (!file.canonicalPath.startsWith(cache) || !file.isFile) {
                promise.reject("READ_FAILED", "Recording file is missing.")
                return
            }
            if (file.length() > 5 * 1024 * 1024) {
                promise.reject("TOO_LARGE", "Voice note must be 5 MB or smaller.")
                return
            }
            promise.resolve(Base64.encodeToString(file.readBytes(), Base64.NO_WRAP))
        } catch (error: Exception) {
            promise.reject("READ_FAILED", error.message)
        }
    }

    @ReactMethod
    fun discard(path: String, promise: Promise) {
        try {
            val file = File(path)
            val cache = reactContext.cacheDir.canonicalPath
            if (file.canonicalPath.startsWith(cache)) file.delete()
            promise.resolve(true)
        } catch (error: Exception) {
            promise.reject("DISCARD_FAILED", error.message)
        }
    }

    @ReactMethod
    fun release(promise: Promise) {
        cancelRecordingInternal()
        stopPlaybackInternal(true)
        promise.resolve(true)
    }

    override fun invalidate() {
        cancelRecordingInternal()
        stopPlaybackInternal(false)
        abandonAudioFocus()
        super.invalidate()
    }

    private fun requestAudioFocus(): Boolean {
        val result = if (Build.VERSION.SDK_INT >= 26) {
            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build(),
                )
                .setOnAudioFocusChangeListener(focusListener)
                .build()
            focusRequest = request
            audioManager.requestAudioFocus(request)
        } else {
            @Suppress("DEPRECATION")
            audioManager.requestAudioFocus(
                focusListener,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE,
            )
        }
        return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }

    private fun abandonAudioFocus() {
        if (Build.VERSION.SDK_INT >= 26) {
            focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
            focusRequest = null
        } else {
            @Suppress("DEPRECATION")
            audioManager.abandonAudioFocus(focusListener)
        }
    }

    private fun cancelRecordingInternal() {
        try {
            recorder?.apply {
                stop()
                release()
            }
        } catch (_: Exception) {
            try {
                recorder?.release()
            } catch (_: Exception) {
            }
        }
        recorder = null
        recordFile?.delete()
        recordFile = null
    }

    private fun emitProgress(ended: Boolean) {
        val current = player
        val payload = Arguments.createMap()
        payload.putInt("positionMs", current?.currentPosition ?: 0)
        payload.putInt("durationMs", current?.duration?.coerceAtLeast(0) ?: 0)
        payload.putBoolean("ended", ended)
        reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("HouzzatProVoiceProgress", payload)
    }

    private fun stopPlaybackInternal(emitEnd: Boolean, keepPath: String? = null) {
        handler.removeCallbacks(progressTick)
        try {
            player?.release()
        } catch (_: Exception) {
        }
        player = null
        val current = playbackFile
        if (current != null && current.absolutePath != keepPath) current.delete()
        if (current?.absolutePath != keepPath) playbackFile = null
        abandonAudioFocus()
        if (emitEnd) emitProgress(true)
    }
}
