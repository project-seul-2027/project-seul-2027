package it.seul2027.app;

import android.app.job.*;
import android.appwidget.*;
import android.content.*;
import android.graphics.*;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class WeatherWidget extends TravelWidget {
    static final int PERIODIC = 202701, IMMEDIATE = 202702;
    static final String STORE = "seul-widget-weather";
    @Override protected int layout(){ return R.layout.widget_forecast; }
    @Override protected void bind(Context context, RemoteViews views, int id){
        boolean beijing=context.getSharedPreferences(STORE,0).getBoolean("beijing-"+id,false);
        IllustratedWidget.render(context,views,id,false,beijing);
        link(context,views,R.id.panel_root,"weather",id);
        for(boolean city:new boolean[]{false,true}){
            Intent intent=new Intent(context,WeatherWidget.class).setAction("it.seul2027.CITY")
                .setData(android.net.Uri.parse("seul2027://weather/"+id+"/"+city))
                .putExtra("id",id).putExtra("beijing",city);
            views.setOnClickPendingIntent(city?R.id.action_beijing:R.id.action_seoul,
                android.app.PendingIntent.getBroadcast(context,id,intent,android.app.PendingIntent.FLAG_IMMUTABLE|android.app.PendingIntent.FLAG_UPDATE_CURRENT));
        }
    }
    @Override public void onReceive(Context context,Intent intent){
        if("it.seul2027.CITY".equals(intent.getAction())){
            int id=intent.getIntExtra("id",-1);
            context.getSharedPreferences(STORE,0).edit().putBoolean("beijing-"+id,intent.getBooleanExtra("beijing",false)).apply();
            onUpdate(context,AppWidgetManager.getInstance(context),new int[]{id});
        }else super.onReceive(context,intent);
    }
    @Override public void onEnabled(Context context) {
        JobScheduler scheduler = (JobScheduler)context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        ComponentName service = new ComponentName(context, WeatherWidgetJob.class);
        scheduler.schedule(new JobInfo.Builder(PERIODIC, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(1800000).setPersisted(true).build());
        scheduler.schedule(new JobInfo.Builder(IMMEDIATE, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(1000).build());
    }
    @Override public void onDisabled(Context context) {
        JobScheduler scheduler = (JobScheduler)context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        scheduler.cancel(PERIODIC); scheduler.cancel(IMMEDIATE);
    }
    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        super.onUpdate(context, manager, ids);
        if (ids.length > 0 && ((JobScheduler)context.getSystemService(Context.JOB_SCHEDULER_SERVICE)).getPendingJob(PERIODIC) == null) onEnabled(context);
    }
    static String condition(int code) {
        if(code==0) return "Cielo sereno";
        if(code==1) return "Prevalentemente sereno";
        if(code==2) return "Parzialmente nuvoloso";
        if(code==3) return "Coperto";
        if(code<=48) return "Nebbia";
        if(code>=95) return "Temporale";
        if((code>=71 && code<=77) || code==85 || code==86) return "Neve";
        return "Pioggia";
    }
    static Bitmap sky(int code, boolean day, int drift, boolean has,int width,int height) {
        float scale=Math.min(2f,Math.min(720f/Math.max(1,width),800f/Math.max(1,height)));
        int w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
        Bitmap frame=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        Canvas c=new Canvas(frame); Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
        if(drift<0)c.drawColor(Color.rgb(10,17,25));if(!has)return frame;
        boolean portrait=height>width*.85;
        float cx=w*(portrait?.60f:.77f),cy=h*(portrait?.24f:.40f);
        float r=Math.min(w*(portrait?.17f:.09f),h*.15f);
        // Every atmospheric primitive stays inside this proportionate safe area.
        if(drift<0) { p.setShader(new RadialGradient(cx,cy,r*3.1f,day?0x66527f9c:0x443b4f7a,0x000a1119,Shader.TileMode.CLAMP));c.drawRect(0,0,w,h,p);p.setShader(null);
        if(code<=3){p.setColor(day?0xfff3d9a8:0xffe6edf7);c.drawCircle(cx,cy,r*.65f,p);if(!day){p.setColor(0xff142332);c.drawCircle(cx+r*.22f,cy-r*.14f,r*.60f,p);}}
        return frame; }
        float dx=(drift==0?-.035f:.035f)*r;
        if(code>0){p.setShader(new LinearGradient(0,cy-r,0,cy+r,code>=95?0xff718298:0xffb1c2cf,code>=95?0xff34485d:0xff647f98,Shader.TileMode.CLAMP));float x=cx-r*.45f+dx,y=cy+r*.35f;c.drawCircle(x,y,r*.54f,p);c.drawCircle(x+r*.60f,y-r*.20f,r*.72f,p);c.drawCircle(x+r*1.15f,y+r*.08f,r*.47f,p);c.drawRoundRect(x-r*.5f,y,x+r*1.62f,y+r*.50f,r*.25f,r*.25f,p);}
        p.setShader(null);
        if(code>=51){boolean snow=(code>=71&&code<=77)||code==85||code==86;p.setColor(0xff9bc5db);p.setStrokeWidth(Math.max(2,r*.035f));for(int i=0;i<8;i++){float x=cx-r*.8f+i*r*.24f,y=cy+r*1.15f+(i%2)*r*.35f;if(snow)c.drawCircle(x,y,r*.055f,p);else c.drawLine(x,y,x-r*.08f,y+r*.22f,p);}}
        if(code>=95){p.setColor(0xffead39d);Path bolt=new Path();bolt.moveTo(cx+r*.25f,cy+r*.9f);bolt.lineTo(cx,cy+r*1.45f);bolt.lineTo(cx+r*.32f,cy+r*1.35f);bolt.lineTo(cx+r*.12f,cy+r*1.9f);bolt.lineTo(cx+r*.7f,cy+r*1.13f);bolt.lineTo(cx+r*.4f,cy+r*1.2f);bolt.close();c.drawPath(bolt,p);}
        return frame;
    }
}
