'use strict';
/* ---------- Kirrmeldung (gemeinsam für alle Mitglieder, local-first) ---------- */
const KLS = 'revierkirr.v1';
const kiEmpty = () => ({user:null, mitglieder:[], kirrungen:[], kirrmeldungen:[], queue:[]});
let KD = kiEmpty();
try { const o = JSON.parse(localStorage.getItem(KLS)); if (o) KD = Object.assign(KD, o); } catch(e) {}
const kiSel = new Set();
let kiEditing = false, kiSyncing = false, kiAgain = false, kiErr = false;
function kiSave(){ try { localStorage.setItem(KLS, JSON.stringify(KD)); return true; } catch(e) { toast('Liste nicht speicherbar.'); return false; } }
const kiLive = () => KD.kirrungen.filter(k => !k.deleted).sort((a, b) => a.name.localeCompare(b.name, 'de', {numeric:true}));
// Frühere Liste, die nur auf diesem Gerät lag, übernehmen. Feste Kennung je Name: kein doppelter Eintrag durch ein zweites Gerät.
try {
  const alt = JSON.parse(localStorage.getItem('rw.kirr'));
  if (Array.isArray(alt)) {
    for (const name of alt) {
      const id = 'alt-' + String(name).trim().toLowerCase();
      if (KD.kirrungen.some(k => k.id === id)) continue;
      KD.kirrungen.push({id, name, deleted:false});
      KD.queue.push({table:'kirrungen', id, insert:true, values:{id, name}});
    }
    if (kiSave()) localStorage.removeItem('rw.kirr');
  }
} catch(e) {}
// „heute, Name“ / „gestern, Name“ / „vor 3 Tagen, Name“
function kiLast(id){
  let m = null;
  for (const x of KD.kirrmeldungen) if (x.kirrung_id === id && (!m || Date.parse(x.am) > Date.parse(m.am))) m = x;
  if (!m) return 'noch nie';
  const day = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
  const n = day(new Date()) - day(new Date(m.am));
  const wer = (KD.mitglieder.find(x => x.user_id === m.user_id) || {}).name;
  return (n <= 0 ? 'heute' : n === 1 ? 'gestern' : `vor ${n} Tagen`) + (wer ? ', ' + wer : '');
}
function kiRender(){
  const box = $('#kiList'); box.textContent = '';
  const list = kiLive();
  const edit = kiEditing || !list.length;
  for (const k of list) {
    const b = document.createElement('button'); b.type = 'button';
    if (edit) {
      b.className = 'del'; b.textContent = k.name + ' ×';
      armButton(b, 'Für alle entfernen?', () => { kiChange('kirrungen', k.id, {deleted:true}); kiSel.delete(k.id); kiRender(); });
    } else {
      const sm = document.createElement('small'); sm.textContent = kiLast(k.id);
      b.append(k.name, sm); b.className = kiSel.has(k.id) ? 'on' : ''; b.setAttribute('aria-pressed', kiSel.has(k.id));
      b.onclick = () => { kiSel.has(k.id) ? kiSel.delete(k.id) : kiSel.add(k.id); kiRender(); };
    }
    box.append(b);
  }
  $('#kiForm').hidden = !edit;
  $('#kiEdit').textContent = kiEditing ? 'Fertig' : 'Liste ändern';
  $('#kiEdit').hidden = !list.length;
  $('#kiAll').hidden = $('#kiSend').hidden = edit;
  $('#kiAll').classList.toggle('on', list.length > 0 && list.every(k => kiSel.has(k.id)));
  const n = KD.queue.length;
  $('#kiState').textContent = n ? `${n} Änderung(en) noch nicht in der Cloud.` : kiErr ? 'Abgleich nicht möglich – Stand vom letzten Mal.' : '';
}
function kiChange(table, id, values, insert){
  if (insert) KD[table].push({deleted:false, user_id:KD.user, ...values});
  else Object.assign(KD[table].find(r => r.id === id) || {}, values);
  KD.queue.push({table, id, insert:!!insert, values});
  kiSave(); queueSync(800);
}
// Läuft bei jedem Abgleich mit (siehe sync).
async function kiSync(){
  if (kiSyncing) { kiAgain = true; return; }
  kiSyncing = true;
  const user = session.user.id;
  if (KD.user && KD.user !== user) KD = kiEmpty();
  KD.user = user;
  const before = JSON.stringify(KD), hadErr = kiErr;
  try {
    while (KD.queue.length) {
      const op = KD.queue[0];
      const {error} = await (op.insert ? sb.from(op.table).insert(op.values) : sb.from(op.table).update(op.values).eq('id', op.id));
      // Endgültig abgelehnt: verwerfen (23505 = gibt es schon), sonst später erneut versuchen
      if (error) {
        if (!/^(22|23|42501)/.test(error.code || '')) throw error;
        if (error.code !== '23505') toast('Nicht gespeichert: ' + error.message, 5000);
      }
      KD.queue.shift(); kiSave();
    }
    const res = await Promise.all([sb.from('mitglieder').select('user_id,name'), sb.from('kirrungen').select('id,name,deleted'),
      sb.from('kirrmeldungen').select('id,kirrung_id,user_id,am').order('am', {ascending:false}).limit(1000)]);
    const bad = res.find(r => r.error); if (bad) throw bad.error;
    [KD.mitglieder, KD.kirrungen, KD.kirrmeldungen] = res.map(r => r.data);
    // während des Ladens entstandene Änderungen wieder darüberlegen
    for (const op of KD.queue) {
      const row = KD[op.table].find(r => r.id === op.id);
      if (row) Object.assign(row, op.values); else if (op.insert) KD[op.table].push({deleted:false, user_id:KD.user, ...op.values});
    }
    kiErr = false; kiSave();
  } catch(e) { console.warn('Kirrliste', e); kiErr = true; }
  kiSyncing = false;
  if (!$('#kirr').hidden && (hadErr !== kiErr || before !== JSON.stringify(KD))) kiRender();
  if (kiAgain) { kiAgain = false; queueSync(300); }
}
$('#bKirr').onclick = () => { showMenu(false); kiSel.clear(); kiEditing = false; kiRender(); openOv('#kirr', true); queueSync(0); };
$('#kiEdit').onclick = () => { kiEditing = !kiEditing; kiRender(); };
$('#kiAll').onclick = () => {
  const list = kiLive();
  if (list.every(k => kiSel.has(k.id))) kiSel.clear(); else list.forEach(k => kiSel.add(k.id));
  kiRender();
};
$('#kiForm').onsubmit = e => {
  e.preventDefault();
  const name = $('#kiName').value.trim();
  if (name && !kiLive().some(k => k.name.toLowerCase() === name.toLowerCase())) {
    const id = newId(); kiEditing = true; kiChange('kirrungen', id, {id, name}, true);
  }
  $('#kiName').value = ''; kiRender();
};
$('#kiSend').onclick = () => {
  const sel = kiLive().filter(k => kiSel.has(k.id));
  if (!sel.length) return toast('Erst eine Kirrung antippen.');
  const text = 'Habe gekirrt an: ' + sel.map(k => k.name).join(', ');
  // Ob WhatsApp wirklich abschickt, ist nicht erkennbar: vermerkt wird beim Teilen (nicht bei Abbruch).
  const merken = () => {
    const am = new Date().toISOString();
    for (const k of sel) { const id = newId(); kiChange('kirrmeldungen', id, {id, kirrung_id:k.id, am}, true); }
    openOv('#kirr', false);
  };
  if (navigator.share) return navigator.share({text}).then(merken)
    .catch(e => { if (e.name !== 'AbortError') toast('Teilen nicht möglich: ' + e.message); });
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  merken();
};

/* ---------- Menü „Mehr“ + Nachtmodus ---------- */
function showMenu(on){ $('#menu').hidden = !on; $('#bMore').classList.toggle('on', on); $('#bMore').setAttribute('aria-expanded', on); }
$('#bMore').onclick = e => { e.stopPropagation(); showMenu($('#menu').hidden); };
document.addEventListener('click', e => { if (!$('#menu').hidden && !e.target.closest('#menu')) showMenu(false); });
for (const id of ['#bExport', '#bImport', '#bNight']) $(id).addEventListener('click', () => showMenu(false));
function setNight(on){
  document.body.classList.toggle('night', on);
  $('#nightState').textContent = on ? 'an' : 'aus';
  document.querySelector('meta[name=theme-color]').content = on ? '#000000' : '#1d2a1f';
  try { localStorage.setItem('rw.night', on ? '1' : '0'); } catch(e) {}
}
$('#bNight').onclick = () => setNight(!document.body.classList.contains('night'));
try { setNight(localStorage.getItem('rw.night') === '1'); } catch(e) {}
// Kompass-Skala (32 Striche, Hauptrichtungen kräftiger)
$('#ticks').innerHTML = Array.from({length:32}, (_, i) => {
  const a = i * 11.25 * D2R, r1 = i % 8 ? 33 : 29;
  return `<line x1="${38 + r1 * Math.sin(a)}" y1="${38 - r1 * Math.cos(a)}" x2="${38 + 36 * Math.sin(a)}" y2="${38 - 36 * Math.cos(a)}" stroke="var(--accent)" stroke-width="${i % 8 ? 1 : 2}" opacity="${i % 2 ? .45 : .9}"/>`;
}).join('');

/* ---------- App / Offline ---------- */
// Version: bei jedem Upload erhöhen (auch VERSION in sw.js und ?v= bei den eigenen Dateien). Neue Version wird beim Zurückkehren
// in die App gesucht; sobald sie aktiv ist, lädt die Seite sich einmal selbst neu.
const APP_VERSION = 24;
$('#ver').textContent = 'Version ' + APP_VERSION;
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadCtrl = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', {updateViaCache:'none'}).then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(e => console.warn('SW', e));
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadCtrl || reloading) return;
    reloading = true;
    try { sessionStorage.setItem('rw.updated', '1'); } catch(e) {}
    location.reload();
  });
}
try { if (sessionStorage.getItem('rw.updated')) { sessionStorage.removeItem('rw.updated'); setTimeout(() => toast(`Neue Version geladen (Version ${APP_VERSION}).`), 800); } } catch(e) {}
(() => {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let seen = false; try { seen = localStorage.getItem('rw.installHint') === '1'; } catch(e) {}
  if (ios && !standalone && !seen) {
    $('#install').hidden = false;
    $('#install button').onclick = () => { $('#install').hidden = true; try { localStorage.setItem('rw.installHint', '1'); } catch(e) {} };
  }
})();
window.addEventListener('online', () => { fetchWind(true); queueSync(300); });
window.addEventListener('offline', setStatus);
// iPhone pausiert Apps im Hintergrund: beim Zurückkehren neu laden, wenn Daten älter als 10 Minuten
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!wind || Date.now() - wind.at > 10 * 60e3) fetchWind(true);
  queueSync(300);
});
setInterval(() => { if (document.visibilityState === 'visible') queueSync(0); }, 2 * 60e3);

/* ---------- Cloud-Abgleich (Supabase) ---------- */
// Local-first: alles wird sofort lokal gespeichert. Abgleich: erst Cloud lesen und einmischen
// (neuere Änderung gewinnt, auch gegenüber noch nicht hochgeladenen lokalen), dann Warteschlange hochladen.
const SB_URL = 'https://cwbxqfkunnedsokdgwli.supabase.co';
const SB_KEY = 'sb_publishable_RwXmOIfTyLZfIpJ7n0p1ww_wnxkoUwx';
const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY,
  {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:false}}) : null;
let session = null, syncing = false, again = false, syncErr = null, syncTimer;

function queueSync(ms = 1500){ clearTimeout(syncTimer); syncTimer = setTimeout(sync, ms); }
function pending(){ return Object.keys(state.queue).length; }
function setStatus(){
  const n = pending(), b = $('#bSync');
  let ic = '☁️', t;
  if (!sb) { ic = '📴'; t = n ? `offline · ${n} ausstehend` : 'offline'; }
  else if (!session) t = 'nicht angemeldet';
  else if (!navigator.onLine) { ic = '📴'; t = n ? `offline · ${n} ausstehend` : 'offline'; }
  else if (syncing) t = 'gleicht ab…';
  else if (syncErr) { ic = '⚠️'; t = n ? `Fehler · ${n} ausstehend` : 'Abgleich-Fehler'; }
  else if (n) t = `${n} ausstehend`;
  else t = 'synchronisiert';
  b.innerHTML = `${ic} <span class="t">${esc(t)}</span>`;
  b.title = syncErr ? 'Fehler: ' + syncErr + ' – antippen zum Wiederholen' : 'Cloud-Abgleich – antippen zum Abgleichen';
}
$('#bSync').onclick = () => { if (!session) return; syncErr = null; sync(); };

async function sync(){
  if (!sb || !session || !navigator.onLine) return setStatus();
  if (syncing) { again = true; return; }
  syncing = true; setStatus();
  kiSync();
  try {
    const {data, error} = await sb.from('features').select('id,kind,name,data,updated_at,deleted');
    if (error) throw error;
    let changed = false;
    for (const r of data) changed = applyRemote(r) || changed;
    if (changed) { save(); updateArea(); drawCones(); queueWind(600); }
    const rows = Object.values(state.queue);
    if (rows.length) {
      const {error:e2} = await sb.from('features').upsert(rows);
      if (e2) throw e2;
      for (const r of rows) if (state.queue[r.id] === r) delete state.queue[r.id];  // während des Uploads geänderte bleiben
      save();
    }
    syncErr = null;
  } catch(e) {
    console.warn('Sync', e); syncErr = (e && e.message) || String(e);
  }
  syncing = false; setStatus();
  if (again) { again = false; queueSync(300); }
}

// Eine Zeile aus der Cloud einmischen; true, wenn sich lokal etwas geändert hat
function applyRemote(r){
  const t = Date.parse(r.updated_at), q = state.queue[r.id];
  if (q) { if (Date.parse(q.updated_at) >= t) return false; delete state.queue[r.id]; } // Cloud ist neuer
  const d = r.data || {};
  if (r.kind === 'stand') {
    const s = state.stands.find(x => x.id === r.id);
    if (s && (s.upd || 0) >= t) return false;
    if (r.deleted) { if (!s) return false; markers.get(s.id) && markers.get(s.id).closePopup(); removeStand(s); return true; }
    const v = {lat:d.lat, lng:d.lng, type: TYPES[d.type] ? d.type : 'hochsitz', name:r.name || '', note:d.note || '', upd:t};
    if (s) {
      Object.assign(s, v);
      const m = markers.get(s.id); if (m) { m.setLatLng([s.lat, s.lng]); m.setIcon(standIcon(s)); }
    } else { const ns = {id:r.id, ...v}; state.stands.push(ns); addMarker(ns); }
    return true;
  }
  if (r.kind === 'revier') {
    const x = state.reviere.find(y => y.id === r.id);
    if (x && (x.upd || 0) >= t) return false;
    if (r.deleted) { if (!x) return false; state.reviere = state.reviere.filter(y => y !== x); removeRevierLayer(x.id); return true; }
    if (x) {
      const geoChanged = JSON.stringify(x.geom) !== JSON.stringify(r.data);
      Object.assign(x, {name:r.name || '', geom:r.data, upd:t});
      if (geoChanged) { removeRevierLayer(x.id); addRevierLayer(x); }
    } else { const nr = {id:r.id, name:r.name || '', geom:r.data, upd:t}; state.reviere.push(nr); addRevierLayer(nr); }
    return true;
  }
  return false;
}

/* ---------- Anmeldung (E-Mail + Passwort) ---------- */
function showLogin(on){ $('#login').hidden = !on; if (on) $('#lPass').value = ''; }
$('#fLogin').onsubmit = async e => {
  e.preventDefault();
  if (!navigator.onLine) { $('#lMsg').textContent = 'Keine Internetverbindung – Anmeldung braucht Netz.'; return; }
  const btn = $('#fLogin button'); btn.disabled = true; $('#lMsg').textContent = 'Anmeldung läuft…';
  const {error} = await sb.auth.signInWithPassword({email:$('#lMail').value.trim(), password:$('#lPass').value});
  btn.disabled = false;
  if (error) $('#lMsg').textContent = /invalid/i.test(error.message) ? 'E-Mail oder Passwort falsch.' : 'Fehler: ' + error.message;
  else $('#lMsg').textContent = 'Bitte anmelden.';
};

armButton($('#bLogout'), 'Wirklich abmelden?', async () => {
  const offen = pending() + KD.queue.length;
  if (offen && !confirmLogout) { confirmLogout = true; toast(`${offen} Änderung(en) noch nicht in der Cloud – nochmal „Abmelden“ zum Verwerfen.`, 4000); return; }
  try { await sb.auth.signOut({scope:'local'}); } catch(e) {}
  try { localStorage.removeItem(LS); localStorage.removeItem('revierteam.v1'); localStorage.removeItem(KLS); } catch(e) {}
  location.reload();
});
let confirmLogout = false;

if (sb) {
  sb.auth.onAuthStateChange((ev, s) => {
    session = s; showLogin(!s); setStatus();
    if (s && (ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN')) queueSync(300);
  });
} else {
  // Bibliothek nicht geladen (z. B. erster Start offline): mit gespeicherter Anmeldung trotzdem lokal arbeiten
  let has = false; try { has = !!localStorage.getItem('sb-cwbxqfkunnedsokdgwli-auth-token'); } catch(e) {}
  showLogin(!has);
  if (!has) { $('#lMsg').textContent = 'Anmeldedienst nicht erreichbar – bitte mit Internet erneut öffnen.'; $('#fLogin').hidden = true; }
}

/* ---------- Start ---------- */
state.reviere.forEach(addRevierLayer); updateArea();
if (state.reviere.length && !state.view) map.fitBounds(revierGroup.getBounds(), {padding:[30, 30]});
state.stands.forEach(addMarker);
setStatus();
fetchWind(true);
// Schnittstelle für das Modul „Revieraufgaben“ (aufgaben.js)
window.RW = {map, sb, toast, esc, armButton, newId, showMenu, ownLayers:[revierGroup, coneGroup, standGroup],
  prepare(){ stopPlacing(); if (map.pm.globalDrawModeEnabled()) map.pm.disableDraw(); if (editing) { setEditing(false); saveRevier(); } map.closePopup(); }};
