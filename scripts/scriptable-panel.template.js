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
const clock = MODE === 'clocks';
const pad = Math.min(22,Math.min(w,h)*.08);
const sub = w>=208;
const brand = Math.min(25,w/(sub?13.5:11),h*.17);
const top = pad+brand*(sub?2.03:1.5)+Math.min(h*.075,20);
const cols = w/h<1.38?2:4;
const now = new Date();
const values = ['Europe/Rome','Asia/Shanghai','Asia/Seoul'].map(zone=>{
  const f=new DateFormatter();
  f.locale='it_IT';
  f.timeZone=zone;
  f.dateFormat='HH:mm';
  return f.string(now);
});
const pages=['today','map','wallet','group'];
const labels=['Oggi','Mappa','Wallet','Gruppo'];
const cities=['Milano','Pechino','Seul'];

async function drawPanel({w,h,pad,sub,brand,top,cols,clock,values,labels,cities,icons,font}){
  const face=new FontFace('Outfit','url(data:font/ttf;base64,'+font+')',{weight:'100 900'});
  await face.load();
  document.fonts.add(face);
  const c=document.createElement('canvas');
  c.width=w*3;
  c.height=h*3;
  const ctx=c.getContext('2d');
  ctx.scale(3,3);
  ctx.fillStyle='#050f18';
  ctx.fillRect(0,0,w,h);
  function text(value,x,y,size,weight,align,width){
    ctx.font=weight+' '+size+'px Outfit';
    const measured=ctx.measureText(value).width;
    if(measured>width)ctx.font=weight+' '+size*width/measured+'px Outfit';
    ctx.fillStyle=weight===400?'#abc3dc':'#f5f8fc';
    ctx.textAlign=align;
    ctx.textBaseline='middle';
    ctx.fillText(value,x,y);
  }
  function icon(key,x,y,size){
    ctx.save();
    ctx.translate(x-size/2,y-size/2);
    ctx.scale(size/24,size/24);
    ctx.strokeStyle='#43dce7';
    ctx.lineWidth=1.85;
    ctx.lineJoin=ctx.lineCap='round';
    ctx.stroke(new Path2D(icons[key]));
    ctx.restore();
  }
  const inner=w-2*pad,area=h-pad-top;
  icon(clock?'clock':'pin',pad+brand*.75,pad+brand*(sub?1.015:.75),brand*1.5);
  const start=pad+brand*2.02;
  text(clock?'Ore nel mondo':'Accesso rapido',start,pad+brand*(sub?.52:.75),brand,640,'left',w-pad-start);
  if(sub)text(clock?'Il nostro viaggio, tre orari':'Tutto per il viaggio a Seul',start,pad+brand*1.62,brand*.73,400,'left',w-pad-start);
  if(clock){
    const rows=w/h<1.26;
    const cw=rows?inner:inner/3,ch=rows?area/3:area;
    const time=Math.min(54,inner*(rows?.165:.096),ch*(rows?.57:.42));
    const label=Math.min(25,time*(rows?.61:.68)),gap=Math.min(time*.22,10);
    cities.forEach((city,i)=>{
      const x=pad+(rows?0:i*cw),y=top+(rows?i*ch:0);
      ctx.fillStyle='#20384b';
      if(i)ctx.fillRect(x,y,rows?cw:1,rows?1:ch);
      text(city,x+cw*(rows?.04:.5),y+ch/2-(rows?0:(time+gap)/2),label,440,rows?'left':'center',cw*(rows?.42:.94));
      text(values[i],x+cw*(rows?.96:.5),y+ch/2+(rows?0:(label+gap)/2),time,670,rows?'right':'center',cw*(rows?.47:.94));
    });
  }else{
    const gap=Math.min(w*.022,area*.085,12);
    const cw=(inner+gap)/cols-gap,ch=(area+gap)/(4/cols)-gap;
    const label=Math.min(19,cw/3.8,ch*.28);
    const size=Math.min(44,cw*.56,ch*.5);
    labels.forEach((name,i)=>{
      const x=pad+(i%cols)*(cw+gap),y=top+Math.floor(i/cols)*(ch+gap);
      const tile=cols===4?ch-label*1.08-gap:ch;
      ctx.fillStyle='#122534';
      ctx.beginPath();
      ctx.roundRect(x,y,cw,tile,Math.min(15,ch*.23));
      ctx.fill();
      icon(name,x+cw/2,y+tile/2-(cols===2?(label+gap)/2:0),Math.min(size,tile));
      text(name,x+cw/2,y+(cols===2?(tile+size+gap)/2:ch-label*.54),label,440,'center',cw*.97);
    });
  }
  return c.toDataURL('image/png').split(',')[1];
}
widget.backgroundColor=new Color('050f18');
widget.url=base+'today';
const web=new WebView();
await web.loadHTML('<html></html>');
const argsPanel={w,h,pad,sub,brand,top,cols,clock,values,labels,cities,...ART};
const raster=await web.evaluateJavaScript('('+drawPanel.toString()+')('+JSON.stringify(argsPanel)+').then(completion).catch(()=>completion(null))',true);
if(raster)widget.backgroundImage=Image.fromData(Data.fromBase64String(raster));
if(clock&&!raster){
  for(let i=0;i<3;i++)widget.addText(cities[i]+'  '+values[i]);
}
if(!clock && (family!=='small'||!raster)){
  widget.setPadding(top,pad,pad,pad);
  for(let i=0;i<4;i+=cols){
    const row=widget.addStack();
    row.layoutHorizontally();
    for(let j=i;j<i+cols;j++){
      const target=row.addStack();
      target.size=new Size((w-2*pad)/cols,(h-top-pad)*cols/4);
      target.url=base+pages[j];
      if(!raster)target.addText(labels[j]);
      target.addSpacer();
    }
  }
}
widget.refreshAfterDate=new Date(now.getTime()+(clock?60000:86400000));
Script.setWidget(widget);
if(!config.runsInWidget)await widget.presentMedium();
Script.complete();
