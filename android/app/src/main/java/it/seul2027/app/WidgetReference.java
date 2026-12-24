package it.seul2027.app;

import android.content.Context;

import android.graphics.*;

final class WidgetReference {

 static Bitmap render(Context context,String mode,int width,int height,String value,String timer){

  float density=context.getResources().getDisplayMetrics().density;

  float scale=Math.min(density,Math.min(2048f/Math.max(1,width),2048f/Math.max(1,height)));

  Bitmap out=Bitmap.createBitmap(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)),Bitmap.Config.ARGB_8888);

  Canvas c=new Canvas(out);c.drawColor(mode.equals("trip") ? 0xff0a1119 : 0xff07131d);

  try (java.io.InputStream stream = context.getAssets().open("widget-design/" + mode + ".png")) {
   Bitmap background = BitmapFactory.decodeStream(stream);
   try {
    compose(context, c, background, mode, out.getWidth(), out.getHeight(), value, timer);
   } finally {
    background.recycle();
   }
  } catch (java.io.IOException error) {
   android.util.Log.w("WidgetReference", "Missing widget artwork", error);
  }
  return out;

 }

 // Scale each section uniformly, then distribute those sections across the available frame.
 private static void place(Canvas canvas, Bitmap art, Rect source, RectF slot) {
  float scale = Math.min(slot.width() / source.width(), slot.height() / source.height());
  if (scale <= 0) return;
  float halfWidth = source.width() * scale / 2;
  float halfHeight = source.height() * scale / 2;
  RectF target = new RectF(slot.centerX() - halfWidth, slot.centerY() - halfHeight,
      slot.centerX() + halfWidth, slot.centerY() + halfHeight);
  float fade = Math.min(target.width(), target.height()) * .08f;
  int layer = canvas.saveLayer(target, null);
  canvas.drawBitmap(art, source, target, new Paint(Paint.FILTER_BITMAP_FLAG));
  Paint mask = new Paint();
  mask.setXfermode(new PorterDuffXfermode(PorterDuff.Mode.DST_IN));
  int[] alpha = {0, 0xff000000, 0xff000000, 0};
  float horizontal = fade / target.width();
  float vertical = fade / target.height();
  mask.setShader(new LinearGradient(target.left, 0, target.right, 0, alpha,
      new float[]{0, horizontal, 1 - horizontal, 1}, Shader.TileMode.CLAMP));
  canvas.drawRect(target, mask);
  mask.setShader(new LinearGradient(0, target.top, 0, target.bottom, alpha,
      new float[]{0, vertical, 1 - vertical, 1}, Shader.TileMode.CLAMP));
  canvas.drawRect(target, mask);
  canvas.restoreToCount(layer);
 }

 private static void compose(Context context, Canvas canvas, Bitmap art, String mode,
                             float width, float height, String value, String timer) {
  boolean trip = mode.equals("trip");
  boolean wide = width / height > 2.8f;
  float pad = Math.min(width, height) * .055f;
  float headerBottom = height * (wide ? .30f : .38f);
  if (trip) {
   float aspect = width / height;
   if (aspect >= 1.8f && aspect <= 2.6f) {
    // At the reference proportions, keep the full card and its typography intact.
    float scale = Math.min(width / art.getWidth(), height / art.getHeight());
    canvas.save();
    canvas.translate((width - art.getWidth() * scale) / 2,
        (height - art.getHeight() * scale) / 2);
    canvas.scale(scale, scale);
    place(canvas, art, new Rect(0, 0, art.getWidth(), art.getHeight()),
        new RectF(0, 0, art.getWidth(), art.getHeight()));
    draw(context, canvas, value, 44, 349, 211, 0xff38dcea, 244);
    draw(context, canvas, timer, 322, 328, 43, 0xffa5bad0, 237);
    canvas.restore();
    return;
   }

   float sceneLeft = width * .59f;
   try (java.io.InputStream stream = context.getAssets().open("widget-design/trip-scene.png")) {
    Bitmap scene = BitmapFactory.decodeStream(stream);
    try {
     place(canvas, scene, new Rect(0, 0, scene.getWidth(), scene.getHeight()),
         new RectF(sceneLeft, pad, width, height - pad));
    } finally {
     scene.recycle();
    }
   } catch (java.io.IOException error) {
    android.util.Log.w("WidgetReference", "Missing countdown scene", error);
   }
   place(canvas, art, new Rect(42, 28, 365, 101),
       new RectF(pad, pad, width * .43f, height * .23f));
   place(canvas, art, new Rect(48, 129, 624, 173),
       new RectF(pad, height * .26f, sceneLeft, height * .37f));
   place(canvas, art, new Rect(295, 188, 566, 294),
       new RectF(width * .29f, height * .41f, width * .58f, height * .68f));
   draw(context, canvas, value, pad, height * .75f, height * .41f, 0xff38dcea, width * .23f);
   draw(context, canvas, timer, width * .31f, height * .75f, height * .085f, 0xffa5bad0, width * .26f);
   place(canvas, art, new Rect(49, 373, 435, 417),
       new RectF(pad, height * .82f, sceneLeft, height - pad));
   return;
  }
  boolean clocks = mode.equals("clocks");
  place(canvas, art, new Rect(25, 27, 445, 99),
      new RectF(pad, pad, width * .84f, headerBottom));
  int count = clocks ? 3 : 4;
  float cell = width / count;
  String[] zones = {"Europe/Rome", "Asia/Shanghai", "Asia/Seoul"};
  for (int i = 0; i < count; i++) {
   float left = i * cell + pad / 2;
   float right = (i + 1) * cell - pad / 2;
   if (clocks) {
    int x = i * 161;
    place(canvas, art, new Rect(x + 24, 144, x + 145, 178),
        new RectF(left, headerBottom, right, height * .62f));
    String time = java.time.ZonedDateTime.now(java.time.ZoneId.of(zones[i]))
        .format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"));
    Paint paint = WidgetTypography.paint(context, Math.min(height * .20f, cell * .28f), 0xfff5f5f6);
    paint.setFontVariationSettings("'wght' 650");
    paint.setTextAlign(Paint.Align.CENTER);
    canvas.drawText(time, (left + right) / 2, height * .85f, paint);
   } else {
    int x = 20 + i * 115;
    place(canvas, art, new Rect(x, 123, x + 105, 250),
        new RectF(left, headerBottom, right, height - pad));
   }
  }
 }

 static void draw(Context context,Canvas c,String text,float x,float y,float size,int color,float max){Paint p=WidgetTypography.paint(context,size,color);p.setFontVariationSettings("'wght' 650");if(max<=0)return;float measured=p.measureText(text);if(measured>max)p.setTextSize(size*max/measured);c.drawText(text,x,y,p);}

}

