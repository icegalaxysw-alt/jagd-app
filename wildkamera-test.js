/* Test der Ampel-Rechenlogik mit erfundenen Fotos: node wildkamera-test.js (läuft nicht in der App). */
'use strict';
const assert = require('assert');
const {auswerten, jagdtag, zuletztText, bilanz, sichtungen, wetterKurz, wetterWirkung, ohneKuerzel, kameraKey} = require('./wildkamera.js');
const JETZT = Date.parse('2026-12-20T09:00:00Z');   // 10:00 Uhr Ortszeit
const f = (zeit, wildart = 'Reh', extra) => ({id:zeit + wildart, aufnahme_zeit:new Date(zeit).toISOString(), wildart, ...extra});
const vor = (tage, uhr, wildart, extra) => f(Date.parse(`2026-12-20T${uhr}:00+01:00`) - tage * 864e5, wildart, extra);
const art = (r, name) => r.arten.find(a => a.wildart === name);
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

test('Batterie-Kürzel AA fällt auch ohne Leerzeichen weg', () => {
  for (const n of ['Malbaum', 'Malbaum AA', 'MalbaumAA', 'MALBAUMAA', 'MALBAUM AA 5']) assert.equal(kameraKey(n), 'MALBAUM', n);
  assert.equal(ohneKuerzel('MalbaumAA'), 'Malbaum');
  assert.equal(ohneKuerzel('Kirrung 2'), 'Kirrung 2');
});
test('Vogel zählt nicht in der Ampel', () => assert.equal(auswerten([vor(1, '18:00', 'Vogel')], JETZT).arten.length, 0));
test('keine Daten: grau', () => {
  const r = auswerten([], JETZT);
  assert.equal(r.farbe, 'grau'); assert.equal(r.arten.length, 0); assert.equal(r.erstes, null);
});
test('1 Tag: Reh noch grau', () => {
  const r = auswerten([vor(1, '18:00')], JETZT);
  assert.equal(r.farbe, 'grau'); assert.equal(r.fertig, false); assert.equal(art(r, 'Reh').farbe, 'grau');
});
test('kurz vor und genau nach 4 Tagen Laufzeit', () => {
  const start = Date.parse('2026-12-10T18:00:00+01:00');
  const l = [0, 1, 2, 3].map(t => f(start + t * 864e5));
  assert.equal(auswerten(l, start + 4 * 864e5 - 6e4).farbe, 'grau');
  assert.equal(auswerten(l, start + 4 * 864e5).farbe, 'gruen');
});
test('Laufzeit zählt ab dem ersten echten Foto, auch Fehlauslöser', () => {
  const r = auswerten([vor(5, '12:30', 'Fehlauslöser'), vor(1, '18:00')], JETZT);
  assert.equal(r.fertig, true); assert.notEqual(art(r, 'Reh').farbe, 'grau');
});
test('Schwarzwild ab dem ersten Besuch, sinkt rasch', () => {
  const zeit = Date.parse('2026-12-15T22:10:00+01:00'), l = [f(zeit, 'Schwarzwild')], nach = h => auswerten(l, zeit + h * 36e5).farbe;
  assert.equal(nach(1), 'gruen'); assert.equal(nach(36), 'gruen'); assert.equal(nach(37), 'gelb');
  assert.equal(nach(72), 'gelb'); assert.equal(nach(73), 'rot');
});
test('Schwarzwild 2 Nächte da, dann weg', () => {
  const l = [vor(7, '20:00', 'Reh'), vor(5, '22:00', 'Schwarzwild'), vor(4, '23:00', 'Schwarzwild')];
  const a = art(auswerten(l, JETZT), 'Schwarzwild');
  assert.equal(a.tage, 2); assert.equal(a.farbe, 'rot');
});
test('Reh wirkt länger nach als Schwarzwild', () => {
  const l = []; for (let t = 4; t <= 14; t++) l.push(vor(t, '18:00', 'Reh'), vor(t, '22:00', 'Schwarzwild'));
  const r = auswerten(l, JETZT);
  assert.equal(art(r, 'Reh').farbe, 'gelb'); assert.equal(art(r, 'Schwarzwild').farbe, 'rot');
});
test('Mitternacht: 23:50 und 00:10 = ein Besuch, 22:00 und 03:00 = zwei Besuche an einem Tag', () => {
  let a = art(auswerten([vor(2, '23:50'), vor(1, '00:10')], JETZT), 'Reh');
  assert.equal(a.besuche.length, 1); assert.equal(a.tage, 1);
  a = art(auswerten([vor(2, '22:00'), vor(1, '03:00')], JETZT), 'Reh');
  assert.equal(a.besuche.length, 2); assert.equal(a.tage, 1);
});
test('Serie wird ein Besuch, andere Wildart dazwischen stört nicht', () => {
  const r = auswerten([vor(1, '18:00'), vor(1, '18:20'), vor(1, '18:25', 'Fuchs'), vor(1, '18:45'), vor(1, '19:30')], JETZT);
  assert.equal(art(r, 'Reh').besuche.length, 2); assert.equal(art(r, 'Fuchs').besuche.length, 1);
});
test('Testfotos, fragliche Zeit, Mensch usw. zählen nicht', () => {
  const l = [vor(6, '18:00', 'Reh', {testfoto:'true'}), vor(6, '18:00', 'Reh', {zeit_pruefen:'true'}), {id:'x', aufnahme_zeit:null, wildart:'Reh'},
    f('2027-03-01T10:00:00Z')];
  assert.equal(auswerten(l, JETZT).erstes, null);
  const r = auswerten(['Mensch', 'Fahrzeug', 'Fehlauslöser', 'unbekannt', 'Reh- oder Damwild', '', null].map((w, i) => vor(5, '18:0' + i, w)), JETZT);
  assert.equal(r.arten.length, 0); assert.equal(r.farbe, 'grau'); assert.equal(r.unklar, 4);
});
test('Ortszeit: Sommer- und Winterzeit, Tagesgrenze ist Mittag', () => {
  assert.equal(jagdtag(Date.parse('2026-07-01T09:59:00Z')) + 1, jagdtag(Date.parse('2026-07-01T10:00:00Z')));
  assert.equal(jagdtag(Date.parse('2026-12-01T10:59:00Z')) + 1, jagdtag(Date.parse('2026-12-01T11:00:00Z')));
});
test('Zuletzt-Text', () => {
  assert.equal(zuletztText(Date.parse('2026-12-19T22:10:00+01:00'), JETZT), 'gestern 22:10 Uhr');
  assert.equal(zuletztText(Date.parse('2026-12-20T00:10:00+01:00'), JETZT), 'heute 00:10 Uhr');
  assert.equal(zuletztText(Date.parse('2026-12-15T07:05:00+01:00'), JETZT), 'am 15.12. 07:05 Uhr');
});
test('Nur die letzten 14 Tage, nie mehr Tage da als gezählt', () => {
  const l = []; for (let t = 0; t <= 30; t++) l.push(vor(t, '05:00'));
  const r = auswerten(l, JETZT);
  assert.equal(r.tageGesamt, 14); assert.equal(art(r, 'Reh').tage, 14);
});
test('Karte: beste Aussicht zählt, bei Gleichstand Schwarzwild zuerst', () => {
  const l = []; for (let t = 1; t <= 6; t++) l.push(vor(t, '18:00', 'Fuchs'));
  l.push(vor(1, '22:00', 'Schwarzwild'));
  const r = auswerten(l, JETZT);
  assert.equal(r.farbe, 'gruen'); assert.equal(r.arten[0].wildart, 'Schwarzwild');
});

/* ---------- Stufe (c) ---------- */
// erfundener Sonnenstand: Aufgang 8 Uhr, Untergang 16 Uhr (Winterzeit)
const sonne = d => { const t = Date.parse(d.toISOString().slice(0, 10) + 'T00:00:00+01:00'); return {rise:t + 8 * 36e5, set:t + 16 * 36e5}; };
const zeit = (l, name) => art(auswerten(l, JETZT, {sonne}), name).zeit;
const besuche = (n, uhr, w) => Array.from({length:n}, (_, i) => vor(i + 1, uhr, w));
test('Uhrzeit: Startwert je Wildart, relativ zu Sonnenauf- und -untergang', () => {
  assert.equal(zeit(besuche(1, '18:00', 'Dachs'), 'Dachs').von, 16);          // kurz nach Sonnenuntergang
  const sau = zeit(besuche(1, '12:30', 'Schwarzwild'), 'Schwarzwild');        // Studie: Gipfel um Mitternacht
  assert.ok(sau.von >= 20 && sau.von <= 23, 'sau ' + sau.von);
  assert.equal(sau.quelle, 'start'); assert.equal(sau.beleg, true);
});
test('Uhrzeit: ab 5 eigenen Besuchen halb und halb, danach eigene', () => {
  const wenig = zeit(besuche(1, '11:30', 'Schwarzwild'), 'Schwarzwild'), viel = zeit(besuche(10, '11:30', 'Schwarzwild'), 'Schwarzwild');
  assert.notEqual(wenig.von, viel.von); assert.ok(viel.von >= 9 && viel.von <= 11, 'viel ' + viel.von);
  assert.equal(zeit(besuche(5, '11:30', 'Schwarzwild'), 'Schwarzwild').quelle, 'gemischt');
  assert.equal(viel.quelle, 'eigen');
});
test('Uhrzeit ohne Belege (Damwild, Waschbär): erst ab 3 eigenen Besuchen', () => {
  for (const w of ['Damwild', 'Waschbär']) {
    assert.equal(zeit(besuche(2, '18:00', w), w), null);
    const z = zeit(besuche(3, '18:00', w), w); assert.equal(z.quelle, 'eigen'); assert.equal(z.beleg, false); assert.ok(z.von >= 16 && z.von <= 18);
  }
});
test('Schwarzwild: ab 3 Pausen zählt die übliche Pause dieser Kamera', () => {
  const basis = Date.parse('2026-12-01T22:00:00+01:00');
  const l = [0, 2, 4, 6].map(t => f(basis + t * 864e5, 'Schwarzwild')), letzt = basis + 6 * 864e5;
  const r = h => art(auswerten(l, letzt + h * 36e5), 'Schwarzwild');
  assert.equal(r(1).pause, 48); assert.equal(r(48).farbe, 'gruen'); assert.equal(r(49).farbe, 'gelb');
  assert.equal(r(96).farbe, 'gelb'); assert.equal(r(97).farbe, 'rot');
  const zwei = art(auswerten(l.slice(1), letzt + 40 * 36e5), 'Schwarzwild');
  assert.equal(zwei.pause, null); assert.equal(zwei.farbe, 'gelb');
});
test('Schwarzwild: übliche Pause bleibt zwischen 24 und 72 Stunden', () => {
  const basis = Date.parse('2026-12-01T22:00:00+01:00'), p = tage => {
    const l = [0, 1, 2, 3].map(t => f(basis + t * tage * 864e5, 'Schwarzwild'));
    return art(auswerten(l, basis + 3 * tage * 864e5 + 36e5), 'Schwarzwild').pause;
  };
  assert.equal(p(5), 72); assert.equal(p(0.9), 24);
});
const sitz = (tage, gesehen = [], g = 'gruen', extra) => ({id:'a' + tage, kamera_standort_id:'k1', deleted:false,
  von:new Date(vor(tage, '17:00').aufnahme_zeit).toISOString(), bis:new Date(vor(tage, '19:00').aufnahme_zeit).toISOString(),
  gesehen, gezeigt:{Reh:{g, a:g}}, ...extra});
const keine = () => [];
const taeglich = Array.from({length:8}, (_, i) => vor(i + 1, '22:00'));
const mitBilanz = ansitze => art(auswerten(taeglich, JETZT, {bilanz:bilanz(ansitze, keine)}), 'Reh');
test('Rückmeldung: 3 Ansitze ohne Treffer machen aus Grün Gelb, Treffer heben wieder an', () => {
  assert.equal(mitBilanz([]).farbe, 'gruen');
  assert.equal(mitBilanz([sitz(1), sitz(2)]).farbe, 'gruen');
  const a = mitBilanz([sitz(1), sitz(2), sitz(3)]);
  assert.equal(a.farbe, 'gelb'); assert.equal(a.grund, 'gruen'); assert.deepEqual([a.bilanz.n, a.bilanz.treffer], [3, 0]);
  assert.equal(mitBilanz([sitz(1), sitz(2), sitz(3), sitz(4, [{wildart:'Reh'}])]).farbe, 'gruen');
});
test('Rückmeldung: höchstens eine Stufe, nur Ansitze mit Grün nach Fotos, gelöschte zählen nicht', () => {
  assert.equal(mitBilanz(Array.from({length:30}, (_, i) => sitz(i + 1))).farbe, 'gelb');
  assert.equal(mitBilanz([1, 2, 3].map(t => sitz(t, [], 'gelb'))).farbe, 'gruen');
  assert.equal(mitBilanz([1, 2, 3].map(t => sitz(t, [], 'gruen', {deleted:true}))).farbe, 'gruen');
});
test('Fehlansitz zählt halb, wenn die Art in der Nacht außerhalb der Sitzzeit da war', () => {
  const nachts = () => [1, 2, 3].map(t => vor(t, '23:00'));
  const b = bilanz([sitz(1), sitz(2), sitz(3)], nachts);
  assert.equal(b.Reh.gewicht, 1.5); assert.equal(b.Reh.n, 3);
  assert.equal(bilanz([sitz(1)], () => [vor(1, '18:00')]).Reh.gewicht, 1);   // während der Sitzzeit: voll
  assert.equal(bilanz([sitz(1)], () => [vor(2, '23:00')]).Reh.gewicht, 1);   // andere Nacht: voll
});
test('Sichtung ohne Kamerafoto zählt als Besuch, mit Foto nicht doppelt', () => {
  const a = [sitz(2, [{wildart:'Reh', zeit:vor(2, '18:00').aufnahme_zeit}])];
  assert.equal(sichtungen(a, []).length, 1);
  assert.equal(sichtungen(a, [vor(2, '17:10')]).length, 0);
  assert.equal(sichtungen(a, [vor(2, '17:10', 'Fuchs')]).length, 1);
  const r = auswerten([vor(5, '12:30', 'Fehlauslöser')], JETZT, {sichtungen:sichtungen(a, [])});
  assert.equal(art(r, 'Reh').besuche.length, 1); assert.equal(r.letztes, Date.parse(vor(5, '12:30').aufnahme_zeit));
  assert.equal(art(auswerten([], JETZT, {sichtungen:[{t:JETZT - 36e5, w:'Schwarzwild'}]}), 'Schwarzwild').farbe, 'gruen');
});
const wx = x => ({maxT:5, nachtMin:2, regen:0, wind:1, ...x});
test('Wetter: nur die genannten Wildarten, sonst höchstens Hinweis', () => {
  const stufe = (w, x, monat = 7) => (wetterWirkung(w, wx(x), monat) || {stufe:0}).stufe;
  assert.equal(stufe('Reh', {maxT:28}), 1); assert.equal(stufe('Reh', {wind:5}), 1); assert.equal(stufe('Reh', {wind:5}, 12), 0);
  assert.equal(stufe('Schwarzwild', {maxT:28}), 1); assert.equal(stufe('Schwarzwild', {maxT:28, regen:4}), 0);
  assert.equal(stufe('Hase', {wind:3.5}), 1); assert.equal(stufe('Hase', {nachtMin:17}), 1);
  assert.equal(stufe('Marder', {nachtMin:-4}), 1); assert.equal(stufe('Marderhund', {nachtMin:-4}), 1);
  for (const w of ['Rotwild', 'Damwild', 'Fuchs', 'Dachs', 'Waschbär']) assert.equal(stufe(w, {maxT:30, nachtMin:-9, wind:9}), 0);
  assert.equal(wetterWirkung('Reh', null, 7), null);
});
test('Wetter: höchstens eine Stufe schlechter, ohne Wetter alles wie bisher', () => {
  const l = [vor(0, '01:00', 'Schwarzwild')], f1 = w => art(auswerten(l, JETZT, {wetter:w}), 'Schwarzwild');
  assert.equal(f1(null).farbe, 'gruen'); assert.equal(f1(wx({maxT:35})).farbe, 'gelb'); assert.equal(f1(wx({maxT:35})).wetter.text, 'Hitze ohne Regen');
});
test('Wetter aus Stundenwerten', () => {
  const tag = Date.parse('2026-12-20T00:00:00+01:00'), std = Array.from({length:48}, (_, i) => i);
  const w = wetterKurz({time:std.map(i => tag / 1000 + i * 3600), temperature_2m:std.map(i => i === 14 ? 9 : i === 28 ? -3 : 1),
    precipitation:std.map(i => i === 20 || i === 40 ? 2 : 0), wind_speed_10m:std.map(() => 2)}, tag);
  assert.deepEqual(w, {maxT:9, nachtMin:-3, regen:2, wind:2});
  assert.equal(wetterKurz({time:[], temperature_2m:[], precipitation:[], wind_speed_10m:[]}, tag), null);
});
console.log(`\n${n} Tests bestanden.`);
