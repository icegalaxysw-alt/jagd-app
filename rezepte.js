'use strict';
/* ---------- Rezepte mit Mengenrechner (nur Admin) ----------
   Die Rezepte stehen NICHT im Code (öffentliches Repo), sondern in der Tabelle `rezepte`,
   die nur der Admin lesen darf. Nach dem ersten Laden liegen sie auf dem Gerät. */
(() => {
const {esc, toast} = RW;
const RKEY = 'rezepte.v1';
const ARTWORT = {Reh:'Rehfleisch', Hirsch:'Hirschfleisch', Wildschwein:'Wildschweinfleisch'};
const leer = () => ({user:null, admin:false, daten:null, wahl:{}});
let D = leer();
try { D = Object.assign(D, JSON.parse(localStorage.getItem(RKEY))); } catch(e) {}
const merken = () => { try { localStorage.setItem(RKEY, JSON.stringify(D)); } catch(e) { toast('Nicht speicherbar, Speicher voll.'); } };

const zahl = (n, d) => n.toLocaleString('de-DE', {maximumFractionDigits:d});
const spanne = (v, k, f) => Array.isArray(v) ? f(v[0] * k) + '–' + f(v[1] * k) : f(v * k);
const gramm = g => g >= 1000 ? zahl(g / 1000, 3) + ' kg' : zahl(g, g < 1 ? 2 : g < 10 ? 1 : 0) + ' g';
function menge(it, k){
  if (it.text !== undefined) return null;
  if (it.g !== undefined) return spanne(it.g, k, gramm);
  if (it.ml !== undefined) { const ml = it.ml * k; return ml >= 1000 ? zahl(ml / 1000, 2) + ' l' : zahl(ml, 0) + ' ml'; }
  if (it.n !== undefined) return spanne(it.n, k, x => zahl(x, 1)) + (it.e ? ' ' + it.e : '');
  return '';
}

document.body.insertAdjacentHTML('beforeend', `<div id="rez" class="ov" hidden>
  <div class="sh">
    <div class="sh-head"><h2>Rezepte</h2><button class="x" type="button" data-close aria-label="Schließen">×</button></div>
    <div id="rzListe">
      <label class="kfld">Rezept suchen<input id="rzSuche" type="search" autocomplete="off"></label>
      <div id="rzTreffer"></div>
    </div>
    <div id="rzBlatt" hidden></div>
  </div>
</div>`);
const box = $('#rez');
const rezept = () => D.daten && D.daten.rezepte.find(r => r.id === offen);
let offen = '';                   // geöffnetes Rezept, '' = Liste

const quelle = r => r.quelle || `${r.kat}, S. ${r.seite}`;

function liste(){
  offen = '';
  $('#rzBlatt').hidden = true; $('#rzListe').hidden = false;
  const ziel = $('#rzTreffer');
  if (!D.daten) { ziel.innerHTML = '<p class="kmeta">Noch nicht geladen. Beim ersten Öffnen ist Netz nötig.</p>'; return; }
  const f = $('#rzSuche').value.trim().toLowerCase();
  const html = D.daten.kategorien.map(k => {
    const l = D.daten.rezepte.filter(r => r.kat === k && (r.name + ' ' + (r.sub || '')).toLowerCase().includes(f)).sort((a, b) => (a.seite || 0) - (b.seite || 0));
    if (!l.length) return '';
    return `<details ${f ? 'open' : ''}><summary>${esc(k)} (${l.length})</summary>${l.map(r =>
      `<button type="button" class="rz-eintrag" data-id="${esc(r.id)}">${esc(r.name)}${r.sub ? ' ' + esc(r.sub) : ''}<small>${esc([r.seite ? 'S. ' + r.seite : '', r.meta].filter(Boolean).join(' · '))}</small></button>`).join('')}</details>`;
  }).join('');
  ziel.innerHTML = html || '<p class="kmeta">Kein Rezept gefunden.</p>';
}

// Womit gerechnet wird: Summe aller Wild-Zutaten, bei "wahl" zusätzlich jede einzeln
function optionen(r){
  const wild = r.gruppen.flatMap(g => g.items).filter(it => it.w);
  const o = [{key:'sum', label:r.ein || 'Wildfleisch', g:wild.reduce((s, it) => s + it.g, 0)}];
  if (r.wahl) wild.forEach((it, i) => o.push({key:'i' + i, label:it.name, g:it.g}));
  return o;
}

function blatt(id){
  offen = id;
  const r = rezept();
  if (!r) return liste();
  const w = D.wahl[id] || {}, o = optionen(r);
  $('#rzListe').hidden = true; $('#rzBlatt').hidden = false;
  $('#rzBlatt').innerHTML = `<button type="button" class="kgo alt" id="rzZurueck">‹ Alle Rezepte</button>
    <h3 class="rz-name">${esc(r.name)}</h3>
    ${r.sub ? `<div>${esc(r.sub)}</div>` : ''}${r.meta ? `<div class="kmeta">${esc(r.meta)}</div>` : ''}
    <div class="klbl">Wildart</div><div class="chips" id="rzArten"></div>
    ${o.length > 1 ? `<label class="kfld">Gerechnet nach<select id="rzOpt">${o.map(x => `<option value="${x.key}" ${x.key === w.opt ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>` : ''}
    <label class="kfld"><span id="rzWas"></span><input id="rzKg" inputmode="decimal" autocomplete="off" value="${esc(w.kg || zahl(o[0].g / 1000, 3))}"></label>
    <div class="kmeta" id="rzSumme" aria-live="polite"></div>
    <button type="button" class="kgo" id="rzPdf">Als PDF teilen</button>
    <div id="rzGruppen"></div>
    ${r.box ? `<div class="rz-info"><b>${esc(r.box.t)}</b> ${esc(r.box.text)}</div>` : ''}
    <div class="klbl">Außerdem</div><ul>${r.ausserdem.map(a => `<li>${esc(a)}</li>`).join('')}</ul>
    <div class="klbl">Zubereitung</div><ol>${r.schritte.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
    ${(r.nachtrag || []).map(p => `<p>${esc(p)}</p>`).join('')}
    <div class="kmeta">Quelle: ${esc(quelle(r))}</div>`;
  rechnen();
  box.querySelector('.sh').scrollTop = 0;
}

// Alle gerechneten Angaben für das offene Rezept: Grundlage für Anzeige und PDF
function stand(r){
  const w = D.wahl[r.id] || {};
  const art = r.arten.includes(w.art) ? w.art : r.arten[0];
  const ersetze = s => ARTWORT[art] ? String(s).replace(/Wildfleisch/g, ARTWORT[art]) : s;
  const o = optionen(r), opt = o.find(x => x.key === w.opt) || o[0];
  const kg = parseFloat($('#rzKg').value.replace(',', '.'));
  const ok = isFinite(kg) && kg > 0;
  const f = ok ? kg * 1000 / opt.g : 0, gesamt = r.gesamtKg * f;
  const gruppen = r.gruppen.map(g => ({t:g.t, zeilen:g.items.map(it => {
    const m = menge(it, g.proKg ? gesamt : f);
    return {name:it.w ? ersetze(it.name) : it.name, menge:m === null ? '' : ok ? m : '–',
      notiz:[it.note, it.text, g.proKg && it.text === undefined ? menge(it, 1) + ' je kg' : ''].filter(Boolean).join(' · ')};
  })}));
  return {art, label:ersetze(opt.label), kg, ok, f, gesamt, gruppen};
}

function rechnen(){
  const r = rezept();
  if (!r) return;
  const x = stand(r);
  $('#rzArten').innerHTML = r.arten.map(a => `<button type="button" data-art="${esc(a)}" class="${a === x.art ? 'on' : ''}" aria-pressed="${a === x.art}">${esc(a)}</button>`).join('');
  $('#rzWas').textContent = `Wie viel hast du? (${x.label}, kg)`;
  $('#rzSumme').textContent = x.ok ? r.quelle ? `Gesamtmasse: ${zahl(x.gesamt, 3)} kg` : `${r.basis} im Buch · Gewürze gerechnet auf ${zahl(x.gesamt, 3)} kg (Buch ×${zahl(x.f, 2)})` : 'Bitte eine Zahl eingeben, z. B. 8,5';
  $('#rzPdf').disabled = !x.ok;
  $('#rzGruppen').innerHTML = x.gruppen.map(g => `<div class="klbl">${esc(g.t)}</div><table>${g.zeilen.map(z =>
    `<tr><td>${esc(z.name)}${z.notiz ? `<small>${esc(z.notiz)}</small>` : ''}</td><td>${esc(z.menge)}</td></tr>`).join('')}</table>`).join('');
}

/* ---------- PDF mit den gerechneten Mengen teilen oder speichern ---------- */
const stift = document.createElement('canvas').getContext('2d');
const messen = (t, groesse, fett) => { stift.font = `${fett ? 'bold ' : ''}${groesse}px Helvetica, Arial, sans-serif`; return stift.measureText(t).width; };
function pdfBloecke(r){
  const x = stand(r);
  return [{t:'titel', s:r.name + (r.sub ? ' ' + r.sub : '')},
    {t:'text', s:`${x.art} · ${zahl(x.kg, 3)} kg ${x.label} · erstellt am ${new Date().toLocaleDateString('de-DE', {day:'2-digit', month:'2-digit', year:'numeric'})}`},
    {t:'klein', s:[r.meta, `Gewürze gerechnet auf ${zahl(x.gesamt, 3)} kg Gesamtmasse`].filter(Boolean).join(' · ')},
    ...x.gruppen.flatMap(g => [{t:'ueber', s:g.t}, ...g.zeilen.map(z => ({t:'zutat', s:z.name, menge:z.menge, notiz:z.notiz}))]),
    ...(r.box ? [{t:'ueber', s:r.box.t}, {t:'text', s:r.box.text}] : []),
    {t:'ueber', s:'Außerdem'}, ...r.ausserdem.map(a => ({t:'punkt', marke:'•', s:a})),
    {t:'ueber', s:'Zubereitung'}, ...r.schritte.map((s, i) => ({t:'punkt', marke:i + 1 + '.', s})),
    ...(r.nachtrag || []).map(s => ({t:'text', s})),
    {t:'klein', s:'Quelle: ' + quelle(r)}];
}
async function teilen(){
  const r = rezept();
  if (!r || !stand(r).ok) return;
  if (!window.RezeptPdf) return toast('PDF nicht verfügbar, bitte App neu laden.');
  const datei = new File([RezeptPdf.bauen(pdfBloecke(r), messen)],
    `${r.name} ${zahl(stand(r).kg, 3)} kg.pdf`.replace(/[\\/:*?"<>|]/g, '-'), {type:'application/pdf'});
  if (navigator.canShare && navigator.canShare({files:[datei]})) {
    try { await navigator.share({files:[datei]}); return; }
    catch(e) { if (e.name === 'AbortError') return; console.warn('PDF teilen', e); }
  }
  const a = document.createElement('a');     // ohne Teilen-Menü: herunterladen
  a.href = URL.createObjectURL(datei); a.download = datei.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function waehlen(teil){ D.wahl[offen] = {...D.wahl[offen], ...teil}; merken(); rechnen(); }

$('#rzSuche').oninput = liste;
box.addEventListener('click', e => {
  if (e.target === box || e.target.closest('[data-close]')) { box.hidden = true; return; }
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.id) blatt(b.dataset.id);
  else if (b.id === 'rzZurueck') liste();
  else if (b.id === 'rzPdf') teilen();
  else if (b.dataset.art) waehlen({art:b.dataset.art});
});
box.addEventListener('input', e => { if (e.target.id === 'rzKg') waehlen({kg:e.target.value}); });
box.addEventListener('change', e => { if (e.target.id === 'rzOpt') waehlen({opt:e.target.value}); });

async function laden(){
  if (!sb || !D.user || !D.admin || !navigator.onLine) return;
  const user = D.user;
  const {data, error} = await sb.from('rezepte').select('data').eq('id', 'alle').maybeSingle();
  if (D.user !== user) return;
  if (error || !data) { if (error) console.warn('Rezepte', error); return; }
  D.daten = data.data; merken();
  if (!box.hidden && !offen) liste();
}

/* ---------- Menü und Rechte ---------- */
$('#bPlan').insertAdjacentHTML('afterend', '<button id="bRezepte" role="menuitem" hidden>Rezepte <small>Admin</small></button>');
const knopf = $('#bRezepte');
const gate = () => { knopf.hidden = !D.admin; if (!D.admin) box.hidden = true; };
knopf.onclick = () => { if (!D.admin) return; RW.showMenu(false); box.hidden = false; liste(); laden(); };
async function rolle(){
  if (!sb || !D.user || !navigator.onLine) return;
  const id = D.user, me = await sb.from('mitglieder').select('rolle').eq('user_id', id).maybeSingle();
  if (me.error || D.user !== id) return;      // offline oder Fehler: letzter bekannter Stand
  D.admin = !!me.data && me.data.rolle === 'admin';
  if (!D.admin) D.daten = null;
  merken(); gate(); laden();
}
if (sb) sb.auth.onAuthStateChange((ev, s) => setTimeout(() => {
  const id = s ? s.user.id : null;
  if (ev === 'SIGNED_OUT' || (id && id !== D.user)) { D = leer(); D.user = id; merken(); gate(); }
  if (id) rolle();
}, 0));
addEventListener('online', rolle);
gate();
})();
