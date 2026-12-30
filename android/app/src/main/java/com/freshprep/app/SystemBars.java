package com.freshprep.app;

import android.content.res.Configuration;
import android.view.View;
import android.view.Window;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

/**
 * Apps that target Android 15 or newer are drawn behind the status and navigation bars, and Android no
 * longer shrinks them for the keyboard. This keeps the page clear of all three and colors the space
 * behind the bars. Older phones do that themselves and report no overlap here.
 */
final class SystemBars {
    private SystemBars() {}

    static void apply(Window window, int color, boolean darkIcons) {
        View content = window.findViewById(android.R.id.content);
        content.setBackgroundColor(color);
        WindowInsetsControllerCompat icons = WindowCompat.getInsetsController(window, content);
        icons.setAppearanceLightStatusBars(darkIcons);
        icons.setAppearanceLightNavigationBars(darkIcons);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets keyboard = insets.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
            return WindowInsetsCompat.CONSUMED;
        });
    }

    static boolean isNight(Configuration config) {
        return (config.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }
}
