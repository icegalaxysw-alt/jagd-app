'use strict';
// Test: node jagdzeiten-test.js   (prüft „heute offen / Schonzeit“ an Stichtagen)
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'jagdzeiten.js'), 'utf8'), ctx);
const {status, ARTEN} = ctx.JAGDZEITEN;
const s = (art, klasse, tag) => {
  const z = ARTEN.find(a => a.name === art).zeilen.find(k => k.name === klasse);
  assert(z, art + ' / ' + klasse);
  return status(z, tag).art;
};
// [Art, Klasse, MMTT, erwartet]
for (const [a, k, t, soll] of [
  ['Rehwild', 'Schmalrehe', 515, 'offen'], ['Rehwild', 'Schmalrehe', 516, 'zu'], ['Rehwild', 'Schmalrehe', 901, 'offen'],
  ['Rehwild', 'Rehböcke', 101, 'offen'], ['Rehwild', 'Rehböcke', 201, 'zu'],
  ['Damwild', 'Kälber, Alttiere', 831, 'zu'], ['Feldhase', '', 101, 'zu'], ['Feldhase', '', 1231, 'offen'],
  ['Fuchs', 'Altfüchse', 301, 'zu'], ['Fuchs', 'Jungfüchse', 301, 'offen'],
  ['Mauswiesel', '', 101, 'zu'], ['Steinmarder und Baummarder', '', 228, 'offen'], ['Steinmarder und Baummarder', '', 301, 'zu'],
  ['Wolf', 'alle Alter: Schnellabschuss', 101, 'bedingt'], ['Wolf', 'alle Alter: Schnellabschuss', 630, 'zu'],
  ['Wolf', 'Altwölfe: Interventionsgebiet', 1031, 'zu'], ['Wolf', 'Altwölfe: Interventionsgebiet', 229, 'bedingt'],
  ['Ringeltaube', 'Alttauben', 901, 'bedingt'], ['Ringeltaube', 'Alttauben', 1101, 'offen'], ['Ringeltaube', 'Alttauben', 221, 'bedingt'],
  ['Ringeltaube', 'Alttauben', 501, 'zu'], ['Ringeltaube', 'Jungtauben', 501, 'offen'], ['Ringeltaube', 'Jungtauben', 301, 'bedingt'],
  ['Höckerschwan', '', 101, 'bedingt'], ['Nonnengans', '', 101, 'bedingt'], ['Nonnengans', '', 201, 'zu'],
  ['Graugans', '', 215, 'offen'], ['Graugans', '', 216, 'zu']
]) assert.strictEqual(s(a, k, t), soll, `${a} ${k} am ${t}`);
console.log('OK: Jagdzeiten an den Stichtagen richtig.');
