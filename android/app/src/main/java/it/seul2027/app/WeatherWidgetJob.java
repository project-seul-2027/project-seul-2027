package it.seul2027.app;

import android.app.job.*;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import org.json.JSONObject;

public class WeatherWidgetJob extends JobService {
    private static final java.util.concurrent.atomic.AtomicBoolean busy = new java.util.concurrent.atomic.AtomicBoolean(false);
    private volatile boolean stopped;
    private volatile java.net.HttpURLConnection connection;
    @Override public boolean onStartJob(JobParameters params) {
        if(!busy.compareAndSet(false,true)) return false;
        stopped=false;
        new Thread(() -> {
            boolean retry=false;
            try {
                android.content.SharedPreferences prefs=getSharedPreferences(WeatherWidget.STORE,0);
                long now=System.currentTimeMillis();
                if(now-prefs.getLong("attempt",0)<25*60000) return;
                prefs.edit().putLong("attempt",now).apply();
                connection=(java.net.HttpURLConnection)new java.net.URL("https://api.open-meteo.com/v1/forecast?latitude=37.5665,39.9042&longitude=126.9780,116.4074&current=temperature_2m,weather_code,is_day&forecast_days=2&daily=temperature_2m_max,temperature_2m_min&hourly=temperature_2m,weather_code,is_day&timezone=auto&timeformat=unixtime").openConnection();
                connection.setConnectTimeout(12000);connection.setReadTimeout(12000);
                if(connection.getResponseCode()!=200) throw new java.io.IOException("Weather unavailable");
                java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
                try(java.io.InputStream stream=connection.getInputStream()){byte[] buffer=new byte[4096];int n;while((n=stream.read(buffer))!=-1){bytes.write(buffer,0,n);if(bytes.size()>65536)throw new java.io.IOException("Response too large");}}
                org.json.JSONArray cities = new org.json.JSONArray(bytes.toString("UTF-8"));
                if (cities.length()!=2) throw new java.io.IOException("Incomplete forecast");
                android.content.SharedPreferences.Editor editor=prefs.edit();
                for(int i=0;i<2;i++){
                    JSONObject city=cities.getJSONObject(i);
                    city.getJSONObject("current").getDouble("temperature_2m");
                    editor.putString(i==0?"seoul":"beijing",city.toString());
                }
                if(!stopped) editor.apply();
            } catch(Exception error) {retry=true;}
            finally {
                busy.set(false);
                if(connection!=null)connection.disconnect();
                if(!stopped){AppWidgetManager manager=AppWidgetManager.getInstance(this);new WeatherWidget().onUpdate(this,manager,manager.getAppWidgetIds(new ComponentName(this,WeatherWidget.class)));jobFinished(params,retry);}
            }
        },"SeulWidgetWeather").start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){stopped=true;if(connection!=null)connection.disconnect();return true;}
}
