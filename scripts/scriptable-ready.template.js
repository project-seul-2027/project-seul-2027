const widget = new ListWidget();
const base = 'https://project-seul-2027.github.io/project-seul-2027/?widget=';
const now = Date.now();
const next = READY.stops.find(stop => stop.ts >= now);
const family = config.widgetFamily || 'medium';
const largeScreen = Device.screenSize().width >= 414;
const sizes = {
  small: largeScreen ? [170,170] : [158,158],
  medium: largeScreen ? [364,170] : [338,158],
  large: largeScreen ? [364,382] : [338,354],
  extraLarge: [680,320],
  extraLargePortrait: [338,562]
};
const [w,h] = sizes[family] || sizes.medium;
const small = family === 'small';
const pad = h < 205 ? 12 : Math.min(22,w*.052);
const buttons = small ? [] : next ? [
  ['Itinerario','itinerary','MAP'], ['Casa','home','HOME'], ['Gruppo','group','GROUP']
] : [['Ricordi','recap','PHOTO']];
const title = next?.title || 'Viaggio concluso';
const clock = next?.clock || '';
const layout = {w,h,pad,buttons,clock,title,small};

// This function runs in the local WebView with the embedded Android artwork.
async function drawReady({w,h,pad,buttons,clock,title,small},assets) {
  const font = new FontFace('Outfit','url(data:font/ttf;base64,'+assets.font+')',{weight:'100 900'});
  await font.load();
  document.fonts.add(font);
  const canvas = document.createElement('canvas');
  canvas.width=w*3;
  canvas.height=h*3;
  const ctx=canvas.getContext('2d');
  ctx.scale(3,3);
  const cyan='#43dce7', white='#f5f8fc';
  ctx.fillStyle='#050f18';
  ctx.fillRect(0,0,w,h);
  function type(size,weight){
    ctx.font=weight+' '+size+'px Outfit';
  }
  function text(value,x,y,size,weight,color,width){
    type(size,weight);
    const measured=ctx.measureText(value).width;
    if(measured>width)type(size*width/measured,weight);
    ctx.textBaseline='middle';
    ctx.fillStyle=color;
    ctx.fillText(value,x,y);
  }
  function icon(name,x,y,size){
    ctx.save();
    ctx.translate(x,y-size/2);
    ctx.scale(size/24,size/24);
    ctx.strokeStyle=cyan;
    ctx.lineWidth=1.75;
    ctx.lineCap=ctx.lineJoin='round';
    ctx.stroke(new Path2D(assets.icons[name]));
    ctx.restore();
  }
  const header=Math.max(13,Math.min(20,w*.051));
  icon('COMPASS',pad,pad+header/2,header);
  text('Pronti a uscire',pad+header+5,pad+header/2,header,630,white,w-2*pad-header-5);
  const top=pad+header+5;
  const bottom=h-pad-(buttons.length?49:0);
  const portrait=h>w*1.27;
  const side=clock && !small && !portrait;
  const width=side?w*.63-pad:w-2*pad;
  const numeric=/^\d{1,2}:\d{2}$/.test(clock);
  let timeSize=numeric?Math.min(52,w*.25,h*.2):Math.min(20,w*.075);
  type(timeSize,680);
  if(clock)timeSize*=Math.min(1,width/ctx.measureText(clock).width);
  const timeHeight=clock?timeSize+4:0;
  let size=Math.min(24,Math.max(13,w*.08,h*.08),h*.105);
  function wrap(value){
    const lines=[];
    let current='';
    for(const word of value.split(/\s+/)){
      const candidate=current?current+' '+word:word;
      if(current && ctx.measureText(candidate).width>width){
        lines.push(current);
        current=word;
      }else current=candidate;
    }
    return [...lines,current];
  }
  const maxLines=h>=220?3:2;
  let lines;
  do {
    type(size,580);
    lines=wrap(title);
    if(lines.length<=maxLines && timeHeight+lines.length*size*1.14<=bottom-top)break;
    size-=.5;
  }while(size>10);
  type(size,580);
  lines=wrap(title);
  if(lines.length>maxLines)lines=[...lines.slice(0,maxLines-1),lines.slice(maxLines-1).join(' ')];
  let y=top+Math.max(0,(bottom-top-timeHeight-lines.length*size*1.14)/2);
  if(portrait||small)y=top+8;
  if(clock)text(clock,pad,y+timeSize/2,timeSize,680,cyan,width);
  y+=timeHeight;
  for(const line of lines){
    text(line,pad,y+size*.57,size,580,white,width);
    y+=size*1.14;
  }
  if(clock){
    const art=new Image();
    await new Promise((resolve,reject)=>{
      art.onload=resolve;
      art.onerror=reject;
      art.src='data:image/png;base64,'+assets.temple;
    });
    const room=side?bottom-pad:bottom-y-3;
    const scale=Math.min((side?w*.36:w-pad)/art.width,room/art.height);
    if(scale>0)ctx.drawImage(art,w-art.width*scale,bottom-art.height*scale,art.width*scale,art.height*scale);
  }
  buttons.forEach(([label,page,symbol],i)=>{
    const cell=(w-2*pad)/buttons.length;
    const left=pad+i*cell, cy=h-pad-22;
    ctx.fillStyle='#122534';
    ctx.beginPath();
    ctx.roundRect(left+2,cy-22,cell-4,44,8);
    ctx.fill();
    const fontSize=Math.min(14,w*.041);
    type(fontSize,540);
    const iconSize=20;
    const span=Math.min(cell-iconSize-13,ctx.measureText(label).width);
    const start=left+(cell-iconSize-5-span)/2;
    icon(symbol,start,cy,iconSize);
    text(label,start+iconSize+5,cy,fontSize,540,white,span);
  });
  return canvas.toDataURL('image/png').split(',')[1];
}

widget.backgroundColor=new Color('050f18');
widget.url=base+(next?'today':'recap');
try{
  const web=new WebView();
  await web.loadHTML('<html><body></body></html>');
  const source='('+drawReady.toString()+')('+JSON.stringify(layout)+','+JSON.stringify(READY)+').then(completion).catch(()=>completion(null))';
  const png=await web.evaluateJavaScript(source,true);
  if(!png)throw Error('Rendering unavailable');
  widget.backgroundImage=Image.fromData(Data.fromBase64String(png));
  if(buttons.length){
    widget.setPadding(h-pad-44,pad,pad,pad);
    const row=widget.addStack();
    row.layoutHorizontally();
    row.size=new Size(w-pad*2,44);
    for(const [,page] of buttons){
      const target=row.addStack();
      target.size=new Size((w-pad*2)/buttons.length,44);
      target.url=base+page;
      target.addSpacer();
    }
  }
}catch(error){
  widget.setPadding(12,12,12,12);
  for(const value of ['Pronti a uscire',clock,title].filter(Boolean)){
    const label=widget.addText(value);
    label.font=Font.boldSystemFont(value===clock?25:14);
    label.textColor=new Color(value===clock?'43dce7':'f5f8fc');
  }
  if(buttons.length){
    const row=widget.addStack();
    row.layoutHorizontally();
    for(const [label,page] of buttons){
      row.addText(label).url=base+page;
      row.addSpacer();
    }
  }
}
widget.refreshAfterDate=new Date(next?Math.max(now+60000,next.ts+1000):now+86400000);
Script.setWidget(widget);
if(!config.runsInWidget)await widget.presentMedium();
Script.complete();
