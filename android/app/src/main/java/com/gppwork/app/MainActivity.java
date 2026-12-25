package com.gppwork.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;

/**
 * GPP Work for Android: the live GPP Work site in a full-screen web view, plus the parts a
 * browser tab cannot do: sharing any number of photos to WhatsApp in one go, saving files,
 * and installing a newer version of this app.
 */
public class MainActivity extends Activity {
    static final String HOST = "ammarbanyzahr-gpp.github.io";
    static final String HOME = "https://" + HOST + "/gpp-work/";
    static final int RC_FILES = 1, RC_CAMERA = 2, RC_LOCATION = 3, RC_CAPTURE_PERM = 4; // Ar has 5
    static final int BACK = 0xff0b1f4b;

    WebView web;
    Ar ar;
    boolean keepOn;
    ValueCallback<Uri[]> fileCb;
    WebChromeClient.FileChooserParams fileParams;
    Uri captureUri;
    PermissionRequest camRequest;
    boolean fresh = true;
    String geoOrigin;
    GeolocationPermissions.Callback geoCb;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.setLayoutParams(new ViewGroup.LayoutParams(-1, -1));
        web.setBackgroundColor(BACK);
        // The page stays clear of the status bar, the navigation bar and the keyboard.
        FrameLayout box = new FrameLayout(this);
        box.setBackgroundColor(BACK);
        box.addView(web);
        box.setOnApplyWindowInsetsListener((v, in) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
            } else {
                v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(),
                        in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
            }
            return in;
        });
        setContentView(box);
        ar = new Ar(this, box, web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setSupportMultipleWindows(false);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " GPPWorkApp/" + BuildConfig.VERSION_CODE);
        CookieManager.getInstance().setAcceptCookie(true);

        web.addJavascriptInterface(new Bridge(), "GPPNative");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, ua, cd, mime, len) -> {
            // Files made inside the page are saved by the page itself through the bridge.
            // Anything else that turns out to be a download opens outside the app.
            if (url.startsWith("http")) openOutside(url);
        });

        if (saved != null) web.restoreState(saved);
        else web.loadUrl(HOME);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        ar.pause();
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onResume() {
        super.onResume();
        ar.resume();
    }

    @Override
    protected void onDestroy() {
        ar.stop();
        super.onDestroy();
    }

    /** The screen stays on while the page asks for it (a long download) or the camera view runs. */
    void awake() {
        if (keepOn || ar.eye != null) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    public void onBackPressed() {
        // Panels this app put on top close first, then the page steps back (an open drawing closes);
        // with nothing left to go back to the app steps aside.
        web.evaluateJavascript("(function(){try{return !!(window.GPPBack&&window.GPPBack())}catch(e){return false}})()",
                r -> {
                    if ("true".equals(r)) return;
                    if (web.canGoBack()) web.goBack();
                    else moveTaskToBack(true);
                });
    }

    static boolean ours(String url) {
        try {
            Uri u = Uri.parse(url);
            return "https".equals(u.getScheme()) && HOST.equalsIgnoreCase(u.getHost());
        } catch (Exception e) { return false; }
    }

    void openOutside(String url) {
        try {
            Intent i = url.startsWith("intent:") ? Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
                    : new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            toast("No app on this phone can open that link");
        }
    }

    void toast(String t) {
        runOnUiThread(() -> Toast.makeText(this, t, Toast.LENGTH_LONG).show());
    }

    boolean has(String perm) {
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
    }

    File outDir() {
        return Files.dir(this);
    }

    static String clean(String name) {
        String n = name == null ? "" : name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_").trim();
        while (n.startsWith(".")) n = n.substring(1);
        return n.isEmpty() ? "file" : n;
    }

    // ---------------------------------------------------------------- page

    class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            String url = r.getUrl().toString();
            if (ours(url) && url.startsWith(HOME) && !url.endsWith(".apk")) return false;
            openOutside(url);
            return true;
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (!r.isForMainFrame()) return;
            String page = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
                    + "<body style='margin:0;background:#0b1f4b;color:#fff;font:16px system-ui,sans-serif;display:flex;"
                    + "flex-direction:column;align-items:center;justify-content:center;height:100vh;gap:18px;text-align:center;padding:24px;box-sizing:border-box'>"
                    + "<b style='font-size:22px'>GPP Work</b><div>The app could not reach the internet.<br>Check the connection and try again.</div>"
                    + "<button onclick='GPPNative.reload()' style='height:52px;padding:0 34px;border:0;border-radius:12px;background:#1faa59;"
                    + "color:#fff;font:inherit;font-weight:700'>Try again</button></body>";
            v.loadDataWithBaseURL(HOME + "offline", page, "text/html", "utf-8", null);
        }

        @Override
        public void onPageStarted(WebView v, String url, Bitmap icon) {
            if (ar.eye != null || ar.starting) ar.stop(); // the page that asked for the camera view is gone
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            // A fresh start of the site has nothing behind it; steps the page adds later (an open drawing) stay.
            if (fresh) { fresh = false; v.clearHistory(); }
        }
    }

    class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest req) {
            runOnUiThread(() -> {
                boolean cam = false;
                for (String r : req.getResources()) if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) cam = true;
                if (!cam || !ours(req.getOrigin().toString())) { req.deny(); return; }
                if (has(Manifest.permission.CAMERA)) {
                    req.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                } else {
                    if (camRequest != null) camRequest.deny();
                    camRequest = req;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, RC_CAMERA);
                }
            });
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest req) {
            if (camRequest == req) camRequest = null;
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!ours(origin)) { cb.invoke(origin, false, false); return; }
            if (has(Manifest.permission.ACCESS_FINE_LOCATION) || has(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                cb.invoke(origin, true, false);
            } else {
                geoOrigin = origin;
                geoCb = cb;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION}, RC_LOCATION);
            }
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (fileCb != null) fileCb.onReceiveValue(null);
            fileCb = cb;
            fileParams = p;
            if (p.isCaptureEnabled()) {
                if (has(Manifest.permission.CAMERA)) capture();
                else requestPermissions(new String[]{Manifest.permission.CAMERA}, RC_CAPTURE_PERM);
            } else pick();
            return true;
        }
    }

    void pick() {
        try {
            Intent i = new Intent(Intent.ACTION_GET_CONTENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("image/*");
            if (fileParams != null && fileParams.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            startActivityForResult(Intent.createChooser(i, "Choose photos"), RC_FILES);
        } catch (Exception e) {
            endFiles(null);
            toast("No gallery app found");
        }
    }

    void capture() {
        try {
            File f = new File(outDir(), "capture-" + System.currentTimeMillis() + ".jpg");
            captureUri = Files.uri(f);
            Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            i.putExtra(MediaStore.EXTRA_OUTPUT, captureUri);
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri("photo", captureUri));
            startActivityForResult(i, RC_FILES);
        } catch (Exception e) {
            captureUri = null;
            pick();
        }
    }

    void endFiles(Uri[] r) {
        if (fileCb != null) fileCb.onReceiveValue(r);
        fileCb = null;
        captureUri = null;
    }

    @Override
    protected void onActivityResult(int rc, int result, Intent data) {
        if (rc != RC_FILES) return;
        if (result != RESULT_OK) { endFiles(null); return; }
        ArrayList<Uri> list = new ArrayList<>();
        if (data != null && data.getClipData() != null && captureUri == null) {
            ClipData c = data.getClipData();
            for (int i = 0; i < c.getItemCount(); i++) if (c.getItemAt(i).getUri() != null) list.add(c.getItemAt(i).getUri());
        }
        if (list.isEmpty() && data != null && data.getData() != null) list.add(data.getData());
        if (list.isEmpty() && captureUri != null) list.add(captureUri);
        endFiles(list.isEmpty() ? null : list.toArray(new Uri[0]));
    }

    @Override
    public void onRequestPermissionsResult(int rc, String[] perms, int[] res) {
        boolean ok = false;
        for (int r : res) if (r == PackageManager.PERMISSION_GRANTED) ok = true;
        if (rc == RC_CAMERA && camRequest != null) {
            if (ok) camRequest.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else camRequest.deny();
            camRequest = null;
        } else if (rc == RC_LOCATION && geoCb != null) {
            geoCb.invoke(geoOrigin, ok, false);
            geoCb = null;
        } else if (rc == RC_CAPTURE_PERM) {
            if (ok) capture(); else pick();
        } else if (rc == Ar.RC_AR_CAMERA) {
            ar.permission(ok);
        }
    }

    // ---------------------------------------------------------------- bridge

    /** Called by the site's native.js. Every method is safe to call from the page's thread. */
    class Bridge {
        @JavascriptInterface
        public int version() { return BuildConfig.VERSION_CODE; }

        /** "link" for the version installed from the site, "play" for the Google Play version. */
        @JavascriptInterface
        public String store() { return BuildConfig.STORE; }

        @JavascriptInterface
        public void reload() { runOnUiThread(() -> { fresh = true; web.loadUrl(HOME); }); }

        @JavascriptInterface
        public void openUrl(String url) { runOnUiThread(() -> openOutside(url)); }

        /** Empties the hand-over folder before a new set of files is written. */
        @JavascriptInterface
        public void clear() {
            File[] fs = outDir().listFiles();
            if (fs != null) for (File f : fs) f.delete();
        }

        /** Starts a file afresh, so pieces are never added to an older file of the same name. */
        @JavascriptInterface
        public void begin(String name) { new File(outDir(), clean(name)).delete(); }

        /** Adds one piece (base64) to a file in the hand-over folder. Large files come in several pieces. */
        @JavascriptInterface
        public boolean append(String name, String b64) {
            try (FileOutputStream o = new FileOutputStream(new File(outDir(), clean(name)), true)) {
                o.write(Base64.decode(b64, Base64.DEFAULT));
                return true;
            } catch (Exception e) { return false; }
        }

        /** Shares the named files, with the text, to WhatsApp (or the share sheet when WhatsApp is not found). */
        @JavascriptInterface
        public boolean share(String text, String namesJson, String target) {
            try {
                ArrayList<Uri> uris = new ArrayList<>();
                JSONArray a = new JSONArray(namesJson == null ? "[]" : namesJson);
                for (int i = 0; i < a.length(); i++) {
                    File f = new File(outDir(), clean(a.getString(i)));
                    if (f.exists()) uris.add(Files.uri(f));
                }
                Intent i;
                if (uris.isEmpty()) {
                    i = new Intent(Intent.ACTION_SEND).setType("text/plain");
                } else if (uris.size() == 1) {
                    i = new Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, uris.get(0));
                } else {
                    i = new Intent(Intent.ACTION_SEND_MULTIPLE).setType("image/jpeg")
                            .putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                }
                if (text != null && !text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
                if (!uris.isEmpty()) {
                    ClipData clip = ClipData.newRawUri("report", uris.get(0));
                    for (int k = 1; k < uris.size(); k++) clip.addItem(new ClipData.Item(uris.get(k)));
                    i.setClipData(clip);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                }
                final Intent send = i;
                runOnUiThread(() -> {
                    if ("whatsapp".equals(target)) {
                        boolean wa = installed("com.whatsapp"), wb = installed("com.whatsapp.w4b");
                        if (wa != wb) {
                            try {
                                startActivity(new Intent(send).setPackage(wa ? "com.whatsapp" : "com.whatsapp.w4b"));
                                return;
                            } catch (ActivityNotFoundException ignored) { }
                        }
                    }
                    startActivity(Intent.createChooser(send, "Send the daily report"));
                });
                return true;
            } catch (Exception e) { return false; }
        }

        /** Copies a file from the hand-over folder to the phone: pictures to the gallery, the rest to Downloads. */
        @JavascriptInterface
        public boolean save(String name, String mime, boolean open) {
            String n = clean(name);
            File f = new File(outDir(), n);
            if (!f.exists()) return false;
            String type = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
            boolean image = type.startsWith("image/");
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.MediaColumns.DISPLAY_NAME, n);
                    v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, image
                            ? Environment.DIRECTORY_PICTURES + "/GPP Work" : Environment.DIRECTORY_DOWNLOADS + "/GPP Work");
                    Uri base = image ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    Uri dst = getContentResolver().insert(base, v);
                    if (dst == null) return false;
                    try (InputStream in = new FileInputStream(f); OutputStream out = getContentResolver().openOutputStream(dst)) {
                        copy(in, out);
                    }
                    if (!image) toast("Saved in Downloads / GPP Work: " + n);
                } else {
                    // Older phones: kept in the app's own folder and opened from there.
                    File dir = getExternalFilesDir(image ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_DOWNLOADS);
                    if (dir != null) {
                        try (InputStream in = new FileInputStream(f); OutputStream out = new FileOutputStream(new File(dir, n))) {
                            copy(in, out);
                        }
                    }
                }
                if (open) {
                    Uri u = Files.uri(f);
                    Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, type)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    runOnUiThread(() -> {
                        try { startActivity(i); } catch (Exception ignored) { }
                    });
                }
                return true;
            } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void toast(String t) { MainActivity.this.toast(t); }

        /** Keeps the screen on while something long runs, such as downloading all documents. */
        @JavascriptInterface
        public void keepOn(boolean on) { runOnUiThread(() -> { keepOn = on; awake(); }); }

        // ---- the site camera view (Ar, ArView; the page's side is arapp.js), since version 3

        /** Can this phone do it: "yes", "install", "no", "wait". */
        @JavascriptInterface
        public String arState() { return ar.state(); }

        @JavascriptInterface
        public void arStart() { runOnUiThread(() -> ar.start()); }

        @JavascriptInterface
        public void arStop() { runOnUiThread(() -> ar.stop()); }

        /** The phone's settings page of this app, where a refused camera can be allowed again. */
        @JavascriptInterface
        public void arSettings() { runOnUiThread(() -> ar.settings()); }

        /** The newest picture's data as JSON, or "" when there is none after the one named. */
        @JavascriptInterface
        public String arFrame(int last) { ArView v = ar.view; return v == null ? "" : v.frame(last); }

        @JavascriptInterface
        public void arProg(int id, String vs, String fs) { ArView v = ar.view; if (v != null) v.prog(id, vs, fs); }

        @JavascriptInterface
        public void arGeo(int id, int stride, String attrs, String b64) { ArView v = ar.view; if (v != null) v.geo(id, stride, attrs, b64); }

        @JavascriptInterface
        public void arTex(int id, String b64) { ArView v = ar.view; if (v != null) v.tex(id, b64); }

        /** What to draw from now on; false when the list could not be read. */
        @JavascriptInterface
        public boolean arDraw(String json) {
            ArView v = ar.view;
            try { if (v != null) v.draw(json); return true; } catch (Exception e) { return false; }
        }

        /** Keeps an eye on a place; its present position comes with every picture. */
        @JavascriptInterface
        public void arAnchor(int id, float x, float y, float z) {
            ArView v = ar.view;
            if (v != null) v.anchor(id, new float[]{1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1});
        }

        /** Downloads the newer app file from the GPP Work site and hands it to Android to install. */
        @JavascriptInterface
        public void update(String url) {
            if (!"link".equals(BuildConfig.STORE) || !ours(url) || !url.endsWith(".apk")) return;
            MainActivity.this.toast("Downloading the new version…");
            new Thread(() -> {
                try {
                    File f = new File(outDir(), "gpp-work-update.apk");
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(20000);
                    c.setReadTimeout(60000);
                    if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
                    try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f)) {
                        copy(in, out);
                    }
                    Uri u = Files.uri(f);
                    Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    runOnUiThread(() -> {
                        try { startActivity(i); } catch (Exception e) { openOutside(url); }
                    });
                } catch (Exception e) {
                    MainActivity.this.toast("The update could not be downloaded. Opening the link instead.");
                    runOnUiThread(() -> openOutside(url));
                }
            }).start();
        }
    }

    boolean installed(String pkg) {
        try {
            getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (Exception e) { return false; }
    }

    static void copy(InputStream in, OutputStream out) throws Exception {
        byte[] b = new byte[65536];
        int n;
        while ((n = in.read(b)) > 0) out.write(b, 0, n);
    }
}
