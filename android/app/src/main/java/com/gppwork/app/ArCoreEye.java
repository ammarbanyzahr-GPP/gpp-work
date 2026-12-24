package com.gppwork.app;

import android.app.Activity;

import com.google.ar.core.Anchor;
import com.google.ar.core.Camera;
import com.google.ar.core.Config;
import com.google.ar.core.Coordinates2d;
import com.google.ar.core.Frame;
import com.google.ar.core.HitResult;
import com.google.ar.core.Plane;
import com.google.ar.core.Point;
import com.google.ar.core.Pose;
import com.google.ar.core.Session;
import com.google.ar.core.Trackable;
import com.google.ar.core.TrackingState;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/** Camera picture and place from ARCore (Google Play Services for AR). Nothing is recorded or sent. */
final class ArCoreEye extends ArEye {
    static final float[] SCREEN = {-1, -1, 1, -1, -1, 1, 1, 1};
    static final int MAX_ANCHORS = 12;

    Session session;
    Frame frame;
    boolean uvSet;
    float w, h;
    final LinkedHashMap<Integer, Anchor> anchors = new LinkedHashMap<>();

    @Override
    void open(Activity a) throws Exception {
        session = new Session(a);
        Config c = new Config(session);
        c.setPlaneFindingMode(Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL);
        c.setLightEstimationMode(Config.LightEstimationMode.DISABLED);
        c.setUpdateMode(Config.UpdateMode.BLOCKING); // one drawing per camera picture
        session.configure(c);
    }

    @Override
    void resume() throws Exception { session.resume(); }

    @Override
    void pause() { session.pause(); }

    @Override
    void close() {
        anchors.clear();
        session.close();
    }

    @Override
    void texture(int tex) { session.setCameraTextureName(tex); }

    @Override
    void size(int rotation, int w, int h) {
        this.w = w;
        this.h = h;
        session.setDisplayGeometry(rotation, w, h);
        uvSet = false;
    }

    @Override
    boolean next() throws Exception {
        frame = session.update();
        if (frame.getTimestamp() == 0) { ok = false; return false; }
        if (!uvSet || frame.hasDisplayGeometryChanged()) {
            frame.transformCoordinates2d(Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES, SCREEN,
                    Coordinates2d.TEXTURE_NORMALIZED, uv);
            uvSet = true;
        }
        Camera c = frame.getCamera();
        ok = c.getTrackingState() == TrackingState.TRACKING;
        if (ok) {
            c.getDisplayOrientedPose().toMatrix(pose, 0);
            c.getViewMatrix(view, 0);
            c.getProjectionMatrix(proj, 0, ArView.NEAR, ArView.FAR);
        }
        return true;
    }

    @Override
    void hits(ArrayList<float[]> out) {
        for (HitResult r : frame.hitTest(w / 2, h / 2)) {
            Trackable t = r.getTrackable();
            // Only on the part of a surface the phone has seen, and single points only where their surface is known.
            if (t instanceof Plane) { if (!((Plane) t).isPoseInPolygon(r.getHitPose())) continue; }
            else if (!(t instanceof Point) || ((Point) t).getOrientationMode() != Point.OrientationMode.ESTIMATED_SURFACE_NORMAL) continue;
            float[] m = new float[16];
            r.getHitPose().toMatrix(m, 0);
            out.add(m);
            if (out.size() == 4) return;
        }
    }

    @Override
    void anchor(int id, float[] m) {
        Pose p = Pose.makeTranslation(m[12], m[13], m[14]);
        Anchor a = null;
        // On the surface it was taken from, when that surface is still in the middle of the picture; else in the open.
        for (HitResult r : frame.hitTest(w / 2, h / 2)) {
            float[] q = r.getHitPose().getTranslation();
            Trackable t = r.getTrackable();
            if (t instanceof Plane && ((Plane) t).isPoseInPolygon(r.getHitPose()) && Math.abs(q[1] - m[13]) < 0.05f) {
                a = t.createAnchor(p);
                break;
            }
        }
        if (a == null) a = session.createAnchor(p);
        anchors.put(id, a);
        if (anchors.size() > MAX_ANCHORS) {
            Integer first = anchors.keySet().iterator().next();
            anchors.remove(first).detach();
        }
    }

    @Override
    void anchors(StringBuilder out) {
        boolean first = true;
        for (Map.Entry<Integer, Anchor> e : anchors.entrySet()) {
            if (e.getValue().getTrackingState() != TrackingState.TRACKING) continue;
            Pose p = e.getValue().getPose();
            if (!first) out.append(',');
            first = false;
            out.append('"').append(e.getKey()).append("\":[").append(p.tx()).append(',').append(p.ty()).append(',').append(p.tz()).append(']');
        }
    }
}
