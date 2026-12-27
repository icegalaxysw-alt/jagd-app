/* Modul „Wildkamera“ (nur Admin): Kamera-Standorte auf der Karte setzen/verschieben/löschen und die per Mail
   eingegangenen Fotos (Tabelle kamera_fotos) einem Standort zuordnen, dazu Ampel und Aussicht je Wildart und die
   Ansitz-Rückmeldung (Tabelle kamera_ansitze), siehe PLAN-Wildkamera.md. Local-first wie die anderen Module, aber ohne updated_at-Spalten in den Tabellen:
   Änderungen laufen als Warteschlange (wie bei Kirrmeldungen), nach dem Abschicken gewinnt der volle Neu-Abruf. */
(() => {
'use strict';
/* ---------- Ampel: Rechenlogik (ohne Karte und Datenbank, Test: node wildkamera-test.js) ----------
   Grobe Einschätzung aus den Besuchen der letzten 14 Tage. Ein „Tag“ geht von Mittag bis Mittag, damit eine Nacht
   zusammenbleibt. Schwarzwild zieht schnell weiter: Dort zählt nur, wie lange der letzte Besuch her ist.
   Danach höchstens je eine Farbstufe schlechter durch die Ansitz-Rückmeldung und durch das Wetter von heute. */
const TAG = 864e5, STD = 36e5;
const FENSTER = 14;               // Tage, die in die Auswertung eingehen
const WARTEN = 4;                 // so viele Tage läuft eine Kamera, bis es für alle Wildarten eine Einschätzung gibt
const BESUCH_PAUSE = 30 * 6e4;    // Fotos mit höchstens 30 min Abstand sind derselbe Besuch
const LERNTAGE = 90;              // so weit zurück werden Fotos geladen (Uhrzeit, Pausen, Ansitz-Abgleich)
const HALBWERT = 3;               // Tage, nach denen ein Besuch nur noch halb zählt (nicht Schwarzwild)
const KEIN_WILD = ['mensch', 'fahrzeug', 'fehlauslöser', 'vogel'];
// Zählt für keine Wildart: nichts erkannt oder nur grob (Reh oder Damwild, siehe wildart_erkennung.py)
const istUnklar = w => !w || ['unbekannt', 'reh- oder damwild'].includes(w.toLowerCase());
const REIHE = ['Schwarzwild', 'Rotwild', 'Damwild', 'Reh'];
const RANG = {gruen:3, gelb:2, rot:1, grau:0};
const ortFmt = new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Berlin', hourCycle:'h23', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'});
function ort(ms){
  const p = {}; for (const x of ortFmt.formatToParts(ms)) p[x.type] = x.value;
  return {tag:Date.UTC(p.year, p.month - 1, p.day) / TAG, h:+p.hour, datum:`${p.day}.${p.month}.`, zeit:`${p.hour}:${p.minute}`};
}
const jagdtag = ms => { const o = ort(ms); return o.h < 12 ? o.tag - 1 : o.tag; };
function zuletztText(ms, jetzt){
  const o = ort(ms), d = ort(jetzt).tag - o.tag;
  return `${['heute', 'gestern', 'vorgestern'][d] || 'am ' + o.datum} ${o.zeit} Uhr`;
}
/* ---------- Startwerte je Wildart (Quellen und Lesestand: PLAN-Wildkamera.md) ----------
   Die Studien nennen Richtungen, keine Zahlen je Kamera: Alle Gewichte und Grenzwerte hier sind gesetzt.
   p = Stelle im Tag: 0 bis 1 Nacht (Untergang → Aufgang), 1 bis 2 Tag (Aufgang → Untergang).
   dA / dU = Stunden bis zum nächsten Sonnenauf- bzw. -untergang. Ohne Eintrag (Damwild, Waschbär): keine Belege. */
const daemmer = x => Math.abs(x) <= 1.5;
const PROFIL = {
  'Schwarzwild':({p, m}) => p >= 1 ? 0.1 : (p >= 0.25 && p <= 0.65) || (m <= 5 && p < 0.5) ? 2 : 1,
  'Reh':({p, m, dA, dU}) => daemmer(dA) ? 2.5 : daemmer(dU) ? 2 : m >= 8 && m <= 10 ? (p >= 1 ? 0.5 : 0.8) : m === 7 ? 0.65 : (p >= 1 ? 0.8 : 0.5),
  'Rotwild':({p, dA, dU}) => daemmer(dU) ? 3 : daemmer(dA) ? 2 : p >= 1 ? 0.8 : 0.6,
  'Fuchs':({p}) => p >= 1 ? 0.25 : 1,
  'Dachs':({p, dU}) => p >= 1 ? 0.1 : dU >= 0 && dU <= 3 ? 2 : 1,
  'Marder':({p}) => p >= 1 ? 0.15 : 1,
  'Marderhund':({p, dA, dU}) => daemmer(dA) || daemmer(dU) ? 1.5 : p >= 1 ? 0.15 : 1,
  'Hase':({p, dA, dU}) => daemmer(dA) || daemmer(dU) ? 1.8 : p >= 1 ? 0.45 : 1
};
const START = 5;                  // Startwert zählt wie 5 eigene Besuche
const UHR_OHNE_BELEG = 3;         // ohne Studienwert erst ab so vielen eigenen Besuchen eine Uhrzeit
// Stelle im Tag für einen Zeitpunkt; sonne(Date) liefert {rise, set} dieses Kalendertags
function lage(ms, sonne){
  const s = d => { const x = sonne(new Date((ort(ms).tag + d) * TAG + 12 * STD)); return {a:+x.rise, u:+x.set}; };
  const h = s(0);
  if (ms < h.a) { const u = s(-1).u; return {p:(ms - u) / (h.a - u), dA:(ms - h.a) / STD, dU:(ms - u) / STD}; }
  if (ms < h.u) return {p:1 + (ms - h.a) / (h.u - h.a), dA:(ms - h.a) / STD, dU:(ms - h.u) / STD};
  const a = s(1).a; return {p:(ms - h.u) / (a - h.u), dA:(ms - a) / STD, dU:(ms - h.u) / STD};
}
// Beste drei Stunden heute: 24 Stunden ab Sonnenuntergang, Startwert und eigene Besuche gemischt
function besteZeit(wildart, besuche, jetzt, sonne){
  const profil = PROFIL[wildart], n = besuche.length;
  if (!sonne || (!profil && n < UHR_OHNE_BELEG)) return null;
  const tag = d => sonne(new Date((ort(jetzt).tag + d) * TAG + 12 * STD));
  const u = +tag(0).set, a = +tag(1).rise, u2 = +tag(1).set, m = new Date(jetzt).getMonth() + 1;
  const start = Array.from({length:24}, (_, i) => profil ? profil({...lage(u + (i + 0.5) * STD, sonne), m}) : 1);
  const summe = start.reduce((x, y) => x + y, 0), eigen = new Array(24).fill(0);
  for (const b of besuche) {
    const p = lage(b.von, sonne).p, heute = p < 1 ? u + p * (a - u) : a + (p - 1) * (u2 - a);
    eigen[((Math.floor((heute - u) / STD) % 24) + 24) % 24]++;
  }
  const g = start.map((s, i) => (START * s / summe + eigen[i]) / (START + n));
  let best = 0, ab = 0;
  for (let i = 0; i < 24; i++) { const w = g[i] + g[(i + 1) % 24] + g[(i + 2) % 24]; if (w > best + 1e-9) { best = w; ab = i; } }
  const von = ort(u + ab * STD).h;
  return {von, bis:(von + 3) % 24, n, beleg:!!profil, quelle:!profil || n > START ? 'eigen' : n === START ? 'gemischt' : 'start'};
}
// Schwarzwild: übliche Pause zwischen zwei Nächten mit Besuch an dieser Kamera (ab 3 Pausen, gesetzt: 24 bis 72 Std.)
function ueblichePause(besuche){
  const pausen = [];
  for (let i = 1; i < besuche.length; i++)
    if (jagdtag(besuche[i].von) !== jagdtag(besuche[i - 1].von)) pausen.push((besuche[i].von - besuche[i - 1].bis) / STD);
  if (pausen.length < 3) return null;
  pausen.sort((a, b) => a - b);
  const k = pausen.length >> 1, mitte = pausen.length % 2 ? pausen[k] : (pausen[k - 1] + pausen[k]) / 2;
  return Math.round(Math.min(72, Math.max(24, mitte)));
}
function saisonText(wildart, jetzt){
  const d = new Date(jetzt), m = d.getMonth() + 1, t = d.getDate();
  if (wildart === 'Reh' && ((m === 7 && t >= 25) || (m === 8 && t <= 15))) return 'Blattzeit: jetzt auch tagsüber unterwegs.';
  if (wildart === 'Fuchs' && m <= 2) return 'Ranzzeit: jetzt viel unterwegs.';
  if (wildart === 'Dachs' && (m === 12 || m <= 2)) return 'Winterruhe: jetzt oft im Bau.';
  if (wildart === 'Waschbär' && (m === 12 || m === 1)) return 'Bei Kälte oft Winterruhe.';
  if (wildart === 'Schwarzwild' && m <= 2) return 'Im Januar und Februar weniger unterwegs als im Sommer.';
  if (wildart === 'Marderhund' && (m === 12 || m <= 2)) return 'Bei Kälte weniger unterwegs.';
  return '';
}

/* ---------- Wetter (nur heute) ---------- */
// hourly von Open-Meteo (time in Sekunden, Wind in m/s), tag = heute 0 Uhr. Nachmittag bis morgen früh.
function wetterKurz(hourly, tag){
  const zw = (key, von, bis) => hourly.time.map((z, i) => ({h:(z * 1000 - tag) / STD, v:hourly[key][i]}))
    .filter(x => x.h >= von && x.h <= bis && x.v != null).map(x => x.v);
  const t = zw('temperature_2m', 12, 22), n = zw('temperature_2m', 18, 31), w = zw('wind_speed_10m', 17, 31);
  if (!t.length || !n.length || !w.length) return null;
  const sum = l => l.reduce((a, b) => a + b, 0), r = x => Math.round(x * 10) / 10;
  return {maxT:r(Math.max(...t)), nachtMin:r(Math.min(...n)), regen:r(sum(zw('precipitation', 0, 31))), wind:r(sum(w) / w.length)};
}
// stufe 1 = eine Farbe schlechter, stufe 0 = nur Hinweis
function wetterWirkung(wildart, w, monat){
  if (!w) return null;
  const heiss = w.maxT >= 25, x = (stufe, text) => ({stufe, text});
  if (wildart === 'Reh') return heiss ? x(1, 'Hitze') : monat >= 6 && monat <= 8 && w.wind >= 4 ? x(1, 'Wind im Sommer') : null;
  if (wildart === 'Schwarzwild') return heiss && w.regen < 1 ? x(1, 'Hitze ohne Regen') : null;
  if (wildart === 'Hase') return w.wind >= 3 ? x(1, 'Wind') : w.nachtMin >= 15 ? x(1, 'warme Nacht') : null;
  if (wildart === 'Marder' || wildart === 'Marderhund') return w.nachtMin < 0 ? x(1, 'Frost') : null;
  if (wildart === 'Damwild' && heiss) return x(0, 'Bei Wärme ist Damwild oft weniger unterwegs.');
  return null;
}

/* ---------- Rückmeldung aus den Ansitzen ---------- */
const echtesFoto = f => f.testfoto !== true && f.testfoto !== 'true' && f.zeit_pruefen !== true && f.zeit_pruefen !== 'true';
const gleicheArt = (f, w) => String(f.wildart || '').trim() === w;
// Sichtungen beim Ansitz ohne passendes Foto (Sitzzeit ± 30 min) zählen wie ein Besuch
function sichtungen(ansitze, fotos){
  const l = [];
  for (const a of ansitze) {
    if (a.deleted) continue;
    const von = Date.parse(a.von) - BESUCH_PAUSE, bis = Date.parse(a.bis) + BESUCH_PAUSE;
    for (const g of a.gesehen || []) {
      if (fotos.some(f => echtesFoto(f) && gleicheArt(f, g.wildart) && Date.parse(f.aufnahme_zeit) >= von && Date.parse(f.aufnahme_zeit) <= bis)) continue;
      l.push({t:Date.parse(g.zeit || a.von), w:g.wildart});
    }
  }
  return l;
}
// Je Wildart über alle Kameras: Ansitze, bei denen sie nach den Fotos grün war. Fotos(standortId) liefert die Fotos.
function bilanz(ansitze, fotos){
  const r = {};
  for (const a of ansitze) {
    if (a.deleted) continue;
    for (const [w, z] of Object.entries(a.gezeigt || {})) {
      if (z.g !== 'gruen') continue;
      const b = r[w] || (r[w] = {n:0, treffer:0, gewicht:0});
      b.n++;
      if ((a.gesehen || []).some(g => g.wildart === w)) { b.treffer++; b.gewicht++; continue; }
      // In derselben Nacht da, aber außerhalb der Sitzzeit: Der Platz stimmte, die Uhrzeit nicht → halb
      const von = Date.parse(a.von), bis = Date.parse(a.bis), nacht = jagdtag(von);
      const da = fotos(a.kamera_standort_id).some(f => { const t = Date.parse(f.aufnahme_zeit);
        return echtesFoto(f) && gleicheArt(f, w) && jagdtag(t) === nacht && (t < von || t > bis); });
      b.gewicht += da ? 0.5 : 1;
    }
  }
  return r;
}
// Trefferquote mit Startannahme 0,6 aus 10 Ansitzen (gesetzt)
const zuSelten = b => !!b && (0.6 * 10 + b.treffer) / (10 + b.gewicht) < 0.5;
const STUFE_TIEFER = {gruen:'gelb', gelb:'rot', rot:'rot', grau:'grau'};

function auswerten(fotos, jetzt, o = {}){
  const wahr = x => x === true || x === 'true';
  const echt = fotos.filter(f => !wahr(f.testfoto) && !wahr(f.zeit_pruefen))
    .map(f => ({t:Date.parse(f.aufnahme_zeit), w:String(f.wildart || '').trim()}))
    .filter(f => f.t <= jetzt + STD).sort((a, b) => a.t - b.t);
  const r = {farbe:'grau', erstes:null, letztes:null, fertig:false, tageGesamt:0, unklar:0, arten:[]};
  const sicht = (o.sichtungen || []).filter(x => x.t <= jetzt + STD);
  if (!echt.length && !sicht.length) return r;
  if (echt.length) { r.erstes = echt[0].t; r.letztes = echt[echt.length - 1].t; }
  r.fertig = !!echt.length && jetzt - r.erstes >= WARTEN * TAG;
  const heute = jagdtag(jetzt), arten = new Map();
  // Der laufende Tag zählt erst mit, wenn schon Wild da war oder die Nacht vorbei ist (ab 6 Uhr).
  const h = ort(jetzt).h, vorbei = h >= 6 && h < 12;
  const wild = echt.concat(sicht).filter(f => !istUnklar(f.w) && !KEIN_WILD.includes(f.w.toLowerCase()))
    .sort((a, b) => a.t - b.t);
  const ende = vorbei || wild.some(f => jagdtag(f.t) >= heute) ? heute : heute - 1;
  const anfang = Math.max(Math.min(...echt.concat(sicht).map(x => jagdtag(x.t))), ende - FENSTER + 1);
  r.tageGesamt = Math.max(1, ende - anfang + 1);
  r.unklar = echt.filter(f => jagdtag(f.t) >= anfang && istUnklar(f.w)).length;
  for (const f of wild) {
    if (!arten.has(f.w)) arten.set(f.w, []);
    const l = arten.get(f.w), b = l[l.length - 1];
    if (b && f.t - b.bis <= BESUCH_PAUSE) b.bis = f.t; else l.push({von:f.t, bis:f.t});
  }
  for (const [wildart, alle] of arten) {
    const besuche = alle.filter(b => jagdtag(b.von) >= anfang); if (!besuche.length) continue;
    const da = new Set(besuche.map(b => jagdtag(b.von))), zuletzt = besuche[besuche.length - 1].bis;
    let farbe, pause = null;
    if (wildart === 'Schwarzwild') {
      pause = ueblichePause(alle);
      const std = (jetzt - zuletzt) / STD; farbe = std <= (pause || 36) ? 'gruen' : std <= 2 * (pause || 36) ? 'gelb' : 'rot';
    }
    else if (!r.fertig) farbe = 'grau';
    else {
      let summe = 0, treffer = 0;
      for (let t = anfang; t <= ende; t++) { const g = 0.5 ** ((ende - t) / HALBWERT); summe += g; if (da.has(t)) treffer += g; }
      const anteil = treffer / summe; farbe = anteil >= 0.5 ? 'gruen' : anteil >= 0.2 ? 'gelb' : 'rot';
    }
    const grund = farbe, bil = (o.bilanz || {})[wildart] || null, ansitzTiefer = farbe === 'gruen' && zuSelten(bil);
    if (ansitzTiefer) farbe = 'gelb';
    let wetter = wetterWirkung(wildart, o.wetter, new Date(jetzt).getMonth() + 1);
    if (wetter && wetter.stufe) { if (farbe === 'grau' || farbe === 'rot') wetter = null; else farbe = STUFE_TIEFER[farbe]; }
    r.arten.push({wildart, farbe, grund, besuche, tage:da.size, zuletzt, pause, bilanz:bil, ansitzTiefer, wetter,
      zeit:besteZeit(wildart, alle, jetzt, o.sonne)});
  }
  const reihe = a => { const i = REIHE.indexOf(a.wildart); return i < 0 ? 9 : i; };
  r.arten.sort((a, b) => RANG[b.farbe] - RANG[a.farbe] || reihe(a) - reihe(b) || b.zuletzt - a.zuletzt);
  if (r.arten.length) r.farbe = r.arten[0].farbe;
  return r;
}
// Die Texterkennung klebt das Kürzel „AA“ (Batterieanzeige) teils direkt an den Namen.
const ohneKuerzel = n => String(n || '').trim().replace(/\s*AA[\s\d.\-]*$/i, '');
const kameraKey = n => ohneKuerzel(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
if (typeof window === 'undefined') { module.exports = {ohneKuerzel, kameraKey, auswerten, jagdtag, zuletztText, bilanz, sichtungen, wetterKurz, wetterWirkung}; return; }

const RW = window.RW;
if (!RW) return;
const {map, sb, toast, esc, armButton, newId} = RW;
const $ = s => document.querySelector(s);

/* ---------- Speicher ---------- */
const LS = 'wildkamera.v1';
const EMPTY = () => ({user:null, admin:false, kamera_standorte:[], kamera_fotos:[], kamera_ansitze:[], queue:[]});
let WK = EMPTY();
try { const s = JSON.parse(localStorage.getItem(LS)); if (s) WK = Object.assign(WK, s); } catch(e) {}
const save = () => { try { localStorage.setItem(LS, JSON.stringify(WK)); } catch(e) { toast('Speicher voll – nicht gesichert.', 5000); } };

// Schlanke Fotodaten der letzten Tage nur für die Ampel (die Fotoliste hat höchstens 300). Eigener Speicherplatz:
// Ist er voll, fehlt offline nur ein Teil der Auswertung, die Warteschlange bleibt sicher.
const LSA = 'wildkamera.ampel.v1';
let ampelFotos = [];
try { const a = JSON.parse(localStorage.getItem(LSA)); if (Array.isArray(a)) ampelFotos = a; } catch(e) {}
function setAmpelFotos(l){
  ampelFotos = l;
  try { if (l.length) localStorage.setItem(LSA, JSON.stringify(l)); else localStorage.removeItem(LSA); }
  catch(e) { try { localStorage.removeItem(LSA); } catch(e2) {} }
}

const liveStandorte = () => WK.kamera_standorte.filter(s => !s.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric:true}));
const standort = id => WK.kamera_standorte.find(s => s.id === id);
const fmtZeit = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('de-DE') + ' ' + d.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}); };

function wkChange(table, id, values, insert){
  // Standorte/Fotos liegen lokal schon als Platzhalter vor (Marker beim Antippen, Fotos vom Abgleich):
  // vorhandenen Eintrag aktualisieren statt doppelt anzulegen.
  const vorhanden = WK[table].find(r => r.id === id);
  if (vorhanden) Object.assign(vorhanden, values); else WK[table].push({deleted:false, ...values});
  WK.queue.push({table, id, insert:!!insert, values});
  save(); queueSync(700);
}

/* ---------- Kameraname → Standort ---------- */
// Der Bildstreifen liefert den Namen ohne Umlaute und mit Kürzel: „MULLERSACKE AA“ = Standort „Müllersacke“.
const fotoKey = f => f.testfoto === 'true' ? '' : kameraKey(f.kamera);
const zugeordnet = f => { const s = f.kamera_standort_id && standort(f.kamera_standort_id); return !!s && !s.deleted; };
const gleichesRevier = (s, f) => !s.revier || !f.revier || s.revier === f.revier;
// Zuerst zählt der Name des Standorts, sonst die neueste vorhandene Zuordnung derselben Kamera (z. B. nach Umbenennen).
function standortFuer(f){
  const key = fotoKey(f); if (!key) return null;
  const s = liveStandorte().find(x => !x._neu && gleichesRevier(x, f) && kameraKey(x.name) === key);
  if (s) return s.id;
  const v = WK.kamera_fotos.filter(x => fotoKey(x) === key && x.revier === f.revier && zugeordnet(x))
    .sort((a, b) => (b.aufnahme_zeit || '').localeCompare(a.aufnahme_zeit || ''))[0];
  return v ? v.kamera_standort_id : null;
}
const versucht = new Set();   // je Sitzung nur einmal, falls die Datenbank ablehnt
function autoZuordnen(){
  for (const f of WK.kamera_fotos) {
    if (zugeordnet(f)) continue;
    const id = standortFuer(f);
    if (!id || versucht.has(f.id + id)) continue;
    versucht.add(f.id + id);
    wkChange('kamera_fotos', f.id, {kamera_standort_id:id});
  }
}
// Kameras mit Namen, aber ohne Standort
function offeneKameras(){
  const m = new Map();
  for (const f of WK.kamera_fotos) {
    const key = fotoKey(f); if (!key || zugeordnet(f) || standortFuer(f)) continue;
    const k = f.revier + '|' + key;
    if (!m.has(k)) m.set(k, {k, key, revier:f.revier, name:ohneKuerzel(f.kamera), n:0});
    m.get(k).n++;
  }
  return [...m.values()];
}
function drawOffen(){
  const o = offeneKameras(), b = $('#wkOffen');
  b.hidden = !o.length;
  b.textContent = o.length === 1 ? `📷 ${o[0].name}: noch nicht zugeordnet` : `📷 ${o.length} Kameras noch nicht zugeordnet`;
}

/* ---------- Ampel je Standort ---------- */
const AMPEL = {gruen:{z:'✓', t:'gut'}, gelb:{z:'~', t:'möglich'}, rot:{z:'–', t:'eher nicht'}, grau:{z:'?', t:'noch offen'}};
async function ladeAmpelFotos(){
  const seit = new Date(Date.now() - LERNTAGE * TAG).toISOString(), l = [];
  for (let von = 0; von < 10000; von += 1000) {   // die Datenbank liefert höchstens 1000 Zeilen je Abruf
    const {data, error} = await sb.from('kamera_fotos')
      .select('id,revier,kamera_standort_id,aufnahme_zeit,wildart,kamera:rohdaten->>kamera,testfoto:rohdaten->>testfoto,zeit_pruefen:rohdaten->>zeit_pruefen,geloescht:rohdaten->>foto_geloescht')
      .gte('aufnahme_zeit', seit).order('aufnahme_zeit', {ascending:false}).order('id').range(von, von + 999);
    if (error) throw error;
    l.push(...data);
    if (data.length < 1000) break;
  }
  return l;
}
// alle bekannten Fotos, nach Standort sortiert
function fotosProStandort(){
  const fotos = new Map(ampelFotos.map(f => [f.id, f]));
  for (const f of WK.kamera_fotos) fotos.set(f.id, f);   // hat auch die noch nicht hochgeladenen Korrekturen
  const proStandort = new Map(), perName = new Map();
  for (const f of fotos.values()) {
    let id = f.kamera_standort_id;
    if (!zugeordnet(f)) {
      const k = f.revier + '|' + fotoKey(f);
      if (!perName.has(k)) perName.set(k, standortFuer(f));
      id = perName.get(k);
    }
    if (!id) continue;
    if (!proStandort.has(id)) proStandort.set(id, []);
    proStandort.get(id).push(f);
  }
  return id => proStandort.get(id) || [];
}
const liveAnsitze = () => WK.kamera_ansitze.filter(a => !a.deleted);
const sonneFuer = s => s && s.lat != null ? d => sunTimes(d, s.lat, s.lng) : null;   // sunTimes aus werkzeuge.js
function auswertungen(){
  const fotos = fotosProStandort(), ansitze = liveAnsitze(), bil = bilanz(ansitze, fotos), jetzt = Date.now();
  return id => auswerten(fotos(id), jetzt, {sonne:sonneFuer(standort(id)), bilanz:bil, wetter:wetterHeute(id),
    sichtungen:sichtungen(ansitze.filter(a => a.kamera_standort_id === id), fotos(id))});
}

/* ---------- Wetter (Open-Meteo): ohne Netz bleibt alles wie ohne Wetter ---------- */
let wetterStand = {at:0, tag:'', werte:{}};
const heuteText = () => new Date().toDateString();
const wetterHeute = id => wetterStand.tag === heuteText() ? wetterStand.werte[id] || null : null;
async function holeHourly(orte, zeitraum){
  const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + orte.map(s => (+s.lat).toFixed(3)).join(',')
    + '&longitude=' + orte.map(s => (+s.lng).toFixed(3)).join(',')
    + '&hourly=temperature_2m,precipitation,wind_speed_10m&wind_speed_unit=ms&timeformat=unixtime&timezone=auto&' + zeitraum;
  const r = await fetch(url, {signal:AbortSignal.timeout(5000)});
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return (Array.isArray(j) ? j : [j]).map(x => x.hourly);
}
let wetterLaeuft = false;
async function ladeWetter(){
  const orte = liveStandorte().filter(s => s.lat != null);
  const frisch = wetterStand.tag === heuteText() && Date.now() - wetterStand.at < 36e5 && orte.every(s => s.id in wetterStand.werte);
  if (wetterLaeuft || frisch || !orte.length || !navigator.onLine) return;
  wetterLaeuft = true;
  try {
    const h = await holeHourly(orte, 'forecast_days=2'), tag = new Date().setHours(0, 0, 0, 0);
    wetterStand = {at:Date.now(), tag:heuteText(), werte:Object.fromEntries(orte.map((s, i) => [s.id, wetterKurz(h[i], tag)]))};
    drawMap(); zeigeAmpel();
  } catch(e) { console.warn('Wildkamera Wetter', e); }
  wetterLaeuft = false;
}
const datumText = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function wetterAm(s, von){
  if (!navigator.onLine || s.lat == null) return null;
  try {
    const tag = new Date(von).setHours(0, 0, 0, 0), morgen = new Date(tag); morgen.setDate(morgen.getDate() + 1);
    const h = await holeHourly([s], `start_date=${datumText(new Date(tag))}&end_date=${datumText(morgen)}`);
    return wetterKurz(h[0], tag);
  } catch(e) { console.warn('Wildkamera Wetter', e); return null; }
}

function artHtml(a, r, jetzt){
  const sau = a.wildart === 'Schwarzwild', wann = zuletztText(a.zuletzt, jetzt);
  const kopf = sau && a.farbe === 'gruen' ? `Schwarzwild da: zuletzt ${wann}` : a.wildart;
  const zeilen = [];
  if (!(sau && a.farbe === 'gruen')) zeilen.push(`Zuletzt ${wann}`);
  zeilen.push((r.tageGesamt === 1 ? 'Da am ersten Tag' : `Da an ${a.tage} der letzten ${r.tageGesamt} Tage`) + (a.besuche.length > a.tage ? `, ${a.besuche.length} Besuche` : ''));
  const z = a.zeit;
  if (z) {
    const eigene = z.n === 1 ? '1 eigener Besuch' : `${z.n} eigene Besuche`;
    const woher = !z.beleg ? `nur aus ${z.n} eigenen Besuchen, ungenau` : z.quelle === 'start' ? `vor allem Studienwerte, ${eigene}`
      : z.quelle === 'gemischt' ? 'Studienwerte und deine Besuche zur Hälfte' : 'vor allem deine Besuche';
    zeilen.push(`Beste Zeit etwa ${z.von}–${z.bis} Uhr (${woher})`);
  } else if (!PROFIL[a.wildart]) zeilen.push('Uhrzeit: keine Belege für diese Wildart, noch zu wenig eigene Besuche');
  const saison = saisonText(a.wildart, jetzt); if (saison) zeilen.push(saison);
  if (a.pause) zeilen.push(`Kommt hier meist alle ${a.pause < 48 ? a.pause + ' Stunden' : Math.round(a.pause / 24) + ' Tage'}.`);
  else if (sau) zeilen.push(a.grund === 'gruen' ? 'Zieht oft nach 2–3 Tagen weiter.' : a.grund === 'gelb' ? 'Kann schon weitergezogen sein.' : 'Vermutlich weitergezogen.');
  if (a.bilanz) zeilen.push(`Nach Fotos grün: ${a.bilanz.n} ${a.bilanz.n === 1 ? 'Ansitz' : 'Ansitze'}, ${a.bilanz.treffer}-mal gekommen`);
  if (a.ansitzTiefer) zeilen.push('Beim Ansitz selten gekommen, daher eine Stufe schlechter.');
  const heute = !!(a.wetter && a.wetter.stufe);
  if (a.wetter) zeilen.push(heute ? `Heute schlechter wegen Wetter: ${a.wetter.text}.` : a.wetter.text);
  return `<div class="wkArt"><span class="wkZ wk-${a.farbe}" aria-hidden="true">${AMPEL[a.farbe].z}</span><div class="i"><b>${esc(kopf)}</b>
    <div class="wkAus">${heute ? 'Heute' : 'Nächste Tage'}: ${AMPEL[a.farbe].t}</div>${zeilen.map(z => `<div>${esc(z)}</div>`).join('')}</div></div>`;
}
function ampelHtml(r, wetter){
  const jetzt = Date.now(), hin = [];
  if (!r.erstes) hin.push('Noch kein Foto von dieser Kamera.');
  else {
    const still = Math.floor((jetzt - r.letztes) / TAG);
    if (!r.fertig) hin.push(`Einschätzung ab ${ort(r.erstes + WARTEN * TAG).datum} ${ort(r.erstes + WARTEN * TAG).zeit} Uhr, falls bis dahin Wild auf Fotos war. Schwarzwild zeigt die App sofort.`);
    if (!r.arten.length) hin.push(`Kein erkanntes Wild in den letzten ${FENSTER} Tagen.`);
    if (r.unklar) hin.push(`${r.unklar} ${r.unklar === 1 ? 'Foto' : 'Fotos'} ohne eindeutige Wildart. Unter „Fotos“ nachtragen, dann zählen sie mit.`);
    if (still >= 5) hin.push(`Seit ${still} Tagen kein Foto. Akku und Empfang prüfen.`);
  }
  if (r.arten.length) hin.push(`Grobe Einschätzung aus deinen Fotos und Ansitzen, Startwerte aus Studien. ${wetter ? 'Das Wetter zählt nur für heute.' : 'Ohne Wetter (gerade nicht verfügbar).'}`);
  return `<div class="wkAmpel"><h3>Aussichten</h3>${r.arten.map(a => artHtml(a, r, jetzt)).join('')}${hin.map(h => `<div class="hint">${esc(h)}</div>`).join('')}</div>`;
}

/* ---------- Abgleich ---------- */
let syncing = false, again = false, syncErr = null, timer;
function queueSync(ms){ clearTimeout(timer); timer = setTimeout(sync, ms); }
const keineTabelle = e => e.code === 'PGRST205' || e.code === '42P01';
function status(){
  const n = WK.queue.length, b = $('#wkSync'); if (!b) return;
  b.textContent = !navigator.onLine || !sb ? `📴 offline${n ? ' · nur auf dem Gerät' : ''}`
    : syncing ? '☁️ gleicht ab…' : syncErr ? '⚠️ Fehler' : n ? '☁️ ausstehend' : '☁️ synchronisiert';
  b.title = syncErr || 'Jetzt abgleichen';
}
async function sync(){
  if (!sb || !WK.user || !navigator.onLine) return status();
  if (syncing) { again = true; return; }
  syncing = true; status();
  try {
    for (let i = 0; i < WK.queue.length;) {
      const op = WK.queue[i];
      const {error} = await (op.insert ? sb.from(op.table).insert(op.values) : sb.from(op.table).update(op.values).eq('id', op.id));
      if (error) {
        if (op.table === 'kamera_ansitze' && keineTabelle(error)) { i++; continue; }   // bleibt auf dem Gerät
        if (!/^(22|23|42501)/.test(error.code || '')) throw error;
        if (error.code !== '23505') toast('Nicht gespeichert: ' + error.message, 5000);
      }
      WK.queue.splice(i, 1); save();
    }
    const me = await sb.from('mitglieder').select('rolle').eq('user_id', WK.user).maybeSingle();
    if (me.error) throw me.error;
    WK.admin = !!me.data && me.data.rolle === 'admin';
    save(); gate();
    if (WK.admin) {
      const res = await Promise.all([sb.from('kamera_standorte').select('id,revier,name,lat,lng,deleted'),
        sb.from('kamera_fotos').select('id,revier,kamera_standort_id,aufnahme_zeit,wildart,foto_pfad,kamera:rohdaten->>kamera,testfoto:rohdaten->>testfoto,zeit_pruefen:rohdaten->>zeit_pruefen').order('aufnahme_zeit', {ascending:false}).limit(300)]);
      const bad = res.find(r => r.error); if (bad) throw bad.error;
      const af = await ladeAmpelFotos();
      const an = await sb.from('kamera_ansitze').select('id,revier,kamera_standort_id,von,bis,gesehen,notiz,gezeigt,wetter,deleted')
        .order('von', {ascending:false}).limit(1000);
      if (an.error && !keineTabelle(an.error)) throw an.error;
      const neu = WK.kamera_standorte.filter(s => s._neu);
      [WK.kamera_standorte, WK.kamera_fotos] = res.map(r => r.data);
      WK.kamera_standorte.push(...neu); setAmpelFotos(af);
      if (!an.error) WK.kamera_ansitze = an.data;
      for (const op of WK.queue) {
        const row = WK[op.table].find(r => r.id === op.id);
        if (row) Object.assign(row, op.values); else if (op.insert) WK[op.table].push({deleted:false, ...op.values});
      }
      autoZuordnen();
      save(); urlCache.clear(); drawMap(); ladeWetter(); if (!$('#wkFotos').hidden) renderFotos();
    }
    syncErr = null;
  } catch(e) { console.warn('Wildkamera', e); syncErr = e.message || String(e); }
  syncing = false; status();
  if (again) { again = false; queueSync(300); }
}

/* ---------- Oberfläche: Menü und Rahmen ---------- */
document.head.insertAdjacentHTML('beforeend', `<style>
  #wkTop{position:absolute;z-index:1000;top:calc(8px + env(safe-area-inset-top));left:calc(12px + env(safe-area-inset-left));
    right:calc(12px + env(safe-area-inset-right));max-width:460px;display:none}
  #wkTop h1{margin:0 0 6px;font:700 20px/1.2 var(--tf);background:#2e4a3a;color:#eef2ec;border-radius:12px;padding:8px 14px;
    box-shadow:0 4px 14px rgba(0,0,0,.35)}
  #wkBar{display:flex;gap:5px}
  #wkBar button{background:#2e4a3a;color:#eef2ec;border:1px solid #567a63;border-radius:10px;min-height:44px;padding:0 12px;font-size:14px;cursor:pointer}
  body.night #wkTop h1,body.night #wkBar button{background:#000;color:var(--fg);border-color:var(--line)}
  #wkSync,#wkOffen{margin-top:6px}
  #wkOffen[hidden]{display:none}
  body.wild #wkTop{display:block}
  body.wild #bar,body.wild .pills,body.wild #menu,body.wild #panel{display:none}
  body.wkplace .stand-ic{pointer-events:none!important}   /* Kamera auch direkt neben/auf einen Ansitz setzen */
  body.wild .leaflet-top,body.wild #toast,body.wild #install{top:calc(100px + env(safe-area-inset-top))}
  #wkDraw{position:absolute;z-index:1100;left:12px;right:12px;bottom:calc(16px + env(safe-area-inset-bottom));max-width:420px;margin:auto;
    background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:10px;display:grid;gap:8px}
  #wkDraw[hidden]{display:none}
  #wbWild[hidden]{display:none!important}
  .wkic{width:30px;height:30px;border-radius:50%;background:#2e4a3a;border:2px solid #fff;color:#fff;font-size:16px;
    display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.6)}
  .wklbl{position:absolute;left:34px;top:4px;background:rgba(0,0,0,.6);color:#fff;font-size:12px;padding:2px 6px;border-radius:6px;white-space:nowrap}
  .wk-gruen{background:#1f7a3d!important;color:#fff}
  .wk-gelb{background:#f2c230!important;color:#1b1b1b}
  .wk-rot{background:#b3261e!important;color:#fff}
  .wk-grau{background:#5f6b66!important;color:#fff}
  .wkic .wkZ{position:absolute;right:-9px;top:-9px;width:18px;height:18px;font-size:12px}
  .wkZ{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;border:1px solid #fff;font:700 17px/1 sans-serif;flex:none}
  .wkAmpel{margin-bottom:12px}
  .wkAmpel h3{margin:0 0 4px;font-size:16px}
  .wkAmpel .hint{margin-top:6px}
  .wkArt{display:flex;gap:10px;padding:10px 0;border-top:1px solid var(--line)}
  .wkArt .i{flex:1;min-width:0;font-size:13px;color:var(--muted)}
  .wkArt b,.wkArt .wkAus{display:block;color:var(--fg);font-size:15px}
  #wkSheet .sp{min-width:0}
  #wkSheet select,#wkSheet input{font:inherit;font-size:16px;color:var(--fg);background:var(--panel2);border:1px solid var(--line);border-radius:10px;min-height:44px;padding:0 8px;width:100%;min-width:0;box-sizing:border-box}
  #wkSheet .row>label{flex:1;min-width:0}
  .wkNeu{width:100%;margin-bottom:8px}
  #wkFotos .foto{width:76px;height:76px;object-fit:cover;border-radius:10px;flex:none;background:var(--panel2)}
  #wkFotos img.foto{cursor:zoom-in}
  #wkFotos div.foto{display:flex;align-items:center;justify-content:center;text-align:center;font-size:12px}
  #wkFotos select{font:inherit;font-size:15px;color:var(--fg);background:var(--panel2);border:1px solid var(--line);border-radius:10px;min-height:38px;padding:0 8px;margin-top:4px;max-width:100%}
  #wkGross{position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.92);display:none;align-items:center;justify-content:center;padding:20px}
  #wkGross.show{display:flex}
  #wkGross img{max-width:100%;max-height:100%;border-radius:8px}
</style>`);
document.body.insertAdjacentHTML('beforeend', `
<div id="wkTop">
  <h1>Wildkamera</h1>
  <div id="wkBar">
    <button type="button" data-a="neu">Neuer Standort</button>
    <button type="button" data-a="fotos">Fotos</button>
    <button type="button" data-a="fertig">Fertig</button>
  </div>
  <button id="wkSync" class="pill">…</button>
  <button id="wkOffen" class="pill" type="button" hidden></button>
</div>
<div id="wkSheet" class="ov" hidden><div class="sh"><div class="sh-head"><h2></h2><button class="x" type="button" aria-label="Schließen">×</button></div><div class="body sp"></div></div></div>
<div id="wkDraw" hidden><div id="wkDrawText"></div><div class="seg"><button type="button" class="on" data-a="stop">Fertig</button></div></div>
<div id="wkFotos" class="ov" hidden>
  <div class="sh">
    <div class="sh-head"><h2>Wildkamera-Fotos</h2><button class="x" type="button" data-close aria-label="Schließen">×</button></div>
    <div id="wkFFilter" class="row"><select id="wkFFStandort"></select><select id="wkFFWildart"></select></div>
    <div id="wkFOffen"></div>
    <div id="wkFList"></div>
  </div>
</div>
<div id="wkGross"><img alt=""></div>`);
$('#bHunt').insertAdjacentHTML('afterend', '<button id="bWild" role="menuitem" hidden>Wildkamera <small>Admin</small></button>');
const gate = () => { $('#bWild').hidden = !WK.admin; if (!WK.admin && active) setActive(false); };

/* ---------- Karte ---------- */
const group = L.featureGroup();
const markers = new Map();
let active = false, mode = null, moving = null;
const ll = p => [+p.lat.toFixed(6), +p.lng.toFixed(6)];

function drawMap(){
  drawOffen();
  if (moving) return;
  group.clearLayers(); markers.clear();
  const werte = auswertungen();
  for (const s of liveStandorte()) {
    if (s.lat == null || s.lng == null) continue;
    const w = werte(s.id), art = w.farbe !== 'grau' && w.arten[0];
    const m = L.marker([s.lat, s.lng], {pmIgnore:true, zIndexOffset:1000, icon:L.divIcon({className:'wkic wk-' + w.farbe, iconSize:[30,30], iconAnchor:[15,15],
      html:`📷<span class="wkZ wk-${w.farbe}">${AMPEL[w.farbe].z}</span><div class="wklbl">${esc(s.name || 'ohne Namen')}${art ? `<br>${esc(art.wildart)}: ${AMPEL[w.farbe].t}` : ''}</div>`})}).addTo(group);
    m.on('click', () => { if (mode) map.fire('click', {latlng:m.getLatLng()}); else if (!moving) openStandort(s.id); });
    markers.set(s.id, m);
  }
}
map.on('click', e => {
  if (!active || !mode) return;
  const p = ll(e.latlng), k = mode.kamera;
  stopMode();
  const id = newId();
  if (k) {   // unbekannte Kamera: Name steht schon fest, alle ihre Fotos gleich mit zuordnen
    const name = k.name.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase()).slice(0, 60);
    wkChange('kamera_standorte', id, {id, name, lat:p[0], lng:p[1], ...(k.revier ? {revier:k.revier} : {})}, true);
    for (const f of WK.kamera_fotos.filter(x => fotoKey(x) === k.key && x.revier === k.revier && !zugeordnet(x)))
      wkChange('kamera_fotos', f.id, {kamera_standort_id:id});
    drawMap(); openStandort(id);
    return toast(`„${name}“ gesetzt, Fotos zugeordnet. Den Namen kannst du hier ändern.`, 4000);
  }
  // name ist in der Datenbank Pflicht (nicht leer): lokal anlegen, erst mit Namen hochladen.
  WK.kamera_standorte.push({id, name:'', lat:p[0], lng:p[1], deleted:false, _neu:true});
  save(); drawMap(); openStandort(id);
});
function startMode(kamera){ closeSheet(); $('#wkFotos').hidden = true; mode = {type:'neu', kamera}; map.doubleClickZoom.disable(); drawBar(); }
function stopMode(){ mode = null; map.doubleClickZoom.enable(); drawBar(); }
function drawBar(){
  $('#wkDraw').hidden = !mode; document.body.classList.toggle('wkplace', !!mode);
  $('#wkDrawText').textContent = mode && mode.kamera ? `Wo hängt „${mode.kamera.name}“? Stelle auf der Karte antippen.` : 'Neuen Standort antippen.';
}
$('#wkDraw').onclick = e => { if (e.target.dataset.a === 'stop') stopMode(); };
L.DomEvent.disableClickPropagation($('#wkDraw'));

/* ---------- Standort-Blatt ---------- */
function closeSheet(){ $('#wkSheet').hidden = true; }
let offenerStandort = null;
function zeigeAmpel(){   // nur die Aussichten neu zeichnen, ein offenes Formular bleibt stehen
  const el = $('#wkSheet [data-ampel]');
  if (el && !$('#wkSheet').hidden) el.innerHTML = ampelHtml(auswertungen()(offenerStandort), wetterHeute(offenerStandort));
}
function ansitzListeHtml(id){
  const l = liveAnsitze().filter(a => a.kamera_standort_id === id).sort((a, b) => Date.parse(b.von) - Date.parse(a.von));
  const uhr = s => new Date(s).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});
  return l.slice(0, 20).map(a => {
    const was = (a.gesehen || []).map(g => `${g.wildart}${g.zeit ? ' ' + uhr(g.zeit) : ''}`).join(', ') || 'nichts gekommen';
    return `<div class="kitem"><div class="i"><b>${esc(new Date(a.von).toLocaleDateString('de-DE'))} · ${esc(uhr(a.von))}–${esc(uhr(a.bis))}</b>
      ${esc(was)}${a.notiz ? '<br>' + esc(a.notiz) : ''}<div class="acts"><button type="button" class="del" data-weg="${esc(a.id)}">Löschen</button></div></div></div>`;
  }).join('');
}
function openAnsitz(id){
  const s = standort(id); if (!s) return closeSheet();
  const sh = $('#wkSheet'), body = sh.querySelector('.body'), jetzt = new Date();
  sh.querySelector('h2').textContent = 'Ansitz: ' + (s.name || 'ohne Namen');
  const gestern = new Date(jetzt - (jetzt.getHours() < 12 ? TAG : 0));
  const zeile = i => `<div class="row wkSicht"><label>${i ? 'Weiteres Wild' : 'Was ist gekommen?'}<select data-w>
      <option value="">– bitte wählen –</option>${i ? '' : '<option value="-">Nichts gekommen</option>'}${TIERE.map(w => `<option>${w}</option>`).join('')}</select></label>
      <label>Uhrzeit<input data-z type="time"></label></div>`;
  body.innerHTML = `<label>Datum<input data-d type="date" max="${datumText(jetzt)}" value="${datumText(gestern)}"></label>
    <div class="row"><label>Von<input data-von type="time"></label><label>Bis<input data-bis type="time"></label></div>
    <div data-sicht>${zeile(0)}</div><button type="button" class="del" data-mehr>+ weiteres Wild</button>
    <label>Notiz (freiwillig)<input data-notiz maxlength="200"></label>
    <div class="row"><button type="button" class="del" data-ab>Abbrechen</button><button type="button" class="del" data-ok>Speichern</button></div>`;
  const q = sel => body.querySelector(sel);
  q('[data-mehr]').onclick = () => q('[data-sicht]').insertAdjacentHTML('beforeend', zeile(1));
  q('[data-ab]').onclick = () => openStandort(id);
  q('[data-ok]').onclick = async e => {
    const d = q('[data-d]').value, v = q('[data-von]').value, b = q('[data-bis]').value;
    if (!d || !v || !b) return toast('Bitte Datum, von und bis eintragen.');
    const von = new Date(`${d}T${v}`), bis = new Date(`${d}T${b}`);
    if (bis <= von) bis.setDate(bis.getDate() + 1);
    if (von > Date.now() + STD) return toast('Der Ansitz liegt in der Zukunft.');
    const zeilen = [...body.querySelectorAll('.wkSicht')].map(z => ({w:z.querySelector('[data-w]').value, z:z.querySelector('[data-z]').value}));
    if (!zeilen[0].w) return toast('Bitte angeben, was gekommen ist (oder „Nichts gekommen“).');
    const gesehen = zeilen[0].w === '-' ? [] : zeilen.filter(x => x.w).map(x => {
      if (!x.z) return {wildart:x.w, zeit:null};
      const t = new Date(`${d}T${x.z}`);
      if (t < von && x.z < v && bis.getDate() !== von.getDate()) t.setDate(t.getDate() + 1);   // nach Mitternacht
      return {wildart:x.w, zeit:t.toISOString()};
    });
    e.target.disabled = true;
    const values = {id:newId(), kamera_standort_id:id, von:von.toISOString(), bis:bis.toISOString(), gesehen,
      notiz:q('[data-notiz]').value.trim() || null, ...(s.revier ? {revier:s.revier} : {})};
    Object.assign(values, await angezeigt(s, von.getTime()));
    wkChange('kamera_ansitze', values.id, values, true);
    drawMap(); toast('Ansitz gespeichert.');
    if (!sh.hidden) openStandort(id);
  };
}
// Was die App zu Beginn des Ansitzes gezeigt hat (nur Fotos und Ansitze davor) und das Wetter dieses Tages
async function angezeigt(s, von){
  const wetter = await wetterAm(s, von), alle = fotosProStandort();
  const fotos = id => alle(id).filter(f => Date.parse(f.aufnahme_zeit) < von);
  const frueher = liveAnsitze().filter(a => Date.parse(a.von) < von);
  const r = auswerten(fotos(s.id), von, {sonne:sonneFuer(s), wetter, bilanz:bilanz(frueher, fotos),
    sichtungen:sichtungen(frueher.filter(a => a.kamera_standort_id === s.id), fotos(s.id))});
  return {wetter, gezeigt:Object.fromEntries(r.arten.map(a => [a.wildart, {g:a.grund, a:a.farbe}]))};
}
function openStandort(id){
  offenerStandort = id;
  const s = standort(id); if (!s) return closeSheet();
  const sh = $('#wkSheet'); sh.querySelector('h2').textContent = s.name || 'Kamera-Standort';
  const body = sh.querySelector('.body');
  body.innerHTML = `${s._neu ? '' : `<div data-ampel>${ampelHtml(auswertungen()(id), wetterHeute(id))}</div>
    <button type="button" class="del wkNeu" data-ansitz>Ansitz eintragen</button><div data-ansitze>${ansitzListeHtml(id)}</div>`}<label>Name<input data-n maxlength="60"></label>
    <div class="row"><button type="button" class="del" data-move>Verschieben</button><button type="button" class="del" data-rm>Entfernen</button></div>`;
  body.querySelector('[data-n]').value = s.name || '';
  body.querySelector('[data-n]').onchange = e => {
    const name = e.target.value.trim();
    const cur = standort(id); if (!cur) return;
    if (!name) return toast('Bitte einen Namen eingeben.');
    if (cur._neu) { delete cur._neu; wkChange('kamera_standorte', id, {id, name, lat:cur.lat, lng:cur.lng}, true); }
    else wkChange('kamera_standorte', id, {name});
    autoZuordnen(); drawMap();
  };
  body.querySelector('[data-move]').onclick = () => {
    const m = markers.get(id); if (!m) return; moving = id; sh.hidden = true; m.dragging.enable(); map.panTo(m.getLatLng());
    toast('Standort an die neue Stelle ziehen.', 4000);
    m.once('dragend', () => {
      const [lat, lng] = ll(m.getLatLng()); moving = null;
      const cur = standort(id);
      if (cur && cur._neu) { Object.assign(cur, {lat, lng}); save(); } else wkChange('kamera_standorte', id, {lat, lng});
      drawMap();
    });
  };
  armButton(body.querySelector('[data-rm]'), 'Wirklich entfernen?', () => {
    const cur = standort(id);
    if (cur && cur._neu) { WK.kamera_standorte = WK.kamera_standorte.filter(x => x.id !== id); save(); }
    else wkChange('kamera_standorte', id, {deleted:true});
    drawMap(); closeSheet();
  });
  const neu = body.querySelector('[data-ansitz]');
  if (neu) neu.onclick = () => openAnsitz(id);
  body.querySelectorAll('[data-weg]').forEach(btn => armButton(btn, 'Wirklich löschen?', () => {
    wkChange('kamera_ansitze', btn.dataset.weg, {deleted:true}); drawMap(); openStandort(id);
  }));
  sh.hidden = false;
  ladeWetter();
}
$('#wkSheet .x').onclick = closeSheet;

/* ---------- Fotoliste ---------- */
let wkFilterStandort = '', wkFilterWildart = '';
const urlCache = new Map();
async function fotoUrls(paths){
  const fehlend = paths.filter(p => p && !urlCache.has(p));
  if (fehlend.length && sb) {
    try {
      const {data, error} = await sb.storage.from('kamera-fotos').createSignedUrls(fehlend, 3600);
      if (!error) for (const r of data) if (r.signedUrl) urlCache.set(r.path, r.signedUrl);
    } catch(e) { console.warn('Wildkamera Fotos', e); }
  }
}
const TIERE = ['Reh', 'Rotwild', 'Damwild', 'Schwarzwild', 'Fuchs', 'Dachs', 'Marder', 'Marderhund', 'Waschbär', 'Hase'];
const WILDARTEN = [...TIERE, 'Reh- oder Damwild', 'Vogel', 'Mensch', 'Fahrzeug', 'Fehlauslöser'];
async function renderFotos(){
  const alle = WK.kamera_fotos.slice().sort((a, b) => (b.aufnahme_zeit || '').localeCompare(a.aufnahme_zeit || ''));
  const sOpts = ['<option value="">Alle Standorte</option>', `<option value="-"${wkFilterStandort === '-' ? ' selected' : ''}>Nicht zugeordnet</option>`].concat(liveStandorte().map(s =>
    `<option value="${esc(s.id)}"${s.id === wkFilterStandort ? ' selected' : ''}>${esc(s.name || 'ohne Namen')}</option>`));
  $('#wkFFStandort').innerHTML = sOpts.join('');
  const wOpts = ['<option value="">Alle Wildarten</option>'].concat(WILDARTEN.map(w =>
    `<option value="${esc(w)}"${w === wkFilterWildart ? ' selected' : ''}>${esc(w)}</option>`));
  $('#wkFFWildart').innerHTML = wOpts.join('');
  $('#wkFFStandort').onchange = e => { wkFilterStandort = e.target.value; renderFotos(); };
  $('#wkFFWildart').onchange = e => { wkFilterWildart = e.target.value; renderFotos(); };
  const list = alle.filter(f =>
    (!wkFilterStandort || (wkFilterStandort === '-' ? !zugeordnet(f) : f.kamera_standort_id === wkFilterStandort)) &&
    (!wkFilterWildart || f.wildart === wkFilterWildart));
  const offen = offeneKameras();
  $('#wkFOffen').innerHTML = offen.map((o, i) => `<div class="kitem"><div class="i"><b>${esc(o.name)}</b> · noch nicht zugeordnet · ${o.n} ${o.n === 1 ? 'Foto' : 'Fotos'}
    <div class="acts"><button type="button" class="del" data-setz="${i}">Auf der Karte setzen</button></div></div></div>`).join('');
  $('#wkFOffen').querySelectorAll('[data-setz]').forEach(b => b.onclick = () => startMode(offen[+b.dataset.setz]));
  await fotoUrls(list.filter(f => !f.geloescht).map(f => f.foto_pfad));
  $('#wkFList').innerHTML = list.map(f => {
    const url = urlCache.get(f.foto_pfad);
    const img = url && !f.geloescht ? `<img class="foto" src="${esc(url)}" alt="">` : `<div class="foto">${f.geloescht ? 'Foto gelöscht' : ''}</div>`;
    const opts = (zugeordnet(f) ? [] : ['<option value="">– nicht zugeordnet –</option>']).concat(liveStandorte().map(s =>
      `<option value="${esc(s.id)}"${s.id === f.kamera_standort_id ? ' selected' : ''}>${esc(s.name || 'ohne Namen')}</option>`));
    const wopts = ['<option value="">– Wildart wählen/korrigieren –</option>'].concat(WILDARTEN.map(w =>
      `<option value="${esc(w)}"${w === f.wildart ? ' selected' : ''}>${esc(w)}</option>`));
    return `<div class="kitem">${img}<div class="i"><b>${esc(fmtZeit(f.aufnahme_zeit))}</b>${f.wildart ? ' · ' + esc(f.wildart) : ''}
      <select class="wkStandort" data-id="${esc(f.id)}">${opts.join('')}</select>
      <select class="wkWildart" data-id="${esc(f.id)}">${wopts.join('')}</select>
      <div class="acts"><button type="button" class="del" data-del="${esc(f.id)}">Löschen</button></div></div></div>`;
  }).join('') || `<div class="hint">${alle.length ? 'Keine Fotos für diesen Filter.' : 'Noch keine Fotos.'}</div>`;
  $('#wkFList').querySelectorAll('select.wkStandort').forEach(sel => sel.onchange = () => {
    wkChange('kamera_fotos', sel.dataset.id, {kamera_standort_id:sel.value || null});
    autoZuordnen(); drawMap(); renderFotos();   // gilt gleich für alle offenen Fotos derselben Kamera
  });
  $('#wkFList').querySelectorAll('select.wkWildart').forEach(sel => sel.onchange = () => { wkChange('kamera_fotos', sel.dataset.id, {wildart:sel.value || null}); drawMap(); });
  $('#wkFList').querySelectorAll('img.foto').forEach(im => {
    im.onclick = () => { $('#wkGross img').src = im.src; $('#wkGross').classList.add('show'); };
  });
  $('#wkFList').querySelectorAll('[data-del]').forEach(btn => armButton(btn, 'Wirklich löschen?', () => wkDeleteFoto(btn.dataset.del)));
}
$('#wkGross').onclick = () => { $('#wkGross').classList.remove('show'); $('#wkGross img').src = ''; };

async function wkDeleteFoto(id){
  const f = WK.kamera_fotos.find(x => x.id === id);
  if (!f) return;
  WK.kamera_fotos = WK.kamera_fotos.filter(x => x.id !== id);
  setAmpelFotos(ampelFotos.filter(x => x.id !== id));
  save(); drawMap(); renderFotos();
  if (!sb) return;
  try {
    if (f.foto_pfad) await sb.storage.from('kamera-fotos').remove([f.foto_pfad]);
    const {error} = await sb.from('kamera_fotos').delete().eq('id', id);
    if (error) console.warn('Wildkamera Foto löschen', error);
  } catch(e) { console.warn('Wildkamera Foto löschen', e); }
}
$('#wkFotos [data-close]').onclick = () => { $('#wkFotos').hidden = true; };

/* ---------- Modus ---------- */
function setActive(onOff){
  RW.prepare(); closeSheet(); if (mode) stopMode(); moving = null;
  active = onOff;
  document.body.classList.toggle('wild', onOff);
  // Ansitze, Grenzen und Wind bleiben sichtbar (gleiche Karte wie die Ansitzkarte), Kameras kommen nur dazu.
  if (onOff) {
    group.addTo(map); drawMap();
    if (group.getLayers().length && !group.getLayers().some(m => map.getBounds().contains(m.getLatLng())))
      map.fitBounds(group.getBounds(), {padding:[40, 40], maxZoom:17});
    queueSync(100); ladeWetter();
  }
  else map.removeLayer(group);
  status();
}
$('#bWild').onclick = () => { RW.showMenu(false); setActive(true); };
$('#wkBar').onclick = e => {
  const a = e.target.dataset.a; if (!a) return;
  if (a === 'neu') startMode();
  else if (a === 'fotos') { renderFotos(); $('#wkFotos').hidden = false; }
  else if (a === 'fertig') setActive(false);
};
$('#wkOffen').onclick = () => { renderFotos(); $('#wkFotos').hidden = false; };
$('#wkSync').onclick = () => { syncErr = null; sync(); };

/* ---------- Konto ---------- */
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (ev === 'SIGNED_OUT' || (id && id !== WK.user)) {
    if (active) setActive(false);
    WK = EMPTY(); WK.user = id; setAmpelFotos([]); save(); gate();
  }
  if (id) queueSync(700);
}, 0));
addEventListener('online', () => queueSync(700));
addEventListener('offline', status);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') queueSync(700); });
setInterval(() => { if (active && document.visibilityState === 'visible') queueSync(0); }, 2 * 60e3);
gate(); status();
})();
