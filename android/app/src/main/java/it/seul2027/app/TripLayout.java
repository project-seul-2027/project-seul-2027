package it.seul2027.app;

import android.content.Context;
import android.graphics.*;
import androidx.core.graphics.PathParser;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.*;
import java.util.Scanner;
import static java.lang.Math.*;

/** All coordinates are in launcher dp. Render at device density only once. */
final class TripLayout {
    private static final int BG=0xff06111b, WHITE=0xfff5f8fc, CYAN=0xff43dce7, MUTED=0xffa9c2da;
    private static final String PLANE="M21.8 2.2Q20 .4 17.5 3L13 7.4 3.2 5.6 1 7.7 9.5 12 5 17 1.8 16.7 .5 18l4 2 2 4 1.4-1.6-.4-3 5-4.6L16.8 23l2-2-1.9-10 4.5-4.6Q23.8 4 21.8 2.2Z";
    private static final String CALENDAR="M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18";
    private final Context context;
    private final Bitmap image;
    private final Canvas canvas;
    private final float w,h,p;
    private String value="Seul",unit="2027",detail="Ricordi",title="Rivivi il viaggio",
        shortTitle="Il nostro viaggio",location="Ricordi",date="1–20 marzo 2027",shortDate="1–20 marzo";

    TripLayout(Context context,int[] size) {
        this.context=context;
        w=max(40,size[0]); h=max(40,size[1]); p=min(23,max(5,min(w,h)*.085f));
        float scale=min(context.getResources().getDisplayMetrics().density,1400/max(w,h));
        image=Bitmap.createBitmap(round(w*scale),round(h*scale),Bitmap.Config.ARGB_8888);
        canvas=new Canvas(image);
        canvas.scale(scale,scale);
        canvas.drawColor(BG);
    }

    String populate(Instant now,long remaining) {
        if(remaining>0){
            long minutes=max(1,remaining/60000), hours=minutes/60, days=hours/24;
            long count=days>0?days:hours>0?hours:minutes;
            value=Long.toString(count);
            unit=days>0?(days==1?"giorno":"giorni"):hours>0?(hours==1?"ora":"ore"):(minutes==1?"minuto":"minuti");
            detail=days>0?hours%24+" h "+minutes%60+" min":hours>0?minutes%60+" min":"al ritrovo";
            title="Al ritrovo a Malpensa T1 "+(count==1?"manca":"mancano");
            shortTitle="Ritrovo a Malpensa T1";
            location="Malpensa T1";
            date="1 marzo 2027 · 10:00"; shortDate="1 mar · 10:00";
            return "today";
        }
        LocalDate today=now.atZone(ZoneId.of("Asia/Seoul")).toLocalDate();
        try(Scanner input=new Scanner(context.getAssets().open("trip-widget.json"),"UTF-8").useDelimiter("\\A")){
            JSONArray days=new JSONArray(input.next());
            for(int i=0;i<days.length();i++){
                JSONObject day=days.getJSONObject(i);
                if(!today.toString().equals(day.getString("date"))) continue;
                value=(i+1)+"°"; unit="giorno"; detail="di "+days.length();
                title=shortTitle=day.optString("widgetTitle",day.getString("title"));
                location="In viaggio"; shortDate=today.getDayOfMonth()+" marzo"; date=shortDate+" 2027";
                return "itinerary";
            }
        } catch(Exception error){
            android.util.Log.w("TripLayout","Itinerario non disponibile",error);
            title=shortTitle="Apri il viaggio"; detail=location="Oggi";
            return "today";
        }
        return "recap";
    }

    String description(){return title+", "+value+" "+unit+", "+detail+", "+date;}

    private float text(String s,float x,float y,float size,int weight,int color,float limit){
        Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
        pen.setTypeface(context.getResources().getFont(R.font.outfit));
        pen.setFontVariationSettings("'wght' "+weight);
        pen.setColor(color);
        pen.setTextSize(size);
        pen.setTextSize(size*min(1,limit/pen.measureText(s)));
        canvas.drawText(s,x,y-(pen.ascent()+pen.descent())/2,pen);
        return pen.measureText(s);
    }

    private void icon(String path,float x,float y,float size,boolean stroke){
        Paint pen=new Paint(Paint.ANTI_ALIAS_FLAG);
        pen.setColor(CYAN);
        if(stroke){pen.setStyle(Paint.Style.STROKE);pen.setStrokeWidth(2);pen.setStrokeCap(Paint.Cap.ROUND);}
        canvas.save(); canvas.translate(x,y-size/2); canvas.scale(size/24,size/24);
        canvas.drawPath(PathParser.createPathFromPathData(path),pen);
        canvas.restore();
    }

    private void scene(float width,float bottom,boolean square){
        float a=width*.884f,left=w-width;
        try(java.io.InputStream stream=context.getAssets().open("widget-design/trip-scene.png")){
            Bitmap art=BitmapFactory.decodeStream(stream);
            if(art==null)return;
            Paint pen=new Paint(Paint.FILTER_BITMAP_FLAG);
            if(square)pen.setAlpha(184);
            canvas.drawBitmap(art,null,new RectF(left,bottom-a,w,bottom),pen);
            art.recycle();
            pen.setAlpha(255);
            for(float[] edge:new float[][]{{left,bottom,left+width*.24f,bottom},{w,bottom-a,w,bottom-a*.85f},{w,bottom,w,bottom-a*.115f}}){
                pen.setShader(new LinearGradient(edge[0],edge[1],edge[2],edge[3],BG,BG&0xffffff,Shader.TileMode.CLAMP));
                canvas.drawRect(left-.5f,bottom-a-.5f,w,bottom+.5f,pen);
            }
        }catch(java.io.IOException e){android.util.Log.w("TripLayout","Paesaggio non disponibile",e);}
    }

    private void brand(float y,float size,boolean full){
        icon(PLANE,p,y,size*1.35f,false);
        float x=p+size*1.8f,limit=w*.64f-size*1.8f;
        text("Seul 2027",x,y-(full?size*.35f:0),size,660,WHITE,limit);
        if(full)text("Viaggio di gruppo",x,y+size*.63f,size*.7f,410,MUTED,limit);
    }

    private void footer(float y,float size,float span){
        icon(CALENDAR,p,y,size,true);
        text(date,p+size*1.4f,y,size*.89f,460,WHITE,span-size*1.4f);
    }

    private void pair(float x,float y,float span,float height){
        float n=text(value,x,y,height,710,CYAN,span*.48f);
        float start=x+n+span*.045f;
        text(unit,start,y-height*.13f,height*.41f,650,WHITE,x+span-start);
        text(detail,start,y+height*.237f,height*.235f,460,MUTED,x+span-start);
    }

    Bitmap render(){
        float ratio=w/h;
        if(w<120 && h<120){
            icon(PLANE,p,h*.18f,w*.17f,false);
            text("Seul",p+w*.21f,h*.18f,min(13,h*.18f),600,WHITE,w*.55f);
            text(value,p,h*.52f,h*.43f,700,CYAN,w-2*p);
            text(value.equals("Seul")?detail:unit,p,h*.84f,h*.16f,540,WHITE,w-2*p);
        }else if(h<115 && ratio>=2.6f){
            scene(h*1.06f,h*.98f,false);
            brand(h*.27f,min(w*.046f,h*.205f),false);
            text(location,p,h*.66f,h*.16f,480,MUTED,w*.30f);
            pair(w*.37f,h*.48f,w*.40f,h*.59f);
        }else if(h<120 && ratio>=1.24f){
            scene(min(w*.375f,h*.92f),h*.99f,false);
            brand(h*.18f,min(w*.069f,h*.16f),false);
            pair(p,h*.53f,w*.635f,h*.41f);
            text(shortDate,p,h*.84f,h*.12f,470,WHITE,w*.56f);
        }else if(ratio<.81f){
            scene(min(w,h*.35f),h*.99f,false);
            icon(PLANE,p,h*.10f,min(24,w*.22f),false);
            text("Seul 2027",p+w*.25f,h*.10f,17,640,WHITE,w*.62f);
            text(value,p,h*.27f,h*.235f,710,CYAN,w-2*p);
            text(unit,p,h*.41f,min(28,w*.235f),630,WHITE,w-2*p);
            text(detail,p,h*.52f,min(20,w*.17f),450,MUTED,w-2*p);
            text(shortDate,p,h*.63f,min(16,w*.145f),480,WHITE,w-2*p);
        }else if(ratio<1.24f){
            scene(min(w*.59f,h*.46f),h*.99f,true);
            brand(h*.14f,w*.098f,true);
            text(shortTitle,p,h*.30f,w*.077f,470,WHITE,w*.82f);
            pair(p,h*.49f,w*.8f,min(h*.32f,w*.34f));
            footer(h*.69f,w*.072f,w*.62f);
        }else{
            scene(min(w*.46f,h*1.07f),h*.97f,false);
            brand(h*.145f,min(23,min(h*.09f,w*.066f)),true);
            text(title,p,h*.33f,h*.078f,470,WHITE,w*.65f);
            pair(p-1,h*.575f,w*.54f,min(h*.45f,w*.22f));
            footer(h*.865f,h*.082f,w*.56f);
        }
        return image;
    }
}
