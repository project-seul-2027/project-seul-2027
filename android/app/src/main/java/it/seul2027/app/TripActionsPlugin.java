package it.seul2027.app;

import android.app.*;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.view.HapticFeedbackConstants;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="TripActions")
public class TripActionsPlugin extends Plugin {
    private static final String CHANNEL = "walking";
    private static final int WALK = 202705;

    @Override protected void handleOnNewIntent(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType())) return;
        CharSequence value = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (value == null || value.length() == 0) return;
        JSObject data = new JSObject();
        data.put("text", value.subSequence(0, Math.min(4096, value.length())).toString());
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        data.put("title", title == null ? "" : title.substring(0, Math.min(160, title.length())));
        intent.removeExtra(Intent.EXTRA_TEXT);
        notifyListeners("sharedPlace", data, true);
    }

    @PluginMethod public void feedback(PluginCall call) {
        String kind = call.getString("kind", "select");
        int effect = HapticFeedbackConstants.CLOCK_TICK;
        if (Build.VERSION.SDK_INT >= 30 && !"select".equals(kind))
            effect = "success".equals(kind) ? HapticFeedbackConstants.CONFIRM : HapticFeedbackConstants.REJECT;
        final int value = effect;
        getActivity().runOnUiThread(() -> getBridge().getWebView().performHapticFeedback(value));
        call.resolve();
    }

    @PluginMethod public void walk(PluginCall call) {
        NotificationManager manager = getContext().getSystemService(NotificationManager.class);
        String title = call.getString("title","");
        if (title.isEmpty()) manager.cancel(WALK);
        else if (Build.VERSION.SDK_INT < 33 || getContext().checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL,"Percorso a piedi", NotificationManager.IMPORTANCE_LOW));
            Intent intent = new Intent(getContext(),MainActivity.class).setAction(Intent.ACTION_VIEW)
                .setData(Uri.parse("seul2027://open?p=map"));
            PendingIntent tap = PendingIntent.getActivity(getContext(),WALK,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            manager.notify(WALK, new Notification.Builder(getContext(),CHANNEL)
                .setSmallIcon(R.drawable.ic_walk).setContentTitle(title).setContentText(call.getString("body",""))
                .setContentIntent(tap).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(true)
                .setCategory(Notification.CATEGORY_NAVIGATION).setVisibility(Notification.VISIBILITY_PRIVATE)
                .setTimeoutAfter(180000).build());
        }
        call.resolve();
    }

    @Override protected void handleOnDestroy() {
        getContext().getSystemService(NotificationManager.class).cancel(WALK);
    }
}
