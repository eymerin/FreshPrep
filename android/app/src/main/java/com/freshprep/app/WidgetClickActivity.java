package com.freshprep.app;

import android.app.Activity;
import android.os.Bundle;

import com.eymerin.hublink.HubSendJob;

/** Handles a tap on a meals widget row: marks the meal eaten, or opens the app. Never shows anything. */
public class WidgetClickActivity extends Activity {

    static final String EXTRA_SCHEDULED_ID = "scheduled_id";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String scheduledId = getIntent().getStringExtra(EXTRA_SCHEDULED_ID);
        if (scheduledId != null) {
            long now = System.currentTimeMillis();
            if (WidgetStore.markEaten(this, scheduledId, now)) HubSendJob.tapped(this, scheduledId, now);
            TodayWidgetProvider.updateAll(this);
        } else {
            startActivity(WidgetViews.openAppIntent(this));
        }
        finish();
    }
}
