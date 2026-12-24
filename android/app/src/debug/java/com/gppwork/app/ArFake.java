package com.gppwork.app;

import android.app.Activity;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.SurfaceTexture;
import android.opengl.Matrix;
import android.os.SystemClock;
import android.view.Surface;
import android.webkit.JavascriptInterface;

import java.io.File;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Test builds only: a made-up phone in a made-up place, moved from the page with GPPFake.set(...).
 * The camera picture is a ground with lines every metre, drawn with the phone's place at that moment,
 * so a picture of the screen shows whether the drawing over it stays where it belongs.
 */
final class ArFake extends ArEye {
    static volatile float[] at = {0, 1.5f, 0, 0, -60}; // x, y, z, turn to the left, look up (degrees)
    static volatile boolean lost, off;
    static volatile int rest = 30; // ms between two pictures; more on a slow simulated phone
    static MainActivity act;

    SurfaceTexture st;
    Surface surface;
    int w, h;
    float[] now = at;
    final LinkedHashMap<Integer, float[]> anchors = new LinkedHashMap<>();

    /** Called through Ar in test builds: GPPFake.none(true) makes the app behave as on a phone without it. */
    static ArEye make() { return off ? null : new ArFake(); }

    static void attach(MainActivity a) {
        act = a;
        a.web.addJavascriptInterface(new Object() {
            @JavascriptInterface public void set(float x, float y, float z, float yaw, float pitch) { at = new float[]{x, y, z, yaw, pitch}; }
            @JavascriptInterface public void lose(boolean on) { lost = on; }
            @JavascriptInterface public void pace(int ms) { rest = ms; }
            @JavascriptInterface public void none(boolean on) { off = on; }
            @JavascriptInterface public String shot(String name) {
                ArView v = act.ar.view;
                if (v == null) return "";
                File f = new File(act.getFilesDir(), name);
                f.delete();
                v.shot = f;
                return f.getPath();
            }
        }, "GPPFake");
    }

    @Override void open(Activity a) { }
    @Override void resume() { }
    @Override void pause() { }
    @Override void close() { if (surface != null) surface.release(); if (st != null) st.release(); }
    @Override void texture(int tex) { st = new SurfaceTexture(tex); surface = null; }

    @Override
    void size(int rotation, int w, int h) {
        this.w = w;
        this.h = h;
        st.setDefaultBufferSize(w, h);
        if (surface != null) surface.release();
        surface = new Surface(st);
        Matrix.perspectiveM(proj, 0, 62, (float) w / h, ArView.NEAR, ArView.FAR);
    }

    @Override
    boolean next() {
        SystemClock.sleep(rest);
        now = at;
        Matrix.setIdentityM(pose, 0);
        Matrix.translateM(pose, 0, now[0], now[1], now[2]);
        Matrix.rotateM(pose, 0, now[3], 0, 1, 0);
        Matrix.rotateM(pose, 0, now[4], 1, 0, 0);
        Matrix.invertM(view, 0, pose, 0);
        ok = !lost;
        Canvas c = surface.lockCanvas(null);
        c.drawColor(Color.rgb(120, 110, 95));
        Paint p = new Paint();
        p.setAntiAlias(true);
        int X = Math.round(now[0]), Z = Math.round(now[2]);
        for (int k = -12; k <= 12; k++) {
            p.setColor((X + k) % 5 == 0 ? Color.YELLOW : Color.rgb(200, 195, 185));
            p.setStrokeWidth((X + k) % 5 == 0 ? 5 : 2);
            line(c, p, X + k, Z - 12, X + k, Z + 12);
            p.setColor((Z + k) % 5 == 0 ? Color.CYAN : Color.rgb(200, 195, 185));
            p.setStrokeWidth((Z + k) % 5 == 0 ? 5 : 2);
            line(c, p, X - 12, Z + k, X + 12, Z + k);
        }
        surface.unlockCanvasAndPost(c);
        st.updateTexImage();
        float[] t = new float[16], in = new float[4], out = new float[4];
        st.getTransformMatrix(t);
        for (int i = 0; i < 4; i++) {
            in[0] = i % 2; in[1] = i / 2; in[2] = 0; in[3] = 1;
            Matrix.multiplyMV(out, 0, t, 0, in, 0);
            uv[i * 2] = out[0];
            uv[i * 2 + 1] = out[1];
        }
        return true;
    }

    void line(Canvas c, Paint p, float x0, float z0, float x1, float z1) {
        float[] a = null;
        for (int i = 0; i <= 24; i++) {
            float[] b = screen(x0 + (x1 - x0) * i / 24, z0 + (z1 - z0) * i / 24);
            if (a != null && b != null) c.drawLine(a[0], a[1], b[0], b[1], p);
            a = b;
        }
    }

    float[] screen(float x, float z) {
        float[] q = {x, 0, z, 1}, e = new float[4], s = new float[4];
        Matrix.multiplyMV(e, 0, view, 0, q, 0);
        Matrix.multiplyMV(s, 0, proj, 0, e, 0);
        if (s[3] < 0.1f) return null;
        return new float[]{(s[0] / s[3] + 1) / 2 * w, (1 - s[1] / s[3]) / 2 * h};
    }

    @Override
    void hits(ArrayList<float[]> out) {
        float dy = -pose[9];
        if (dy > -0.05f) return;
        float k = -pose[13] / dy;
        float[] m = new float[16];
        Matrix.setIdentityM(m, 0);
        m[12] = pose[12] - pose[8] * k;
        m[14] = pose[14] - pose[10] * k;
        out.add(m);
    }

    @Override void anchor(int id, float[] m) { anchors.put(id, m); }

    @Override
    void anchors(StringBuilder out) {
        boolean first = true;
        for (Map.Entry<Integer, float[]> e : anchors.entrySet()) {
            float[] m = e.getValue();
            out.append(first ? "\"" : ",\"").append(e.getKey()).append("\":[").append(m[12]).append(',').append(m[13]).append(',').append(m[14]).append(']');
            first = false;
        }
    }
}
