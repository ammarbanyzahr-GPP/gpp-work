package com.gppwork.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.opengl.GLES11Ext;
import android.opengl.GLES30;
import android.opengl.GLSurfaceView;
import android.opengl.GLUtils;
import android.opengl.Matrix;
import android.util.Base64;
import android.util.Log;
import android.view.Display;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.concurrent.ConcurrentLinkedQueue;

import javax.microedition.khronos.egl.EGL10;
import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.egl.EGLDisplay;
import javax.microedition.khronos.opengles.GL10;

/**
 * The picture under the page while the site camera view runs: the camera, and over it what the
 * page asks to be drawn. The page (arapp.js) sends shapes, shaders, texts and a list of what to
 * draw; this part only knows how to draw such a list with the place the phone has in this very
 * camera picture, so the drawing does not swim behind it. What the view shows and how it is
 * lined up is all in the page (ar.js), so changing that needs no new version of the app.
 */
@SuppressLint("ViewConstructor")
final class ArView extends GLSurfaceView implements GLSurfaceView.Renderer {
    static final float NEAR = 0.05f, FAR = 300f;
    // What a line of the list switches on
    static final int DEPTH_TEST = 1, DEPTH_WRITE = 2, COLOR = 4, BLEND = 8, CULL_FRONT = 16, CULL_BACK = 32;

    interface Owner { void arFailed(Throwable e); }

    static final class Prog { int id; final HashMap<String, Integer> at = new HashMap<>() /* uniforms */, in = new HashMap<>() /* attributes */; }
    static final class Geo { int buf, stride, count; String[] names; int[] size, type, off; }
    static final class Item { int prog, geo, tex, flags; final float[] m = new float[16]; String[] un; float[][] uv; }

    final ArEye eye;
    final Owner owner;
    final Display display;
    final ConcurrentLinkedQueue<Runnable> todo = new ConcurrentLinkedQueue<>();
    // Everything below belongs to the drawing thread, except the two volatile ones
    final HashMap<Integer, Prog> progs = new HashMap<>();
    final HashMap<Integer, Geo> geos = new HashMap<>();
    final HashMap<Integer, Integer> texs = new HashMap<>();
    final ArrayList<float[]> hits = new ArrayList<>();
    final float[] mv = new float[16];
    final FloatBuffer quad = floats(8), quadUv = floats(8);
    Item[] list = new Item[0];
    int cam, bg, bgPos, bgUv, w, h, rot = -1, gen, seq, bad;
    volatile String frame = "";
    volatile int frameSeq;

    ArView(Context c, Display d, ArEye e, Owner o) {
        super(c);
        eye = e;
        owner = o;
        display = d;
        setEGLContextClientVersion(3);
        setEGLConfigChooser(new Chooser());
        setPreserveEGLContextOnPause(true);
        setRenderer(this);
    }

    static FloatBuffer floats(int n) {
        return ByteBuffer.allocateDirect(n * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();
    }

    // ---------------------------------------------------------------- from the page (any thread)

    /** The newest picture's data, or "" when the page has seen it already. */
    String frame(int last) { return frameSeq == last ? "" : frame; }

    void prog(int id, String vs, String fs) {
        todo.add(() -> {
            Prog p = new Prog();
            try { p.id = link(vs, fs); } catch (IllegalStateException e) { post(() -> owner.arFailed(e)); return; }
            int[] n = new int[1];
            GLES30.glGetProgramiv(p.id, GLES30.GL_ACTIVE_UNIFORMS, n, 0);
            int[] a = new int[2];
            for (int i = 0; i < n[0]; i++) {
                String u = GLES30.glGetActiveUniform(p.id, i, a, 0, a, 1);
                p.at.put(u, GLES30.glGetUniformLocation(p.id, u));
            }
            progs.put(id, p);
        });
    }

    /** attrs: "name,size,type,offset;…" with type 0 = float, 1 = byte from 0 to 1. */
    void geo(int id, int stride, String attrs, String b64) {
        byte[] b = Base64.decode(b64, Base64.DEFAULT);
        ByteBuffer d = ByteBuffer.allocateDirect(b.length).order(ByteOrder.nativeOrder());
        d.put(b).position(0);
        Geo g = new Geo();
        String[] A = attrs.split(";");
        g.names = new String[A.length];
        g.size = new int[A.length];
        g.type = new int[A.length];
        g.off = new int[A.length];
        for (int i = 0; i < A.length; i++) {
            String[] q = A[i].split(",");
            g.names[i] = q[0];
            g.size[i] = Integer.parseInt(q[1]);
            g.type[i] = Integer.parseInt(q[2]);
            g.off[i] = Integer.parseInt(q[3]);
        }
        g.stride = stride;
        g.count = b.length / stride;
        todo.add(() -> {
            int[] n = new int[1];
            GLES30.glGenBuffers(1, n, 0);
            g.buf = n[0];
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, g.buf);
            GLES30.glBufferData(GLES30.GL_ARRAY_BUFFER, d.capacity(), d, GLES30.GL_STATIC_DRAW);
            GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, 0);
            geos.put(id, g);
        });
    }

    void tex(int id, String b64) {
        byte[] b = Base64.decode(b64, Base64.DEFAULT);
        Bitmap m = BitmapFactory.decodeByteArray(b, 0, b.length); // colours come out multiplied by their opacity
        if (m == null) return;
        todo.add(() -> {
            int[] n = new int[1];
            GLES30.glGenTextures(1, n, 0);
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, n[0]);
            GLUtils.texImage2D(GLES30.GL_TEXTURE_2D, 0, m, 0);
            GLES30.glGenerateMipmap(GLES30.GL_TEXTURE_2D);
            GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR_MIPMAP_LINEAR);
            GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR);
            GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE);
            GLES30.glTexParameteri(GLES30.GL_TEXTURE_2D, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE);
            m.recycle();
            texs.put(id, n[0]);
        });
    }

    /** {"del":[shape and text numbers no longer used],"list":[{p,g,x,f,m,u}]}: what to draw from now on, in this order. */
    void draw(String json) throws Exception {
        JSONObject o = new JSONObject(json);
        JSONArray L = o.getJSONArray("list"), del = o.optJSONArray("del");
        Item[] items = new Item[L.length()];
        for (int i = 0; i < items.length; i++) {
            JSONObject q = L.getJSONObject(i);
            Item t = items[i] = new Item();
            t.prog = q.getInt("p");
            t.geo = q.getInt("g");
            t.tex = q.optInt("x", 0);
            t.flags = q.getInt("f");
            JSONArray m = q.getJSONArray("m");
            for (int k = 0; k < 16; k++) t.m[k] = (float) m.getDouble(k);
            JSONObject u = q.optJSONObject("u");
            int n = u == null ? 0 : u.length(), k = 0;
            t.un = new String[n];
            t.uv = new float[n][];
            if (u != null) for (Iterator<String> it = u.keys(); it.hasNext(); k++) {
                t.un[k] = it.next();
                JSONArray v = u.getJSONArray(t.un[k]);
                t.uv[k] = new float[v.length()];
                for (int j = 0; j < v.length(); j++) t.uv[k][j] = (float) v.getDouble(j);
            }
        }
        int[] gone = new int[del == null ? 0 : del.length()];
        for (int i = 0; i < gone.length; i++) gone[i] = del.getInt(i);
        todo.add(() -> {
            list = items;
            for (int id : gone) {
                Geo g = geos.remove(id);
                if (g != null) GLES30.glDeleteBuffers(1, new int[]{g.buf}, 0);
                Integer t = texs.remove(id);
                if (t != null) GLES30.glDeleteTextures(1, new int[]{t}, 0);
            }
        });
    }

    void anchor(int id, float[] m) { todo.add(() -> { if (eye.ok) eye.anchor(id, m); }); }

    // ---------------------------------------------------------------- drawing thread

    @Override
    public void onSurfaceCreated(GL10 gl, EGLConfig c) {
        // A new start of the graphics: whatever was there is gone, and the page sends its things again (it sees "g" change).
        progs.clear();
        geos.clear();
        texs.clear();
        list = new Item[0];
        gen++;
        rot = -1;
        int[] n = new int[1];
        GLES30.glGenTextures(1, n, 0);
        cam = n[0];
        int T = GLES11Ext.GL_TEXTURE_EXTERNAL_OES;
        GLES30.glBindTexture(T, cam);
        GLES30.glTexParameteri(T, GLES30.GL_TEXTURE_WRAP_S, GLES30.GL_CLAMP_TO_EDGE);
        GLES30.glTexParameteri(T, GLES30.GL_TEXTURE_WRAP_T, GLES30.GL_CLAMP_TO_EDGE);
        GLES30.glTexParameteri(T, GLES30.GL_TEXTURE_MIN_FILTER, GLES30.GL_LINEAR);
        GLES30.glTexParameteri(T, GLES30.GL_TEXTURE_MAG_FILTER, GLES30.GL_LINEAR);
        bg = link("attribute vec2 p; attribute vec2 t; varying vec2 v; void main() { v = t; gl_Position = vec4(p, 0.0, 1.0); }",
                "#extension GL_OES_EGL_image_external : require\nprecision mediump float; uniform samplerExternalOES s; varying vec2 v; void main() { gl_FragColor = vec4(texture2D(s, v).rgb, 1.0); }");
        bgPos = GLES30.glGetAttribLocation(bg, "p");
        bgUv = GLES30.glGetAttribLocation(bg, "t");
        quad.put(ArCoreEye.SCREEN).position(0);
        eye.texture(cam);
    }

    @Override
    public void onSurfaceChanged(GL10 gl, int w, int h) {
        this.w = w;
        this.h = h;
        rot = -1;
        GLES30.glViewport(0, 0, w, h);
    }

    @Override
    public void onDrawFrame(GL10 gl) {
        try {
            int r = display.getRotation();
            if (r != rot) { rot = r; eye.size(r, w, h); }
            for (Runnable q; (q = todo.poll()) != null; ) q.run();
            GLES30.glDepthMask(true);
            GLES30.glColorMask(true, true, true, true);
            GLES30.glClearColor(0, 0, 0, 1);
            GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT | GLES30.GL_DEPTH_BUFFER_BIT);
            if (!eye.next()) return;
            background();
            if (eye.ok) for (Item i : list) item(i);
            say();
            bad = 0;
            if (BuildConfig.DEBUG) shoot();
        } catch (Throwable e) {
            // A single bad picture is passed over; when it goes on like that the view closes and the app goes on without it.
            Log.w("GPPWork", "camera view", e);
            if (++bad == 20) post(() -> owner.arFailed(e));
        }
    }

    void background() {
        GLES30.glDisable(GLES30.GL_DEPTH_TEST);
        GLES30.glDisable(GLES30.GL_BLEND);
        GLES30.glDisable(GLES30.GL_CULL_FACE);
        GLES30.glDepthMask(false);
        GLES30.glUseProgram(bg);
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0);
        GLES30.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, cam);
        quadUv.put(eye.uv).position(0);
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, 0);
        GLES30.glEnableVertexAttribArray(bgPos);
        GLES30.glVertexAttribPointer(bgPos, 2, GLES30.GL_FLOAT, false, 0, quad);
        GLES30.glEnableVertexAttribArray(bgUv);
        GLES30.glVertexAttribPointer(bgUv, 2, GLES30.GL_FLOAT, false, 0, quadUv);
        GLES30.glDrawArrays(GLES30.GL_TRIANGLE_STRIP, 0, 4);
        GLES30.glDisableVertexAttribArray(bgPos);
        GLES30.glDisableVertexAttribArray(bgUv);
        GLES30.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, 0);
    }

    static void able(int what, boolean on) { if (on) GLES30.glEnable(what); else GLES30.glDisable(what); }

    void item(Item t) {
        Prog p = progs.get(t.prog);
        Geo g = geos.get(t.geo);
        if (p == null || g == null) return;
        GLES30.glUseProgram(p.id);
        boolean depth = (t.flags & DEPTH_TEST) != 0, col = (t.flags & COLOR) != 0;
        able(GLES30.GL_DEPTH_TEST, depth);
        GLES30.glDepthFunc(GLES30.GL_LEQUAL);
        GLES30.glDepthMask((t.flags & DEPTH_WRITE) != 0);
        GLES30.glColorMask(col, col, col, col);
        able(GLES30.GL_BLEND, (t.flags & BLEND) != 0);
        GLES30.glBlendFunc(GLES30.GL_ONE, GLES30.GL_ONE_MINUS_SRC_ALPHA);
        able(GLES30.GL_CULL_FACE, (t.flags & (CULL_FRONT | CULL_BACK)) != 0);
        GLES30.glCullFace((t.flags & CULL_FRONT) != 0 ? GLES30.GL_FRONT : GLES30.GL_BACK);
        Matrix.multiplyMM(mv, 0, eye.view, 0, t.m, 0);
        mat(p, "modelMatrix", t.m);
        mat(p, "viewMatrix", eye.view);
        mat(p, "modelViewMatrix", mv);
        mat(p, "projectionMatrix", eye.proj);
        for (int i = 0; i < t.un.length; i++) {
            Integer at = p.at.get(t.un[i]);
            float[] v = t.uv[i];
            if (at == null) continue;
            if (v.length == 1) GLES30.glUniform1f(at, v[0]);
            else if (v.length == 2) GLES30.glUniform2f(at, v[0], v[1]);
            else if (v.length == 3) GLES30.glUniform3f(at, v[0], v[1], v[2]);
            else if (v.length == 4) GLES30.glUniform4f(at, v[0], v[1], v[2], v[3]);
        }
        if (t.tex != 0) {
            Integer x = texs.get(t.tex);
            if (x == null) return;
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, x);
            Integer at = p.at.get("map");
            if (at != null) GLES30.glUniform1i(at, 0);
        }
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, g.buf);
        int[] on = new int[g.names.length];
        for (int i = 0; i < on.length; i++) {
            Integer at = p.in.get(g.names[i]);
            if (at == null) p.in.put(g.names[i], at = GLES30.glGetAttribLocation(p.id, g.names[i]));
            on[i] = at;
            if (on[i] < 0) continue;
            GLES30.glEnableVertexAttribArray(on[i]);
            GLES30.glVertexAttribPointer(on[i], g.size[i], g.type[i] == 1 ? GLES30.GL_UNSIGNED_BYTE : GLES30.GL_FLOAT,
                    g.type[i] == 1, g.stride, g.off[i]);
        }
        GLES30.glDrawArrays(GLES30.GL_TRIANGLES, 0, g.count);
        for (int a : on) if (a >= 0) GLES30.glDisableVertexAttribArray(a);
        GLES30.glBindBuffer(GLES30.GL_ARRAY_BUFFER, 0);
    }

    static void mat(Prog p, String n, float[] m) {
        Integer at = p.at.get(n);
        if (at != null) GLES30.glUniformMatrix4fv(at, 1, false, m, 0);
    }

    /** Tells the page about this picture: the phone's place, what the middle meets, the anchors. */
    void say() {
        StringBuilder s = new StringBuilder(900);
        s.append("{\"i\":").append(++seq).append(",\"g\":").append(gen).append(",\"w\":").append(w).append(",\"h\":").append(h).append(",\"ok\":").append(eye.ok);
        if (eye.ok) {
            nums(s.append(",\"m\":"), eye.pose);
            nums(s.append(",\"p\":"), eye.proj);
            hits.clear();
            eye.hits(hits);
            s.append(",\"hit\":[");
            for (int i = 0; i < hits.size(); i++) { if (i > 0) s.append(','); nums(s, hits.get(i)); }
            s.append("],\"a\":{");
            eye.anchors(s);
            s.append('}');
        }
        frame = s.append('}').toString();
        frameSeq = seq;
    }

    static void nums(StringBuilder s, float[] v) {
        s.append('[');
        for (int i = 0; i < v.length; i++) { if (i > 0) s.append(','); s.append(v[i]); }
        s.append(']');
    }

    static int link(String vs, String fs) {
        int p = GLES30.glCreateProgram();
        for (int k = 0; k < 2; k++) {
            int s = GLES30.glCreateShader(k == 0 ? GLES30.GL_VERTEX_SHADER : GLES30.GL_FRAGMENT_SHADER);
            GLES30.glShaderSource(s, k == 0 ? vs : fs);
            GLES30.glCompileShader(s);
            int[] ok = new int[1];
            GLES30.glGetShaderiv(s, GLES30.GL_COMPILE_STATUS, ok, 0);
            if (ok[0] == 0) throw new IllegalStateException("shader: " + GLES30.glGetShaderInfoLog(s));
            GLES30.glAttachShader(p, s);
            GLES30.glDeleteShader(s);
        }
        GLES30.glLinkProgram(p);
        int[] ok = new int[1];
        GLES30.glGetProgramiv(p, GLES30.GL_LINK_STATUS, ok, 0);
        if (ok[0] == 0) throw new IllegalStateException("program: " + GLES30.glGetProgramInfoLog(p));
        return p;
    }

    /** Test builds only: writes the next picture to a file, because a simulated phone has no screen to look at. */
    volatile java.io.File shot;

    void shoot() {
        java.io.File f = shot;
        if (f == null) return;
        shot = null;
        ByteBuffer b = ByteBuffer.allocateDirect(w * h * 4).order(ByteOrder.nativeOrder());
        GLES30.glReadPixels(0, 0, w, h, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, b);
        Bitmap m = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        m.copyPixelsFromBuffer(b);
        try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) {
            m.compress(Bitmap.CompressFormat.PNG, 100, o);
        } catch (Exception e) { Log.w("GPPWork", "shot", e); }
    }

    /** Smooth edges where the phone can do them, else without. */
    static final class Chooser implements EGLConfigChooser {
        @Override
        public EGLConfig chooseConfig(EGL10 egl, EGLDisplay d) {
            for (int[] k : new int[][]{{24, 4}, {16, 4}, {24, 0}, {16, 0}}) {
                int[] a = {EGL10.EGL_RED_SIZE, 8, EGL10.EGL_GREEN_SIZE, 8, EGL10.EGL_BLUE_SIZE, 8, EGL10.EGL_ALPHA_SIZE, 8,
                        EGL10.EGL_DEPTH_SIZE, k[0], EGL10.EGL_RENDERABLE_TYPE, 0x40 /* OpenGL ES 3 */,
                        EGL10.EGL_SAMPLE_BUFFERS, k[1] > 0 ? 1 : 0, EGL10.EGL_SAMPLES, k[1], EGL10.EGL_NONE};
                EGLConfig[] c = new EGLConfig[1];
                int[] n = new int[1];
                if (egl.eglChooseConfig(d, a, c, 1, n) && n[0] > 0) return c[0];
            }
            throw new IllegalStateException("no OpenGL ES 3");
        }
    }
}
