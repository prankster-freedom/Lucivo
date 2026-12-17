# 作業計画: Visualモードのデザインスタイルの骨格（レイアウト）改善

最終更新: 2026-12-17（JST）

## 目的

1.9.0 で追加した 9 スタイル（グラスモーフィズム、Bento Grid、ニューモーフィズム、サイバーパンク、コテージコア、ピクセルアート、ミニマリズム、ジャパンディ、わびさび）と、既存 7 スタイルは、配色・角丸・枠線・装飾（表皮）を替えただけで、**要素の並びと大きさ（骨格）がほぼ共通**のものが多い。スタイルの特徴は骨格でこそ出るため、手抜きが目立つ骨格・レイアウトから 1 スタイルずつ作り直す。

ユーザーの方針（2026-12-17 の依頼）:

- まず手抜きが大きく目立つ骨格・レイアウトを改善する。1 回 1 スタイル。
- スキルの記載だけでなく、Web の解説記事・作例・サンプル CSS を参考にする。
- 得られたノウハウはスキルにも反映する。
- 終わったら Canary リリースする（`canary` へ統合して push）。

## 進捗

| 回 | スタイル | 状態 |
| :- | :------- | :--- |
| 1 | `bento`（Bento Grid） | 完了。`canary` へ push し Canary リリース済み（`lucivo-canary-v1.9.261217943`、`/preview/` に反映）。コミットは `1ec0cac`（共有スキル）・`71736ef`（CSS と DTP 文書）・`363f683`（見た目の基準値） |
| 2 | `minimalism`（ミニマリズム） | 実装・文書・スキル反映済み。`canary` へ push して Canary リリース（版・コミットは下の「今回（ミニマリズム）」に記す） |
| 3 | 未定（下の「次の候補」からユーザーが選ぶ） | 未着手 |

## 1 回（1 スタイル）の進め方

`dtp` スキルの工程（設計 → 実装 → テスト → 校正 → コミット）に沿う。Bento で実際に回した手順は次のとおり。

1. **改善前のゲラを撮る**: `tools/shot.cjs`（本ブランチに同梱）で表紙と全章を 1 枚ずつ撮る。`work/dtp_review/galley/<style>-before/` に出す。
   - `node shot.cjs <出力先> <style> [light|dark] [幅]`。先に `npm ci` → `npm run build`。
   - 見る章: 表紙、`04`（3 枚カード）、`05`（KPI 4 枚）、`07`・`08`（横・縦の手順）、`09`（ステートメント）、`10`（解説＋図版）、`20`〜`23`（タイムライン・比較・用語集）。
2. **問題点を言葉にする**: 「配色を無視しても他スタイルと見分けられるか」（`dtp` の校正チェックリスト 1 章「スタイル固有の骨格」）で判定する。
3. **Web で調べる**: 解説記事・作例・サンプル CSS を 4〜5 件読み、共通する原則を数値付きで抜き出す（列数、余白、角丸、主役の置き方、NG）。`web-fetch` エージェントに URL 群を渡して要約させると速い。
4. **スタイルパック CSS を作り直す**: `src/css/visual-styles/<style>.css` だけで完結させる（共通 CSS・TS は触らない）。セレクターは `.exhibition-wrap.vs-theme-<style>[data-style-pack="<style>"]` で始める。
5. **ゲラで確かめる**: Light・Dark、幅 1440・900・430 で撮り、改善前と並べる。`compare/make.cjs`（本ブランチに同梱）で左右比較の画像を作り、`SendUserFile` でユーザーに見せる（**ユーザーは画像がないと判断できない**。文章だけの報告はしない）。
6. **文書**: 採用ラフを `doc/0.DTP/roughs/adopted/visual-templates.md` に `RGH-<次の番号>` で追加。置き換えた旧ラフは `stock/` へ移して「ボツ（置換）」と理由を書く。台帳 `doc/0.DTP/roughs/README.md`（**表の整形ツールは掛けない**。元から未整列のため全行が差分になる）と `doc/0.DTP/README.md` のスタイル説明を更新する。
7. **スキル**: `visual-design-style-director` の `references/<category>.md` の該当スタイルに「骨格（レイアウト）の実装要点」（7 項目め）を書く。`.claude/README.md` の「全スキル共通 > 未リリース」に 1 行足す。
8. **テスト**: `npm test` は約 25 分かかり、Bash の背景実行の上限（既定 30 分）に近い。`timeout` を最大にするか、関係するスイートだけ流す。見た目の基準値 TC-VISUAL-026 は意図した変更で必ず落ちるので、`UPDATE_VISUAL_BASELINE=1 node tests/e2e.cjs testVisualBaseline` で更新し、**差分がそのスタイルのキーだけか**を確かめてからコミットする。
9. **コミット**: 共有ファイル（`.claude/`）は独立したコミット。製品（CSS・DTP 文書）と基準値は別コミット。名義はユーザー本人、AI 署名なし。
10. **Canary**: ユーザーの指示（「canary リリースで」）を受けたら、`canary` へ載せて push する。Canary Release → Deploy の完了を監視し、プレリリースと `/preview/` の CSS を確かめて報告する。

## 次の候補（ユーザーが選ぶ）

骨格がレイアウトそのものに依存し、表皮だけでは成立しにくい順の目安（推論。まだゲラで比較していない）:

1. ~~`minimalism`~~（2 回目で実施）
2. **`pixel`**: 固定セル・整数座標のグリッド、RPG のウィンドウとコマンド選択の画面構成。
3. **`cyberpunk`**: HUD の非対称パネル配置・計器の帯。`synthwave` との骨格の差を出す。
4. **`japandi`・`wabisabi`**: 既定スタイル（`japandi`）なので目に触れる機会が最も多い。非対称の余白・余白の比率が本体。
5. **`glassmorphism`・`neumorphism`・`cottagecore`**: 質感が主役で、骨格の比重は相対的に小さい。

着手時は、まず全 16 スタイルの同じ章（`05` の KPI 4 枚と表紙）を並べて撮り、骨格が共通のものを洗い出してから順番をユーザーと決めるのがよい。

## 今回（Bento）で分かったこと（次の回で使う）

### 共通の構造（どのスタイルでも効く）

- **スライドの上下中央寄せ**: `page-fit.ts` の `centerPage` が背の低い章の余りを `--page-center-pad` として **`h2` の下の余白**に入れる（`src/css/visual-page.css` 99〜103 行）。見出しが本文から離れて浮くので、盤面・パネル型のスタイルでは `h2` の `margin-top` に回すと全体が中央に寄る（Bento で実施。詳細度は `html[data-page-ratio] .exhibition-wrap.vs-theme-…[data-style-pack]:not(.is-single-page) > .exhibition-slab > h2` と `… > .is-pf-tucked > h2` の 2 つ）。
- **章番号の透かし**: `.exhibition-slab[data-stage-no]::after`。番号を見出しの部品で持つスタイルでは `display: none` でよい（TC-VISUAL-041 は `shapes` だけを見る）。
- **主役カード**: `★` の項目に `.vs-point-featured` が付き、共通 CSS が `transform: scale(1.025)` を掛ける。格子に揃えるスタイルでは `transform: none` にする（`:hover`・`.is-spotlight` も）。
- **要点カードの列数**: TS が `--vs-cols`・`--vs-cols-wide` を `ul.vs-points` に入れる。スタイル側で `grid-template-columns` を上書きすれば自由に割り付けられる。項目数は `:has(> li:nth-child(N):last-child)` で判定できる。最初の★は `li.vs-point-featured:not(li.vs-point-featured ~ li)`。
- **派生の雛形**: タイムライン（`.vs-points-timeline`）・比較ペア（`.vs-points-compare`）は順序・対置に意味があるので、主役スパン等の割付から外す。
- **前置き段落**: `.exhibition-slab > p:has(+ ul.vs-points)` 等で雛形の章の導入段落だけを取れる。
- **表紙**: `src/ts/ui/visual-stage.ts` の `buildCoverHtml`。要素は `.exhibition-hero-top`（紋＋4 色バー）・`.vs-cover-eyebrow`・`.vs-cover-title`・`.vs-cover-deck`・`.vs-cover-specs > .vs-cover-spec-pill[data-spec-kind=author|date|stages|figures]`（文字は `::after { content: attr(data-spec-label) }`、`::before` は空いている）・`.vs-cover-agenda`（章が 2〜上限のときだけ）。どれも省略され得るので `:has()` で欠けたときの割付を用意する。
- **コンテナークエリ**: スラブが `container-type: inline-size`。幅は **パディングを除いた内側**で判定されるため、1440px 表示でもスラブ内は約 56rem（`60rem` の条件は満たさない）。
- **ステートメント型**: 共通 CSS が `max-width: 46rem; margin: 0.5rem auto 0` で中央の細い箱にする。端をそろえるスタイルでは `max-width: none; margin: 0`。

### テスト・環境

- 本リポジトリの Playwright の版に合うブラウザが環境に入っていないことがある。`PLAYWRIGHT_BROWSERS_PATH=$PWD/work/pw-browsers npx playwright install chromium` で `work/` に入れ、テストも同じ環境変数で流す（撮影スクリプト `tools/shot.cjs`・`compare/make.cjs` は環境変数 `CHROMIUM_PATH` で任意の Chromium を指定できる。クラウド環境では `/opt/pw-browsers/chromium`）。
- 一括の `npm test` が時間上限で止められると、最後のスイートが「ブラウザが閉じられた」で RUNTIME エラーになる。製品の不具合ではないが、必ず単独で流し直して確かめる（`node tests/e2e.cjs <スイート名>`）。
- `page.setContent` で作るページは `file://` の画像を読めない。比較画像は data URI で埋め込む（`compare/make.cjs`）。
- リポジトリの `git config user.name` が `Claude` になっていたことがある。コミット前に必ず確かめ、ユーザー本人の名義に直す。

### 規則の注意（今回の反省）

- ファイルの書き換えに `sed` を使わない（`AGENTS.md` 1.5、`AGENTS.repo.md` 3 章）。コメント 1 語でも編集ツールで書く。
- 報告は画像付きで。ユーザーは画面を見ないと判断できない。

## 今回（ミニマリズム）で分かったこと（次の回で使う）

- **骨格**: 章番号を左の索引段（`--mn-index: 6.25rem`）へ大きな細字で吊り下げ、`h2` を `grid-template-columns: 索引 1fr auto` にし、本文の直下の子に `margin-inline-start: 索引` を掛けて左端を 1 本にした。採用ラフは `RGH-162`（旧 `RGH-154` をボツ・置換）。
- **番号札（`.exhibition-num-badge`）は背景色 `--vs-c1` を保つ必要がある**（TC-VISUAL-016 が全スタイルで `backgroundColor` を見る）。見た目を変えたいときは形（幅・高さ）を変える。ミニマリズムでは 24×2px の短い線にし、文字は `font-size: 0` で残した。
- **カード面は章面と RGB で 2 以上違う必要がある**（TC-VISUAL-017 の `cardBgDiffers`）。箱を見せたくないスタイルは、ごく淡い色を `background-clip: content-box` で文字の後ろだけに敷く。最初のカードの `::after` の背景色は `--vs-c1`（`firstBand`）、手順の丸の文字は丸の背景と 3:1 以上。
- **主役カードの題の色**: スタイル側で `.vs-point-title` に色を付けると主役（色面）の題も同じ色になって沈む。主役の題には `--vs-c-ink` を明示で戻す。
- **続きのページの札（`.page-no-pill`）は `h2` の 3 番目の子**。`h2` を grid にするときは置き場所（列）を決めないと索引段に落ちる。
- **ページの箱（`html[data-page-ratio]`）は全端末で同じ組みにする**（FR-VISUAL-019）。幅で切り替える `@media` は `html:not([data-page-ratio])` に限る（ゲラの幅 430 で気付いた）。
- **撮影**: スタイルごとの既定の外観（`29e600a`）が入ったため、`tools/shot.cjs` はスタイル選択の後に外観を合わせるよう直した。高速モードとの比較は `tools/fast-mode-shot.cjs`、比較画像は `compare/minimalism.cjs`（3 列。`compare/make.cjs` の Bento 用 2 列を一般化）。
- **テスト環境**: `/opt/pw-browsers` には本リポジトリの Playwright（headless shell v1255）がないため、`PLAYWRIGHT_BROWSERS_PATH=$PWD/work/pw-browsers npx playwright install chromium` が必要（撮影スクリプトは `CHROMIUM_PATH=/opt/pw-browsers/chromium` で動く）。`testCoverAndTables` 等は `dist/index.html` を使うので先に `npm run build:standalone`。
- **Web 調査**: ユーザー指定の 12 件（URL は依頼文）。記事は Web 全般向けでスライドの数値はほぼない。数値で拾えたのは 4・8px 単位、ジャンプ率 2〜3 倍、要素間は端からの距離の約 1/2、無彩色＋1 色。`muuuuu.org` はサムネイル画像のみで読めない。

## 3 回目（ミニマリズムの細部）— 完了（Canary 公開済み、ユーザーの確認待ち）

ユーザーの依頼（2026-12-18 0 時ごろ JST）: 骨格・レイアウトは良い。次は細部の作り込み。指定の外部サイト 12 件（2 回目と同じ URL）をベンチマークに、それを上回る品質に仕上げる。フォントはフリー素材の追加も可。**朝まで不在のため Canary リリースまで承認不要**。会話が切り替わるので次のモデルへの引き継ぎプロンプトを作る。

- **結果（2026-12-18 0:40 JST）**: canary `0a4a3eb`（feat: 書体＋細部＋文書＋TC-VISUAL-025）、`bf1d3a3`（test: 基準値。差分はミニマリズムの 4 通りのみ）、`d1ca3be`（doc(skills): 細部の実装要点）。Canary Release・Deploy 成功、プレリリース `lucivo-canary-v1.9.261218027`、`/preview/` に反映済み。2:40 の再開予約は削除した。
- **細部の変更**: 章番号・KPI・ラベル・ステートメントを `var(--vs-heading-font)`（Web 版は IBM Plex Sans JP 300/500/600）に、数字の太さ 200→300、見出し・要点の題・題名を `palt`＋`text-spacing-trim`、要点の説明文 0.94em、文中コードを枠なしの淡い面、縦並び手順を `clip-path` で範囲内に切る（光の帯のはみ出し対策。ミニマリズムのみ）、注目中の手順は拡大なしで 1px の輪。
- **テスト**: testCoverAndTables 15/15、testVisualTemplates 13/13、testVisualTones 2/2、testVisualLayoutAndFonts 4/4、testStyleBar 2/2、testPageLayoutConstant・testPageFill・testPageTuck 各 1/1、基準値更新。lint の各検査（eslint はビルド生成物以外で問題なし）・typecheck・unit 通過。
- **追加所見と対応（2026-12-18 1:10 JST）**: ユーザー所見「階調を多用しすぎて単なるグレースケールに見える（特に縦並び手順）。ほんの少し差し色を」（参考: 墨と白の誌面にライムの点と線を置くスライド作例）。→ 要点の短い線・手順の丸を墨 1 色（丸は 1px の輪）、主役カードを墨の面、差し色ライム 1 色（`--vs-glow` Light `#A6C80A` / Dark `#C8E84A`、`--mn-accent`）を光の流れ・注目の輪・主役の短い線・表紙奥付の線の左端だけに。canary `1d1405f`（feat）・`04789ae`（skills）、Canary `lucivo-canary-v1.9.261218048` 公開済み。関連 E2E 全通過、基準値の差分なし。**差し色はライムで確定（ユーザー承認、2026-12-18 JST）**。
- **次の候補（未着手）**: 表紙の題の書体がゲラで Inter 寄りに見える（計算値は Plex を含む。欧文は Plex の欧文が使われる想定なので目視で再確認）、KPI の説明文の文節折り返しの細かさ、ダーク外観の細部の目視（`work/dtp_review/galley/mn2-r1-dark/`）。
- **書体（実装済み）**: IBM Plex Sans JP（`@fontsource/ibm-plex-sans-jp` 5.3.2、OFL-1.1、devDependencies に完全一致の版で追加）を見出し・章番号・ラベル用に採用。Zen Kaku Gothic New は fontsource の配信形式だと `palt` が効かず、かなの間が開きすぎるので不採用。Noto Sans JP（素の文書・高速モードの書体）との声色の差を出す。
  - `tools/build-app.cjs` の `STYLE_FONT_SPECS` に `minimalism`（`cssFile: ['300.css', '500.css']`、配列に対応させた）、`src/ts/ui/style-fonts.ts` に `minimalism`、`src/css/visual-base.css` に `html.has-style-font-minimalism .vs-theme-minimalism { --vs-heading-font: 'IBM Plex Sans JP', … }`。
  - `package-lock.json` は Node 22 同梱の npm で `npm i` すると無関係な `libc` 行が消えるため、元に戻して必要な 2 か所だけを手で足した。
  - 600 を使う部品（小見出し・要点の題）の合成太字を避けるため、最終的に `['300.css', '500.css', '600.css']` を読み込む。
- **細部の点検**: 2 倍解像度のゲラを `DPR=2 node work/vss/shot.cjs <出力> minimalism light 1440` で撮る（`work/dtp_review/galley/mn2-r0/` が書体適用直後）。

## 残っている課題

- **縦並び手順の光の筋**: 全スタイル共通。`.vs-steps.is-vertical::after` の彗星アニメーションが最初の手順より上へ流れ、前置き段落に重なる。Bento では前置き段落をセルにしたため目立つ。別タスクとして提案済み（未着手）。
- **`main` への昇格**: 正式リリースのときに `canary` の履歴を整理して行う（`branch-strategy` スキル）。
