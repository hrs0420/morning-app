// 天気とニュースを取得して data.json に保存するスクリプト
// GitHub Actions から30分ごとに実行されます（.github/workflows/update.yml）。
// 実行: node scripts/update-data.mjs
//
// 出典
//   天気: 気象庁ホームページ（天気予報のJSONを加工して利用）
//         Open-Meteo.com（気象庁モデル。CC BY 4.0）
//   ニュース: 各配信元の公式RSS（見出し・要約・リンクのみ表示し、本文は転載しません）

import { readFile, writeFile } from 'node:fs/promises';

const OUT = new URL('../data.json', import.meta.url);
const UA = { 'User-Agent': 'morning-app (GitHub Actions; personal use)' };

// 地域：気象庁の府県予報区コード、予報区の名前、気温の地点名、緯度経度
export const REGIONS = [
  { id: 'fukuoka', name: '福岡市',   office: '400000', area: '福岡地方',   point: '福岡',   lat: 33.59, lon: 130.40 },
  { id: 'tokyo',   name: '東京23区', office: '130000', area: '東京地方',   point: '東京',   lat: 35.69, lon: 139.69 },
  { id: 'osaka',   name: '大阪市',   office: '270000', area: '大阪府',     point: '大阪',   lat: 34.69, lon: 135.50 },
  { id: 'nagoya',  name: '名古屋市', office: '230000', area: '西部',       point: '名古屋', lat: 35.18, lon: 136.91 },
  { id: 'sendai',  name: '仙台市',   office: '040000', area: '東部',       point: '仙台',   lat: 38.27, lon: 140.87 },
  { id: 'sapporo', name: '札幌市',   office: '016000', area: '石狩地方',   point: '札幌',   lat: 43.06, lon: 141.35 },
  { id: 'naha',    name: '那覇市',   office: '471000', area: '本島中南部', point: '那覇',   lat: 26.21, lon: 127.68 }
];

// ニュースの取得元（公式RSS）
export const FEEDS = [
  { category: 'tech', source: 'ITmedia NEWS',               url: 'https://rss.itmedia.co.jp/rss/2.0/news_bursts.xml' },
  { category: 'biz',  source: 'ITmedia ビジネスオンライン', url: 'https://rss.itmedia.co.jp/rss/2.0/business.xml' },
  { category: 'ent',  source: 'Yahoo!ニュース',             url: 'https://news.yahoo.co.jp/rss/topics/entertainment.xml' },
  { category: 'ent',  source: 'Yahoo!ニュース',             url: 'https://news.yahoo.co.jp/rss/topics/sports.xml' }
];
const PER_FEED = 8;
const HOURS = [6, 9, 12, 15, 18, 21];

/* ---------- 共通 ---------- */
async function get(url, type = 'json') {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return type === 'json' ? res.json() : res.text();
}
// 日本時間の「今日」の日付（YYYY-MM-DD）
export const jstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);

/* ---------- 天気 ---------- */
// 気象庁の天気の文章からアイコンの種類を決める
export function condFromText(t) {
  const s = String(t).replace(/\s+/g, '');
  if (s.startsWith('雪')) return 'snow';
  if (s.startsWith('雨')) return 'rain';
  if (s.startsWith('晴')) return /くもり|曇|雨|雪/.test(s) ? 'partly' : 'sun';
  if (/雪/.test(s.slice(0, 6)) && !/雨/.test(s.slice(0, 6))) return 'cloud';
  return 'cloud';
}
// Open-Meteo（WMOコード）からアイコンの種類を決める
export const condFromWmo = c => c == null ? null : c <= 1 ? 'sun' : c === 2 ? 'partly' : c <= 48 ? 'cloud'
  : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : 'rain';

// 気象庁JSONから、今日の天気・降水確率・気温を取り出す
export function parseJma(json, region, today) {
  const rep = json[0];
  const [wx, pops, temps] = rep.timeSeries;
  const pick = (ts, name) => ts.areas.find(a => a.area.name === name) || ts.areas[0];
  const wa = pick(wx, region.area);
  const di = wx.timeDefines.findIndex(t => t.slice(0, 10) === today);
  const text = di >= 0 ? wa.weathers[di].replace(/\s+/g, ' ').trim() : null;
  const pa = pick(pops, region.area);
  const blocks = pops.timeDefines
    .map((t, i) => ({ date: t.slice(0, 10), hour: +t.slice(11, 13), pop: pa.pops[i] === '' ? null : +pa.pops[i] }))
    .filter(b => b.date === today && b.pop != null);
  const ta = pick(temps, region.point);
  let t00 = null, t09 = null;
  temps.timeDefines.forEach((t, i) => {
    if (t.slice(0, 10) !== today || ta.temps[i] === '') return;
    if (t.slice(11, 13) === '00') t00 = +ta.temps[i];
    if (t.slice(11, 13) === '09') t09 = +ta.temps[i];
  });
  return { text, blocks, t00, t09, reportAt: rep.reportDatetime, office: rep.publishingOffice };
}

async function fetchOpenMeteo() {
  const lat = REGIONS.map(r => r.lat).join(','), lon = REGIONS.map(r => r.lon).join(',');
  const base = { latitude: lat, longitude: lon, timezone: 'Asia/Tokyo', forecast_days: '1' };
  const jma = new URLSearchParams({ ...base, models: 'jma_seamless',
    hourly: 'temperature_2m,weather_code', current: 'temperature_2m,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min' });
  const prob = new URLSearchParams({ ...base, hourly: 'precipitation_probability' });
  const [a, b] = await Promise.all([
    get('https://api.open-meteo.com/v1/jma?' + jma),
    get('https://api.open-meteo.com/v1/forecast?' + prob).catch(() => null)
  ]);
  const arr = x => x == null ? [] : Array.isArray(x) ? x : [x];
  return { jma: arr(a), prob: arr(b) };
}

export function buildWeather(region, jma, om, pr, today) {
  const at = h => om.hourly.time.findIndex(t => t === `${today}T${String(h).padStart(2, '0')}:00`);
  const popAt = h => {
    const blk = jma?.blocks.find(b => h >= b.hour && h < b.hour + 6);
    if (blk) return blk.pop;
    const i = pr ? pr.hourly.time.indexOf(`${today}T${String(h).padStart(2, '0')}:00`) : -1;
    const v = i >= 0 ? pr.hourly.precipitation_probability[i] : null;
    return v == null ? null : Math.round(v / 10) * 10;
  };
  const hourly = HOURS.map(h => {
    const i = at(h);
    return { hour: h, temp: i >= 0 ? Math.round(om.hourly.temperature_2m[i]) : null,
             condition: i >= 0 ? condFromWmo(om.hourly.weather_code[i]) : null, pop: popAt(h) };
  });
  const omMax = Math.round(om.daily.temperature_2m_max[0]), omMin = Math.round(om.daily.temperature_2m_min[0]);
  const high = jma?.t09 ?? omMax;
  let low = jma?.t00 != null && jma.t00 < high ? jma.t00 : omMin;
  if (low > high) low = Math.min(omMin, high);
  const dayPops = jma?.blocks.filter(b => b.hour >= 6).map(b => b.pop) ?? [];
  const pop = dayPops.length ? Math.max(...dayPops) : Math.max(0, ...hourly.map(x => x.pop ?? 0));
  return {
    condition: jma?.text ? condFromText(jma.text) : condFromWmo(om.current?.weather_code) || 'cloud',
    text: jma?.text ?? null,
    high, low, pop,
    current: { temp: Math.round(om.current.temperature_2m), condition: condFromWmo(om.current.weather_code) },
    hourly,
    jmaReportAt: jma?.reportAt ?? null, jmaOffice: jma?.office ?? null
  };
}

async function fetchWeather(prev, errors) {
  const today = jstDate();
  const { jma: oms, prob } = await fetchOpenMeteo();
  const out = {};
  await Promise.all(REGIONS.map(async (r, i) => {
    let jma = null;
    try { jma = parseJma(await get(`https://www.jma.go.jp/bosai/forecast/data/forecast/${r.office}.json`), r, today); }
    catch (e) { errors.push(`気象庁(${r.name}): ${e.message}`); }
    try { out[r.id] = buildWeather(r, jma, oms[i], prob[i], today); }
    catch (e) {
      errors.push(`天気(${r.name}): ${e.message}`);
      if (prev?.weather?.[r.id]) out[r.id] = { ...prev.weather[r.id], stale: true };
    }
  }));
  return out;
}

/* ---------- ニュース ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decode = s => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, n) => ENT[n]);
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m) return '';
  return m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim();
};
export const plain = s => decode(decode(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export function parseRss(xml, feed) {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  return items.map(it => {
    const title = plain(tag(it, 'title'));
    const url = plain(tag(it, 'link'));
    const date = new Date(plain(tag(it, 'pubDate')) || plain(tag(it, 'dc:date')));
    let summary = plain(tag(it, 'description'));
    if (summary.length > 140) summary = summary.slice(0, 139) + '…';
    return { category: feed.category, title, summary, source: feed.source, url,
             publishedAt: isNaN(date) ? null : date.toISOString() };
  }).filter(n => n.title && /^https:\/\//.test(n.url) && !/^(PR|AD)[:：]/.test(n.title)).slice(0, PER_FEED);
}

async function fetchNews(prev, errors) {
  const lists = await Promise.all(FEEDS.map(async f => {
    try { return parseRss(await get(f.url, 'text'), f); }
    catch (e) {
      errors.push(`ニュース(${f.source} ${f.category}): ${e.message}`);
      return (prev?.news || []).filter(n => n.category === f.category && n.source === f.source);
    }
  }));
  const seen = new Set();
  return lists.flat()
    .filter(n => !seen.has(n.url) && seen.add(n.url))
    .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''))
    .map((n, i) => ({ id: 'n' + i, ...n }));
}

/* ---------- 実行 ---------- */
async function main() {
  let prev = null;
  try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
  const errors = [];
  let weather = prev?.weather || {};
  try { weather = await fetchWeather(prev, errors); }
  catch (e) { errors.push(`天気: ${e.message}`); }
  const news = await fetchNews(prev, errors);
  const data = {
    generatedAt: new Date().toISOString(),
    weather, news, errors,
    credits: {
      weather: '気象庁ホームページの天気予報を加工して表示（加工の責任は本ページにあります）。時間ごとの気温は Open-Meteo.com（気象庁モデル、CC BY 4.0）。',
      news: 'ニュースは各配信元の公式RSSから見出しと要約のみを表示しています。'
    }
  };
  await writeFile(OUT, JSON.stringify(data, null, 1) + '\n');
  console.log(`天気 ${Object.keys(weather).length}地域 / ニュース ${news.length}件`);
  // 確認用の要約（Actionsのログに出ます）
  for (const r of REGIONS) {
    const w = weather[r.id];
    if (w) console.log(`  ${r.name}: ${w.text ?? w.condition} 最高${w.high} 最低${w.low} 降水${w.pop}% 現在${w.current?.temp}° 気象庁${w.jmaReportAt ?? 'なし'} 時間別 ${w.hourly.map(h => `${h.hour}時${h.temp}°/${h.pop ?? '-'}%`).join(' ')}`);
  }
  for (const c of ['tech', 'biz', 'ent']) {
    news.filter(n => n.category === c).slice(0, 3).forEach(n =>
      console.log(`  [${c}] ${n.publishedAt} ${n.source} ${n.title} ｜要約${n.summary ? n.summary.length + '字' : 'なし'}`));
  }
  if (errors.length) console.warn('取得できなかったもの:\n' + errors.join('\n'));
  if (!Object.keys(weather).length && !news.length) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
