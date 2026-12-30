# KALIKE Android app

This is a lightweight Android shell around the same hosted KALIKE website. It does not create a second frontend, database, student account system, or set of API routes.

## Device behavior

- Desktop/laptop browser: keeps the Gmail web compose flow.
- Android phone and Android tablet: the native bridge launches Gmail with Android's `ACTION_SENDTO` email intent, including recipient, subject, and editable body. If Gmail is unavailable, Android shows its email-app chooser.
- iPhone/iPad browser: uses the operating system's default email app through `mailto:`. Set Gmail as the default email app in iOS/iPadOS settings when Gmail should handle these links.
- Android Chrome/PWA without the native app: shows an install prompt rather than silently opening Gmail's mobile inbox.

## Android safe-area layout

The native window reserves space for Android's status bar, camera/display cutouts, gesture/navigation bar, and on-screen keyboard before laying out the WebView. The KALIKE logo and navigation menu remain inside the usable screen area.

## Build

The GitHub Actions workflow builds an APK for pull requests and main-branch updates. All APKs load the public production website at `https://kalike-karnataka.vercel.app`; this avoids preview sign-in protection inside WebView. The native shell also recognizes the current production Gmail web-compose URL and converts it into an Android email Intent, so the phone fix does not have to wait for the web change to reach production.

After the Android PR is merged, the main-branch workflow publishes the current APK at:

`https://github.com/nandan-npr/kalike/releases/download/android-latest/kalike-android.apk`

The APK is a sideloadable beta build, not a Play Store production-signed release. This safe-area beta uses a new signing key; uninstall the earlier KALIKE APK before installing this version. Your KALIKE account and learning data remain on the server, but you will need to sign in again on the phone. Install it on Android, allow installation from the download app when prompted, and sign in with the same KALIKE account used on the website. WebView cookies are device-local, so the first launch requires signing in again. Student data continues to use the existing KALIKE backend.

The app requires an up-to-date Android System WebView for its origin-restricted native bridge. It does not request access to contacts, SMS, or email contents; it opens the device email composer only after the student taps Draft Message.

Signing keys are cached separately by workflow branch. Moving from a preview APK to a main-release APK may require uninstalling the preview APK once before installing the main-release APK.
