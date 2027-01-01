package com.eymerin.hublink;

import android.content.Context;
import android.content.Intent;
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
 * twice, and passes on which workout, meal or routine the Hub opened this app for. Copied from hub/packages/android: change it there. The app also needs, in its manifest:
 * &lt;queries&gt;&lt;package android:name="com.eymerin.hub" /&gt;&lt;/queries&gt;
 */
@CapacitorPlugin(name = "HubLink")
public class HubLinkPlugin extends Plugin {
    private static final String HUB = "com.eymerin.hub";
    private static final String AUTHORITY = "com.eymerin.hub.connect";

    /** What the Hub's row was: "item:workout:Push day" (SuiteInstaller.java there). Any app can send one, so it may only choose a page. */
    private static final String ITEM = "com.eymerin.hub.ITEM";
    private static final String ITEM_AT = "com.eymerin.hub.ITEM_AT";
    private static final int ITEM_MAX = 300;
    private static final long ITEM_FRESH_MS = 30_000;
    private String item;

    /** Every way the app is opened comes through here: Capacitor also passes on the intent that started it. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        item = null; // an earlier tap nobody asked about
        if (intent == null) return;
        try {
            String sent = intent.getStringExtra(ITEM);
            // Back from Recents after Android closed the app, it starts with its last intent again. That tap is over.
            boolean now = Math.abs(System.currentTimeMillis() - intent.getLongExtra(ITEM_AT, 0)) < ITEM_FRESH_MS;
            if (sent != null && now && sent.length() <= ITEM_MAX) item = sent;
        } catch (RuntimeException e) {
            // Extras from another app that this one can't read.
        }
        if (item != null) bridge.triggerWindowJSEvent("hubitem");
    }

    /** Which item the Hub opened this app for, told once. */
    @PluginMethod
    public void opened(PluginCall call) {
        JSObject out = new JSObject();
        if (item != null) out.put("item", item);
        item = null;
        call.resolve(out);
    }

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
            // Its current signer, not checkSignatures: that also accepts the test key both were once signed with.
            byte[] mine = pm.getPackageInfo(ctx.getPackageName(), PackageManager.GET_SIGNING_CERTIFICATES).signingInfo.getApkContentsSigners()[0].toByteArray();
            if (info == null || !HUB.equals(info.packageName) || !pm.hasSigningCertificate(HUB, mine, PackageManager.CERT_INPUT_RAW_X509)) return null;
            return ctx.getContentResolver().call(Uri.parse("content://" + AUTHORITY), method, null, null);
        } catch (Exception e) {
            return null;
        }
    }
}
