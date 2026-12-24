const fm=FileManager.local();
const file=name=>fm.joinPath(fm.documentsDirectory(),'seul-weather-v3-'+name);
const requested=args.queryParameters?.city;
let city='seoul';
try { if(fm.fileExists(file('city')))city=fm.readString(file('city')); } catch {}
if(requested==='seoul'||requested==='beijing'){city=requested;fm.writeString(file('city'),city);}
if(args.widgetParameter==='Pechino')city='beijing';
const beijing=city==='beijing';
let saved=null,attempt=0;
try{saved=JSON.parse(fm.readString(file(city+'.json')));}catch{}
try{attempt=Number(fm.readString(file(city+'-attempt')))||0;}catch{}
if((!saved||now.getTime()-saved.fetched>1800000)&&now.getTime()-attempt>1800000){
 try{
  fm.writeString(file(city+'-attempt'),String(now.getTime()));
  const request=new Request('https://api.open-meteo.com/v1/forecast?latitude='+(beijing?'39.9042&longitude=116.4074':'37.5665&longitude=126.9780')+'&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day&daily=temperature_2m_min,temperature_2m_max&forecast_days=2&timeformat=unixtime&timezone=auto');
  request.timeoutInterval=10;
  const data=await request.loadJSON();
  if(!Number.isFinite(data.current?.temperature_2m)||!data.hourly?.time?.length)throw Error('invalid');
  saved={data,fetched:now.getTime()};fm.writeString(file(city+'.json'),JSON.stringify(saved));
 }catch{}
}
const family=config.widgetFamily||'medium';
const screen=Device.screenSize().width;
const sizes=screen>=414?{small:[170,170],medium:[364,170],large:[364,382],extraLarge:[720,340]}:{small:[158,158],medium:[338,158],large:[338,354],extraLarge:[680,320]};
const [w,h]=sizes[family]||sizes.medium;
const r=w/h;
const profile=r<.42?'1:3':r<.59?'1:2':r<.85?'2:3':r<1.17?'1:1':
 r>=4.5?'5:1':r>=3.5?'4:1':r>=2.7?'3:1':r>=1.8&&h<105?'2:1':
 r>=2.25?'5:2':r>=1.83?'4:2':r<1.42?'4:3':r<1.59?'3:2':'5:3';
const card=DESIGN.cards[profile],sx=w/card.w,sy=h/card.h,scale=Math.min(sx,sy);
const [tx,ty,tw,th]=card.tabs;
const selector={x:tx*sx,y:ty*sy,w:tw*sx,h:th*sy};
function icon(code,day){
 if(code===0)return day?'sun':'moon';
 if(code<=2)return day?'partly':'night';
 if(code===3)return 'cloud';
 if(code<=48)return 'fog';
 if(code>=95)return 'storm';
 return (code>=71&&code<=77)||code===85||code===86?'snow':'rain';
}
const values={title:'Meteo',seoul:'Seul',beijing:'Pechino',landscape:'landscape',now:'—',first:'In attesa',range:'del meteo'};
if(saved?.data?.daily?.temperature_2m_min?.length && saved.data.hourly?.time?.length){
 const {current:c,hourly:hours,daily}=saved.data;
 values.sky=icon(c.weather_code,c.is_day);
 const condition=now.getTime()/1000-c.time>5400?'Dato precedente':c.weather_code===0?'Cielo sereno':c.weather_code===1?'Prevalentemente sereno':c.weather_code===2?'Parzialmente nuvoloso':c.weather_code===3?'Coperto':c.weather_code<=48?'Nebbia':c.weather_code>=95?'Temporale':values.sky==='snow'?'Neve':'Pioggia';
 const split=card.strip?-1:condition.lastIndexOf(' ');
 values.first=split<0?condition:condition.slice(0,split);
 if(split>=0)values.second=condition.slice(split+1);
 values.now=Math.round(c.temperature_2m)+'°';
 values.range='Min '+Math.round(daily.temperature_2m_min[0])+'° · Max '+Math.round(daily.temperature_2m_max[0])+'°';
 const index=hours.time.findIndex(time=>time>now.getTime()/1000);
 for(let i=0;i<3&&index>=0&&index+i<hours.time.length;i++){
  const n=index+i;
  values['time'+i]=new Date((hours.time[n]+(beijing?8:9)*3600)*1000).toISOString().slice(11,16);
  values['icon'+i]=icon(hours.weather_code[n],hours.is_day[n]);
  values['temp'+i]=Math.round(hours.temperature_2m[n])+'°';
 }
}
let svg='<rect x="'+selector.x+'" y="'+selector.y+'" width="'+selector.w+'" height="'+selector.h+'" rx="'+selector.h/2+'" fill="#102b40"/><rect x="'+(selector.x+(beijing?selector.w/2:0))+'" y="'+selector.y+'" width="'+selector.w/2+'" height="'+selector.h+'" rx="'+selector.h/2+'" fill="#43dce7"/>';
for(const item of card.items){
 const {key}=item,value=values[key],x=item.x*sx,y=item.y*sy,size=item.size*scale;
 if(key==='line'){
  svg+='<path d="M'+x+' '+y+' L'+item.endX*sx+' '+item.endY*sy+'" stroke="#46738b" stroke-width="'+Math.max(.45,scale)+'"/>';
 }else if(value&&item.weight){
  const color=key===(beijing?'beijing':'seoul')?'#03141c':item.color;
  svg+='<text x="'+x+'" y="'+y+'" data-align="'+item.align+'" data-width="'+item.width*sx+'" font-size="'+size+'" fill="'+color+'" font-weight="'+item.weight+'">'+value+'</text>';
 }else if(value){
  const scene=key==='landscape';
  svg+='<image href="data:image/png;base64,'+DESIGN.art[value]+'" x="'+(scene?x:x-size/2)+'" y="'+(scene?y:y-size/2)+'" width="'+(scene?item.width*sx:size)+'" height="'+(scene?item.height*sy:size)+'" preserveAspectRatio="xMidYMax meet"/>';
 }
}
const documentSvg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w*3+'" height="'+h*3+'" viewBox="0 0 '+w+' '+h+'"><rect width="'+w+'" height="'+h+'" fill="#050f18"/>'+svg+'</svg>';
const web=new WebView();
await web.loadHTML('<html><body></body></html>');
const raster=await web.evaluateJavaScript(`(async()=>{
  const svg=${JSON.stringify(documentSvg)};
  const root=new DOMParser().parseFromString(svg,'image/svg+xml').documentElement;
  const labels=[...root.querySelectorAll('text')];
  const font=new FontFace('Outfit','url(data:font/ttf;base64,${DESIGN.weatherFont})',{weight:'100 900'});
  await font.load();document.fonts.add(font);
  const c=document.createElement('canvas');c.width=${w*3};c.height=${h*3};
  const ctx=c.getContext('2d');ctx.scale(3,3);
  labels.forEach(label=>label.remove());
  const img=new Image();
  img.onload=()=>{
    ctx.drawImage(img,0,0,${w},${h});
    for(const label of labels){
      const size=Number(label.getAttribute('font-size'));
      ctx.font=label.getAttribute('font-weight')+' '+size+'px Outfit';
      ctx.fillStyle=label.getAttribute('fill');
      const width=Number(label.getAttribute('data-width'));
      let value=label.textContent;
      const measured=ctx.measureText(value).width;
      if(measured>width)ctx.font=label.getAttribute('font-weight')+' '+size*width/measured+'px Outfit';
      ctx.textAlign=label.getAttribute('data-align');
      ctx.fillText(value,Number(label.getAttribute('x')),Number(label.getAttribute('y')));
    }
    completion(c.toDataURL('image/png').split(',')[1]);
  };
  img.onerror=()=>completion(null);
  img.src='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(root))));
})().catch(()=>completion(null));`,true);
if(raster)widget.backgroundImage=Image.fromData(Data.fromBase64String(raster));
widget.setPadding(selector.y,selector.x,h-selector.y-selector.h,w-selector.x-selector.w);
const choices=widget.addStack();choices.layoutHorizontally();choices.size=new Size(selector.w,selector.h);
for(const value of ['seoul','beijing']){
 const target=choices.addStack();target.size=new Size(selector.w/2,selector.h);
 target.url='scriptable:///run?scriptName='+encodeURIComponent(Script.name())+'&city='+value;
 target.addSpacer();
}
widget.url=family==='small'?'scriptable:///run?scriptName='+encodeURIComponent(Script.name())+'&city='+(beijing?'seoul':'beijing'):link('weather');
widget.refreshAfterDate=new Date(now.getTime()+1800000);
