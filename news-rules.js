// ニュースの選び方（ここを書き換えれば選ぶ記事が変わります）
// 見出しと要約にこの言葉が入っているかで判定します。大文字・小文字は区別します。

// 取得元（公式RSS）。category は画面のタブ（tech / biz / ent）
export const FEEDS = [
  { category: 'tech', source: 'ITmedia NEWS',               url: 'https://rss.itmedia.co.jp/rss/2.0/news_technology.xml' }, // 科学・テクノロジー（宇宙・自然・研究）
  { category: 'tech', source: 'ITmedia AI＋',               url: 'https://rss.itmedia.co.jp/rss/2.0/aiplus.xml' },
  { category: 'tech', source: 'ITmedia Mobile',             url: 'https://rss.itmedia.co.jp/rss/2.0/mobile.xml' },
  { category: 'tech', source: 'ITmedia NEWS',               url: 'https://rss.itmedia.co.jp/rss/2.0/news_lifestyle.xml' },  // くらテク（ガジェット）
  { category: 'tech', source: 'ITmedia PC USER',            url: 'https://rss.itmedia.co.jp/rss/2.0/pcuser.xml' },
  { category: 'tech', source: 'ITmedia NEWS',               url: 'https://rss.itmedia.co.jp/rss/2.0/news_bursts.xml' },
  { category: 'biz',  source: 'ITmedia ビジネスオンライン', url: 'https://rss.itmedia.co.jp/rss/2.0/business.xml' },
  { category: 'ent',  source: 'Yahoo!ニュース', kind: 'sports', url: 'https://news.yahoo.co.jp/rss/topics/sports.xml' },
  { category: 'ent',  source: 'Yahoo!ニュース', kind: 'ent',    url: 'https://news.yahoo.co.jp/rss/topics/entertainment.xml' }
];

// タブごとに表示する件数
export const LIMITS = { tech: 10, biz: 6, ent: 8, sports: 5 };
// これより古い記事は出しません（時間）
export const MAX_AGE_HOURS = 72;
// テックで同じ分野ばかりにならないよう、1分野あたりの上限（足りないときは超えて埋めます）
export const PER_INTEREST = 3;

// 朝に見たくない話題：この言葉が入った記事は出しません（全タブ共通）
export const EXCLUDE = [
  '死', '亡くな', '訃報', '追悼', '逮捕', '容疑', '起訴', '有罪', '事件', '事故', '爆発', '殺', '暴行', '暴力',
  '被害', '詐欺', '漏えい', '漏洩', '流出', '不正アクセス', 'サイバー攻撃', 'ランサム', '脆弱性',
  '炎上', '中傷', '謝罪', '不祥事', '不倫', '離婚', '破局', '処分', '賠償', '提訴', '訴訟',
  '激怒', '怒り', '落胆', '批判', '危機', '警告', '戦争', 'ミサイル', 'テロ', '紛争', '感染', '闘病',
  '癌', 'がん患者', 'がん治療', 'がん公表', '虐待', 'いじめ', '自殺', 'ハラスメント', 'パワハラ', 'セクハラ', '薬物', '賭博', 'わいせつ', '成人向け', 'アダルト',
  '被災', '災害', '地震', '豪雨', '冠水', '不具合', '起動できない', '正常に使えない', '疑惑', '妨害',
  // スポーツの暗い話題
  '敗退', '逆転負け', '惨敗', '痛恨', 'ぼう然', '負傷', '骨折', '重傷', '離脱',
  // 宣伝っぽいもの
  'キャンペーン', '還元', 'お得情報', 'クーポン'
];

// 興味のある分野：入っているほど上に出します（テック・ビジネス）
export const INTERESTS = {
  'AI':           ['AI', 'LLM', 'ChatGPT', 'OpenAI', 'Gemini', 'Claude', 'Anthropic', 'エージェント', '機械学習', 'DeepMind'],
  'プログラミング': ['プログラミング', 'コーディング', 'プログラマー', '開発者向け', 'エンジニア', 'GitHub', 'Python', 'JavaScript', 'Rust', 'オープンソース', 'OSS', 'API', 'アプリ開発'],
  'ガジェット':   ['ガジェット', 'スマホ', 'iPhone', 'Android', 'Pixel', 'Galaxy', 'Xperia', 'AirPods', 'イヤホン', 'カメラ', 'ミラーレス', 'タブレット', 'iPad', 'Mac', 'ウェアラブル', 'スマートウォッチ', 'グラス', 'ディスプレイ', 'たまごっち', 'デバイス'],
  '携帯キャリア': ['ドコモ', 'KDDI', 'ソフトバンク', '楽天モバイル', 'UQ mobile', 'ahamo', 'povo', 'LINEMO', 'ワイモバイル', 'Y!mobile', '5G', 'MVNO', '格安SIM', '通信キャリア', '携帯キャリア', '通信衛星', '衛星通信'],
  '宇宙':         ['宇宙', 'JAXA', 'NASA', 'ロケット', '衛星', 'スターリンク', '月面', '火星', '天文', '惑星', 'SpaceX', '探査'],
  '自然':         ['大自然', '自然界', '自然環境', '野生', '動物', '生物', '植物', '昆虫', '海洋', '森林', '生態', '恐竜', '化石', '鳥類', 'クジラ', 'カブトムシ', '狩猟採集'],
  '北欧・欧州':   ['北欧', 'デンマーク', 'スウェーデン', 'ノルウェー', 'フィンランド', 'アイスランド', '欧州', 'ヨーロッパ', 'EU', '英国', 'イギリス', 'ドイツ', 'フランス', 'オランダ', 'チェコ'],
  'オーストラリア': ['オーストラリア', '豪州', '豪チーム', '豪大'],
  'アメリカ':     ['米国', 'アメリカ', '米MIT', 'MIT', '米ハーバード', 'ハーバード', 'スタンフォード', 'シリコンバレー', '全米', '（まずは米国で）']
};

// 好奇心をそそる書き方（少しだけ上に出します）
export const CURIOUS = ['？', 'とは', '研究', '発見', '実験', '調査', '解明', '初の', '世界初', '日本初', '試す', '聞く', '秘密', 'なぜ'];

// スポーツの明るい話題（上に出します）
export const SPORTS_BRIGHT = ['優勝', '初V', '連覇', '快挙', '勝利', '白星', '連勝', '金メダル', '銀', '銅', '表彰台', '独占',
  '記録', '自己ベスト', '笑顔', '歓喜', '本塁打', 'ゴール', '完封', '決勝進出', 'MVP', '新人王', '入団', '契約', '祝', '感激'];
