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

iOS-Dev-005 is version 1.0.0, build 5, still `com.houzzat.pro.dev`. A Release archive must use `pnpm bundle:ios:release`, which writes `main.jsbundle.release` with development mode off. Debug keeps `pnpm bundle:ios`. The Release copy step refuses the Debug bundle. When that prebuilt Release bundle is present, the stock React Native bundle phase is skipped. The stock phase splits this volume's path on the space in `Web Projects` and cannot be the Release bundler here.

FirebaseCore and FirebaseMessaging 11.15.0 are linked through CocoaPods. A Debug build without a matching GoogleService-Info.plist still launches and `getToken` rejects `PUSH_UNCONFIGURED`. Release copies the existing `com.houzzat.pro` plist.

## App Store draft, not submitted

Name: HouzzatPRO. Subtitle: Agent CRM for real estate teams. Primary category: Business. Secondary category: Productivity. Support URL: https://houzzatpro.com. Support email: support@houzzatpro.com. Privacy policy: https://houzzatpro.com/privacy. The privacy page and `privacy@houzzatpro.com` already exist. Keywords should stay within the brokerage workflow the app actually performs: leads, CRM, listings, CMA, appointments. Review needs a signed-in agent account. The app collects account, contact, and customer-lead data that the signed-in workspace already stores, plus microphone audio for voice notes and notification tokens. It does not request photo-library or camera permission; the photo picker is the system picker. Do not submit screenshots that contain customer records. Organization membership and a distribution certificate are still required before upload.

After the simulator boots, open its window with `open "devices://device/open?id=SIMULATOR_UDID"`. Native adapters live in `ios/HouzzatProNative` and are compiled through the local pod, so run `pod install` in `ios` after adding a `.m` file or a native pod. Use one Metro worker: `pnpm bundle:ios -- --max-workers 1`.

Push, voice, PDF, AirPrint, and the system photo picker share the existing JavaScript contracts (`HouzzatProFcm`, `HouzzatProVoice`, `HouzzatProPdf`, `HouzzatProPrint`, `HouzzatProPhoto`). Play in-app updates do not run on iOS. There is no App Store listing, so the app does not send anyone to a store URL.

Remote push is not configured for the development bundle. Firebase project `houzzat-aa1b0` already has iOS apps for `com.houzzat.app` and `com.houzzat.pro`. There is no GoogleService-Info.plist for `com.houzzat.pro.dev`. Debug `getToken` rejects `PUSH_UNCONFIGURED` and no device token is posted. A Release build copies the existing `com.houzzat.pro` plist and must be produced with `pnpm bundle:ios:release`. Do not copy the production plist into the Debug target. Do not commit an APNs key.

## TestFlight, when distribution is authorized

Do not upload or invite testers until that is explicitly requested. This Mac has an Apple Development identity and no distribution certificate. Provisioning profiles exist for `com.houzzat.app` only. `com.houzzat.pro` and `com.houzzat.pro.dev` have no profiles here, and Push Notifications is not enabled for them.

Before a TestFlight build:

- Confirm the App Store Connect record, if one already exists, is the HouzzatPRO app for `com.houzzat.pro`. Do not overwrite `com.houzzat.app`.
- Create a distribution certificate and an App Store provisioning profile for `com.houzzat.pro`.
- Enable the Push Notifications capability on that identifier.
- Create an APNs authentication key in the Apple Developer account and upload it in Firebase project `houzzat-aa1b0` under Cloud Messaging for the existing `com.houzzat.pro` iOS app. Do not send the key through chat or commit it.
- Register `com.houzzat.pro.dev` in the same Firebase project only if a development token is required. That registration is a separate authorization.
- Answer the App Store privacy questions. The shipped privacy manifest declares no tracking and no collected data types. The microphone purpose string is already in Info.plist. The photo picker does not add a photo-library purpose string.
- Use the existing `public/images/houzzat-pro-icon.png` master. Do not redesign the mark.

Internal TestFlight is limited to App Store Connect users on the team. Ordinary agents should be external testers, not administrators. External testing requires Beta App Review. Feedback and crash reports come from App Store Connect after a build is uploaded. Invitations stay unsent until distribution is authorized.

Physical-device checks that remain after a TestFlight install: remote FCM-to-APNs delivery, a notification tap that opens the matching lead or chat, a real voice-message upload, a real profile-photo upload, AirPrint to a printer, and PDF sharing to an authorized destination. A simulator `simctl push` does not prove remote delivery.
