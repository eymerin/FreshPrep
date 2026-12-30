package com.freshprep.app;

import android.content.Context;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "FreshPrepWidget")
public class WidgetPlugin extends Plugin {

    @PluginMethod
    public void updateWidgetData(PluginCall call) {
        Context ctx = getContext();
        WidgetStore.prefs(ctx).edit()
                .putString(WidgetStore.MEALS, call.getString("mealsByDateJson", "{}"))
                .putInt(WidgetStore.INVENTORY, call.getInt("inventoryCount", 0))
                .putInt(WidgetStore.STREAK, call.getInt("streak", 0))
                .remove("today_meals_json")  // the previous version's data, which had no date
                .apply();
        TodayWidgetProvider.updateAll(ctx);
        GlanceWidgetProvider.updateAll(ctx);
        call.resolve();
    }

    @PluginMethod
    public void updateShoppingList(PluginCall call) {
        Context ctx = getContext();
        WidgetStore.prefs(ctx).edit()
                .putString(WidgetStore.SHOPPING, call.getString("itemsJson", "[]"))
                .apply();
        ShoppingWidgetProvider.updateAll(ctx);
        call.resolve();
    }

    /** What was tapped on the widgets. It stays queued until clearApplied. */
    @PluginMethod
    public void syncFromWidget(PluginCall call) {
        JSObject result = new JSObject();
        result.put("pendingEaten", WidgetStore.pendingEaten(getContext()));
        result.put("shoppingChanges", WidgetStore.shoppingChanges(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void clearApplied(PluginCall call) {
        WidgetStore.clearApplied(getContext(),
                call.getArray("eatenIds", new JSArray()),
                call.getObject("shoppingChanges", new JSObject()));
        call.resolve();
    }
}
