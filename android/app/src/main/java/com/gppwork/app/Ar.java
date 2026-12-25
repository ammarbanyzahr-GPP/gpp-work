package com.gppwork.app;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.webkit.WebView;
import android.widget.FrameLayout;

import com.google.ar.core.ArCoreApk;
import com.google.ar.core.exceptions.CameraNotAvailableException;
import com.google.ar.core.exceptions.UnavailableApkTooOldException;
import com.google.ar.core.exceptions.UnavailableDeviceNotCompatibleException;
import com.google.ar.core.exceptions.UnavailableUserDeclinedInstallationException;

import org.json.JSONObject;

/**
 * The site camera view inside the app: starts and stops the camera and the tracking, and puts
 * their picture under the page. The page asks for it through the bridge and is told what
 * happened through window.GPPArEvent(event, detail).
 *
 * It must never stand in the way of the rest of the app: nothing of it runs before the button is
 * pressed, a phone that cannot do it only gets a message, and every failure ends in the page as it was.
 */
final class Ar implements ArView.Owner {
    static final int RC_AR_CAMERA = 5;
    static final long CHECK_MS = 10000;

    final MainActivity a;
    final FrameLayout box;
    final WebView web;
    final Handler main = new Handler(Looper.getMainLooper());
    boolean starting, asked, waiting;   // on the way to the camera; Google's installer was shown; and is in front now
    long since;
    ArEye eye;                          // not null while the camera runs
    volatile ArView view;

    Ar(MainActivity a, FrameLayout box, WebView web) {
        this.a = a;
        this.box = box;
        this.web = web;
        if (BuildConfig.DEBUG) try { Class.forName("com.gppwork.app.ArFake").getDeclaredMethod("attach", MainActivity.class).invoke(null, a); } catch (Throwable ignored) { }
    }

    /** "yes", "install" (Google Play Services for AR is missing or old), "no", or "wait" (not known yet). */
    String state() {
        if (BuildConfig.DEBUG && fake() != null) return "yes";
        try {
            ArCoreApk.Availability v = ArCoreApk.getInstance().checkAvailability(a);
            if (v == ArCoreApk.Availability.SUPPORTED_INSTALLED) return "yes";
            if (v.isSupported()) return "install";
            return v.isUnsupported() ? "no" : "wait";
        } catch (Throwable e) { return "wait"; } // start() finds out, and says why not
    }

    void tell(String event, String detail) {
        web.evaluateJavascript("window.GPPArEvent&&GPPArEvent(" + JSONObject.quote(event) + "," + JSONObject.quote(detail == null ? "" : detail) + ")", null);
    }

    void refuse(String event, Throwable e) {
        starting = waiting = false;
        if (e != null) Log.w("GPPWork", "camera view: " + event, e);
        tell(event, e == null ? "" : e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage()));
    }

    // ---------------------------------------------------------------- start: camera permission, Google's service, session

    void start() {
        if (starting || eye != null) return;
        starting = true;
        asked = waiting = false;
        since = System.currentTimeMillis();
        if (a.has(Manifest.permission.CAMERA)) service();
        else a.requestPermissions(new String[]{Manifest.permission.CAMERA}, RC_AR_CAMERA);
    }

    void permission(boolean ok) {
        if (!starting) return;
        if (ok) service();
        else refuse(a.shouldShowRequestPermissionRationale(Manifest.permission.CAMERA) ? "refused" : "blocked", null);
    }

    void service() {
        if (!starting) return;
        if (BuildConfig.DEBUG && fake() != null) { open(fake()); return; }
        try {
            ArCoreApk.Availability v = ArCoreApk.getInstance().checkAvailability(a);
            if (v.isTransient() && System.currentTimeMillis() - since < CHECK_MS) { main.postDelayed(this::service, 200); return; }
            if (v.isUnsupported()) { refuse("unsupported", null); return; }
            if (ArCoreApk.getInstance().requestInstall(a, !asked) == ArCoreApk.InstallStatus.INSTALL_REQUESTED) {
                asked = waiting = true; // Google's own window is in front now; resume() goes on when it is closed
                return;
            }
        } catch (UnavailableUserDeclinedInstallationException e) { refuse("declined", null); return;
        } catch (UnavailableDeviceNotCompatibleException e) { refuse("unsupported", null); return;
        } catch (Throwable e) { refuse("noinstall", e); return; } // no Google Play, or no internet on the first use
        open(new ArCoreEye());
    }

    void open(ArEye e) {
        try {
            e.open(a);
            e.resume();
        } catch (Throwable x) {
            try { e.close(); } catch (Throwable ignored) { }
            refuse(x instanceof UnavailableDeviceNotCompatibleException ? "unsupported"
                    : x instanceof UnavailableApkTooOldException ? "old"
                    : x instanceof CameraNotAvailableException ? "busy" : "failed", x);
            return;
        }
        try {
            eye = e;
            view = new ArView(a, a.getWindowManager().getDefaultDisplay(), e, this);
            box.addView(view, 0, new FrameLayout.LayoutParams(-1, -1));
            web.setBackgroundColor(0); // the page leaves everything but its buttons out while this runs
            starting = false;
            a.awake();
            tell("started", "");
        } catch (Throwable x) {
            stop();
            refuse("failed", x);
        }
    }

    // ---------------------------------------------------------------- stop, leave the app, come back

    void stop() {
        starting = waiting = false;
        ArEye e = eye;
        ArView v = view;
        eye = null;
        view = null;
        web.setBackgroundColor(MainActivity.BACK);
        a.awake();
        try { if (v != null) { v.onPause(); box.removeView(v); } } catch (Throwable x) { Log.w("GPPWork", "camera view", x); }
        if (e == null) return;
        try { e.pause(); } catch (Throwable x) { Log.w("GPPWork", "camera view", x); }
        new Thread(() -> { try { e.close(); } catch (Throwable x) { Log.w("GPPWork", "camera view", x); } }).start(); // takes a moment
    }

    @Override
    public void arFailed(Throwable e) {
        if (eye == null) return;
        stop();
        refuse(e instanceof CameraNotAvailableException ? "busy" : "failed", e);
    }

    void pause() {
        if (eye == null) return;
        try { view.onPause(); eye.pause(); } catch (Throwable e) { arFailed(e); }
    }

    void resume() {
        if (waiting) { waiting = false; service(); return; }
        if (eye == null) return;
        try { eye.resume(); view.onResume(); } catch (Throwable e) { arFailed(e); }
    }

    void settings() {
        try {
            a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", a.getPackageName(), null)));
        } catch (Exception e) { a.toast("Open the phone's settings, Apps, GPP Work, Permissions"); }
    }

    /** The made-up camera of test builds (src/debug), or null. Release builds have none. */
    static ArEye fake() {
        try { return (ArEye) Class.forName("com.gppwork.app.ArFake").getDeclaredMethod("make").invoke(null); }
        catch (Throwable e) { return null; }
    }
}
