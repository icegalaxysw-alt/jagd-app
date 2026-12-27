'use strict';
/* Hundeausbildung: Übungstagebuch für die Prüfungsfächer ohne Fährte.
   Einträge liegen bei den Fährten (hunde.js) mit kind:'uebung', also gleicher Speicher und gleicher Abgleich.
   Fächer aus JGHV VZPO, VGPO/VPSO und der DTK-Prüfungsordnung.
   Art hinter dem |: b = Bringen, s = Schussfestigkeit, l = Laut, g = angeleint/frei, z = Dauer */
(() => {
if (!RW.hunde) return;           // ohne hunde.js gibt es keine Übungen
const H = RW.hunde, {esc, armButton, toast, newId} = RW;

const P = (name, faecher) => ({name, faecher:faecher.map(x => { const [n, art] = x.split('|'); return {name:n, art:art || ''}; })});
const PRUEFUNGEN = {
  dl:[
    P('VJP', ['Spurarbeit', 'Nasengebrauch', 'Suche|z', 'Vorstehen', 'Führigkeit', 'Gehorsam', 'Schussfestigkeit|s', 'Laut|l']),
    P('HZP', ['Spurarbeit', 'Nasengebrauch', 'Suche|z', 'Vorstehen', 'Führigkeit', 'Arbeitsfreude', 'Stöbern mit Ente|b', 'Verlorensuche im Wasser|b',
      'Schussfestigkeit|s', 'Arbeit am geflügelten Huhn|b', 'Verlorensuche Federwild|b', 'Bringen|b', 'Gehorsam']),
    P('VGP Wald', ['Totverbellen', 'Totverweisen', 'Bringen von Fuchs über Hindernis|b', 'Bringen von Fuchs|b', 'Bringen von Hase oder Kaninchen|b', 'Stöbern|z', 'Buschieren|z']),
    P('VGP Wasser', ['Stöbern ohne Ente|z', 'Stöbern mit Ente|b', 'Verlorensuche Ente|b', 'Schussfestigkeit|s', 'Bringen von Ente|b']),
    P('VGP Feld', ['Nasengebrauch', 'Suche|z', 'Vorstehen', 'Manieren am Wild und Nachziehen', 'Arbeit am geflügelten Huhn oder Fasan|b', 'Verlorensuche Federwild|b', 'Bringen von Federwild|b']),
    P('VGP Gehorsam', ['Allgemeines Verhalten, Gehorsam', 'Verhalten auf dem Stand', 'Leinenführigkeit', 'Folgen frei bei Fuß', 'Ablegen',
      'Benehmen vor eräugtem Federwild', 'Benehmen vor eräugtem Haarnutzwild', 'Schussruhe'])
  ],
  teckel:[
    P('Schussfestigkeit (Sfk)', ['Schussfestigkeit|s']),
    P('Wassertest (Wa.T.)', ['Wassertest']),
    P('Spurlautprüfung (Sp)', ['Nase', 'Spurlaut|l', 'Spurwille', 'Spursicherheit']),
    P('Bodenjagd-Eignung (BhFK/95)', ['Arbeit am Bau']),
    P('Stöberprüfung (St)', ['Stöbern|z']),
    P('Waldsuche (WaS)', ['Waldsuche|z']),
    P('Stöbern im Jagdbetrieb (StiJ)', ['Stöbern|z']),
    P('Stöberjagd Schwarzwild (ESw)', ['Stöbern an Schwarzwild|z']),
    P('Schwarzwild Natur (SauN)', ['Arbeit an Schwarzwild|z']),
    P('Vp / VpoSp', ['Führigkeit|g', 'Ablegen und Schussruhe|g', 'Benehmen am Stand|g', 'Stöbern|z', 'Nase', 'Spurlaut|l', 'Spurwille', 'Spursicherheit']),
    P('Internationale Vp (IntVp)', ['Übung']),
    P('Bodenjagd Natur (BhN)', ['Arbeit am Bau']),
    P('Kaninchenschleppe/Herausziehen (KSchlH)', ['Herausziehen']),
    P('Kaninchensprengen (KSpN)', ['Kaninchensprengen']),
    P('BHP 1 Gehorsam', ['Führigkeit|g', 'Folgsamkeit', 'Ablegen', 'Verhalten bei Geräuschen', 'Verhalten gegenüber Menschen', 'Verhalten im Straßenverkehr']),
    P('BHP 2', ['Hundeführersuche', 'Warten']),
    P('BHP 3', ['Wasserfreude']),
    P('BHPS 1', ['Warten im Auto', 'Verhalten in der Menschengruppe', 'Gehorsam aus der Bewegung unter Ablenkung', 'Vorausschicken mit Halt']),
    P('BHPS 2', ['Suchen auf der Fremdspur']),
    P('BHPS 3', ['Bringen|b']),
    P('Hindernislauf (HL)', ['Hindernislauf'])
  ]
};

const ERGEBNIS = ['gut geklappt', 'teils', 'nicht geklappt'];
const JN = ['ja', 'nein'];
const FELDER = {
  b:[['selbst', 'Selbstständig gebracht', JN], ['fallen', 'Fallen gelassen', JN], ['griff', 'Griff', ['passend', 'knautscht', 'zu lasch']],
     ['abgeben', 'Abgeben korrekt', JN], ['anschn', 'Angeschnitten oder vergraben', JN]],
  s:[['schuss', 'Schussfestigkeit', ['schussfest', 'leicht schussempfindlich', 'schussempfindlich', 'stark schussempfindlich', 'schussscheu']]],
  l:[['laut', 'Laut', ['spurlaut', 'sichtlaut', 'stumm', 'waidlaut', 'fraglich']]],
  g:[['leine', 'Gezeigt', ['angeleint', 'frei']]]
};

let wahl = {};            // Antworten im noch nicht gespeicherten Formular
const heute = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10); };
const deDatum = s => String(s).split('-').reverse().join('.');

function gewaehlt(){
  const liste = PRUEFUNGEN[H.D.wahl.rasse] || PRUEFUNGEN.dl;
  const p = liste.find(x => x.name === H.D.wahl.uPruef) || liste[0];
  return {liste, p, f:p.faecher.find(x => x.name === H.D.wahl.uFach) || p.faecher[0]};
}
function optionen(sel, namen, aktiv){
  sel.replaceChildren(...namen.map(n => new Option(n, n, false, n === aktiv)));
}
function chips(titel, key, werte){
  const kopf = document.createElement('div'); kopf.className = 'klbl'; kopf.textContent = titel;
  const box = document.createElement('div'); box.className = 'chips'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', titel);
  for (const w of werte) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = w;
    const setzen = () => { b.className = wahl[key] === w ? 'on' : ''; b.setAttribute('aria-pressed', wahl[key] === w); };
    // Zweiter Tipp nimmt die Auswahl wieder weg
    b.onclick = () => { if (wahl[key] === w) delete wahl[key]; else wahl[key] = w; [...box.children].forEach(x => x.setzen()); };
    b.setzen = setzen; setzen(); box.append(b);
  }
  return [kopf, box];
}
function formular(){
  const {liste, p, f} = gewaehlt();
  optionen($('#uPruef'), liste.map(x => x.name), p.name);
  optionen($('#uFach'), p.faecher.map(x => x.name), f.name);
  wahl = {};
  const box = $('#uFelder'); box.replaceChildren(...chips('Wie lief es?', 'ergebnis', ERGEBNIS));
  for (const [key, titel, werte] of FELDER[f.art] || []) box.append(...chips(titel, key, werte));
  if (f.art === 'z') box.insertAdjacentHTML('beforeend', '<label class="klbl" for="uDauer">Dauer in Minuten</label><input id="uDauer" type="number" min="1" max="600" inputmode="numeric">');
}

function zeigen(){
  const box = $('#uListe'); box.textContent = '';
  const alle = Object.values(H.D.liste).filter(e => e.kind === 'uebung' && !e.deleted && e.rasse === H.D.wahl.rasse)
    .sort((a, b) => b.datum.localeCompare(a.datum) || b.ts - a.ts);
  if (!alle.length) box.innerHTML = '<p class="kmeta">Noch keine Übung gespeichert.</p>';
  for (const e of alle) {
    const extra = Object.values(FELDER).flat().filter(([k]) => e.werte[k]).map(([k, titel]) => `${titel}: ${e.werte[k]}`);
    if (e.werte.dauer) extra.push(`Dauer: ${e.werte.dauer} min`);
    const el = document.createElement('div'); el.className = 'kitem';
    el.innerHTML = `<div class="i"><b>${esc(e.fach)}${e.werte.ergebnis ? ' · ' + esc(e.werte.ergebnis) : ''}</b>${esc(e.pruefung)} · ${esc(deDatum(e.datum))}`
      + (extra.length ? `<br>${esc(extra.join(' · '))}` : '') + (e.notiz ? `<br><span class="unotiz">${esc(e.notiz)}</span>` : '') + '<div class="acts"></div></div>';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Löschen';
    el.querySelector('.acts').append(b);
    armButton(b, 'Wirklich löschen?', () => { H.ablegen({id:e.id, kind:'uebung', ts:e.ts, upd:e.upd, deleted:true}); zeigen(); });
    box.append(el);
  }
}

$('#uPruef').onchange = e => { H.D.wahl.uPruef = e.target.value; delete H.D.wahl.uFach; H.merken(); formular(); };
$('#uFach').onchange = e => { H.D.wahl.uFach = e.target.value; H.merken(); formular(); };
$('#uSpeichern').onclick = () => {
  const {p, f} = gewaehlt(), datum = $('#uDatum').value, werte = {...wahl};
  const dauer = $('#uDauer') && Math.round(+$('#uDauer').value);
  if (dauer > 0) werte.dauer = dauer;
  if (!datum) return toast('Bitte ein Datum wählen.');
  if (!werte.ergebnis && !werte.schuss && !werte.laut) return toast('Bitte wählen, wie es lief.');
  const e = {id:newId(), kind:'uebung', rasse:H.D.wahl.rasse, pruefung:p.name, fach:f.name, datum, werte, notiz:$('#uNotiz').value.trim(), ts:Date.now()};
  if (!H.ablegen(e)) return;
  $('#uNotiz').value = ''; formular(); zeigen(); toast('Übung gespeichert.');
};

/* Umschalter Fährten / Übungen; hunde.js ruft RW.hundeNeu nach Rassenwechsel und Abgleich */
let rasse = null;
function modus(){
  const ueb = H.D.wahl.modus === 'ueb';
  $('#hFaehrten').hidden = ueb; $('#hUeb').hidden = !ueb;
  for (const b of $('#hModus').children) { const an = (b.dataset.m === 'ueb') === ueb; b.className = an ? 'on' : ''; b.setAttribute('aria-pressed', an); }
}
for (const b of $('#hModus').children) b.onclick = () => { H.D.wahl.modus = b.dataset.m; H.merken(); modus(); };
RW.hundeNeu = () => {
  modus();
  if (rasse !== H.D.wahl.rasse) { rasse = H.D.wahl.rasse; formular(); }   // sonst bleibt das halb ausgefüllte Formular stehen
  if (!$('#uDatum').value) $('#uDatum').value = heute();
  zeigen();
};
})();
