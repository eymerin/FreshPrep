package com.freshprep.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The shopping list for the current plan, by store section. Tapping a row checks it off. */
public class ShoppingWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        updateAll(ctx);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle options) {
        WidgetViews.update(ctx, mgr, id, new Shopping(ctx));
    }

    static void updateAll(Context ctx) {
        int[] ids = WidgetViews.ids(ctx, ShoppingWidgetProvider.class);
        if (ids.length == 0) return;
        Shopping content = new Shopping(ctx);
        for (int id : ids) WidgetViews.update(ctx, AppWidgetManager.getInstance(ctx), id, content);
    }

    private static final class Shopping extends WidgetViews.Content {
        private final Context ctx;
        private final JSONObject changes;
        private JSONArray items = new JSONArray();

        Shopping(Context ctx) {
            this.ctx = ctx;
            this.changes = WidgetStore.shoppingChanges(ctx);
            layout = R.layout.widget_shopping;
            try {
                items = new JSONArray(WidgetStore.prefs(ctx).getString(WidgetStore.SHOPPING, "[]"));
            } catch (JSONException ignored) {}

            if (items.length() == 0) {
                message = ctx.getString(R.string.widget_shopping_empty);
                line = ctx.getString(R.string.widget_shopping_empty_short);
                return;
            }
            int left = 0;
            for (int i = 0; i < items.length(); i++) if (!heading(item(i)) && !checked(item(i))) left++;
            count = left == 0 ? ctx.getString(R.string.widget_shopping_done) : ctx.getString(R.string.widget_left, left);
            line = left == 0 ? count : ctx.getString(R.string.widget_left_to_buy, left);

            rowClick = PendingIntent.getBroadcast(ctx, 0,
                    new Intent(ctx, WidgetActionReceiver.class).setAction(WidgetActionReceiver.ACTION_TOGGLE_SHOP),
                    WidgetViews.templateFlags());
        }

        private JSONObject item(int i) {
            JSONObject item = items.optJSONObject(i);
            return item == null ? new JSONObject() : item;
        }

        private boolean heading(JSONObject item) { return item.optBoolean("heading"); }

        private boolean checked(JSONObject item) {
            return changes.optBoolean(item.optString("key"), item.optBoolean("grabbed"));
        }

        @Override
        int rowCount() { return items.length(); }

        @Override
        RemoteViews row(int position, boolean wide) {
            JSONObject item = item(position);
            if (heading(item)) return WidgetViews.section(ctx, item.optString("name"));
            boolean checked = checked(item);
            RemoteViews row = WidgetViews.row(ctx, checked, item.optString("name"), item.optString("quantity"), wide);
            row.setContentDescription(R.id.row_check,
                    ctx.getString(checked ? R.string.widget_checked : R.string.widget_not_checked));
            row.setOnClickFillInIntent(R.id.widget_row, new Intent()
                    .putExtra(WidgetActionReceiver.EXTRA_ITEM_KEY, item.optString("key"))
                    .putExtra(WidgetActionReceiver.EXTRA_CHECKED, !checked));
            return row;
        }
    }
}
