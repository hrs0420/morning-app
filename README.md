# 朝の天気とニュース

毎朝6時に開いて、今日の天気と主なニュースを1分で確認するためのページです。

## しくみ

- `scripts/update-data.mjs` が天気とニュースを取得して `data.json` を作ります。
- GitHub Actions（`.github/workflows/update.yml`）が30分ごとにこれを実行し、GitHub Pages に公開します。
- `index.html` は `data.json` を読み込んで表示します。読み込めないときはサンプルデータを表示します。

## データの出典

- 天気：[気象庁ホームページ](https://www.jma.go.jp/)の天気予報を加工して表示しています（加工の責任は本ページにあります）。時間ごとの気温は [Open-Meteo.com](https://open-meteo.com/)（気象庁モデル、CC BY 4.0）。
- ニュース：ITmedia NEWS、ITmedia ビジネスオンライン、Yahoo!ニュースの公式RSS。見出しと要約だけを表示し、全文は元の記事へのリンクで読みます。

## 地域やニュースの取得元を変える

- 地域：`scripts/update-data.mjs` の `REGIONS` と、`index.html` の `REGIONS` に同じ `id` で追加します。
- ニュース：`scripts/update-data.mjs` の `FEEDS` に RSS の URL とカテゴリ（`tech` / `biz` / `ent`）を追加します。
