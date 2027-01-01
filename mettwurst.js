'use strict';
/* ---------- Wurstfleisch-Lager: eingefrorenes Wildfleisch in kg je Wildart und Verwendung (nur Admin) ---------- */
(() => {
const {esc, armButton, toast, newId} = RW;
const MKEY = 'mettwurst.v1';
const ARTEN_M = [['reh', 'Reh'], ['sau', 'Schwarzwild'], ['dam', 'Damwild'], ['rot', 'Rotwild']];
const ZWECKE = [['mett', 'Mettwurst'], ['brat', 'Bratwurst'], ['pfeff', 'Pfefferbeißer']];
const name = (liste, id) => (liste.find(a => a[0] === id) || [0, id])[1];
const artName = id => name(ARTEN_M, id);
const zweckVon = e => e.z || 'mett';    // ältere Einträge waren alle für Mettwurst
const leer = () => ({user:null, admin:false, liste:{}, queue:{}});
let D = leer();
try { D = Object.assign(D, JSON.parse(localStorage.getItem(MKEY))); } catch(e) {}
const merken = () => { try { localStorage.setItem(MKEY, JSON.stringify(D)); return true; } catch(e) { toast('Nicht speicherbar, Speicher voll.'); return false; } };
function ablegen(e){
  e.upd = Math.max(Date.now(), (e.upd || 0) + 1);
  D.liste[e.id] = e; D.queue[e.id] = 1;
  return merken();
}
const kgText = g => (g / 1000).toLocaleString('de-DE', {maximumFractionDigits:3}) + ' kg';
const tagText = d => d.split('-').reverse().join('.');
const heute = () => new Date().toLocaleDateString('sv-SE');
const eintraege = () => Object.values(D.liste).filter(e => !e.deleted);
// Gerechnet wird in ganzen Gramm, Entnahmen sind negativ
const bestand = (art, z) => eintraege().filter(e => (!art || e.art === art) && (!z || zweckVon(e) === z)).reduce((s, e) => s + e.g, 0);
const jeZweck = art => ZWECKE.map(z => `${z[1]}: ${kgText(bestand(art, z[0]))}`).join(' · ');
const knoepfe = (werte, an) => werte.map(a => `<button type="button" data-v="${a[0]}" class="${an === a[0] ? 'on' : ''}" aria-pressed="${an === a[0]}">${a[1]}</button>`).join('');
let filter = '';                  // Wildart, '' = alle

const box = $('#mett');
let form = null;                  // {raus, art, z}
function lager(){
  $('#mwFilter').innerHTML = knoepfe([['', 'Alle'], ...ARTEN_M], filter);
  $('#mwGesamt').textContent = kgText(bestand(filter));
  $('#mwZwecke').textContent = jeZweck(filter);
  $('#mwArten').innerHTML = filter ? '' : ARTEN_M.map(a => `<div><span>${a[1]}<small>${jeZweck(a[0])}</small></span><b>${kgText(bestand(a[0]))}</b></div>`).join('');
}
function liste(){
  lager();
  const l = $('#mwListe'); l.textContent = '';
  const alle = eintraege().filter(e => !filter || e.art === filter).sort((a, b) => b.datum.localeCompare(a.datum) || b.upd - a.upd);
  if (!alle.length) l.innerHTML = '<p class="kmeta">Noch kein Eintrag.</p>';
  for (const e of alle) {
    const el = document.createElement('div'); el.className = 'kitem';
    el.innerHTML = `<div class="i"><b>${esc(artName(e.art))} ${e.g > 0 ? '+' : '−'} ${kgText(Math.abs(e.g))}</b>${tagText(e.datum)} · ${e.g > 0 ? 'eingefroren' : 'entnommen'}<div class="acts">${knoepfe(ZWECKE, zweckVon(e))}</div></div>`;
    el.querySelector('.acts').onclick = ev => { const k = ev.target.closest('button'); if (k) umstellen(e, k.dataset.v); };
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mwweg'; b.textContent = 'Löschen';
    armButton(b, 'Wirklich löschen?', () => { ablegen({id:e.id, datum:e.datum, upd:e.upd, deleted:true}); liste(); abgleich(); });
    el.append(b);
    l.append(el);
  }
  const n = Object.keys(D.queue).length;
  $('#mwStand').textContent = n ? `${n} noch nicht in der Cloud.` : '';
}

// Verwendung eines Eintrags ändern, ohne dass ein Bestand ins Minus gerät
function umstellen(e, z){
  const alt = zweckVon(e);
  if (z === alt) return;
  if (bestand(e.art, alt) - e.g < 0 || bestand(e.art, z) + e.g < 0) return toast('Nicht möglich: Davon ist schon etwas entnommen.');
  if (!ablegen({...e, z})) return;
  liste(); abgleich();
}

/* ---------- Buchen ---------- */
function artZeigen(){
  $('#mwArt').innerHTML = knoepfe(ARTEN_M, form.art);
  $('#mwZweck').innerHTML = knoepfe(ZWECKE, form.z);
}
function oeffnen(raus){
  form = {raus, art:filter || null, z:null};
  $('#mwForm').hidden = false; $('#mwWahl').hidden = true;
  $('#mwTitel').textContent = raus ? 'Entnehmen' : 'Einfrieren';
  $('#mwFotoBox').hidden = raus; $('#mwFoto').value = ''; $('#mwErkannt').textContent = '';
  $('#mwKg').value = ''; $('#mwDatum').value = heute();
  artZeigen();
}
function schliessen(){ form = null; $('#mwForm').hidden = true; $('#mwWahl').hidden = false; }
$('#mwPlus').onclick = () => oeffnen(false);
$('#mwMinus').onclick = () => oeffnen(true);
$('#mwAbbrechen').onclick = schliessen;
$('#mwArt').onclick = e => { const b = e.target.closest('button'); if (b) { form.art = b.dataset.v; artZeigen(); } };
$('#mwZweck').onclick = e => { const b = e.target.closest('button'); if (b) { form.z = b.dataset.v; artZeigen(); } };
$('#mwFilter').onclick = e => { const b = e.target.closest('button'); if (b) { filter = b.dataset.v; liste(); } };
$('#mwSpeichern').onclick = () => {
  if (!form.art) return toast('Bitte die Wildart antippen.');
  if (!form.z) return toast('Bitte Mettwurst, Bratwurst oder Pfefferbeißer antippen.');
  const g = Math.round(parseFloat($('#mwKg').value.replace(',', '.')) * 1000);
  if (!(g > 0 && g <= 500000)) return toast('Bitte die kg eintragen.');
  const datum = $('#mwDatum').value;
  if (!datum) return toast('Bitte das Datum eintragen.');
  const da = bestand(form.art, form.z);
  if (form.raus && g > da) return toast(`${artName(form.art)} für ${name(ZWECKE, form.z)}: nur ${kgText(da)} im Lager.`);
  if (!ablegen({id:newId(), datum, art:form.art, z:form.z, g:form.raus ? -g : g, upd:0})) return;
  toast('Gespeichert.'); schliessen(); liste(); abgleich();
};

/* ---------- Foto: Aufkleber auf dem Gerät auslesen, das Foto wird weder verschickt noch gespeichert ---------- */
const CDN = 'https://cdn.jsdelivr.net/npm/';
let leser = null;
function leserHolen(){
  return leser = leser || (async () => {
    if (!window.Tesseract) await new Promise((ok, nein) => {
      const s = document.createElement('script');
      s.src = CDN + 'tesseract.js@6.0.1/dist/tesseract.min.js';
      s.integrity = 'sha384-r1ru3tcf6FhnCFR4B7pIFG+BhFF9LlFtz/P1y4pblWn3AGs9y3lBx5SKLNf4+rED'; s.crossOrigin = 'anonymous';
      s.onload = ok; s.onerror = () => { s.remove(); nein(new Error('laden')); };
      document.head.append(s);
    });
    const w = await Tesseract.createWorker('deu', 1, {workerPath:CDN + 'tesseract.js@6.0.1/dist/worker.min.js', corePath:CDN + 'tesseract.js-core@6.1.2'});
    await w.setParameters({tessedit_pageseg_mode:'3'});     // Seite mit mehreren Blöcken
    return w;
  })().catch(e => { leser = null; throw e; });
}
async function verkleinern(datei){
  const bild = await createImageBitmap(datei, {imageOrientation:'from-image'});
  const f = Math.min(1, 1600 / Math.max(bild.width, bild.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f);
  c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
  bild.close();
  return c;
}
// Ausschnitt unter einer Beschriftung bis zur nächsten (Maße in Schrifthöhen), doppelt so groß
async function feldLesen(w, bild, oben, unten){
  const x0 = Math.max(0, oben.x - oben.h * 2.5), y0 = oben.y + oben.h * 0.7;
  const b = Math.min(bild.width - x0, oben.h * 16), h = unten.y - unten.h * 0.7 - y0;
  if (b < 20 || h < 10) return '';
  const c = document.createElement('canvas'); c.width = b * 2; c.height = h * 2;
  const x = c.getContext('2d'); x.filter = 'grayscale(1) contrast(2)';
  x.drawImage(bild, x0, y0, b, h, 0, 0, c.width, c.height);
  await w.setParameters({tessedit_pageseg_mode:'7', tessedit_char_whitelist:'0123456789.,kg '});
  try { return (await w.recognize(c)).data.text.trim(); }
  finally { await w.setParameters({tessedit_pageseg_mode:'3', tessedit_char_whitelist:''}); }
}
// Überschrift nicht gefunden: halbe Größe, nach einzelnen Textstellen suchen
async function artNochmal(w, bild){
  const c = document.createElement('canvas'); c.width = bild.width / 2; c.height = bild.height / 2;
  c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
  await w.setParameters({tessedit_pageseg_mode:'11'});
  try {
    const text = (await w.recognize(c)).data.text;
    return MettLesen.lesen(text.split(/\s+/).map(t => ({t, x:0, y:0, h:1}))).art;
  } finally { await w.setParameters({tessedit_pageseg_mode:'3'}); }
}
$('#mwFoto').onchange = async () => {
  const datei = $('#mwFoto').files[0], f = form;
  if (!datei || !f) return;
  const info = $('#mwErkannt'), lauf = f.lauf = (f.lauf || 0) + 1;
  const aktuell = () => form === f && f.lauf === lauf;
  info.textContent = 'Aufkleber wird gelesen… (beim ersten Mal dauert es länger)';
  $('#mwSpeichern').disabled = true;
  try {
    const [w, bild] = await Promise.all([leserHolen(), verkleinern(datei)]);
    const {data} = await w.recognize(bild, {}, {blocks:true});
    if (!aktuell()) return;
    const woerter = (data.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(l => l.words)
      .map(({text, bbox:r}) => ({t:text, x:(r.x0 + r.x1) / 2, y:(r.y0 + r.y1) / 2, h:r.y1 - r.y0}));
    // Zweiter Durchgang: die beiden Handschrift-Felder vergrößert und nur auf Ziffern gelesen
    const einzeln = {};
    for (const [name, [oben, unten]] of Object.entries(MettLesen.felder(woerter)))
      if (oben && unten) einzeln[name] = await feldLesen(w, bild, oben, unten);
    if (!aktuell()) return;
    const r = MettLesen.lesen(woerter, new Date(), einzeln);
    if (!r.art) r.art = await artNochmal(w, bild);
    if (!aktuell()) return;
    // Nur Erkanntes übernehmen, aber nie Werte vom vorigen Foto stehen lassen
    f.art = r.art; artZeigen();
    $('#mwKg').value = r.kg ? String(r.kg).replace('.', ',') : '';
    $('#mwDatum').value = r.datum || heute();
    const fehlt = [r.art ? '' : 'Wildart', r.kg ? '' : 'kg', r.datum ? '' : 'Datum (steht auf heute)'].filter(Boolean);
    info.textContent = fehlt.length ? `Nicht erkannt: ${fehlt.join(', ')}. Bitte ergänzen und alles prüfen.` : 'Bitte prüfen, dann speichern.';
  } catch(e) {
    console.warn('Aufkleber lesen', e);
    if (aktuell()) info.textContent = 'Das Foto konnte nicht gelesen werden (beim ersten Mal ist Netz nötig). Bitte von Hand eintragen.';
  } finally {
    if (aktuell() || form !== f) $('#mwSpeichern').disabled = false;
  }
};

/* ---------- Cloud-Abgleich: jeder sieht nur seine eigenen Einträge (RLS in der Datenbank) ---------- */
let laeuft = false, nochmal = false;
async function abgleich(){
  if (!sb || !D.user || !D.admin || !navigator.onLine) return;
  if (laeuft) { nochmal = true; return; }
  laeuft = true;
  const user = D.user;
  try {
    const holen = [];
    for (let von = 0; ; von += 1000) {
      const {data, error} = await sb.from('mettwurst').select('id,data,updated_at,deleted').order('id').range(von, von + 999);
      if (error) throw error;
      holen.push(...data);
      if (data.length < 1000) break;
    }
    if (D.user !== user) throw new Error('Konto gewechselt');
    for (const r of holen) {
      const x = D.liste[r.id], t = Date.parse(r.updated_at);
      if (x && x.upd >= t) continue;
      D.liste[r.id] = {...r.data, id:r.id, upd:t, deleted:r.deleted}; delete D.queue[r.id];
    }
    merken();
    const hoch = Object.keys(D.queue).map(id => D.liste[id]).filter(Boolean).map(e => ({id:e.id, data:e, updated_at:new Date(e.upd).toISOString(), deleted:!!e.deleted}));
    if (hoch.length) {
      const {error} = await sb.from('mettwurst').upsert(hoch, {onConflict:'user_id,id'});
      if (error) throw error;
      for (const z of hoch) if (D.liste[z.id] && D.liste[z.id].upd === Date.parse(z.updated_at)) delete D.queue[z.id];
      merken();
    }
  } catch(e) { console.warn('Mettwurst-Abgleich', e); }
  laeuft = false;
  if (!box.hidden) liste();
  if (nochmal) { nochmal = false; abgleich(); }
}

/* ---------- Menü und Rechte ---------- */
$('#bPlan').insertAdjacentHTML('afterend', '<button id="bMett" role="menuitem" hidden>Wurstfleisch-Lager <small>Admin</small></button>');
const knopf = $('#bMett');
const gate = () => { knopf.hidden = !D.admin; if (!D.admin) box.hidden = true; };
knopf.onclick = () => { if (!D.admin) return; RW.showMenu(false); box.hidden = false; schliessen(); liste(); abgleich(); };
async function rolle(){
  if (!sb || !D.user || !navigator.onLine) return;
  const id = D.user, me = await sb.from('mitglieder').select('rolle').eq('user_id', id).maybeSingle();
  if (me.error || D.user !== id) return;      // offline oder Fehler: letzter bekannter Stand
  D.admin = !!me.data && me.data.rolle === 'admin';
  merken(); gate(); abgleich();
}
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (ev === 'SIGNED_OUT' || (id && id !== D.user)) { D = leer(); D.user = id; merken(); gate(); }
  if (id) rolle();
}, 0));
addEventListener('online', rolle);
gate();
RW.mettOffen = () => Object.keys(D.queue).length;
})();
