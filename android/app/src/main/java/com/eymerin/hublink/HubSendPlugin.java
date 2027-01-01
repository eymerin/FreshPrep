package com.eymerin.hublink;

import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.List;

/**
 * Lets the app send to the Hub with its page closed. Copied from hub/packages/android: change it there.
 * client.ts is the other half:
 *
 *   the page's outbox changes  → the same change here (HubQueue)
 *   something is waiting       → a job that runs once there's a network (HubSendJob)
 *   a tap on a widget          → its events are made here, with the ids the page will give them (HubTaps)
 *   the sign-in needs renewing → here, for the page too, so it's never done twice at once (HubSender)
 *   disconnected               → all of it is deleted and the job taken back
 */
@CapacitorPlugin(name = "HubSend")
public class HubSendPlugin extends Plugin {

    /** {config, events, taps}: sharing is on, and this is everything that's waiting. */
    @PluginMethod
    public void start(PluginCall call) {
        JSObject config = call.getObject("config");
        // Older phones have no vault, so the sign-in is where only the page can read it.
        if (config == null || Build.VERSION.SDK_INT < 23) {
            call.resolve();
            return;
        }
        try {
            new HubQueue(getContext()).start(config, call.getArray("events", new JSArray()), call.getObject("taps"));
            HubSendJob.plan(getContext(), HubSendJob.APP_FIRST_MS);
            call.resolve();
        } catch (JSONException e) {
            call.reject("Couldn't keep what's waiting", e);
        }
    }

    @PluginMethod
    public void added(PluginCall call) {
        try {
            new HubQueue(getContext()).add(call.getArray("events", new JSArray()));
            HubSendJob.plan(getContext(), HubSendJob.APP_FIRST_MS);
            call.resolve();
        } catch (JSONException e) {
            call.reject("Couldn't keep what's waiting", e);
        }
    }

    /** The page sent these. */
    @PluginMethod
    public void sent(PluginCall call) {
        List<String> ids = new ArrayList<>();
        JSArray all = call.getArray("ids", new JSArray());
        for (int i = 0; i < all.length(); i++) ids.add(all.optString(i));
        HubQueue queue = new HubQueue(getContext());
        queue.sent(ids);
        HubSendJob.plan(getContext(), HubSendJob.APP_FIRST_MS);
        // So the Hub's widgets show it now, not at their next update.
        if (queue.isEmpty()) new Thread(() -> HubLinkPlugin.ask(getContext(), "sent")).start();
        call.resolve();
    }

    @PluginMethod
    public void taps(PluginCall call) {
        new HubQueue(getContext()).saveTaps(call.getObject("taps", new JSObject()));
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        new HubQueue(getContext()).stop();
        HubSendJob.plan(getContext(), 0);
        call.resolve();
    }

    /**
     * {config, spent} → {status, session}. Renews the sign-in that has this renewal key, unless that was
     * done already. Answers {} when there's no sign-in in the vault: the page then does it itself.
     */
    @PluginMethod
    public void renew(PluginCall call) {
        JSObject config = call.getObject("config");
        String spent = call.getString("spent");
        new Thread(() -> {
            JSObject out = new JSObject();
            try {
                if (Build.VERSION.SDK_INT >= 23 && config != null && spent != null && new HubVaultPlugin.Vault(getContext()).get(config.getString("session")) != null) {
                    HubSender.Renewed r = HubSendJob.sender(getContext()).renew(config, spent);
                    out.put("status", r.status);
                    if (r.session != null) out.put("session", r.session.toString());
                }
            } catch (JSONException | RuntimeException e) {
                out = new JSObject();
            }
            call.resolve(out);
        }).start();
    }
}
