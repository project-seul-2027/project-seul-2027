// Scriptable – Seul 2027
const base = 'https://project-seul-2027.github.io/project-seul-2027/';
const input = args.urls?.[0] || args.plainTexts?.[0] || args.shortcutParameter;
const pages = {mappa:'map', wallet:'wallet', gruppo:'group', sos:'sos', oggi:'today', voli:'flights'};
const value = typeof input === 'string' ? input.trim() : '';
const page = Object.prototype.hasOwnProperty.call(pages,value.toLowerCase()) ? pages[value.toLowerCase()] : '';
if (value) {
  Safari.open(base + (page ? '?widget='+page : '?widget=places#share='+encodeURIComponent(value.slice(0,2000))));
} else {
  const menu = new Alert();
  menu.title = 'Seul 2027';
  const names = Object.keys(pages);
  for (const name of names) menu.addAction(name==='sos'?'SOS':name[0].toUpperCase()+name.slice(1));
  menu.addCancelAction('Annulla');
  const i = await menu.presentSheet();
  if (i>=0) Safari.open(base+'?widget='+pages[names[i]]);
}
Script.complete();
