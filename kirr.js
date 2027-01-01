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
    openOv('#kirr', false); toast('Kirrung vermerkt.');
  };
  if (navigator.share) return navigator.share({text}).then(merken)
    .catch(e => { if (e.name !== 'AbortError') toast('Teilen nicht möglich: ' + e.message); });
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  merken();
};

