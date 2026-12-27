'use strict';
/* ---------- Wind (Open-Meteo) ---------- */
let wind = null;   // Rohdaten
let field = null;  // Werte zum gewählten Zeitpunkt pro Rasterpunkt
let tIdx = 0;      // 0 = jetzt, n = +n Stunden
let fetchTimer, lastBoundsKey = '';

function queueWind(ms = 900){ clearTimeout(fetchTimer); fetchTimer = setTimeout(fetchWind, ms); }
function areaBounds(){
  // Revier nur verwenden, wenn es im sichtbaren Kartenausschnitt liegt – sonst gilt der Ausschnitt
  // Sitze zählen mit, damit auch Sitze außerhalb der Grenze im Windraster liegen
  if (!revierGroup.getLayers().length && !state.stands.length) return null;
  const rb = revierGroup.getLayers().length ? L.latLngBounds(revierGroup.getBounds().getSouthWest(), revierGroup.getBounds().getNorthEast()) : null;
  let b = rb;
  for (const s of state.stands) {
    if (!rb && !map.getBounds().contains([s.lat, s.lng])) continue; // ohne Revier nur sichtbare Sitze
    b = b ? b.extend([s.lat, s.lng]) : L.latLngBounds([s.lat, s.lng], [s.lat, s.lng]);
  }
  return b && map.getBounds().intersects(b) ? b : null;
}
async function fetchWind(force){
  const rb = areaBounds();
  const b = (rb || map.getBounds()).pad(rb ? 0.4 : 0);
  const n = rb ? 3 : 4;
  const key = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map(v => v.toFixed(3)).join(',');
  if (!force && key === lastBoundsKey && wind && Date.now() - wind.at < 15 * 60e3) return;
  const pts = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++){
    pts.push({
      lat: b.getSouth() + (b.getNorth() - b.getSouth()) * (i + .5) / n,
      lng: b.getWest() + (b.getEast() - b.getWest()) * (j + .5) / n
    });
  }
  const vars = 'wind_speed_10m,wind_direction_10m,wind_gusts_10m';
  const url = 'https://api.open-meteo.com/v1/forecast'
    + '?latitude=' + pts.map(p => p.lat.toFixed(4)).join(',')
    + '&longitude=' + pts.map(p => p.lng.toFixed(4)).join(',')
    + `&current=${vars}&hourly=${vars},temperature_2m,precipitation,precipitation_probability,weather_code,is_day,cloud_cover,visibility,relative_humidity_2m,dew_point_2m&forecast_days=3&timeformat=unixtime&timezone=auto&wind_speed_unit=kmh`;
  $('#bRefresh').disabled = true;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    let j = await r.json(); if (!Array.isArray(j)) j = [j];
    const times = j[0].hourly.time;
    const now = Date.now() / 1000;
    let start = 0; while (start + 1 < times.length && times[start + 1] <= now) start++;
    wind = {
      at: Date.now(), pts, times, start,
      cur: j.map(x => ({s:x.current.wind_speed_10m, d:x.current.wind_direction_10m, g:x.current.wind_gusts_10m})),
      h: j.map(x => ({s:x.hourly.wind_speed_10m, d:x.hourly.wind_direction_10m, g:x.hourly.wind_gusts_10m})),
      wx: j.map(x => ({t:x.hourly.temperature_2m, p:x.hourly.precipitation, pp:x.hourly.precipitation_probability, c:x.hourly.weather_code, day:x.hourly.is_day, cl:x.hourly.cloud_cover, vis:x.hourly.visibility, rh:x.hourly.relative_humidity_2m, dew:x.hourly.dew_point_2m, ws:x.hourly.wind_speed_10m}))
    };
    lastBoundsKey = key;
    const max = Math.min(48, times.length - start - 1);
    $('#slider').max = max; if (tIdx > max) tIdx = max; $('#slider').value = tIdx;
    $('#fetched').textContent = 'Stand ' + new Date().toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}) + ' · Open-Meteo / DWD';
    buildField(); buildStrip();
    fetchStation();
  } catch(e) {
    console.error(e);
    toast('Winddaten konnten nicht geladen werden. Internetverbindung prüfen.');
    if (!wind) $('#wTitle').textContent = 'Keine Winddaten';
  } finally { $('#bRefresh').disabled = false; }
}
// Gemessener Wind der nächstgelegenen DWD-Station (über Bright Sky, kostenlos)
async function fetchStation(){
  const c = centerLL();
  try {
    const j = await fetch(`https://api.brightsky.dev/current_weather?lat=${c.lat.toFixed(4)}&lon=${c.lng.toFixed(4)}`).then(r => r.json());
    const w = j.weather || {};
    const d = w.wind_direction_10 != null ? w.wind_direction_10 : w.wind_direction_60;
    const s = w.wind_speed_10 != null ? w.wind_speed_10 : w.wind_speed_60;
    const src = (j.sources || []).find(x => x.id === (w.source_id || (w.fallback_source_ids || {}).wind_direction_10)) || (j.sources || [])[0] || {};
    if (d == null || s == null) { $('#wObs').textContent = ''; return; }
    const km = src.distance != null ? ` (${(src.distance / 1000).toFixed(0)} km)` : '';
    const t = w.timestamp ? new Date(w.timestamp).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'}) : '';
    $('#wObs').textContent = `Gemessen: aus ${dirName(d)} · ${Math.round(s)} km/h – DWD ${src.station_name || 'Station'}${km}, ${t} Uhr`;
  } catch(e) { $('#wObs').textContent = ''; }
}
function pointVals(i, t){
  if (t === 0) return wind.cur[i];
  const k = wind.start + t, h = wind.h[i];
  return {s:h.s[k], d:h.d[k], g:h.g[k]};
}
function toUV(o){ const r = o.d * D2R; return {u:-o.s * Math.sin(r), v:-o.s * Math.cos(r), g:o.g}; }
function fromUV(u, v, g){ return {u, v, g, s:Math.hypot(u, v), d:(Math.atan2(-u, -v) / D2R + 360) % 360}; }
function weights(lat, lng){
  const c = Math.cos(lat * D2R);
  const ws = wind.pts.map(p => { const dx = (p.lng - lng) * c, dy = p.lat - lat, d2 = dx*dx + dy*dy; return d2 < 1e-12 ? 1e12 : 1 / d2; });
  const sum = ws.reduce((a, b) => a + b, 0);
  return ws.map(w => w / sum);
}
function buildField(){
  field = wind.pts.map((p, i) => Object.assign({lat:p.lat, lng:p.lng}, toUV(pointVals(i, tIdx))));
  updateInfo(); drawCones(); showHint();
  for (const p of parts) p.k = 0; // Partikel neu abtasten
}
function sample(lat, lng){
  const w = weights(lat, lng); let u = 0, v = 0, g = 0;
  field.forEach((f, i) => { u += w[i] * f.u; v += w[i] * f.v; g += w[i] * f.g; });
  return fromUV(u, v, g);
}
function centerLL(){ const b = areaBounds(); return b ? b.getCenter() : map.getCenter(); }
function selStand(){ return selected ? state.stands.find(x => x.id === selected) : null; }
function focusLL(){ const s = selStand(); return s ? L.latLng(s.lat, s.lng) : centerLL(); }
function timeLabel(t){
  if (t === 0) return 'Jetzt';
  return new Date(wind.times[wind.start + t] * 1000).toLocaleString('de-DE', {weekday:'short', hour:'2-digit', minute:'2-digit'});
}
function updateInfo(){
  const c = focusLL(), w = sample(c.lat, c.lng), st = selStand();
  const pre = st ? `${st.name || 'Sitz'}: ` : '';
  $('#arr').style.transform = `rotate(${(w.d + 180) % 360}deg)`;
  if (w.s < 2) {
    $('#wTitle').textContent = `${pre}nahezu windstill (${w.s.toFixed(0)} km/h)`;
    $('#wSub').textContent = 'Witterung steht oder dreht, Thermik beachten';
  } else {
    $('#wTitle').textContent = `${pre}Wind aus ${dirName(w.d)} · ${Math.round(w.s)} km/h`;
    $('#wSub').textContent = `Böen ${Math.round(w.g)} km/h · Witterung zieht nach ${dirName(w.d + 180)} (${Math.round(w.d)}°)`;
  }
  if (popupWd) {
    popupWd.textContent = w.s < 2
      ? `${timeLabel(tIdx)}: fast windstill, Witterung steht`
      : `${timeLabel(tIdx)}: aus ${dirName(w.d)}, ${Math.round(w.s)} km/h (Böen ${Math.round(w.g)}) → Witterung nach ${dirName(w.d + 180)}`;
  }
  $('#tLabel').textContent = timeLabel(tIdx);
  document.querySelectorAll('.hr').forEach(el => el.classList.toggle('sel', +el.dataset.t === tIdx));
}
/* ---------- Wetter (Open-Meteo, gleiche Abfrage wie Wind) ---------- */
const WX_ICON = {
  sun:'<circle cx="10" cy="10" r="3.5"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4"/>',
  moon:'<path d="M15.5 12.5A6 6 0 0 1 7.5 4.5a6 6 0 1 0 8 8z"/>',
  part:'<path d="M7 4.5V3M3.5 8H2M4.5 5.5l-1-1"/><path d="M5.2 9.5A3 3 0 0 1 10 6.3"/><path d="M6.5 16h8a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1.2A2.4 2.4 0 0 0 6.5 16z"/>',
  cloud:'<path d="M5.5 15h9a3.5 3.5 0 0 0 0-7 4.5 4.5 0 0 0-8.6 1.4A2.8 2.8 0 0 0 5.5 15z"/>',
  fog:'<path d="M3 8h14M3 11.5h14M5 15h10"/>',
  rain:'<path d="M5.5 11h9a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1.2A2.4 2.4 0 0 0 5.5 11z"/><path d="M7 13.5l-1 3M10.5 13.5l-1 3M14 13.5l-1 3"/>',
  snow:'<path d="M5.5 11h9a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1.2A2.4 2.4 0 0 0 5.5 11z"/><path d="M7 14v.1M10 16v.1M13 14v.1M8.5 17.5v.1M11.5 13.5v.1"/>',
  storm:'<path d="M5.5 11h9a3 3 0 0 0 0-6 4 4 0 0 0-7.6 1.2A2.4 2.4 0 0 0 5.5 11z"/><path d="M10.5 11.5l-2 3.5h3l-2 3.5"/>'
};
const WX_TEXT = {sun:'klar', moon:'klar', part:'teils bewölkt', cloud:'bewölkt', fog:'Nebel', rain:'Regen', snow:'Schnee', storm:'Gewitter'};
function wxKind(c, day){
  if (c >= 95) return 'storm';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow';
  if (c >= 51) return 'rain';
  if (c === 45 || c === 48) return 'fog';
  if (c === 3) return 'cloud';
  if (c === 2) return day ? 'part' : 'cloud';
  return day ? 'sun' : 'moon';
}
// Wetter zur Stunde t (0 = jetzt), gewichtet wie der Wind; Symbol vom nächstgelegenen Rasterpunkt
function wxAt(t, w){
  const k = wind.start + t; let T = 0, P = 0, PP = 0, bi = 0;
  wind.wx.forEach((x, i) => { T += w[i] * (x.t[k] || 0); P += w[i] * (x.p[k] || 0); PP += w[i] * ((x.pp && x.pp[k]) || 0); if (w[i] > w[bi]) bi = i; });
  const b = wind.wx[bi];
  return {T, P, PP, kind: wxKind(b.c[k], b.day[k])};
}
function wxCell(t, w){
  if (!wind.wx || wind.start + t >= wind.wx[0].t.length) return '';
  const x = wxAt(t, w), pp = Math.round(PPround(x.PP));
  return `<span class="wxp" title="${WX_TEXT[x.kind]}, ${Math.round(x.T)} °C, Regen ${pp} % / ${x.P.toFixed(1)} mm"><svg viewBox="0 0 20 20">${WX_ICON[x.kind]}</svg>` +
    `<span class="tp">${Math.round(x.T)}°</span><span class="pp${pp >= 50 ? ' hi' : ''}">${pp ? pp + '%' : '–'}</span>` +
    `<span class="mm">${x.P >= 0.1 ? x.P.toFixed(1).replace('.', ',') : ''}</span></span>`;
}
function PPround(v){ return Math.round(v / 5) * 5; }
// Zusammenfassung der nächsten 24 h: Temperaturspanne + wann es regnet
function wxSummary(w, max){
  if (!wind.wx) { $('#wxSum').textContent = ''; return; }
  const n = Math.min(24, max), hrs = [];
  for (let t = 0; t <= n; t++) hrs.push(wxAt(t, w));
  const lo = Math.round(Math.min(...hrs.map(h => h.T))), hi = Math.round(Math.max(...hrs.map(h => h.T)));
  const wet = h => h.P >= 0.2 || (h.PP >= 60 && h.P >= 0.1);
  const hh = t => { if (t === 0) return 'jetzt'; const d = new Date(wind.times[wind.start + t] * 1000); return (d.getDate() !== new Date().getDate() ? 'morgen ' : '') + d.getHours() + ' Uhr'; };
  let s = hrs.findIndex(wet), txt;
  if (s < 0) txt = 'Nächste 24 h trocken';
  else {
    let e = s, sum = 0;
    while (e <= n && hrs[e].P >= 0.1) { sum += hrs[e].P; e++; }
    const kind = hrs[s].kind === 'snow' ? 'Schnee' : 'Regen';
    const amt = sum >= 0.1 ? `ca. ${sum.toFixed(1).replace('.', ',')} mm` : 'leicht';
    txt = (s === 0 ? `${kind} jetzt` : `${kind} ab ${hh(s)}`) + (e > n ? ` (${amt}, länger anhaltend)` : ` (${amt} bis ${hh(e)})`);
  }
  $('#wxSum').textContent = `${lo === hi ? lo : lo + ' bis ' + hi} °C · ${txt}`;
}

function buildStrip(){
  const c = focusLL(), w = weights(c.lat, c.lng), max = +$('#slider').max;
  const out = [];
  for (let t = 0; t <= max; t++){
    let u = 0, v = 0, g = 0;
    wind.pts.forEach((_, i) => { const o = toUV(pointVals(i, t)); u += w[i]*o.u; v += w[i]*o.v; g += w[i]*o.g; });
    const r = fromUV(u, v, g);
    const lab = t === 0 ? 'jetzt' : new Date(wind.times[wind.start + t] * 1000).toLocaleTimeString('de-DE', {hour:'2-digit', minute:'2-digit'});
    const col = r.s < 8 ? '#cfe3c9' : r.s < 20 ? '#c9a24a' : '#d9893b';
    out.push(`<div class="hr" data-t="${t}" title="${timeLabel(t)}: aus ${dirName(r.d)}, ${Math.round(r.s)} km/h, Böen ${Math.round(r.g)}">${lab}
      <svg viewBox="0 0 20 20"><path d="M10 2 L15 11 L11.5 10 L11.5 18 L8.5 18 L8.5 10 L5 11 Z" fill="${col}" transform="rotate(${(r.d + 180) % 360} 10 10)"/></svg>
      <b>${Math.round(r.s)}</b>${wxCell(t, w)}</div>`);
  }
  $('#strip').innerHTML = out.join('');
  wxSummary(w, max);
  updateInfo();
  const sel = $('#strip .hr.sel'); if (sel) sel.scrollIntoView({block:'nearest', inline:'center'});
}
$('#strip').onclick = e => { const h = e.target.closest('.hr'); if (!h) return; tIdx = +h.dataset.t; $('#slider').value = tIdx; buildField(); };
$('#slider').oninput = () => { tIdx = +$('#slider').value; if (wind) { buildField(); const s = $('#strip .hr.sel'); if (s) s.scrollIntoView({block:'nearest', inline:'center'}); } };
$('#bRefresh').onclick = () => fetchWind(true);
map.on('moveend', () => { queueWind(1200); if (wind) updateInfo(); });
setInterval(() => fetchWind(true), 30 * 60e3);

/* ---------- Nebel nur als Text (gleiche Abfrage wie Wind, Mitte des Reviers bzw. gewählter Sitz) ---------- */
// 0 = keiner, 1 = möglich, 2 = wahrscheinlich
function fogLevel(x, k){
  const vis = x.vis && x.vis[k], rh = x.rh[k], wd = x.ws[k], spread = x.t[k] - x.dew[k], code = x.c[k];
  if (code === 45 || code === 48 || (vis != null && vis < 1000) || (rh >= 97 && wd < 8)) return 2;
  if ((vis != null && vis < 4000) || (rh >= 94 && spread <= 1 && wd < 12)) return 1;
  return 0;
}
function fogText(){
  if (!wind || !wind.wx || !wind.wx[0].rh) return '';
  const c = focusLL(), w = weights(c.lat, c.lng), x = wind.wx[w.indexOf(Math.max(...w))];
  const von = wind.start + tIdx, bis = Math.min(von + 12, wind.times.length - 1);
  for (let k = von; k <= bis; k++){
    const l = fogLevel(x, k);
    if (!l) continue;
    const wann = k === von ? '' : ' ab ' + new Date(wind.times[k] * 1000).getHours() + ' Uhr';
    return (l === 2 ? 'Nebel wahrscheinlich' : 'Nebel möglich') + wann;
  }
  return 'Kein Nebel in den nächsten 12 h';
}
function showHint(){ $('#layerHint').textContent = fogText(); }

/* ---------- Regenkarte: eingebettete Karte von Windy, eigenes Fenster mit eigenem Zeitregler ---------- */
// Übertragen wird nur die auf rund 1 km gerundete Mitte des Reviers.
$('#bRain').onclick = () => {
  if (!navigator.onLine) return toast('Die Regenkarte braucht Internet.');
  const c = centerLL(), lat = c.lat.toFixed(2), lon = c.lng.toFixed(2);
  $('#rainFrame').src = 'https://embed.windy.com/embed2.html?lat=' + lat + '&lon=' + lon + '&detailLat=' + lat + '&detailLon=' + lon +
    '&zoom=8&level=surface&overlay=rain&product=ecmwf&marker=true&calendar=now&type=map&location=coordinates&metricWind=km%2Fh&metricTemp=%C2%B0C';
  $('#rainBox').showModal();
};
$('#rainBox').addEventListener('close', () => { $('#rainFrame').src = 'about:blank'; });

/* ---------- Animierte Windpfeile ---------- */
const pane = map.createPane('windPane');
pane.style.zIndex = 450; pane.style.pointerEvents = 'none';
const cv = document.createElement('canvas'); pane.appendChild(cv);
const ctx = cv.getContext('2d');
let W = 0, H = 0, layerPos = L.point(0, 0), parts = [];
const dpr = Math.min(window.devicePixelRatio || 1, 2);

function spawn(p){ p.x = Math.random() * W; p.y = Math.random() * H; p.age = 0; p.life = 70 + Math.random() * 110; p.k = 0; return p; }
function resetCanvas(){
  const s = map.getSize(); W = s.x; H = s.y;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  layerPos = map.containerPointToLayerPoint([0, 0]);
  L.DomUtil.setPosition(cv, layerPos);
  const n = Math.min(380, Math.round(W * H / 5500));
  parts = Array.from({length:n}, () => { const p = spawn({}); p.age = Math.random() * p.life; return p; });
  cv.style.display = '';
}
map.on('zoomstart', () => { cv.style.display = 'none'; });
map.on('moveend resize', resetCanvas);
resetCanvas();
$('#cParts').onchange = () => { pane.style.display = $('#cParts').checked ? '' : 'none'; };

const K = 0.05; // px pro Frame je km/h
// Pfeil je Windstärkefarbe, einmal vorgezeichnet: helle Spitze, Schaft blendet nach hinten aus
const SL = 64, SH = 14;
const SCHWEIF = ['242,247,238', '255,209,102', '255,123,74'].map(rgb => {
  const c = document.createElement('canvas'); c.width = SL * 2; c.height = SH * 2;
  const g = c.getContext('2d'); g.scale(2, 2); g.lineJoin = 'round';
  const x = SL - 2, y = SH / 2;
  const schaft = g.createLinearGradient(0, 0, x - 8, 0);
  schaft.addColorStop(0, `rgba(${rgb},0)`); schaft.addColorStop(1, `rgba(${rgb},1)`);
  const spitze = () => { g.beginPath(); g.moveTo(x, y); g.lineTo(x - 13, y - 5.5); g.lineTo(x - 9, y); g.lineTo(x - 13, y + 5.5); g.closePath(); };
  g.fillStyle = schaft; g.beginPath(); g.moveTo(0, y); g.lineTo(x - 8, y - 1.8); g.lineTo(x - 8, y + 1.8); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2.4; spitze(); g.stroke();
  g.fillStyle = `rgb(${rgb})`; spitze(); g.fill();
  return c;
});
function frame(){
  requestAnimationFrame(frame);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!field || !$('#cParts').checked || cv.style.display === 'none') return;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const p of parts){
    if (p.age >= p.life) spawn(p);
    if (p.k-- <= 0){
      const ll = map.layerPointToLatLng(L.point(layerPos.x + p.x, layerPos.y + p.y));
      const w = sample(ll.lat, ll.lng);
      p.dx = w.u * K; p.dy = -w.v * K; p.s = w.s; p.k = 25;
    }
    p.x += p.dx; p.y += p.dy; p.age++;
    if (p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) { spawn(p); continue; }
    const a = Math.min(1, p.age / 18, (p.life - p.age) / 18);
    if (a <= 0) continue;
    const ang = Math.atan2(p.dy, p.dx), c = Math.cos(ang) * dpr, si = Math.sin(ang) * dpr;
    const len = 22 + Math.min(p.s, 40) * 0.5;
    ctx.setTransform(c, si, -si, c, p.x * dpr, p.y * dpr);
    ctx.globalAlpha = a;
    ctx.drawImage(SCHWEIF[p.s < 8 ? 0 : p.s < 20 ? 1 : 2], -len, -SH / 2, len + 2, SH);
  }
  ctx.globalAlpha = 1;
}
requestAnimationFrame(frame);

/* ---------- Wind und Temperatur an einem Ort zu einem Zeitpunkt (für Module über RW) ---------- */
const wetterText = w => !w ? '' : `${Math.round(w.t)} °C, Wind ${Math.round(w.s)} km/h aus ${dirName(w.d)}`;
// ts fehlt = jetzt. Ergebnis: Werte, false = für diesen Zeitpunkt gibt es nichts (mehr als 92 Tage her), null = später erneut versuchen
async function wetterAn(p, ts){
  const alter = ts ? Date.now() - ts : 0, stunde = 3600e3, TAGE = 92;
  if (alter > TAGE * 24 * stunde) return false;
  if (alter < -stunde) return null;
  const jetzt = alter < stunde, felder = 'temperature_2m,wind_speed_10m,wind_direction_10m';
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p[0].toFixed(4)}&longitude=${p[1].toFixed(4)}&wind_speed_unit=kmh`
      + (jetzt ? `&current=${felder}` : `&hourly=${felder}&timeformat=unixtime&forecast_days=1&past_days=${Math.min(TAGE, Math.ceil(alter / (24 * stunde)) + 1)}`));
    const j = await r.json();
    let c = j.current;
    if (!jetzt) {
      const z = j.hourly.time, i = z.reduce((b, x, n) => Math.abs(x * 1000 - ts) < Math.abs(z[b] * 1000 - ts) ? n : b, 0);
      if (Math.abs(z[i] * 1000 - ts) > stunde) return null;
      c = Object.fromEntries(felder.split(',').map(k => [k, j.hourly[k][i]]));
    }
    const w = {t:c.temperature_2m, s:c.wind_speed_10m, d:c.wind_direction_10m};
    return Object.values(w).some(x => x == null) ? null : w;
  } catch(e) { return null; }
}
