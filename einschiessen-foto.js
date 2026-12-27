/* Modul „Einschießen“: Trefferfoto der eigenen Scheibe auswerten. Alles bleibt auf dem Gerät.
   Seitenkoordinaten in mm wie in einschiessen-scheibe.pdf (A4, Ursprung oben links). */
(root => {
'use strict';
const MARKEN = [[15, 15], [195, 15], [195, 282], [15, 282]];   // oben links, oben rechts, unten rechts, unten links
const MITTE = [105, 148.5], PX = 4;                            // Auflösung der entzerrten Seite je mm
const FELD = {x0:25, x1:185, y0:38.5, y1:258.5};               // Gitter

// Abbildung von vier Punkten auf vier Punkte (Homographie, 8 Unbekannte)
function homographie(von, nach){
  const A = [];
  von.forEach(([x, y], i) => { const [u, v] = nach[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((z, i) => z[8] / z[i]);
}
function abbild(h, [x, y]){ const n = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / n, (h[3] * x + h[4] * y + h[5]) / n]; }

// Zusammenhängende Flächen einer 0/1-Maske
function flecken(maske, w, h){
  const da = new Uint8Array(w * h), aus = [], stapel = [];
  for (let s = 0; s < w * h; s++) {
    if (!maske[s] || da[s]) continue;
    let n = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; da[s] = 1; stapel.push(s);
    while (stapel.length) {
      const i = stapel.pop(), x = i % w, y = i / w | 0;
      n++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && maske[j] && !da[j]) { da[j] = 1; stapel.push(j); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    aus.push({n, x:sx / n, y:sy / n, bw, bh, voll:n / (bw * bh), seiten:Math.max(bw, bh) / Math.min(bw, bh)});
  }
  return aus;
}
// dunkler als „anteil“ der mittleren Helligkeit der Umgebung (Fenster ±r)
function dunkel(grau, w, h, r, anteil){
  const S = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let z = 0; for (let x = 0; x < w; x++) { z += grau[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + z; } }
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    const mittel = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    m[y * w + x] = grau[y * w + x] < mittel * anteil ? 1 : 0;
  }
  return m;
}
// die vier schwarzen Eckquadrate; null, wenn nicht alle gefunden
function findeMarken(grau, w, h){
  const lang = Math.max(w, h);
  const q = flecken(dunkel(grau, w, h, Math.round(lang / 16), .6), w, h)
    .filter(f => f.voll > .6 && f.seiten < 1.6 && f.bw > lang / 90 && f.bw < lang / 8);
  if (q.length < 4) return null;
  const ecke = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => q.reduce((a, b) => Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));
  if (new Set(ecke).size < 4 || Math.max(...ecke.map(f => f.n)) > 4 * Math.min(...ecke.map(f => f.n))) return null;
  return ecke.map(f => [f.x, f.y]);
}
// Seite gerade rechnen; h bildet Seiten-mm auf Fotopixel ab
function entzerre(grau, w, hoehe, h){
  const W = 210 * PX, H = 297 * PX, aus = new Uint8Array(W * H).fill(255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [u, v] = abbild(h, [x / PX, y / PX]), i = Math.round(u), j = Math.round(v);
    if (i >= 0 && j >= 0 && i < w && j < hoehe) aus[y * W + x] = grau[j * w + i];
  }
  return {grau:aus, w:W, h:H};
}
// Vorschläge für Einschusslöcher im weißen Gitterfeld, in Seiten-mm (im schwarzen Spiegel bitte antippen)
function findeLoecher({grau, w, h}){
  const m = dunkel(grau, w, h, 20 * PX, .6);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = x / PX, b = y / PX;
    if (a < FELD.x0 || a > FELD.x1 || b < FELD.y0 || b > FELD.y1 || (Math.abs(a - MITTE[0]) < 16.5 && Math.abs(b - MITTE[1]) < 16.5)) m[y * w + x] = 0;
  }
  return flecken(m, w, h).filter(f => f.n > 10 * PX * PX && f.n < 180 * PX * PX && f.seiten < 1.8 && f.voll > .55)
    .slice(0, 20).map(f => [f.x / PX, f.y / PX]);
}
// Seiten-mm → cm ab Haltepunkt (x rechts, y oben)
const trefferCm = ([a, b]) => ({x:Math.round((a - MITTE[0])) / 10, y:Math.round((MITTE[1] - b)) / 10});
const api = {MARKEN, MITTE, PX, homographie, abbild, findeMarken, entzerre, findeLoecher, trefferCm};
if (typeof module === 'object' && module.exports) module.exports = api; else root.ES_FOTO = api;
})(typeof self === 'object' ? self : this);
