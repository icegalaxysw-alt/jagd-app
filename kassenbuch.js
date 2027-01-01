'use strict';
/* ---------- Kassenbuch: Kosten und Einnahmen, jeder nur seine eigenen Zeilen (vorerst nur Admin) ---------- */
(() => {
const ARTEN_K = [['reh', 'Reh'], ['sau', 'Schwarzwild'], ['dam', 'Damwild'], ['rot', 'Rotwild'], ['ente', 'Ente'], ['gans', 'Gans']];
const STUECK = ['ente', 'gans'];      // je Stück, alle anderen je kg in Decke oder Schwarte
const KATS = [['erlaubnis', 'Jagderlaubnis'], ['wild', 'Wildbret ans Revier'], ['munition', 'Munition'], ['ausruestung', 'Ausrüstung'], ['hund', 'Hund'], ['schein', 'Versicherung & Jagdschein'], ['sonst', 'Sonstiges']];
const ortVon = e => e.ort || 'allgemein';
let reviere = () => [];             // eigene Reviere, wird unten gefüllt
const ortName = e => (reviere().find(r => r.id === ortVon(e)) || {name:'Allgemein'}).name;
const name = (liste, id) => (liste.find(a => a[0] === id) || [0, id || ''])[1];

/* ---------- Rechnen (auch für kassenbuch-test.js) ---------- */
// "1.892,81" oder "4,5" -> Zahl; alles andere -> NaN
const zahl = s => { s = String(s).trim().replace(/[€\s]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(s) ? +s : NaN; };
const cent = s => Math.round(zahl(s) * 100);
const mengeAus = (art, s) => { const z = zahl(s); return STUECK.includes(art) ? (Number.isInteger(z) ? z : NaN) : Math.round(z * 1000); };   // Stück oder Gramm
const betrag = (art, menge, preis) => Math.round(STUECK.includes(art) ? menge * preis : menge * preis / 1000);
// Jagdjahr 1. April bis 31. März: "2026-03-31" gehört zu 2025
const jagdjahr = d => +d.slice(0, 4) - (d.slice(5) < '04-01' ? 1 : 0);
const jahrText = j => `${j}/${String(j + 1).slice(2)}`;
const euro = c => (c / 100).toLocaleString('de-DE', {minimumFractionDigits:2, maximumFractionDigits:2}) + ' €';
const mengeText = e => !e.art ? '' : STUECK.includes(e.art) ? `${e.menge} Stück` : (e.menge / 1000).toLocaleString('de-DE', {maximumFractionDigits:3}) + ' kg';
const summe = (liste, s) => liste.filter(e => e.s === s).reduce((n, e) => n + e.cent, 0);
// Reingeschossen: wie weit haben die Abschüsse die Jagderlaubnis schon wieder eingeholt?
function guthaben(liste, ids){
  const hier = liste.filter(e => ids.includes(e.ort));
  const erlaubnis = summe(hier.filter(e => e.kat === 'erlaubnis'), 'k'), rein = summe(hier, 'g');
  return {erlaubnis, rein, offen:erlaubnis - rein};
}
const SEITEN = {k:'Kosten', e:'Einnahme', g:'Reingeschossen'};
const tagText = d => d.split('-').reverse().join('.');
const titel = e => e.s === 'k' ? name(KATS, e.kat) + (e.art ? ` · ${name(ARTEN_K, e.art)}` : '') : name(ARTEN_K, e.art);
const details = e => [ortName(e), e.art && (e.menge ? mengeText(e) + (e.preis ? ` × ${euro(e.preis)}` : ' · Preis fehlt') : 'Gewicht fehlt'), e.kaeufer && 'Käufer: ' + e.kaeufer, e.wus && 'Wildursprungsschein ' + e.wus, e.notiz].filter(Boolean).join(' · ');
// Tabelle für Excel: Semikolon, deutsches Komma; Text, der wie eine Formel aussieht, wird entschärft
const zelle = s => { s = String(s ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = liste => ['Datum;Wo;Seite;Bezeichnung;Menge;Preis;Betrag;Käufer;Wildursprungsschein;Notiz',
  ...liste.map(e => [tagText(e.datum), ortName(e), SEITEN[e.s], titel(e), mengeText(e), e.preis ? euro(e.preis) : '', euro(e.cent), e.kaeufer, e.wus, e.notiz].map(zelle).join(';'))].join('\r\n');

if (typeof module !== 'undefined') { module.exports = {ortVon, guthaben, zahl, cent, mengeAus, betrag, jagdjahr, euro, summe, csv}; return; }

const {esc, armButton, toast, newId} = RW;
const KBKEY = 'kassenbuch.v1';
const heute = () => new Date().toLocaleDateString('sv-SE');
const leer = () => ({user:null, admin:false, liste:{}, queue:{}, fotos:{}, weg:[]});
let D = leer();
try { D = Object.assign(D, JSON.parse(localStorage.getItem(KBKEY))); } catch(e) {}
const merken = () => { try { localStorage.setItem(KBKEY, JSON.stringify(D)); return true; } catch(e) { toast('Nicht speicherbar, Speicher voll.'); return false; } };
function ablegen(e){
  e.upd = Math.max(Date.now(), (e.upd || 0) + 1);
  D.liste[e.id] = e; D.queue[e.id] = 1;
  return merken();
}
const eintraege = () => Object.values(D.liste).filter(e => !e.deleted && (e.s === 'k' || e.s === 'e' || e.s === 'g'));
reviere = () => Object.values(D.liste).filter(e => !e.deleted && e.s === 'r').sort((a, b) => a.name.localeCompare(b.name, 'de'));
const orte = () => [...reviere().map(r => [r.id, esc(r.name)]), ['allgemein', 'Allgemein']];
const knoepfe = (werte, an) => werte.map(a => `<button type="button" data-v="${a[0]}" class="${an === a[0] ? 'on' : ''}" aria-pressed="${an === a[0]}">${a[1]}</button>`).join('');

/* ---------- Anzeige ---------- */
const box = $('#kasse');
let ortFilter = '';                // '' = alle
let seite = 'k', jahr = jagdjahr(heute()), form = null;   // form: {id, kat, art, upd, foto, neuFoto}
const imJahr = () => eintraege().filter(e => jagdjahr(e.datum) === jahr && (!ortFilter || ortVon(e) === ortFilter)).sort((a, b) => b.datum.localeCompare(a.datum) || b.upd - a.upd);

function liste(){
  const jahre = [...new Set([jagdjahr(heute()), ...eintraege().map(e => jagdjahr(e.datum))])].sort((a, b) => b - a);
  if (!jahre.includes(jahr)) jahr = jahre[0];
  $('#kbJahr').innerHTML = knoepfe(jahre.map(j => [String(j), 'Jagdjahr ' + jahrText(j)]), String(jahr));
  const gut = reviere().filter(r => r.guthaben).map(r => r.id);
  if (seite === 'g' && !gut.length) seite = 'k';
  $('#kbSeite').innerHTML = knoepfe([['k', 'Kosten'], ['e', 'Einnahmen'], ...(gut.length ? [['g', 'Guthaben']] : [])], seite);
  $('#kbOrtFilter').innerHTML = knoepfe([['', 'Alle'], ...orte()], ortFilter);
  const alle = imJahr(), k = summe(alle, 'k'), e = summe(alle, 'e');
  $('#kbSumme').textContent = euro(seite === 'k' ? k : e);
  $('#kbStand').textContent = `Einnahmen ${euro(e)} − Kosten ${euro(k)} = ${euro(e - k)}`;
  let meine = alle.filter(x => x.s === seite);
  if (seite === 'g') {
    const ids = gut.includes(ortFilter) ? [ortFilter] : gut, g = guthaben(alle, ids);
    meine = meine.filter(x => ids.includes(x.ort));
    $('#kbSumme').textContent = euro(Math.abs(g.offen)) + (g.offen > 0 ? ' noch offen' : ' im Plus');
    $('#kbStand').textContent = `Erlaubnis ${euro(g.erlaubnis)} − reingeschossen ${euro(g.rein)}`;
  }
  const l = $('#kbListe'); l.textContent = '';
  if (!meine.length) l.innerHTML = '<p class="kmeta">Noch kein Eintrag.</p>';
  for (const x of meine) {
    const el = document.createElement('div'); el.className = 'kitem';
    el.innerHTML = `<div class="i"><b>${esc(titel(x))} · ${euro(x.cent)}</b>${tagText(x.datum)}${details(x) ? ' · ' + esc(details(x)) : ''}<div class="acts"></div></div>`;
    const acts = el.querySelector('.acts');
    const taste = (text, klasse) => { const b = document.createElement('button'); b.type = 'button'; b.className = klasse; b.textContent = text; acts.append(b); return b; };
    taste('Ändern', 'mwweg').onclick = () => oeffnen(x);
    if (x.foto) taste('Beleg', 'mwweg').onclick = () => beleg(x, el);
    armButton(taste('Löschen', 'mwweg'), 'Wirklich löschen?', () => {
      if (x.foto) D.weg.push(x.id);
      delete D.fotos[x.id];
      ablegen({id:x.id, datum:x.datum, upd:x.upd, deleted:true}); liste(); abgleich();
    });
    l.append(el);
  }
  const n = Object.keys(D.queue).length;
  $('#kbWarten').textContent = n ? `${n} noch nicht in der Cloud.` : '';
}

async function beleg(x, el){
  const da = el.querySelector('img.kbbeleg');
  if (da) return da.remove();
  let url = D.fotos[x.id];
  if (!url) {
    if (!sb || !navigator.onLine) return toast('Das Foto braucht Netz.');
    const {data, error} = await sb.storage.from('belege').createSignedUrl(`${D.user}/${x.id}.jpg`, 300);
    if (error) return toast('Foto nicht gefunden.');
    url = data.signedUrl;
  }
  const img = document.createElement('img'); img.className = 'kbbeleg'; img.alt = 'Beleg'; img.src = url;
  el.querySelector('.i').append(img);
}

/* ---------- Eintragen ---------- */
const istWild = () => seite !== 'k' || form.kat === 'wild';
function felder(){
  $('#kbOrt').innerHTML = knoepfe(seite === 'g' ? reviere().filter(r => r.guthaben).map(r => [r.id, esc(r.name)]) : orte(), form.ort);
  $('#kbKatFeld').hidden = seite !== 'k';
  $('#kbKat').innerHTML = knoepfe(KATS, form.kat);
  $('#kbWild').hidden = !istWild();
  $('#kbArt').innerHTML = knoepfe(ARTEN_K, form.art);
  const stk = STUECK.includes(form.art);
  $('#kbMengeText').textContent = stk ? 'Anzahl (Stück)' : 'Gewicht in kg (in Decke oder Schwarte)';
  $('#kbPreisText').textContent = stk ? 'Preis je Stück in €' : 'Preis je kg in €';
  $('#kbKaeuferFeld').hidden = seite !== 'e';
  $('#kbWusFeld').hidden = !(seite === 'e' && form.art === 'sau');
}
const alsText = (c, stellen = 2) => (c / 100).toFixed(stellen).replace('.', ',');
// Preis vorschlagen: Kosten aus der Preisliste, Einnahmen vom letzten Verkauf derselben Wildart
function preisVorschlag(){
  const p = seite !== 'e' ? ((reviere().find(r => r.id === form.ort) || {}).preise || {})[form.art]
    : eintraege().filter(e => e.s === 'e' && e.art === form.art).sort((a, b) => b.datum.localeCompare(a.datum) || b.upd - a.upd).map(e => e.preis)[0];
  $('#kbPreis').value = p ? alsText(p) : '';
}
function rechnen(){
  if (!istWild() || !form.art) return;
  const m = mengeAus(form.art, $('#kbMenge').value), p = cent($('#kbPreis').value);
  if (m > 0 && p > 0) $('#kbBetrag').value = alsText(betrag(form.art, m, p));
}
function oeffnen(x){
  seite = x ? x.s : seite;
  form = {ort:x ? ortVon(x) : ortFilter || null, id:x ? x.id : null, kat:x ? x.kat : null, art:x ? x.art : null, upd:x ? x.upd : 0, foto:!!(x && x.foto), neuFoto:null};
  $('#kbForm').hidden = false; $('#kbNeu').hidden = true;
  $('#kbTitel').textContent = (x ? 'Ändern: ' : 'Neu: ') + SEITEN[seite];
  $('#kbDatum').value = x ? x.datum : heute();
  $('#kbMenge').value = x && x.art ? (STUECK.includes(x.art) ? String(x.menge) : String(x.menge / 1000).replace('.', ',')) : '';
  $('#kbPreis').value = x && x.preis ? alsText(x.preis) : '';
  $('#kbBetrag').value = x ? alsText(x.cent) : '';
  $('#kbKaeufer').value = (x && x.kaeufer) || '';
  $('#kbWus').value = (x && x.wus) || '';
  $('#kbNotiz').value = (x && x.notiz) || '';
  $('#kbFoto').value = ''; $('#kbFotoStand').textContent = form.foto ? 'Foto vorhanden. Ein neues ersetzt es.' : '';
  if (seite === 'g' && !form.ort) form.ort = (reviere().find(r => r.guthaben) || {}).id || null;
  felder();
  $('#kbForm').scrollIntoView({block:'nearest'});
}
function schliessen(){ form = null; $('#kbForm').hidden = true; $('#kbNeu').hidden = false; }

// Foto verkleinern, damit es wenig Platz braucht
function verkleinern(datei){
  return new Promise((ok, nein) => {
    const url = URL.createObjectURL(datei), img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => { URL.revokeObjectURL(url); nein(new Error('Bild nicht lesbar')); };
    img.src = url;
  });
}
$('#kbFoto').onchange = async () => {
  const datei = $('#kbFoto').files[0], f = form;
  if (!datei || !f) return;
  try { f.neuFoto = await verkleinern(datei); $('#kbFotoStand').textContent = 'Foto wird mitgespeichert.'; }
  catch(e) { toast('Das Foto kann nicht gelesen werden.'); }
};

function speichern(){
  const datum = $('#kbDatum').value;
  if (!datum) return toast('Bitte das Datum eintragen.');
  if (seite === 'k' && !form.kat) return toast('Bitte eine Kategorie antippen.');
  if (!form.ort) return toast('Bitte antippen, wo: Revier oder Allgemein.');
  const e = {id:form.id || newId(), s:seite, datum, ort:form.ort, upd:form.upd, notiz:$('#kbNotiz').value.trim(), foto:form.foto || !!form.neuFoto};
  if (seite === 'k') e.kat = form.kat;
  if (istWild()) {
    if (!form.art) return toast('Bitte die Wildart antippen.');
    e.art = form.art; e.menge = mengeAus(form.art, $('#kbMenge').value); e.preis = cent($('#kbPreis').value);
    if (!(e.menge > 0)) return toast(STUECK.includes(form.art) ? 'Bitte die Anzahl eintragen.' : 'Bitte die kg eintragen.');
    if (!(e.preis >= 0)) return toast('Bitte den Preis eintragen.');
  }
  e.cent = cent($('#kbBetrag').value);
  if (!(e.cent >= 0 && e.cent <= 1e9)) return toast('Bitte den Betrag eintragen.');
  if (seite === 'e') { e.kaeufer = $('#kbKaeufer').value.trim(); if (form.art === 'sau') e.wus = $('#kbWus').value.trim(); }
  if (form.neuFoto) D.fotos[e.id] = form.neuFoto;
  if (!ablegen(e)) { delete D.fotos[e.id]; return; }
  jahr = jagdjahr(datum);
  if (ortFilter && ortFilter !== e.ort) ortFilter = e.ort;
  toast('Gespeichert.'); schliessen(); liste(); abgleich();
}

/* ---------- Eigene Reviere, jedes mit seiner Preisliste (was ans Revier zu zahlen ist) ---------- */
// Getippt, aber noch nicht gespeichert? Dann darf der Neuaufbau (z. B. nach dem Abgleich) die Liste nicht ersetzen.
const ungespeichert = d => [...d.querySelectorAll('input')].some(i => i.value !== i.defaultValue || i.checked !== i.defaultChecked);
function reviereZeigen(){
  const alt = new Map([...$('#kbReviere').children].map(d => [d.dataset.id, d]));
  const offenIds = [...$('#kbReviere').querySelectorAll('details[open]')].map(d => d.dataset.id);
  $('#kbReviere').innerHTML = reviere().map(r => `<details data-id="${esc(r.id)}"${offenIds.includes(r.id) ? ' open' : ''}><summary>Preisliste ${esc(r.name)}</summary>
    ${ARTEN_K.map(a => `<label class="kfld">${a[1]} je ${STUECK.includes(a[0]) ? 'Stück' : 'kg'} in €<input data-art="${a[0]}" inputmode="decimal" autocomplete="off" value="${r.preise && r.preise[a[0]] ? alsText(r.preise[a[0]]) : ''}"></label>`).join('')}
    <label class="jchk" style="margin-top:12px"><input type="checkbox" class="kbGut"${r.guthaben ? ' checked' : ''}> Abschüsse zählen als reingeschossen</label>
    <label class="kfld">Name des Reviers<input class="kbName" autocomplete="off" maxlength="40" value="${esc(r.name)}"></label>
    <button class="kgo alt" type="button" data-tun="speichern">Speichern</button>
    <button class="kgo alt" type="button" data-tun="weg">Revier entfernen</button>
  </details>`).join('');
  for (const d of [...$('#kbReviere').children]) { const a = alt.get(d.dataset.id); if (a && ungespeichert(a)) d.replaceWith(a); }
}
const nameFrei = (n, id) => !reviere().some(r => r.id !== id && r.name.toLowerCase() === n.toLowerCase()) && !['alle', 'allgemein'].includes(n.toLowerCase());
function revierNeu(){
  const n = $('#kbRevierName').value.trim();
  if (!n) return toast('Bitte den Namen vom Revier eintragen.');
  if (!nameFrei(n)) return toast('Diesen Namen gibt es schon.');
  if (!ablegen({id:newId(), s:'r', name:n, preise:{}, upd:0})) return;
  $('#kbRevierName').value = ''; toast('Revier angelegt.'); reviereZeigen(); liste(); abgleich();
}
function revierKnopf(b){
  const feld = b.closest('details'), r = D.liste[feld.dataset.id];
  if (!r || r.deleted) return;
  if (b.dataset.tun === 'weg') {
    if (eintraege().some(e => e.ort === r.id)) return toast('Dazu gibt es noch Einträge. Erst diese ändern oder löschen.');
    if (!confirm(`${r.name} mit Preisliste entfernen?`)) return;
    if (ortFilter === r.id) ortFilter = '';
    ablegen({id:r.id, upd:r.upd, deleted:true});
  } else {
    const n = feld.querySelector('.kbName').value.trim(), preise = {};
    if (!n || !nameFrei(n, r.id)) return toast(n ? 'Diesen Namen gibt es schon.' : 'Bitte den Namen vom Revier eintragen.');
    for (const i of feld.querySelectorAll('[data-art]')) {
      if (!i.value.trim()) continue;
      const c = cent(i.value);
      if (!(c > 0 && c <= 1e7)) return toast(`Preis bei ${name(ARTEN_K, i.dataset.art)} stimmt nicht.`);
      preise[i.dataset.art] = c;
    }
    const neu = {...r, name:n, preise, guthaben:feld.querySelector('.kbGut').checked};
    if (!ablegen(neu)) return;
    nachziehen(neu);
    feld.remove();   // wird gleich frisch und zugeklappt neu aufgebaut
    toast('Gespeichert.');
  }
  reviereZeigen(); liste(); abgleich();
}

/* ---------- Übernahme aus dem Abschuss ---------- */
const AUS_STRECKE = {reh:'reh', rot:'rot', dam:'dam', schwarz:'sau', ente:'ente', gans:'gans'};
const autoId = killId => 'ab-' + killId;
const autoEintrag = killId => { const e = D.liste[autoId(killId)]; return e && !e.deleted ? e : null; };
// Auswahl im Abschuss-Formular: in welches Revier zählt das Stück?
RW.kasseForm = f => {
  const feld = $('#kKasse');
  feld.hidden = !(D.admin && AUS_STRECKE[f.art] && reviere().length);
  if (f.kasse === undefined) {     // neu: letzte Wahl; bearbeiten: wie bisher eingetragen
    const e = f.id && autoEintrag(f.id);
    f.kasse = e ? e.ort : f.id ? '' : D.letzte || '';
  }
  if (!reviere().some(r => r.id === f.kasse)) f.kasse = '';
  $('#kKasseChips').innerHTML = knoepfe([...reviere().map(r => [r.id, esc(r.name)]), ['', 'nicht']], f.kasse);
  $('#kKasseChips').onclick = ev => { const b = ev.target.closest('button'); if (b) { f.kasse = b.dataset.v; RW.kasseForm(f); } };
};
RW.kasseAbschuss = (k, ort) => {
  if (!D.admin || ort === undefined) return;
  const id = autoId(k.id), alt = D.liste[id], r = reviere().find(x => x.id === ort), art = AUS_STRECKE[k.art];
  D.letzte = ort; merken();
  if (!r || !art) { if (autoEintrag(k.id)) { ablegen({id, datum:alt.datum, upd:alt.upd, deleted:true}); abgleich(); } return; }
  const menge = STUECK.includes(art) ? 1 : Math.round((k.kg || 0) * 1000);
  // ein schon eingetragener Preis bleibt stehen, auch wenn die Preisliste sich ändert
  const preis = alt && !alt.deleted && alt.art === art && alt.ort === ort && alt.preis ? alt.preis : (r.preise || {})[art] || 0;
  ablegen({id, s:r.guthaben ? 'g' : 'k', kat:r.guthaben ? undefined : 'wild', datum:new Date(k.ts).toLocaleDateString('sv-SE'), ort, art, menge, preis,
    cent:betrag(art, menge, preis), notiz:'aus Abschuss', upd:alt ? alt.upd : 0});
  if (!preis) toast('Im Kassenbuch eingetragen. Preis fehlt noch in der Preisliste.', 3500);
  else if (!menge) toast('Im Kassenbuch eingetragen. Gewicht fehlt noch.', 3500);
  abgleich();
};
RW.kasseAbschussWeg = killId => {
  const e = autoEintrag(killId);
  if (e) { ablegen({id:e.id, datum:e.datum, upd:e.upd, deleted:true}); abgleich(); }
};
// Nach dem Speichern eines Reviers: fehlende Preise nachtragen, Seite an "reingeschossen" anpassen
function nachziehen(r){
  for (const e of eintraege().filter(e => e.ort === r.id && e.id.startsWith('ab-'))) {
    const s = r.guthaben ? 'g' : 'k', preis = e.preis || (r.preise || {})[e.art] || 0;
    if (s === e.s && preis === e.preis) continue;
    ablegen({...e, s, kat:s === 'k' ? 'wild' : undefined, preis, cent:betrag(e.art, e.menge, preis)});
  }
}

/* ---------- Export des gewählten Jagdjahrs ---------- */
async function weitergeben(inhalt, dateiname, typ){
  const datei = new File([inhalt], dateiname, {type:typ});
  if (navigator.canShare && navigator.canShare({files:[datei]})) {
    try { await navigator.share({files:[datei]}); return; }
    catch(e) { if (e.name === 'AbortError') return; console.warn('Teilen', e); }
  }
  const a = document.createElement('a');     // ohne Teilen-Menü: herunterladen
  a.href = URL.createObjectURL(datei); a.download = datei.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const stift = document.createElement('canvas').getContext('2d');
const messen = (t, groesse, fett) => { stift.font = `${fett ? 'bold ' : ''}${groesse}px Helvetica, Arial, sans-serif`; return stift.measureText(t).width; };
function pdf(){
  if (!window.RezeptPdf) return toast('PDF nicht verfügbar, bitte App neu laden.');
  const alle = imJahr().reverse(), k = summe(alle, 'k'), e = summe(alle, 'e');
  const teil = (s, ueber) => [{t:'ueber', s:`${ueber}: ${euro(summe(alle, s))}`},
    ...alle.filter(x => x.s === s).map(x => ({t:'text', s:[tagText(x.datum), titel(x), euro(x.cent), details(x)].filter(Boolean).join(' · ')}))];
  weitergeben(RezeptPdf.bauen([{t:'titel', s:'Kassenbuch Jagdjahr ' + jahrText(jahr) + (ortFilter ? ' · ' + ortName({ort:ortFilter}) : '')},
    {t:'text', s:`Einnahmen ${euro(e)} − Kosten ${euro(k)} = ${euro(e - k)}`},
    ...teil('k', 'Kosten'), ...teil('e', 'Einnahmen'), ...(alle.some(x => x.s === 'g') ? teil('g', 'Reingeschossen') : [])], messen), `Kassenbuch ${jahr}-${jahr + 1}.pdf`, 'application/pdf');
}

/* ---------- Bedienung ---------- */
box.addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  const wahl = b.parentElement.id, v = b.dataset.v;
  if (wahl === 'kbSeite') { seite = v; schliessen(); liste(); }
  else if (wahl === 'kbJahr') { jahr = +v; liste(); }
  else if (wahl === 'kbOrtFilter') { ortFilter = v; schliessen(); liste(); }
  else if (wahl === 'kbOrt') { form.ort = v; felder(); if (seite !== 'e' && form.art) { preisVorschlag(); rechnen(); } }
  else if (wahl === 'kbKat') { form.kat = v; if (v !== 'wild') form.art = null; else if (!form.ort) { const mit = reviere().filter(r => Object.keys(r.preise || {}).length); if (mit.length === 1) form.ort = mit[0].id; } felder(); }
  else if (wahl === 'kbArt') { if (v !== form.art) { form.art = v; felder(); preisVorschlag(); rechnen(); } }
  else if (b.id === 'kbNeu') oeffnen(null);
  else if (b.id === 'kbSpeichern') speichern();
  else if (b.id === 'kbAbbrechen') schliessen();
  else if (b.id === 'kbRevierNeu') revierNeu();
  else if (b.dataset.tun) revierKnopf(b);
  else if (b.id === 'kbPdf') pdf();
  else if (b.id === 'kbCsv') weitergeben('\ufeff' + csv(imJahr().reverse()), `Kassenbuch ${jahr}-${jahr + 1}.csv`, 'text/csv');
});
for (const id of ['#kbMenge', '#kbPreis']) $(id).addEventListener('input', rechnen);

/* ---------- Cloud-Abgleich ---------- */
const blob = url => new Blob([Uint8Array.from(atob(url.split(',')[1]), z => z.charCodeAt(0))], {type:'image/jpeg'});
let laeuft = false, nochmal = false;
async function abgleich(){
  if (!sb || !D.user || !D.admin || !navigator.onLine) return;
  if (laeuft) { nochmal = true; return; }
  laeuft = true;
  const user = D.user, gleich = () => { if (D.user !== user) throw new Error('Konto gewechselt'); };
  try {
    const holen = [];
    for (let von = 0; ; von += 1000) {
      const {data, error} = await sb.from('kassenbuch').select('id,data,updated_at,deleted').order('id').range(von, von + 999);
      if (error) throw error;
      holen.push(...data);
      if (data.length < 1000) break;
    }
    gleich();
    for (const r of holen) {
      const x = D.liste[r.id], t = Date.parse(r.updated_at);
      if (x && x.upd >= t) continue;
      D.liste[r.id] = {...r.data, id:r.id, upd:t, deleted:r.deleted}; delete D.queue[r.id];
    }
    merken();
    // erst die Fotos, dann die Zeilen
    for (const [id, url] of Object.entries(D.fotos)) {
      const {error} = await sb.storage.from('belege').upload(`${user}/${id}.jpg`, blob(url), {upsert:true, contentType:'image/jpeg'});
      if (error) throw error;
      gleich();
      if (D.fotos[id] === url) delete D.fotos[id];
      merken();
    }
    const hoch = Object.keys(D.queue).map(id => D.liste[id]).filter(Boolean).map(e => ({id:e.id, data:e, updated_at:new Date(e.upd).toISOString(), deleted:!!e.deleted}));
    if (hoch.length) {
      const {error} = await sb.from('kassenbuch').upsert(hoch, {onConflict:'user_id,id'});
      if (error) throw error;
      gleich();
      for (const z of hoch) if (D.liste[z.id] && D.liste[z.id].upd === Date.parse(z.updated_at)) delete D.queue[z.id];
      merken();
    }
    if (D.weg.length) {
      const ids = [...D.weg], {error} = await sb.storage.from('belege').remove(ids.map(id => `${user}/${id}.jpg`));
      if (error) throw error;
      gleich();
      D.weg = D.weg.filter(id => !ids.includes(id)); merken();
    }
  } catch(e) { console.warn('Kassenbuch-Abgleich', e); }
  laeuft = false;
  if (!box.hidden && !form) { liste(); if (!$('#kbReviere').contains(document.activeElement)) reviereZeigen(); }
  if (nochmal) { nochmal = false; abgleich(); }
}

/* ---------- Menü und Rechte ---------- */
$('#bPlan').insertAdjacentHTML('afterend', '<button id="bKasse" role="menuitem" hidden>Kassenbuch <small>Admin</small></button>');
const knopf = $('#bKasse');
const gate = () => { knopf.hidden = !D.admin; if (!D.admin) box.hidden = true; };
knopf.onclick = () => {
  if (!D.admin) return;
  RW.showMenu(false); box.hidden = false; schliessen(); reviereZeigen(); liste(); abgleich();
};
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
RW.kasseOffen = () => Object.keys(D.queue).length;
RW.kasseAbgleich = () => abgleich();
})();
