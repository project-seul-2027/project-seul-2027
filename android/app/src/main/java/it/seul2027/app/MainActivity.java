package it.seul2027.app;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(android.os.Bundle state) {
        registerPlugin(ReleaseInstallerPlugin.class);
        registerPlugin(TripActionsPlugin.class);
        registerPlugin(WidgetSettingsPlugin.class);
        super.onCreate(state);
    }
}
