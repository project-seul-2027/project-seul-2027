package it.seul2027.app;

import android.content.Context;
import android.graphics.*;
import android.widget.RemoteViews;
import androidx.core.graphics.PathParser;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import org.json.JSONObject;
import static java.lang.Math.*;

final class HomePanel {
    private static final String[] CITIES={"Milano","Pechino","Seul"};
    private static final String[] ZONES={"Europe/Rome","Asia/Shanghai","Asia/Seoul"};
    private static final String[] LABELS={"Oggi","Mappa","Wallet","Gruppo"};
    private static final int[] HITS={R.id.hit_today,R.id.hit_map,R.id.hit_wallet,R.id.hit_group};
    private final Context context;
    private final RemoteViews views;
    private final float w,h,pad,density;
    private final Bitmap image;
    private final Canvas canvas;
    private JSONObject icons;

    HomePanel(Context ctx,RemoteViews remote,int[] size){
        context=ctx;
        views=remote;
        w=max(40,size[0]);
        h=max(40,size[1]);
        pad=min(22,max(4,min(w,h)*.08f));
        density=ctx.getResources().getDisplayMetrics().density;
        float scale=min(density,1400/max(w,h));
        image=Bitmap.createBitmap(round(w*scale),round(h*scale),Bitmap.Config.ARGB_8888);
        canvas=new Canvas(image);
        canvas.scale(scale,scale);
        canvas.drawColor(0xff050f18);
        try(Scanner input=new Scanner(ctx.getAssets().open("home-icons.json"),"UTF-8").useDelimiter("\\A")){
            icons=new JSONObject(input.next());
        }catch(Exception e){android.util.Log.e("HomePanel","Icone mancanti",e);}
    }

    private void icon(String name,float x,float y,float size){
        if(icons==null)return;
        Paint pen=new Paint(3);
        pen.setStyle(Paint.Style.STROKE);
        pen.setStrokeCap(Paint.Cap.ROUND);
        pen.setStrokeJoin(Paint.Join.ROUND);
        pen.setColor(0xff43dce7);
        pen.setStrokeWidth(1.85f);
        canvas.save();
        canvas.translate(x-size/2,y-size/2);
        canvas.scale(size/24,size/24);
        canvas.drawPath(PathParser.createPathFromPathData(icons.optString(name)),pen);
        canvas.restore();
    }

    private void text(String value,float x,float y,float size,float width,int weight,Paint.Align align){
        Paint pen=WidgetTypography.paint(context,size,weight==400?0xffabc3dc:0xfff5f8fc);
        pen.setFontVariationSettings("'wght' "+weight);
        pen.setTextAlign(align);
        pen.setTextSize(size*min(1,width/pen.measureText(value)));
        canvas.drawText(value,x,y-(pen.ascent()+pen.descent())/2,pen);
    }

    Bitmap render(boolean clock){
        float top=pad;
        if((w>=145&&h>=125)||(w>=305&&h>=84)){
            boolean sub=h>=142&&w>=208;
            float b=min(25,min(w/(sub?13.5f:11),h*.17f));
            float height=b*(sub?2.03f:1.5f);
            icon(clock?"clock":"pin",pad+b*.75f,pad+height/2,b*1.5f);
            float x=pad+2.02f*b;
            text(clock?"Ore nel mondo":"Accesso rapido",x,pad+(sub?b*.52f:height/2),b,w-pad-x,640,Paint.Align.LEFT);
            if(sub)text(clock?"Il nostro viaggio, tre orari":"Tutto per il viaggio a Seul",x,pad+b*1.62f,b*.73f,w-pad-x,400,Paint.Align.LEFT);
            top+=height+min(h*.075f,20);
        }
        if(clock)clocks(top);else shortcuts(top);
        return image;
    }

    private void clocks(float top){
        boolean vertical=w/h<1.26f||w<157;
        boolean inline=vertical&&((w/h>.52f&&w>=125)||w>=215||h<104);
        float inner=w-pad*2,area=h-pad-top;
        float cw=vertical?inner:inner/3,ch=vertical?area/3:area;
        float time=min(54,min(inner*(inline?.165f:vertical?.32f:.096f),ch*(inline?.57f:.42f)));
        float label=min(25,time*(inline?.61f:.68f)),gap=min(time*.22f,10);
        Paint rule=new Paint(3);
        rule.setColor(0xff20384b);
        rule.setStrokeWidth(1);
        Instant now=Instant.now();
        DateTimeFormatter format=DateTimeFormatter.ofPattern("HH:mm",Locale.ITALY);
        for(int i=0;i<3;i++){
            float x=pad+(vertical?0:i*cw),y=top+(vertical?i*ch:0);
            if(i>0)canvas.drawLine(x,y,x+(vertical?cw:0),y+(vertical?0:ch),rule);
            String value=format.format(now.atZone(ZoneId.of(ZONES[i])));
            if(inline){
                text(CITIES[i],x+cw*.04f,y+ch/2,label,cw*.42f,440,Paint.Align.LEFT);
                text(value,x+cw*.96f,y+ch/2,time,cw*.47f,670,Paint.Align.RIGHT);
            }else{
                text(CITIES[i],x+cw/2,y+(ch-time-gap)/2,label,cw*.94f,440,Paint.Align.CENTER);
                text(value,x+cw/2,y+(ch+label+gap)/2,time,cw*.94f,670,Paint.Align.CENTER);
            }
        }
    }

    private void shortcuts(float top){
        int columns=w/h<.58f?1:(w<150||w/h<1.38f)?2:4;
        int rows=4/columns;
        float area=h-pad-top,inner=w-2*pad;
        float gap=max(2,min(12,min(w*.022f,area*.085f)));
        float cw=(inner+gap)/columns-gap,ch=(area+gap)/rows-gap;
        boolean label=!(h<104&&w<134)&&ch>=32&&cw>=38;
        float font=min(19,min(cw/3.8f,ch*.28f));
        float size=min(44,min(cw*.56f,ch*(label?.50f:.65f)));
        if(columns==1){
            size=min(36,min(ch*.60f,inner*.27f));
            font=min(19,min(inner*.155f,ch*.37f));
        }
        if(columns==2&&label)size=min(size,ch-font*1.1f-gap-4);
        Paint fill=new Paint(3);
        fill.setColor(0xff122534);
        float radius=min(15,ch*.23f);
        for(int i=0;i<4;i++){
            float x=pad+(i%columns)*(cw+gap),y=top+(i/columns)*(ch+gap);
            float tile=columns==4&&label?ch-font*1.08f-gap:ch;
            canvas.drawRoundRect(x,y,x+cw,y+tile,radius,radius,fill);
            float cx=x+cw/2,cy=y+tile/2;
            if(label&&columns==1){
                icon(LABELS[i],x+cw*.23f,cy,size);
                text(LABELS[i],x+cw*.42f,cy,font,cw*.55f,440,Paint.Align.LEFT);
            }else{
                boolean stacked=columns==2&&label;
                icon(LABELS[i],cx,cy-(stacked?(font+gap)/2:0),min(size,tile));
                if(label)text(LABELS[i],cx,stacked?cy+(size+gap)/2:y+ch-font*.54f,font,cw*.97f,440,Paint.Align.CENTER);
            }
            views.setViewPadding(HITS[i],round(x*density),round(y*density),
                round((w-x-cw)*density),round((h-y-ch)*density));
        }
    }
}
