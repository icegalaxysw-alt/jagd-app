/* Modul „Meine Ansitzplanung“: nur für Konten in der Tabelle ansitzkarte_zugang.
   Karte, Daten und Texte stehen NICHT im Code, sondern in der Tabelle ansitzkarte (nur eigene Zeile lesbar)
   und nach dem ersten Laden auf dem Gerät (offline). Beim Abmelden wird alles gelöscht. */
(() => {
'use strict';
const RW = window.RW;
const KEY = 'revierwind.ansitz';
const LEER = () => ({user:null, ok:false, daten:null, z:null, geaendert:0, offen:false, tab:'karte'});
let A = LEER();
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) A = Object.assign(A, s); } catch(e) {}
const merken = () => { try { localStorage.setItem(KEY, JSON.stringify(A)); } catch(e) { toast('Speicher auf dem Gerät ist voll.'); } };

const ARTEN = {schneise:['Schneise','#e6a800',false], riede:['Riede','#0057c2',false], tuempel:['Tümpel','#0057c2',true],
  wasser:['unter Wasser','#2a9df4',true], schilf:['Schilf','#8d8a00',true], dickung:['Dickung','#1d5e20',true]};
// [Name, Modus, Geländeart, Farbe, nur beim Bearbeiten]
const WERKZEUGE = [['Mein Sitz','s','','#1f4fd1'], ['Rehwild-Zug','w','','#8a4b08'], ['Nachbesprechung','b','','#e0005a'],
  ['Weg','p','','#6a1b9a',1], ['Schneise','g','schneise','#e6a800',1], ['Riede','g','riede','#0057c2',1], ['Tümpel','g','tuempel','#0057c2',1],
  ['Unter Wasser','g','wasser','#2a9df4',1], ['Schilf','g','schilf','#8d8a00',1], ['Dickung','g','dickung','#1d5e20',1],
  ['Notiz','n','','#111111',1], ['Stand verschieben','m','','#ffb300',1], ['Löschen','x','','#a3231b']];
const HILFE = {s:'Tippe auf einen Stand (oder eine freie Stelle).', w:'Tippe der Reihe nach: woher → wohin. Pfeile zeigen die Zugrichtung.',
  b:'Tippe nacheinander an, wo das Wild herkam und wohin es zog.', p:'Tippe den Weg Punkt für Punkt nach.',
  g:'Linie: Punkt für Punkt. Fläche: die Ecken rundherum antippen (ab 3 Punkten gefüllt).', n:'Text eintragen, dann die Stelle auf der Karte antippen.',
  m:'Erst den Stand antippen, dann die richtige Stelle.', x:'Tippe auf eine gezeichnete Linie, Fläche oder Notiz, sie wird gelöscht.',
  schneise:'Drücken, halten, ziehen, loslassen: jede Bewegung ist eine Schneise.'};

const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
// Kleine Markdown-Anzeige für die Berichte (Überschriften, fett, Links, Listen, Tabellen); alles wird vorher entschärft
function md(text){
  const inline = s => esc(s).replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<i>$1</i>');
  return String(text || '').replace(/\r/g, '').split(/\n{2,}/).map(block => {
    const z = block.split('\n').filter(x => x.trim());
    if (!z.length) return '';
    const h = z[0].match(/^(#{1,3})\s+(.*)/);
    if (h) return `<h${h[1].length + 2}>${inline(h[2])}</h${h[1].length + 2}>` + (z.length > 1 ? md(z.slice(1).join('\n')) : '');
    if (z[0].startsWith('|')) {
      const reihen = z.filter(x => !/^\|[\s\-:|]+\|?\s*$/.test(x)).map(x => x.replace(/^\||\|\s*$/g, '').split('|'));
      return '<div class="az-tab"><table>' + reihen.map((r, i) => '<tr>' + r.map(c => `<${i ? 'td' : 'th'}>${inline(c.trim())}</${i ? 'td' : 'th'}>`).join('') + '</tr>').join('') + '</table></div>';
    }
    if (/^(-|\d+\.)\s/.test(z[0])) return '<ul>' + z.map(x => `<li>${inline(x.replace(/^(-|\d+\.)\s/, ''))}</li>`).join('') + '</ul>';
    return `<p>${inline(z.join(' '))}</p>`;
  }).join('');
}

/* ---------- Oberfläche ---------- */
document.body.insertAdjacentHTML('beforeend', `
<div id="ansitz" class="ov" hidden><div class="sh">
  <div class="sh-head"><h2>Meine Ansitzplanung</h2><button class="x" type="button" data-zu aria-label="Schließen">×</button></div>
  <div class="chips" role="tablist"><button type="button" role="tab" data-tab="karte">Karte</button><button type="button" role="tab" data-tab="hinweise">Hinweise</button><button type="button" role="tab" data-tab="berichte">Nachforschungen</button></div>
  <div id="azLeer" hidden><p class="kmeta">Noch keine Karte geladen. Wähle einmal die Datei <b>ansitz-import.json</b>. Danach ist alles auch auf deinen anderen Geräten da.</p><button class="kgo" type="button" data-import>Datei laden</button></div>
  <div id="azKarte">
    <div id="azEmpf" class="az-karte jetzt"></div>
    <div id="azWetter" class="kmeta"></div>
    <div class="az-zeile"><label class="kfld">Zeit<select id="azZeit"></select></label><label class="kfld">Wind vor Ort<select id="azWind"></select></label></div>
    <div class="az-wrap"><svg id="azSvg" viewBox="0 0 1800 1020" role="img" aria-label="Ansitzkarte"></svg></div>
    <div class="az-zeile az-knopf"><button type="button" data-zoom="0.7">−</button><button type="button" data-zoom="1.4">+</button><button type="button" id="azUndo">Zurück</button><button type="button" id="azSchneisen"></button></div>
    <p id="azHint" class="kmeta" aria-live="polite"></p>
    <div id="azPal" class="chips"></div>
    <div class="az-zeile az-knopf"><button type="button" id="azNeu">Neue Linie / neuer Zug</button><button type="button" id="azEdit"></button></div>
    <label class="kfld" id="azNotizBox" hidden>Notiz<input id="azNotiz" maxlength="60" autocomplete="off"></label>
    <div id="azBeob" hidden>
      <div class="az-zeile"><label class="kfld">Datum<input type="date" id="azDatum"></label><label class="kfld">Uhrzeit<input type="time" id="azUhr"></label></div>
      <div class="az-zeile"><label class="kfld">Art<select id="azArt"><option>Rehwild</option><option>Damwild</option><option>Schwarzwild</option><option>Sonstiges</option></select></label><label class="kfld">Anzahl<input id="azAnz" inputmode="numeric" maxlength="3"></label></div>
      <label class="kfld">Bemerkung<input id="azTxt" maxlength="80" autocomplete="off"></label>
    </div>
    <div id="azAus" class="az-aus"></div>
    <button class="kgo alt" type="button" id="azLeeren" style="margin-top:12px">Sitzwahl, Züge und Beobachtungen leeren</button>
    <button class="kgo alt" type="button" data-import>Datei neu laden</button>
  </div>
  <div id="azHinweise"></div>
  <div id="azBerichte"></div>
  <input type="file" id="azDatei" accept=".json,application/json" hidden>
</div></div>`);
const box = $('#ansitz'), svg = $('#azSvg');
let mode = 's', geoArt = 'schneise', sel = null, edit = false, zoom = 1, ziehen = null, verlauf = [];
const Z = () => A.z;
const sitze = () => Object.entries(Z().pos).map(([n, q]) => ({n, x:q[0], y:q[1], aus:(A.daten.nicht_genutzt || []).includes(n)}));
const merkeSchritt = () => { verlauf.push(JSON.stringify(Z())); if (verlauf.length > 60) verlauf.shift(); };
function geaendert(){ A.geaendert = Date.now(); A.offen = true; merken(); zeichnen(); clearTimeout(geaendert.t); geaendert.t = setTimeout(hochladen, 1500); }

/* ---------- Wind und Licht ---------- */
const stunde = () => +$('#azZeit').value || 0;
function windWahl(){
  const hand = $('#azWind').value;
  if (hand !== '') return {d:+hand, hand:true};
  if (!wind) return null;
  const t = stunde(), c = centerLL(), w = weights(c.lat, c.lng);
  let u = 0, v = 0, g = 0;
  wind.pts.forEach((p, i) => { const o = toUV(pointVals(i, t)); u += w[i] * o.u; v += w[i] * o.v; g += w[i] * o.g; });
  return fromUV(u, v, g);
}
const zeitpunkt = () => new Date(wind && stunde() ? wind.times[wind.start + stunde()] * 1000 : Date.now());
const uhr = d => isNaN(d) ? '–' : d.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});
function zeitListe(){
  const vorher = stunde(), n = wind ? Math.min(47, wind.times.length - wind.start - 1) : 0;
  let h = '<option value="0">Jetzt</option>';
  for (let t = 1; t <= n; t++) h += `<option value="${t}">${esc(new Date(wind.times[wind.start + t] * 1000).toLocaleString('de-DE', {weekday:'short', hour:'2-digit', minute:'2-digit'}))}</option>`;
  $('#azZeit').innerHTML = h; $('#azZeit').value = String(Math.min(vorher, n));
}
$('#azWind').innerHTML = '<option value="">wie Vorhersage</option>' + DIRS.map((r, i) => `<option value="${i * 22.5}">aus ${r}</option>`).join('');

/* ---------- Geruch: nur Richtung, keine Reichweite (Öffnung wie beim Witterungskegel) ---------- */
const halb = w => w && w.s < 12 ? 28 : 18;
const flaute = w => !w.hand && w.s < FLAUTE_KMH;
const winkel = (a, b) => (Math.atan2(b.x - a.x, a.y - b.y) / D2R + 360) % 360;
const abstandW = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const punkte = l => l.map(p => ({x:p[0], y:p[1]}));
function dicht(t){
  const o = [];
  t.forEach((p, i) => { if (!i) return o.push(p); const q = t[i - 1]; for (let k = 1; k <= 20; k++) o.push({x:q.x + (p.x - q.x) * k / 20, y:q.y + (p.y - q.y) * k / 20}); });
  return o;
}
const imWind = (sitz, linie, w) => dicht(punkte(linie)).some(p => Math.hypot(p.x - sitz.x, p.y - sitz.y) > 5 && abstandW(winkel(sitz, p), (w.d + 180) % 360) <= halb(w));

/* ---------- Zeichnen ---------- */
const txt = (x, y, t, farbe, groesse = 24, rand = '#fff') => `<text x="${x}" y="${y}" font-size="${groesse}" font-weight="700" text-anchor="middle" fill="${farbe}" stroke="${rand}" stroke-width="6" paint-order="stroke">${esc(t)}</text>`;
const pfeile = (t, farbe) => t.slice(1).map((b, i) => `<path d="M0,0 L-30,-15 L-30,15Z" fill="${farbe}" transform="translate(${b[0]},${b[1]}) rotate(${Math.atan2(b[1] - t[i][1], b[0] - t[i][0]) / D2R})"/>`).join('');
const linie = (t, farbe, breite, extra = '') => `<polyline points="${t.join(' ')}" fill="none" stroke="${farbe}" stroke-width="${breite}" ${extra}/>`;
const tupfer = (t, r, farbe) => t.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="${farbe}"/>`).join('');
const beobText = o => [o.d ? o.d.split('-').reverse().join('.') : '', o.uhr, (o.anz ? o.anz + '× ' : '') + o.art].filter(Boolean).join(' · ');
const sitzOrt = () => { const s = Z().seat; if (!s) return null; const fest = Z().pos[s.n]; return fest ? {n:s.n, x:fest[0], y:fest[1]} : s; };

function zeichnen(){
  if (!A.daten || !A.z) return;
  const z = Z(), w = windWahl(), seat = sitzOrt();
  $('#azSchneisen').textContent = z.hideS ? 'Schneisen einblenden' : 'Schneisen ausblenden';
  svg.style.touchAction = mode === 'g' && geoArt === 'schneise' ? 'none' : 'auto';
  let h = `<image href="${esc(A.daten.karte)}" width="1800" height="1020"/>`;
  for (const o of z.geo) {
    const t = o.p, art = ARTEN[o.k];
    if (!t.length || !art || (z.hideS && o.k === 'schneise')) continue;
    const [name, farbe, flaeche] = art;
    if (o.k === 'schneise') { h += t.length > 1 ? linie(t, farbe, 10, 'stroke-linecap="round"') : tupfer(t, 13, farbe); continue; }
    h += flaeche && t.length > 2 ? `<polygon points="${t.join(' ')}" fill="${farbe}" fill-opacity=".35" stroke="${farbe}" stroke-width="4"/>` : linie(t, farbe, flaeche ? 4 : 10, 'opacity=".8"');
    h += tupfer(t, 6, farbe) + txt(t.reduce((a, p) => a + p[0], 0) / t.length, t.reduce((a, p) => a + p[1], 0) / t.length, name, '#111');
  }
  if (seat && w && !flaute(w)) {
    const to = (w.d + 180) % 360, c = halb(w), L = 260, pt = a => (seat.x + L * Math.sin(a * D2R)) + ',' + (seat.y - L * Math.cos(a * D2R));
    h += `<path d="M${seat.x},${seat.y} L${pt(to - c)} A${L},${L} 0 0 1 ${pt(to + c)} Z" fill="rgba(220,60,30,.25)" stroke="#b5321c" stroke-width="2" stroke-dasharray="10 8"/>`;
  }
  for (const s of sitze()) {
    if (s.aus) { h += `<circle cx="${s.x}" cy="${s.y}" r="12" fill="#bbb" stroke="#666" stroke-width="3"/>` + txt(s.x, s.y + 38, s.n, '#666'); continue; }
    h += `<circle cx="${s.x}" cy="${s.y}" r="${sel === s.n ? 30 : 17}" fill="${sel === s.n ? 'rgba(255,179,0,.8)' : 'rgba(255,230,0,.75)'}" stroke="#14501b" stroke-width="3"/>` + txt(s.x, s.y + 38, s.n, '#14501b');
  }
  for (const t of z.ways) if (t.length) h += linie(t, '#6a1b9a', 9, 'opacity=".75"') + tupfer(t, 8, '#6a1b9a');
  z.tr.forEach((t, n) => {
    if (!t.length) return;
    if (t.length > 1) h += linie(t, '#8a4b08', 7, 'stroke-dasharray="16 9"');
    h += pfeile(t, '#8a4b08') + tupfer([t[0]], 14, '#8a4b08') + txt(t[0][0], t[0][1] - 20, 'Zug ' + (n + 1), '#8a4b08', 26);
  });
  if (seat) h += `<circle cx="${seat.x}" cy="${seat.y}" r="22" fill="#1f4fd1" stroke="#fff" stroke-width="5"/>`;
  for (const o of z.obs) {
    const t = o.p;
    if (!t.length) continue;
    if (t.length > 1) h += linie(t, '#e0005a', 8);
    h += pfeile(t, '#e0005a') + tupfer([t[0]], 14, '#e0005a') + txt(t[0][0], t[0][1] - 20, beobText(o), '#b00048', 28);
  }
  for (const p of z.notes) h += tupfer([[p.x, p.y]], 10, '#111') + txt(p.x, p.y - 16, p.t, '#111', 26, '#ffe77a');
  if (w) h += `<g transform="translate(1700,110)"><circle r="80" fill="#fff" opacity=".9"/><text y="-52" font-size="24" text-anchor="middle">N</text><path d="M0,-45 L18,0 L6,0 L6,45 L-6,45 L-6,0 L-18,0Z" fill="#b5321c" transform="rotate(${(w.d + 180) % 360})"/><text y="72" font-size="22" text-anchor="middle">Wind</text></g>`;
  svg.innerHTML = h;
  bericht(w, seat);
}

function bericht(w, seat){
  const z = Z(), t = zeitpunkt(), c = centerLL(), s = sunTimes(t, c.lat, c.lng), L = [];
  $('#azWetter').textContent = `Sonne ${uhr(s.rise)}–${uhr(s.set)} · Dämmerung ${uhr(s.dawn)} / ${uhr(s.dusk)}`;
  if (!w) L.push('<p><b>Wind:</b> keine Vorhersage geladen. Geruch wird nicht geprüft.</p>');
  else if (w.hand) L.push(`<p><b>Wind:</b> aus ${dirName(w.d)} (deine Angabe).</p>`);
  else L.push(`<p><b>Wind:</b> aus ${dirName(w.d)} · ${Math.round(w.s)} km/h, Böen ${Math.round(w.g)} km/h.${flaute(w) ? ' Flaute: keine feste Richtung.' : ''}</p>`);
  if (!isNaN(s.set) && (t >= +s.set + 90 * 60e3 || t <= +s.rise - 90 * 60e3)) L.push('<p><b>Nachtzeit:</b> Reh- und Damwild dürfen nicht erlegt werden.</p>');
  const richtung = w && !flaute(w);
  if (!seat) L.push('<p>Tippe einen Sitz an.</p>');
  const zuege = z.tr.filter(x => x.length);
  if (seat && richtung) {
    zuege.forEach((x, i) => L.push(`<p><b>Zug ${i + 1} von ${esc(seat.n)} aus:</b> ${imWind(seat, x, w) ? 'liegt in deiner Windrichtung.' : 'liegt nicht in deiner Windrichtung.'}</p>`));
    z.obs.filter(o => o.p.length).forEach(o => L.push(`<p><b>${esc(beobText(o))}</b>${o.txt ? ' (' + esc(o.txt) + ')' : ''}: ${imWind(seat, o.p, w) ? 'lag (teilweise) in' : 'außerhalb der'} Windrichtung von ${esc(seat.n)}.</p>`));
  }
  z.obs.filter(o => o.p.length && o.w).forEach(o => L.push(`<p class="kmeta">${esc(beobText(o))}: gesehen bei ${esc(RW.wetterText(o.w))}.</p>`));
  L.push('<p class="kmeta">Geruchsfeld zeigt nur die Richtung, keine Reichweite. Die Karte wird als genordet angenommen.</p>');
  $('#azAus').innerHTML = L.join('');
  empfehlung(w);
}

// Beste Stände zum gewählten Zeitpunkt: zuerst die, von denen der Wind nicht zu den gesehenen Zügen zieht, dann die nächsten
function empfehlung(w){
  const z = Z(), linien = [...z.obs.map(o => o.p), ...z.tr].filter(l => l.length), kopf = '<b>Empfehlung ' + (stunde() ? 'für die gewählte Zeit' : 'jetzt') + '</b>';
  const zeige = html => $('#azEmpf').innerHTML = kopf + html;
  if (!linien.length) return zeige('<p>Noch keine Beobachtung eingezeichnet. Nutze „Nachbesprechung“ oder „Rehwild-Zug“.</p>');
  if (!w) return zeige('<p>Keine Windvorhersage. Wähle unten „Wind vor Ort“.</p>');
  if (flaute(w)) return zeige('<p>Flaute: Der Geruch hat keine feste Richtung, darum keine Empfehlung.</p>');
  const alle = linien.flatMap(l => dicht(punkte(l)));
  const frei = sitze().filter(x => !x.aus && !linien.some(l => imWind(x, l, w)))
    .map(x => ({n:x.n, nah:Math.min(...alle.map(p => Math.hypot(p.x - x.x, p.y - x.y)))})).sort((a, b) => a.nah - b.nah).slice(0, 3);
  const sued = w.d > 90 && w.d < 270 ? '<p><b>Achtung:</b> Wind mit Südanteil, laut deiner Wind-Regel ungünstig.</p>' : '';
  zeige((frei.length ? `<p style="font:700 22px/1.2 var(--tf)">Sitz ${frei.map(r => esc(r.n)).join(' · ')}</p>` : '<p>Von jedem Stand zieht der Wind zu einem gesehenen Zug.</p>')
    + sued + `<p class="kmeta">Wind aus ${dirName(w.d)}. Meine Schlussfolgerung aus ${linien.length} eingezeichneten ${linien.length === 1 ? 'Zug' : 'Zügen'}: Von diesen Ständen zieht dein Wind nicht dorthin, sie liegen am nächsten. Ob das Wild wieder kommt und das Schussfeld frei ist, weißt nur du.</p>`);
}

// Wind und Temperatur zum Zeitpunkt jeder Beobachtung (Ort: Reviermitte). Ohne Netz später nachgeholt.
let holtWetter = false;
async function wetterNachholen(){
  if (holtWetter || !A.ok || !A.z || !navigator.onLine || !RW.wetterAn) return;
  holtWetter = true;
  const z = A.z, c = centerLL();
  let neu = false;
  for (const o of z.obs.slice()) {
    if (!o.p.length || o.w != null || !o.d || !o.uhr) continue;
    const ts = new Date(`${o.d}T${o.uhr}`).getTime();
    if (isNaN(ts)) continue;
    const w = await RW.wetterAn([c.lat, c.lng], ts);
    if (A.z !== z) break;
    if (w !== null && z.obs.includes(o)) { o.w = w; neu = true; }
  }
  holtWetter = false;
  if (neu) geaendert();
}

/* ---------- Bedienen ---------- */
const meta = () => ({d:$('#azDatum').value, uhr:$('#azUhr').value, art:$('#azArt').value, anz:$('#azAnz').value.trim(), txt:$('#azTxt').value.trim()});
const jetzt = () => { const d = new Date(); $('#azDatum').value = d.toLocaleDateString('sv-SE'); $('#azUhr').value = uhr(d); $('#azAnz').value = ''; $('#azTxt').value = ''; };
function neueLinie(){
  const z = Z();
  if (mode === 'g') { const o = z.geo[z.geo.length - 1]; if (o) o.done = 1; }
  else if (mode === 'b') { if (z.obs.length && z.obs[z.obs.length - 1].p.length) { jetzt(); z.obs.push({p:[], ...meta()}); } }
  else { const a = mode === 'p' ? z.ways : z.tr; if (!a.length || a[a.length - 1].length) a.push([]); }
}
function waehle(i){
  const [name, m, k] = WERKZEUGE[i];
  mode = m; if (k) geoArt = k; sel = null;
  if (A.z && ['g','w','p','b'].includes(m)) { if (m === 'b') jetzt(); neueLinie(); }
  [...$('#azPal').children].forEach((c, n) => c.classList.toggle('on', n === i));
  $('#azNotizBox').hidden = m !== 'n'; $('#azBeob').hidden = m !== 'b'; $('#azNeu').hidden = !['g','w','p','b'].includes(m);
  $('#azHint').textContent = k === 'schneise' ? HILFE.schneise : HILFE[m] || name;
  zeichnen();
}
$('#azPal').innerHTML = WERKZEUGE.map((w, i) => `<button type="button" data-werk="${i}" style="border-color:${w[3]}">${w[0]}</button>`).join('');
function gelaende(){
  [...$('#azPal').children].forEach((c, i) => c.hidden = !edit && !!WERKZEUGE[i][4]);
  $('#azEdit').textContent = edit ? 'Gelände-Knöpfe ausblenden' : 'Gelände bearbeiten';
}
const ort = e => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [Math.round(q.x), Math.round(q.y)]; };
const zugModus = () => mode === 'g' && geoArt === 'schneise';
function geist(b){
  const alt = $('#azGeist'); if (alt) alt.remove();
  if (b) svg.insertAdjacentHTML('beforeend', `<line id="azGeist" x1="${ziehen[0]}" y1="${ziehen[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#e6a800" stroke-width="10" stroke-linecap="round"/>`);
}
svg.addEventListener('pointerdown', e => { if (!zugModus() || !e.isPrimary || e.button > 0) return; e.preventDefault(); ziehen = ort(e); svg.setPointerCapture(e.pointerId); });
svg.addEventListener('pointermove', e => { if (ziehen && e.isPrimary) geist(ort(e)); });
svg.addEventListener('pointercancel', () => { geist(); ziehen = null; });
svg.addEventListener('pointerup', e => {
  if (!ziehen || !e.isPrimary) return;
  const a = ziehen, b = ort(e); geist(); ziehen = null;
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 20) { $('#azHint').textContent = 'Drücken, halten, ziehen und am Ende loslassen.'; return; }
  merkeSchritt(); Z().hideS = false; Z().geo.push({k:'schneise', p:[a, b], done:1}); geaendert();
});
// Abstand eines Punkts zu Linie oder Fläche (für „Löschen“)
function naehe(p, t, flaeche){
  let m = 1e9;
  t.forEach((a, i) => {
    m = Math.min(m, Math.hypot(a[0] - p[0], a[1] - p[1]));
    const b = t[i + 1] || (flaeche && t.length > 2 ? t[0] : null);
    if (!b) return;
    const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    m = Math.min(m, Math.hypot(a[0] + k * dx - p[0], a[1] + k * dy - p[1]));
  });
  return m;
}
function loeschen(p){
  const z = Z(), c = [];
  if (edit) {
    z.geo.forEach((o, i) => { if (!(z.hideS && o.k === 'schneise')) c.push([naehe(p, o.p, ARTEN[o.k][2]), 'geo', i, ARTEN[o.k][0]]); });
    z.ways.forEach((t, i) => c.push([naehe(p, t), 'ways', i, 'Weg']));
    z.notes.forEach((o, i) => c.push([naehe(p, [[o.x, o.y]]), 'notes', i, 'Notiz']));
  }
  z.tr.forEach((t, i) => c.push([naehe(p, t), 'tr', i, 'Rehwild-Zug']));
  z.obs.forEach((o, i) => c.push([naehe(p, o.p), 'obs', i, 'Beobachtung']));
  const h = c.sort((a, b) => a[0] - b[0])[0];
  if (!h || h[0] > 45) { $('#azHint').textContent = 'Dort ist nichts Gezeichnetes. Näher auf die Linie tippen.'; return; }
  if (!confirm(h[3] + ' löschen?')) return;
  merkeSchritt(); z[h[1]].splice(h[2], 1); geaendert();
}
svg.addEventListener('click', e => {
  if (zugModus() || !A.z) return;
  const z = Z(), p = ort(e), [x, y] = p;
  const beim = r => sitze().map(s => [Math.hypot(s.x - x, s.y - y), s]).filter(a => a[0] <= r).sort((a, b) => a[0] - b[0]).map(a => a[1])[0];
  if (mode === 'x') return loeschen(p);
  if (mode === 'm') {
    if (!sel) { const s = beim(60); if (!s) return; sel = s.n; $('#azHint').textContent = `Stand ${s.n} gewählt, jetzt an die richtige Stelle tippen.`; return zeichnen(); }
    merkeSchritt(); z.pos[sel] = p; sel = null; return geaendert();
  }
  if (mode === 'n') { const t = $('#azNotiz').value.trim(); if (!t) { $('#azHint').textContent = 'Bitte zuerst den Text eintragen.'; return; } merkeSchritt(); z.notes.push({x, y, t}); return geaendert(); }
  merkeSchritt();
  if (mode === 's') { const s = beim(34); z.seat = s ? {n:s.n, x:s.x, y:s.y} : {n:'freier Platz', x, y}; }
  else if (mode === 'g') { let o = z.geo[z.geo.length - 1]; if (!o || o.done || o.k !== geoArt) z.geo.push(o = {k:geoArt, p:[]}); o.p.push(p); }
  else if (mode === 'b') { if (!z.obs.length) z.obs.push({p:[], ...meta()}); const o = z.obs[z.obs.length - 1]; if (!o.p.length) Object.assign(o, meta()); o.p.push(p); clearTimeout(wetterNachholen.t); wetterNachholen.t = setTimeout(wetterNachholen, 4000); }
  else { const a = mode === 'p' ? z.ways : z.tr; if (!a.length) a.push([]); a[a.length - 1].push(p); }
  geaendert();
});

/* ---------- Texte ---------- */
function texte(){
  const d = A.daten || {}, heute = new Date().toLocaleDateString('sv-SE').slice(5);
  const gilt = h => h.von && (h.von <= h.bis ? heute >= h.von && heute <= h.bis : heute >= h.von || heute <= h.bis);
  $('#azHinweise').innerHTML = (d.hinweise || []).map(g => `<h3>${esc(g.titel)}</h3>` + g.punkte.map(h =>
    `<div class="az-karte${gilt(h) ? ' jetzt' : ''}">${h.kopf ? `<b>${esc(h.kopf)}${gilt(h) ? ' · jetzt' : ''}</b>` : ''}${md(h.text)}</div>`).join('')).join('');
  $('#azBerichte').innerHTML = (d.berichte || []).map(b => `<details class="az-karte"><summary>${esc(b.titel)}</summary>${md(b.md)}</details>`).join('');
}

/* ---------- Anzeigen ---------- */
function reiter(name){
  A.tab = name; merken();
  const leer = !A.daten;
  box.querySelectorAll('[data-tab]').forEach(b => { b.classList.toggle('on', b.dataset.tab === name); b.setAttribute('aria-selected', b.dataset.tab === name); });
  $('#azLeer').hidden = !leer; $('#azKarte').hidden = leer || name !== 'karte'; $('#azHinweise').hidden = leer || name !== 'hinweise'; $('#azBerichte').hidden = leer || name !== 'berichte';
  if (!leer && name === 'karte') { zeitListe(); zeichnen(); }
}
function breite(){ svg.style.width = zoom * 100 + '%'; }
function anzeigen(){ texte(); gelaende(); reiter(A.tab); }
box.addEventListener('click', e => {
  const k = s => e.target.closest(s);
  if (e.target === box || k('[data-zu]')) box.hidden = true;
  else if (k('[data-tab]')) reiter(k('[data-tab]').dataset.tab);
  else if (k('[data-import]')) $('#azDatei').click();
  else if (k('[data-werk]')) waehle(+k('[data-werk]').dataset.werk);
  else if (k('[data-zoom]')) { zoom = Math.min(4, Math.max(1, zoom * +k('[data-zoom]').dataset.zoom)); breite(); }
});
$('#azNeu').onclick = () => { merkeSchritt(); neueLinie(); geaendert(); };
$('#azEdit').onclick = () => { edit = !edit; gelaende(); if (!edit) waehle(0); };
$('#azSchneisen').onclick = () => { Z().hideS = !Z().hideS; geaendert(); };
$('#azUndo').onclick = () => { const v = verlauf.pop(); if (v) { A.z = JSON.parse(v); geaendert(); } };
$('#azLeeren').onclick = () => {
  if (!confirm('Sitzwahl, Rehwild-Züge und alle Beobachtungen leeren?')) return;
  merkeSchritt(); Object.assign(Z(), {seat:null, tr:[], obs:[]}); geaendert();
};
$('#azZeit').onchange = $('#azWind').onchange = zeichnen;
for (const id of ['azDatum', 'azUhr', 'azArt', 'azAnz', 'azTxt']) $('#' + id).onchange = () => {
  const o = Z().obs[Z().obs.length - 1];
  if (o && o.p.length) { merkeSchritt(); Object.assign(o, meta()); geaendert(); }
};

/* ---------- Laden, Speichern, Datei ---------- */
async function hochladen(){
  if (!sb || !A.ok || !A.user || !A.offen || !navigator.onLine) return;
  const stand = A.geaendert, id = A.user;
  const {error} = await sb.from('ansitzkarte').update({zeichnungen:A.z, updated_at:new Date(stand).toISOString()}).eq('user_id', id);
  if (A.user !== id) return;
  if (error) { console.warn('Ansitzkarte', error); return; }   // bleibt vorgemerkt
  if (A.geaendert === stand) { A.offen = false; merken(); }
}
async function laden(){
  if (!sb || !A.ok || !A.user || !navigator.onLine) return;
  const id = A.user;
  await hochladen();
  const kopf = await sb.from('ansitzkarte').select('updated_at').maybeSingle();
  if (kopf.error || !kopf.data || A.user !== id || A.offen) return;
  const neu = Date.parse(kopf.data.updated_at);
  if (A.daten && neu === A.geaendert) return wetterNachholen();
  const voll = await sb.from('ansitzkarte').select('daten,zeichnungen').maybeSingle();
  if (voll.error || !voll.data || A.user !== id || A.offen) return;
  A.daten = voll.data.daten; A.z = voll.data.zeichnungen; A.geaendert = neu; verlauf = []; merken();
  wetterNachholen();
  if (!box.hidden) anzeigen();
}
$('#azDatei').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f || !A.ok) return;
  let j;
  try { j = JSON.parse(await f.text()); } catch(x) { j = null; }
  const d = j && j.daten, z = j && j.zeichnungen;
  if (!d || !String(d.karte).startsWith('data:image/') || !z || !z.pos || !['geo','ways','tr','obs','notes'].every(k => Array.isArray(z[k])))
    return toast('Das ist nicht die Ansitz-Datei.');
  if (A.daten && !confirm('Die Datei ersetzt deine Karte und alle Zeichnungen. Fortfahren?')) return;
  if (!navigator.onLine) return toast('Zum Laden der Datei brauchst du Internet.');
  const zeit = Date.now();
  const {error} = await sb.from('ansitzkarte').upsert({user_id:A.user, daten:d, zeichnungen:z, updated_at:new Date(zeit).toISOString()});
  if (error) { console.warn('Ansitzkarte', error); return toast('Speichern fehlgeschlagen.'); }
  A.daten = d; A.z = z; A.geaendert = zeit; A.offen = false; verlauf = []; merken(); anzeigen(); toast('Geladen.');
};

/* ---------- Menü und Konto: nur Freigeschaltete ---------- */
$('#bPlan').insertAdjacentHTML('afterend', '<button id="bAnsitz" role="menuitem" hidden>Meine Ansitzplanung <small>privat</small></button>');
const gate = () => { $('#bAnsitz').hidden = !A.ok; if (!A.ok) box.hidden = true; };
$('#bAnsitz').onclick = () => {
  if (!A.ok) return;
  RW.showMenu(false); box.hidden = false; box.querySelector('.sh').scrollTop = 0;
  anzeigen(); waehle(0); laden();
};
async function zugang(){
  if (!sb || !A.user || !navigator.onLine) return;
  const id = A.user, a = await sb.from('ansitzkarte_zugang').select('user_id').eq('user_id', id).maybeSingle();
  if (a.error || A.user !== id) return;      // offline oder Fehler: letzter bekannter Stand
  if (a.data) { A.ok = true; merken(); gate(); laden(); }
  else { A = Object.assign(LEER(), {user:id}); merken(); gate(); }
}
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (ev === 'SIGNED_OUT' || (id && id !== A.user)) { A = LEER(); A.user = id; verlauf = []; svg.innerHTML = ''; $('#azHinweise').innerHTML = $('#azBerichte').innerHTML = ''; merken(); gate(); }
  if (id) zugang();
}, 0));
addEventListener('online', zugang);
gate();
})();
