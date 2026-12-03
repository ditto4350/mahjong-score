# 麻雀スコア

麻雀の対局結果を記録し、戦績・ランキング・個人成績・グラフを見るための Web アプリです。
スマホで使うことを前提にしています。仕様は [SPEC.md](SPEC.md) にあります。

- 画面：素の HTML / CSS / JavaScript（ビルド不要）。GitHub Pages でそのまま公開できます
- 保存先：Googleスプレッドシート ＋ Google Apps Script（[gas/Code.gs](gas/Code.gs)）
- グラフ：Chart.js（CDN から読み込み）

> ⚠️ 友人の名前・戦績・元のスプレッドシートは `private/` に置き、コミットしません（`.gitignore` で除外）。
> コミットの前に `npm run check-names` で、名前が入っていないことを確かめられます。

## 使い方（手元で動かす）

Node.js 20 以上が必要です。

```sh
npm install        # テスト用（xlsx の読み込み）。画面を動かすだけなら不要
npm test           # テスト（private/ に元の xlsx・CSV があれば、元のシートとの照合も行う）
npm run serve      # http://localhost:8080/ で画面を開く
```

`npm run serve` で開くと **ローカルモード** で動きます。

- `private/games.csv`・`private/players.csv` を読み込んで表示します
- 記録・修正・削除はこのブラウザ（localStorage）にだけ保存されます。CSV やスプレッドシートには書き込みません
- 「⚙（参加者・設定）」から、ブラウザでの変更を消して CSV の内容に戻せます

## GAS（スプレッドシート）に切り替える

1. [docs/gas-setup.md](docs/gas-setup.md) のとおり、新しいスプレッドシートに GAS を追加してウェブアプリとして公開します
2. アプリの「⚙（参加者・設定）」→「GAS のウェブアプリの URL」に URL を入れて「この URL に切り替える」
3. 同じ画面の「友人に送る招待リンクをコピー」で、招待リンク（`…/#api=<URL>`）を友人に送ります

GAS の URL はリポジトリには書きません。招待リンクから開いたブラウザが URL を覚えます。
（URL を知っている人は誰でも記録・修正できるため、公開リポジトリに URL を置かないようにしています）

## GitHub Pages で公開する

1. GitHub にリポジトリを作って push する（`private/` は push されません）
2. リポジトリの「Settings → Pages」で、Branch を `main`、フォルダを `/ (root)` にして保存
3. 表示された URL（`https://<ユーザー名>.github.io/mahjong-score/`）を開き、上の「GAS に切り替える」を行う

公開したページには `private/` の CSV がないので、招待リンクから開かないと「招待リンクから開いてください」と表示されます。

## コマンド

| コマンド | 内容 |
|---|---|
| `npm test` | テスト |
| `npm run serve` | 手元で画面を開く（ローカルモード） |
| `npm run report` | 元の xlsx を調べる（日付のずれ・入力ミスの疑い・同点） |
| `npm run export-csv` | 元の xlsx から移行用 CSV を作る（[docs/migration.md](docs/migration.md)） |
| `npm run compare` | 元のシートとアプリの数字を並べた表を出す |
| `npm run browser-check` | Edge / Chrome（画面なし）で全画面を開き、操作して確かめる。スクリーンショットは `.tmp/screens/` |
| `npm run check-names` | コミットするファイルに参加者の名前が入っていないか確かめる |
| `node scripts/check-api.mjs <URL>` | 公開した GAS の動作確認（[docs/gas-setup.md](docs/gas-setup.md)） |

## ファイル

```
index.html, css/        画面
src/app.js              画面の切り替え・読み込み・保存
src/views/              各画面（記録・戦績・ランキング・個人成績・グラフ・対局一覧・参加者）
src/logic/              計算ロジック（スコア・セッション・期間・集計・入力チェック・グラフ用データ）
src/data/               データの読み書き（GAS／ローカルモード、CSV の読み込み）
gas/                    Google Apps Script（API）
scripts/                移行用 CSV の作成・確認用のスクリプト・手元用サーバー
tests/                  テスト（node --test）
docs/                   移行手順・GAS の設定手順
```

## 計算ルール

- 25,000点持ち・30,000点返し、ウマ 10-30、オカ +20（SPEC 2章）
- スコアは 0.1点単位の整数で計算・合計し、表示のときだけ小数にする（浮動小数点の誤差を出さない）
- セッション：同じ対局日・同じ4人の対局のまとまり。同じ日に2組以上あれば `_1`, `_2`
- 期間：`年_上半期`（1〜6月）、`年_下半期`（7〜12月）
- 同点：入力された順位をそのまま使う。ランキングで合計が同じ人は同じ順位
- 平均順位：小数第1位で切り上げ
- 削除：削除フラグを立てるだけ（行は消さない）。対局一覧の「削除済みを表示」から元に戻せる
