// Test der Rechenlogik: node einschiessen-test.js
const assert = require('assert'), R = require('./einschiessen-rechnen.js'), F = require('./einschiessen-foto.js');
const nah = (a, b, tol, t) => assert.ok(Math.abs(a - b) <= tol, `${t}: ${a} statt ${b}`);
nah(R.zahl('4,5'), 4.5, 0, 'Komma'); assert.ok(Number.isNaN(R.zahl('a')));
const m = R.mitte([{x:3, y:-2}, {x:5, y:-4}, {x:4, y:-3}, {x:30, y:30, aus:true}]);
assert.deepStrictEqual([m.x, m.y, m.n], [4, -3, 3]);
// 4 cm rechts, 3 cm tief auf 100 m bei 1 cm: 4 Klicks links, 3 hoch
let k = R.korrektur({m, d:100, wertH:1}); assert.deepStrictEqual([k.seite, k.hoehe], [-4, 3]);
// auf 50 m doppelt so viele Klicks, mit 4 cm Hochschuss
k = R.korrektur({m, soll:4, d:50, wertH:1}); assert.deepStrictEqual([k.seite, k.hoehe], [-8, 14]);
nah(R.KLICKWERTE.find(x => x[0] === 'moa4')[2], .727, .001, '¼ MOA');
nah(R.sollKurz({v0:800, visier:4.5, d:50}), -.33, .03, '50 für 100');
nah(R.sollKurz({v0:800, visier:4.5, d:100}), 0, 1e-9, '100');
nah(R.visierWeg(10, 500, 50), 1, 1e-9, 'Visierweg');
nah(R.wirkung(-6, -2, 2), 2, 1e-9, 'Wirkung');
// .308, 9,7 g, BC 0,4, V0 860: auf 300 m rund 620 bis 660 m/s, Fall bei 100-m-Fleck auf 200 m rund -7 bis -11 cm
const f = R.flugbahn({v0:860, bc:.4, visier:4.5, nullD:100, gramm:9.7});
const bei = d => f.zeilen.find(z => z.d === d);
nah(bei(100).y, 0, .05, 'Nullpunkt'); nah(bei(300).v, 640, 25, 'v300'); nah(bei(200).y, -11, 2, '200 m');
const g = R.gee({v0:860, bc:.4, visier:4.5}); nah(g.gee, 185, 20, 'GEE'); assert.ok(g.bis > g.gee);
// Foto: Entzerrung und Löcher auf einer künstlichen, schief fotografierten Scheibe
const eck = [[120, 90], [1010, 130], [990, 1400], [90, 1370]];
const H = F.homographie(F.MARKEN, eck), H2 = F.homographie(eck, F.MARKEN);
const p = F.abbild(H, [105, 148.5]), q = F.abbild(H2, p); nah(q[0], 105, 1e-6, 'x'); nah(q[1], 148.5, 1e-6, 'y');
const W = 1100, Hh = 1500, grau = new Uint8Array(W * Hh).fill(225);
const soll = [[140, 110], [150, 120], [62, 190]];   // Löcher in Seiten-mm
for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
  const [a, b] = F.abbild(H2, [x, y]);
  if (soll.some(s => Math.hypot(a - s[0], b - s[1]) < 3.5) || F.MARKEN.some(s => Math.abs(a - s[0]) < 5 && Math.abs(b - s[1]) < 5)
      || (Math.abs(a - 105) < 15 && Math.abs(b - 148.5) < 15)) grau[y * W + x] = 30;
}
const marken = F.findeMarken(grau, W, Hh); assert.ok(marken, 'Marken');
marken.forEach((mk, i) => nah(Math.hypot(mk[0] - F.abbild(H, F.MARKEN[i])[0], mk[1] - F.abbild(H, F.MARKEN[i])[1]), 0, 3, 'Marke ' + i));
const loecher = F.findeLoecher(F.entzerre(grau, W, Hh, F.homographie(F.MARKEN, marken)));
assert.strictEqual(loecher.length, 3, 'Löcher: ' + JSON.stringify(loecher));
for (const s of soll) assert.ok(loecher.some(l => Math.hypot(l[0] - s[0], l[1] - s[1]) < 1.5), 'Loch ' + s);
console.log('Alle Tests bestanden');
