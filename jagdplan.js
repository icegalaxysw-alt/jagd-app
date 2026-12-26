(() => {
'use strict';
/* Modul „Jagdplanung“: welche Wildart lohnt in welchem Monat, warum und wann ansitzen. Nur feste Daten, läuft offline.
   Jagdzeiten: DVO-NJagdG i. d. F. vom 05.10.2026 + Bundes-Jagdzeitenverordnung, geprüft an der LJN-Tabelle vom 06.10.2026.
   Bei Änderungen des Rechts: STAND, zeiten und ggf. wert anpassen. */
const RW = window.RW;
if (!RW) return;
const $ = s => document.querySelector(s);
const STAND = '06.10.2026';
const MONATE = ['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'];
const G = null;   // ganzjährig

/* zeiten: [Klasse, [von, bis], …] als MMTT, über den Jahreswechsel erlaubt; G = ganzjährig.
   wert:   Jan–Dez, 0 = nicht sinnvoll/geschont, 1 = möglich, 2 = gut, 3 = top (Einschätzung, ersetzt keine Jagdzeit).
   ansitz: [Monate, f=früh s=spät n=Nacht t=tagsüber, Text]; anlass: [Monate, Grund, Tipp]. Erster Treffer gilt.
   nacht:  Text zur Nachtjagd, nachtOk = Nachtjagd erlaubt. */
const ALLE = [1,2,3,4,5,6,7,8,9,10,11,12];
const WILD = [
  {name:'Rehwild', wert:[1,0,0,2,3,1,3,3,3,2,2,2],
    zeiten:[['Rehböcke',[401,131]],['Schmalrehe',[401,515],[901,131]],['Ricken und Kitze',[901,131]]],
    fort:'Blattzeit (Brunft) Mitte Juli bis Mitte August, Kitze kommen im Mai und Juni.',
    nachtOk:false, nacht:'Nachts verboten.',
    ansitz:[[[7,8],'fs','Bei Hitze früh und spät. In der Blattzeit bei bedecktem Himmel auch tagsüber.'],
      [[11,12,1],'fst','Früh und spät, in der kalten Zeit auch an warmen Vormittagen.'],
      [ALLE,'fs','Früh und spät, dann ist das Reh am aktivsten.']],
    anlass:[[[4],'Bock und Schmalreh offen','Rehe sind jetzt sehr aktiv. Schmalrehe nur bis 15. Mai.'],
      [[5],'Bock und Schmalreh offen','Jährlinge und Schmalrehe zuerst. Schmalrehe nur bis 15. Mai.'],
      [[6],'Bock offen','Ruhige Zeit vor der Blattzeit, Böcke bestätigen.'],
      [[7],'Blattzeit ab Mitte Juli','Nach dem Hinsetzen 10–15 Minuten warten, erst dann blatten.'],
      [[8],'Blattzeit bis Mitte August','Nach dem Hinsetzen 10–15 Minuten warten, erst dann blatten.'],
      [[9],'Ricken und Kitze frei, sehr aktiv','Erst das Kitz, dann die Ricke.'],
      [[10,11,12],'Ricken und Kitze offen','Erst das Kitz, dann die Ricke. Möglichst bis Ende Dezember fertig werden.'],
      [[1],'Restabschuss','Rehe brauchen jetzt Ruhe, nur noch wenig jagen.']]},
  {name:'Rotwild', wert:[1,0,0,1,1,0,0,2,3,2,3,2],
    zeiten:[['Hirsche',[801,131]],['Alttiere und Kälber',[801,131]],['Schmaltiere und Schmalspießer',[401,515],[801,131]]],
    fort:'Brunft Mitte September bis Mitte Oktober, Kälber kommen Ende Mai und Anfang Juni.',
    nachtOk:false, nacht:'Nachts verboten.',
    ansitz:[[ALLE,'fs','Früh und spät. Bei viel Störung zieht Rotwild erst nachts, dann ist es verboten.']],
    anlass:[[[4,5],'Schmaltier und Schmalspießer offen','Nur bis 15. Mai.'],
      [[8],'Jagdzeit beginnt','Kurz und gezielt jagen, dann wieder Ruhe geben.'],
      [[9],'Brunft ab Mitte September','Erst das Kalb, dann das Alttier.'],
      [[10],'Brunft bis Mitte Oktober','Nach der Brunft Ruhe geben. Erst das Kalb, dann das Alttier.'],
      [[11,12],'Zeit der Bewegungsjagden','Erst das Kalb, dann das Alttier. Bis Ende Dezember fertig werden.'],
      [[1],'Restabschuss','Rotwild braucht jetzt Ruhe, nur noch wenig jagen.']]},
  {name:'Damwild', wert:[1,0,0,1,1,0,0,2,2,3,3,2],
    zeiten:[['Hirsche',[801,131]],['Alttiere und Kälber',[901,131]],['Schmaltiere und Schmalspießer',[401,515],[801,131]]],
    fort:'Brunft Oktober bis Mitte November, am stärksten Ende Oktober. Kälber kommen im Juni.',
    nachtOk:false, nacht:'Nachts verboten.',
    ansitz:[[ALLE,'fs','Früh und spät, rund um Sonnenaufgang und Sonnenuntergang.']],
    anlass:[[[4,5],'Schmaltier und Schmalspießer offen','Nur bis 15. Mai.'],
      [[8],'Hirsche und Schmaltiere offen','Damwild äugt sehr gut: Deckung nutzen, wenig bewegen.'],
      [[9],'Alttiere und Kälber frei','Erst das Kalb, dann das Alttier.'],
      [[10],'Brunft, am stärksten Ende Oktober','An bekannten Brunftplätzen ansitzen, sie werden oft wieder genutzt.'],
      [[11],'Brunft bis Mitte November','An bekannten Brunftplätzen ansitzen, sie werden oft wieder genutzt.'],
      [[12],'Alle Klassen offen','Erst das Kalb, dann das Alttier. Bis Ende Dezember fertig werden.'],
      [[1],'Restabschuss','Damwild braucht jetzt Ruhe, nur noch wenig jagen.']]},
  {name:'Schwarzwild', wert:[3,2,1,1,2,2,3,3,3,3,3,3],
    zeiten:[['Alle Klassen',G]],
    fort:'Rauschzeit vor allem November und Dezember, teils bis Januar. Frischlinge sind das ganze Jahr möglich.',
    hinweis:'Bachen mit gestreiften Frischlingen sind tabu. Vor jedem Schuss prüfen, ob Frischlinge dabei sind.',
    nachtOk:true, nacht:'Nachts erlaubt.',
    ansitz:[[ALLE,'sn','Abends und in der ersten Nachthälfte, auch nach Mitternacht lohnt es sich.']],
    anlass:[[[11,12],'Rauschzeit','Frischlinge zuerst. Gute Zeit für Bewegungsjagden und die Kirrung.'],
      [[1],'Ende der Rauschzeit','Frischlinge zuerst, an der Kirrung ansitzen.'],
      [[7,8],'Sauen im Getreide und Mais','An den Feldkanten ansitzen, Wildschaden verhindern.'],
      [[9,10],'Mais und Maisernte','Am Mais ansitzen. Frischlinge zuerst.'],
      [[5,6],'Sauen gehen auf die Felder','Schadflächen bejagen, Bachen besonders genau prüfen.'],
      [ALLE,'Ganzjährig offen','Frischlinge und Überläufer, Bachen besonders genau prüfen.']]},
  {name:'Fuchs', wert:[3,3,0,0,1,1,2,2,1,2,3,3],
    zeiten:[['Altfüchse',[616,228]],['Jungfüchse',G]],
    fort:'Ranz im Januar und Februar, Welpen kommen im März und April.',
    hinweis:'Altfüchse, die noch Junge führen, sind auch in der Jagdzeit tabu.',
    nachtOk:true, nacht:'Nachts erlaubt.',
    ansitz:[[[1,2],'snt','Am besten nachts. In der Ranz an sonnigen Tagen auch tagsüber.'],
      [ALLE,'sn','Abends und nachts.']],
    anlass:[[[1,2],'Ranz','Bei Mond und Schnee ansitzen, erst leise mit der Mauspfeife locken.'],
      [[11,12],'Beste Zeit bei Mond und Schnee','Mit der Mauspfeife locken, erst leise.'],
      [[7,8],'Jungfüchse werden selbstständig','Auf gemähten Wiesen und Stoppeln ansitzen.'],
      [[3,4,5],'Nur Jungfüchse','Altfüchse sind geschont.'],
      [[6],'Altfüchse ab 16. Juni','Führende Altfüchse schonen, sonst Jungfüchse.'],
      [ALLE,'Offen','Gut nebenbei beim Sauenansitz.']]},
  {name:'Dachs', wert:[1,0,0,0,0,1,2,3,3,2,1,1],
    zeiten:[['Dachse',[801,131]],['Jungdachse',G]],
    fort:'Ranz vor allem Februar und März sowie Juli und August. Junge kommen Ende Februar bis Anfang April.',
    nachtOk:true, nacht:'Nachts erlaubt.',
    ansitz:[[[6,7,8],'sn','Abends am Bau, im Sommer oft schon bei Tageslicht.'],
      [ALLE,'sn','Spät und nachts. Im Winter bleibt der Dachs meist im Bau.']],
    anlass:[[[8],'Jagdzeit beginnt, Ranz','Abends am Bau ansitzen.'],
      [[9,10],'Dachs frisst sich Fett an','Am Mais und auf dem Wechsel ansitzen.'],
      [[2,3,4,5,6,7],'Nur Jungdachse','Alte Dachse erst ab 1. August.'],
      [ALLE,'Offen, aber wenig unterwegs','Lohnt nur in milden Nächten.']]},
  {name:'Steinmarder', wert:[2,2,0,0,0,0,0,0,1,2,2,2],
    zeiten:[['Alle',[916,228]]],
    fort:'Ranz Mitte Juni bis August, Junge kommen im März und April.',
    nachtOk:true, nacht:'Nachts erlaubt.',
    ansitz:[[ALLE,'n','Nachts. Die Falle bringt meist mehr als der Ansitz.']],
    anlass:[[[9],'Jagdzeit ab 16. September','Fallenplätze vorbereiten.'],
      [[2],'Besonders aktiv','Falle kontrolliert einsetzen, Jagdzeit endet am 28. Februar.'],
      [ALLE,'Fallenzeit','Die Falle bringt mehr als der Ansitz.']]},
  {name:'Baummarder', wert:[1,1,0,0,0,0,0,0,1,1,1,1],
    zeiten:[['Alle',[916,228]]],
    fort:'Ranz Ende Juni bis Mitte August, Junge kommen im März und April.',
    hinweis:'Sicher vom Steinmarder unterscheiden, sonst nicht schießen.',
    nachtOk:true, nacht:'Nachts erlaubt, aber vorsichtshalber ohne Nachtsicht-Technik (Ausnahme der Jagdbehörde nötig).',
    ansitz:[[ALLE,'n','Nachts.']],
    anlass:[[[9],'Jagdzeit ab 16. September','Zurückhaltend bejagen.'],[ALLE,'Offen','Zurückhaltend bejagen.']]},
  {name:'Waschbär', wert:[2,3,2,0,0,1,2,2,3,3,2,2],
    zeiten:[['Waschbären',[716,331]],['Jungwaschbären',G]],
    fort:'Ranz Januar bis März, vor allem im Februar. Junge kommen meist im April und Mai.',
    hinweis:'Alttiere, die noch Junge führen, sind auch in der Jagdzeit tabu.',
    nachtOk:true, nacht:'Nachts erlaubt.',
    ansitz:[[ALLE,'n','Nachts, gut nebenbei beim Sauenansitz.']],
    anlass:[[[2],'Ranz, jetzt am stärksten','Fallen an Gräben und Bachläufen.'],
      [[1,3],'Ranz','Fallen an Gräben und Bachläufen.'],
      [[4,5,6],'Nur Jungwaschbären','Alte Waschbären erst ab 16. Juli.'],
      [[7],'Alte Waschbären ab 16. Juli','Führende Alttiere schonen.'],
      [[9,10],'Viele Jungtiere unterwegs','Fallen an Gräben und Bachläufen, Ansitz am Mais.'],
      [ALLE,'Offen','Beim Sauenansitz mitnehmen, Fallen am Wasser.']]},
  {name:'Marderhund', wert:[2,3,0,0,0,1,1,1,2,3,2,2],
    zeiten:[['Marderhunde',[901,228]],['Jungmarderhunde',G]],
    fort:'Ranz Ende Januar und Februar, Welpen kommen Ende März und Anfang April.',
    nachtOk:true, nacht:'Nachts erlaubt.',
    ansitz:[[ALLE,'n','Nachts, vor allem am Wasser.']],
    anlass:[[[1],'Ranz ab Ende Januar','Fallen am Wasser.'],[[2],'Ranz','Fallen am Wasser, Jagdzeit endet am 28. Februar.'],
      [[3,4,5,6,7,8],'Nur Jungmarderhunde','Alte Marderhunde erst ab 1. September.'],
      [[9,10],'Jungtiere wandern ab','Fallen am Wasser.'],
      [ALLE,'Offen','Beim Sauenansitz mitnehmen.']]},
  {name:'Nutria', wert:[3,3,3,2,2,1,1,1,2,2,3,3],
    zeiten:[['Alle',G]],
    fort:'Das ganze Jahr Nachwuchs, 2–3 Würfe im Jahr.',
    nachtOk:true, nacht:'Nachts erlaubt.',
    ansitz:[[ALLE,'fsn','In der Dämmerung, auch nachts.']],
    anlass:[[[11,12,1,2,3],'Wenig Deckung am Ufer','Falle ist am wirksamsten, sonst an Fraßplätzen ansitzen.'],
      [ALLE,'Ganzjährig offen','Falle ist am wirksamsten, sonst an Fraßplätzen ansitzen.']]},
  {name:'Feldhase', wert:[0,0,0,0,0,0,0,0,0,1,2,2],
    zeiten:[['Alle',[1001,1231]]],
    fort:'Rammelzeit etwa Januar bis August.',
    hinweis:'Nur bei gutem Besatz jagen, vorher zählen.',
    nachtOk:null, nacht:'',
    ansitz:[[ALLE,'fst','In der Dämmerung, sonst tagsüber bei der Gesellschaftsjagd.']],
    anlass:[[[10],'Jagdzeit beginnt','Erst zählen, dann entscheiden.'],[ALLE,'Zeit der Gesellschaftsjagden','Nur bei gutem Besatz.']]},
  {name:'Stockente', wert:[1,0,0,0,0,0,0,0,2,3,3,2],
    zeiten:[['Alle',[901,115]]],
    fort:'Paare finden sich ab Herbst, Brut ab Ende März.',
    nachtOk:false, nacht:'Nachts verboten: spätestens 1½ Stunden nach Sonnenuntergang ist Schluss.',
    ansitz:[[ALLE,'s','Abends auf dem Entenstrich an kleinen Gewässern und Gräben.']],
    anlass:[[[9],'Jagdzeit beginnt','Nur sicher erkannte Enten schießen, viele Arten sind geschont.'],
      [[1],'Nur noch bis 15. Januar','Nur sicher erkannte Enten schießen, viele Arten sind geschont.'],
      [ALLE,'Beste Zeit am Abendstrich','Nur sicher erkannte Enten schießen, viele Arten sind geschont.']]},
  {name:'Pfeif- und Krickente', wert:[1,0,0,0,0,0,0,0,0,2,2,2],
    zeiten:[['Alle',[1001,115]]],
    fort:'',
    nachtOk:false, nacht:'Nachts verboten: spätestens 1½ Stunden nach Sonnenuntergang ist Schluss.',
    ansitz:[[ALLE,'s','Abends auf dem Entenstrich.']],
    anlass:[[[1],'Nur noch bis 15. Januar','Nur sicher erkannte Enten schießen.'],[ALLE,'Offen','Nur sicher erkannte Enten schießen, viele Arten sind geschont.']]},
  {name:'Grau- und Kanadagans', wert:[1,1,0,0,0,0,2,3,3,3,3,1],
    zeiten:[['Alle',[716,215]]],
    fort:'Brut im Frühjahr, junge Graugänse fliegen etwa ab Mitte Juli.',
    hinweis:'In einigen Vogelschutzgebieten endet die Jagdzeit schon am 30. November.',
    nachtOk:false, nacht:'Nachts verboten.',
    ansitz:[[ALLE,'f','Früh, wenn die Gänse auf die Felder einfallen. Abends nur bis 1½ Stunden nach Sonnenuntergang.']],
    anlass:[[[7],'Jagdzeit ab 16. Juli','Schlafgewässer und Flugwege erkunden.'],
      [[8,9,10,11],'Gänse auf Stoppeln und Feldern','Lockbild auf der Stoppel, Wind beachten.'],
      [[2],'Nur noch bis 15. Februar','Gänse sind jetzt sehr vorsichtig.'],
      [ALLE,'Offen, aber sehr vorsichtig','Flugwege vorher erkunden.']]},
  {name:'Nilgans', wert:[1,0,0,0,1,1,2,3,3,3,3,1],
    zeiten:[['Nilgänse',[716,131]],['Junge Nilgänse',G]],
    fort:'Brut ab März und April.',
    hinweis:'Altvögel, die noch Junge führen, sind auch in der Jagdzeit tabu.',
    nachtOk:false, nacht:'Nachts verboten.',
    ansitz:[[ALLE,'f','Früh, wenn die Gänse auf die Felder einfallen. Abends nur bis 1½ Stunden nach Sonnenuntergang.']],
    anlass:[[[2,3,4,5,6],'Nur Jungvögel','Alte Nilgänse erst ab 16. Juli.'],
      [[7],'Altvögel ab 16. Juli','Führende Altvögel schonen.'],
      [[8,9,10,11],'Gänse auf Stoppeln und Feldern','Lockbild auf der Stoppel, Wind beachten.'],
      [ALLE,'Offen, aber sehr vorsichtig','Flugwege vorher erkunden.']]}
];

/* ---------- Rechnen ---------- */
const offen = (sp, tag) => sp === G || (sp[0] <= sp[1] ? tag >= sp[0] && tag <= sp[1] : tag >= sp[0] || tag <= sp[1]);
const dt = t => `${t % 100}. ${MONATE[Math.floor(t / 100) - 1]}`;
// Zustand einer Klasse: heute genau (tag) oder für einen ganzen geplanten Monat
function klasse(z, m, tag){
  const sp = z.slice(1);
  if (sp[0] === G) return {offen:true, text:'ganzjährig'};
  if (tag) {
    const s = sp.find(x => offen(x, tag));
    if (s) return {offen:true, text:'frei bis ' + dt(s[1])};
    const n = sp.map(x => x[0]).sort((a, b) => ((a - tag + 1300) % 1300) - ((b - tag + 1300) % 1300))[0];
    return {offen:false, text:'wieder ab ' + dt(n)};
  }
  const n = new Date(new Date().getFullYear(), m, 0).getDate(), tage = [];
  for (let d = 1; d <= n; d++) if (sp.some(x => offen(x, m * 100 + d))) tage.push(d);
  if (!tage.length) return {offen:false, text:'geschont'};
  const a = tage[0], e = tage[tage.length - 1];
  return {offen:true, text: a > 1 ? `frei ab ${dt(m * 100 + a)}` : e < n && !(m === 2 && e === 28) ? `frei bis ${dt(m * 100 + e)}` : 'frei'};
}
const passt = (liste, m) => liste.find(x => x[0].includes(m));
function plan(m, tag){
  const r = {top:[], gut:[], auch:[], zu:[]};
  for (const w of WILD) {
    const kl = w.zeiten.map(z => ({name:z[0], ...klasse(z, m, tag)}));
    const v = w.wert[m - 1];
    r[!kl.some(k => k.offen) ? 'zu' : v === 3 ? 'top' : v === 2 ? 'gut' : 'auch'].push({w, kl});
  }
  return r;
}

/* ---------- Anzeige ---------- */
let monat = 0;
document.body.insertAdjacentHTML('beforeend', `<div id="jplan" class="ov" hidden><div class="sh">
  <div class="sh-head"><h2>Jagdplanung</h2><button class="x" type="button" data-zu aria-label="Schließen">×</button></div>
  <div class="jp-mon"><button type="button" data-m="-1" aria-label="Voriger Monat">‹</button><div aria-live="polite"><b></b><small></small></div><button type="button" data-m="1" aria-label="Nächster Monat">›</button></div>
  <div class="jp-list"></div></div></div>`);
const karte = ({w, kl}, m, gross) => {
  const an = passt(w.anlass, m), si = passt(w.ansitz, m);
  const zeit = [['f','Früh'],['s','Spät'],['n','Nacht'],['t','Tagsüber']].filter(([k]) => si[1].includes(k)).map(([, n]) => n);
  return `<details class="jp-card${gross ? ' top' : ''}"><summary><span class="jp-n">${w.name}</span><span class="jp-g">${an[1]}</span>
    <span class="jp-z">${zeit.map(z => `<i>${z}</i>`).join('')}${w.nachtOk === false ? '<i class="no">Nachts verboten</i>' : ''}</span></summary>
    <p><b>Tipp:</b> ${an[2]}</p><p><b>Ansitz:</b> ${si[2]} ${w.nacht}</p>
    <ul>${kl.map(k => `<li class="${k.offen ? 'ja' : 'nein'}"><span>${k.name}</span><span>${k.text}</span></li>`).join('')}</ul>
    ${w.hinweis ? `<p class="jp-w">${w.hinweis}</p>` : ''}${w.fort ? `<p>${w.fort}</p>` : ''}
    <div class="jp-jahr" role="img" aria-label="Lohnende Monate: ${w.wert.map((v, i) => v > 1 ? MONATE[i] : '').filter(Boolean).join(', ')}">${w.wert.map((v, i) => `<i class="w${v}${i + 1 === m ? ' jetzt' : ''}">${MONATE[i][0]}</i>`).join('')}</div></details>`;
};
function zeigen(){
  const d = new Date(), jetzt = d.getMonth() + 1, heute = monat === jetzt;
  const p = plan(monat, heute ? jetzt * 100 + d.getDate() : 0);
  $('#jplan .jp-mon b').textContent = MONATE[monat - 1];
  $('#jplan .jp-mon small').textContent = heute ? 'Stand heute, ' + d.toLocaleDateString('de-DE') : 'Vorschau für den ganzen Monat';
  const teil = (t, l, gross) => l.length ? `<h3>${t}</h3>${l.map(x => karte(x, monat, gross)).join('')}` : '';
  const name = RW.revierName ? RW.revierName() : '', kreis = /endeholz/i.test(name) ? 'Celle' : /isenb/i.test(name) ? 'Gifhorn' : 'Gifhorn oder Celle';
  $('#jplan .jp-list').innerHTML = teil(heute ? 'Jetzt am lohnendsten' : 'Am lohnendsten', p.top, true) + teil('Lohnt sich auch', p.gut) + teil('Offen, aber weniger lohnend', p.auch) +
    (p.zu.length ? `<h3>Schonzeit</h3><p class="jp-zu">${p.zu.map(x => x.w.name).join(', ')}</p>` : '') +
    `<div class="jp-fuss"><p><b>Immer geschont:</b> Bläss-, Saat- und Ringelgans sowie Spieß-, Berg-, Reiher-, Tafel-, Samt- und Trauerente. Nonnengans nur mit Ausnahme.</p>
    <p><b>Elterntiere:</b> Tiere, die noch Junge aufziehen, sind auch in der Jagdzeit tabu. Ausnahme: Nutria.</p>
    <p><b>Nachts</b> heißt: ab 1½ Stunden nach Sonnenuntergang bis 1½ Stunden vor Sonnenaufgang.</p>
    <p>Jagdzeiten für Niedersachsen, Stand ${STAND}. Sonderregeln vom Landkreis ${kreis} sind nicht enthalten, im Zweifel bei der Jagdbehörde fragen. Was sich lohnt, ist eine Einschätzung aus Fachquellen.</p></div>`;
}
function oeffnen(){ monat = new Date().getMonth() + 1; zeigen(); $('#jplan').hidden = false; $('#jplan .sh').scrollTop = 0; }
$('#jplan').addEventListener('click', e => {
  if (e.target.id === 'jplan' || e.target.closest('[data-zu]')) { $('#jplan').hidden = true; return; }
  const b = e.target.closest('[data-m]');
  if (b) { monat = (monat - 1 + +b.dataset.m + 12) % 12 + 1; zeigen(); }
});
$('#bPlan').onclick = () => { RW.showMenu(false); oeffnen(); };
RW.jagdplan = {oeffnen, plan, WILD};
})();
