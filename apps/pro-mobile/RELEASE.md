# HouzzatPRO native release

The authoritative Android source is `apps/pro-mobile` on production `main`.

The accepted Dev-UI-044 baseline is git tag `native-agent-approved-dev-ui-044` (`0e43a540d1cbc473a22913542582ef2e33bce014`) on `feat/native-agent-redesign-baseline-20261211`. Do not build from an older `apps/pro-mobile` checkout.

## Flavors

- Development: `com.houzzat.pro.dev`, versionName `3.0.0-dev`, versionCode `30048`, push disabled.
- Production: `com.houzzat.pro`, versionName `2.0.3`, versionCode `20020`, push enabled for the existing `com.houzzat.pro` Firebase client.

Both flavors run `assertRedesignBaseline` before assemble. That check requires the redesigned source files, the shared conversation session, the shared keyboard frame, notification intent capture, and the current version codes. A checkout of the older native app fails the build.

## Production candidate

From `apps/pro-mobile`, generate the JavaScript bundle, then assemble the production release flavor with the existing signing config. Do not create a new signing key. Do not publish the APK to Google Play from this process. Keep the development APKs.

The production package can upgrade the installed `com.houzzat.pro` app when the versionCode is higher and the signing certificate matches.
