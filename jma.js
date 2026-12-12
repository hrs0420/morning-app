// 気象庁のデータから「今日の天気」を組み立てる共通モジュール
// ページ（index.html）と GitHub Actions のスクリプト（scripts/update-data.mjs）の両方で使います。
//
// 使うデータ（すべて気象庁ホームページ）
//   現在の気温・今日の最低気温 … アメダスの観測値（10分ごと）
//   天気の文章・降水確率・最高気温 … 府県天気予報（5時・11時・17時発表）
//   3時間ごとの気温と天気 … 地域時系列予報（府県天気予報と同時に発表）

const JMA = 'https://www.jma.go.jp/bosai';

// office: 府県予報区 / area: 一次細分区域の名前 / class10: 一次細分区域コード
// point: 予報の気温地点 / amedas: アメダス地点番号
export const REGIONS = [
  { id: 'fukuoka', name: '福岡市',   office: '400000', area: '福岡地方',   class10: '400010', point: '福岡',   amedas: '82182' },
  { id: 'tokyo',   name: '東京23区', office: '130000', area: '東京地方',   class10: '130010', point: '東京',   amedas: '44132' },
  { id: 'osaka',   name: '大阪市',   office: '270000', area: '大阪府',     class10: '270000', point: '大阪',   amedas: '62078' },
  { id: 'nagoya',  name: '名古屋市', office: '230000', area: '西部',       class10: '230010', point: '名古屋', amedas: '51106' },
  { id: 'sendai',  name: '仙台市',   office: '040000', area: '東部',       class10: '040010', point: '仙台',   amedas: '34392' },
  { id: 'sapporo', name: '札幌市',   office: '016000', area: '石狩地方',   class10: '016010', point: '札幌',   amedas: '14163' },
  { id: 'naha',    name: '那覇市',   office: '471000', area: '本島中南部', class10: '471010', point: '那覇',   amedas: '91197' }
];

export const HOURS = [6, 9, 12, 15, 18, 21];

const pad = n => String(n).padStart(2, '0');
// 日本時間の日付（YYYY-MM-DD）
export const jstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const jstHour = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).getUTCHours();
const num = v => v === '' || v == null || isNaN(+v) ? null : +v;

// 天気の文章からアイコンの種類を決める
export function condFromText(t) {
  const s = String(t ?? '').replace(/\s+/g, '');
  if (!s) return null;
  if (s.startsWith('雪')) return 'snow';
  if (s.startsWith('雨')) return 'rain';
  if (s.startsWith('晴')) return /くもり|曇|雨|雪/.test(s) ? 'partly' : 'sun';
  return 'cloud';
}

// 府県天気予報：今日の天気の文章、6時間ごとの降水確率、今日の最高・最低気温
export function parseForecast(json, region, today) {
  const rep = json[0];
  const [wx, pops, temps] = rep.timeSeries;
  const pick = (ts, key, name) => ts?.areas.find(a => a[key].name === name) || ts?.areas[0];
  const wa = pick(wx, 'area', region.area);
  const di = wx.timeDefines.findIndex(t => t.slice(0, 10) === today);
  const text = di >= 0 ? wa.weathers[di].replace(/\s+/g, ' ').trim() : null;
  const pa = pick(pops, 'area', region.area);
  const blocks = (pops?.timeDefines || [])
    .map((t, i) => ({ date: t.slice(0, 10), hour: +t.slice(11, 13), pop: num(pa.pops[i]) }))
    .filter(b => b.date === today && b.pop != null);
  // 気温は「今日0時＝朝の最低」「今日9時＝日中の最高」。
  // 朝5時・11時の発表では今日の最低がなく、0時の欄に最高が入るので、9時より後に並ぶ0時は使わない。
  let high = null, low = null, seen9 = false;
  const ta = pick(temps, 'area', region.point);
  (temps?.timeDefines || []).forEach((t, i) => {
    if (t.slice(0, 10) !== today) return;
    const h = t.slice(11, 13), v = num(ta.temps[i]);
    if (h === '09') { high = v; seen9 = true; }
    if (h === '00' && !seen9) low = v;
  });
  // 週間予報に今日の値があれば補う
  const week = json[1]?.timeSeries?.[1];
  if (week) {
    const wi = week.timeDefines.findIndex(t => t.slice(0, 10) === today);
    const wa2 = week.areas.find(a => a.area.code === region.amedas) || week.areas.find(a => a.area.name === region.point);
    if (wi >= 0 && wa2) { high ??= num(wa2.tempsMax[wi]); low ??= num(wa2.tempsMin[wi]); }
  }
  return { text, blocks, high, low, reportAt: rep.reportDatetime, office: rep.publishingOffice };
}

// 地域時系列予報：3時間ごとの気温と天気
export function parseTimeSeries(json, today) {
  const area = json.areaTimeSeries, pt = json.pointTimeSeries;
  const slots = [];
  (area?.timeDefines || []).forEach((t, i) => {
    const dt = t.dateTime;
    slots.push({ date: dt.slice(0, 10), hour: +dt.slice(11, 13), weather: area.weather?.[i] ?? null, temp: null });
  });
  (pt?.timeDefines || []).forEach((t, i) => {
    const dt = t.dateTime, s = slots.find(x => x.date === dt.slice(0, 10) && x.hour === +dt.slice(11, 13));
    if (s) s.temp = num(pt.temperature?.[i]);
  });
  let max = null, min = null;
  (pt?.timeDefines || []).forEach((t, i) => {
    if (t.dateTime.slice(0, 10) !== today) return;
    max ??= num(pt.maxTemperature?.[i]);
    min ??= num(pt.minTemperature?.[i]);
  });
  return { slots: slots.filter(s => s.date === today), max, min, reportAt: json.reportDateTime };
}

// アメダスの観測値（10分ごと、3時間ずつのファイル）
const blockFile = (code, ymd, hour) => `${JMA}/amedas/data/point/${code}/${ymd}_${pad(Math.floor(hour / 3) * 3)}.json`;
const val = x => Array.isArray(x) && x[0] != null ? x[0] : null;

/**
 * 今日の天気を気象庁から取得して組み立てる
 * get(url, 'json'|'text') は取得関数（ページと Node で差し替え）
 */
export async function getJmaWeather(region, get, now = new Date()) {
  const today = jstDate(now);
  const ymd = today.replace(/-/g, '');
  const [fc, ts, latest] = await Promise.all([
    get(`${JMA}/forecast/data/forecast/${region.office}.json`, 'json').then(j => parseForecast(j, region, today)).catch(e => ({ error: e })),
    get(`${JMA}/jmatile/data/wdist/VPFD/${region.class10}.json`, 'json').then(j => parseTimeSeries(j, today)).catch(e => ({ error: e })),
    get(`${JMA}/amedas/data/latest_time.txt`, 'text').then(t => String(t).trim()).catch(() => null)
  ]);
  if (fc.error && ts.error) throw fc.error;

  // 観測：最新時刻（例 2026-12-13T08:00:00+09:00）と、過ぎた時間帯の値
  let obs = null;
  const obsAt = {};
  if (latest && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(latest)) {
    const lDate = latest.slice(0, 10), lHour = +latest.slice(11, 13), lMin = latest.slice(14, 16);
    const key = `${lDate.replace(/-/g, '')}${pad(lHour)}${lMin}00`;
    const past = lDate === today ? HOURS.filter(h => h <= lHour) : [];
    const files = new Map([[blockFile(region.amedas, lDate.replace(/-/g, ''), lHour), null]]);
    past.forEach(h => files.set(blockFile(region.amedas, ymd, h), null));
    await Promise.all([...files.keys()].map(u => get(u, 'json').then(j => files.set(u, j)).catch(() => {})));
    const all = Object.assign({}, ...[...files.values()].filter(Boolean));
    const o = all[key];
    if (o && val(o.temp) != null) {
      obs = { temp: val(o.temp), at: latest,
              min: lDate === today ? val(o.minTemp) : null, max: lDate === today ? val(o.maxTemp) : null };
    }
    past.forEach(h => { const v = val(all[`${ymd}${pad(h)}0000`]?.temp); if (v != null) obsAt[h] = v; });
  }

  const f = fc.error ? null : fc, t = ts.error ? null : ts;
  const popAt = h => f?.blocks.find(b => h >= b.hour && h < b.hour + 6)?.pop ?? null;
  const hourly = HOURS.map(h => {
    const s = t?.slots.find(x => x.hour === h);
    const observed = obsAt[h] != null;
    return { hour: h, temp: observed ? obsAt[h] : s?.temp ?? null, observed,
             condition: condFromText(s?.weather), pop: popAt(h) };
  });

  // 最高：府県天気予報 → 地域時系列予報の最高。観測がすでに上回っていれば観測値。
  let high = f?.high ?? t?.max ?? null, highFrom = 'forecast';
  if (obs?.max != null && (high == null || obs.max > high)) { high = obs.max; highFrom = 'observed'; }
  // 最低：今日の予報があれば予報、なければ今日0時からの観測の最低。
  let low = f?.low ?? t?.min ?? null, lowFrom = 'forecast';
  if (obs?.min != null && (low == null || obs.min < low)) { low = obs.min; lowFrom = 'observed'; }

  const dayPops = (f?.blocks || []).filter(b => b.hour + 6 > Math.max(6, jstHour(now))).map(b => b.pop);
  const nowSlot = t?.slots.filter(s => s.hour <= jstHour(now)).at(-1) || t?.slots[0];
  const text = f?.text ?? null;
  return {
    condition: condFromText(text) || condFromText(nowSlot?.weather) || 'cloud',
    text,
    high, low, highFrom, lowFrom,
    pop: dayPops.length ? Math.max(...dayPops) : null,
    current: { temp: obs?.temp ?? nowSlot?.temp ?? null, observed: obs != null,
               observedAt: obs?.at ?? null, condition: condFromText(nowSlot?.weather) || condFromText(text) },
    hourly,
    station: region.point,
    jmaReportAt: f?.reportAt ?? t?.reportAt ?? null,
    fetchedAt: now.toISOString()
  };
}
