/* Modul „Meine Waffen“ (nur Admin), Drallrechner mit Auswahl aus der Datenbank, siehe PLAN-Waffen.md.
   Eingaben und Nachschlagedaten bleiben auf dem Gerät (offline) und werden beim Abmelden gelöscht. */
(() => {
'use strict';
/* ---------- Rechenlogik (ohne Oberfläche, Test: node waffen-test.js) ----------
   Miller-Formel mit der Ergänzung für Kunststoffspitzen: Courtney/Miller, arXiv 1410.5340.
   Alle Angaben in mm, g, m/s, °C, hPa. */
const ZOLL = 25.4, GRAIN = .06479891, FPS = .3048;
const V_BEZUG = 2800 * FPS;       // 853,44 m/s
const schall = temp => 331.3 * Math.sqrt((temp + 273.15) / 273.15);
function stabilitaet({gewicht, kaliber, laenge, ohneSpitze, drall, v = V_BEZUG, temp = 15, druck = 1013.25}){
  const d = kaliber / ZOLL, t = drall / kaliber, l = laenge / kaliber, lm = (ohneSpitze || laenge) / kaliber;
  return 30 * (gewicht / GRAIN) / (t * t * d ** 3 * l * (1 + lm * lm))
    * Math.cbrt(Math.max(v, schall(temp)) / V_BEZUG) * ((temp + 273.15) / 288.15) * (1013.25 / druck);
}
// Drall in mm, der für den gewünschten Stabilitätswert mindestens nötig ist (kleinere Zahl = schneller)
const noetigerDrall = (x, ziel = 1.5) => x.drall * Math.sqrt(stabilitaet(x) / ziel);
// Grobe Spanne der Geschosslänge: Zylinder gleichen Gewichts mal Formfaktor.
// Faktoren: 5 bis 95 % aus dem open-ballistics-dataset (480 Geschosse), siehe PLAN-Waffen.md, Abschnitt 8.
function schaetzeLaenge(gewicht, kaliber, bleifrei){
  const zyl = gewicht / ((bleifrei ? 8.9e-3 : 10.4e-3) * Math.PI / 4 * kaliber * kaliber);
  return bleifrei ? [zyl * 1.19, zyl * 1.48] : [zyl * 1.18, zyl * 1.66];
}
// Umrechnung vom Messlauf auf die eigene Lauflänge, zuschlag in m/s je cm
const v0Lauf = (v0, messlauf, lauf, zuschlag = 2.5) => messlauf && lauf ? v0 + (lauf - messlauf) / 10 * zuschlag : v0;
const STUFEN = [
  [1.5, 'gruen', 'Stabil', 'Drall und Geschoss passen gut zusammen.'],
  [1.3, 'gelb', 'Reicht, wenig Reserve', 'Das Geschoss fliegt stabil. Bei Kälte bleibt aber wenig Reserve.'],
  [1, 'orange', 'Grenzwertig', 'Der Drall ist für dieses Geschoss eher zu langsam. Treffleistung vorher genau prüfen.'],
  [-Infinity, 'rot', 'Instabil', 'Der Drall ist für dieses Geschoss zu langsam. Es kann im Flug taumeln.']];
const stufe = sg => { const s = STUFEN.find(x => sg >= x[0]); return {farbe:s[1], titel:s[2], text:s[3]}; };
// Eingabe in mm oder Zoll: Werte unter 30 sind immer Zoll („11“ oder „1:11“)
function drallMm(text){
  const n = zahl(String(text).replace(/^\s*1\s*:\s*/, ''));
  return n > 0 && n < 30 ? n * ZOLL : n;
}
function zahl(text){ const s = String(text ?? '').trim().replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(s) ? +s : NaN; }

// Kaliber: Geschossdurchmesser in mm, Drall als Startwert (Blaser-Kaliberübersichten R8 und K95, 2026)
const KALIBER = {
  '.22 lfB':[5.72,406], '.22 Hornet':[5.69,406], '.222 Rem':[5.69,305], '.223 Rem':[5.69,254], '5,6x50R Mag':[5.69,305],
  '6,5 Creedmoor':[6.71,203], '7x64':[7.21,220], '7x65R':[7.21,220], '7 mm PRC':[7.21,203], '.308 Win':[7.82,279],
  '.30-06':[7.82,279], '.300 Win Mag':[7.82,279], '8x57 IS / IRS':[8.22,240], '9,3x62':[9.3,360]
};
/* ---------- Nachschlagedaten ---------- */
const komma = (n, s = 2) => n === null || n === undefined || n === '' ? '' : String(Math.round(+n * 10 ** s) / 10 ** s).replace('.', ',');
const zollText = mm => mm ? komma(mm / ZOLL, 1) : '';
// Ohne Modell, ohne Läufe oder bei unvollständiger Liste: alle 14 Kaliber
function kaliberFuer(daten, modell){
  const alle = Object.keys(KALIBER), m = daten && daten.modelle.find(x => x.id === modell);
  if (!m || /unvollständig/.test(m.hinweis || '')) return alle;
  const hat = alle.filter(k => daten.laeufe.some(l => l.modell_id === modell && l.kaliber === k));
  return hat.length ? hat : alle;
}
// Drall als Text in Zoll; '' = unbekannt. Freie Eingabe (ohne Modell): Startwert von Blaser
function drallFuer(daten, modell, kal){
  if (!modell) return zollText(KALIBER[kal][1]);
  const l = daten && daten.laeufe.find(x => x.modell_id === modell && x.kaliber === kal);
  return l ? zollText(l.drall_mm) : '';
}
// Längen von sellier-bellot.cz nicht verwenden: dasselbe Geschoss steht dort je Kaliber mit anderer Länge, teils kürzer als physikalisch möglich
const laengeVon = m => /^sellier-bellot/i.test(m.laenge_quelle || '') ? {laenge_mm:null, ohne_spitze_mm:null} : m;
const muniWerte = m => ({gewicht:komma(m.gewicht_g), v0:komma(m.v0, 0), messlauf:komma(m.messlauf_mm, 0),
  bauart:m.bleifrei ? 'frei' : 'blei', laenge:komma(laengeVon(m).laenge_mm), ohne:komma(laengeVon(m).ohne_spitze_mm)});
/* ---------- Top 10 ----------
   Nur Sorten mit V0. Sicher heißt: auch bei der ungünstigsten Geschosslänge stabil (Wert ab 1,5).
   E0 aus Gewicht und V0 laut Hersteller, ohne Umrechnung auf den eigenen Lauf: Der Messlauf fehlt bei vielen Sorten. */
const energie = m => .5 * m.gewicht_g / 1000 * m.v0 ** 2;
// Übungs-, Scheiben- und Kinopatronen, erkannt am Namen
const keineJagd = m => !/match[ -]jagd/i.test(m.sorte)
  && /cineshot|screen|vollmantel|fmj|match|target|biathlon|training|trainhunt|hpbt|\botm\b|scenar|\bclub\b|standard velocity|DS-1|ID-1|LR-1/i.test(m.sorte);
// [ungünstigster, günstigster] Stabilitätswert; ohne bekannte Geschosslänge eine Spanne
function muniSg(m, {drall, lauf, temp = 15}){
  const kaliber = KALIBER[m.kaliber][0], gewicht = +m.gewicht_g, v = v0Lauf(+m.v0, +m.messlauf_mm, lauf), {laenge_mm, ohne_spitze_mm} = laengeVon(m);
  const sg = (laenge_mm ? [+laenge_mm] : schaetzeLaenge(gewicht, kaliber, m.bleifrei))
    .map(laenge => stabilitaet({gewicht, kaliber, laenge, ohneSpitze:+ohne_spitze_mm || undefined, drall, v, temp}));
  return [Math.min(...sg), Math.max(...sg)];
}
// Zuerst sicher stabile Sorten (sicher), dann bis zur Anzahl solche, bei denen es an der unbekannten Geschosslänge hängt
function topMuni(muni, {kal, drall, lauf, temp, frei = false, alle = false, nach = 'e0'}, anzahl = 10){
  return muni.filter(m => m.kaliber === kal && +m.v0 > 0 && (!frei || m.bleifrei) && (alle || !keineJagd(m)))
    .map(m => { const [sg, best] = muniSg(m, {drall, lauf, temp}); return {m, e0:energie(m), sg, best, sicher:sg >= 1.5}; })
    .filter(x => x.sicher || (x.sg >= 1 && x.best >= 1.5))
    .sort((a, b) => b.sicher - a.sicher || b[nach] - a[nach] || b.sg - a.sg || a.m.id.localeCompare(b.m.id)).slice(0, anzahl);
}
/* ---------- Meine Ausrüstung: Arten und Felder ---------- */
const ARTEN = {
  set:['Set', [['lauf', 'Waffe und Lauf'], ['muni', 'Munition'], ['optik', 'Zieloptik'], ['sd', 'Schalldämpfer'], ['nacht', 'Wärmebild / Nachtsicht'], ['sonstiges', 'Sonstiges']]],
  waffe:['Waffe', []],
  drilling:['Drilling', []],
  optik:['Zieloptik', [['vergroesserung', 'Vergrößerung'], ['absehen', 'Absehen'], ['klick', 'Klickwert (cm auf 100 m)']]],
  sd:['Schalldämpfer', [['kaliber_bis', 'Kaliber bis']]],
  nacht:['Wärmebild / Nachtsicht', [['bauart', 'Bauart'], ['akku', 'Akku-Typ']]],
  muni:['Munition', [['kaliber', 'Kaliber'], ['gewicht', 'Gewicht (g)'], ['v0', 'V0 laut Packung (m/s)'], ['v0_selbst', 'Selbst gemessene V0 (m/s)'], ['laenge', 'Geschosslänge (mm)']]],
  sonstiges:['Sonstiges', []]
};
const text = v => String(v ?? '').trim();
// Einschießeintrag: eigene Zeile (art 'schiessen'), daten.set verweist auf das Set; kein Knopf unter "Neu anlegen"
const SCHUSS = ['set', 'datum', 'entfernung', 'hochtief', 'hoch_cm', 'seite', 'seite_cm', 'sd', 'nacht', 'muni'];
// Nur die Felder der Art speichern, leere weglassen
function datenAus(art, w){
  const nur = (o, felder) => Object.fromEntries(felder.filter(f => text(o[f])).map(f => [f, text(o[f])]));
  if (art === 'schiessen') return nur(w, SCHUSS);
  if (art !== 'waffe' && art !== 'drilling') return nur(w, ARTEN[art][1].map(f => f[0]));
  const alle = (w.laeufe || []).map(l => nur(l, ['kaliber', 'drall', 'lauf'])), voll = alle.filter(l => Object.keys(l).length);
  return voll.length ? {laeufe:art === 'drilling' ? alle : voll} : {};   // beim Drilling bleibt jeder Lauf an seinem Platz
}
/* Auswahllisten: bei Waffe, Schalldämpfer und Zieloptik nur die hinterlegten Einträge */
const LISTEN = {waffe:'modelle', sd:'sd', optik:'optik'};
const SCHROT = ['Schrot 12', 'Schrot 16', 'Schrot 20'];
function auswahl(daten, art, her){
  const q = (daten && daten[LISTEN[art]]) || [], sort = (a, b) => a.localeCompare(b, 'de', {numeric:true});
  return {hersteller:[...new Set(q.map(x => x.hersteller))].sort(sort),
    modelle:q.filter(x => x.hersteller === her).sort((a, b) => sort(a.modell, b.modell)).map(x => [x.modell, x.aktuell === false ? x.modell + ' (früher)' : x.modell])};
}
const laufKaliber = (daten, art, modellId) => art === 'drilling' ? [...SCHROT, ...Object.keys(KALIBER)] : kaliberFuer(daten, modellId);
const teilFehler = t => !text(t.name) ? 'Name fehlt' : text(t.name).length > 100 ? 'Name ist zu lang (höchstens 100 Zeichen)'
  : t.art === 'set' && !t.lauf ? 'Bitte Waffe und Lauf wählen' : '';
/* ---------- Sets ---------- */
const lebt = (teile, id) => teile[id] && !teile[id].geloescht ? teile[id] : null;
const laufText = l => [l.kaliber, l.drall && 'Drall 1:' + l.drall, l.lauf && l.lauf + ' mm'].filter(Boolean).join(', ');
// alle Läufe mit Kaliber aus den eigenen Waffen; Wert "Teil-ID:Laufnummer"
const laeufeVon = teile => Object.values(teile).filter(t => !t.geloescht && (t.art === 'waffe' || t.art === 'drilling'))
  .flatMap(t => ((t.daten || {}).laeufe || []).map((l, i) => l.kaliber ? {wert:t.id + ':' + i, waffe:t, lauf:l, text:`${t.name} – ${t.art === 'drilling' ? `Lauf ${i + 1}: ` : ''}${l.kaliber}`} : null).filter(Boolean));
const passendeMuni = (teile, kal) => Object.values(teile).filter(t => !t.geloescht && t.art === 'muni' && (t.daten || {}).kaliber === kal);
const setsMit = (teile, id) => Object.values(teile).filter(t => !t.geloescht && t.art === 'set' && Object.entries(t.daten || {}).some(([k, v]) => k === 'lauf' ? v.split(':')[0] === id : v === id));
/* ---------- Einschießen ---------- */
function schussFehler(w){
  if (!text(w.datum)) return 'Bitte ein Datum wählen';
  if (!(zahl(w.entfernung) > 0)) return 'Bitte die Entfernung in Metern eintragen';
  for (const [r, cm, was] of [['hochtief', 'hoch_cm', 'hoch/tief'], ['seite', 'seite_cm', 'links/rechts']]) {
    const t = text(w[cm]), v = zahl(t);
    if (t ? !(v >= 0) || (v > 0 && !w[r]) : w[r]) return `Bitte bei ${was} Richtung und cm zusammen eintragen`;
  }
  return '';
}
// neuester Eintrag zuerst, am selben Tag der zuletzt gespeicherte
const schuesseVon = (teile, setId) => Object.values(teile).filter(t => !t.geloescht && t.art === 'schiessen' && (t.daten || {}).set === setId)
  .sort((a, b) => String(b.daten.datum).localeCompare(String(a.daten.datum)) || String(b.geaendert).localeCompare(String(a.geaendert)));
function schussText(t){
  const d = t.daten || {};
  const lage = (cm, r, passt) => !d[cm] ? '' : zahl(d[cm]) === 0 ? passt : `${d[cm]} cm ${d[r]}`;
  return [d.entfernung + ' m', lage('hoch_cm', 'hochtief', 'Höhe passt'), lage('seite_cm', 'seite', 'Seite passt'),
    d.sd && 'mit Schalldämpfer', d.nacht && 'mit Vorsatzgerät', d.muni].filter(Boolean).join(' · ');
}
// Felder des Drallrechners für ein Set; null, wenn der Lauf fehlt oder kein Kugelkaliber hat
function setRechner(teile, set, daten){
  const s = set.daten || {}, gewaehlt = laeufeVon(teile).find(x => x.wert === s.lauf);
  if (!gewaehlt || !KALIBER[gewaehlt.lauf.kaliber]) return null;
  const {waffe, lauf} = gewaehlt, d = daten || {modelle:[], muni:[], sd:[]};
  const m = (waffe.art === 'waffe' && d.modelle.find(x => x.hersteller === waffe.hersteller && x.modell === waffe.modell)) || null;
  const r = {her:m ? m.hersteller : '', modell:m ? m.id : '', kal:lauf.kaliber, drall:lauf.drall || '', lauf:lauf.lauf || '',
    mher:'', muni:'', gewicht:'', v0:'', messlauf:'', bauart:'blei', laenge:'', ohne:'', sd:false, sdher:'', sdmodell:''};
  const mu = lebt(teile, s.muni);
  if (mu) {
    const w = mu.daten || {}, k = d.muni.find(x => x.hersteller === mu.hersteller && x.sorte === mu.modell && x.kaliber === lauf.kaliber);
    if (k) Object.assign(r, muniWerte(k), {mher:k.hersteller, muni:k.id});
    for (const f of ['gewicht', 'v0', 'laenge']) if (w[f]) r[f] = w[f];
    if (w.v0_selbst) Object.assign(r, {v0:w.v0_selbst, messlauf:''});   // selbst gemessen gilt für diesen Lauf
  }
  const sd = lebt(teile, s.sd);
  if (sd) {
    const k = d.sd.find(x => x.hersteller === sd.hersteller && x.modell === sd.modell);
    Object.assign(r, {sd:true, sdher:k ? k.hersteller : '', sdmodell:k ? k.id : ''});
  }
  return r;
}
// Server gewinnt, außer bei Einträgen, die noch nicht hochgeladen sind
function mischen(lokal, server, offen){
  const neu = Object.fromEntries(server.map(t => [t.id, t]));
  for (const id of Object.keys(offen)) if (lokal[id]) neu[id] = lokal[id];
  return neu;
}
if (typeof window === 'undefined') { module.exports = {schussFehler, schuesseVon, schussText, laeufeVon, passendeMuni, setsMit, setRechner, auswahl, laufKaliber, SCHROT, ARTEN, mischen, teilFehler, datenAus, stabilitaet, noetigerDrall, schaetzeLaenge, v0Lauf, stufe, drallMm, zahl, KALIBER, zollText, kaliberFuer, drallFuer, muniWerte, keineJagd, muniSg, topMuni}; return; }

const RW = window.RW;
if (!RW) return;
const {sb, esc, toast} = RW;
const $ = s => document.querySelector(s);

/* ---------- Speicher (nur dieses Gerät) ---------- */
const LS = 'revierwaffen.v1';
// fav: gespeicherte Munition (IDs), favOffen: noch nicht hochgeladene Änderungen {id: true = speichern, false = entfernen}
const LEER = () => ({user:null, admin:false, daten:null, fav:[], favOffen:{}, teile:{}, teileOffen:{}, tab:'teile', top:{nach:'e0', frei:false, alle:false}, r:{kal:'.308 Win', drall:'11', bauart:'blei', temp:'15'}});
let W = LEER();
try { const s = JSON.parse(localStorage.getItem(LS)); if (s && s.r) W = Object.assign(W, s); } catch(e) {}
if (zahl(W.r.drall) >= 30) W.r.drall = zollText(zahl(W.r.drall));   // Stand aus Version 57 stand in mm
const save = () => { try { localStorage.setItem(LS, JSON.stringify(W)); } catch(e) {} };

/* ---------- Anzeige ---------- */
document.head.insertAdjacentHTML('beforeend', `<style>
  #waffen .wf-g{display:grid;grid-template-columns:1fr 1fr;gap:10px 12px;align-items:end}
  #waffen .wf-g>.b{grid-column:1/-1}
  #waffen label{display:block;font-size:14px;color:var(--muted)}
  #waffen input:not([type=range]):not([type=checkbox]),#waffen select{display:block;width:100%;min-height:44px;margin-top:3px;padding:0 10px;box-sizing:border-box;
    background:var(--panel2);color:var(--fg);border:1px solid var(--line);border-radius:10px;font:16px var(--uf)}
  #waffen label.wf-h{display:flex;gap:10px;align-items:center;min-height:44px;font-size:16px;color:var(--fg)}
  #waffen .wf-h input{width:22px;height:22px;margin:0;accent-color:var(--accent)}
  #waffen [hidden]{display:none!important}
  #waffen input[type=range]{width:100%;accent-color:var(--accent);min-height:32px;margin:0}
  #waffen h3{margin:18px 0 8px;font:700 17px/1.2 var(--tf);color:var(--accent)}
  #waffen p{margin:6px 0;line-height:1.4;font-size:14.5px;overflow-wrap:anywhere}
  #waffen .wf-m{color:var(--muted);font-size:13.5px}
  #waffen .sh-head{position:sticky;top:-14px;z-index:1;background:var(--bg);padding:10px 0 6px;gap:10px}
  #wfKurz{margin-left:auto;padding:5px 10px;border:2px solid var(--line);border-radius:10px;font-size:14px}
  #wfKurz:empty{display:none}
  #wfErg{border:2px solid var(--line);border-radius:14px;padding:12px 14px;background:var(--panel2);margin-top:14px}
  #wfErg b{display:block;font:700 20px/1.2 var(--tf)}
  #waffen .gruen{border-color:#6fae5c}#waffen .gelb{border-color:#e0c040}#waffen .orange{border-color:#e08a3a}#waffen .rot{border-color:#e05a4a}
  #waffen .wf-z{display:flex;align-items:stretch;gap:8px;margin:8px 0}
  #waffen .wf-z button{background:var(--panel2);color:var(--fg);border:1px solid var(--line);border-radius:10px;font:15px/1.3 var(--uf);min-height:48px;cursor:pointer}
  #waffen .wf-n{flex:1;min-width:0;padding:8px 10px;text-align:left}
  #waffen .wf-n small{display:block;color:var(--muted);font-size:13px}
  #waffen .wf-z .wf-s{flex:none;width:48px;font-size:22px;color:var(--muted)}
  #waffen .wf-z .wf-s[aria-pressed=true]{color:var(--accent);border-color:var(--accent)}
  #waffen .wf-tabs{display:flex;gap:8px;margin:4px 0 10px}
  #waffen .wf-tabs button,#waffen .wf-b{min-height:44px;padding:0 12px;background:var(--panel2);color:var(--fg);border:1px solid var(--line);border-radius:10px;font:15px/1.3 var(--uf);cursor:pointer}
  #waffen .wf-tabs button{flex:1}
  #waffen .wf-tabs button[aria-selected=true]{color:var(--accent);border-color:var(--accent);font-weight:700}
  #waffen .wf-neu{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  #waffen .wf-akt{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
  #waffen .wf-akt .wf-b{flex:1}
  #waffen .wf-lauf{border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin:8px 0}
</style>`);
const feld = (n, l, extra = '', im = 'decimal') => `<label>${l}<input data-f="${n}" type="text" inputmode="${im}" autocomplete="off" ${extra}></label>`;
document.body.insertAdjacentHTML('beforeend', `<div id="waffen" class="ov" hidden><div class="sh" role="dialog" aria-modal="true" aria-labelledby="wfTitel">
  <div class="sh-head"><h2 id="wfTitel">Meine Waffen</h2><span id="wfKurz"></span><button class="x" type="button" data-zu aria-label="Schließen">×</button></div>
  <div class="wf-tabs" role="tablist"><button type="button" role="tab" data-tab="teile">Meine Ausrüstung</button><button type="button" role="tab" data-tab="rechner">Drallrechner</button></div>
  <div id="wfTeile" role="tabpanel"></div>
  <div id="wfRechner" role="tabpanel">
  <p class="wf-m">Passt das Geschoss zum Drall deines Laufs?</p>
  <h3>Waffe</h3><div class="wf-g">
    <label>Hersteller<select data-f="her"></select></label><label>Modell<select data-f="modell"></select></label>
    <label>Kaliber<select data-f="kal"></select></label>
    ${feld('drall', 'Drall 1: … (Zoll)', 'placeholder="unbekannt, bitte eintragen"')}
    <div class="b"><input type="range" data-r="drall" min="6" max="24" step="0.1" aria-label="Drall in Zoll je Umdrehung"><p class="wf-m" id="wfDrall"></p></div>
    ${feld('lauf', 'Deine Lauflänge (mm)', 'placeholder="z. B. 520"')}
    ${feld('messlauf', 'Messlauf laut Packung (mm)', 'placeholder="z. B. 600"')}
    <div class="b"><input type="range" data-r="lauf" min="300" max="750" step="5" aria-label="Lauflänge in mm"></div></div>
  <h3>Geschoss</h3><div class="wf-g">
    <label>Munition: Hersteller<select data-f="mher"></select></label><label>Sorte<select data-f="muni"></select></label>
    <p class="b wf-m" id="wfMuni"></p><div class="b" id="wfWahl"></div>
    ${feld('gewicht', 'Gewicht (g)', 'placeholder="z. B. 11,7"')}
    ${feld('v0', 'V0 laut Packung (m/s)', 'placeholder="z. B. 820"')}
    <label>Bauart<select data-f="bauart"><option value="blei">mit Bleikern</option><option value="frei">bleifrei</option></select></label>
    ${feld('laenge', 'Geschosslänge (mm)', 'placeholder="unbekannt"')}
    <div class="b">${feld('ohne', 'Länge ohne Kunststoffspitze (mm), nur falls vorhanden', 'placeholder="keine Spitze"')}</div></div>
  <h3>Schalldämpfer</h3><label class="wf-h"><input type="checkbox" data-f="sd">Mit Schalldämpfer</label>
  <div id="wfSd" class="wf-g"><label>Hersteller<select data-f="sdher"></select></label><label>Modell<select data-f="sdmodell"></select></label>
    <p class="b wf-m">Ändert den Stabilitätswert nicht. Die Trefferlage kann sich aber ändern: mit Schalldämpfer Probe schießen.</p><p class="b wf-m" id="wfSdQ"></p></div>
  <h3>Wetter</h3><div class="wf-g">${feld('temp', 'Temperatur (°C)', '', 'text')}
    <div><input type="range" data-r="temp" min="-20" max="35" step="1" aria-label="Temperatur in Grad Celsius"></div></div>
  <div id="wfErg" aria-live="polite"></div>
  <h3 id="wfTopT">Top 10</h3>
  <label>Sortieren nach<select data-t="nach"><option value="e0">Energie an der Mündung</option><option value="sg">Reserve beim Drall</option></select></label>
  <label class="wf-h"><input type="checkbox" data-t="frei">Nur bleifrei</label>
  <label class="wf-h"><input type="checkbox" data-t="alle">Auch Übungs- und Scheibenmunition</label>
  <div id="wfTop"></div>
  <h3>Gespeicherte Munition</h3><div id="wfFav"></div>
  <p class="wf-m">Der Rechner ersetzt kein Probeschießen. Ob die Munition für deine Waffe und das Wild zugelassen ist, prüft er nicht.</p>
  <p class="wf-m">Geschosslängen: Data from BallisticCalculator.com (https://ballisticcalculator.com/data), CC BY 4.0</p>
  </div>
</div></div>`);
const box = $('#waffen');
const f1 = (n, s = 1) => n.toLocaleString('de-DE', {minimumFractionDigits:s, maximumFractionDigits:s});

function lesen(){
  const r = W.r, x = {kaliber:KALIBER[r.kal][0], drall:drallMm(r.drall), gewicht:zahl(r.gewicht), laenge:zahl(r.laenge), ohneSpitze:zahl(r.ohne),
    v0:zahl(r.v0), lauf:zahl(r.lauf), messlauf:zahl(r.messlauf), temp:zahl(r.temp)};
  const leer = k => !String(r[k] ?? '').trim(), f = [];
  const pruefe = (wert, von, bis, name, k, pflicht) => {
    if (leer(k)) { if (pflicht) f.push(`${name} fehlt`); } else if (!(wert >= von && wert <= bis)) f.push(`${name} prüfen (${von} bis ${bis})`);
  };
  if (leer('drall')) f.push('Drall unbekannt, bitte eintragen');
  else if (!(x.drall >= 100 && x.drall <= 760)) f.push('Drall prüfen (Zoll je Umdrehung, z. B. 11)');
  pruefe(x.gewicht, 1, 30, 'Gewicht', 'gewicht', true);
  pruefe(x.v0, 200, 1500, 'V0', 'v0', true);
  pruefe(x.laenge, 5, 60, 'Geschosslänge', 'laenge');
  pruefe(x.ohneSpitze, 5, 60, 'Länge ohne Spitze', 'ohne');
  pruefe(x.lauf, 200, 900, 'Lauflänge', 'lauf');
  pruefe(x.messlauf, 200, 900, 'Messlauf', 'messlauf');
  pruefe(x.temp, -40, 50, 'Temperatur', 'temp');
  if (x.ohneSpitze && !x.laenge) f.push('Geschosslänge mit Spitze fehlt');
  else if (x.ohneSpitze > x.laenge) f.push('Länge ohne Spitze ist größer als die ganze Länge');
  return {x, f};
}
function rechnen(){
  topZeigen();
  const {x, f} = lesen(), erg = $('#wfErg'), kurz = $('#wfKurz');
  kurz.textContent = kurz.className = '';
  const m = W.daten && W.daten.modelle.find(x => x.id === W.r.modell);
  const l = m && W.daten.laeufe.find(x => x.modell_id === m.id && x.kaliber === W.r.kal);
  $('#wfDrall').textContent = !m ? 'Startwert ist der Drall von Blaser, bitte mit deiner Waffe vergleichen.'
    : [m.hinweis, l && l.drall_mm ? `Quelle: ${l.quelle}. Der Drall kann je nach Baujahr abweichen.` : 'Drall unbekannt, bitte eintragen (oder mit dem Putzstock messen).'].filter(Boolean).join('. ').replace(/\.\./g, '.');
  if (f.length) { erg.className = ''; erg.innerHTML = `<p>${f.map(esc).join('<br>')}</p>`; return; }
  const v = v0Lauf(x.v0, x.messlauf, x.lauf);
  const basis = {kaliber:x.kaliber, gewicht:x.gewicht, drall:x.drall, v, temp:Number.isFinite(x.temp) ? x.temp : 15};
  const laengen = x.laenge ? [x.laenge] : schaetzeLaenge(x.gewicht, x.kaliber, W.r.bauart === 'frei');
  const faelle = laengen.map(laenge => ({...basis, laenge, ohneSpitze:x.ohneSpitze || undefined}));
  const sg = faelle.map(stabilitaet), schlecht = Math.min(...sg), s = stufe(schlecht), gut = stufe(Math.max(...sg));
  const unklar = s.farbe !== gut.farbe;
  erg.className = unklar ? '' : s.farbe;
  kurz.className = erg.className; kurz.textContent = unklar ? 'Noch unklar' : `${s.titel} · ${f1(schlecht, 2)}`;
  const lang = faelle[faelle.length - 1];
  erg.innerHTML = `<b>${unklar ? 'Noch unklar' : s.titel}</b>
    <p>${unklar ? `Je nach Geschosslänge: „${s.titel}“ bis „${gut.titel}“. Miss die Geschosslänge für ein klares Ergebnis.` : s.text}</p>
    <p>Stabilitätswert: ${x.laenge ? f1(sg[0], 2) : `${f1(schlecht, 2)} bis ${f1(Math.max(...sg), 2)}`} (ab 1,5 stabil, unter 1,0 instabil)</p>
    <p>Für 1,5 nötig: Drall 1:${f1(Math.floor(noetigerDrall(lang) / ZOLL * 10) / 10)} oder schneller (kleinere Zahl)</p>
    ${v !== x.v0 ? `<p>V0 aus deinem Lauf: etwa ${f1(v, 0)} m/s, gerechnet mit 2,5 m/s je cm</p>` : ''}
    ${x.laenge ? '' : `<p class="wf-m">Geschosslänge grob geschätzt: ${f1(laengen[0], 0)} bis ${f1(laengen[1], 0)} mm.</p>`}`;
}
/* ---------- Top 10 und gespeicherte Munition ---------- */
const zeile = (m, platz, info) => { const an = W.fav.includes(m.id), name = `${m.hersteller} ${m.sorte}`;
  return `<div class="wf-z"><button type="button" class="wf-n" data-nimm="${esc(m.id)}">${platz ? platz + '. ' : ''}${esc(name)}${m.bleifrei ? ' (bleifrei)' : ''}<small>${esc(info)}</small></button>
    <button type="button" class="wf-s" data-stern="${esc(m.id)}" aria-pressed="${an}" aria-label="${esc(name)} ${an ? 'nicht mehr speichern' : 'speichern'}">${an ? '★' : '☆'}</button></div>`; };
const e0Text = m => +m.v0 ? `E0 ${f1(energie(m), 0)} J · V0 ${f1(+m.v0, 0)} m/s` : 'V0 fehlt';
function topZeigen(){
  const muni = W.daten ? W.daten.muni : [], t = W.top, drall = drallMm(W.r.drall), lauf = zahl(W.r.lauf), temp = zahl(W.r.temp);
  box.querySelectorAll('[data-t]').forEach(e => { if (e.type === 'checkbox') e.checked = !!t[e.dataset.t]; else e.value = t[e.dataset.t]; });
  $('#wfTopT').textContent = `Top 10 in ${W.r.kal}`;
  const wahl = muni.find(m => m.id === W.r.muni), an = wahl && W.fav.includes(wahl.id);
  $('#wfWahl').innerHTML = wahl ? `<div class="wf-z"><button type="button" class="wf-n" data-stern="${esc(wahl.id)}" aria-pressed="${an}">${an ? '★ Gespeichert' : '☆ Diese Munition speichern'}</button></div>` : '';
  const ok = drall >= 100 && drall <= 760;
  const top = ok ? topMuni(muni, {kal:W.r.kal, drall, lauf:lauf >= 200 && lauf <= 900 ? lauf : NaN, temp:temp >= -40 && temp <= 50 ? temp : 15, ...t}) : [];
  $('#wfTop').innerHTML = !muni.length ? '<p>Die Munitionsliste wird mit Internet geladen.</p>' : !ok ? '<p>Trage zuerst den Drall ein.</p>'
    : (top.length ? top.map((x, i) => zeile(x.m, i + 1, `${e0Text(x.m)} · ${x.sicher ? 'passt' : 'noch unklar'}, Stabilität ${f1(x.sg, 2)}${x.best > x.sg ? ' bis ' + f1(x.best, 2) : ''}`)).join('') : '<p>Keine passende Sorte mit bekannter V0 gefunden.</p>')
      + `<p class="wf-m">„Passt“: laut Rechnung stabil, ab 1,5. „Noch unklar“: Die Geschosslänge ist unbekannt, miss sie und trage sie oben ein. Sorten ohne V0 fehlen. E0 ist aus Gewicht und V0 der Quelle berechnet, nicht für deinen Lauf. Die Reihenfolge sagt nichts über Präzision oder Wirkung im Wild. Übungsmunition wird nur am Namen erkannt.</p>`;
  const fav = W.fav.map(id => muni.find(m => m.id === id)).filter(Boolean)
    .sort((a, b) => a.kaliber.localeCompare(b.kaliber, 'de', {numeric:true}) || a.hersteller.localeCompare(b.hersteller, 'de') || a.sorte.localeCompare(b.sorte, 'de', {numeric:true}));
  const weg = muni.length ? W.fav.length - fav.length : 0;
  $('#wfFav').innerHTML = (fav.map(m => zeile(m, 0, `${m.kaliber} · ${e0Text(m)}`)).join('') || (weg ? '' : '<p class="wf-m">Noch nichts gespeichert. Tippe bei einer Sorte auf den Stern.</p>'))
    + (weg ? `<p class="wf-m">${weg} gespeicherte Sorte(n) stehen nicht mehr in der Munitionsliste.</p>` : '')
    + (Object.keys(W.favOffen).length ? '<p class="wf-m">Noch nicht hochgeladen, bisher nur auf diesem Gerät.</p>' : '');
}
let favLauf = false;
async function favSync(){
  if (!sb || !W.admin || !navigator.onLine || favLauf) return;
  favLauf = true;
  const id = W.user, t = () => sb.from('munition_favoriten');
  try {
    for (const [m, an] of Object.entries(W.favOffen)) {
      const {error} = await (an ? t().upsert({user_id:id, munition_id:m}, {onConflict:'user_id,munition_id', ignoreDuplicates:true}) : t().delete().eq('user_id', id).eq('munition_id', m));
      if (error || W.user !== id) return;       // bleibt vorgemerkt, nächster Versuch beim Öffnen oder online
      if (W.favOffen[m] === an) delete W.favOffen[m];
      save();
    }
    const {data, error} = await t().select('munition_id').eq('user_id', id);
    if (error || W.user !== id) return;
    const s = new Set(data.map(x => x.munition_id));
    for (const [m, an] of Object.entries(W.favOffen)) an ? s.add(m) : s.delete(m);   // während des Ladens geändert
    W.fav = [...s]; save();
  } finally {
    favLauf = false;
    if (!box.hidden) topZeigen();
  }
}
function stern(id){
  const an = !W.fav.includes(id);
  W.fav = an ? [...W.fav, id] : W.fav.filter(x => x !== id);
  W.favOffen[id] = an;
  save(); topZeigen(); toast(an ? 'Munition gespeichert.' : 'Nicht mehr gespeichert.');
  favSync();
}
function nimm(id){
  const m = W.daten && W.daten.muni.find(x => x.id === id);
  if (!m) return;
  if (W.r.kal !== m.kaliber) {
    if (!kaliberFuer(W.daten, W.r.modell).includes(m.kaliber)) W.r.her = W.r.modell = '';
    W.r.kal = m.kaliber; W.r.drall = drallFuer(W.daten, W.r.modell, m.kaliber);
  }
  Object.assign(W.r, muniWerte(m), {mher:m.hersteller, muni:m.id});
  save(); fuellen(); rechnen(); $('#wfErg').scrollIntoView({block:'center'});
}
const regler = n => n === 'drall' ? drallMm(W.r.drall) / ZOLL : zahl(W.r[n]);
const sel = n => box.querySelector(`select[data-f="${n}"]`);
function optionen(n, liste, leer){
  const e = sel(n);
  e.innerHTML = (leer === null ? '' : `<option value="">${esc(leer)}</option>`) + liste.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
  e.value = W.r[n] ?? '';
  if (e.selectedIndex < 0) e.selectedIndex = 0;
  W.r[n] = e.value;
}
const einmal = a => [...new Set(a)].sort((x, y) => x.localeCompare(y, 'de')).map(x => [x, x]);
const nachName = (a, n) => a.sort((x, y) => x[n].localeCompare(y[n], 'de', {numeric:true})).map(x => [x.id, x[n]]);
function listen(){
  const d = W.daten || {modelle:[], laeufe:[], muni:[], sd:[]}, r = W.r;
  optionen('her', einmal(d.modelle.map(m => m.hersteller)), 'nicht in der Liste');
  optionen('modell', nachName(d.modelle.filter(m => m.hersteller === r.her), 'modell'), r.her ? 'Modell wählen' : '–');
  optionen('kal', kaliberFuer(W.daten, r.modell).map(k => [k, k]), null);
  const passend = d.muni.filter(m => m.kaliber === r.kal);
  optionen('mher', einmal(passend.map(m => m.hersteller)), passend.length ? 'eigene Werte' : 'keine Daten, eigene Werte');
  const sorten = passend.filter(m => m.hersteller === r.mher).map(m => ({id:m.id, name:m.sorte + (m.bleifrei ? ' (bleifrei)' : '')}));
  optionen('muni', nachName(sorten, 'name'), r.mher ? 'Sorte wählen' : '–');
  optionen('sdher', einmal(d.sd.map(s => s.hersteller)), 'nicht angegeben');
  optionen('sdmodell', nachName(d.sd.filter(s => s.hersteller === r.sdher), 'modell'), r.sdher ? 'Modell wählen' : '–');
  const m = d.muni.find(x => x.id === r.muni), s = d.sd.find(x => x.id === r.sdmodell);
  $('#wfMuni').textContent = m ? `Quelle: ${m.quelle}, Stand ${m.stand}.${m.v0 ? '' : ' V0 fehlt, bitte eintragen.'}${laengeVon(m).laenge_mm ? '' : ' Geschosslänge unbekannt.'}`
    : W.daten ? '' : 'Die Auswahllisten werden beim ersten Öffnen mit Internet geladen.';
  $('#wfSd').hidden = !r.sd;
  $('#wfSdQ').textContent = s ? `${s.hinweis ? s.hinweis + '. ' : ''}Quelle: ${s.quelle}` : '';
}
function fuellen(){
  listen();
  box.querySelectorAll('input[data-f]').forEach(e => { if (e.type === 'checkbox') e.checked = !!W.r[e.dataset.f]; else e.value = W.r[e.dataset.f] ?? ''; });
  box.querySelectorAll('select[data-f="bauart"]').forEach(e => { e.value = W.r.bauart; });
  box.querySelectorAll('[data-r]').forEach(e => { const n = regler(e.dataset.r); if (Number.isFinite(n)) e.value = n; });
}
const FELDER_MUNI = ['gewicht', 'v0', 'messlauf', 'laenge', 'ohne'];
const muniWeg = () => { if (W.r.muni) FELDER_MUNI.forEach(n => { W.r[n] = ''; }); W.r.muni = ''; };
box.addEventListener('input', e => {
  const {f, r, t} = e.target.dataset;
  if (t) { W.top[t] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; save(); topZeigen(); return; }
  if (!f && !r) return;
  const wert = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
  if (r) { W.r[r] = r === 'drall' ? komma(wert, 1) : wert; box.querySelector(`[data-f="${r}"]`).value = W.r[r]; }
  else {
    W.r[f] = wert;
    if (f === 'her') W.r.modell = '';
    if (f === 'her' || f === 'modell' || f === 'kal') {
      const vorher = W.r.kal, erlaubt = kaliberFuer(W.daten, W.r.modell);
      if (!erlaubt.includes(W.r.kal)) W.r.kal = erlaubt[0];
      if (f === 'kal' || W.r.kal !== vorher) muniWeg();
      W.r.drall = drallFuer(W.daten, W.r.modell, W.r.kal);
    }
    if (f === 'mher') muniWeg();
    if (f === 'muni') { const m = W.daten.muni.find(x => x.id === wert); if (m) Object.assign(W.r, muniWerte(m)); }
    if (FELDER_MUNI.includes(f) || f === 'bauart') W.r.muni = '';
    if (f === 'sdher') W.r.sdmodell = '';
    if (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') fuellen();
    else {
      if (FELDER_MUNI.includes(f)) { sel('muni').value = ''; $('#wfMuni').textContent = ''; }
      const g = box.querySelector(`[data-r="${f}"]`), n = regler(f);
      if (g && Number.isFinite(n)) g.value = n;
    }
  }
  save(); rechnen();
});
const zu = () => { box.hidden = true; };
box.addEventListener('click', e => {
  const s = e.target.closest('[data-stern]'), n = e.target.closest('[data-nimm]');
  if (s) { const ort = '#' + s.closest('[id]').id, id = s.dataset.stern; stern(id); const neu = box.querySelector(`${ort} [data-stern="${CSS.escape(id)}"]`); if (neu) neu.focus({preventScroll:true}); }
  if (n) nimm(n.dataset.nimm);
});
box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-zu]')) zu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) zu(); });

/* ---------- Meine Ausrüstung ---------- */
let form = null;                 // offenes Formular: {id, art, neu}
let teileLauf = false, teileNochmal = false, teileFehler = false;
const teileListe = () => Object.values(W.teile).filter(t => !t.geloescht).sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric:true}));
const kurzInfo = t => {
  const d = t.daten || {};
  const lauf = laufText;
  if (t.art === 'set') return [(laeufeVon(W.teile).find(x => x.wert === d.lauf) || {text:'Waffe fehlt'}).text, (lebt(W.teile, d.muni) || {}).name].filter(Boolean).join(' · ');
  return [[t.hersteller, t.modell].filter(Boolean).join(' '), ...(d.laeufe ? d.laeufe.map(lauf) : [d.kaliber || d.vergroesserung || d.bauart || d.kaliber_bis])].filter(Boolean).join(' · ');
};
function teileStatus(){
  const e = $('#wfSync'); if (!e) return;
  const n = Object.keys(W.teileOffen).length;
  e.textContent = !navigator.onLine || !sb ? (n ? `Offline: ${n} Änderung(en) nur auf diesem Gerät.` : 'Offline.')
    : n ? (teileFehler ? `${n} Änderung(en) konnten nicht hochgeladen werden. Nächster Versuch beim Öffnen.` : 'Wird hochgeladen …')
    : teileFehler ? 'Abgleich fehlgeschlagen, gezeigt wird der Stand auf diesem Gerät.' : '';
}
function teileZeigen(){
  if (form) return teileStatus();          // ein offenes Formular bleibt stehen
  const alle = teileListe();
  $('#wfTeile').innerHTML = `<p class="wf-m" id="wfSync" aria-live="polite"></p>
    <h3>Neu anlegen</h3><div class="wf-neu">${Object.entries(ARTEN).map(([k, a]) => `<button type="button" class="wf-b" data-neu="${k}">${a[0]}</button>`).join('')}</div>
    ${Object.entries(ARTEN).map(([k, a]) => { const l = alle.filter(t => t.art === k); return l.length ? `<h3>${a[0]}</h3>` + l.map(t =>
      `<div class="wf-z"><button type="button" class="wf-n" data-teil="${esc(t.id)}">${esc(t.name)}<small>${esc(kurzInfo(t))}</small></button></div>`).join('') : ''; }).join('')}
    ${alle.length ? '' : '<p class="wf-m">Noch nichts angelegt.</p>'}
    <p class="wf-m">Nur du siehst diese Einträge. Trage keine Seriennummern, WBK-Daten oder Aufbewahrungsorte ein.</p>`;
  teileStatus();
}
const eingabe = (n, l, wert, extra = '') => `<label>${l}<input data-e="${n}" type="text" autocomplete="off" value="${esc(wert ?? '')}" ${extra}></label>`;
const optHtml = (wert, liste) => { const paare = new Map(liste.map(v => Array.isArray(v) ? v : [v, v])); if (wert && !paare.has(wert)) paare.set(wert, wert);
  return '<option value="">nicht angegeben</option>' + [...paare].map(([v, t]) => `<option value="${esc(v)}"${v === wert ? ' selected' : ''}>${esc(t)}</option>`).join(''); };
const wahlFeld = (n, l, wert, liste) => `<label>${l}<select data-e="${n}">${optHtml(wert, liste)}</select></label>`;
const laufBlock = (l, kaliber, nr) => `<div class="wf-lauf">${nr ? `<p class="wf-m">Lauf ${nr}</p>` : ''}<div class="wf-g">${wahlFeld('kaliber', 'Kaliber', l.kaliber, kaliber)}${eingabe('drall', 'Drall 1: … (Zoll)', l.drall, 'inputmode="decimal"')}${eingabe('lauf', 'Lauflänge (mm)', l.lauf, 'inputmode="numeric"')}${nr ? '' : '<button type="button" class="wf-b" data-laufweg>Lauf entfernen</button>'}</div></div>`;
// Auswahlfelder eines Sets; gelöschte Teile fallen aus der Liste
const setFelder = d => {
  const lauf = laeufeVon(W.teile), gew = lauf.find(x => x.wert === d.lauf);
  const teile = art => (art === 'muni' ? passendeMuni(W.teile, gew && gew.lauf.kaliber) : teileListe().filter(t => t.art === art)).map(t => [t.id, t.name]);
  return ARTEN.set[1].map(([n, l]) => {
    const liste = n === 'lauf' ? lauf.map(x => [x.wert, x.text]) : teile(n);
    return `<div class="b">${wahlFeld(n, l, liste.some(x => x[0] === d[n]) ? d[n] : '', liste)}</div>`;
  }).join('') + (lauf.length ? '' : '<p class="wf-m b">Lege zuerst unter „Waffe“ eine Waffe mit Kaliber an.</p>');
};
// Munition: Auswahlliste, das Textfeld erscheint nur bei "nicht in der Liste"
const muniFeld = (n, l, wert) => `<label>${l}<select data-w="${n}" hidden></select>${eingabe(n, '', wert, `maxlength="100" aria-label="${l}"`)}</label>`;
const modellVon = (her, mod) => W.daten && W.daten.modelle.find(x => x.hersteller === her && x.modell === mod);
function formZeigen(t){
  form = {id:t.id || crypto.randomUUID(), art:t.art, neu:!t.id};
  if (t.art === 'schiessen') return schussZeigen(t);
  const d = t.daten || {}, a = ARTEN[t.art];
  const set = t.art === 'set';
  const felder = set ? setFelder(d) : a[1].map(([n, l]) => n === 'bauart' ? wahlFeld(n, l, d[n], ['Vorsatzgerät', 'Handgerät', 'Zielgerät'])
    : n === 'kaliber' ? wahlFeld(n, l, d[n], Object.keys(KALIBER))
    : eingabe(n, l, d[n], ['klick', 'gewicht', 'v0', 'v0_selbst', 'laenge'].includes(n) ? 'inputmode="decimal"' : '')).join('');
  const liste = LISTEN[t.art] && auswahl(W.daten, t.art, t.hersteller);
  const wer = set ? '' : t.art === 'muni' ? muniFeld('hersteller', 'Hersteller', t.hersteller) + muniFeld('modell', 'Sorte', t.modell) : liste ? wahlFeld('hersteller', 'Hersteller', t.hersteller, liste.hersteller) + wahlFeld('modell', 'Modell', t.modell, liste.modelle)
    : eingabe('hersteller', 'Hersteller', t.hersteller, 'maxlength="100" list="wfLH"') + eingabe('modell', 'Modell', t.modell, 'maxlength="100" list="wfLM"');
  const m = modellVon(t.hersteller, t.modell), kaliber = laufKaliber(W.daten, t.art, m && m.id);
  const laeufe = t.art === 'drilling' ? [0, 1, 2].map(i => laufBlock((d.laeufe || [])[i] || {}, kaliber, i + 1)).join('')
    : t.art === 'waffe' ? `<div id="wfLaeufe">${(d.laeufe || [{}]).map(l => laufBlock(l, kaliber)).join('')}</div><button type="button" class="wf-b" data-laufneu>Weiteren Lauf hinzufügen</button>
      <p class="wf-m">Ein vorgeschlagener Drall kommt aus der Datenbank. Bitte mit deiner Waffe vergleichen.</p>` : '';
  $('#wfTeile').innerHTML = `<h3>${a[0]}: ${form.neu ? 'neu' : 'ändern'}</h3>${liste && !liste.hersteller.length ? '<p class="wf-m">Die Auswahllisten werden beim ersten Öffnen mit Internet geladen.</p>' : ''}<div class="wf-g">
      <div class="b">${eingabe('name', 'Name (Pflicht)', t.name, 'maxlength="100"')}</div>
      ${wer}
      ${felder}</div><datalist id="wfLH"></datalist><datalist id="wfLM"></datalist>
    ${laeufe}
    <div class="wf-g"><div class="b">${eingabe('notiz', 'Notiz', t.notiz, 'maxlength="500"')}</div></div>
    <p id="wfFehler" role="alert"></p>
    <div class="wf-akt"><button type="button" class="wf-b" data-ok>Speichern</button><button type="button" class="wf-b" data-ab>Abbrechen</button>${form.neu ? '' : '<button type="button" class="wf-b" data-weg>Löschen</button>'}</div>
    ${set ? '<div class="wf-akt"><button type="button" class="wf-b" data-rechner>Im Drallrechner öffnen</button></div>' : ''}
    ${set && !form.neu ? schussListe(form.id) : ''}`;
  if (set) form.start = JSON.stringify(formWerte());
  vorschlaege();
  box.querySelector('.sh').scrollTop = 0;
}
const schussListe = setId => `<h3>Einschießen</h3>
  <div class="wf-akt"><button type="button" class="wf-b" data-schuss>Neuer Eintrag</button></div>
  ${schuesseVon(W.teile, setId).map(t => `<div class="wf-z"><button type="button" class="wf-n" data-teil="${esc(t.id)}">${esc(datumText(t.daten.datum))}<small>${esc(schussText(t))}</small>${t.notiz ? `<small>${esc(t.notiz)}</small>` : ''}</button></div>`).join('') || '<p class="wf-m">Noch kein Eintrag.</p>'}`;
const datumText = s => String(s || '').split('-').reverse().join('.');
const haken = (n, l, an) => `<label class="wf-h b"><input data-e="${n}" type="checkbox"${an ? ' checked' : ''}>${l}</label>`;
// Formular eines Einschießeintrags; t ohne id = neu, dann aus dem Set vorbelegt
function schussZeigen(t){
  const setId = (t.daten || {}).set, set = W.teile[setId], s = (set && set.daten) || {};
  const d = t.id ? t.daten : {datum:new Date().toLocaleDateString('sv'), entfernung:'100', sd:lebt(W.teile, s.sd) ? '1' : '',
    nacht:lebt(W.teile, s.nacht) ? '1' : '', muni:(lebt(W.teile, s.muni) || {}).name || ''};
  form = {id:t.id || crypto.randomUUID(), art:'schiessen', neu:!t.id, set:setId, muni:d.muni || ''};
  $('#wfTeile').innerHTML = `<h3>Einschießen: ${form.neu ? 'neu' : 'ändern'}</h3>
    <p class="wf-m">${esc([set && set.name, form.muni].filter(Boolean).join(' · '))}</p><div class="wf-g">
      <div class="b"><label>Datum<input data-e="datum" type="date" value="${esc(d.datum || '')}"></label></div>
      <div class="b">${eingabe('entfernung', 'Entfernung (m)', d.entfernung, 'inputmode="numeric"')}</div>
      ${wahlFeld('hochtief', 'Treffer hoch/tief', d.hochtief, ['hoch', 'tief'])}${eingabe('hoch_cm', 'Abstand (cm)', d.hoch_cm, 'inputmode="decimal" aria-label="Abstand hoch/tief in cm"')}
      ${wahlFeld('seite', 'Treffer links/rechts', d.seite, ['links', 'rechts'])}${eingabe('seite_cm', 'Abstand (cm)', d.seite_cm, 'inputmode="decimal" aria-label="Abstand links/rechts in cm"')}
      ${haken('sd', 'Mit Schalldämpfer', d.sd)}${haken('nacht', 'Mit Vorsatzgerät', d.nacht)}
      <div class="b">${eingabe('notiz', 'Notiz', t.notiz, 'maxlength="500"')}</div></div>
    <p id="wfFehler" role="alert"></p>
    <div class="wf-akt"><button type="button" class="wf-b" data-ok>Speichern</button><button type="button" class="wf-b" data-ab>Abbrechen</button>${form.neu ? '' : '<button type="button" class="wf-b" data-weg>Löschen</button>'}</div>`;
  box.querySelector('.sh').scrollTop = 0;
}
const zurueckZumSet = setId => formZeigen(W.teile[setId]);
const fw = (n, wurzel = $('#wfTeile')) => wurzel.querySelector(`[data-e="${n}"]`);
// Listen auffrischen und Werte aus den Nachschlagetabellen vorschlagen
function vorschlaege(geaendert){
  const d = W.daten; if (!d || !form) return;
  const art = form.art, wahl = geaendert === 'hersteller' || geaendert === 'modell';
  if (art === 'set' || art === 'schiessen') return;
  const her = fw('hersteller') ? text(fw('hersteller').value) : '';
  if (geaendert === 'hersteller' && LISTEN[art]) fw('modell').value = '';
  const mod = text(fw('modell').value), kal = fw('kaliber') && fw('kaliber').value;
  const setze = (e, wert) => { if (e && (!e.value || e.dataset.auto)) { e.value = wert || ''; e.dataset.auto = wert ? '1' : ''; } };
  if (LISTEN[art]) {
    const a = auswahl(d, art, her);
    fw('hersteller').innerHTML = optHtml(her, a.hersteller);
    fw('modell').innerHTML = optHtml(mod, a.modelle);
  }
  if (art === 'waffe') {
    const m = modellVon(her, mod), erlaubt = laufKaliber(d, art, m && m.id);
    $('#wfTeile').querySelectorAll('.wf-lauf').forEach(z => {
      const k = fw('kaliber', z), alt = wahl && !erlaubt.includes(k.value) ? '' : k.value;
      k.innerHTML = optHtml(alt, erlaubt);
      if (!geaendert) return;
      const l = m && d.laeufe.find(x => x.modell_id === m.id && x.kaliber === alt);
      setze(fw('drall', z), l && l.drall_mm ? zollText(l.drall_mm) : '');
    });
  }
  if (art === 'optik' && wahl) {
    const o = (d.optik || []).find(x => x.hersteller === her && x.modell === mod) || {};
    setze(fw('vergroesserung'), o.vergroesserung); setze(fw('klick'), komma(o.klick)); setze(fw('absehen'), o.absehen);
  }
  if (art !== 'muni') return;
  const quelle = d.muni.filter(m => !kal || m.kaliber === kal);
  const listeWahl = (n, werte) => {
    const s = $(`#wfTeile [data-w="${n}"]`), feld = fw(n), liste = [...new Set(werte)].sort((a, b) => a.localeCompare(b, 'de', {numeric:true}));
    const frei = !!s.dataset.frei || (!geaendert && !!feld.value && !liste.includes(feld.value));
    if (!frei && !liste.includes(feld.value)) feld.value = '';
    s.innerHTML = optHtml('', liste) + '<option value="__frei">nicht in der Liste</option>';
    s.value = frei ? '__frei' : feld.value;
    if (frei) s.dataset.frei = '1';
    s.hidden = false; feld.hidden = !frei;
  };
  listeWahl('hersteller', quelle.map(x => x.hersteller));
  if ($('#wfTeile [data-w="hersteller"]').dataset.frei) $('#wfTeile [data-w="modell"]').dataset.frei = '1';
  listeWahl('modell', quelle.filter(x => x.hersteller === text(fw('hersteller').value)).map(x => x.sorte));
  if (!['hersteller', 'modell', 'kaliber'].includes(geaendert)) return;
  const treffer = quelle.find(x => x.hersteller === text(fw('hersteller').value) && x.sorte === text(fw('modell').value)), w = treffer ? muniWerte(treffer) : {};
  if (treffer) setze(fw('kaliber'), treffer.kaliber);
  ['gewicht', 'v0', 'laenge'].forEach(n => setze(fw(n), w[n]));
}
function merken(zeile){
  zeile.geaendert = new Date().toISOString();
  W.teile[zeile.id] = zeile; W.teileOffen[zeile.id] = true;
  save(); form = null; teileZeigen(); teileSync();
}
function formWerte(){
  const w = {art:form.art};
  $('#wfTeile').querySelectorAll('[data-e]').forEach(e => { if (!e.closest('.wf-lauf')) w[e.dataset.e] = e.type === 'checkbox' ? (e.checked ? '1' : '') : e.value; });
  w.laeufe = [...$('#wfTeile').querySelectorAll('.wf-lauf')].map(z => Object.fromEntries(['kaliber', 'drall', 'lauf'].map(n => [n, fw(n, z).value])));
  return w;
}
function speichern(){
  const w = formWerte();
  if (form.art === 'schiessen') {
    const fehler = schussFehler(w), setId = form.set;
    if (fehler) { $('#wfFehler').textContent = fehler; return; }
    merken({id:form.id, art:'schiessen', name:datumText(w.datum), hersteller:null, modell:null, notiz:text(w.notiz) || null, daten:datenAus('schiessen', {...w, set:setId, muni:form.muni}), geloescht:false});
    zurueckZumSet(setId); toast('Gespeichert.'); return;
  }
  const f = teilFehler(w);
  if (f) { $('#wfFehler').textContent = f; fw('name').focus(); return; }
  merken({id:form.id, art:form.art, name:text(w.name), hersteller:text(w.hersteller) || null, modell:text(w.modell) || null, notiz:text(w.notiz) || null, daten:datenAus(form.art, w), geloescht:false});
  toast('Gespeichert.');
}
async function teileSync(){
  if (!sb || !W.admin || !W.user || !navigator.onLine) return teileStatus();
  if (teileLauf) { teileNochmal = true; return; }
  teileLauf = true; teileFehler = false;
  const id = W.user, t = () => sb.from('ausruestung');
  try {
    for (const tid of Object.keys(W.teileOffen)) {
      const zeile = W.teile[tid];
      if (!zeile) { delete W.teileOffen[tid]; continue; }
      const stand = zeile.geaendert;
      const {error} = await t().upsert({...zeile, user_id:id});
      if (W.user !== id) return;
      if (error) { console.warn('Ausrüstung', error); teileFehler = true; continue; }   // bleibt vorgemerkt
      if (W.teile[tid] && W.teile[tid].geaendert === stand) delete W.teileOffen[tid];     // nicht, wenn inzwischen wieder geändert
      save();
    }
    const {data, error} = await t().select('*');
    if (W.user !== id) return;
    if (error) { teileFehler = true; return; }
    W.teile = mischen(W.teile, data, W.teileOffen); save();
  } finally {
    teileLauf = false; teileZeigen();
    if (teileNochmal) { teileNochmal = false; teileSync(); }
  }
}
function reiter(name){
  W.tab = name; save();
  box.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === name));
  $('#wfTeile').hidden = name !== 'teile'; $('#wfRechner').hidden = name !== 'rechner'; $('#wfKurz').hidden = name !== 'rechner';
}
function imRechner(){
  const r = setRechner(W.teile, {daten:datenAus('set', formWerte())}, W.daten);
  if (!r) { $('#wfFehler').textContent = 'Bitte Waffe und Lauf mit Kugelkaliber wählen.'; return; }
  Object.assign(W.r, r); form = null; teileZeigen(); fuellen(); rechnen(); reiter('rechner'); box.querySelector('.sh').scrollTop = 0;
  if (!r.drall) toast('Drall fehlt, bitte eintragen.');
}
$('#wfTeile').addEventListener('input', e => {
  const w = e.target.dataset.w;
  if (w) {
    const feld = fw(w), frei = e.target.value === '__frei';
    e.target.dataset.frei = frei ? '1' : '';
    feld.value = frei ? '' : e.target.value; feld.hidden = !frei;
    if (w === 'hersteller') { fw('modell').value = ''; $('#wfTeile [data-w="modell"]').dataset.frei = ''; }
    vorschlaege(w);
    if (frei) feld.focus();
    return;
  }
  const n = e.target.dataset.e; if (!n) return;
  if (form.art === 'schiessen') return;
  if (form.art === 'set') {                       // Lauf gewechselt: nur passende Munition anbieten
    if (n === 'lauf') {
      const g = laeufeVon(W.teile).find(x => x.wert === e.target.value), m = fw('muni');
      m.innerHTML = optHtml('', passendeMuni(W.teile, g && g.lauf.kaliber).map(t => [t.id, t.name]));
    }
    return;
  }
  delete e.target.dataset.auto;                  // selbst eingetragene Werte werden nicht überschrieben
  if (['hersteller', 'modell', 'kaliber'].includes(n)) vorschlaege(n);
});
box.addEventListener('click', e => {
  const k = s => e.target.closest(s);
  if (k('[data-tab]')) reiter(k('[data-tab]').dataset.tab);
  else if (k('[data-neu]')) formZeigen({art:k('[data-neu]').dataset.neu});
  else if (k('[data-teil]')) formZeigen(W.teile[k('[data-teil]').dataset.teil]);
  else if (k('[data-laufneu]')) $('#wfLaeufe').insertAdjacentHTML('beforeend', laufBlock({}, laufKaliber(W.daten, 'waffe', (modellVon(text(fw('hersteller').value), text(fw('modell').value)) || {}).id)));
  else if (k('[data-laufweg]')) k('.wf-lauf').remove();
  else if (k('[data-ok]')) speichern();
  else if (k('[data-rechner]')) imRechner();
  else if (k('[data-schuss]')) {
    if (JSON.stringify(formWerte()) !== form.start) $('#wfFehler').textContent = 'Bitte zuerst das Set speichern.', $('#wfFehler').scrollIntoView({block:'center'});
    else schussZeigen({daten:{set:form.id}});
  }
  else if (k('[data-ab]')) { const setId = form.set; form = null; if (setId) zurueckZumSet(setId); else teileZeigen(); }
  else if (k('[data-weg]')) {
    const t = W.teile[form.id];
    const in_ = t ? setsMit(W.teile, t.id).map(x => x.name) : [];
    const mit = t && t.art === 'set' ? schuesseVon(W.teile, t.id) : [], setId = form.set;
    const frage = !t ? '' : t.art === 'schiessen' ? `Eintrag vom ${t.name} löschen?`
      : `„${t.name}“ löschen?${in_.length ? `\n\nSteckt in diesen Sets: ${in_.join(', ')}` : ''}${mit.length ? `\n\nAuch die Einschießeinträge (${mit.length}) werden gelöscht.` : ''}`;
    if (t && confirm(frage)) {
      for (const x of mit) merken({...x, geloescht:true});
      merken({...t, geloescht:true});
      if (setId) zurueckZumSet(setId);
      toast('Gelöscht.');
    }
  }
});
RW.waffenOffen = () => Object.keys(W.teileOffen).length + Object.keys(W.favOffen).length;

/* ---------- Menü und Konto: nur Admin ---------- */
$('#bPlan').insertAdjacentHTML('afterend', '<button id="bWaffen" role="menuitem" hidden>Meine Waffen <small>Admin</small></button>');
const gate = () => { $('#bWaffen').hidden = !W.admin; if (!W.admin) zu(); };
async function laden(){
  if (!sb || !W.admin || !navigator.onLine) return;
  // Supabase liefert höchstens 1000 Zeilen je Abruf, darum seitenweise
  const alle = async t => {
    const zeilen = [];
    for (let von = 0; ; von += 1000) {
      const a = await sb.from(t).select('*').order(t === 'waffen_laeufe' ? 'modell_id' : 'id').order(t === 'waffen_laeufe' ? 'kaliber' : 'id').range(von, von + 999);
      if (a.error) return a;
      zeilen.push(...a.data);
      if (a.data.length < 1000) return {data:zeilen};
    }
  };
  const id = W.user, a = await Promise.all(['waffen_modelle', 'waffen_laeufe', 'munition', 'schalldaempfer', 'zieloptik'].map(alle));
  if (a.some(x => x.error || !x.data.length) || W.user !== id || !W.admin) return;   // Fehler: letzter Stand bleibt
  W.daten = {modelle:a[0].data, laeufe:a[1].data, muni:a[2].data, sd:a[3].data, optik:a[4].data};
  save();
  if (!box.hidden) { fuellen(); rechnen(); vorschlaege(); }
}
$('#bWaffen').onclick = () => {
  if (!W.admin) return;
  if (!KALIBER[W.r.kal]) W.r = LEER().r;
  const m = W.daten && W.daten.muni.find(x => x.id === W.r.muni);
  if (m) Object.assign(W.r, muniWerte(m));      // gewählte Sorte auf den aktuellen Datenstand bringen
  RW.showMenu(false); fuellen(); rechnen(); teileZeigen(); reiter(W.tab); box.hidden = false; box.querySelector('.sh').scrollTop = 0;
  laden(); favSync(); teileSync();
};
async function rolle(){
  if (!sb || !W.user || !navigator.onLine) return;
  const id = W.user, me = await sb.from('mitglieder').select('rolle').eq('user_id', id).maybeSingle();
  if (me.error || W.user !== id) return;      // offline oder Fehler: letzter bekannter Stand
  W.admin = !!me.data && me.data.rolle === 'admin';
  if (!W.admin) { W.daten = null; W.teile = {}; W.teileOffen = {}; form = null; }
  save(); gate(); laden(); favSync(); teileSync();
}
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (ev === 'SIGNED_OUT' || (id && id !== W.user)) { W = LEER(); W.user = id; form = null; save(); gate(); }
  if (id) rolle();
}, 0));
addEventListener('online', rolle);
gate();
})();
