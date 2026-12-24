package it.seul2027.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.widget.RemoteViews;

/** Offline shortcuts; explicit app intents never expose private trip information. */
public class TravelWidget extends AppWidgetProvider {
    protected int layout() { return R.layout.travel_shortcuts_widget; }
    protected void bind(Context context, RemoteViews views, int id) {
        int[] size=WidgetSize.of(context,id);
        views.setImageViewBitmap(R.id.reference_shortcuts,new HomePanel(context,views,size).render(false));
        link(context, views, R.id.widget_today, "today", id);
        link(context, views, R.id.widget_map, "map", id);
        link(context, views, R.id.widget_wallet, "wallet", id);
        link(context, views, R.id.widget_group, "group", id);
    }
    protected void link(Context context, RemoteViews views, int view, String page, int id) {
        Intent intent = new Intent(context, MainActivity.class)
            .setAction(Intent.ACTION_VIEW)
            .setData(Uri.parse("seul2027://open?p=" + page))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        views.setOnClickPendingIntent(view, PendingIntent.getActivity(context, id, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
    }
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) {
            RemoteViews views = new RemoteViews(context.getPackageName(), layout());
            bind(context, views, id);
            manager.updateAppWidget(id, views);
        }
    }
    @Override public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        onUpdate(context, manager, new int[] { id });
    }
}
