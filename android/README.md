# GPP Work for Android

A small Android app that shows the live GPP Work site full screen and adds what a browser tab
cannot do: sharing the daily report with all its photos to WhatsApp in one go, saving files to
the phone, and installing a newer version of itself. The page talks to the app through
`window.GPPNative` (see `../native.js`).

Changes to the site reach the app straight away. Only changes to this folder need a new build.

There are two versions of the same app, both signed with the same key:

- `link`: the file people install from the site (`../gpp-work.apk`, page `../install.html`). It can download and install its own updates.
- `play`: the Google Play version (an app bundle). Play does the updates, so it has no installer and no install permission.

To release a change:

1. Raise `versionCode` in `app/build.gradle`.
2. Build with the Android SDK (platform 36) and the signing properties file, which is kept outside this repository:
   `GPP_SIGNING=/path/signing.properties gradle assembleLinkRelease bundlePlayRelease`
3. Link version: copy `app/build/outputs/apk/link/release/app-link-release.apk` to `../gpp-work.apk` and raise `LATEST` in `../native.js` to the new `versionCode`. Installed apps then offer the update.
4. Play version: upload `app/build/outputs/bundle/playRelease/app-play-release.aab` as a new release in the Play Console.

The app must always be signed with the same key, or phones and Play will refuse the update.
