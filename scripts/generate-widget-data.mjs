import { build } from 'esbuild';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
const result = await build({ entryPoints: ['src/data/tripData.ts'], bundle: true, write: false, platform: 'node', format: 'esm', define: { 'import.meta.env.BASE_URL': JSON.stringify('./') } });
const { ITINERARY_DAYS } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`);
const clockBundle = await build({entryPoints:['src/utils/tripClock.ts'],bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env.BASE_URL':JSON.stringify('./')}});
const { TIMED_DAYS } = await import(`data:text/javascript;base64,${Buffer.from(clockBundle.outputFiles[0].contents).toString('base64')}`);
await writeFile('android/app/src/main/assets/ready-stops.json', JSON.stringify(TIMED_DAYS.flatMap(({items}) => items.map(({item,ts,clock}) => ({ts,clock:clock||item.time,title:item.summary||item.activity}))).sort((a,b)=>a.ts-b.ts)));
const shortTitles = {
  1:'Malpensa e volo Air China', 2:'Pechino e arrivo a Seul', 3:'Valorant Masters',
  10:'Partenza e Incheon', 17:'Souvenir e ultima serata', 18:'Ultimo giorno a Seul',
  19:'Da Seul a Pechino', 20:'Rientro a Milano Centrale'
};
const days = ITINERARY_DAYS.map(day => ({ date: new Date(Date.UTC(2027, 2, 1 + day.id)).toISOString().slice(0, 10), title: day.title, widgetTitle: shortTitles[day.id+1] || day.title }));
for (const dir of ['android/app/src/main/assets']) {
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/trip-widget.json`, JSON.stringify(days));
}
console.log(`Widget: ${days.length} giorni generati dallâ€™itinerario condiviso.`);
const DESIGN = JSON.parse(await readFile('scripts/widget-design.generated.json', 'utf8'));
const { weatherCards } = await import('./weather-cards.mjs');
const weatherDir='android/app/src/main/assets/weather';
DESIGN.cards=weatherCards();
await writeFile(weatherDir+'/cards.json',JSON.stringify(DESIGN.cards));
DESIGN.art={};
for(const name of ['landscape','sun','moon','partly','night','cloud','rain','storm','snow','fog']){
  DESIGN.art[name]=(await readFile(weatherDir+'/'+name+'.png')).toString('base64');
}
DESIGN.weatherFont=(await readFile('android/app/src/main/res/font/outfit.ttf')).toString('base64');
const weatherTemplate=await readFile('scripts/scriptable-weather.template.js','utf8');
const template = (await readFile('scripts/scriptable-widget.template.js', 'utf8')).replace('/* WEATHER_RENDERER */',weatherTemplate);
await mkdir('public/widgets', { recursive: true });
const tripTemplate = await readFile('scripts/scriptable-trip.template.js','utf8');
const tripArt = {
  font: DESIGN.weatherFont,
  scene: (await readFile('android/app/src/main/assets/widget-design/trip-scene.png')).toString('base64')
};
const tripBundle = await build({
  stdin: { contents: `import { MEETUP_AT, tripWidgetState } from './src/native/tripWidget.ts';
    const DAYS = ${JSON.stringify(days.map(({date,widgetTitle})=>({date,title:widgetTitle})))};
    const ART = ${JSON.stringify(tripArt)};
    ${tripTemplate}`, resolveDir: process.cwd(), sourcefile: 'seul2027-trip.js' },
  bundle:true, write:false, format:'esm', target:'es2022', charset:'utf8'
});
await writeFile('public/widgets/seul2027-trip.js',tripBundle.outputFiles[0].contents);
for (const mode of ['weather']) {
  const widget = await build({ stdin: { contents: `import { tripWidgetState } from './src/native/tripWidget.ts';\nconst DAYS = ${JSON.stringify(days)};\nconst MODE = ${JSON.stringify(mode)};\nconst DESIGN = ${JSON.stringify(DESIGN)};\n${template}`, resolveDir: process.cwd(), sourcefile: `seul2027-${mode}.js` }, bundle: true, write: false, format: 'esm', target: 'es2022', charset: 'utf8' });
  await writeFile(`public/widgets/seul2027-${mode}.js`, widget.outputFiles[0].contents);
}
const readyJava = await readFile('android/app/src/main/java/it/seul2027/app/ReadyLayout.java','utf8');
const icons = Object.fromEntries([...readyJava.matchAll(/private static final String (\w+)\s*=\s*"([^"]+)";/g)].map(([,name,path])=>[name,path]));
for (const name of ['COMPASS','MAP','HOME','GROUP','PHOTO']) {
  if (!icons[name]) throw Error('Missing ReadyLayout icon '+name);
}
const ready = {
  stops: JSON.parse(await readFile('android/app/src/main/assets/ready-stops.json','utf8')),
  temple: (await readFile('android/app/src/main/assets/widget-design/ready-temple.png')).toString('base64'),
  font: DESIGN.weatherFont,
  icons
};
const readyTemplate = await readFile('scripts/scriptable-ready.template.js','utf8');
await writeFile('public/widgets/seul2027-ready.js','const READY = '+JSON.stringify(ready)+';\n'+readyTemplate);

const panelTemplate = await readFile('scripts/scriptable-panel.template.js','utf8');
const panelArt = {
  font: DESIGN.weatherFont,
  icons: JSON.parse(await readFile('android/app/src/main/assets/home-icons.json','utf8'))
};
for (const mode of ['clocks','shortcuts']) {
  const script = 'const MODE = '+JSON.stringify(mode)+';\nconst ART = '+JSON.stringify(panelArt)+';\n'+panelTemplate;
  await writeFile('public/widgets/seul2027-'+mode+'.js',script);
}
