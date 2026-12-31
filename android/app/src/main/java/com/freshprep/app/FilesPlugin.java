package com.freshprep.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Saves a file where the person picks. The page can't do that by itself in the Android app. */
@CapacitorPlugin(name = "FreshPrepFiles")
public class FilesPlugin extends Plugin {

    /** Asks where to save {name, text}. Answers {saved: false} when the person backs out. */
    @PluginMethod
    public void save(PluginCall call) {
        Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "freshprep.json"));
        startActivityForResult(call, pick, "picked");
    }

    /**
     * While the file picker is open, Capacitor would keep the whole call, text included, in the
     * activity's saved state. Android closes an app whose saved state is about 1 MB or more, so a
     * long history couldn't be saved. Nothing is kept: if Android ends the app meanwhile, save again.
     */
    @Override
    protected Bundle saveInstanceState() {
        return null;
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri to = result.getData() == null ? null : result.getData().getData();
        JSObject answer = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || to == null) {
            call.resolve(answer.put("saved", false));
            return;
        }
        // "wt" also empties a file that's being replaced.
        try (OutputStream out = getContext().getContentResolver().openOutputStream(to, "wt")) {
            if (out == null) throw new IOException("Can't open the file");
            out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException e) {
            call.reject("Couldn't save the file");
            return;
        }
        call.resolve(answer.put("saved", true));
    }
}
