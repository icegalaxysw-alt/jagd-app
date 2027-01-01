(root => {
'use strict';
/* Modul „Jagdzeiten“: Tabelle zum Nachschlagen, nur feste Daten, läuft offline.
   Quelle: „Aktuelle Jagdzeiten in Niedersachsen“ (konsolidierte Fassung), Stand 06.10.2026, DVO-NJagdG zuletzt geändert 05.10.2026.
   Bei Änderungen des Rechts: STAND, ARTEN und jagdzeiten-test.js anpassen (auch jagdplan.js). */
const STAND = '06.10.2026';

/* zeilen: {name, zeit: [[von, bis], …] als MMTT, über den Jahreswechsel erlaubt; G = ganzjährig; [] = geschont,
   bedingt: [[von, bis], …] oder G = in dieser Zeit nur unter Bedingungen, kurz: Text dazu} */
const G = 'G';
const k = (name, zeit, extra) => ({name, zeit, ...extra});
const art = (gruppe, name, zeilen, mehr) => ({gruppe, name, zeilen, mehr});
const eins = (gruppe, name, zeit, extra, mehr) => art(gruppe, name, [k('', zeit, extra)], mehr);
const jung = (gruppe, name, alt, zeit, junge) => art(gruppe, name, [k(alt, zeit), k(junge, G)]);

const VSG = 'Vogelschutzgebiete mit früherem Ende (30. November): Niedersächsisches Wattenmeer und angrenzendes Küstenmeer, Westermarsch, Krummhörn, Rheiderland, Ostfriesische Meere, Emsmarsch von Leer bis Emden, Emstal von Lathen bis Papenburg, Unterelbe, Unterweser, Hammeniederung, Niedersächsische Mittelelbe, Dümmer, Steinhuder Meer, Ostfriesische Seemarsch zwischen Norden und Esens, Marschen am Jadebusen, Butjadingen.';
const schaden = 'nur zur Schadensabwehr';
const gans = [[716, 215]], wolfZeit = [[701, 229]];

const ARTEN = [
  art('Schalenwild', 'Rotwild', [k('Hirsche', [[801, 131]]), k('Kälber, Alttiere', [[801, 131]]), k('Schmaltiere, Schmalspießer', [[401, 515], [801, 131]])]),
  art('Schalenwild', 'Damwild', [k('Hirsche', [[801, 131]]), k('Kälber, Alttiere', [[901, 131]]), k('Schmaltiere, Schmalspießer', [[401, 515], [801, 131]])]),
  art('Schalenwild', 'Sikawild', [k('Hirsche', [[801, 131]]), k('Kälber, Alttiere', [[901, 131]]), k('Schmaltiere, Schmalspießer', [[801, 131]])]),
  art('Schalenwild', 'Rehwild', [k('Rehböcke', [[401, 131]]), k('Schmalrehe', [[401, 515], [901, 131]]), k('Ricken, Kitze', [[901, 131]])]),
  art('Schalenwild', 'Muffelwild', [k('Widder', [[801, 131]]), k('Schafe, Lämmer, Schmalschafe', [[801, 131]])]),
  art('Schalenwild', 'Schwarzwild', [k('Keiler, Bachen', G), k('Überläufer, Frischlinge', G)],
    'Bei Keilern und Bachen bleibt die Elterntierregelung (Muttertierschutz) nach § 22 Abs. 4 BJagdG unberührt.'),

  eins('Haarwild', 'Feldhase', [[1001, 1231]]),
  jung('Haarwild', 'Wildkaninchen', 'Altkaninchen', [[1001, 215]], 'Jungkaninchen'),
  eins('Haarwild', 'Steinmarder und Baummarder', [[916, 228]]),
  eins('Haarwild', 'Iltis', [[801, 228]]),
  eins('Haarwild', 'Hermelin', [[801, 228]]),
  eins('Haarwild', 'Mauswiesel', []),
  jung('Haarwild', 'Dachs', 'Altdachse', [[801, 131]], 'Jungdachse'),
  jung('Haarwild', 'Fuchs', 'Altfüchse', [[616, 228]], 'Jungfüchse'),
  art('Haarwild', 'Wolf', [
    k('alle Alter: Schnellabschuss', wolfZeit, {bedingt:G, kurz:'nur mit Managementplan'}),
    k('Jungwölfe: Interventionsgebiet', wolfZeit, {bedingt:G, kurz:'nur mit Managementplan'}),
    k('Altwölfe: Interventionsgebiet', [[1101, 229]], {bedingt:G, kurz:'nur mit Managementplan'})],
    `<p>Gejagt werden darf nur, wenn für den Wolf ein revierübergreifender Managementplan nach § 22d Abs. 2 Satz 1 BJagdG aufgestellt ist.</p>
    <p><b>Schnellabschuss:</b> in einem von der obersten Jagdbehörde festgelegten Jagdgebiet und Bejagungszeitraum. Vorher muss eine beauftragte sachverständige Person für Wolfsrisse die Jagdbehörde informiert und festgestellt haben, dass an einem nicht wild lebenden, zumutbar geschützten Tier ein Schaden eingetreten ist, sehr wahrscheinlich durch einen Wolf. Die Jagd endet mit der Bekanntgabe durch die Jagdbehörde, spätestens Ende Februar.</p>
    <p><b>Interventionsgebiet:</b> von der obersten Jagdbehörde festgelegt nach dreimaligem (bei besonderer Bedeutung für den Küstenschutz zweimaligem) solchen Schaden im Wolfsterritorium, der dem dort ansässigen Wolf oder Rudel zugeordnet wurde. Die Jagd läuft erst ab der Bekanntgabe des Gebiets und nur bis zur Bekanntgabe des Endes, spätestens Ende Februar.</p>`),
  jung('Haarwild', 'Waschbär', 'Altwaschbären', [[716, 331]], 'Jungwaschbären'),
  jung('Haarwild', 'Marderhund', 'Altmarderhunde', [[901, 228]], 'Jungmarderhunde'),
  jung('Haarwild', 'Mink', 'Altminks', [[801, 228]], 'Jungminks'),
  eins('Haarwild', 'Nutria', G),

  eins('Federwild', 'Rabenkrähe', [[801, 220]]),
  eins('Federwild', 'Elster', [[801, 228]]),
  jung('Federwild', 'Nilgans', 'Altgänse', [[716, 131]], 'Jungnilgänse'),
  eins('Federwild', 'Rebhuhn', [[916, 1130]]),
  eins('Federwild', 'Fasan', [[1001, 115]]),
  art('Federwild', 'Ringeltaube', [
    k('Alttauben', [[820, 331]], {bedingt:[[820, 1031], [221, 331]], kurz:schaden}),
    k('Jungtauben', G, {bedingt:[[221, 331]], kurz:schaden})],
    '<p>Alttauben: Vom 20. August bis 31. Oktober und vom 21. Februar bis 31. März nur zur Schadensabwehr und nur auf Alttauben, die in Trupps auf Ackerland oder Neueinsaaten von Grünland oder Baumschulkulturen einfallen.</p><p>Jungtauben: Vom 21. Februar bis 31. März nur zur Schadensabwehr und nur auf Jungtauben, die in solchen Trupps einfallen.</p>'),
  eins('Federwild', 'Türkentaube', [[1101, 1231]]),
  eins('Federwild', 'Höckerschwan', [[1101, 220]], {bedingt:G, kurz:schaden},
    '<p>Nur zur Schadensabwehr und nur auf Höckerschwäne, die in Trupps auf Ackerland oder Neueinsaaten von Grünland einfallen. In den genannten Vogelschutzgebieten nur vom 1. bis 30. November.</p><p>' + VSG + '</p>'),
  eins('Federwild', 'Graugans', gans, {}, '<p>In den genannten Vogelschutzgebieten nur 16. Juli bis 30. November.</p><p>' + VSG + '</p>'),
  eins('Federwild', 'Kanadagans', gans, {}, '<p>In den genannten Vogelschutzgebieten nur 16. Juli bis 30. November.</p><p>' + VSG + '</p>'),
  eins('Federwild', 'Nonnengans', [[801, 115]], {bedingt:G, kurz:'nur mit Ausnahmezulassung'},
    '<p>Nur mit artenschutzrechtlicher Ausnahmezulassung nach § 45 Abs. 7 Satz 1 Nr. 1 BNatSchG.</p><p>1. August bis 31. Oktober: nur auf Grundlage einer von der Jagdbehörde festgelegten Anzahl von Abschüssen.</p><p>1. November bis 15. Januar: In den Landkreisen Aurich, Cuxhaven, Emden, Friesland, Leer, Stade, Wesermarsch und Wittmund nur außerhalb europäischer Vogelschutzgebiete, nur zur Schadensabwehr auf gefährdeten Acker- und Grünlandkulturen und nur, nachdem die Notwendigkeit zur Abwehr erheblicher Schäden auf Grünlandkulturen durch eine von der Landwirtschaftskammer öffentlich bestellte sachverständige Person oder ein gleichwertiges Gremium festgestellt wurde.</p>'),
  eins('Federwild', 'Blässgans, Saatgans, Ringelgans', []),
  eins('Federwild', 'Stockente', [[901, 115]]),
  eins('Federwild', 'Pfeifente', [[1001, 115]]),
  eins('Federwild', 'Krickente', [[1001, 115]]),
  eins('Federwild', 'Spieß-, Berg-, Reiher-, Tafel-, Samt- und Trauerente', []),
  eins('Federwild', 'Waldschnepfe', [[1016, 1231]]),
  eins('Federwild', 'Blässhuhn', [[911, 220]]),
  eins('Federwild', 'Silbermöwe', [[1001, 210]]),
  eins('Federwild', 'Lach-, Sturm-, Mantel- und Heringsmöwe', []),
  eins('Federwild', 'Wildtruthahn und Wildtruthenne', [])
];

/* ---------- Rechnen ---------- */
const drin = (sp, tag) => sp[0] <= sp[1] ? tag >= sp[0] && tag <= sp[1] : tag >= sp[0] || tag <= sp[1];
const in_ = (z, tag) => z === G || z.some(sp => drin(sp, tag));
function status(z, tag){
  if (!in_(z.zeit, tag)) return {art:'zu', text:'Schonzeit'};
  return z.bedingt && in_(z.bedingt, tag) ? {art:'bedingt', text:z.kurz} : {art:'offen', text:'offen'};
}
root.JAGDZEITEN = {ARTEN, status};

/* ---------- Anzeige ---------- */
const RW = root.RW;
if (!RW) return;
const $ = s => root.document.querySelector(s);
const MONATE = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const dt = t => `${t % 100}. ${MONATE[Math.floor(t / 100) - 1]}`;
// Ende Februar steht in der Verordnung teils als „28. Februar“ (228), beim Wolf als „Ablauf des Monats Februar“ (229)
const bis = t => t === 229 ? 'Ende Februar' : dt(t);
const zeitText = z => z === G ? 'ganzjährig' : z.length ? z.map(sp => `${dt(sp[0])} – ${bis(sp[1])}`).join('<br>') : 'ganzjährig geschont';

root.document.head.insertAdjacentHTML('beforeend', `<style>
  .jz-art{background:var(--panel2);border:1px solid var(--line);border-radius:14px;margin-bottom:8px;padding:9px 14px;font-size:15px}
  .jz-art h4{margin:0 0 2px;font-size:17px}
  .jz-zeile{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--line);line-height:1.35}
  .jz-zeile small{display:block;font-size:13.5px;color:var(--muted)}
  .jz-st{flex:none;align-self:center;max-width:42%;text-align:center;font-style:normal;font-size:13px;font-weight:700;padding:3px 10px;border-radius:12px;border:1px solid var(--line)}
  .jz-st.offen{background:var(--accent);border-color:var(--accent);color:var(--accInk)}
  .jz-st.bedingt{border-color:var(--accent);color:var(--accent)}
  .jz-st.zu{color:var(--muted);font-weight:400}
  .jz-art summary{cursor:pointer;color:var(--accent);padding:6px 0;border-top:1px solid var(--line)}
  .jz-art details p{margin:6px 0;line-height:1.4;font-size:14px}
</style>`);
root.document.body.insertAdjacentHTML('beforeend', `<div id="jzeit" class="ov" hidden><div class="sh">
  <div class="sh-head"><h2>Jagdzeiten</h2><button class="x" type="button" data-zu aria-label="Schließen">×</button></div>
  <div class="jp-list"></div></div></div>`);

function zeigen(){
  const d = new Date(), tag = (d.getMonth() + 1) * 100 + d.getDate();
  let gruppe = '';
  $('#jzeit .jp-list').innerHTML = `<p class="jp-zu">Niedersachsen · Stand heute, ${d.toLocaleDateString('de-DE')}</p>` + ARTEN.map(a => {
    const kopf = a.gruppe !== gruppe ? `<h3>${gruppe = a.gruppe}</h3>` : '';
    return `${kopf}<div class="jz-art"><h4>${a.name}</h4>${a.zeilen.map(z => {
      const s = status(z, tag);
      return `<div class="jz-zeile"><div>${z.name}<small>${zeitText(z.zeit)}</small></div><i class="jz-st ${s.art}">${s.text}</i></div>`;
    }).join('')}${a.mehr ? `<details><summary>Bedingungen</summary>${a.mehr}</details>` : ''}</div>`;
  }).join('') + `<div class="jp-fuss"><p><b>Elterntiere:</b> Tiere, die noch Junge aufziehen, sind auch in der Jagdzeit tabu. Ausnahme: Nutria.</p>
    <p>Jagdzeiten für Niedersachsen (DVO-NJagdG), Stand ${STAND}. Sonderregeln vom Landkreis sind nicht enthalten, im Zweifel bei der Jagdbehörde fragen.</p></div>`;
}
$('#jzeit').addEventListener('click', e => { if (e.target.id === 'jzeit' || e.target.closest('[data-zu]')) $('#jzeit').hidden = true; });
$('#bPlan').insertAdjacentHTML('afterend', '<button id="bZeiten" role="menuitem">Jagdzeiten</button>');
$('#bZeiten').onclick = () => { RW.showMenu(false); zeigen(); $('#jzeit').hidden = false; $('#jzeit .sh').scrollTop = 0; };
})(typeof window === 'undefined' ? globalThis : window);
