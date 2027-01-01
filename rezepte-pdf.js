'use strict';
/* ---------- Rezept als PDF (A4, Helvetica), ohne Fremdbibliothek, geht auch ohne Netz ----------
   RezeptPdf.bauen(bloecke, messen) -> PDF als Bytes (Uint8Array).
   messen(text, groesse, fett) liefert die Textbreite in Punkt.
   Blöcke: {t:'titel'|'ueber'|'text'|'klein', s}, {t:'zutat', s, menge, notiz}, {t:'punkt', s, marke} */
(() => {
const W = 595, H = 842, RAND = 48;
// Zeichen außerhalb von Latin-1, die die PDF-Schrift (WinAnsi) unter anderer Nummer kennt
const ANSI = {'€':128, '‚':130, '„':132, '…':133, '‘':145, '’':146, '“':147, '”':148, '•':149, '–':150, '—':151};
const ansi = s => [...String(s)].map(z => {
  const n = z.codePointAt(0);
  const c = ANSI[z] || (n < 256 && n >= 32 ? n : n === 0x202f || n === 0x2009 ? 32 : 63);
  return c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : String.fromCharCode(c);
}).join('');

function umbrechen(s, breite, groesse, fett, messen){
  const zeilen = [];
  let z = '';
  for (const wort of String(s).split(/\s+/).filter(Boolean)) {
    const neu = z ? z + ' ' + wort : wort;
    if (z && messen(neu, groesse, fett) > breite) { zeilen.push(z); z = wort; }
    else z = neu;
  }
  if (z) zeilen.push(z);
  return zeilen;
}

function bauen(bloecke, messen){
  const seiten = [];
  let seite, y;
  const neueSeite = () => { seite = []; seiten.push(seite); y = H - RAND; };
  const platz = h => { if (y - h < RAND) neueSeite(); };
  const text = (x, s, groesse, fett, grau) => seite.push(`BT /F${fett ? 2 : 1} ${groesse} Tf ${grau ? '0.35' : '0'} g ${x.toFixed(1)} ${y.toFixed(1)} Td (${ansi(s)}) Tj ET`);
  const absatz = (x, s, groesse, fett, grau) => {
    for (const z of umbrechen(s, W - RAND - x, groesse, fett, messen)) {
      platz(groesse * 1.35); y -= groesse * 1.35; text(x, z, groesse, fett, grau);
    }
  };
  neueSeite();
  for (const b of bloecke) {
    if (b.t === 'titel') absatz(RAND, b.s, 20, true);
    else if (b.t === 'ueber') {
      platz(70); y -= 12; absatz(RAND, b.s, 13, true);
      y -= 5; seite.push(`0.6 G 0.8 w ${RAND} ${y.toFixed(1)} m ${W - RAND} ${y.toFixed(1)} l S`);
    }
    else if (b.t === 'zutat') {
      const mengeB = b.menge ? messen(b.menge, 13, true) : 0;
      const namen = umbrechen(b.s, W - 2 * RAND - 22 - mengeB - 14, 12, false, messen);
      const notiz = b.notiz ? umbrechen(b.notiz, W - 2 * RAND - 22, 9, false, messen) : [];
      platz(namen.length * 17 + notiz.length * 12 + 4);     // Zutat nie über zwei Seiten
      y -= 4;
      namen.forEach((z, i) => {
        y -= 17;
        if (!i) {
          seite.push(`0 G 0.9 w ${RAND} ${(y - 1).toFixed(1)} 11 11 re S`);     // Kästchen zum Abhaken
          if (b.menge) text(W - RAND - mengeB, b.menge, 13, true);
        }
        text(RAND + 22, z, 12, false);
      });
      for (const z of notiz) { y -= 12; text(RAND + 22, z, 9, false, true); }
    }
    else if (b.t === 'punkt') {
      const zeilen = umbrechen(b.s, W - 2 * RAND - 22, 11, false, messen);
      platz(zeilen.length * 15 + 4);
      y -= 4;
      zeilen.forEach((z, i) => { y -= 15; if (!i) text(RAND, b.marke, 11, true); text(RAND + 22, z, 11, false); });
    }
    else absatz(RAND, b.s, b.t === 'klein' ? 10 : 11, false, b.t === 'klein');
  }

  // Objekte: 1 Katalog, 2 Seitenbaum, 3+4 Schriften, dann je Seite Blatt und Inhalt
  const schrift = n => `<< /Type /Font /Subtype /Type1 /BaseFont /${n} /Encoding /WinAnsiEncoding >>`;
  const obj = ['<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${seiten.map((s, i) => `${5 + 2 * i} 0 R`).join(' ')}] /Count ${seiten.length} >>`,
    schrift('Helvetica'), schrift('Helvetica-Bold')];
  seiten.forEach((s, i) => {
    y = 24; seite = s;
    text(W - RAND - 50, `Seite ${i + 1}/${seiten.length}`, 9, false, true);
    const inhalt = s.join('\n');
    obj.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`,
      `<< /Length ${inhalt.length} >>\nstream\n${inhalt}\nendstream`);
  });
  let pdf = '%PDF-1.4\n';
  const wo = obj.map((o, i) => { const p = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = pdf.length;
  pdf += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${wo.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}`;
  pdf += `trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(pdf, z => z.charCodeAt(0));
}

const api = {bauen};
if (typeof module !== 'undefined') module.exports = api; else window.RezeptPdf = api;
})();
