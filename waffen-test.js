/* Test der Drallformel: node waffen-test.js (läuft nicht in der App). Prüfwerte aus PLAN-Waffen.md, Abschnitt 3. */
'use strict';
const assert = require('assert');
const {stabilitaet, noetigerDrall, schaetzeLaenge, v0Lauf, stufe, drallMm, zahl, KALIBER, zollText, kaliberFuer, drallFuer, muniWerte, keineJagd, mischen, teilFehler, datenAus, topMuni} = require('./waffen.js');
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok  ' + name); };
const nah = (ist, soll, tol = .006) => assert.ok(Math.abs(ist - soll) <= tol, `${ist} statt ${soll}`);
// Beispielgeschoss: 180 grain, .308, 1,180 Zoll
const G = {gewicht:180 * .06479891, kaliber:.308 * 25.4, laenge:1.18 * 25.4};

test('Beispiel aus Wikipedia: 12,08 Zoll ergibt 2,0', () => nah(stabilitaet({...G, drall:12.08 * 25.4}), 2));
test('Drall 279 und 356 mm', () => { nah(stabilitaet({...G, drall:279}), 2.42); nah(stabilitaet({...G, drall:356}), 1.49); });
test('Geschwindigkeit wirkt nur schwach', () => {
  nah(stabilitaet({...G, drall:279, v:823}), 2.39); nah(stabilitaet({...G, drall:279, v:795}), 2.36);
});
test('Kälte senkt die Stabilität', () => nah(stabilitaet({...G, drall:279, v:823, temp:-10}), 2.18));
test('10 % längeres Geschoss', () => nah(stabilitaet({...G, laenge:G.laenge * 1.1, drall:279}), 1.84));
test('Unter Schallgeschwindigkeit bleibt die Korrektur gleich', () =>
  assert.equal(stabilitaet({...G, drall:279, v:300}), stabilitaet({...G, drall:279, v:250})));
test('Kunststoffspitze: kürzerer Metallteil erhöht den Wert', () =>
  assert.ok(stabilitaet({...G, drall:279, ohneSpitze:G.laenge - 3}) > stabilitaet({...G, drall:279})));
test('Nötiger Drall ergibt genau den Zielwert', () => {
  const x = {...G, drall:279, v:823}; nah(stabilitaet({...x, drall:noetigerDrall(x)}), 1.5, 1e-9);
});
test('Schätzung der Länge schließt bekannte Geschosse ein', () => {
  const drin = (l, [a, b]) => assert.ok(l > a && l < b, `${l} nicht in ${a}–${b}`);
  drin(G.laenge, schaetzeLaenge(G.gewicht, G.kaliber, false));
  drin(1.052 * 25.4, schaetzeLaenge(87 * .06479891, .243 * 25.4, false));       // Berger 87 gr VLD Hunting
});
test('Bleifrei wird länger geschätzt', () => assert.ok(schaetzeLaenge(10, 7.82, true)[0] > schaetzeLaenge(10, 7.82, false)[0]));
test('Lauflänge', () => { assert.equal(v0Lauf(820, 600, 500), 795); assert.equal(v0Lauf(820, NaN, 500), 820); assert.equal(v0Lauf(820, 600, NaN), 820); });
test('Grenzen der Farben', () => assert.deepEqual([1.5, 1.49, 1.3, 1.29, 1, .99].map(s => stufe(s).farbe), ['gruen', 'gelb', 'gelb', 'orange', 'orange', 'rot']));
test('Eingaben: mm, Zoll, Komma, Unsinn', () => {
  assert.equal(drallMm('279'), 279); nah(drallMm('11'), 279.4, 1e-9); nah(drallMm('1:9,5'), 241.3, 1e-9);
  assert.equal(zahl('11,7'), 11.7); assert.ok(Number.isNaN(zahl(''))); assert.ok(Number.isNaN(zahl('abc'))); assert.ok(Number.isNaN(drallMm(undefined)));
});
test('14 Kaliber', () => assert.equal(Object.keys(KALIBER).length, 14));
const DATEN = {modelle:[{id:'a', hinweis:null}, {id:'b', hinweis:'Kaliberliste unvollständig'}, {id:'c', hinweis:null}],
  laeufe:[{modell_id:'a', kaliber:'.308 Win', drall_mm:'279'}, {modell_id:'a', kaliber:'.22 Hornet', drall_mm:null}, {modell_id:'b', kaliber:'.223 Rem', drall_mm:229}]};
test('Drall als 1:x in Zoll', () => assert.deepEqual([279, 220, '241', null].map(zollText), ['11', '8,7', '9,5', '']));
test('Kaliber zum Modell, ohne vollständige Daten alle 14', () => {
  assert.deepEqual(kaliberFuer(DATEN, 'a'), ['.22 Hornet', '.308 Win']);
  for (const id of ['b', 'c', '']) assert.equal(kaliberFuer(DATEN, id).length, 14);
});
test('Drall-Vorschlag: Modell, unbekannt, freie Eingabe', () => {
  assert.equal(drallFuer(DATEN, 'a', '.308 Win'), '11'); assert.equal(drallFuer(DATEN, 'a', '.22 Hornet'), '');
  assert.equal(drallFuer(DATEN, 'b', '.308 Win'), ''); assert.equal(drallFuer(DATEN, '', '.308 Win'), '11');
});
test('Munition füllt die Felder, Fehlendes bleibt leer', () => assert.deepEqual(
  muniWerte({gewicht_g:'9.72', v0:914, messlauf_mm:610, bleifrei:false, laenge_mm:'30.56', ohne_spitze_mm:null}),
  {gewicht:'9,72', v0:'914', messlauf:'610', bauart:'blei', laenge:'30,56', ohne:''}));
const M = (id, sorte, g, v0, extra = {}) => ({id, sorte, hersteller:'X', kaliber:'.308 Win', gewicht_g:String(g), v0:v0 && String(v0), messlauf_mm:null, bleifrei:false, laenge_mm:null, ohne_spitze_mm:null, ...extra});
const LISTE = [M('a', 'Jagd', 9.7, 860), M('b', 'Jagd', 11.7, 800), M('c', 'Match', 11.7, 900), M('d', 'Jagd', 11.7, null), M('e', 'Frei', 9.7, 850, {bleifrei:true}),
  M('f', 'Lang', 11.7, 900, {laenge_mm:'60'}), M('g', 'Anderes Kaliber', 11.7, 900, {kaliber:'.30-06'})];
const ids = (o, n) => topMuni(LISTE, {kal:'.308 Win', drall:254, ...o}, n).map(x => x.m.id);
test('Top 10: sichere zuerst, dann nach Energie, ohne fehlende V0, Instabile, Übung und andere Kaliber', () => assert.deepEqual(ids({}), ['a', 'e', 'b']));
test('Top 10: bleifrei, Übungsmunition, Anzahl', () => {
  assert.deepEqual(ids({frei:true}), ['e']); assert.deepEqual(ids({alle:true}), ['a', 'e', 'c', 'b']); assert.deepEqual(ids({}, 1), ['a']);
});
test('Top 10: nach Drall-Reserve absteigend, zu langsamer Drall ergibt nichts', () => {
  const sg = topMuni(LISTE, {kal:'.308 Win', drall:254, nach:'sg'}).filter(x => x.sicher).map(x => x.sg); assert.deepEqual(sg, [...sg].sort((a, b) => b - a));
  assert.deepEqual(ids({drall:600}), []);
});
test('Übungsmunition am Namen', () => {
  for (const s of ['Cineshot 9,5 g', 'Vollmantel BT', 'ELD Match', 'Scenar-L OTM']) assert.ok(keineJagd({sorte:s}), s);
  for (const s of ['Match-Jagd 10,9 g', 'Teilmantel', 'Subsonic HP', 'Evolution']) assert.ok(!keineJagd({sorte:s}), s);
});
test('Falsche Längen von Sellier & Bellot werden nicht benutzt', () => {
  const m = M('s', 'eXergy', 11.7, 795, {bleifrei:true, laenge_mm:'25.9', laenge_quelle:'sellier-bellot.cz, Herstellerangabe'});
  assert.equal(muniWerte(m).laenge, ''); assert.ok(!topMuni([m], {kal:'.308 Win', drall:279}).some(x => x.sicher));
});
test('Abgleich: nicht hochgeladene Einträge bleiben, der Rest kommt vom Server', () => {
  const lokal = {a:{id:'a', name:'lokal'}, b:{id:'b', name:'alt'}, c:{id:'c', name:'neu, offen'}, weg:{id:'weg', name:'nur lokal'}};
  const neu = mischen(lokal, [{id:'a', name:'Server'}, {id:'b', name:'neu vom Server'}], {a:true, c:true});
  assert.deepEqual(Object.keys(neu).sort(), ['a', 'b', 'c']);
  assert.equal(neu.a.name, 'lokal'); assert.equal(neu.b.name, 'neu vom Server'); assert.equal(neu.c.name, 'neu, offen');
});
test('Teil ohne oder mit zu langem Namen wird abgelehnt', () => {
  assert.ok(teilFehler({name:'  '})); assert.equal(teilFehler({name:'Mein Glas'}), ''); assert.ok(teilFehler({name:'x'.repeat(101)}));
});
test('Gespeichert werden nur die Felder der Art, leere fallen weg', () => {
  assert.deepEqual(datenAus('optik', {vergroesserung:' 2-12x50 ', absehen:'', klick:'1', akku:'x'}), {vergroesserung:'2-12x50', klick:'1'});
  assert.deepEqual(datenAus('waffe', {laeufe:[{kaliber:'.308 Win', drall:'11', lauf:'520'}, {kaliber:'', drall:' ', lauf:''}]}), {laeufe:[{kaliber:'.308 Win', drall:'11', lauf:'520'}]});
  assert.deepEqual(datenAus('sonstiges', {akku:'x'}), {});
});
console.log(`${n} Tests bestanden.`);
/* Auswahllisten, Drilling, Zielfernrohre */
{
  const assert = require('assert'), {auswahl, laufKaliber, datenAus, ARTEN, KALIBER} = require('./waffen.js');
  const d = {modelle:[{id:'b', hersteller:'Blaser', modell:'R8'}], laeufe:[{modell_id:'b', kaliber:'.308 Win'}], sd:[{hersteller:'Stalon', modell:'XS108'}],
    optik:[{hersteller:'Zeiss', modell:'V8 1.1-8x24', aktuell:true}, {hersteller:'Zeiss', modell:'Terra 3X 3-9x42', aktuell:false}]};
  assert.deepStrictEqual(auswahl(d, 'sd', 'Stalon'), {hersteller:['Stalon'], modelle:[['XS108', 'XS108']]});
  assert.deepStrictEqual(auswahl(d, 'optik', 'Zeiss').modelle, [['Terra 3X 3-9x42', 'Terra 3X 3-9x42 (früher)'], ['V8 1.1-8x24', 'V8 1.1-8x24']]);
  assert.deepStrictEqual(auswahl(null, 'waffe', ''), {hersteller:[], modelle:[]});
  assert.deepStrictEqual(laufKaliber(d, 'waffe', 'b'), ['.308 Win']);
  assert.strictEqual(laufKaliber(d, 'drilling').length, 3 + Object.keys(KALIBER).length);
  assert.strictEqual(ARTEN.drilling[0], 'Drilling');
  assert.deepStrictEqual(datenAus('drilling', {laeufe:[{kaliber:'Schrot 12'}, {}, {kaliber:'7x65R'}]}), {laeufe:[{kaliber:'Schrot 12'}, {}, {kaliber:'7x65R'}]});
  assert.deepStrictEqual(datenAus('drilling', {laeufe:[{}, {}, {}]}), {});
  console.log('OK: Auswahllisten und Drilling');
}
/* Sets */
{
  const assert = require('assert'), {laeufeVon, passendeMuni, setsMit, setRechner, teilFehler, datenAus} = require('./waffen.js');
  const teile = {w:{id:'w', art:'waffe', name:'R8', hersteller:'Blaser', modell:'R8', daten:{laeufe:[{kaliber:'.308 Win', drall:'11', lauf:'520'}]}},
    d:{id:'d', art:'drilling', name:'Drill', daten:{laeufe:[{kaliber:'Schrot 12'}, {}, {kaliber:'7x65R'}]}},
    m:{id:'m', art:'muni', name:'Evo', hersteller:'RWS', modell:'Evo', daten:{kaliber:'.308 Win', gewicht:'11,9', v0:'800', v0_selbst:'780'}},
    s:{id:'s', art:'set', name:'Ansitz', daten:{lauf:'w:0', muni:'m'}}, weg:{id:'weg', art:'waffe', name:'x', geloescht:true, daten:{laeufe:[{kaliber:'.308 Win'}]}}};
  const daten = {modelle:[{id:'r8', hersteller:'Blaser', modell:'R8'}], muni:[], sd:[]};
  assert.deepStrictEqual(laeufeVon(teile).map(x => x.text), ['R8 – .308 Win', 'Drill – Lauf 1: Schrot 12', 'Drill – Lauf 3: 7x65R']);
  assert.deepStrictEqual(passendeMuni(teile, '.308 Win').map(t => t.id), ['m']);
  assert.deepStrictEqual(passendeMuni(teile, '7x65R'), []);
  assert.deepStrictEqual(setsMit(teile, 'w').map(t => t.name), ['Ansitz']);
  const r = setRechner(teile, teile.s, daten);
  assert.deepStrictEqual([r.modell, r.kal, r.drall, r.lauf, r.gewicht, r.v0, r.messlauf, r.sd], ['r8', '.308 Win', '11', '520', '11,9', '780', '', false]);
  assert.strictEqual(setRechner(teile, {daten:{lauf:'d:0'}}, daten), null);   // Schrotlauf
  assert.strictEqual(teilFehler({art:'set', name:'A'}), 'Bitte Waffe und Lauf wählen');
  assert.deepStrictEqual(datenAus('set', {lauf:'w:0', muni:'', name:'A'}), {lauf:'w:0'});
  console.log('OK: Sets');
}
/* Einschießdaten */
{
  const assert = require('assert'), {datenAus, schussFehler, schuesseVon, schussText} = require('./waffen.js');
  const gut = {datum:'2026-12-27', entfernung:'100', hochtief:'hoch', hoch_cm:'4', seite:'', seite_cm:'', sd:'1', nacht:'', set:'s'};
  assert.strictEqual(schussFehler(gut), '');
  assert.strictEqual(schussFehler({...gut, datum:''}), 'Bitte ein Datum wählen');
  assert.strictEqual(schussFehler({...gut, entfernung:'0'}), 'Bitte die Entfernung in Metern eintragen');
  assert.strictEqual(schussFehler({...gut, hochtief:''}), 'Bitte bei hoch/tief Richtung und cm zusammen eintragen');
  assert.strictEqual(schussFehler({...gut, seite:'links'}), 'Bitte bei links/rechts Richtung und cm zusammen eintragen');
  assert.strictEqual(schussFehler({...gut, hoch_cm:'-2'}), 'Bitte bei hoch/tief Richtung und cm zusammen eintragen');
  assert.strictEqual(schussFehler({...gut, hochtief:'', hoch_cm:'0'}), '');
  assert.deepStrictEqual(datenAus('schiessen', gut), {set:'s', datum:'2026-12-27', entfernung:'100', hochtief:'hoch', hoch_cm:'4', sd:'1'});
  const z = (id, datum, x = {}) => ({id, art:'schiessen', geaendert:id, daten:{set:'s', datum, entfernung:'100'}, ...x});
  const teile = {a:z('a', '2026-01-05'), b:z('b', '2026-03-01'), c:z('c', '2026-03-01'), weg:z('d', '2026-05-01', {geloescht:true}), f:z('f', '2026-06-01', {daten:{set:'anderes'}})};
  assert.deepStrictEqual(schuesseVon(teile, 's').map(t => t.id), ['c', 'b', 'a']);
  assert.strictEqual(schussText({daten:datenAus('schiessen', {...gut, muni:'Evo', seite:'links', seite_cm:'1,5'})}), '100 m · 4 cm hoch · 1,5 cm links · mit Schalldämpfer · Evo');
  assert.strictEqual(schussText({daten:{entfernung:'50', hoch_cm:'0'}}), '50 m · Höhe passt');
  console.log('OK: Einschießdaten');
}
