package com.freshprep.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class GlanceWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        updateAll(ctx);
    }

    static void updateAll(Context ctx) {
        SharedPreferences prefs = WidgetStore.prefs(ctx);
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_glance);
        views.setTextViewText(R.id.glance_inventory_count, String.valueOf(prefs.getInt(WidgetStore.INVENTORY, 0)));
        views.setTextViewText(R.id.glance_streak, String.valueOf(prefs.getInt(WidgetStore.STREAK, 0)));
        views.setOnClickPendingIntent(android.R.id.background, WidgetViews.openApp(ctx));
        for (int id : WidgetViews.ids(ctx, GlanceWidgetProvider.class)) {
            AppWidgetManager.getInstance(ctx).updateAppWidget(id, views);
        }
    }
}
