'use strict';
/* ---------- Revierbuch: Sichtungen, Beobachtungen und Notizen mit Ort, Wind und Temperatur ---------- */
(() => {
const {esc, armButton, toast, newId} = RW;
const BKEY = 'revierbuch.v1';
const KINDER = [['sichtung', 'Sichtung'], ['beobachtung', 'Beobachtung'], ['notiz', 'Notiz']];
const artName = id => (KINDER.find(a => a[0] === id) || KINDER[2])[1];
let D = {liste:{}, queue:{}};
try { D = Object.assign(D, JSON.parse(localStorage.getItem(BKEY))); } catch(e) {}
const merken = () => { try { localStorage.setItem(BKEY, JSON.stringify(D)); return true; } catch(e) { toast('Nicht speicherbar, Speicher voll.'); return false; } };
function ablegen(e){
  e.upd = Math.max(Date.now(), (e.upd || 0) + 1);
  D.liste[e.id] = e; D.queue[e.id] = 1;
  return merken();
}
const zeit = ts => new Date(ts).toLocaleDateString('de-DE', {day:'2-digit', month:'2-digit', year:'numeric'}) + ' ' + new Date(ts).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});

/* ---------- Formular ---------- */
let form = null;                  // {id?, art, lat, lng, sitz}
let karte = null, nadel = null, sitze = null;
function artZeigen(){
  $('#rbArt').innerHTML = KINDER.map(a => `<button type="button" data-v="${a[0]}" class="${form.art === a[0] ? 'on' : ''}" aria-pressed="${form.art === a[0]}">${a[1]}</button>`).join('');
}
function ortZeigen(mitte){
  const da = form.lat != null;
  $('#rbOrt').textContent = da ? (form.sitz ? 'Sitz: ' + form.sitz : 'Standort gesetzt') : 'Kein Standort: ohne ihn gibt es weder Wind noch Temperatur.';
  if (!karte) return;
  if (!da) { if (nadel) nadel.remove(); nadel = null; return; }
  const ll = [form.lat, form.lng];
  if (!nadel) {
    nadel = L.marker(ll, {draggable:true, icon:L.divIcon({className:'', html:'<div class="kpin"></div>', iconSize:[22, 22], iconAnchor:[11, 11]})}).addTo(karte);
    nadel.on('dragend', () => { const q = nadel.getLatLng(); setzen(q.lat, q.lng); });
  } else nadel.setLatLng(ll);
  if (mitte) karte.setView(ll, 17);
}
function setzen(lat, lng, sitz, mitte){
  if (!form) return;
  Object.assign(form, {lat:+lat.toFixed(6), lng:+lng.toFixed(6), sitz:sitz || ''});
  ortZeigen(mitte);
}
function kartenStart(){
  if (!karte) {
    karte = L.map('rbKarte', {zoomControl:false, attributionControl:false});
    L.tileLayer(SAT_URL, {maxZoom:19, crossOrigin:''}).addTo(karte);
    sitze = L.layerGroup().addTo(karte);
    karte.on('click', e => setzen(e.latlng.lat, e.latlng.lng));
  }
  const sel = $('#rbSitz');
  sel.innerHTML = '<option value="">– Sitz wählen –</option>' + state.stands.map((s, i) => `<option value="${i}">${esc(s.name || 'Sitz')}</option>`).join('');
  sel.onchange = () => { const s = state.stands[sel.value]; sel.value = ''; if (s) setzen(s.lat, s.lng, s.name || 'Sitz', true); };
  sitze.clearLayers();
  state.stands.forEach(s => L.circleMarker([s.lat, s.lng], {radius:7, color:'#fff', weight:2, fillColor:'#c9a24a', fillOpacity:1})
    .on('click', ev => { L.DomEvent.stopPropagation(ev); setzen(s.lat, s.lng, s.name || 'Sitz'); }).addTo(sitze));
  setTimeout(() => {
    karte.invalidateSize();
    if (form && form.lat != null) ortZeigen(true); else karte.setView(map.getCenter(), Math.max(14, Math.min(map.getZoom(), 17)));
  }, 60);
}
function neu(e){
  const d = e ? new Date(e.ts) : new Date();
  form = e ? {id:e.id, art:e.art, lat:e.lat, lng:e.lng, sitz:e.sitz} : {art:'sichtung', lat:null, lng:null, sitz:''};
  $('#rbDatum').value = d.toLocaleDateString('sv-SE');
  $('#rbUhr').value = d.toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});
  $('#rbWild').value = e ? e.wild : ''; $('#rbAnz').value = e && e.anz ? e.anz : ''; $('#rbText').value = e ? e.text : '';
  $('#rbSpeichern').textContent = e ? 'Änderung speichern' : 'Eintrag speichern';
  $('#rbAbbrechen').hidden = !e;
  artZeigen(); ortZeigen(true);
}
$('#rbArt').onclick = e => { const b = e.target.closest('button'); if (b) { form.art = b.dataset.v; artZeigen(); } };
$('#rbHier').onclick = () => {
  if (!navigator.geolocation) return toast('Dieses Gerät liefert keinen Standort.');
  const f = form;
  $('#rbOrt').textContent = 'Position wird ermittelt…';
  navigator.geolocation.getCurrentPosition(
    p => { if (form === f) setzen(p.coords.latitude, p.coords.longitude, '', true); },
    () => { if (form === f) { ortZeigen(); toast('Kein Standort. Bitte auf die Karte tippen.'); } },
    {enableHighAccuracy:true, timeout:10000, maximumAge:30000});
};
$('#rbAbbrechen').onclick = () => { neu(); kartenStart(); };
$('#rbSpeichern').onclick = () => {
  const ts = new Date(`${$('#rbDatum').value}T${$('#rbUhr').value}`).getTime();
  if (isNaN(ts)) return toast('Bitte Datum und Uhrzeit eintragen.');
  const wild = $('#rbWild').value.trim(), text = $('#rbText').value.trim();
  if (form.lat == null && !wild && !text) return toast('Bitte Standort, Wildart oder Notiz angeben.');
  const alt = form.id && D.liste[form.id];
  const anz = parseInt($('#rbAnz').value, 10);
  const e = {id:form.id || newId(), ts, art:form.art, wild, anz:anz > 0 ? anz : null, text, lat:form.lat, lng:form.lng, sitz:form.sitz, wetter:null, upd:alt ? alt.upd : 0};
  // Wetter behalten, solange Zeit (auf die Minute) und Ort gleich bleiben
  if (alt && Math.floor(alt.ts / 60e3) === Math.floor(ts / 60e3) && alt.lat === e.lat && alt.lng === e.lng) e.wetter = alt.wetter;
  if (!ablegen(e)) return;
  toast('Gespeichert.'); neu(); liste(); abgleich(); $('#buch').hidden = true;
};

/* ---------- Liste und Punkt auf der Hauptkarte ---------- */
const lage = L.layerGroup().addTo(map);
RW.ownLayers.push(lage);
const kopf = e => [artName(e.art), [e.anz ? e.anz + '×' : '', e.wild].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
const zeilen = e => [zeit(e.ts) + (e.sitz ? ' · ' + e.sitz : ''), e.wetter ? RW.wetterText(e.wetter) : '', e.text].filter(Boolean).map(esc).join('<br>');
function zeigen(e){
  RW.prepare(); $('#buch').hidden = true; lage.clearLayers();
  const m = L.circleMarker([e.lat, e.lng], {radius:9, color:'#fff', weight:3, fillColor:'#1565d8', fillOpacity:1, pmIgnore:true})
    .bindPopup(`<b>${esc(kopf(e))}</b><br>${zeilen(e)}`).addTo(lage);
  map.setView([e.lat, e.lng], Math.max(map.getZoom(), 17), {animate:false});
  m.on('popupclose', () => setTimeout(() => lage.clearLayers(), 0));
  m.openPopup();
}
function liste(){
  const box = $('#rbListe'); box.textContent = '';
  const alle = Object.values(D.liste).filter(e => !e.deleted).sort((a, b) => b.ts - a.ts);
  if (!alle.length) box.innerHTML = '<p class="kmeta">Noch kein Eintrag.</p>';
  for (const e of alle) {
    const el = document.createElement('div'); el.className = 'kitem';
    el.innerHTML = `<div class="i"><b>${esc(kopf(e))}</b>${zeilen(e)}<div class="acts"></div></div>`;
    const acts = el.querySelector('.acts');
    const knopf = (text, tun) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (tun) b.onclick = tun; acts.append(b); return b; };
    if (e.lat != null) knopf('Karte', () => zeigen(e));
    knopf('Bearbeiten', () => { neu(e); kartenStart(); $('#buch .sh').scrollTop = 0; });
    armButton(knopf('Löschen'), 'Wirklich löschen?', () => {
      ablegen({id:e.id, ts:e.ts, upd:e.upd, deleted:true}); if (form && form.id === e.id) neu(); lage.clearLayers(); liste(); abgleich();
    });
    box.append(el);
  }
  const n = Object.keys(D.queue).length;
  $('#rbStand').textContent = n ? `${n} noch nicht in der Cloud.` : '';
}

/* ---------- Cloud-Abgleich: jeder sieht nur seine eigenen Einträge (RLS in der Datenbank) ---------- */
let laeuft = false, nochmal = false;
// Fehlendes Wetter für den Zeitpunkt des Eintrags nachholen (offline angelegt)
async function wetterNachholen(){
  for (const e of Object.values(D.liste)) {
    if (!navigator.onLine) return;
    if (e.deleted || e.lat == null || e.wetter != null) continue;
    const w = await RW.wetterAn([e.lat, e.lng], e.ts);
    if (w === null || D.liste[e.id] !== e) continue;
    e.wetter = w; ablegen(e);
  }
}
async function cloud(){
  const holen = [];
  for (let von = 0; ; von += 1000) {
    const {data, error} = await sb.from('revierbuch').select('id,data,updated_at,deleted').order('id').range(von, von + 999);
    if (error) throw error;
    holen.push(...data);
    if (data.length < 1000) break;
  }
  for (const r of holen) {
    const x = D.liste[r.id], t = Date.parse(r.updated_at);
    if (x && x.upd >= t) continue;
    D.liste[r.id] = {...r.data, id:r.id, upd:t, deleted:r.deleted}; delete D.queue[r.id];
  }
  merken();
}
async function hoch(){
  const zeilenHoch = Object.keys(D.queue).map(id => D.liste[id]).filter(Boolean).map(e => ({id:e.id, data:e, updated_at:new Date(e.upd).toISOString(), deleted:!!e.deleted}));
  if (!zeilenHoch.length) return;
  const {error} = await sb.from('revierbuch').upsert(zeilenHoch, {onConflict:'user_id,id'});
  if (error) throw error;
  for (const z of zeilenHoch) if (D.liste[z.id] && D.liste[z.id].upd === Date.parse(z.updated_at)) delete D.queue[z.id];
  merken();
}
async function abgleich(){
  if (!navigator.onLine) return;
  if (laeuft) { nochmal = true; return; }
  laeuft = true;
  try {
    const angemeldet = sb && session;
    if (angemeldet) await cloud();
    await wetterNachholen();
    if (angemeldet) await hoch();
  } catch(e) { console.warn('Revierbuch-Abgleich', e); }
  laeuft = false;
  if (!$('#buch').hidden) liste();
  if (nochmal) { nochmal = false; abgleich(); }
}
addEventListener('online', abgleich);
if (sb) sb.auth.onAuthStateChange((ev, s) => { if (s && (ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN')) setTimeout(abgleich, 500); });

$('#rbWildListe').innerHTML = ARTEN.filter(a => a[0] !== 'sonst').map(a => `<option value="${esc(a[1])}">`).join('');
$('#bPlan').insertAdjacentHTML('afterend', '<button id="bBuch" role="menuitem">Revierbuch <small>Sichtungen und Notizen</small></button>');
$('#bBuch').onclick = () => {
  RW.showMenu(false); $('#buch').hidden = false; neu(); kartenStart(); liste(); abgleich();
};
RW.buchOffen = () => Object.keys(D.queue).length;
})();
