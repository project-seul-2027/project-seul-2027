import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
const dir='android/app/src/main/assets/widget-design';await mkdir(dir,{recursive:true});
const fontfile='android/app/src/main/res/font/outfit.ttf';
const assets={};
// Keep the approved artwork at its original resolution. Clear only the live
// values, interpolating the adjacent background independently for each row.
const reference = new URL('./widget-reference.png', import.meta.url);
const cards = [
  ['trip', 100, 188, 995, 453, 49, [[41,192,251,164],[316,289,241,49]]],
  ['clocks', 101, 677, 486, 289, 46, [[29,194,116,43],[183,194,124,43],[346,194,121,43]]],
  ['shortcuts', 612, 677, 486, 289, 46, []],
];
for (const [name,left,top,width,height,radius,fields] of cards) {
  const pixels = await sharp(fileURLToPath(reference)).extract({left,top,width,height}).removeAlpha().raw().toBuffer();
  for (const [x,y,w,h] of fields) {
    for(let row=y;row<y+h;row++){
      const offset=(row*width+x)*3;
      for(let column=0;column<w;column++){
        const mix=(column+1)/(w+1);
        for(let channel=0;channel<3;channel++){
          pixels[offset+column*3+channel]=Math.round(pixels[offset-3+channel]*(1-mix)+pixels[offset+w*3+channel]*mix);
        }
      }
    }
  }
  // The scene is also reused independently in responsive layouts.
  // Remove lettering from its copy before blending its edges into the card.
  if (name === 'trip') {
    const scene = Buffer.from(pixels);
    for (let y = 124; y < 288; y++) {
      const right = y < 179 ? 628 : 560;
      for (let x = 540; x < right; x++) {
        const offset = (y * width + x) * 3;
        const sample = (y * width + right) * 3;
        scene.copy(scene, offset, sample, sample + 3);
      }
    }
    const clean = await sharp(scene, {raw:{width,height,channels:3}})
      .extract({left:540,top:20,width:455,height:402}).ensureAlpha().raw().toBuffer();
    for(let y=0;y<402;y++) {
      for(let x=0;x<455;x++) {
        const edge=Math.min(1,x/42,y/21,(401-y)/26,(454-x)/12);
        clean[(y*455+x)*4+3]=Math.round(255*edge);
      }
    }
    const png=await sharp(clean,{raw:{width:455,height:402,channels:4}}).png().toBuffer();
    await writeFile(`${dir}/trip-scene.png`,png);
  }
  const mask=Buffer.from(`<svg width="${width}" height="${height}"><rect width="100%" height="100%" rx="${radius}" fill="white"/></svg>`);
  const png=await sharp(pixels,{raw:{width,height,channels:3}}).composite([{input:mask,blend:'dest-in'}]).png().toBuffer();
  assets[name]=png.toString('base64');
  await writeFile(`${dir}/${name}.png`,png);
}
for(const ch of '0123456789:hmin'){if(assets['glyph'+ch])continue;const png=await sharp({text:{text:ch===' '?' ':ch,font:'Outfit Bold 300',fontfile,rgba:true,dpi:72}}).png().toBuffer();assets['glyph'+ch]=png.toString('base64');if(/\d/.test(ch)){assets['cyan'+ch]=(await sharp(png).tint('#36d5e7').png().toBuffer()).toString('base64');}}
await writeFile('scripts/widget-design.generated.json',JSON.stringify(assets));

