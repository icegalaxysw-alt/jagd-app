'use strict';
// node mettwurst-test.js – Auslesen des Wildfleisch-Aufklebers
const assert = require('assert');
const {lesen} = require('./mettwurst-lesen.js');

const HEUTE = new Date(2027, 0, 1);
const w = (t, y, x = 100) => ({t, x, y, h:30});
// Aufbau wie auf dem Aufkleber: Überschrift, Gewicht, Preis, Abgepackt, Inverkehrbringer
const blatt = (art, gewicht, datum) => [w(art, 200), w('Rücken', 310), w('Gewicht', 580), w('Stück', 580, 300),
  ...gewicht.split(' ').filter(Boolean).map((t, i) => w(t, 650, 100 + i * 80)), w('Preis', 750),
  ...'12 €'.split(' ').map((t, i) => w(t, 820, 100 + i * 80)), w('Abgepackt', 930), w('Haltbar', 930, 300),
  ...datum.split(' ').filter(Boolean).map((t, i) => w(t, 1000, 100 + i * 150)), w('Inverkehrbringer', 1110), w('4711', 1180),
  w('4°', 1270), w('-18°C', 1270, 200)];
const l = (a, g, d) => lesen(blatt(a, g, d), HEUTE);

assert.deepStrictEqual(l('REHWILD', '1,5 kg', '28.12.26'), {art:'reh', kg:1.5, datum:'2026-12-28'});
assert.strictEqual(l('SCHWARZWILD', '2', '').art, 'sau');
assert.strictEqual(l('DAMWILD', '', '').art, 'dam');
assert.strictEqual(l('ROTWILD', '', '').art, 'rot');
assert.strictEqual(l('SCHWARZW1LD', '', '').art, 'sau', 'kleiner Lesefehler');
assert.strictEqual(l('WILD', '', '').art, null, 'nicht eindeutig');
assert.strictEqual(l('REHWILD', '850 g', '').kg, 0.85);
assert.strictEqual(l('REHWILD', '850', '').kg, 0.85, 'große Zahl ohne Einheit = Gramm');
assert.strictEqual(l('REHWILD', '1.25kg', '').kg, 1.25);
assert.strictEqual(l('REHWILD', '1 , 5', '').kg, 1.5);
assert.strictEqual(l('REHWILD', '60', '').kg, null, 'weder kg noch Gramm plausibel');
assert.strictEqual(l('REHWILD', '', '').kg, null, 'Preis zählt nicht als Gewicht');
assert.strictEqual(l('REHWILD', '', '3.12.2026').datum, '2026-12-03');
assert.strictEqual(l('REHWILD', '', '30.12.').datum, '2026-12-30', 'ohne Jahr: nicht in der Zukunft');
assert.strictEqual(l('REHWILD', '', '28.12.26 28.12.27').datum, '2026-12-28', 'Abpackdatum, nicht Haltbarkeit');
assert.strictEqual(l('REHWILD', '', '31.02.26').datum, null);
assert.strictEqual(l('REHWILD', '', '').datum, null);
assert.deepStrictEqual(lesen([], HEUTE), {art:null, kg:null, datum:null});
// Ohne Feldbeschriftungen: nur Angaben mit Einheit
assert.strictEqual(lesen([w('2,5', 10), w('kg', 10, 160)], HEUTE).kg, 2.5);
assert.strictEqual(lesen([w('4711', 10)], HEUTE).kg, null);
// Zweiter, vergrößerter Durchgang geht vor; bleibt er leer, zählt der erste
const erst = blatt('REHWILD', '7 kg', '2912.26');
assert.deepStrictEqual(lesen(erst, HEUTE, {gewicht:'1,5 kg', datum:'28.12.26'}), {art:'reh', kg:1.5, datum:'2026-12-28'});
assert.deepStrictEqual(lesen(erst, HEUTE, {gewicht:'', datum:'2012'}), {art:'reh', kg:7, datum:null});
console.log('Mettwurst-Test bestanden');
