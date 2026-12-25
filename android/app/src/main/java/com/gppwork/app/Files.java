package com.gppwork.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Hands files from the app's own "out" folder to other apps (WhatsApp, a PDF viewer, the
 * camera, the installer). It is not exported: another app can read one file only while this
 * app has passed it that file's address with a read grant.
 */
public class Files extends ContentProvider {
    static final String AUTH = BuildConfig.APPLICATION_ID + ".files";

    static File dir(Context c) {
        File d = new File(c.getCacheDir(), "out");
        d.mkdirs();
        return d;
    }

    static Uri uri(File f) {
        return new Uri.Builder().scheme("content").authority(AUTH).appendPath(f.getName()).build();
    }

    File file(Uri u) throws FileNotFoundException {
        String n = u.getLastPathSegment();
        if (n == null || n.contains("/") || n.contains("\\") || n.startsWith(".")) throw new FileNotFoundException();
        return new File(dir(getContext()), n);
    }

    @Override public boolean onCreate() { return true; }

    @Override
    public String getType(Uri u) {
        String n = String.valueOf(u.getLastPathSegment()).toLowerCase();
        if (n.endsWith(".apk")) return "application/vnd.android.package-archive";
        int dot = n.lastIndexOf('.');
        String t = dot < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(n.substring(dot + 1));
        return t == null ? "application/octet-stream" : t;
    }

    @Override
    public Cursor query(Uri u, String[] cols, String sel, String[] args, String sort) {
        if (cols == null) cols = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor c = new MatrixCursor(cols, 1);
        try {
            File f = file(u);
            Object[] row = new Object[cols.length];
            for (int i = 0; i < cols.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) row[i] = f.getName();
                else if (OpenableColumns.SIZE.equals(cols[i])) row[i] = f.length();
            }
            c.addRow(row);
        } catch (FileNotFoundException ignored) { }
        return c;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        File f = file(u);
        boolean write = mode != null && mode.contains("w");
        if (!write && !f.exists()) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f, write
                ? ParcelFileDescriptor.MODE_WRITE_ONLY | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE
                : ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
