const widget = new ListWidget();
const base = 'https://project-seul-2027.github.io/project-seul-2027/?widget=';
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
const now = new Date();
const state = tripWidgetState(now.getTime(), DAYS);
const minutes = Math.max(1,Math.floor((MEETUP_AT-now.getTime())/60000));
const hours = Math.floor(minutes/60);
const days = Math.floor(hours/24);
const phase = state.phase==='trip'?3:state.phase==='memories'?4:days?0:hours?1:2;
const day = Number(state.value);
const num = String([days,hours,minutes,day+'°','Seul'][phase]);
const unit = [days===1?'giorno':'giorni',hours===1?'ora':'ore',minutes===1?'minuto':'minuti','giorno','2027'][phase];
const detail = [hours%24+' h '+minutes%60+' min',minutes%60+' min','al ritrovo','di '+DAYS.length,'Ricordi'][phase];
const footer = phase===3?day+' marzo 2027':phase===4?'1–20 marzo 2027':'1 marzo 2027 · 10:00';
const subtitle = phase===3?state.title:phase===4?'Rivivi il viaggio':'Al ritrovo a Malpensa T1 '+(num==='1'?'manca':'mancano');

async function drawTrip({w,h,phase,day,num,unit,detail,footer,subtitle,font,sceneData}){
 const face=new FontFace('Outfit','url(data:font/ttf;base64,'+font+')',{weight:'100 900'});
 const art=new Image();
 art.src='data:image/png;base64,'+sceneData;
 await Promise.all([face.load(),art.decode()]);
 document.fonts.add(face);
 const canvas=document.createElement('canvas');canvas.width=w*3;canvas.height=h*3;canvas.style.width=w+'px';
 const c=canvas.getContext('2d');c.scale(3,3);
 const white='#f5f8fc',cyan='#43dce7',muted='#a9c2da';
 const p=Math.min(23,Math.max(5,Math.min(w,h)*.085)),r=w/h;
 const tall=r<.81,square=r<1.24;
 c.beginPath();c.roundRect(0,0,w,h,Math.min(24,h*.18,w*.18));c.clip();c.fillStyle='#06111b';c.fillRect(0,0,w,h);
 function label(s,x,y,size,weight,color,max){
  c.font=weight+' '+size+'px Outfit';
  const fit=Math.min(1,max/c.measureText(s).width);
  c.font=weight+' '+size*fit+'px Outfit';c.fillStyle=color;c.textBaseline='middle';c.fillText(s,x,y);return c.measureText(s).width;
 }
 function plane(x,y,size){
  c.save();c.translate(x,y-size/2);c.scale(size/24,size/24);c.fillStyle=cyan;
  c.fill(new Path2D('M21.8 2.2Q20 .4 17.5 3L13 7.4 3.2 5.6 1 7.7 9.5 12 5 17 1.8 16.7.5 18l4 2 2 4 1.4-1.6-.4-3 5-4.6L16.8 23l2-2-1.9-10 4.5-4.6Q23.8 4 21.8 2.2Z'));c.restore()
 }
 function scene(width,bottom){
  const a=width*.884,left=w-width;
  c.save();c.globalAlpha=square&&!tall?.72:1;c.drawImage(art,left,bottom-a,width,a);c.globalAlpha=1;
  for(const [x,y,ex,ey] of [[left,bottom,left+width*.24,bottom],[w,bottom-a,w,bottom-a*.85],[w,bottom,w,bottom-a*.115]]){
   const fade=c.createLinearGradient(x,y,ex,ey);fade.addColorStop(0,'#06111b');fade.addColorStop(1,'#06111b00');c.fillStyle=fade;c.fillRect(left-.5,bottom-a-.5,width+1,a+1)
  }c.restore()
 }
 function brand(y,size,full){
  plane(p,y,size*1.35);label('Seul 2027',p+size*1.8,y-(full?size*.35:0),size,660,white,w*.64-size*1.8);
  if(full)label('Viaggio di gruppo',p+size*1.8,y+size*.63,size*.7,410,muted,w*.64-size*1.8)
 }
 function date(y,size,span){
  c.save();c.translate(p,y-size*.5);c.scale(size/24,size/24);c.strokeStyle=cyan;c.lineWidth=2;c.lineCap='round';c.stroke(new Path2D('M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18'));c.restore();
  label(footer,p+size*1.4,y,size*.89,460,white,span-size*1.4)
 }
 function pair(x,y,span,height){
  const n=label(num,x,y,height,710,cyan,span*.48);
  const start=x+n+span*.045;
  label(unit,start,y-height*.13,height*.41,650,white,x+span-start);
  label(detail,start,y+height*.237,height*.235,460,muted,x+span-start)
 }
 if(square){
  if(tall){
   const area=Math.min(w,h*.42);scene(Math.min(area,h*.35),h*.99);
   plane(p,h*.10,Math.min(24,w*.22));label('Seul 2027',p+w*.25,h*.10,17,640,white,w*.62);
   label(num,p,h*.27,h*.235,710,cyan,w-2*p);
   label(unit,p,h*.41,Math.min(28,w*.235),630,white,w-p*2);
   label(detail,p,h*.52,Math.min(20,w*.17),450,muted,w-2*p);
   label(phase===3?day+' marzo':phase===4?'1–20 marzo':'1 mar · 10:00',p,h*.63,Math.min(16,w*.145),480,white,w-2*p);
  }else{
   scene(Math.min(w*.59,h*.46),h*.99);brand(h*.14,w*.098,true);
   label(phase===3?subtitle:phase===4?'Il nostro viaggio':'Ritrovo a Malpensa T1',p,h*.30,w*.077,470,white,w*.82);
   pair(p,h*.49,w*.8,Math.min(h*.32,w*.34));
   date(h*.69,w*.072,w*.62);
  }
 }else{
  scene(Math.min(w*.46,h*1.07),h*.97);
  
  brand(h*.145,Math.min(23,h*.09,w*.066),true);
  label(subtitle,p,h*.33,h*.078,470,white,w*.65);
  pair(p-1,h*.575,w*.54,Math.min(h*.45,w*.22));
  date(h*.865,h*.082,w*.56);
 }
 return canvas.toDataURL('image/png').split(',')[1];
}

widget.backgroundColor=new Color('06111b');
widget.url=base+state.page;
const input={w,h,phase,day,num,unit,detail,footer,subtitle,font:ART.font,sceneData:ART.scene};
let raster;
try {
  const web=new WebView();
  await web.loadHTML('<html></html>');
  raster=await web.evaluateJavaScript('('+drawTrip.toString()+')('+JSON.stringify(input)+').then(completion).catch(()=>completion(null))',true);
} catch(error){console.warn(String(error));}
if(raster) widget.backgroundImage=Image.fromData(Data.fromBase64String(raster));
else {
  for(const line of [subtitle,num+' '+unit,detail,footer]){
    const label=widget.addText(line);
    label.textColor=new Color('f5f8fc');
    label.minimumScaleFactor=.6;
  }
}
widget.refreshAfterDate=new Date((Math.floor(now.getTime()/60000)+1)*60000);
Script.setWidget(widget);
if(!config.runsInWidget)await widget.presentMedium();
Script.complete();
