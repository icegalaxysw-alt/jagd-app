/* Test der Ampel-Rechenlogik mit erfundenen Fotos: node wildkamera-test.js (läuft nicht in der App). */
'use strict';
const assert = require('assert');
const {auswerten, jagdtag, zuletztText} = require('./wildkamera.js');
const JETZT = Date.parse('2026-12-20T09:00:00Z');   // 10:00 Uhr Ortszeit
const f = (zeit, wildart = 'Reh', extra) => ({id:zeit + wildart, aufnahme_zeit:new Date(zeit).toISOString(), wildart, ...extra});
const vor = (tage, uhr, wildart, extra) => f(Date.parse(`2026-12-20T${uhr}:00+01:00`) - tage * 864e5, wildart, extra);
const art = (r, name) => r.arten.find(a => a.wildart === name);
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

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
  const r = auswerten(['Mensch', 'Fahrzeug', 'Fehlauslöser', 'unbekannt', '', null].map((w, i) => vor(5, '18:0' + i, w)), JETZT);
  assert.equal(r.arten.length, 0); assert.equal(r.farbe, 'grau'); assert.equal(r.unklar, 3);
});
test('Ortszeit: Sommer- und Winterzeit, Tagesgrenze ist Mittag', () => {
  assert.equal(jagdtag(Date.parse('2026-07-01T09:59:00Z')) + 1, jagdtag(Date.parse('2026-07-01T10:00:00Z')));
  assert.equal(jagdtag(Date.parse('2026-12-01T10:59:00Z')) + 1, jagdtag(Date.parse('2026-12-01T11:00:00Z')));
});
test('Uhrzeit erst ab 3 Besuchen, auch über Mitternacht', () => {
  assert.equal(art(auswerten([vor(1, '18:00'), vor(2, '18:00')], JETZT), 'Reh').uhrzeit, null);
  assert.equal(art(auswerten([vor(1, '23:10'), vor(2, '23:40'), vor(3, '00:20'), vor(4, '01:30')], JETZT), 'Reh').uhrzeit, '23–2 Uhr');
  assert.equal(art(auswerten([vor(1, '02:00'), vor(2, '08:00'), vor(3, '14:00'), vor(4, '20:00')], JETZT), 'Reh').uhrzeit, 'wechselt');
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
console.log(`\n${n} Tests bestanden.`);
