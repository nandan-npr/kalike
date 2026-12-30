# KALIKE Android app

This is a native Android shell around the **same responsive KALIKE website**. It loads the production HTTPS origin in Android WebView, so the same pages, API, database, registration and login are used on laptops, Android phones and Android tablets. The Android app is not a separate student product or a second backend.

## Native email drafts

The WebView adds the app-only user-agent marker `KALIKEAndroidApp/`. Newer website builds use that marker to create a `kalike-email://draft` link. The Android WebView handles that route only when it is a top-level navigation from a trusted KALIKE origin.

For backward compatibility with the currently deployed website, the native shell also intercepts the existing Gmail compose URL emitted by the current Draft Message button. It reads the recipient, subject and body and sends them directly to Android's `ACTION_SENDTO` intent. It never opens Gmail's web inbox.

Android first targets Gmail's `com.google.android.gm` package. If Gmail is unavailable, the native Android chooser offers another installed email application. KALIKE never sends the email automatically.

The native layer does not expose a general JavaScript interface to remote pages. External websites are opened outside the trusted app WebView, HTTP cleartext is disabled, and SSL certificate errors are cancelled.

## Build

Requirements:
- Android Gradle Plugin 9.5;
- Gradle 9.6;
- JDK 17;
- Android SDK Platform 36 and Build Tools 36.0.0 or newer.

From this directory:

```bash
./gradlew assembleDebug
```

The build uses the production website by default. The CI workflow uploads the installable debug APK as `kalike-android-debug-apk`.

APK output:

`app/build/outputs/apk/debug/app-debug.apk`

The debug APK is for direct installation/testing. A Play Store release requires a persistent release-signing key and Play Console setup; do not distribute a debug-signed APK as a store release.
