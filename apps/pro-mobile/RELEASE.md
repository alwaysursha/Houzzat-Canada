# HouzzatPRO native release

The authoritative Android source is `apps/pro-mobile` on production `main`.

The accepted Dev-UI-044 baseline is git tag `native-agent-approved-dev-ui-044` (`0e43a540d1cbc473a22913542582ef2e33bce014`) on `feat/native-agent-redesign-baseline-20261211`. Do not build from an older `apps/pro-mobile` checkout.

## Flavors

- Development: `com.houzzat.pro.dev`, versionName `3.0.0-dev`, versionCode `30051`, push disabled.
- Production: `com.houzzat.pro`, versionName `2.0.4`, versionCode `20021`, push enabled for the existing `com.houzzat.pro` Firebase client.

Both flavors run `assertRedesignBaseline` before assemble. That check requires the redesigned source files, the shared conversation session, the shared keyboard frame, notification intent capture, and the current version codes. A checkout of the older native app fails the build.

## Production candidate

From `apps/pro-mobile`, generate the JavaScript bundle, then assemble the production release flavor with the existing signing config. Do not create a new signing key. Do not publish the APK to Google Play from this process. Keep the development APKs.

The production package can upgrade the installed `com.houzzat.pro` app when the versionCode is higher and the signing certificate matches.

## iOS development

The shared application is the same `apps/pro-mobile` tree. The native project is `apps/pro-mobile/ios` (Xcode workspace `HouzzatPro.xcworkspace`, scheme `HouzzatPro`). Debug bundle id `com.houzzat.pro.dev`, release bundle id `com.houzzat.pro`, display name HouzzatPRO. Hermes is on and the new architecture is off. Do not build the Capacitor projects in `ios` or `ios-pro`.

This Mac cannot keep Metro and the iPhone simulator resident together. The Debug build loads an embedded JavaScript bundle by default. `__DEV__` stays enabled, so JavaScript errors still surface in the app. Metro remains available when requested.

From `apps/pro-mobile`, with the simulator shut down:

```
pnpm bundle:ios
```

That writes `ios/HouzzatPro/main.jsbundle` and `ios/HouzzatPro/assets`. Both are gitignored. The Xcode phase "Embed prebuilt iOS JavaScript" copies them into the app and fails the build if the bundle is missing.

Then compile the existing iPhone simulator destination, for example:

```
xcodebuild -workspace ios/HouzzatPro.xcworkspace -scheme HouzzatPro -configuration Debug -sdk iphonesimulator -destination 'platform=iOS Simulator,id=SIMULATOR_UDID' -derivedDataPath "$HOME/Library/Caches/houzzat-ios-foundation" build
```

The simulator build is ad-hoc signed (`CODE_SIGN_IDENTITY` `-` for the simulator SDK) and includes `HouzzatPro/HouzzatPro.entitlements`. Keychain reads fail with `errSecMissingEntitlement` (-34018) when that signature is stripped, and startup then stays on the splash. Do not pass `CODE_SIGNING_ALLOWED=NO`.

Install and launch that product. To use a live packager instead, launch with `SIMCTL_CHILD_USE_METRO=1` after Metro is already running and the simulator is the only heavy process.

iOS-Dev-003 is version 1.0.0, build 3, still `com.houzzat.pro.dev`. After the simulator boots, open its window with `open "devices://device/open?id=SIMULATOR_UDID"`. Native adapters live in `ios/HouzzatProNative` and are compiled through the local pod, so run `pod install` in `ios` after adding a `.m` file. Use one Metro worker: `pnpm bundle:ios -- --max-workers 1`.

Push, voice, PDF, AirPrint, and the system photo picker share the existing JavaScript contracts (`HouzzatProFcm`, `HouzzatProVoice`, `HouzzatProPdf`, `HouzzatProPrint`, `HouzzatProPhoto`). Play in-app updates do not run on iOS. There is no App Store listing, so the app does not send anyone to a store URL.

Remote push is not configured. Firebase project `houzzat-aa1b0` has iOS apps for `com.houzzat.app` and `com.houzzat.pro`, and no GoogleService-Info.plist for `com.houzzat.pro.dev`. Until that development app, an APNs authentication key, and a development provisioning profile exist, `getToken` rejects `PUSH_UNCONFIGURED` and no device token is posted. Do not copy either Capacitor plist into this target. Do not commit an APNs key.
