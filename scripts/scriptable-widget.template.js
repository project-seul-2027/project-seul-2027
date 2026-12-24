// Self-contained widget. Weather mode uses data only; never loads remote code.
const now = new Date();
const widget = new ListWidget();
widget.backgroundColor = new Color('0a1119');
widget.setPadding(12, 16, 12, 16);
const base = 'https://project-seul-2027.github.io/project-seul-2027/';
const link = page => `${base}?widget=${page}`;
widget.url = link('today');
function text(container, value, size, color = 'eaf0f6') {
  const label = container.addText(value);
  label.font = Font.systemFont(size);
  label.textColor = new Color(color);
  label.lineLimit = 2;
  label.minimumScaleFactor = 0.7;
  return label;
}
if(MODE!=='weather') {
  widget.setPadding(0,0,0,0);
  const w=MODE==='trip'?995:486,h=MODE==='trip'?453:289;
  const drawing=new DrawContext();drawing.size=new Size(w,h);drawing.opaque=false;drawing.respectScreenScale=false;
  drawing.drawImageInRect(Image.fromData(Data.fromBase64String(DESIGN[MODE])),new Rect(0,0,w,h));
  function digits(value,x,y,height,maxWidth,cyan=false){
    const parts=[...value].map(ch=>ch===' '?null:Image.fromData(Data.fromBase64String(DESIGN[(cyan?'cyan':'glyph')+ch])));
    const widths=parts.map(im=>im?im.size.width/im.size.height*height:height*.28);
    const scale=Math.min(1,maxWidth/widths.reduce((a,b)=>a+b+height*.035,0));
    for(let i=0;i<parts.length;i++){if(parts[i])drawing.drawImageInRect(parts[i],new Rect(x,y,widths[i]*scale,height*scale));x+=(widths[i]+height*.035)*scale;}
  }
  let page='today';
  if(MODE==='trip'){
    const state=tripWidgetState(now.getTime(),DAYS);page=state.page;
    if(state.phase==='countdown'){
      digits(state.value,45,197,153,242,true);
      const remaining=Math.max(0,Date.parse('2027-03-01T09:00:00Z')-now.getTime());
      digits(`${String(Math.floor(remaining%86400000/3600000)).padStart(2,'0')} h ${String(Math.floor(remaining%3600000/60000)).padStart(2,'0')} min`,323,296,33,240);
    }else{
      // Cover countdown copy for the itinerary and memories phases.
      drawing.setFillColor(new Color('07131d'));drawing.fillRect(new Rect(24,110,605,310));
      drawing.setTextColor(new Color('eaf0f6'));drawing.setFont(Font.systemFont(40));drawing.drawTextInRect(state.value+' · '+state.label,new Rect(32,120,560,70));drawing.setFont(Font.systemFont(23));drawing.drawTextInRect(state.title,new Rect(32,210,550,100));
    }
  }else if(MODE==='clocks'){
    ['Europe/Rome','Asia/Shanghai','Asia/Seoul'].forEach((zone,i)=>{const f=new DateFormatter();f.dateFormat='HH:mm';f.timeZone=zone;digits(f.string(now),32+i*159,199,31,116);});
  }
  const card=drawing.getImage();
  const square=config.widgetFamily==='small'||config.widgetFamily==='large';
  const frame=new DrawContext();
  const frameWidth=640,frameHeight=square?640:300;
  frame.size=new Size(frameWidth,frameHeight);
  frame.setFillColor(new Color('07131d'));
  frame.fillRect(new Rect(0,0,frameWidth,frameHeight));
  function place(x,y,width,height,left,top,slotWidth,slotHeight){
    const section=new DrawContext();
    section.size=new Size(width,height);
    section.drawImageAtPoint(card,new Point(-x,-y));
    const scale=Math.min(slotWidth/width,slotHeight/height);
    const fittedWidth=width*scale, fittedHeight=height*scale;
    frame.drawImageInRect(section.getImage(),new Rect(
      left+(slotWidth-fittedWidth)/2,top+(slotHeight-fittedHeight)/2,
      fittedWidth,fittedHeight));
  }
  if(MODE==='trip'){
    if(square){
      place(40,24,330,80,24,22,430,105);
      place(40,125,578,232,24,135,592,241);
      place(540,20,455,402,280,375,350,245);
      place(45,370,392,49,22,526,335,66);
    }else{
      place(0,0,w,h,0,0,frameWidth,frameHeight);
    }
  }else{
    const headerHeight=frameHeight*.38;
    place(25,27,420,72,25,12,530,headerHeight-24);
    const clocks=MODE==='clocks';
    const count=clocks?3:4;
    const cell=frameWidth/count;
    for(let i=0;i<count;i++){
      const left=i*cell+5;
      if(clocks){
        place(24+i*161,144,121,96,left,headerHeight,cell-10,frameHeight*.52);
      }else{
        place(20+i*115,123,105,127,left,headerHeight,cell-10,frameHeight*.57);
      }
    }
  }
  widget.backgroundImage=frame.getImage();
  widget.url=link(page);
  if(MODE==='shortcuts'){
    widget.addSpacer();const row=widget.addStack();row.layoutHorizontally();row.size=new Size(0,80);
    for(const page of ['today','map','wallet','group']){const hit=row.addStack();hit.url=link(page);hit.addSpacer();row.addSpacer();}
  }
  if(square && MODE==='shortcuts')widget.addSpacer(28);
  widget.refreshAfterDate=new Date(now.getTime()+(MODE==='shortcuts'?86400000:60000));
} else {
if (MODE === 'trip') {
  const state = tripWidgetState(now.getTime(), DAYS);
  const small=config.widgetFamily==='small';
  const large=config.widgetFamily==='large';
  text(widget, state.phase==='countdown'?'Manca al ritrovo':'Oggi in viaggio', small?11:13, '97a5b9');
  widget.addSpacer(small?5:10);
  const number=text(widget,state.value,small?54:large?76:66);
  number.font=Font.custom('Outfit-Light',small?54:large?76:66);
  const unit=text(widget,state.label,small?14:18,'52d9e6');unit.font=Font.custom('Outfit-Regular',small?14:18);
  if(!small){widget.addSpacer(6);text(widget,state.title,14);}
  if (state.phase === 'countdown') {
    widget.addSpacer(small?5:10);
    const remaining=Math.max(0,new Date('2027-03-01T09:00:00Z').getTime()-now.getTime());
    const hours=Math.floor((remaining%86400000)/3600000),minutes=Math.floor((remaining%3600000)/60000);
    const timer=text(widget,`${String(hours).padStart(2,'0')} h  ${String(minutes).padStart(2,'0')} min`,small?14:20);
    timer.font=Font.custom('Outfit-Regular',small?14:20);
    text(widget,'1 marzo 2027 · 10:00',10,'97a5b9');
  }
  widget.url = link(state.page);
  widget.refreshAfterDate = new Date(now.getTime() + 60_000);
} else if (MODE === 'clocks') {
  const small=config.widgetFamily==='small',large=config.widgetFamily==='large';
  text(widget,'Ora locale',small?11:13,'97a5b9');widget.addSpacer(small?5:10);
  const row = widget.addStack(); row.layoutHorizontally();
  const cities = [['Milano', 'Europe/Rome'], ['Pechino', 'Asia/Shanghai'], ['Seul', 'Asia/Seoul']];
  for (const [city, zone] of cities) {
    const column = row.addStack(); column.layoutVertically();
    const formatter = new DateFormatter(); formatter.dateFormat = 'HH:mm'; formatter.timeZone = zone;
    const clock=text(column, formatter.string(now), small?15:large?31:25);clock.font=Font.custom('Outfit-SemiBold',small?15:large?31:25);
    const cityLabel=text(column, city, small?9:12, city === 'Seul' ? '52d9e6' : '97a5b9');cityLabel.font=Font.custom('Outfit-Regular',small?9:12);
    if (city !== 'Seul') row.addSpacer();
  }
  widget.addSpacer();
  if(large) text(widget,'Milano  ·  Pechino  ·  Seul',11,'97a5b9');
  widget.refreshAfterDate = new Date(now.getTime() + 60_000);
} else if (MODE === 'weather') {
  /* WEATHER_RENDERER */
} else {
  if (config.widgetFamily === 'small') {
    text(widget, 'Il viaggio', 12,'97a5b9');widget.addSpacer(8);
    const button=widget.addStack();button.layoutVertically();button.centerAlignContent();button.url=link('today');
    const label=text(button,'Oggi',24,'52d9e6');label.font=Font.custom('Outfit-SemiBold',24);
    widget.addSpacer();text(widget,'Apri il programma',10,'97a5b9');
  } else {
    for (const items of [[['Oggi','today'],['Mappa','map']], [['Wallet','wallet'],['Gruppo','group']]]) {
      const row = widget.addStack(); row.layoutHorizontally();
      for (const [label, page] of items) {
        const button = row.addStack(); button.setPadding(8,10,8,10); button.backgroundColor = new Color('152231'); button.cornerRadius = 10;
        button.url = link(page); const title=text(button,label,config.widgetFamily==='large'?18:15, page === 'today' ? '52d9e6' : 'eaf0f6');title.font=Font.custom('Outfit-Medium',config.widgetFamily==='large'?18:15); row.addSpacer(8);
      }
      widget.addSpacer(8);
    }
  }
  widget.refreshAfterDate = new Date(now.getTime() + 86400_000);
}
}
Script.setWidget(widget);
if (!config.runsInWidget) await widget.presentMedium();
Script.complete();
