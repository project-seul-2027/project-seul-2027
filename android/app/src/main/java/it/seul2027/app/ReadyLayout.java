package it.seul2027.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.*;
import android.text.*;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.graphics.PathParser;
import java.io.InputStream;
import java.util.Scanner;
import org.json.*;

final class ReadyLayout {
    private static final int CYAN=0xff43dce7, WHITE=0xfff5f8fc, MUTED=0xffa9c2da;
    private static final String COMPASS="M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0 -18M15.8 8.2l-2 5.6-5.6 2 2-5.6Z";
    private static final String MAP="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16m6-14v16";
    private static final String HOME="M3 11l9-8 9 8v9h-6v-6H9v6H3Z";
    private static final String GROUP="M9 5a3 3 0 1 0 0 6a3 3 0 1 0 0-6M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m1-15a3 3 0 0 1 0 6m5 9v-2a5 5 0 0 0-3-4.6";
    private static final String PIN="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0ZM12 7a3 3 0 1 0 0 6a3 3 0 1 0 0-6";
    private static final String PHOTO="M3 4H21V20H3ZM4 17l5-5 3 3 3-4 5 6";
    private final Context ctx;
    private final RemoteViews views;
    private final float w,h,density,pad;
    private final Canvas canvas;
    private final Bitmap image;
    private String clock="", title="Apri il programma", meeting="", action;
    final String primaryPage,home;
    boolean finished;

    ReadyLayout(Context context,RemoteViews remote,int id){
        ctx=context;
        views=remote;
        int[] size=WidgetSize.of(ctx,id);
        w=Math.max(40,size[0]);
        h=Math.max(40,size[1]);
        density=ctx.getResources().getDisplayMetrics().density;
        pad=Math.min(Math.min(w,h)*.15f,Math.min(h<205?12:22,Math.max(6,w*.052f)));
        float scale=Math.min(density,1400/Math.max(w,h));
        image=Bitmap.createBitmap(Math.round(w*scale),Math.round(h*scale),Bitmap.Config.ARGB_8888);
        canvas=new Canvas(image);
        canvas.scale(scale,scale);
        long now=System.currentTimeMillis();
        readStop(now);
        SharedPreferences prefs=ctx.getSharedPreferences("widget-ready",0);
        home=prefs.getString("home","acc_d");
        if(!finished && prefs.getLong("until",0)>now)meeting=prefs.getString("label","");
        String stop=prefs.getString("stop","");
        boolean route=!stop.isEmpty() && now-prefs.getLong("saved",0)<3600000;
        primaryPage=finished?"recap":route?"map&destination="+android.net.Uri.encode(stop):"itinerary";
        action=finished?"Ricordi":route?"Percorso":"Itinerario";
    }

    private void readStop(long now){
        try(InputStream in=ctx.getAssets().open("ready-stops.json");
            Scanner reader=new Scanner(in,"UTF-8").useDelimiter("\\A")){
            JSONArray stops=new JSONArray(reader.next());
            for(int i=0;i<stops.length();i++){
                JSONObject next=stops.getJSONObject(i);
                if(next.getLong("ts")<now)continue;
                clock=next.getString("clock");
                title=next.getString("title");
                return;
            }
            if(stops.length()>0){
                finished=true;
                title="Viaggio concluso";
            }
        }catch(Exception e){android.util.Log.w("ReadyWidget","Itinerario non disponibile",e);}
    }

    private TextPaint paint(float size,int color,int weight){
        TextPaint p=new TextPaint(WidgetTypography.paint(ctx,size,color));
        p.setFontVariationSettings("'wght' "+weight);
        return p;
    }

    private float line(String value,float x,float center,float width,float size,int color,int weight){
        TextPaint p=paint(size,color,weight);
        float measured=p.measureText(value);
        if(measured>width)p.setTextSize(size*width/measured);
        canvas.drawText(value,x,center-(p.ascent()+p.descent())/2,p);
        return p.measureText(value);
    }

    private void icon(String path,float x,float y,float size){
        Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
        pen.setStyle(Paint.Style.STROKE);
        pen.setStrokeJoin(Paint.Join.ROUND);
        pen.setStrokeCap(Paint.Cap.ROUND);
        pen.setStrokeWidth(1.75f);
        pen.setColor(CYAN);
        canvas.save();
        canvas.translate(x,y-size/2);
        canvas.scale(size/24,size/24);
        canvas.drawPath(PathParser.createPathFromPathData(path),pen);
        canvas.restore();
    }

    private void temple(float left,float top,float bottom){
        if(bottom-top<29 || w-left<36 || finished)return;
        try(InputStream in=ctx.getAssets().open("widget-design/ready-temple.png")){
            Bitmap art=BitmapFactory.decodeStream(in);
            float scale=Math.min((w-left)/art.getWidth(),(bottom-top)/art.getHeight());
            canvas.drawBitmap(art,null,new RectF(w-art.getWidth()*scale,bottom-art.getHeight()*scale,w,bottom),new Paint(3));
            art.recycle();
        }catch(java.io.IOException e){android.util.Log.w("ReadyWidget","Temple",e);}
    }

    private String compactTitle(){
        switch(title){
            case "Ritrovo al T1, banchi Air China":return "Ritrovo al T1";
            case "Ultima uscita a Kondae, rientro entro le 22:30":return "Kondae · rientro 22:30";
            case "Ritiro bagaglio e poi a piedi al T1":return "Bagagli e T1";
            case "Namsan a piedi, Myeongdong e Insadong":return "Namsan e dintorni";
            case "Arrivare al T1 entro le 10:00":return "T1 entro le 10:00";
            default:return title;
        }
    }

    private StaticLayout wrap(String value,int width,float size,int lines){
        return StaticLayout.Builder.obtain(value,0,value.length(),paint(size,WHITE,580),width)
            .setIncludePad(false).setMaxLines(lines).setEllipsize(TextUtils.TruncateAt.END).build();
    }

    private void content(float left,float top,float right,float bottom,boolean strip,boolean portrait){
        float width=right-left,height=bottom-top;
        boolean numeric=clock.matches("[0-9]{1,2}:[0-9]{2}");
        float font=Math.min(24,Math.max(11,Math.min(w*.08f,h*.095f)));
        float timeSize=numeric?Math.min(52,Math.min(w*.25f,h*.2f)):Math.min(20,Math.max(11,w*.075f));
        float timeHeight=0;
        if(!clock.isEmpty()){
            if(strip){
                float used=line(clock,left,(top+bottom)/2,width*.42f,numeric?29:15,CYAN,680);
                left+=used+9;
                width=right-left;
            }else{
                timeSize=Math.min(timeSize,Math.min(height*.43f,timeSize*width/paint(timeSize,CYAN,680).measureText(clock)));
                timeHeight=timeSize+4;
            }
        }
        int lines=h>=220||portrait?3:2;
        int span=Math.max(1,(int)width);
        StaticLayout layout=wrap(title,span,font,lines);
        if(layout.getEllipsisCount(layout.getLineCount()-1)>0 || layout.getHeight()>height-timeHeight){
            String shortText=compactTitle();
            do{
                layout=wrap(shortText,span,font,lines);
                if(layout.getHeight()<=height-timeHeight)break;
                if(font>12)font--;
                else if(lines>1)lines--;
                else font--;
            }while(font>=7);
        }
        float y=portrait?top:top+Math.max(0,(height-timeHeight-layout.getHeight())/2);
        if(timeHeight>0)line(clock,left,y+timeSize/2,width,timeSize,CYAN,680);
        canvas.save();
        canvas.translate(left,y+timeHeight);
        layout.draw(canvas);
        canvas.restore();
        if(portrait)temple(pad,y+timeHeight+layout.getHeight()+4,bottom);
    }

    private void controls(int count,float left,float top,float right,float bottom){
        views.setViewVisibility(R.id.panel_controls,count==0?View.GONE:View.VISIBLE);
        views.setViewVisibility(R.id.action_home,count==3?View.VISIBLE:View.GONE);
        views.setViewVisibility(R.id.action_group,count==3?View.VISIBLE:View.GONE);
        views.setContentDescription(R.id.action_route,action);
        if(count==0)return;
        views.setViewPadding(R.id.panel_controls,Math.round(left*density),Math.round(top*density),
            Math.round((w-right)*density),Math.round((h-bottom)*density));
        String[] names={action,"Casa","Gruppo"};
        String[] paths={finished?PHOTO:MAP,HOME,GROUP};
        float cell=(right-left)/count;
        Paint fill=new Paint(3);
        fill.setColor(0xff122534);
        for(int i=0;i<count;i++){
            float mid=left+cell*(i+.5f),cy=(top+bottom)/2;
            canvas.drawRoundRect(left+i*cell+2,top,left+(i+1)*cell-2,bottom,8,8,fill);
            float font=Math.min(14,Math.max(10,w*.041f));
            float symbol=Math.min(20,Math.max(15,w*.063f));
            float length=paint(font,WHITE,540).measureText(names[i]);
            if(cell<length+symbol+14){
                icon(paths[i],mid-8,cy-7,16);
                float span=Math.min(cell-7,paint(10,WHITE,540).measureText(names[i]));
                line(names[i],mid-span/2,cy+10,span,10,WHITE,540);
            }else{
                float start=mid-(symbol+5+length)/2;
                icon(paths[i],start,cy,symbol);
                line(names[i],start+symbol+5,cy,length,font,WHITE,540);
            }
        }
    }

    void draw(){
        canvas.drawColor(0xff050f18);
        boolean strip=h<111 && w>=235;
        boolean portrait=w/h<.79f && h>=134;
        boolean wide=(w/h>=1.26f && h>=134) || (!portrait && h>=208);
        boolean triple=!finished && ((w>=222&&h>=146)||(w>=154&&h>=224));
        boolean single=(strip&&w>=290&&h>=58)||(w>=144&&h>=145)||(portrait&&w>=80&&h>=225);
        int count=triple?3:single?1:0;
        float left=pad,right=w-pad,top=pad,bottom=h-pad;
        if(strip){
            icon(COMPASS,left,h/2,16);
            left+=22;
            if(count>0){
                controls(1,right-95,h/2-22,right,h/2+22);
                right-=102;
            }
        }else{
            if(count>0){
                controls(count,left,bottom-44,right,bottom);
                bottom-=49;
            }
            if(bottom-top>=63){
                float size=Math.max(13,Math.min(20,w*.051f));
                icon(COMPASS,left,top+size/2,size);
                if(w>=135)line("Pronti a uscire",left+size+5,top+size/2,
                    (wide?w*.63f:right)-left-size-5,size,WHITE,630);
                top+=size+5;
            }
            if(!meeting.isEmpty() && w>=155 && bottom-top>=87){
                icon(PIN,left,bottom-7,14);
                TextPaint p=paint(Math.min(14,Math.max(11,w*.036f)),MUTED,480);
                String label=meeting.matches("^[0-9]{1,2}:[0-9]{2}.*")?meeting:"Punto fisso · "+meeting;
                canvas.drawText(TextUtils.ellipsize(label,p,right-left-19,TextUtils.TruncateAt.END).toString(),
                    left+19,bottom-7-(p.ascent()+p.descent())/2,p);
                bottom-=19;
            }
            if(wide&&!finished){
                temple(w*.64f,pad,bottom);
                right=w*.63f;
            }
        }
        if(count==0)controls(0,0,0,0,0);
        content(left,top,right,bottom,strip,portrait);
        views.setContentDescription(R.id.panel_root,clock+" "+title+" "+meeting);
        views.setImageViewBitmap(R.id.panel_image,image);
    }
}
