package com.freshprep.app;

import android.app.Activity;
import android.os.Bundle;

/** Handles a tap on a meals widget row: marks the meal eaten, or opens the app. Never shows anything. */
public class WidgetClickActivity extends Activity {

    static final String EXTRA_SCHEDULED_ID = "scheduled_id";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String scheduledId = getIntent().getStringExtra(EXTRA_SCHEDULED_ID);
        if (scheduledId != null) {
            WidgetStore.markEaten(this, scheduledId);
            TodayWidgetProvider.updateAll(this);
        } else {
            startActivity(WidgetViews.openAppIntent(this));
        }
        finish();
    }
}
