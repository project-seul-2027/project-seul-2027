package it.seul2027.app;

import android.content.Context;
import android.graphics.*;
import android.text.TextPaint;
import android.text.TextUtils;
import android.widget.RemoteViews;
import org.json.*;
import java.io.InputStream;
import java.time.*;
import java.time.format.DateTimeFormatter;

final class IllustratedWidget {
    private static final int WHITE=0xffeaf0f6, CYAN=0xff52d9e6, MUTED=0xffa5bad0;
    private static final DateTimeFormatter CLOCK=DateTimeFormatter.ofPattern("HH:mm");
    static void render(Context ctx,RemoteViews views,int id,boolean ready,boolean beijing){
        int[] size=WidgetSize.of(ctx,id);
        int height=ready?557:622;
        float density=ctx.getResources().getDisplayMetrics().density;
        float resolution=1.5f;
        Bitmap bitmap=null;
        if(ready){
            bitmap=Bitmap.createBitmap(Math.max(1,Math.round(1123*resolution)),Math.max(1,Math.round(height*resolution)),Bitmap.Config.ARGB_8888);
            Canvas canvas=new Canvas(bitmap);
            canvas.scale(resolution,resolution);
            try(InputStream stream=ctx.getAssets().open("widget-design/"+(ready?"ready":"forecast")+".png")){
                Bitmap art=BitmapFactory.decodeStream(stream);
                canvas.drawBitmap(art,null,new Rect(0,0,1123,height),new Paint(Paint.FILTER_BITMAP_FLAG));
                art.recycle();
                ready(ctx,canvas);
            }catch(Exception e){android.util.Log.w("TravelWidget","Widget data unavailable",e);}
        }
        float width = Math.max(1, size[0]);
        float availableHeight = Math.max(1, size[1]);
        float outputScale = Math.min(density, 1600f / Math.max(width, availableHeight));
        Bitmap output = Bitmap.createBitmap(Math.max(1, Math.round(width * outputScale)),
            Math.max(1, Math.round(availableHeight * outputScale)), Bitmap.Config.ARGB_8888);
        Canvas layout = new Canvas(output);
        layout.scale(outputScale, outputScale);
        layout.drawColor(ready?0xff0a1119:0xff050f18);
        RectF controls = ready ? compose(layout, bitmap, true, width, availableHeight) : WeatherLayout.render(ctx, layout, width, availableHeight, beijing);
        if(bitmap!=null)bitmap.recycle();
        views.setImageViewBitmap(R.id.panel_image, output);
        views.setViewPadding(R.id.panel_controls, Math.round(controls.left * density),
            Math.round(controls.top * density), Math.round((width - controls.right) * density),
            Math.round((availableHeight - controls.bottom) * density));
    }

    /** Source coordinates belong to the approved artwork; destination slots use widget dp.
     * Each piece keeps its own aspect ratio, while rows expand to the available width.
     */
    private static void section(Canvas canvas, Bitmap source, boolean ready,
                                float x, float y, float width, float height, RectF slot) {
        float sourceScale = source.getWidth() / 1123f;
        Rect crop = new Rect(Math.round(x * sourceScale), Math.round(y * sourceScale),
            Math.round((x + width) * sourceScale), Math.round((y + height) * sourceScale));
        float fit = Math.min(slot.width() / width, slot.height() / height);
        if (fit <= 0) return;
        float drawnWidth = width * fit;
        float drawnHeight = height * fit;
        RectF destination = new RectF(slot.left, slot.centerY() - drawnHeight / 2,
            slot.left + drawnWidth, slot.centerY() + drawnHeight / 2);
        // All pieces sit on the same navy, with no coloured enclosing rectangles.
        int layer=canvas.saveLayer(destination,null);
        canvas.drawBitmap(source, crop, destination, new Paint(Paint.FILTER_BITMAP_FLAG));
        Paint mask=new Paint();
        mask.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));
        int[] alpha={0,0xff000000,0xff000000,0};
        mask.setShader(new LinearGradient(destination.left,0,destination.right,0,alpha,new float[]{0,.025f,.975f,1},Shader.TileMode.CLAMP));
        canvas.drawRect(destination,mask);
        mask.setShader(new LinearGradient(0,destination.top,0,destination.bottom,alpha,new float[]{0,.03f,.97f,1},Shader.TileMode.CLAMP));
        canvas.drawRect(destination,mask);
        canvas.restoreToCount(layer);
    }

    private static RectF compose(Canvas canvas, Bitmap source, boolean ready, float width, float height) {
        float pad = Math.min(16, Math.min(width, height) * .06f);
        float inner = width - pad * 2;
        boolean compact = height < 125;
        boolean portrait = height > width * .85f;
        if (ready) {
            float actionsHeight = Math.min(height * .25f, width / 3 * .36f);
            float actionsTop = height - pad - actionsHeight;
            float headerBottom = compact ? height * .25f : height * .23f;
            section(canvas, source, true, 38, 22, 690, 104,
                new RectF(pad, pad, width - pad, headerBottom));
            float bodyTop = headerBottom + pad / 2;
            float bodyBottom = actionsTop - pad;
            if (portrait) {
                section(canvas, source, true, 30, 153, 265, 137,
                    new RectF(pad, bodyTop, width * .48f, bodyTop + (bodyBottom-bodyTop)*.36f));
                section(canvas, source, true, 315, 153, 443, 137,
                    new RectF(pad, bodyTop + (bodyBottom-bodyTop)*.36f, width-pad,
                        bodyTop+(bodyBottom-bodyTop)*.64f));
                section(canvas, source, true, 775, 5, 348, 394,
                    new RectF(width*.43f, bodyTop, width-pad, bodyBottom));
            } else {
                section(canvas, source, true, 30, 153, 265, 137,
                    new RectF(pad, bodyTop, width * .29f, bodyBottom - (compact?0:18)));
                section(canvas, source, true, 315, 153, 443, 137,
                    new RectF(width*.30f, bodyTop, width*.73f, bodyBottom-(compact?0:18)));
                section(canvas, source, true, 838, 5, 285, 394,
                    new RectF(width*.76f, pad, width-pad, bodyBottom));
            }
            if (!compact) {
                section(canvas, source, true, 42, 325, 540, 63,
                    new RectF(pad, bodyBottom-20, width*.74f, bodyBottom));
            }
            float cell = inner / 3;
            for (int i=0;i<3;i++) {
                section(canvas, source, true, 35+i*356, 408, 339, 111,
                    new RectF(pad+i*cell, actionsTop, pad+(i+1)*cell-4, height-pad));
            }
            return new RectF(pad, actionsTop, width-pad, height-pad);
        }
        float selectorWidth = Math.min(inner*.52f, 160);
        float headerHeight = Math.min(compact?height*.32f:height*.18f, 40);
        RectF selector = new RectF(width-pad-selectorWidth, pad, width-pad, pad+headerHeight);
        section(canvas, source, false, 339, 21, 340, 66, selector);
        section(canvas, source, false, 167, 24, 171, 63,
            new RectF(pad, pad, selector.left-8, selector.bottom));
        float forecastHeight = Math.min(height*(compact?.29f:.30f), inner*.23f);
        float forecastTop = height-pad-forecastHeight;
        float bodyTop = selector.bottom + pad/2;
        float bodyBottom = forecastTop - pad;
        section(canvas, source, false, 42, 136, 435, 126,
            new RectF(pad, bodyTop, width*.42f, bodyBottom));
        section(canvas, source, false, 550, 76, 573, 287,
            new RectF(width*.49f, bodyTop, width-pad, portrait ? bodyTop+(bodyBottom-bodyTop)*.57f : bodyBottom));
        if (!compact) {
            float textTop = portrait?bodyTop+(bodyBottom-bodyTop)*.57f:bodyBottom-31;
            section(canvas, source, false, 43, 268, 520, 83,
                new RectF(pad, textTop, portrait ? width-pad : width*.60f, bodyBottom));
            section(canvas, source, false, 167, 88, 545, 32,
                new RectF(pad, selector.bottom, width-pad, bodyTop+9));
        }
        float column = inner / 4;
        for(int i=0;i<4;i++){
            section(canvas, source, false, 60+i*268, 397, 230, 190,
                new RectF(pad+i*column, forecastTop, pad+(i+1)*column-3, height-pad));
        }
        return selector;
    }
    private static void label(Context ctx,Canvas c,String value,float x,float y,float size,float width,int color,boolean bold){
        Paint p=WidgetTypography.paint(ctx,size,color);
        p.setFontVariationSettings(bold?"'wght' 650":"'wght' 440");
        c.drawText(TextUtils.ellipsize(value,new TextPaint(p),width,TextUtils.TruncateAt.END).toString(),x,y,p);
    }
    private static void ready(Context ctx,Canvas c)throws Exception{
        String title="Viaggio concluso",clock="",detail="Rivivi il viaggio";
        try(InputStream in=ctx.getAssets().open("ready-stops.json");java.util.Scanner reader=new java.util.Scanner(in,"UTF-8").useDelimiter("\\A")){
            JSONArray stops=new JSONArray(reader.next());
            long now=System.currentTimeMillis();
            for(int i=0;i<stops.length();i++){
                JSONObject stop=stops.getJSONObject(i);
                if(stop.getLong("ts")<now)continue;
                title=stop.getString("title");clock=stop.getString("clock");detail="Prossima tappa";
                break;
            }
        }
        label(ctx,c,clock,38,260,clock.length()>5?46:96,290,CYAN,true);
        label(ctx,c,title,318,208,46,430,WHITE,true);
        label(ctx,c,detail,318,252,31,420,MUTED,false);
        android.content.SharedPreferences prefs=ctx.getSharedPreferences("widget-ready",0);
        String meetup=prefs.getLong("until",0)>System.currentTimeMillis()?prefs.getString("label",""):"";
        label(ctx,c,meetup.isEmpty()?"Nessun ritrovo in programma":"Ritrovo · "+meetup,100,365,31,680,WHITE,false);
    }
    static void icon(Canvas c,float x,float y,float r,int code,boolean day){
        Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
        if(code<=2){
            p.setColor(day?0xffffdfa1:0xffbfd6f5);c.drawCircle(x,y,r*.64f,p);
            if(!day){p.setColor(0xff081725);c.drawCircle(x+r*.26f,y-r*.16f,r*.54f,p);}
        }
        if(code>0){
            p.setShader(new LinearGradient(x,y-r*.4f,x,y+r*.65f,code>=95?0xff768da8:0xffb7d6e8,0xff486c91,Shader.TileMode.CLAMP));
            c.drawCircle(x-r*.48f,y+r*.22f,r*.43f,p);c.drawCircle(x,y,r*.56f,p);
            c.drawCircle(x+r*.47f,y+r*.22f,r*.40f,p);c.drawRoundRect(x-r*.85f,y+r*.17f,x+r*.85f,y+r*.59f,r*.2f,r*.2f,p);
            p.setShader(null);
            if(code>=51){
                boolean snow=(code>=71&&code<=77)||code==85||code==86;
                p.setColor(snow?WHITE:CYAN);p.setStrokeWidth(r*.045f);
                for(int i=-1;i<=1;i++){float dx=i*r*.49f;if(snow)c.drawCircle(x+dx,y+r*.87f,r*.06f,p);else c.drawLine(x+dx,y+r*.68f,x+dx-r*.1f,y+r*.94f,p);}
            }
            if(code>=95){p.setColor(0xffffdc87);Path bolt=new Path();bolt.moveTo(x,y+r*.45f);bolt.lineTo(x-r*.24f,y+r*.98f);bolt.lineTo(x,y+r*.9f);bolt.lineTo(x-r*.08f,y+r*1.25f);bolt.lineTo(x+r*.3f,y+r*.67f);bolt.lineTo(x+r*.08f,y+r*.7f);bolt.close();c.drawPath(bolt,p);}
            if(code==45||code==48){p.setColor(MUTED);p.setStrokeWidth(r*.055f);for(int i=0;i<2;i++)c.drawLine(x-r,y+r*(.8f+.17f*i),x+r,y+r*(.8f+.17f*i),p);}
        }
    }
    private static void weather(Context ctx,Canvas c,boolean beijing)throws JSONException{
        Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        label(ctx,c,"Meteo",168,75,47,168,WHITE,true);
        paint.setColor(0xff152c40);c.drawRoundRect(339,28,679,81,27,27,paint);
        paint.setColor(CYAN);float active=beijing?509:339;c.drawRoundRect(active,28,active+170,81,27,27,paint);
        label(ctx,c,"Seul",386,65,28,110,beijing?MUTED:0xff04242a,true);
        label(ctx,c,"Pechino",534,65,28,138,beijing?0xff04242a:MUTED,true);
        String city=beijing?"Pechino":"Jongno";
        String raw=ctx.getSharedPreferences(WeatherWidget.STORE,0).getString(beijing?"beijing":"seoul",null);
        if(raw==null){label(ctx,c,city+" · In attesa del meteo",50,240,40,620,MUTED,false);return;}
        JSONObject data=new JSONObject(raw),current=data.getJSONObject("current"),daily=data.getJSONObject("daily"),hours=data.getJSONObject("hourly");
        ZoneId zone=ZoneId.of(beijing?"Asia/Shanghai":"Asia/Seoul");
        long observed=current.getLong("time");
        boolean stale=System.currentTimeMillis()/1000-observed>5400;
        label(ctx,c,city+(stale?" · Dato precedente · ":" · Aggiornato alle ")+CLOCK.format(Instant.ofEpochSecond(observed).atZone(zone)),168,112,25,630,MUTED,false);
        int code=current.getInt("weather_code");
        label(ctx,c,Math.round(current.getDouble("temperature_2m"))+"°",45,255,140,432,WHITE,true);
        label(ctx,c,WeatherWidget.condition(code),48,305,40,530,WHITE,true);
        label(ctx,c,"Min "+Math.round(daily.getJSONArray("temperature_2m_min").getDouble(0))+"° · Max "+Math.round(daily.getJSONArray("temperature_2m_max").getDouble(0))+"°",48,344,30,480,MUTED,false);
        boolean day=current.getInt("is_day")==1;
        int atmosphere=!day?0x80354375:code>=95?0x80555172:code>=51?0x664a7293:code>=3?0x546c8596:0x55eacb8a;

        icon(c,661,196,64,code,day);
        JSONArray times=hours.getJSONArray("time");
        int index=0;while(index<times.length()&&times.getLong(index)<=observed)index++;
        for(int i=0;i<4;i++){
            int hour=index+i-1;if(i>0&&hour>=times.length())break;
            float x=70+i*268;
            String time=i==0?(stale?"Rilevato":"Adesso"):CLOCK.format(Instant.ofEpochSecond(times.getLong(hour)).atZone(zone));
            label(ctx,c,time,x,431,32,220,WHITE,true);
            icon(c,x+49,484,33,i==0?code:hours.getJSONArray("weather_code").getInt(hour),i==0?current.getInt("is_day")==1:hours.getJSONArray("is_day").getInt(hour)==1);
            label(ctx,c,Math.round(i==0?current.getDouble("temperature_2m"):hours.getJSONArray("temperature_2m").getDouble(hour))+"°",x+13,577,49,185,WHITE,true);
        }
    }
}
