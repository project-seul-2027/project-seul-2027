package it.seul2027.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import java.time.*;

public class TripWidget extends AppWidgetProvider {
  static final String BOUNDARY="it.seul2027.app.WIDGET_DAY_BOUNDARY";
  static PendingIntent boundary(Context context){return PendingIntent.getBroadcast(context,202703,new Intent(context,TripWidget.class).setAction(BOUNDARY),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
  @Override public void onDisabled(Context context){((android.app.AlarmManager)context.getSystemService(Context.ALARM_SERVICE)).cancel(boundary(context));}
  static void schedule(Context context,long remaining){
    if(remaining<=0)return;
    long wall=System.currentTimeMillis();
    long next=CountdownWindow.nextBoundary(wall,Instant.parse("2027-03-01T09:00:00Z").toEpochMilli());
    if(next<0)return;
    next=Math.min(next,(wall/60000L+1)*60000L);
    android.app.AlarmManager alarm=(android.app.AlarmManager)context.getSystemService(Context.ALARM_SERVICE);
    try {if(android.os.Build.VERSION.SDK_INT<31 || alarm.canScheduleExactAlarms()) alarm.setExact(android.app.AlarmManager.RTC,next,boundary(context));else alarm.set(android.app.AlarmManager.RTC,next,boundary(context));}
    catch(SecurityException error){alarm.set(android.app.AlarmManager.RTC,next,boundary(context));}
  }
  @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
    for (int id : ids) update(context, manager, id);
  }
  @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, android.os.Bundle options) {
    update(context, manager, id);
  }
  @Override public void onReceive(Context context, Intent intent) {
    super.onReceive(context, intent);
    if (BOUNDARY.equals(intent.getAction()) || Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) || "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(intent.getAction()) || Intent.ACTION_TIME_CHANGED.equals(intent.getAction()) || Intent.ACTION_TIMEZONE_CHANGED.equals(intent.getAction()) || Intent.ACTION_DATE_CHANGED.equals(intent.getAction())) {
      AppWidgetManager manager = AppWidgetManager.getInstance(context);
      onUpdate(context, manager, manager.getAppWidgetIds(new android.content.ComponentName(context, TripWidget.class)));
    }
  }
  private void update(Context context, AppWidgetManager manager, int id) {
    Instant now = Instant.now();
    long remaining = Duration.between(now, Instant.parse("2027-03-01T09:00:00Z")).toMillis();
    if (remaining > 0) schedule(context, remaining);
    TripLayout layout = new TripLayout(context, WidgetSize.of(context, id));
    String page = layout.populate(now, remaining);
    RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.trip_widget);
    views.setImageViewBitmap(R.id.reference_image, layout.render());
    views.setContentDescription(R.id.reference_image, layout.description());
    Intent open = new Intent(context, MainActivity.class).setAction(Intent.ACTION_VIEW).setData(Uri.parse("seul2027://open?p=" + page));
    views.setOnClickPendingIntent(R.id.trip_widget_root, PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    manager.updateAppWidget(id, views);
  }
}
