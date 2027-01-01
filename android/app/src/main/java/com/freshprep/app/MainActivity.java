package com.freshprep.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebSettings;

import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;

import com.eymerin.hublink.HubLinkPlugin;
import com.eymerin.hublink.HubSendPlugin;
import com.eymerin.hublink.HubVaultPlugin;
import com.eymerin.hublink.TouchPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Register plugins before super.onCreate() initialises the bridge
        registerPlugin(WidgetPlugin.class);
        registerPlugin(FilesPlugin.class);
        registerPlugin(HubLinkPlugin.class);
        registerPlugin(HubSendPlugin.class);
        registerPlugin(HubVaultPlugin.class);
        registerPlugin(TouchPlugin.class);

        super.onCreate(savedInstanceState);
        matchBars(getResources().getConfiguration());

        // Enable prefers-color-scheme in WebView
        WebSettings settings = getBridge().getWebView().getSettings();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            settings.setAlgorithmicDarkeningAllowed(true);
        } else if (WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK)) {
            WebSettingsCompat.setForceDark(settings, WebSettingsCompat.FORCE_DARK_AUTO);
            if (WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK_STRATEGY)) {
                WebSettingsCompat.setForceDarkStrategy(
                    settings,
                    WebSettingsCompat.DARK_STRATEGY_WEB_THEME_DARKENING_ONLY
                );
            }
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        matchBars(newConfig);
    }

    /** The app follows the phone's light or dark setting. These are --brand-bg in src/index.css. */
    private void matchBars(Configuration config) {
        boolean night = SystemBars.isNight(config);
        SystemBars.apply(getWindow(), Color.parseColor(night ? "#101211" : "#FFFFFF"), !night);
    }
}
