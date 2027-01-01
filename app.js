'use strict';
/* ---------- Menü „Mehr“ + Nachtmodus ---------- */
function showMenu(on){ if (on) gruppenZu(); $('#menu').hidden = !on; $('#bMore').classList.toggle('on', on); $('#bMore').setAttribute('aria-expanded', on); }
$('#bMore').onclick = e => { e.stopPropagation(); showMenu($('#menu').hidden); };
document.addEventListener('click', e => { if (!$('#menu').hidden && !e.target.closest('#menu')) showMenu(false); });
for (const id of ['#bExport', '#bImport', '#bNight']) $(id).addEventListener('click', () => showMenu(false));
// Gruppen: erst bauen, wenn alle Skripte ihre Einträge eingefügt haben. Fehlt ein Modul, fehlt nur sein Eintrag.
function gruppenZu(){
  document.querySelectorAll('#menu .grp').forEach(g => { g.lastElementChild.hidden = true; g.firstElementChild.setAttribute('aria-expanded', false); });
}
document.addEventListener('DOMContentLoaded', () => {
  const menu = $('#menu'), ver = $('#ver');
  menu.querySelectorAll('hr').forEach(h => h.remove());
  const zeile = s => s[0] === '#' && s[1] === 'b' ? $(s) : $(s)?.closest('label');
  const gruppe = (titel, ids) => {
    const g = document.createElement('div'); g.className = 'grp';
    g.innerHTML = `<button class="kopf" role="menuitem" aria-expanded="false">${titel}</button><div role="group" aria-label="${titel}" hidden></div>`;
    const [kopf, inhalt] = g.children;
    inhalt.append(...ids.map(zeile).filter(Boolean));
    g.hidden = !inhalt.children.length;
    kopf.onclick = () => { const auf = inhalt.hidden; gruppenZu(); inhalt.hidden = !auf; kopf.setAttribute('aria-expanded', auf); };
    menu.insertBefore(g, ver);
    return kopf;
  };
  gruppe('Jagd', ['#bStrecke', '#bPlan', '#bZeiten', '#bBuch', '#bHunt', '#bAnsitz']);
  gruppe('Revier', ['#bTasks', '#bKirr', '#bWild', '#bOffline']);
  if ($('#bHunde')) menu.insertBefore($('#bHunde'), ver);
  gruppe('Ausrüstung', ['#bWaffen', '#bEinschiessen', '#bMett', '#bKasse', '#bRezepte']);
  gruppe('Karte &amp; Anzeige', ['#cCones', '#cParts', '#bNight']);
  gruppe('Konto &amp; Daten', ['#bExport', '#bImport', '#bUpdates', '#bClear', '#bLogout'])
    .insertAdjacentHTML('beforeend', '<i class="dot" hidden></i>');
  updatesPunkt();
});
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

/* ---------- Updates: Neuerungen für die Nutzer ---------- */
// Bei jeder Veröffentlichung mit sichtbarer Neuerung oben ergänzen: {v:46, datum:'21.12.2026', text:'…'} (keine Namen, Repo ist öffentlich)
const UPDATES = [
  {v:94, datum:'01.01.2027', text:'Neu unter „Mehr“ bei „Ausrüstung“: Kassenbuch. Dort trägst du deine Kosten und Einnahmen je Jagdjahr ein, auch mit Belegfoto. In der App siehst nur du deine Einträge. Lege dort zuerst dein Revier mit deinen Preisen an, wenn deine Abschüsse mitzählen sollen.'},
  {v:79, datum:'01.01.2027', text:'Neu unter „Mehr“ bei „Jagd“: Jagdzeiten. Dort stehen alle Jagdzeiten für Niedersachsen (Stand 06.10.2026). Du siehst für jede Wildart, ob heute offen oder Schonzeit ist.'},
  {v:78, datum:'30.12.2026', text:'Hundeausbildung: Fertig gelegte Fährten erscheinen jetzt automatisch bei allen Mitgliedern deines Reviers unter „Fährten im Revier“ und können von jedem nachgearbeitet werden. Wer eine Fährte gelegt hat, sieht auch, wie die anderen sie gearbeitet haben. Übungen und Notizen bleiben privat.'},
  {v:77, datum:'27.12.2026', text:'Beim Abmelden warnt die App jetzt, wenn deine Strecke oder Beobachtungen an Sitzen nur auf diesem Gerät liegen. Du kannst die Strecke vorher sichern und wählen, ob die Daten auf dem Gerät bleiben oder gelöscht werden.'},
  {v:75, datum:'27.12.2026', text:'Das Menü „Mehr“ ist jetzt in Gruppen sortiert. Tippe auf eine Zeile wie „Jagd“ oder „Revier“, um sie aufzuklappen.'},
  {v:72, datum:'27.12.2026', text:'Der Witterungskegel zeigt jetzt nur noch die Richtung und verblasst nach außen, er ist keine Reichweite. Bei wenig Wind siehst du einen Kreis, in ruhigen, klaren Nächten am Hang zusätzlich einen blauen Pfeil hangabwärts. Sitze im Wald oder nah am Waldrand sind blasser dargestellt; dafür gehen die Sitzpositionen an den Kartendienst Overpass (OpenStreetMap). Unter „Bearbeiten“ kannst du beim Sitz eintragen, wohin die Luft zog (bleibt nur auf deinem Gerät). Die Windpfeile sehen neu aus, der Hinweistext steckt hinter dem ⓘ.'},
  {v:56, datum:'26.12.2026', text:'Neu unter „Mehr“: Jagdplanung. Dort siehst du für jeden Monat, welches Wild sich am meisten lohnt und warum, ob du besser früh, spät oder nachts ansitzt und was gerade Schonzeit hat.'},
  {v:47, datum:'21.12.2026', text:'Das Windfeld unten ist jetzt niedriger, dadurch siehst du mehr von der Karte.'},
  {v:46, datum:'21.12.2026', text:'Neu: Unten rechts auf „Regenkarte“ tippen öffnet die Regenvorschau (Windy) für die Region. Daneben steht, ob Nebel zu erwarten ist.'}
];
function updatesPunkt(){
  let gelesen = 0; try { gelesen = +localStorage.getItem('rw.updates') || 0; } catch(e) {}
  const neu = UPDATES.length > 0 && UPDATES[0].v > gelesen;
  document.querySelectorAll('#bUpdates .dot, #bMore .dot, #menu .kopf .dot').forEach(d => d.hidden = !neu);
}
$('#bMore').insertAdjacentHTML('beforeend', '<i class="dot" hidden></i>');
$('#bUpdates').onclick = () => {
  showMenu(false);
  $('#updList').innerHTML = UPDATES.map(u => `<h3>${u.datum}</h3><p>${u.text}</p>`).join('') || '<p>Noch keine Neuigkeiten.</p>';
  $('#updates').showModal();
  if (UPDATES.length) try { localStorage.setItem('rw.updates', UPDATES[0].v); } catch(e) {}
  updatesPunkt();
};
updatesPunkt();

/* ---------- App / Offline ---------- */
// Version: bei jedem Upload erhöhen (auch VERSION in sw.js und ?v= bei den eigenen Dateien). Neue Version wird beim Zurückkehren
// in die App gesucht; sobald sie aktiv ist, lädt die Seite sich einmal selbst neu.
const APP_VERSION = 94;
const VERSION_TEXT = '1.' + APP_VERSION;   // so wird die Nummer angezeigt
$('#ver').textContent = 'Version ' + VERSION_TEXT;
// Das Handy bitten, die gespeicherten Daten (Strecke mit Fotos) nicht von sich aus zu löschen
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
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
try { if (sessionStorage.getItem('rw.updated')) { sessionStorage.removeItem('rw.updated'); setTimeout(() => toast(`Neue Version geladen (Version ${VERSION_TEXT}).`), 800); } } catch(e) {}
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

// Lokale Kopien privater Daten (Abmelden, Kontowechsel)
const purgeLocal = () => { try { [LS, 'revierteam.v1', KLS, 'drueckjagd.v1', 'wildkamera.v1', 'revierwaffen.v1', 'revierfaehrten.v1', 'revierfaehrten.lauf', 'revierbuch.v1', 'mettwurst.v1', 'kassenbuch.v1', 'rezepte.v1'].forEach(k => localStorage.removeItem(k)); } catch(e) {} };

armButton($('#bLogout'), 'Wirklich abmelden?', async () => {
  const offen = pending() + KD.queue.length + (window.RW && RW.waffenOffen ? RW.waffenOffen() : 0) + (window.RW && RW.faehrtenOffen ? RW.faehrtenOffen() : 0) + (window.RW && RW.buchOffen ? RW.buchOffen() : 0) + (window.RW && RW.mettOffen ? RW.mettOffen() : 0) + (window.RW && RW.kasseOffen ? RW.kasseOffen() : 0);
  if (offen && !confirmLogout) { confirmLogout = true; toast(`${offen} Änderung(en) noch nicht in der Cloud – nochmal „Abmelden“ zum Verwerfen.`, 4000); return; }
  if (!await nurHierFragen()) abmelden();
});
let confirmLogout = false;
// vor der Warnung kurz versuchen hochzuladen, aber bei schlechtem Netz nicht hängen bleiben
const kAbgleichKurz = () => Promise.race([kAbgleich(), new Promise(res => setTimeout(res, 4000))]);
async function abmelden(){
  try { await sb.auth.signOut({scope:'local'}); } catch(e) {}
  purgeLocal(); try { localStorage.removeItem('rw.user'); } catch(e) {}
  location.reload();
}
// Noch nicht hochgeladene Abschüsse und Sitz-Beobachtungen gibt es nur auf diesem Gerät: vor dem Abmelden warnen, nie still löschen.
// true = Dialog ist offen, dort geht es weiter; false = nichts da, was nur hier liegt
async function nurHierFragen(){
  let n = 0, lesbar = true;
  try { await kAbgleichKurz(); n = await kOffen(); } catch(e) { lesbar = false; }
  const b = Object.values(beob).reduce((s, l) => s + l.length, 0);
  if (lesbar && !n && !b) return false;
  const was = [n ? `${n} ${n === 1 ? 'Änderung' : 'Änderungen'} an der Strecke, noch nicht in der Cloud` : '', b ? `${b} ${b === 1 ? 'Beobachtung' : 'Beobachtungen'} an Sitzen` : ''].filter(Boolean).join(' und ');
  $('#abText').textContent = (lesbar ? `Nur auf diesem Gerät gespeichert: ${was}. ` : 'Die Strecke auf diesem Gerät ist gerade nicht lesbar. ')
    + (n ? 'Lässt du die Daten hier, wird die Strecke beim nächsten Anmelden mit diesem Konto hochgeladen; andere Konten sehen sie nicht. Sonst vorher sichern und prüfen, ob die Datei angekommen ist. ' : '')
    + (b ? 'Beobachtungen an Sitzen sieht auch, wer sich danach an diesem Gerät anmeldet; sie sind in der Sicherung nicht enthalten. ' : '')
    + 'Gelöschte Daten kommen nicht zurück.';
  $('#abSichern').hidden = !n; $('#abLoeschen').hidden = !lesbar;
  showMenu(false); openOv('#abmelden', true);
  if (n) renderStrecke().catch(e => toast('Strecke nicht lesbar: ' + e.message));   // bereitet das ZIP vor
  return true;
}
$('#abSichern').onclick = streckeSichern;
$('#abBehalten').onclick = abmelden;
armButton($('#abLoeschen'), 'Wirklich löschen und abmelden?', async () => {
  try { await kLeeren(); } catch(e) { return toast('Löschen fehlgeschlagen, du bist noch angemeldet.', 4000); }
  try { localStorage.removeItem('rw.beob'); } catch(e) {}
  abmelden();
});

if (sb) {
  sb.auth.onAuthStateChange((ev, s) => {
    session = s; showLogin(!s); setStatus();
    if (s && s.user) {   // anderes Konto im selben Browser: lokale Kopien des vorherigen verwerfen
      try { const u = localStorage.getItem('rw.user'); localStorage.setItem('rw.user', s.user.id); if (u && u !== s.user.id) { purgeLocal(); location.reload(); return; } } catch(e) {}
    }
    if (s && (ev === 'INITIAL_SESSION' || ev === 'SIGNED_IN')) { queueSync(300); setTimeout(() => kKonto(s.user.id).catch(e => console.warn('Strecke', e)), 400); }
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
// Schnittstelle für alle Module. Module dürfen sich nur hierauf und auf index.html verlassen, nicht aufeinander (Test: ausfall-test.js)
window.RW = {map, sb, toast, esc, armButton, newId, showMenu, wetterAn, wetterText, ownLayers:[revierGroup, coneGroup, standGroup],
  prepare(){ stopPlacing(); if (map.pm.globalDrawModeEnabled()) map.pm.disableDraw(); if (editing) { setEditing(false); saveRevier(); } map.closePopup(); }};
