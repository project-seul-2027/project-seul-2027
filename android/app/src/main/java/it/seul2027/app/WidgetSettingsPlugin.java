package it.seul2027.app;
import android.app.AlarmManager;
import android.content.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name="WidgetSettings")
public class WidgetSettingsPlugin extends Plugin {
    @PluginMethod public void updateReady(PluginCall call) {
        android.content.SharedPreferences prefs=getContext().getSharedPreferences("widget-ready",0);
        prefs.edit().putString("label",call.getString("label",""))
            .putLong("until",call.getLong("until",0L))
            .putString("home",call.getString("home","acc_d"))
            .putString("stop",call.getString("stop","")).putLong("saved",System.currentTimeMillis()).apply();
        android.appwidget.AppWidgetManager manager=android.appwidget.AppWidgetManager.getInstance(getContext());
        new ReadyWidget().onUpdate(getContext(),manager,manager.getAppWidgetIds(new ComponentName(getContext(),ReadyWidget.class)));
        call.resolve();
    }
    @PluginMethod public void status(PluginCall call) {
        JSObject result=new JSObject();
        result.put("exact",Build.VERSION.SDK_INT<31 || ((AlarmManager)getContext().getSystemService(Context.ALARM_SERVICE)).canScheduleExactAlarms());
        call.resolve(result);
    }
    @PluginMethod public void request(PluginCall call) {
        try {
            if(Build.VERSION.SDK_INT>=31) getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:"+getContext().getPackageName())));
            call.resolve();
        } catch(Exception error){call.reject("Impossibile aprire le impostazioni. Cerca Sveglie e promemoria nelle impostazioni Android.");}
    }
}
