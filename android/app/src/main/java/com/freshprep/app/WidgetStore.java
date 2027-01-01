package com.freshprep.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;

/**
 * What the widgets share with the app: the data the app last sent, and the taps the app hasn't
 * applied yet. Taps stay queued until the app says it applied them, and count as done here meanwhile.
 *
 * Methods that change the queue are synchronized: taps arrive on the main thread, the app's calls on Capacitor's.
 */
final class WidgetStore {

    static final String MEALS = "meals_by_date_json";
    static final String SHOPPING = "shopping_items_json";
    static final String INVENTORY = "inventory_count";
    static final String STREAK = "streak";

    private static final String PENDING_EATEN = "widget_pending_eaten";        // {scheduledId: tapped at, epoch ms}
    private static final String SHOPPING_CHANGES = "widget_shopping_changes";  // {item key: checked}

    private WidgetStore() {}

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("freshprep_widget", Context.MODE_PRIVATE);
    }

    static synchronized JSONObject pendingEaten(Context ctx) {
        String json = prefs(ctx).getString(PENDING_EATEN, "{}");
        if (json.startsWith("[")) {
            // Marks queued by the previous version of the widget: ids only, no time.
            JSONObject converted = new JSONObject();
            try {
                JSONArray ids = new JSONArray(json);
                for (int i = 0; i < ids.length(); i++) converted.put(ids.getString(i), System.currentTimeMillis());
            } catch (JSONException ignored) {}
            return converted;
        }
        return parse(json);
    }

    static synchronized JSONObject shoppingChanges(Context ctx) {
        return parse(prefs(ctx).getString(SHOPPING_CHANGES, "{}"));
    }

    /** False if it was marked already. */
    static synchronized boolean markEaten(Context ctx, String scheduledId, long at) {
        JSONObject pending = pendingEaten(ctx);
        if (pending.has(scheduledId)) return false;
        put(pending, scheduledId, at);
        save(ctx, PENDING_EATEN, pending);
        return true;
    }

    static synchronized void setChecked(Context ctx, String itemKey, boolean checked) {
        JSONObject changes = shoppingChanges(ctx);
        put(changes, itemKey, checked);
        save(ctx, SHOPPING_CHANGES, changes);
    }

    /** Drops what the app applied. Anything tapped since then stays queued. */
    static synchronized void clearApplied(Context ctx, JSONArray eatenIds, JSONObject shopping) {
        JSONObject pending = pendingEaten(ctx);
        for (int i = 0; i < eatenIds.length(); i++) pending.remove(eatenIds.optString(i));
        save(ctx, PENDING_EATEN, pending);

        JSONObject changes = shoppingChanges(ctx);
        for (Iterator<String> it = shopping.keys(); it.hasNext(); ) {
            String key = it.next();
            if (changes.has(key) && changes.optBoolean(key) == shopping.optBoolean(key)) changes.remove(key);
        }
        save(ctx, SHOPPING_CHANGES, changes);
    }

    private static JSONObject parse(String json) {
        try {
            return new JSONObject(json);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static void put(JSONObject obj, String key, Object value) {
        try {
            obj.put(key, value);
        } catch (JSONException ignored) {}
    }

    // commit, not apply: the process can be stopped right after a tap
    private static void save(Context ctx, String key, JSONObject value) {
        prefs(ctx).edit().putString(key, value.toString()).commit();
    }
}
