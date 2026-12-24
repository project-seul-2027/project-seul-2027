import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

async function render(mode, instant, small=false, options={}) {
  const urls=[];const labels=[]; let widget; let complete=false;
  let requests=0; const files=options.files ?? new Map();
  class Stack {
    set url(value){this._url=value;urls.push(value);}
    get url(){return this._url;}
    addText(value) { labels.push(value); return {}; }
    addDate() { return { applyTimerStyle(){} }; }
    addImage() { return {}; }
    addStack() { return new Stack(); }
    addSpacer() {} layoutHorizontally() {} layoutVertically() {} setPadding() {} centerAlignContent() {}
    async presentMedium() {}
  }
  const NativeDate=Date;
  class Clock extends NativeDate { constructor(...args) { super(...(args.length?args:[instant])); } }
  const source=readFileSync(`public/widgets/seul2027-${mode}.js`,'utf8');
  assert(!/^import /m.test(source));
  await vm.runInNewContext(`(async()=>{${source}\n})()`, {
    args:{queryParameters:{}}, Device:{screenSize:()=>({width:390})},
    Data:{fromBase64String:v=>v}, Image:{fromData:v=>v},
    WebView:class {
      async loadHTML(){}
      async evaluateJavaScript(script){
        if(mode==='trip'||mode==='clocks'||mode==='shortcuts'){
          const data=JSON.parse(script.slice(script.lastIndexOf(')({')+2,script.indexOf(').then(completion)')));
          labels.push(...(mode==='trip'?[data.num,data.unit,data.detail,data.subtitle]:data.clock?data.cities:data.labels));
          return 'mock';
        }
        const svg=JSON.parse(script.match(/const svg=(.*);/)[1]);
        labels.push(...Array.from(svg.matchAll(/<text [^>]+>(.*?)<\/text>/g),m=>m[1]));
        assert(!/NaN|undefined/.test(svg));
        return 'mock';
      }
    },
    Date:Clock, Intl, ListWidget:Stack, Color:class{}, Font:{systemFont:()=>({}),boldSystemFont:()=>({}),custom:()=>({})},
    DateFormatter:class { string(){return '12:00';} },
    config:{runsInWidget:true,widgetFamily:small?'small':'medium'},
    FileManager:{local:()=>({documentsDirectory:()=>'/widgets',joinPath:(a,b)=>a+'/'+b,fileExists:p=>files.has(p),readString:p=>files.get(p),writeString:(p,v)=>files.set(p,v)})},
    Request:class {async loadJSON(){requests++;if(options.fail)throw Error('offline');return {current:{temperature_2m:4,weather_code:0,is_day:1,time:new Date(instant).getTime()/1000},daily:{temperature_2m_min:[-4],temperature_2m_max:[10]},hourly:{time:[new Date(instant).getTime()/1000+3600],temperature_2m:[5],weather_code:[2],is_day:[1]}};}},
    SFSymbol:{named:()=>({image:{}})},Size:class{},
    Script:{name:()=>"Seul",setWidget:value=>{widget=value;},complete:()=>{complete=true;}}
  });
  assert(complete); assert(widget); assert(widget.refreshAfterDate > new Date(instant));
  return {labels,widget,requests,urls};
}
test('Scriptable countdown, Korean itinerary day and memories work without network',async()=>{
  for (const [time,expected] of [
    ['2027-02-28T08:00:00Z',['1','giorno','1 h 0 min']],
    ['2027-03-01T07:30:00Z',['1','ora','30 min']],
    ['2027-03-01T08:59:59Z',['1','minuto','al ritrovo']],
    ['2027-03-01T09:00:00Z',['1°','giorno','di 20']]
  ]) {
    const result=await render('trip',time,true);
    assert.deepEqual(result.labels.slice(0,3),expected);
    assert.equal(result.requests,0);
  }
  assert((await render('trip','2027-03-02T12:00:00Z')).labels.includes('2°'));
  assert((await render('trip','2027-03-20T15:00:00Z')).widget.url.endsWith('widget=recap'));
});
test('weather caches data and throttles failing requests',async()=>{
  const files=new Map();const date='2026-12-01T12:00:00Z';
  const first=await render('weather',date,false,{files});assert.equal(first.requests,1);assert(first.labels.includes('4°'));
  assert.equal((await render('weather',date,false,{files})).requests,0);
  const failed=new Map();assert.equal((await render('weather',date,false,{files:failed,fail:true})).requests,1);
  assert.equal((await render('weather',date,false,{files:failed,fail:true})).requests,0);
});
test('clock and shortcuts scripts render in supported and small fallback sizes',async()=>{
  assert((await render('clocks','2026-12-01T12:00:00Z')).labels.includes('Seul'));
  assert((await render('shortcuts','2026-12-01T12:00:00Z')).labels.includes('Wallet'));
  const small=await render('shortcuts','2026-12-01T12:00:00Z',true);
  assert.equal(small.urls.length,1);
  assert(small.urls[0].endsWith('widget=today'));
  const medium=await render('shortcuts','2026-12-01T12:00:00Z');
  assert.deepEqual(medium.urls.slice(1).map(url=>url.split('widget=')[1]),['today','map','wallet','group']);
});
