# KALIKE Android app

This is a native Android shell around the same responsive KALIKE website. It loads the configured HTTPS KALIKE origin in Android WebView, so the same pages, account system and backend are used on laptops, Android phones and Android tablets.

## Native email drafts

The website detects the app-specific `KALIKEAndroidApp/` user-agent marker and renders a `kalike-email://draft` link. The Android WebView intercepts that link only when:
- it is a top-level navigation;
- the current page is served from the configured KALIKE host or the production KALIKE alias; and
- the destination is exactly `kalike-email://draft`.

Android then creates an `ACTION_SENDTO` intent with a `mailto:` recipient and the subject/body extras, explicitly targeting Gmail. If Gmail is not available, the system chooser offers other installed email apps. KALIKE never sends the email.

The native layer does not expose a JavaScript interface to the remote page. External websites are opened outside the app, HTTP cleartext is disabled, and SSL certificate errors are cancelled.

## Build

Requirements:
- Android Studio compatible with Android Gradle Plugin 9.5;
- JDK 17;
- Android SDK Platform 37 and Build Tools 36.0.0 or newer.

From this directory:

```bash
./gradlew assembleDebug
```

The build uses the production website by default. To build a preview APK:

```bash
./gradlew assembleDebug -PwebAppUrl=https://kalike-git-feat-android-native-app-shell-nandan-s-projects4.vercel.app
```

APK output:

`app/build/outputs/apk/debug/app-debug.apk`

The debug APK is for direct installation/testing. A Play Store release requires a persistent release-signing key and Play Console setup; do not distribute a debug-signed APK as a store release.
