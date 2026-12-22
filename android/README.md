# GPP Work for Android

A small Android app that shows the live GPP Work site full screen and adds what a browser tab
cannot do: sharing the daily report with all its photos to WhatsApp in one go, saving files to
the phone, and installing a newer version of itself. The page talks to the app through
`window.GPPNative` (see `../native.js`).

Changes to the site reach the app straight away. Only changes to this folder need a new build:

1. Raise `versionCode` in `app/build.gradle`.
2. Build with the Android SDK (platform 34) and the signing properties file, which is kept outside this repository:
   `GPP_SIGNING=/path/signing.properties gradle assembleRelease`
3. Copy `app/build/outputs/apk/release/app-release.apk` to `../gpp-work.apk`.
4. Raise `LATEST` in `../native.js` to the new `versionCode`. Installed apps then offer the update.

The app must always be signed with the same key, or phones will refuse the update.
