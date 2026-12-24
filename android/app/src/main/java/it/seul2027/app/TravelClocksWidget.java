package it.seul2027.app;

import android.content.Context;
import android.widget.RemoteViews;

/** The clock is refreshed by Android without network or a running app. */
public class TravelClocksWidget extends TravelWidget {
    private static final String TICK="it.seul2027.app.CLOCKS_TICK";
    @Override protected int layout() { return R.layout.travel_clocks_widget; }
    @Override protected void bind(Context context, RemoteViews views, int id) {
        link(context, views, R.id.travel_clocks_root, "today", id);
        int[] size=WidgetSize.of(context,id);
        views.setImageViewBitmap(R.id.reference_clocks,new HomePanel(context,views,size).render(true));
        views.setContentDescription(R.id.reference_clocks,"Ora locale di Milano, Pechino e Seul");
        schedule(context);
    }
    private static android.app.PendingIntent tick(Context context){return android.app.PendingIntent.getBroadcast(context,202704,new android.content.Intent(context,TravelClocksWidget.class).setAction(TICK),android.app.PendingIntent.FLAG_UPDATE_CURRENT|android.app.PendingIntent.FLAG_IMMUTABLE);}
    private static void schedule(Context context){
        long now=System.currentTimeMillis(),next=(now/60000L+1)*60000L;
        android.app.AlarmManager alarm=(android.app.AlarmManager)context.getSystemService(Context.ALARM_SERVICE);
        try{if(android.os.Build.VERSION.SDK_INT<31||alarm.canScheduleExactAlarms())alarm.setExact(android.app.AlarmManager.RTC,next,tick(context));else alarm.set(android.app.AlarmManager.RTC,next,tick(context));}
        catch(SecurityException error){alarm.set(android.app.AlarmManager.RTC,next,tick(context));}
    }
    @Override public void onDisabled(Context context){((android.app.AlarmManager)context.getSystemService(Context.ALARM_SERVICE)).cancel(tick(context));}
    @Override public void onReceive(Context context,android.content.Intent intent){
        super.onReceive(context,intent);
        if(TICK.equals(intent.getAction())||android.content.Intent.ACTION_TIME_CHANGED.equals(intent.getAction())||android.content.Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction())||android.content.Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())){
            android.appwidget.AppWidgetManager manager=android.appwidget.AppWidgetManager.getInstance(context);
            onUpdate(context,manager,manager.getAppWidgetIds(new android.content.ComponentName(context,TravelClocksWidget.class)));
        }
    }
}
