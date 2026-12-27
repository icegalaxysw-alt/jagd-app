/* Modul „Einschießen“: reine Rechenlogik ohne Oberfläche (Test: node einschiessen-test.js).
   Ablage: x nach rechts, y nach oben, in cm. Distanzen in m, Geschwindigkeit in m/s. */
(root => {
'use strict';
const G = 9.81, MOA = 100 * 100 * Math.tan(Math.PI / 180 / 60);   // cm auf 100 m
const ZOLL_100YD = 2.54 / 0.9144;                                  // 1 Zoll auf 100 yd, in cm auf 100 m
const KLICKWERTE = [
  ['moa8', 'MOA: ⅛ je Klick', MOA / 8], ['moa4', 'MOA: ¼ je Klick', MOA / 4], ['moa2', 'MOA: ½ je Klick', MOA / 2], ['moa1', 'MOA: 1 je Klick', MOA],
  ['mrad025', 'MRAD: 0,025 je Klick', .25], ['mrad05', 'MRAD: 0,05 je Klick', .5], ['mrad', 'MRAD: 0,1 je Klick', 1],
  ['cm05', 'Zentimeter: 0,5 auf 100 m', .5], ['cm', 'Zentimeter: 1 auf 100 m', 1], ['cm13', 'Zentimeter: 1,3 auf 100 m', 1.3], ['cm2', 'Zentimeter: 2 auf 100 m', 2],
  ['zoll4', 'Zoll: ¼ auf 100 yd', ZOLL_100YD / 4]];
const EINHEITEN = {cm:1, mm:.1, moa:MOA, mrad:10, zoll:ZOLL_100YD};   // je Einheit: cm auf 100 m

function zahl(t){ const s = String(t ?? '').trim().replace(',', '.'); return /^-?(\d+(\.\d*)?|\.\d+)$/.test(s) ? +s : NaN; }
// cm, die ein Klick auf der Distanz d verschiebt
const cmProKlick = (wert100, d) => wert100 * d / 100;
function mitte(treffer){
  const t = treffer.filter(p => !p.aus && Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!t.length) return null;
  const x = t.reduce((s, p) => s + p.x, 0) / t.length, y = t.reduce((s, p) => s + p.y, 0) / t.length;
  let streu = 0;   // größter Abstand zweier Treffer
  for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) streu = Math.max(streu, Math.hypot(t[i].x - t[j].x, t[i].y - t[j].y));
  return {x, y, n:t.length, streu};
}
// soll: gewünschte Höhe des Treffpunkts über dem Haltepunkt. seite > 0 = nach rechts, hoehe > 0 = nach oben.
function korrektur({m, soll = 0, d, wertH, wertS = wertH}){
  const dx = -m.x, dy = soll - m.y;
  return {dx, dy, seite:Math.round(dx / cmProKlick(wertS, d)) || 0, hoehe:Math.round(dy / cmProKlick(wertH, d)) || 0};
}

/* Kurze Distanz für 100 m, ohne Luftwiderstand: Höhe des Treffpunkts auf d, damit er auf 100 m bei soll100 liegt.
   visier = Höhe Zielfernrohr über Lauf in cm. Ergebnis in cm. */
function sollKurz({v0, visier, d, soll100 = 0}){
  const h = visier / 100, fall = x => G * x * x / (2 * v0 * v0);
  const winkel = (soll100 / 100 + h + fall(100)) / 100;
  return (-h + winkel * d - fall(d)) * 100;
}

/* Kimme und Korn mit Visierlänge: Verstellweg in mm. Kimme in Richtung der gewünschten Verlegung, Korn entgegen. */
const visierWeg = (cm, visierlaengeMm, d) => cm * 10 * visierlaengeMm / (d * 1000);
/* Aus zwei Serien: Wirkung je Verstelleinheit (Klick oder Umdrehung) auf einer Achse, in cm.
   menge mit Vorzeichen: > 0 in Richtung rechts/hoch verstellt. */
const wirkung = (vorher, nachher, menge) => menge ? (nachher - vorher) / menge : NaN;

/* G1-Widerstandsbeiwerte (Mach:Cd), Standardtabelle wie in der offenen Bibliothek py_ballisticcalc */
const G1 = ('0:.2629 .05:.2558 .1:.2487 .15:.2413 .2:.2344 .25:.2278 .3:.2214 .35:.2155 .4:.2104 .45:.2061 .5:.2032 .55:.202 .6:.2034 ' +
  '.7:.2165 .725:.223 .75:.2313 .775:.2417 .8:.2546 .825:.2706 .85:.2901 .875:.3136 .9:.3415 .925:.3734 .95:.4084 .975:.4448 1:.4805 ' +
  '1.025:.5136 1.05:.5427 1.075:.5677 1.1:.5883 1.125:.6053 1.15:.6191 1.2:.6393 1.25:.6518 1.3:.6589 1.35:.6621 1.4:.6625 1.45:.6607 ' +
  '1.5:.6573 1.55:.6528 1.6:.6474 1.65:.6413 1.7:.6347 1.75:.628 1.8:.621 1.85:.6141 1.9:.6072 1.95:.6003 2:.5934 2.05:.5867 2.1:.5804 ' +
  '2.15:.5743 2.2:.5685 2.25:.563 2.3:.5577 2.35:.5527 2.4:.5481 2.45:.5438 2.5:.5397 2.6:.5325 2.7:.5264 2.8:.5211 2.9:.5168 3:.5133')
  .split(' ').map(s => s.split(':').map(Number));
function cd(mach){
  if (mach >= 3) return G1[G1.length - 1][1];
  const i = G1.findIndex(p => p[0] > mach), a = G1[i - 1], b = G1[i];
  return a[1] + (b[1] - a[1]) * (mach - a[0]) / (b[0] - a[0]);
}
/* Bahn mit Abgangswinkel 0 bis maxD. Liefert at(d) → {fall (m, negativ), v, t}. Normluft 15 °C auf Meereshöhe. */
function bahn(v0, bc, maxD){
  const k = 1.225 * Math.PI / (8 * bc * 703.07), punkte = [{x:0, y:0, v:v0, t:0}];
  let x = 0, y = 0, vx = v0, vy = 0, t = 0;
  const dt = .0005;
  while (x < maxD && t < 5 && vx > 50) {
    const v = Math.hypot(vx, vy), a = k * cd(v / 340.3) * v;
    vx -= a * vx * dt; vy -= (a * vy + G) * dt; x += vx * dt; y += vy * dt; t += dt;
    punkte.push({x, y, v:Math.hypot(vx, vy), t});
  }
  return d => {
    let lo = 0, hi = punkte.length - 1;
    if (d > punkte[hi].x) return null;
    while (hi - lo > 1) { const m = lo + hi >> 1; if (punkte[m].x < d) lo = m; else hi = m; }
    const a = punkte[lo], b = punkte[hi], f = (d - a.x) / ((b.x - a.x) || 1), z = n => a[n] + (b[n] - a[n]) * f;
    return {fall:z('y'), v:z('v'), t:z('t')};
  };
}
/* Treffpunktlage in cm über der Visierlinie, wenn auf nullD Fleck. wind: Seitenwind in m/s. gramm für Energie. */
function flugbahn({v0, bc, visier, nullD, soll = 0, wind = 0, gramm = 0, distanzen = [50, 100, 150, 200, 250, 300]}){
  const at = bahn(v0, bc, Math.max(nullD, 400, ...distanzen)), h = visier / 100, n = at(nullD);
  if (!n) return null;
  const winkel = (h + soll / 100 - n.fall) / nullD, lage = d => { const p = at(d); return p && (-h + winkel * d + p.fall) * 100; };
  const zeilen = distanzen.map(d => { const p = at(d); return p && {d, y:lage(d), v:p.v, wind:wind * (p.t - d / v0) * 100, joule:gramm ? gramm / 2000 * p.v * p.v : 0}; }).filter(Boolean);
  return {zeilen, lage};
}
/* Günstigste Einschießentfernung (GEE): Treffpunkt höchstens +grenze cm, Fleckschuss zum zweiten Mal bei GEE. */
function gee({v0, bc, visier, grenze = 4}){
  const at = bahn(v0, bc, 500), h = visier / 100;
  const hoch = gee => { const n = at(gee); if (!n) return Infinity; const w = (h - n.fall) / gee; let m = -Infinity;
    for (let d = 5; d < gee; d += 2) m = Math.max(m, (-h + w * d + at(d).fall) * 100); return {m, w}; };
  let lo = 30, hi = 450;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, r = hoch(m); if (r === Infinity || r.m > grenze) hi = m; else lo = m; }
  const r = hoch(lo); if (r === Infinity) return null;
  let bis = lo; while (at(bis + 1) && (-h + r.w * (bis + 1) + at(bis + 1).fall) * 100 >= -grenze) bis++;
  return {gee:Math.round(lo), bis:Math.round(bis), auf100:(-h + r.w * 100 + at(100).fall) * 100};
}
const api = {KLICKWERTE, EINHEITEN, zahl, cmProKlick, mitte, korrektur, sollKurz, visierWeg, wirkung, cd, bahn, flugbahn, gee};
if (typeof module === 'object' && module.exports) module.exports = api; else root.ES_RECHNEN = api;
})(typeof self === 'object' ? self : this);
