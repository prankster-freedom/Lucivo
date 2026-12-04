# レイアウト確認と余白改善の作業計画書

最終更新: 2026-12-04 11:05 JST（Claude Code / Opus 5.5）

## 依頼

- 見出し（H2〜H5）・本文の文字数（100〜1600）・画像の横幅（100〜800px）と縦横比（1:1・1:2・2:1・1:3・3:1・16:10・4:3）の組み合わせと繰り返しで、無駄な余白ができないかを確かめるサンプルを作る（メニューには追加しない）
- Visualモードのスライド 16:10・A4縦 1段/2段・A4横 2段で確認し、ロジックを改善してカナリアリリースを繰り返す
- 追加依頼: 冊子（A4縦 1段・A4縦 2段・A4横 2段）では、短い章を前の章のページへ続けて組んでよいことにする（RGH-924 をボツから採用へ）

## 確定方針（追い込み、ユーザー承認済み）

- 案 A「丸ごと入るときだけ追い込む」を採用。章の頭を空きから始めて続きへ送る流し込み（案 B）は RGH-927 としてボツ
- 対象は冊子 3 種のみ。スライド・ステージ発表は対象外
- 追い込む章は標準型のみ。受けるページは上詰めのページのみ（表紙・ステートメント型・リード型は受けない）
- 追い込んだ章は受けるページと同じ詰め段階で組む（詰め段階を上げてまで入れない）。見出しは全幅・同じ書式で上に約 2 行分のアキ。章番号の透かしは受ける章の分だけ
- 2 段組み冊子: 前の章を左右そろえて終え、次の章の見出しを全幅、本文を改めて 2 段でそろえる
- 作業ブランチから `canary` へ fast-forward で push してよい（ユーザー承認済み）
- `canary` は常に最新の `main` の上に切る（ユーザー指示。`main` が進んだら `canary` 固有のコミットを最新の `main` の上へ載せ直し、差分が `main` の増分と一致することを確かめて force-with-lease で push する）

## 状態

- ブランチ: ユーザー指示により、セッション指定の `ccr-0d91e8fe-itm8ni` に適宜コミット・push している（`feature/Claude-Code-layout-check` は使っていない）。`canary` と `ccr-0d91e8fe-itm8ni` はともに 3fe1b7d（最新の `main` a1013d4 の上に `canary` 固有の 21 件）
- dtp（設計）〜 swe1・swe2・swe3・test・dtp（校正）まで完了しコミット済み（「カナリーまで進めて」の指示で途中の承認工程は省略。確認事項はユーザーが問題なしと回答済み）
  - 内容: dtp 設計 WP、swe1 FR-VISUAL-015 / 016、swe2 ARC-VISUAL-014
  - swe3 実装: `src/ts/ui/page-fit.ts`（`runTuckPass()`・`tryTuck()`・`releaseTucked()` 等。スラブごと `.is-pf-tucked` で受けるページへ入れ子にする）、`src/css/visual-page.css`、`src/ts/ui/render-pipeline.ts`（差分描画の前に追い込みを戻す）、`src/ts/modes/museum-walk/outline.ts`
  - test: TC-VISUAL-078（`tests/e2e/visual/page-tuck.cjs`）、TC-VISUAL-074 の章の数え方の修正、詳細設計 DD-VISUAL-117・テスト仕様
  - dtp 校正: 校正記録 `work/dtp_review/2026-12-04-visual-tuck.md`（git 管理外）。赤字なし、所見 1 件（2 段組みの短い章の左右の高さ。下の残課題と同種）
- 4 回目のカナリアリリース完了: `npm test` は 289/290（TC-VISUAL-074 はテストを直して該当 suite 6/6）。その後 `canary` を最新の `main` の上へ載せ直し（差分は `main` の 2 件と一致、`src/`・`tests/` は同一、lint 通過）、Deploy（run 47248132558）成功。テスト用 URL（`/preview/`）の `app.js` に build id 47248132558・`1.0.1-canary` を確認
- これまでのカナリアリリース（1〜3 回目、行分割・画像縮小・画像読み込み後の組み直しなど）は `canary` に反映済み

## 確認の道具

- `work/layout-check/tuck-shots.cjs`（git 管理外）: 冊子 3 種で受けるページを撮り、追い込みの一覧を出す。`node work/layout-check/tuck-shots.cjs <出力先> [Markdown]`、`DARK=1` で Dark
- プロジェクトの Playwright（1.65.1）が求める Chromium がコンテナにないため、`PLAYWRIGHT_BROWSERS_PATH=$HOME/.cache/ms-playwright npx playwright install chromium` で別の場所へ入れ、テストも同じ環境変数で実行する（`/opt/pw-browsers` は触らない）

## 残課題・提案（未着手）

- スライドで縦長画像（1:2・1:3）が 1 枚だけの章は右側が大きく空く。解説＋図版型のように本文の横へ置く案（dtp 工程から要検討）
- 2 段組みで「短い本文＋画像 1 枚」の章は左右の段の高さがそろわない（許容とした）

## 次の 1 手

- ユーザーがテスト用 URL（`/preview/`）の冊子 3 種で追い込みを確かめ、フィードバックを受けて次を決める（残課題の 2 件、または `canary` → `main` の PR）
