package com.jevon.pocket8;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Log;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * pocket8:// links and cart files both arrive as the data of an intent, which
 * Capacitor's App plugin passes on (src/composables/useIncomingLinks.js).
 */
public class MainActivity extends BridgeActivity {

    private static final String TAG = "Pocket8";
    // far more than any cart or zip of carts
    private static final long MAX_SIZE = 64L * 1024 * 1024;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // both have to happen before Capacitor starts
        registerPlugin(PermissionPlugin.class);
        takeOverFile(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        takeOverFile(intent);
        setIntent(intent);
        super.onNewIntent(intent);
    }

    /**
     * Files of other apps, like a frontend that starts a game, can only be read
     * by this activity. So the web view gets a copy.
     */
    private void takeOverFile(Intent intent) {
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null) return;
        boolean isContent = "content".equals(uri.getScheme());
        if (!isContent && !"file".equals(uri.getScheme())) return;

        File folder = new File(getCacheDir(), "received");
        File copy = new File(folder, nameOf(uri));
        // already done, the activity was only created again
        if (!isContent && copy.equals(new File(String.valueOf(uri.getPath())))) return;
        // only our own copy may be read later
        intent.setData(null);
        try {
            // only the last one is needed
            File[] old = folder.listFiles();
            if (old != null) for (File file : old) file.delete();
            folder.mkdirs();
            try (InputStream in = getContentResolver().openInputStream(uri);
                 OutputStream out = new FileOutputStream(copy)) {
                if (in == null) return;
                byte[] buffer = new byte[65536];
                long size = 0;
                for (int count; (count = in.read(buffer)) > 0; ) {
                    size += count;
                    if (size > MAX_SIZE) throw new java.io.IOException("too large");
                    out.write(buffer, 0, count);
                }
            }
            intent.setAction(Intent.ACTION_VIEW);
            intent.setData(Uri.fromFile(copy));
        } catch (Exception e) {
            Log.w(TAG, "Could not read the received file", e);
        }
    }

    /** The name another app gives, reduced to a plain file name. */
    private String nameOf(Uri uri) {
        String name = null;
        if ("content".equals(uri.getScheme())) {
            String[] columns = { OpenableColumns.DISPLAY_NAME };
            try (Cursor cursor = getContentResolver().query(uri, columns, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) name = cursor.getString(0);
            } catch (Exception e) {
                Log.w(TAG, "The received file has no name", e);
            }
        }
        if (name == null) name = uri.getLastPathSegment();
        name = name == null ? "" : name.substring(name.lastIndexOf('/') + 1).replace("..", "");
        return name.isEmpty() ? "cart.p8.png" : name;
    }
}
