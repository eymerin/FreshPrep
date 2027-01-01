package com.freshprep.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

/** Today's planned meals, with a circle to mark each one eaten. */
public class TodayWidgetProvider extends AppWidgetProvider {

    private static final String ACTION_NEW_DAY = "com.freshprep.app.ACTION_NEW_DAY";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        String action = intent.getAction();
        if (ACTION_NEW_DAY.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            updateAll(ctx);
        }
    }

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        updateAll(ctx);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager mgr, int id, Bundle options) {
        WidgetViews.update(ctx, mgr, id, content(ctx));
    }

    @Override
    public void onDisabled(Context ctx) {
        alarms(ctx).cancel(newDayIntent(ctx));
    }

    static void updateAll(Context ctx) {
        int[] ids = WidgetViews.ids(ctx, TodayWidgetProvider.class);
        if (ids.length == 0) return;
        WidgetViews.Content content = content(ctx);
        for (int id : ids) WidgetViews.update(ctx, AppWidgetManager.getInstance(ctx), id, content);
        scheduleNewDay(ctx);
    }

    private static WidgetViews.Content content(Context ctx) {
        JSONArray meals;
        try {
            String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
            meals = new JSONObject(WidgetStore.prefs(ctx).getString(WidgetStore.MEALS, "{}")).optJSONArray(today);
        } catch (JSONException e) {
            return message(ctx, R.string.widget_meals_error, R.string.widget_open_app);
        }
        // No entry for today means the app hasn't sent this day yet; an empty one means nothing is planned.
        if (meals == null) return message(ctx, R.string.widget_meals_no_data, R.string.widget_open_app);
        if (meals.length() == 0) return message(ctx, R.string.widget_meals_none, R.string.widget_meals_none_short);
        return new Meals(ctx, meals);
    }

    private static WidgetViews.Content message(Context ctx, int message, int line) {
        WidgetViews.Content c = new WidgetViews.Content();
        c.layout = R.layout.widget_today;
        c.message = ctx.getString(message);
        c.line = ctx.getString(line);
        return c;
    }

    private static final class Meals extends WidgetViews.Content {
        private final Context ctx;
        private final JSONArray meals;
        private final JSONObject pending;

        Meals(Context ctx, JSONArray meals) {
            this.ctx = ctx;
            this.meals = meals;
            this.pending = WidgetStore.pendingEaten(ctx);
            layout = R.layout.widget_today;

            JSONObject next = null;
            int left = 0;
            for (int i = 0; i < meals.length(); i++) {
                if (eaten(meal(i))) continue;
                if (next == null) next = meal(i);
                left++;
            }
            count = left == 0 ? ctx.getString(R.string.widget_all_eaten) : ctx.getString(R.string.widget_left, left);
            line = next == null ? count : next.optString("name");
            lineDetail = next == null ? "" : next.optString("slot");

            rowClick = PendingIntent.getActivity(ctx, 1,
                    new Intent(ctx, WidgetClickActivity.class)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_ANIMATION),
                    WidgetViews.templateFlags());
        }

        private JSONObject meal(int i) {
            JSONObject meal = meals.optJSONObject(i);
            return meal == null ? new JSONObject() : meal;
        }

        private boolean eaten(JSONObject meal) {
            return meal.optBoolean("eaten") || pending.has(meal.optString("id"));
        }

        @Override
        int rowCount() { return meals.length(); }

        @Override
        RemoteViews row(int position, boolean wide) {
            JSONObject meal = meal(position);
            boolean eaten = eaten(meal);
            String name = meal.optString("name");
            String detail = meal.optString("slot");
            if (meal.has("kcal")) detail += " · " + ctx.getString(R.string.widget_calories, meal.optInt("kcal"));

            RemoteViews row = WidgetViews.row(ctx, eaten, name, detail, wide);
            String macros = meal.optString("macros");
            row.setTextViewText(R.id.row_more, macros);
            row.setViewVisibility(R.id.row_more, macros.isEmpty() ? View.GONE : View.VISIBLE);
            row.setContentDescription(R.id.row_check,
                    ctx.getString(eaten ? R.string.widget_eaten : R.string.widget_mark_eaten, name));
            row.setOnClickFillInIntent(R.id.widget_row, new Intent());
            Intent check = new Intent();
            if (!eaten) check.putExtra(WidgetClickActivity.EXTRA_SCHEDULED_ID, meal.optString("id"));
            row.setOnClickFillInIntent(R.id.row_check, check);
            return row;
        }
    }

    /** Redraws just after midnight, or when the phone next wakes. The 30-minute update is the fallback. */
    private static void scheduleNewDay(Context ctx) {
        Calendar next = Calendar.getInstance();
        next.add(Calendar.DAY_OF_YEAR, 1);
        next.set(Calendar.HOUR_OF_DAY, 0);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 5);
        alarms(ctx).set(AlarmManager.RTC, next.getTimeInMillis(), newDayIntent(ctx));
    }

    private static AlarmManager alarms(Context ctx) {
        return (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
    }

    private static PendingIntent newDayIntent(Context ctx) {
        return PendingIntent.getBroadcast(ctx, 0,
                new Intent(ctx, TodayWidgetProvider.class).setAction(ACTION_NEW_DAY),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
