// 天気とニュースを取得して data.json に保存するスクリプト
// GitHub Actions から30分ごとに実行されます（.github/workflows/update.yml）。
// 実行: node scripts/update-data.mjs
//
// 出典
//   天気: 気象庁ホームページ（アメダスの観測値と天気予報を加工して利用）
//   ニュース: 各配信元の公式RSS（見出し・要約・リンクのみ表示し、本文は転載しません）
//   ニュースの選び方: news-rules.js

import { readFile, writeFile } from 'node:fs/promises';

const OUT = new URL('../data.json', import.meta.url);
const UA = { 'User-Agent': 'morning-app (GitHub Actions; personal use)' };

import { REGIONS, getJmaWeather } from '../jma.js';
export { REGIONS };

import { FEEDS, LIMITS, MAX_AGE_HOURS, PER_INTEREST, EXCLUDE, INTERESTS, CURIOUS, SPORTS_BRIGHT } from '../news-rules.js';
const PER_FEED = 20;

/* ---------- 共通 ---------- */
async function get(url, type = 'json') {
  const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return type === 'json' ? res.json() : res.text();
}
/* ---------- 天気（気象庁のみ。組み立ては jma.js と共通） ---------- */
async function fetchWeather(prev, errors) {
  const out = {};
  await Promise.all(REGIONS.map(async r => {
    try { out[r.id] = await getJmaWeather(r, get); }
    catch (e) {
      errors.push(`気象庁(${r.name}): ${e.message}`);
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

// 選び方は news-rules.js にまとめています
const textOf = n => `${n.title} ${n.summary || ''}`;
const has = (n, words) => words.filter(w => textOf(n).includes(w));
export function scoreNews(n) {
  const groups = Object.entries(INTERESTS).filter(([, ws]) => has(n, ws).length).map(([g]) => g);
  const bright = n.kind === 'sports' ? has(n, SPORTS_BRIGHT).length : 0;
  return { groups, score: groups.length * 3 + Math.min(2, has(n, CURIOUS).length) + bright * 2 };
}
export function selectNews(all, now = Date.now()) {
  const seen = new Set();
  const ok = all.filter(n => {
    if (n.publishedAt && now - new Date(n.publishedAt) > MAX_AGE_HOURS * 3600e3) return false;
    const k = n.title.replace(/\s+/g, '');
    if (seen.has(n.url) || seen.has(k)) return false;
    seen.add(n.url); seen.add(k);
    return !has(n, EXCLUDE).length;
  }).map(n => ({ ...n, ...scoreNews(n) }));
  const newest = (a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || '');
  const best = (a, b) => b.score - a.score || newest(a, b);
  const pick = (list, n) => [...list].sort(best).slice(0, n);
  // テック：点の高い順に、1分野あたり PER_INTEREST 件まで。足りなければ残りで埋める
  const techAll = [...ok.filter(n => n.category === 'tech')].sort(best);
  const count = {}, tech = [], later = [];
  for (const n of techAll) {
    if (tech.length >= LIMITS.tech) break;
    if (n.score < 2 || n.groups.some(g => (count[g] || 0) >= PER_INTEREST)) { later.push(n); continue; }
    n.groups.forEach(g => count[g] = (count[g] || 0) + 1);
    tech.push(n);
  }
  tech.push(...later.slice(0, LIMITS.tech - tech.length));
  const biz = pick(ok.filter(n => n.category === 'biz'), LIMITS.biz);
  const sports = pick(ok.filter(n => n.kind === 'sports'), LIMITS.sports);
  const ent = pick(ok.filter(n => n.category === 'ent' && n.kind !== 'sports'), LIMITS.ent - sports.length);
  return [...tech, ...biz, ...sports, ...ent];
}

async function fetchNews(prev, errors) {
  const lists = await Promise.all(FEEDS.map(async f => {
    try { return parseRss(await get(f.url, 'text'), f).map(n => ({ ...n, kind: f.kind })); }
    catch (e) {
      errors.push(`ニュース(${f.source} ${f.url}): ${e.message}`);
      return [];
    }
  }));
  const all = lists.flat();
  if (!all.length) return prev?.news || [];
  return selectNews(all)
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
      weather: '天気は気象庁ホームページのアメダス観測値と天気予報を加工して表示しています（加工の責任は本ページにあります）。',
      news: 'ニュースは各配信元の公式RSSから見出しと要約のみを表示しています。'
    }
  };
  await writeFile(OUT, JSON.stringify(data, null, 1) + '\n');
  console.log(`天気 ${Object.keys(weather).length}地域 / ニュース ${news.length}件`);
  // 確認用の要約（Actionsのログに出ます）
  for (const r of REGIONS) {
    const w = weather[r.id];
    if (w) console.log(`  ${r.name}: ${w.text ?? w.condition} 最高${w.high}(${w.highFrom}) 最低${w.low}(${w.lowFrom}) 降水${w.pop}% 現在${w.current?.temp}°(観測${w.current?.observedAt ?? 'なし'}) 予報${w.jmaReportAt ?? 'なし'} 時間別 ${w.hourly.map(h => `${h.hour}時${h.temp}°${h.observed ? '実測' : ''}/${h.pop ?? '-'}%`).join(' ')}`);
  }
  for (const c of ['tech', 'biz', 'ent']) {
    news.filter(n => n.category === c).forEach(n =>
      console.log(`  [${c}] 点${n.score} ${n.groups?.join('・') || '-'} ｜ ${n.source} ｜ ${n.title}`));
  }
  if (errors.length) console.warn('取得できなかったもの:\n' + errors.join('\n'));
  if (!Object.keys(weather).length && !news.length) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
