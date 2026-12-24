package it.seul2027.app;
import android.content.Context;
import android.graphics.*;
import android.text.TextUtils;
import android.widget.RemoteViews;

/** Load the real font in our process, before the launcher's restricted inflation. */
final class WidgetTypography {
    static Paint paint(Context context,float pixels,int color) {
        Paint p=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.SUBPIXEL_TEXT_FLAG);
        p.setTypeface(context.getResources().getFont(R.font.outfit));
        p.setFontVariationSettings("'wght' " + (pixels>60?300:400));
        p.setFontFeatureSettings("tnum");
        p.setTextSize(pixels);p.setColor(color);return p;
    }
    static void text(Context context,RemoteViews views,int id,String text,float sp,int maxWidthDp) {
        float density=context.getResources().getDisplayMetrics().density;
        float scale=Math.min(3,density);
        Paint p=paint(context,sp*scale*context.getResources().getConfiguration().fontScale,0xffeaf0f6);
        float max=Math.max(24,maxWidthDp*scale);
        while(p.measureText(text)>max && p.getTextSize()>12*scale)p.setTextSize(p.getTextSize()*.96f);
        String visible=TextUtils.ellipsize(text,new android.text.TextPaint(p),max,TextUtils.TruncateAt.END).toString();
        Paint.FontMetrics f=p.getFontMetrics();int w=Math.max(1,(int)Math.ceil(Math.min(max,p.measureText(visible))+4)),h=Math.max(1,(int)Math.ceil(f.descent-f.ascent+4));
        Bitmap image=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        image.setDensity(Math.round(scale*160));
        new Canvas(image).drawText(visible,2,2-f.ascent,p);
        views.setImageViewBitmap(id,image);views.setContentDescription(id,text);
    }
    static Bitmap weather(Context context,int width,int height,String temperature,String condition,String updated) {
        float scale=Math.min(2f,Math.min(720f/Math.max(1,width),800f/Math.max(1,height)));
        int w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
        Bitmap image=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);Canvas c=new Canvas(image);
        if(height<115){
            float pad=10*scale;
            Paint number=paint(context,Math.min(height*.52f,width*.22f)*scale,0xffeaf0f6);
            c.drawText(temperature,pad,h*.65f,number);
            Paint label=paint(context,Math.min(14,height*.20f)*scale,0xffeaf0f6);
            c.drawText("Seul · "+condition,w*.32f,h*.38f,label);
            Paint stamp=paint(context,Math.min(10,height*.14f)*scale,0xffb5c3d1);
            c.drawText(TextUtils.ellipsize(updated,new android.text.TextPaint(stamp),w*.65f-pad,TextUtils.TruncateAt.END).toString(),w*.32f,h*.72f,stamp);
            return image;
        }
        float pad=(height<150?10:18)*scale;
        boolean portrait=height>width*.85;
        float available=portrait?w-2*pad:w*.50f-pad;
        Paint big=paint(context,Math.min(130,Math.max(38,Math.min(width*.42f,height*.39f)))*scale,0xffeaf0f6);
        while(big.measureText(temperature)>available && big.getTextSize()>20*scale)big.setTextSize(big.getTextSize()*.95f);
        Paint body=paint(context,Math.min(21,Math.max(13,width*.054f))*scale,0xffeaf0f6),small=paint(context,Math.min(16,Math.max(10,width*.038f))*scale,0xffb5c3d1);
        float block=big.getTextSize()*1.25f+64*scale;
        float y=portrait?Math.max(pad,h-pad-block):Math.max(pad,(h-block)/2);
        c.drawText("Seul",pad,y+14*scale,body);y+=24*scale;
        c.drawText(temperature,pad,y-big.getFontMetrics().ascent,big);y+=big.getTextSize()*1.25f;
        c.drawText(TextUtils.ellipsize(condition,new android.text.TextPaint(body),available,TextUtils.TruncateAt.END).toString(),pad,y+10*scale,body);
        c.drawText(TextUtils.ellipsize(updated,new android.text.TextPaint(small),w-2*pad,TextUtils.TruncateAt.END).toString(),pad,Math.min(h-pad,y+30*scale),small);
        return image;
    }
}
