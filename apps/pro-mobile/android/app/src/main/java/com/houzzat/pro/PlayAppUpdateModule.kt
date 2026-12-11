package com.houzzat.pro

import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

/**
 * Google Play in-app updates for the production flavor.
 * Dev builds return without contacting Play. There is no custom APK download.
 */
class PlayAppUpdateModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    private val manager: AppUpdateManager = AppUpdateManagerFactory.create(reactContext)
    private var busy: Boolean = false
    private var downloaded: Boolean = false
    private var listenerRegistered: Boolean = false

    override fun getName(): String = "HouzzatProPlayUpdate"

    @ReactMethod
    fun setBusy(isBusy: Boolean) {
        busy = isBusy
        if (!isBusy && downloaded && !BuildConfig.DEV_FLAVOR) {
            manager.completeUpdate()
        }
    }

    @ReactMethod
    fun inspect(promise: Promise) {
        val map = Arguments.createMap()
        map.putBoolean("devFlavor", BuildConfig.DEV_FLAVOR)
        if (BuildConfig.DEV_FLAVOR || !installedFromPlay()) {
            map.putBoolean("installedFromPlay", false)
            map.putBoolean("updateAvailable", false)
            map.putInt("priority", 0)
            promise.resolve(map)
            return
        }
        map.putBoolean("installedFromPlay", true)
        ensureListener()
        manager.appUpdateInfo
            .addOnSuccessListener { info ->
                if (info.installStatus() == InstallStatus.DOWNLOADED) {
                    downloaded = true
                    map.putBoolean("downloaded", true)
                    map.putBoolean("updateAvailable", false)
                    map.putInt("priority", 0)
                    if (!busy) manager.completeUpdate()
                    promise.resolve(map)
                    return@addOnSuccessListener
                }
                val available =
                    info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE
                map.putBoolean("downloaded", false)
                map.putBoolean("updateAvailable", available)
                map.putInt("priority", if (available) info.updatePriority() else 0)
                promise.resolve(map)
            }
            .addOnFailureListener {
                map.putBoolean("updateAvailable", false)
                map.putInt("priority", 0)
                promise.resolve(map)
            }
    }

    @ReactMethod
    fun start(mode: String, promise: Promise) {
        if (BuildConfig.DEV_FLAVOR || !installedFromPlay()) {
            promise.resolve("none")
            return
        }
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.resolve("none")
            return
        }
        ensureListener()
        manager.appUpdateInfo
            .addOnSuccessListener { info ->
                if (info.updateAvailability() != UpdateAvailability.UPDATE_AVAILABLE) {
                    promise.resolve("none")
                    return@addOnSuccessListener
                }
                val immediateRequested = mode == "immediate" && info.updatePriority() >= 4 && !busy
                val chosen = chooseType(info, immediateRequested)
                if (chosen == null) {
                    promise.resolve("none")
                    return@addOnSuccessListener
                }
                manager.startUpdateFlowForResult(
                    info,
                    activity,
                    AppUpdateOptions.newBuilder(chosen).build(),
                    UPDATE_REQUEST,
                )
                promise.resolve(if (chosen == AppUpdateType.IMMEDIATE) "immediate" else "flexible")
            }
            .addOnFailureListener {
                promise.resolve("none")
            }
    }

    private fun chooseType(info: AppUpdateInfo, immediateRequested: Boolean): Int? {
        if (
            immediateRequested &&
            !busy &&
            info.updatePriority() >= 4 &&
            info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)
        ) {
            return AppUpdateType.IMMEDIATE
        }
        if (info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) return AppUpdateType.FLEXIBLE
        return null
    }

    private fun ensureListener() {
        if (listenerRegistered) return
        listenerRegistered = true
        val listener = InstallStateUpdatedListener { state ->
            if (state.installStatus() == InstallStatus.DOWNLOADED) {
                downloaded = true
                if (!busy && !BuildConfig.DEV_FLAVOR) manager.completeUpdate()
            }
        }
        manager.registerListener(listener)
    }

    private fun installedFromPlay(): Boolean {
        return try {
            val installer = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                reactContext.packageManager
                    .getInstallSourceInfo(reactContext.packageName)
                    .installingPackageName
            } else {
                @Suppress("DEPRECATION")
                reactContext.packageManager.getInstallerPackageName(reactContext.packageName)
            }
            installer == PLAY_STORE
        } catch (_: Exception) {
            false
        }
    }

    companion object {
        private const val PLAY_STORE = "com.android.vending"
        private const val UPDATE_REQUEST = 74021
    }
}
