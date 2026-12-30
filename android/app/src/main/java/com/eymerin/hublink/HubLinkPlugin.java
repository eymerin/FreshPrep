package com.eymerin.hublink;

import android.content.Context;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Asks the Hub app on this phone for this app's single-use connection code, so nobody has to sign in
 * twice. Copied from hub/packages/android: change it there. The app also needs, in its manifest:
 * &lt;queries&gt;&lt;package android:name="com.eymerin.hub" /&gt;&lt;/queries&gt;
 */
@CapacitorPlugin(name = "HubLink")
public class HubLinkPlugin extends Plugin {
    private static final String HUB = "com.eymerin.hub";
    private static final String AUTHORITY = "com.eymerin.hub.connect";

    @PluginMethod
    public void claim(PluginCall call) {
        ask(call, "claim");
    }

    @PluginMethod
    public void done(PluginCall call) {
        ask(call, "done");
    }

    private void ask(PluginCall call, String method) {
        new Thread(() -> { // the Hub may have to start first
            Bundle answer = ask(getContext(), method);
            String code = answer == null ? null : answer.getString("code");
            JSObject out = new JSObject();
            if (code != null) out.put("code", code);
            call.resolve(out);
        }).start();
    }

    /** Null when there's no Hub, or something else is using its name. */
    private static Bundle ask(Context ctx, String method) {
        if (Build.VERSION.SDK_INT < 28) return null; // the Hub can't check who is asking
        try {
            PackageManager pm = ctx.getPackageManager();
            ProviderInfo info = pm.resolveContentProvider(AUTHORITY, 0);
            // Same signer as this app, so another app can't pose as the Hub.
            if (info == null || !HUB.equals(info.packageName) || pm.checkSignatures(ctx.getPackageName(), HUB) != PackageManager.SIGNATURE_MATCH) return null;
            return ctx.getContentResolver().call(Uri.parse("content://" + AUTHORITY), method, null, null);
        } catch (Exception e) {
            return null;
        }
    }
}
