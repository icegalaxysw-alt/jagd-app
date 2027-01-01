'use strict';
/* ---------- Aufkleber auslesen: aus erkannten Wörtern Wildart, kg und Abpackdatum ---------- */
// Wörter: {t, x, y, h} (Mitte und Höhe im Bild). Was nicht sicher ist, bleibt null.
(() => {
const ARTEN = [['REHWILD', 'reh'], ['SCHWARZWILD', 'sau'], ['DAMWILD', 'dam'], ['ROTWILD', 'rot']];
function abstand(a, b){
  let z = Array.from({length:b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) n[j] = Math.min(z[j] + 1, n[j - 1] + 1, z[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    z = n;
  }
  return z[b.length];
}
function wildart(woerter){
  let best = [], min = 3;                       // höchstens 2 falsche Zeichen
  for (const w of woerter) {
    const t = w.t.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (t.length < 5) continue;
    for (const [name, id] of ARTEN) {
      const d = abstand(t, name);
      if (d < min) { min = d; best = [id]; } else if (d === min && !best.includes(id)) best.push(id);
    }
  }
  return best.length === 1 ? best[0] : null;
}
const anker = (woerter, re) => woerter.find(w => re.test(w.t));
// Text im Feld unter einer Beschriftung bis zur nächsten, zeilenweise von links nach rechts
function feld(woerter, oben, unten){
  if (!oben) return null;
  const von = oben.y + oben.h * 0.7, bis = unten ? unten.y - unten.h * 0.7 : oben.y + oben.h * 5;
  return woerter.filter(w => w.y > von && w.y < bis).sort((a, b) => a.x - b.x).map(w => w.t).join(' ');
}
function kilo(text, nurMitEinheit){
  const t = text.replace(/(\d)\s*[,.]\s*(\d)/g, '$1.$2');
  let m = t.match(/(\d+(?:\.\d+)?)\s*(kg|g)(?![a-z])/i);
  if (!m && !nurMitEinheit) m = t.match(/(?:^|\s)(\d+(?:\.\d+)?)(?=\s|$)/);
  if (!m) return null;
  let v = parseFloat(m[1]);
  const einheit = (m[2] || '').toLowerCase();
  if (einheit === 'g' || (!einheit && v >= 100)) v /= 1000;      // 850 = 850 g
  return v > 0 && v <= 30 ? Math.round(v * 1000) / 1000 : null;  // ein Beutel über 30 kg ist ein Lesefehler
}
function datum(text, heute){
  const re = /(\d{1,2})\s*[./,-]\s*(\d{1,2})\s*[./,-](?:\s*(\d{4}|\d{2})(?!\d))?/g;
  const alle = [];
  for (let m; (m = re.exec(text)); ) {
    const t = +m[1], mo = +m[2];
    let j = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : heute.getFullYear();
    if (!m[3] && new Date(j, mo - 1, t) > heute) j--;
    const d = new Date(j, mo - 1, t);
    // Abgepackt liegt nie in der Zukunft (das wäre „Haltbar bis“) und ist nicht Jahre alt
    if (d.getMonth() !== mo - 1 || d.getDate() !== t || d > heute || heute - d > 3 * 366 * 864e5) continue;
    alle.push(`${j}-${String(mo).padStart(2, '0')}-${String(t).padStart(2, '0')}`);
  }
  return alle.sort()[0] || null;
}
// Beschriftungen der beiden Felder mit deiner Handschrift: diese werden ein zweites Mal vergrößert gelesen
function felder(woerter){
  return {gewicht:[anker(woerter, /gewicht/i), anker(woerter, /preis/i)], datum:[anker(woerter, /abgepack/i), anker(woerter, /inverkehr/i)]};
}
// einzeln: Text aus dem zweiten Durchgang {gewicht, datum}, geht vor
function lesen(woerter, heute = new Date(), einzeln = {}){
  const gew = feld(woerter, anker(woerter, /gewicht/i), anker(woerter, /preis/i));
  const tag = feld(woerter, anker(woerter, /abgepack|haltbar/i), anker(woerter, /inverkehr/i));
  const alles = woerter.map(w => w.t).join(' ');
  return {art:wildart(woerter),
    kg:kilo(einzeln.gewicht || '') || (gew === null ? kilo(alles, true) : kilo(gew)),
    datum:datum(einzeln.datum || '', heute) || datum(tag === null ? alles : tag, heute)};
}
if (typeof module !== 'undefined') module.exports = {lesen, felder};
else window.MettLesen = {lesen, felder};
})();
