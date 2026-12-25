package com.gppwork.app;

import android.app.Activity;

import java.util.ArrayList;

/**
 * What the site camera view needs from the phone: the camera picture and the phone's own place.
 * ArCoreEye is the real one. Test builds have a made-up one (src/debug), because a simulated
 * phone has no camera and no Google Play Services for AR.
 *
 * World: metres, y up, as in WebXR. Matrices are column by column, as OpenGL takes them.
 */
abstract class ArEye {
    /** Is the phone's place known in this picture? If not, only the camera picture is shown. */
    boolean ok;
    /** The place of the camera, turned as the screen is held, its inverse, and the projection. */
    final float[] pose = new float[16], view = new float[16], proj = new float[16];
    /** Where the four corners of the screen lie in the camera picture. */
    final float[] uv = new float[8];

    // Called from the main thread
    abstract void open(Activity a) throws Exception;
    abstract void resume() throws Exception;
    abstract void pause();
    abstract void close();

    // Called from the drawing thread
    abstract void texture(int tex);
    abstract void size(int rotation, int w, int h);
    /** The next camera picture. False while there is none yet. */
    abstract boolean next() throws Exception;
    /** What the middle of the picture meets, nearest first: a matrix with its y axis pointing away from the surface. */
    abstract void hits(ArrayList<float[]> out);
    /** Keeps an eye on a place, so that it stays put when the phone corrects its own position. */
    abstract void anchor(int id, float[] m);
    /** Adds the present place of every anchor as "id":[x,y,z], separated by commas. */
    abstract void anchors(StringBuilder out);
}
