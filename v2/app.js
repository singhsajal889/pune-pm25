/* CABL public site - reads only files in data/ written by the operational forecast and build_site_data.py */
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let STR = {};
const T = (k, def, v = {}) => (STR[k] || def).replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '');

/* CPCB 24-h classes (upper bounds, µg/m³) */
const CLASSES = ['Good', 'Satisfactory', 'Moderate', 'Poor', 'Very poor', 'Severe'];
const BOUNDS = {'PM2.5': [30, 60, 90, 120, 250, Infinity], 'PM10': [50, 100, 250, 350, 430, Infinity]};
const HEALTH = [ /* CPCB National AQI health impacts */
  'Minimal impact.',
  'May cause minor breathing discomfort to sensitive people.',
  'May cause breathing discomfort to people with lung disease such as asthma, and discomfort to people with heart disease, children and older adults.',
  'May cause breathing discomfort to people on prolonged exposure, and discomfort to people with heart disease.',
  'May cause respiratory illness to people on prolonged exposure. Effects may be more pronounced in people with lung and heart diseases.',
  'May cause respiratory effects even on healthy people, and serious health impacts on people with lung or heart disease. Effects may be felt even during light physical activity.'];
const cls = (v, pol) => v == null || !isFinite(v) ? -1 : BOUNDS[pol].findIndex(b => Math.round(v) <= b);
const col = k => k < 0 ? 'var(--na)' : `var(--c${k + 1})`;
const txt = k => k >= 4 ? '#fff' : '#111';
const badge = (v, pol) => { const k = cls(v, pol); return k < 0 ? '<span class="mute">–</span>' : `<span class="badge" style="background:${col(k)};color:${txt(k)}">${Math.round(v)}</span>`; };
const pDate = s => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const fDate = s => pDate(s).toLocaleDateString('en-IN', {weekday: 'short', day: 'numeric', month: 'short'});
const sDate = s => pDate(s).toLocaleDateString('en-IN', {day: 'numeric', month: 'short'});
const mean = a => { const b = a.filter(x => x != null && isFinite(x)); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null; };
const fmt = (v, d = 1) => v == null ? '–' : Number(v).toFixed(d);

let D = {}, pol = 'PM2.5', station = null, tsPol = null;
const FC = () => pol === 'PM2.5' ? D.fc25 : D.fc10;
const RT = () => pol === 'PM2.5' ? D.rt25 : D.rt10;

async function load() {
  const get = (f, opt) => fetch('data/' + f).then(r => r.ok ? r.json() : Promise.reject(f)).catch(e => opt ? null : Promise.reject(e));
  try { STR = await fetch('i18n/en.json').then(r => r.ok ? r.json() : {}); } catch (e) { STR = {}; }
  document.querySelectorAll('[data-t]').forEach(el => { if (STR[el.dataset.t]) el.innerHTML = STR[el.dataset.t]; });
  [D.fc25, D.fc10, D.rt25, D.rt10, D.ts, D.perf, D.bnd] = await Promise.all([
    get('forecast.json'), get('forecast_pm10.json', 1), get('realtime.json', 1), get('realtime_pm10.json', 1),
    get('timeseries.json', 1), get('performance.json', 1), get('boundary.geojson', 1)]);
  station = FC().stations.map(s => s.name).sort()[0];
  initMap(); render();
}

function render() {
  $('#pPM25').setAttribute('aria-pressed', pol === 'PM2.5'); $('#pPM10').setAttribute('aria-pressed', pol === 'PM10');
  hero(); drawMarkers(); stationSel(); stationView(); table(); perf(); mapImgs(); dataInfo();
}

/* ---------- hero ---------- */
function hero() {
  const F = FC(), st = F.stations, L = F.lead_dates;
  const m = [0, 1, 2].map(i => mean(st.map(s => s.forecast[i])));
  const poor = [0, 1, 2].map(i => st.filter(s => cls(s.forecast[i], pol) >= 3).length);
  const k = cls(m[0], pol);
  $('#todayBox').style.background = col(k); $('#todayBox').style.color = txt(k);
  $('#todayLbl').textContent = T('today_lbl', '{pol} today in Pune · {date}', {pol, date: fDate(L[0])});
  $('#todayCls').textContent = CLASSES[k] || '–';
  $('#todayVal').textContent = T('today_val', 'City average forecast {v} µg/m³ · {p} of {n} stations Poor or worse',
    {v: Math.round(m[0]), p: poor[0], n: st.length});
  const trend = (a, b, ref) => a == null || b == null ? '' : (b > a * 1.1 ? T('worse', 'worse than') : b < a * 0.9 ? T('better', 'better than') : T('similar', 'about the same as')) + ' ' + ref;
  let s = T('sum1', 'Today {pol} is expected to be {cls} on average across Pune’s {n} monitoring stations', {pol, cls: (CLASSES[k] || '').toLowerCase(), n: st.length});
  s += poor[0] ? T('sum2', ', with {p} station{s} at Poor or worse.', {p: poor[0], s: poor[0] > 1 ? 's' : ''}) : '.';
  s += ' ' + T('sum3', 'Tomorrow air quality is expected to be {t}, and the day after {t2}.', {t: trend(m[0], m[1], T('ref_today', 'today')), t2: trend(m[1], m[2], T('ref_tom', 'tomorrow'))});
  $('#summary').textContent = s;
  $('#outlook').innerHTML = [0, 1, 2].map(i => { const c = cls(m[i], pol); return `<div class="day"><div class="d">${[T('d_today', 'Today'), T('d_tom', 'Tomorrow'), T('d_after', 'Day after')][i]} · ${esc(fDate(L[i]))}</div>
    <div class="v">${m[i] == null ? '–' : Math.round(m[i])} <span class="small mute">µg/m³</span></div><div class="bar" style="background:${col(c)}"></div>
    <div class="small"><b>${CLASSES[c] || '–'}</b> · ${poor[i]} ${T('poor_n', 'Poor+')}</div></div>`; }).join('');
  $('#health').innerHTML = `<b>${T('health_lbl', 'Health advice for today (CPCB)')}:</b> ${esc(HEALTH[k] || '')}`;
  $('#mapCaption').textContent = T('map_cap', 'Forecast for today, {date}.', {date: fDate(L[0])});
}

/* ---------- map: QGIS image (qgis_site_maps.py) ---------- */
const key = () => pol === 'PM2.5' ? 'pm25' : 'pm10';
function initMap() {}
function drawMarkers() {
  const img = $('#stMapImg'), F = FC();
  img.src = `data/maps/qgis_stations_${key()}.jpg?v=${encodeURIComponent(F.issue_date)}`;
  img.alt = T('map_alt', '{pol} forecast for today at {n} CPCB stations, coloured by CPCB class', {pol, n: F.stations.length});
  img.onerror = () => { $('#map').innerHTML = `<p class="mute" style="padding:16px">${T('map_na', 'Map image not available yet.')}</p>`; };
}

/* ---------- station explorer ---------- */
function stationSel() {
  const names = FC().stations.map(s => s.name).sort();
  if (!names.includes(station)) station = names[0];
  $('#stSel').innerHTML = names.map(n => `<option${n === station ? ' selected' : ''}>${esc(n)}</option>`).join('');
}
function stationView() {
  const F = FC(), s = F.stations.find(x => x.name === station), R = RT(), now = R && R.stations.find(x => x.name === station);
  $('#stNow').textContent = now ? Math.round(now.value) : '–';
  $('#stNowBadge').innerHTML = now ? `<span class="badge" style="background:${col(cls(now.value, pol))};color:${txt(cls(now.value, pol))}">${CLASSES[cls(now.value, pol)]}</span>` : '';
  $('#stNowLbl').textContent = now ? T('now_lbl', 'Running 24-hour average, ending {t} IST, {d} (provisional CPCB data)', {t: now.time.slice(11, 16), d: sDate(now.time)}) : T('now_na', 'No live value at the moment.');
  const days = [T('d_today', 'Today'), T('d_tom', 'Tomorrow'), T('d_after', 'Day after')];
  $('#stFc').innerHTML = s.forecast.map((v, i) => { const k = cls(v, pol); return `<div><span class="small mute">${days[i]}<br>${esc(fDate(F.lead_dates[i]))}</span><b>${v == null ? '–' : Math.round(v)}</b><span class="badge" style="background:${col(k)};color:${txt(k)}">${CLASSES[k] || '–'}</span></div>`; }).join('');
  const t0 = s.forecast[0], t1 = s.forecast[1];
  $('#stText').textContent = t0 == null ? '' : T('st_text', 'At {st}, {pol} today is forecast at {v} µg/m³ ({c}). Tomorrow: {v1} µg/m³ ({c1}).',
    {st: station, pol, v: Math.round(t0), c: CLASSES[cls(t0, pol)], v1: t1 == null ? '–' : Math.round(t1), c1: CLASSES[cls(t1, pol)] || '–'});
  barChart();
}
function barChart() {
  const el = $('#stChart'), F = FC(), s = F.stations.find(x => x.name === station), ts = D.ts && D.ts[pol];
  const bars = [];
  if (ts && ts.series[station]) {
    const ob = ts.series[station].obs, last = ts.dates.indexOf(ts.last_observed);
    for (let i = Math.max(0, last - 4); i <= last; i++) bars.push({d: ts.dates[i], v: ob[i], fc: false});
  }
  F.lead_dates.forEach((d, i) => bars.push({d, v: s.forecast[i], fc: true}));
  const draw = () => {
    if (el.clientWidth < 60) return;
    const W = el.clientWidth, H = el.clientHeight, pl = 36, pb = 40, pt = 22, n = bars.length;
    const top = niceMax(Math.max(...bars.map(b => b.v || 0)) * 1.12), y = v => pt + (H - pt - pb) * (1 - v / top), bw = (W - pl) / n;
    let g = '<defs>' + CLASSES.map((c, k) => `<pattern id="h${k}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="${col(k)}" opacity=".25"/><rect width="3" height="6" fill="${col(k)}"/></pattern>`).join('') + '</defs>';
    ticks(top).forEach(t => g += `<line x1="${pl}" x2="${W}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${t}</text>`);
    const split = bars.findIndex(b => b.fc);
    if (split > 0) g += `<line x1="${pl + split * bw}" x2="${pl + split * bw}" y1="${pt - 14}" y2="${H - pb}" stroke="var(--mute)" stroke-dasharray="3 3"/><text x="${pl + split * bw + 4}" y="${pt - 6}" font-size="11" fill="var(--mute)">${T('fc_lbl', 'forecast')}</text>`;
    bars.forEach((b, i) => {
      const x = pl + i * bw + bw * .18, w = bw * .64, k = cls(b.v, pol);
      if (b.v != null) g += `<rect x="${x}" y="${y(b.v)}" width="${w}" height="${y(0) - y(b.v)}" rx="3" fill="${b.fc ? `url(#h${k})` : col(k)}" stroke="${col(k)}" stroke-width="${b.fc ? 1.5 : 0}"><title>${esc(fDate(b.d))}: ${Math.round(b.v)} µg/m³</title></rect>
        <text x="${x + w / 2}" y="${y(b.v) - 5}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--ink)">${Math.round(b.v)}</text>`;
      else g += `<text x="${x + w / 2}" y="${y(0) - 6}" text-anchor="middle" font-size="12" fill="var(--mute)">–</text>`;
      g += `<text x="${x + w / 2}" y="${H - pb + 16}" text-anchor="middle" font-size="11" fill="var(--mute)">${esc(sDate(b.d))}</text>`;
    });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Measured daily means and forecast for ${esc(station)}">${g}</svg>`;
  };
  draw(); (el._ro ||= new ResizeObserver(() => el._draw && el._draw())).observe(el); el._draw = draw;
}
const stepOf = v => [5, 10, 20, 25, 50, 100, 200].find(s => v / s <= 5) || 500;
const niceMax = v => { v = Math.max(v, 10); const s = stepOf(v); return Math.ceil(v / s) * s; };
const ticks = top => { const s = stepOf(top), t = []; for (let v = 0; v <= top + 1e-9; v += s) t.push(v); return t; };

/* ---------- all stations table ---------- */
function table() {
  const F = FC(), R = RT(), y = $('#showY').checked, L = F.lead_dates;
  const head = `<thead><tr><th>${T('th_st', 'Station')}</th><th class="n">${T('th_now', 'Now (running 24-h avg)')}</th>${y ? `<th class="n">${T('th_y', 'Yesterday (measured)')}</th>` : ''}` +
    L.map((d, i) => `<th class="n">${[T('d_today', 'Today'), T('d_tom', 'Tomorrow'), T('d_after', 'Day after')][i]}<br>${esc(sDate(d))}</th>`).join('') + '</tr></thead>';
  const rows = [...F.stations].sort((a, b) => a.name.localeCompare(b.name)).map(s => {
    const now = R && R.stations.find(x => x.name === s.name);
    return `<tr><td>${esc(s.name)}</td><td class="n">${badge(now && now.value, pol)}</td>${y ? `<td class="n">${badge(s.persistence, pol)}</td>` : ''}${s.forecast.map(v => `<td class="n">${badge(v, pol)}</td>`).join('')}</tr>`; }).join('');
  $('#tbl').innerHTML = head + '<tbody>' + rows + '</tbody>';
  $('#tblNote').textContent = T('tbl_note', 'Forecast values are daily means in µg/m³, issued {t} IST. "Now" is the latest running 24-hour average from the live CPCB feed.', {t: F.issued_ist});
}

/* ---------- trend chart (item 5) ---------- */
function trend() {
  const ts = D.ts && D.ts[tsPol]; if (!ts) { $('#tsNote').textContent = T('ts_na', 'Trend data not available.'); return; }
  const N = tsPol === 'PM2.5' ? 20 : 15, last = ts.dates.indexOf(ts.last_observed), a = Math.max(0, last - N + 1), b = ts.dates.length - 1;
  const st = $('#tsSt').value || 'PMR mean', S = ts.series[st]; if (!S) return;
  const dates = ts.dates.slice(a, b + 1), ser = [['obs', T('ts_obs', 'Measured'), 'var(--ink)', 3], ['d1', T('ts_d1', 'Day 1 forecast'), '#0b3d91', 2.4], ['d2', T('ts_d2', 'Day 2 forecast'), '#3b7dd8', 2.4], ['d3', T('ts_d3', 'Day 3 forecast'), '#8fbbe8', 2.4]];
  const vals = ser.flatMap(([k]) => S[k].slice(a, b + 1)).filter(v => v != null);
  const el = $('#tsChart');
  const draw = () => {
    if (el.clientWidth < 60) return;
    const W = el.clientWidth, H = el.clientHeight, pl = 40, pr = 12, pt = 14, pb = 34, n = dates.length;
    const top = niceMax(Math.max(...vals) * 1.08), x = i => pl + (W - pl - pr) * (i / Math.max(1, n - 1)), y = v => pt + (H - pt - pb) * (1 - v / top);
    let g = ''; const ahead = last - a + 1;
    if (ahead < n) g += `<rect x="${x(ahead - .5)}" y="${pt}" width="${Math.max(0, W - pr - x(ahead - .5))}" height="${H - pt - pb}" fill="var(--line)" opacity=".5"/><text x="${x(ahead - .5) + 4}" y="${pt + 12}" font-size="11" fill="var(--mute)">${T('ahead', 'ahead')}</text>`;
    ticks(top).forEach(t => g += `<line x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)"/><text x="${pl - 6}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${t}</text>`);
    const step = Math.ceil(n / (W < 520 ? 4 : 8));
    dates.forEach((d, i) => { if (i % step === 0) g += `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" font-size="11" fill="var(--mute)">${esc(sDate(d))}</text>`; });
    ser.slice().reverse().forEach(([k, lab, c, w]) => {
      const v = S[k].slice(a, b + 1); let p = '', on = false;
      v.forEach((q, i) => { if (q == null) { on = false; return; } p += (on ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(q).toFixed(1); on = true; });
      g += `<path d="${p}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round"/>`;
      if (k === 'obs') v.forEach((q, i) => { if (q != null) g += `<circle cx="${x(i)}" cy="${y(q)}" r="3.5" fill="${c}"><title>${esc(sDate(dates[i]))} measured: ${Math.round(q)}</title></circle>`; });
    });
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(tsPol)} measured and forecast, ${esc(st)}">${g}</svg>`;
  };
  draw(); (el._ro ||= new ResizeObserver(() => el._draw && el._draw())).observe(el); el._draw = draw;
  $('#tsKey').innerHTML = ser.map(([, lab, c]) => `<span><i style="background:${c}"></i>${esc(lab)}</span>`).join('');
  $('#tsNote').textContent = T('ts_note', 'Last {n} days of {pol} (µg/m³), city mean or one station. Measured = daily mean of the quality-checked live CPCB feed. Day 1, 2 and 3 forecasts were issued on the day itself, one day before and two days before. The shaded part shows forecasts not yet measured. The axis grows with the highest value.', {n: N, pol: tsPol});
}

/* ---------- performance (item 6) ---------- */
function perf() {
  const P = D.perf; if (!P) { $('#perfBody').innerHTML = '<p class="mute">Not available.</p>'; return; }
  const lv = P.live[pol], md = P.model[pol], L = [1, 2, 3];
  const row = (lab, s, unit = 'days') => `<tr><td>${lab}</td><td class="n">${s && s.r2 != null ? s.r2.toFixed(2) : '–'}</td><td class="n">${fmt(s && s.rmse)}</td><td class="n">${s && s.bias != null ? (s.bias > 0 ? '+' : '') + s.bias.toFixed(1) : '–'}</td><td class="n">${fmt(s && s.mae)}</td><td class="n">${s ? s.n : '–'}</td></tr>`;
  const th = n => `<thead><tr><th></th><th class="n">R² <span class="info" title="Coefficient of determination: 1 = perfect, 0 = no better than always using the period's average, below 0 = worse than that">i</span></th><th class="n">RMSE <span class="info" title="Typical size of the error, µg/m³">i</span></th><th class="n">Bias <span class="info" title="Average forecast minus measured, µg/m³; negative = forecast too low">i</span></th><th class="n">MAE <span class="info" title="Average size of the error, µg/m³">i</span></th><th class="n">${n}</th></tr></thead>`;
  const lead = k => T('lead', 'Day {k} forecast', {k});
  const stLead = $('#perfLead') ? $('#perfLead').value : '1';
  const st = Object.entries(lv.stations).sort((a, b) => a[0].localeCompare(b[0]));
  $('#perfBody').innerHTML = `
    <h3>${T('perf_live', 'Live forecasts, {a} to {b}', {a: sDate(lv.period[0]), b: sDate(lv.period[1])})}</h3>
    <p class="small mute">${T('perf_live_note', 'Every forecast issued since quality-checked live data began, scored against the quality-checked live CPCB feed. The period is still short, so these numbers will change as data accumulates.')}</p>
    <h3 style="font-size:16px;margin-top:14px">${T('perf_pmr', 'Pune region (PMR): mean of all stations')}</h3>
    <div class="scroll"><table>${th(T('n_days', 'Days'))}<tbody>${L.map(k => row(lead(k), lv.pmr_mean[k])).join('')}</tbody></table></div>
    <h3 style="font-size:16px;margin-top:18px">${T('perf_st', 'Each station')} <select id="perfLead" aria-label="Forecast day" style="margin-left:8px">${L.map(k => `<option value="${k}"${String(k) === stLead ? ' selected' : ''}>${lead(k)}</option>`).join('')}</select></h3>
    <div class="scroll"><table>${th(T('n_days', 'Days'))}<tbody>${st.map(([n, s]) => row(esc(n), s[stLead])).join('')}${row('<b>' + T('all_sd', 'All station-days') + '</b>', lv.all_station_days[stLead])}</tbody></table></div>
    <h3 style="margin-top:22px">${T('perf_model', 'Model training and testing')}</h3>
    <p class="small mute">${T('perf_model_note', 'Training: {a}, data the model learned from, so these scores are optimistic. Test: {c}, data the model never saw.', {a: `${sDate(md.training.period[0])} ${md.training.period[0].slice(0, 4)} – ${sDate(md.training.period[1])} ${md.training.period[1].slice(0, 4)}`, c: `${sDate(md.test.period[0])} – ${sDate(md.test.period[1])} ${md.test.period[1].slice(0, 4)}`})}</p>
    <div class="scroll"><table>${th(T('n_days', 'Days'))}<tbody>
      <tr><td colspan="6"><b>${T('perf_pmr', 'Pune region (PMR): mean of all stations')}</b></td></tr>
      ${L.map(k => row(T('train_l', 'Training') + ' · ' + lead(k), md.training.pmr_mean[k])).join('')}${L.map(k => row(T('test_l', 'Test') + ' · ' + lead(k), md.test.pmr_mean[k])).join('')}
      <tr><td colspan="6"><b>${T('all_sd', 'All station-days')}</b></td></tr>
      ${L.map(k => row(T('train_l', 'Training') + ' · ' + lead(k), md.training.all_station_days[k])).join('')}${L.map(k => row(T('test_l', 'Test') + ' · ' + lead(k), md.test.all_station_days[k])).join('')}
    </tbody></table></div>`;
  $('#perfLead').onchange = perf;
}

/* ---------- maps + data info ---------- */
function mapImgs() {
  const F = FC(), days = [T('d_today', 'Today'), T('d_tom', 'Tomorrow'), T('d_after', 'Day after')];
  $('#mapImgs').innerHTML = ['D', 'D1', 'D2'].map((m, i) => `<figure style="margin:0"><img src="data/maps/qgis_${key()}_${m}.jpg?v=${encodeURIComponent(F.issue_date)}" alt="${esc(pol)} 1 km forecast map, ${esc(fDate(F.lead_dates[i]))}" style="width:100%;border-radius:10px;border:1px solid var(--line)" loading="lazy"><figcaption class="small mute">${days[i]} · ${esc(fDate(F.lead_dates[i]))}</figcaption></figure>`).join('');
}
function dataInfo() {
  const F = FC(), R = RT();
  const items = [
    [T('di_meas', 'Measurements'), T('di_meas_v', 'CPCB continuous monitoring stations (CAAQMS), live feed from data.gov.in, checked automatically for faulty readings; {n} stations', {n: F.stations.length})],
    [T('di_wx', 'Weather forecast'), T('di_wx_v', 'ECMWF IFS HRES 9 km, run of {r} UTC (via Open-Meteo)', {r: String(F.weather_run_utc).slice(0, 16)})],
    [T('di_cams', 'Haze forecast'), T('di_cams_v', 'Copernicus CAMS aerosol and PM2.5 forecast ({c})', {c: F.cams})],
    [T('di_model', 'Forecast model'), T('di_model_v', 'Machine-learning model (LightGBM) trained on Pune data, March 2024 – December 2025')],
    [T('di_issued', 'Forecast issued'), `${esc(F.issued_ist)} IST`],
    [T('di_live', 'Live data updated'), R ? `${esc(R.updated_ist)} IST` : '–'],
    [T('di_hor', 'Forecast horizon'), T('di_hor_v', 'Today, tomorrow and the day after, as daily means')]];
  $('#dataDl').innerHTML = items.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  $('#limits').textContent = T('limits', 'Limits: the forecast reacts late to sudden rises and falls; between stations the 1 km map is less accurate; live values are provisional and may change after CPCB validation; missing values are shown as –, never as zero.');
}

/* ---------- events ---------- */
$('#pPM25').onclick = () => { pol = 'PM2.5'; render(); };
$('#pPM10').onclick = () => { pol = 'PM10'; render(); };
$('#stSel').onchange = e => { station = e.target.value; stationView(); };
$('#showY').onchange = table;
const openTs = p => {
  tsPol = tsPol === p ? null : p;
  $('#tsPM25').setAttribute('aria-pressed', tsPol === 'PM2.5'); $('#tsPM10').setAttribute('aria-pressed', tsPol === 'PM10');
  $('#tsCard').hidden = $('#tsSt').hidden = !tsPol;
  if (!tsPol) return;
  const names = Object.keys(D.ts[tsPol].series).filter(n => n !== 'PMR mean').sort(), cur = $('#tsSt').value || 'PMR mean';
  $('#tsSt').innerHTML = `<option value="PMR mean">${T('pmr_opt', 'Pune region (mean of all stations)')}</option>` + names.map(n => `<option${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('');
  trend();
};
$('#tsPM25').onclick = () => openTs('PM2.5');
$('#tsPM10').onclick = () => openTs('PM10');
$('#tsSt').onchange = trend;
load().catch(e => { $('#todayCls').textContent = 'Data not available'; $('#summary').textContent = 'The forecast files could not be loaded (' + e + ').'; });
}
