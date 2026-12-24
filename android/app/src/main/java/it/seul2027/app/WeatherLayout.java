package it.seul2027.app;

import android.content.Context;
import android.graphics.*;
import org.json.*;
import java.util.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.io.*;
import java.nio.charset.StandardCharsets;

final class WeatherLayout {
    private static JSONObject cards;
    private static final int WHITE=0xfffafafa;
    static String profile(float w,float h){
        float r=w/h;
        if(r<.85f)return r<.42f?"1:3":r<.59f?"1:2":"2:3";
        if(r<1.17f)return "1:1";
        if(r>=4.5f)return "5:1";
        if(r>=3.5f)return "4:1";
        if(r>=2.7f)return "3:1";
        if(r>=1.8f&&h<105)return "2:1";
        if(r>=2.25f)return "5:2";
        if(r>=1.83f)return "4:2";
        return r<1.42f?"4:3":r<1.59f?"3:2":"5:3";
    }
    static String icon(int code,boolean day){
        if(code==0)return day?"sun":"moon";
        if(code<=2)return day?"partly":"night";
        if(code==3)return "cloud";
        if(code<=48)return "fog";
        if(code>=95)return "storm";
        return (code>=71&&code<=77)||code==85||code==86?"snow":"rain";
    }
    private static Map<String,String> values(String raw,boolean beijing,boolean strip)throws JSONException{
        Map<String,String> v=new HashMap<>();
        JSONObject data=new JSONObject(raw),current=data.getJSONObject("current");
        JSONObject hours=data.getJSONObject("hourly"),daily=data.getJSONObject("daily");
        int code=current.getInt("weather_code");
        long now=System.currentTimeMillis()/1000;
        String description=now-current.getLong("time")>5400?"Dato precedente":WeatherWidget.condition(code);
        int split=strip?-1:description.lastIndexOf(' ');
        v.put("first",split<0?description:description.substring(0,split));
        if(split>=0)v.put("second",description.substring(split+1));
        v.put("now",Math.round(current.getDouble("temperature_2m"))+"°");
        v.put("range","Min "+Math.round(daily.getJSONArray("temperature_2m_min").getDouble(0))+"° · Max "+Math.round(daily.getJSONArray("temperature_2m_max").getDouble(0))+"°");
        v.put("sky",icon(code,current.getInt("is_day")==1));
        JSONArray times=hours.getJSONArray("time");
        ZoneId zone=ZoneId.of(beijing?"Asia/Shanghai":"Asia/Seoul");
        DateTimeFormatter clock=DateTimeFormatter.ofPattern("HH:mm",Locale.ITALY).withZone(zone);
        int n=0;
        while(n<times.length()&&times.getLong(n)<=now)n++;
        for(int i=0;i<3&&n<times.length();i++,n++){
            v.put("time"+i,clock.format(Instant.ofEpochSecond(times.getLong(n))));
            v.put("temp"+i,Math.round(hours.getJSONArray("temperature_2m").getDouble(n))+"°");
            v.put("icon"+i,icon(hours.getJSONArray("weather_code").getInt(n),hours.getJSONArray("is_day").getInt(n)==1));
        }
        return v;
    }
    private static Bitmap art(Context ctx,String key)throws IOException{
        try(InputStream in=ctx.getAssets().open("weather/"+key+".png")){
            return BitmapFactory.decodeStream(in);
        }
    }
    static RectF render(Context ctx,Canvas canvas,float w,float h,boolean beijing){
        RectF tabs=new RectF();
        try{
            if(cards==null){
                try(InputStream in=ctx.getAssets().open("weather/cards.json");ByteArrayOutputStream out=new ByteArrayOutputStream()){
                    byte[] buf=new byte[4096];
                    for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
                    cards=new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
                }
            }
            JSONObject card=cards.getJSONObject(profile(w,h));
            float sx=w/card.getInt("w"),sy=h/card.getInt("h"),scale=Math.min(sx,sy);
            JSONArray t=card.getJSONArray("tabs");
            tabs.set(t.getInt(0)*sx,t.getInt(1)*sy,(t.getInt(0)+t.getInt(2))*sx,(t.getInt(1)+t.getInt(3))*sy);
            Paint p=new Paint(3);
            p.setColor(0xff102b40);
            float radius=tabs.height()/2;
            canvas.drawRoundRect(tabs,radius,radius,p);
            RectF active=new RectF(tabs);
            if(beijing)active.left=tabs.centerX();else active.right=tabs.centerX();
            p.setColor(0xff43dce7);
            canvas.drawRoundRect(active,radius,radius,p);
            String raw=ctx.getSharedPreferences(WeatherWidget.STORE,0).getString(beijing?"beijing":"seoul",null);
            Map<String,String> v=new HashMap<>();
            if(raw!=null)try{v=values(raw,beijing,card.getBoolean("strip"));}catch(JSONException invalid){raw=null;}
            if(raw==null){v.put("first","In attesa");v.put("range","del meteo");v.put("now","—");}
            v.put("title","Meteo");v.put("seoul","Seul");v.put("beijing","Pechino");v.put("landscape","landscape");
            JSONArray items=card.getJSONArray("items");
            for(int i=0;i<items.length();i++){
                JSONObject item=items.getJSONObject(i);
                String key=item.getString("key"),value=v.get(key);
                float x=(float)item.getDouble("x")*sx,y=(float)item.getDouble("y")*sy;
                if(key.equals("line")){
                    p.setColor(0xff46738b);p.setStrokeWidth(Math.max(.45f,scale));
                    canvas.drawLine(x,y,(float)item.getDouble("endX")*sx,(float)item.getDouble("endY")*sy,p);
                }else if(value!=null&&item.has("weight")){
                    int color=key.equals(beijing?"beijing":"seoul")?0xff03141c:Color.parseColor(item.getString("color"));
                    Paint type=WidgetTypography.paint(ctx,(float)item.getDouble("size")*scale,color);
                    type.setFontVariationSettings("'wght' "+item.getInt("weight"));
                    float width=(float)item.getDouble("width")*sx;
                    type.setTextSize(type.getTextSize()*Math.min(1,width/type.measureText(value)));
                    type.setTextAlign(Paint.Align.valueOf(item.getString("align").toUpperCase(Locale.ROOT)));
                    canvas.drawText(value,x,y,type);
                }else if(value!=null){
                    Bitmap image=art(ctx,value);
                    float size=(float)item.optDouble("size",0)*scale;
                    RectF dest=new RectF(x-size/2,y-size/2,x+size/2,y+size/2);
                    if(key.equals("landscape")){
                        float width=item.getInt("width")*sx,height=item.getInt("height")*sy;
                        float fit=Math.min(width/image.getWidth(),height/image.getHeight());
                        dest.set(x+width/2-image.getWidth()*fit/2,y+height-image.getHeight()*fit,x+width/2+image.getWidth()*fit/2,y+height);
                    }
                    canvas.drawBitmap(image,null,dest,new Paint(3));image.recycle();
                }
            }
        }catch(IOException|JSONException e){
            android.util.Log.e("WeatherLayout","Invalid weather artwork",e);
            canvas.drawText("Meteo",w*.06f,h*.52f,WidgetTypography.paint(ctx,Math.min(w,h)*.15f,WHITE));
        }
        return tabs;
    }
}

