package com.eymerin.hublink;

import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.View;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Small touches for moments that matter. Copied from hub/packages/android: change it there.
 * They go through the view, so they follow the phone's own touch feedback setting and need no permission.
 */
@CapacitorPlugin(name = "Touch")
public class TouchPlugin extends Plugin {
    @PluginMethod
    public void buzz(PluginCall call) {
        String kind = call.getString("kind", "tick");
        View view = getBridge().getWebView();
        view.post(() -> {
            view.performHapticFeedback(effect(kind));
            // A win is felt twice.
            if ("success".equals(kind)) view.postDelayed(() -> view.performHapticFeedback(effect(kind)), 110);
        });
        call.resolve();
    }

    private static int effect(String kind) {
        switch (kind) {
            case "click": return HapticFeedbackConstants.CLOCK_TICK;
            case "success": return Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.VIRTUAL_KEY;
            case "error": return Build.VERSION.SDK_INT >= 30 ? HapticFeedbackConstants.REJECT : HapticFeedbackConstants.LONG_PRESS;
            default: return HapticFeedbackConstants.CONTEXT_CLICK;
        }
    }
}
