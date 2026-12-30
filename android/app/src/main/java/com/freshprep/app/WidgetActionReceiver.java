package com.freshprep.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Checks a shopping item on or off from the widget. */
public class WidgetActionReceiver extends BroadcastReceiver {

    static final String ACTION_TOGGLE_SHOP = "com.freshprep.app.ACTION_TOGGLE_SHOPPING";
    static final String EXTRA_ITEM_KEY = "item_key";
    static final String EXTRA_CHECKED = "checked";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String itemKey = intent.getStringExtra(EXTRA_ITEM_KEY);
        if (!ACTION_TOGGLE_SHOP.equals(intent.getAction()) || itemKey == null) return;
        WidgetStore.setChecked(ctx, itemKey, intent.getBooleanExtra(EXTRA_CHECKED, true));
        ShoppingWidgetProvider.updateAll(ctx);
    }
}
