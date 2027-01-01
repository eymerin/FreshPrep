package com.eymerin.hublink;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * What's waiting for the Hub, where the app can reach it with its page closed. Copied from
 * hub/packages/android: change it there. HubSendPlugin.java says how it's used.
 *
 * It's empty unless the app is sharing with the Hub, and emptied when that stops. Like the sign-in, it
 * must be left out of phone backups: hub_queue.xml in the app's backup rules.
 */
final class HubQueue implements HubSender.Waiting {
    private static final String CONFIG = "config";
    private static final String TAPS = "taps";
    /** From the page, which has its own copy. Each is its time, a space and the event, so they sort by age. */
    private static final String PAGE = "page:";
    /** Made here from a tap. Kept until they're sent, even when the page sends its list again. */
    private static final String TAP = "tap:";

    private final SharedPreferences prefs;

    HubQueue(Context ctx) {
        prefs = ctx.getSharedPreferences("hub_queue", Context.MODE_PRIVATE);
    }

    /** Sharing is on, and this is everything the page has waiting. */
    void start(JSONObject config, JSONArray events, JSONObject taps) throws JSONException {
        synchronized (HubQueue.class) {
            SharedPreferences.Editor edit = prefs.edit().putString(CONFIG, config.toString());
            for (String k : prefs.getAll().keySet()) if (k.startsWith(PAGE)) edit.remove(k);
            put(edit, PAGE, events);
            if (taps != null) edit.putString(TAPS, taps.toString());
            edit.commit();
        }
    }

    void add(JSONArray events) throws JSONException {
        synchronized (HubQueue.class) {
            if (!prefs.contains(CONFIG)) return;
            SharedPreferences.Editor edit = prefs.edit();
            put(edit, PAGE, events);
            edit.commit();
        }
    }

    /** What a tap on each thing in the widget should send (HubTaps.java). */
    void saveTaps(JSONObject taps) {
        synchronized (HubQueue.class) {
            if (prefs.contains(CONFIG)) prefs.edit().putString(TAPS, taps.toString()).commit();
        }
    }

    /** False when there's nothing to send for it: not sharing, or the app will say it itself. */
    boolean tapped(String key, long at) {
        synchronized (HubQueue.class) {
            String saved = prefs.getString(TAPS, null);
            if (saved == null) return false;
            try {
                JSONObject all = new JSONObject(saved);
                JSONArray events = HubTaps.events(all, key, at);
                if (events.length() == 0) return false;
                SharedPreferences.Editor edit = prefs.edit().putString(TAPS, all.toString());
                put(edit, TAP, events);
                return edit.commit();
            } catch (JSONException e) {
                return false;
            }
        }
    }

    private static void put(SharedPreferences.Editor edit, String from, JSONArray events) throws JSONException {
        for (int i = 0; i < events.length(); i++) {
            JSONObject e = events.getJSONObject(i);
            edit.putString(from + e.getString("id"), e.getString("occurredAt") + " " + e);
        }
    }

    boolean isEmpty() {
        for (String k : prefs.getAll().keySet()) if (k.startsWith(PAGE) || k.startsWith(TAP)) return false;
        return true;
    }

    @Override
    public JSONObject config() {
        String saved = prefs.getString(CONFIG, null);
        try {
            return saved == null ? null : new JSONObject(saved);
        } catch (JSONException e) {
            return null;
        }
    }

    @Override
    public List<JSONObject> next(int max) {
        List<String> all = new ArrayList<>();
        for (String k : prefs.getAll().keySet()) {
            String saved = k.startsWith(PAGE) || k.startsWith(TAP) ? prefs.getString(k, null) : null;
            if (saved != null) all.add(saved);
        }
        Collections.sort(all);
        List<JSONObject> out = new ArrayList<>();
        for (String saved : all.subList(0, Math.min(max, all.size()))) {
            try {
                out.add(new JSONObject(saved.substring(saved.indexOf(' ') + 1)));
            } catch (JSONException e) {
                // Written whole or not at all, so this doesn't happen.
            }
        }
        return out;
    }

    @Override
    public void sent(List<String> ids) {
        synchronized (HubQueue.class) {
            SharedPreferences.Editor edit = prefs.edit();
            for (String id : ids) edit.remove(PAGE + id).remove(TAP + id);
            edit.commit();
        }
    }

    /** Sharing stopped: forget all of it. */
    @Override
    public void stop() {
        synchronized (HubQueue.class) {
            prefs.edit().clear().commit();
        }
    }
}
