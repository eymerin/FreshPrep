package com.freshprep.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

import androidx.core.util.SizeFCompat;
import androidx.core.widget.AppWidgetManagerCompat;
import androidx.core.widget.RemoteViewsCompat;

import java.util.Arrays;
import java.util.List;

/** The layout the list widgets share: one line when short, otherwise a header over a list. */
final class WidgetViews {

    private static final float NARROW = 110, WIDE = 200;  // dp; under WIDE, secondary text is dropped
    private static final float SHORT = 40, FULL = 100;    // dp; under FULL, there's room for one line only

    private static final List<SizeFCompat> SIZES = Arrays.asList(
            new SizeFCompat(NARROW, SHORT), new SizeFCompat(WIDE, SHORT),
            new SizeFCompat(NARROW, FULL), new SizeFCompat(WIDE, FULL));

    /** What a widget shows, worked out once and drawn at each size. */
    static class Content {
        int layout;             // the full size's layout
        String line;            // short size
        String lineDetail = "";
        String count = "";      // header, right side
        String message;         // instead of the list, when set
        PendingIntent rowClick;

        int rowCount() { return 0; }
        RemoteViews row(int position, boolean wide) { throw new IndexOutOfBoundsException(); }
    }

    private WidgetViews() {}

    static void update(Context ctx, AppWidgetManager mgr, int id, Content content) {
        AppWidgetManagerCompat.updateAppWidget(mgr, id, SIZES, size -> {
            boolean wide = size.getWidth() >= WIDE;
            return size.getHeight() >= FULL ? full(ctx, id, content, wide) : line(ctx, content, wide);
        });
    }

    private static RemoteViews line(Context ctx, Content c, boolean wide) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_short);
        views.setTextViewText(R.id.widget_line, c.line);
        setDetail(views, R.id.widget_line_detail, c.lineDetail, wide);
        views.setOnClickPendingIntent(android.R.id.background, openApp(ctx));
        return views;
    }

    private static RemoteViews full(Context ctx, int id, Content c, boolean wide) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), c.layout);
        // Narrow: the title makes way for the count, unless there is no count to show.
        views.setViewVisibility(R.id.widget_title, wide || c.count.isEmpty() ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.widget_count, c.count);
        views.setOnClickPendingIntent(android.R.id.background, openApp(ctx));

        boolean list = c.message == null;
        views.setViewVisibility(R.id.widget_list, list ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_message, list ? View.GONE : View.VISIBLE);
        if (!list) {
            views.setTextViewText(R.id.widget_message, c.message);
            return views;
        }

        RemoteViewsCompat.RemoteCollectionItems.Builder items =
                new RemoteViewsCompat.RemoteCollectionItems.Builder()
                        .setHasStableIds(true)
                        .setViewTypeCount(3);  // widget_row, widget_row_done and widget_section
        for (int i = 0; i < c.rowCount(); i++) items.addItem(i, c.row(i, wide));
        RemoteViewsCompat.setRemoteAdapter(ctx, views, id, R.id.widget_list, items.build());
        views.setPendingIntentTemplate(R.id.widget_list, c.rowClick);
        return views;
    }

    /** Done rows have their own layout, so their colors follow light and dark on every Android version. */
    static RemoteViews row(Context ctx, boolean done, String name, String detail, boolean wide) {
        RemoteViews row = new RemoteViews(ctx.getPackageName(), done ? R.layout.widget_row_done : R.layout.widget_row);
        row.setTextViewText(R.id.row_name, name);
        setDetail(row, R.id.row_detail, detail, wide);
        return row;
    }

    /** A small heading between rows. Tapping it does nothing. */
    static RemoteViews section(Context ctx, String title) {
        RemoteViews row = new RemoteViews(ctx.getPackageName(), R.layout.widget_section);
        row.setTextViewText(R.id.section_title, title);
        return row;
    }

    private static void setDetail(RemoteViews views, int viewId, String text, boolean wide) {
        views.setTextViewText(viewId, text);
        views.setViewVisibility(viewId, wide && !text.isEmpty() ? View.VISIBLE : View.GONE);
    }

    static Intent openAppIntent(Context ctx) {
        return new Intent(ctx, MainActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    static PendingIntent openApp(Context ctx) {
        return PendingIntent.getActivity(ctx, 0, openAppIntent(ctx),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Flags for a list's click template, which each row adds its extras to. */
    static int templateFlags() {
        return PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
    }

    static int[] ids(Context ctx, Class<?> provider) {
        return AppWidgetManager.getInstance(ctx).getAppWidgetIds(new ComponentName(ctx, provider));
    }
}
