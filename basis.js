'use strict';
const $ = s => document.querySelector(s);
const D2R = Math.PI / 180;
const DIRS = ['N','NNO','NO','ONO','O','OSO','SO','SSO','S','SSW','SW','WSW','W','WNW','NW','NNW'];
const dirName = d => DIRS[Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
const TYPES = {
  hochsitz:{l:'Hochsitz (offen)', c:'H'},
  kanzel:  {l:'Kanzel', c:'K'},
  leiter:  {l:'Ansitzleiter', c:'L'},
  bock:    {l:'Drückjagdbock', c:'D'},
  schirm:  {l:'Bodensitz / Schirm', c:'S'}
};
const REVIER_STYLE = {color:'#c9a24a', weight:3, fillColor:'#c9a24a', fillOpacity:.07};

function toast(msg, ms = 2600){
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms);
}

/* ---------- Speicher ---------- */
// Jedes Revier-Polygon und jeder Sitz ist ein eigener Eintrag mit id + upd (Änderungszeit, ms).
// queue: noch nicht hochgeladene Änderungen (fertige Tabellenzeilen), id → Zeile.
const LS = 'revierwind.v2';
let state = {reviere:[], stands:[], queue:{}, view:null, base:'OpenStreetMap'};
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) state = Object.assign(state, s); } catch(e) {}
function save(){ try { localStorage.setItem(LS, JSON.stringify(state)); } catch(e) {} }
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function rowOf(kind, x, deleted){
  return {id:x.id, kind, name:x.name || '', updated_at:new Date(x.upd).toISOString(), deleted:!!deleted,
    data: kind === 'stand' ? {lat:x.lat, lng:x.lng, type:x.type, note:x.note || ''} : x.geom};
}
// Änderung lokal speichern und für den Abgleich vormerken
function touch(kind, x, deleted){
  x.upd = Math.max(Date.now(), (x.upd || 0) + 1);
  state.queue[x.id] = rowOf(kind, x, deleted);
  save(); queueSync(); setStatus();
}

