package it.seul2027.app;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Bundle;
final class WidgetSize {
    static int[] of(Context context,int id) {
        Bundle options=AppWidgetManager.getInstance(context).getAppWidgetOptions(id);
        boolean portrait=context.getResources().getConfiguration().orientation!=Configuration.ORIENTATION_LANDSCAPE;
        return new int[]{options.getInt(portrait?AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH:AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH,240),options.getInt(portrait?AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT:AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT,180)};
    }
}
