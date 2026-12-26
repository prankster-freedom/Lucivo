---
title: Lucivo テスト仕様 - STAGE（シグナル・ライト・ステージ発表）
description: STAGE ドメイン（シグナル・ライト、ステージ発表、俯瞰ライトテーブル、光のポインター、幕間カーテン、円形拡大鏡、URL 自動起動）のテスト仕様。
tags: ["Lucivo", "テスト仕様", "STAGE"]
---

# テスト仕様: シグナル・ライト・ステージ発表（`STAGE`）

要求: [stage.md](../1.SRS/features/stage.md)（`FR-STAGE-001`〜`009`）／詳細設計: [stage.md](../3.sw_design_notes/features/stage.md)（`DD-STAGE-*`）／自動テスト: `tests/e2e/stage/`（[signal-lights.cjs](../../tests/e2e/stage/signal-lights.cjs), [show-and-pointer.cjs](../../tests/e2e/stage/show-and-pointer.cjs)）、[tests/stage-host.test.cjs](../../tests/stage-host.test.cjs)（横断収録: `TC-STAGE-048` → [file-io/url-and-formatter.cjs](../../tests/e2e/file-io/url-and-formatter.cjs)）

## テスト戦略・レベル配分

変更時の影響分析は [doc/2.ARCHITECTURE.md](../2.ARCHITECTURE.md#35-テスト構成とプロダクトテスト依存責務マップl0l3) の 3.5 節（依存・責務マップ）を 1 次起点とし、遅延バンドル `js/stage.js` と `StageHost` 契約・Canvas/WebGL 描画・発表進行の検証観点を最小有効レベル（L0〜L4）へ割り当てる。

| レベル | 担当する検証観点 | このレベルを選んだ根拠 | 主なテストファイル |
| :----- | :--------------- | :--------------------- | :----------------- |
| `Static` | `@ts-nocheck`・暗黙グローバル参照・逆依存の不在確認、型検査、ESLint、文書・ID 整合 | 別バンドル `js/stage.js` の境界違反や型崩れをビルド前に即座に止められるため | `tools/check-*.cjs`, `tests/stage-host.test.cjs` |
| `Unit` | `stage/` 配下の純粋ロジック（必要に応じて拡張対象） | DOM 非依存ロジックを最速で検証する枠として確保（現状の `STAGE` 検証は契約結合と実描画が中心） | — |
| `Integration` | `StageHost` 契約分離・モック注入による `LucivoStage.configure` の状態参照・トースト通知・ライト切替 | ブラウザを起動せずに本体と `js/stage.js` 間の境界契約不整合を安定検出できるため | `tests/stage-host.test.cjs` |
| `E2E` | Canvas 2 層描画・位置合わせ・高 DPI/800 万画素制限・60fps 滑らかさ・ステージ発表進行・俯瞰・光ポインター・幕間・WebGL 拡大鏡・スワイプ・URL 自動起動 | 実ブラウザの Canvas/WebGL 描画、フレーム進行、レイアウト計測ゼロ保証、タッチ・キーイベント結合に限定するため | `tests/e2e/stage/signal-lights.cjs`, `tests/e2e/stage/show-and-pointer.cjs`, `tests/e2e/file-io/url-and-formatter.cjs` |
| `Manual` | 7 スタイル × Light/Dark の光の見栄え、ステージ発表全シーン・俯瞰・ポインター・拡大鏡の美的品質 | 自動判定が困難な光の質感・視認性・デザイン校正（dtp ゲラ確認）に限定するため | `work/test/shots/`（`E2E_CAPTURE_SHOTS=1`） |

## 実行するコマンド

下位レベルから順にゲート実行する。アニメーション・フレーム計測を含むスイートは `serial: true` で実行される。

| レベル | 目的 | コマンド |
| :----- | :--- | :------- |
| `Static` | 静的検証・Lint・型検査・L0 検査 | `npm run test:static`（エイリアス: `npm run lint`） |
| `Integration` | `StageHost` 契約・境界テスト（L2） | `node tests/run-unit.cjs --stage=L2 --domain=STAGE` |
| `E2E` | `STAGE` スイートの部分実行 | `node tests/e2e.cjs testSignalLight testSignalLightDpr testStageShow testStageOverviewPointer`（ドメイン指定: `node tests/e2e.cjs --domain=STAGE`） |
| `E2E` | URL 自動起動（`TC-STAGE-048`）の部分実行 | `node tests/e2e.cjs TC-STAGE-048` |
| `Manual` | シグナル・ライト／発表シーン／俯瞰／ポインター／拡大鏡の目視ゲラ取得 | `E2E_CAPTURE_SHOTS=1 node tests/e2e.cjs testSignalLight testStageShow testStageOverviewPointer` |

`visual-sample.md` をエディタに入れて実施する（一部 TC は短い文書）。画面の大きさは 1600 × 900 とし、光の確認は `LucivoStage.seekLights(t)` で時刻を止めて行う。

## 1. シグナル・ライト

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-STAGE-010` | `E2E` | 図の構造に沿った伝達 | 9 章のフローチャートの光の計画を調べる | 線が 6 本で、すべて両端のノードに対応する。根から出る線は同時に出発し、それ以外の線は、始点のノードへ光が最初に届く時刻に出発する | 自動 | FR-STAGE-001, DD-STAGE-021〜023, DTP-LIGHT-040 |
| `TC-STAGE-011` | `E2E` | シーケンス図の順序 | 11 章のシーケンス図の計画を調べる | メッセージが 10 本以上で、出発の時刻が順に増え、前の光が届く前に次の光が出ない。一巡が上限（光 13 秒＋前後の間）以内 | 自動 | FR-STAGE-001, DD-STAGE-024, DTP-LIGHT-040 |
| `TC-STAGE-012` | `E2E` | 光の描画と余韻 | 走っている時刻と余韻の時刻で、2 枚の Canvas の画素を調べる | 走っている時刻は背面・前面の両方に描かれ、光の頭の位置の不透明度が高い。余韻の時刻は両方とも何も描かれていない | 自動 | FR-STAGE-001, DD-STAGE-011, DD-STAGE-012, DD-STAGE-030, DD-STAGE-033 |
| `TC-STAGE-013` | `E2E` | 線との位置合わせ | `Canvas`、`Split`、`1:1` で、線の上の光の頭の位置の画素を調べる。拡大モーダルを開く | どの表示でも線の上に光がある。拡大モーダルの図にも 2 枚の Canvas が付く | 自動 | FR-STAGE-001, DD-STAGE-011, DD-STAGE-021, DD-STAGE-031 |
| `TC-STAGE-014` | `E2E` | 画面の外での停止 | 9 章だけを画面に入れて、各図の状態を調べる。画面の外へスクロールする | 画面の中の図だけが動き、画面に入っていない図は計画を作っていない。画面の外へ出た図は止まる | 自動 | FR-STAGE-001, NFR-007, DD-STAGE-013, DD-STAGE-020 |
| `TC-STAGE-015` | `E2E` | 書き出しへの非混入 | 表示中の SVG と描画結果のキャッシュを調べる | 光の要素が含まれない（PNG / SVG の書き出しに光が入らない） | 自動 | FR-STAGE-001, DD-STAGE-012, DD-VISUAL-019 |
| `TC-STAGE-016` | `E2E` | 高速モードへの影響 | 高速モードで図のある文書を表示する | `js/stage.js` を読み込んでおらず、Canvas がない | 自動 | NFR-006, DD-STAGE-010 |
| `TC-STAGE-017` | `E2E` | 動きを減らす設定 | `prefers-reduced-motion: reduce` で Visualモードを表示する | 図の Canvas がなく、手順の光が出ず、シェブロンが動かない | 自動 | FR-STAGE-001, DTP-LIGHT-060 |
| `TC-STAGE-018` | `E2E` | 手順の光の同期 | 6 章（4 項目）と 7 章（縦並び）のアニメーションを調べる | 周期が 3 ÷ 0.7 秒。丸の反応の遅延が 0, 1, 2, 3 秒、シェブロンの遅延が 0.5, 1.5, 2.5 秒。動かす属性が `transform` と `opacity` だけ | 自動 | FR-STAGE-001, DD-STAGE-034、DD-STAGE-035, DD-VISUAL-036, DTP-LIGHT-050 |
| `TC-STAGE-019` | `E2E` | 表示中の滑らかさ | 光が走っている図を表示し、150 フレームの間隔を測る | 間隔の中央値が 20ms 以下 | 自動 | NFR-007 |
| `TC-STAGE-020` | `Manual` | 見た目 | 7 スタイル × Light / Dark の画像（`work/test/shots/light-<スタイル>-<外観>-<flow / arrival / steps>.png`）を確認する | デザイン仕様（`DTP-LIGHT-010`〜`060`）のとおりで、光として見え、ノードの文字が読みやすい。デザインの校正（dtp スキル）のゲラとして使う | 目視 | FR-STAGE-001, NFR-007 |
| `TC-STAGE-021` | `E2E` | アニメーション ON/OFF トグル | Visualモードで `#btn-toggle-animation` を押して OFF にし、ステージ発表へ切り替えた後、再び押して ON に戻す | OFF で `aria-pressed="false"`・`html.is-animation-off` が付き、Canvas 非表示かつ `.vs-steps` / `.vs-step-chevron` のアニメーションが完全停止し、発表切替後も維持される。再押下で ON に復帰する | 自動 | FR-STAGE-001, DD-STAGE-014 |
| `TC-STAGE-022` | `E2E` | シグナル・ライト Canvas の解像度上限と 800 万画素制限 | `deviceScaleFactor: 3` の高 DPI 環境で通常寸法の図を表示し、続いて 800 万画素を超える巨大な図寸法（`3200×2800`）へ変更して 2 枚の Canvas の実画素寸法を調べる | 通常寸法では `devicePixelRatio` が上限 `2` に抑えられて `Math.round(width * 2) × Math.round(height * 2)` と一致し、巨大寸法では `sqrt(8000000 / (width * height))` の縮小倍率が適用されて 1 枚あたり 800 万画素前後に抑えられる | 自動 | NFR-007, DD-STAGE-032 |
| `TC-STAGE-023` | `Integration` | `StageHost` 契約分離・`@ts-nocheck` 排除・暗黙結合防止 | `node tests/stage-host.test.cjs` により、`src/ts/stage/*.ts` の `@ts-nocheck`・暗黙グローバル参照・ヘッダー DOM `.click()`・`../ui/*` 逆依存の不在、`app.ts` 旧グローバル除去、およびモック `StageHost` 注入時の `LucivoStage.configure` 動作を検証する | `src/ts/stage/*` が型検査対象かつ暗黙グローバル・DOM クリック結合を含まず、`StageHost` 契約経由で状態参照・トースト通知・ライト切替が正しく動作すること | 自動（単体: `tests/stage-host.test.cjs`） | FR-STAGE-001, FR-STAGE-002, ARC-STAGE-010, DD-STAGE-015 |

## 2. ステージ発表・俯瞰・光ポインター・幕間・拡大鏡・URL 起動

| ID | レベル | 観点 | 前提・手順（Given / When） | 期待結果（Then） | 確認方法 | 対応 ID |
| :-- | :----- | :--- | :------------------------- | :--------------- | :------- | :------ |
| `TC-STAGE-030` | `E2E` | 開始 | 高速モード・Light・`Split` で「発表」を押す | 舞台が画面全体を覆い、表紙のシーンだけが表示される。Visualモード・Dark・`Canvas` になる。シーンの縦横比は 16:10（±0.02）で、シーンの数は表紙とページ（続きのページを含む）とエンドカードの数と同じ（19 以上）、位置の表示は `01 / <シーンの数>` | 自動 | FR-STAGE-002, DD-STAGE-040、DD-STAGE-041, DD-VISUAL-107 |
| `TC-STAGE-031` | `E2E` | ページ送り | `→`、`Space`、`←`、`End`、`Home` を押す | シーンの番号が 1, 2, 1, （シーンの数 − 1）, 0 と変わる | 自動 | FR-STAGE-002, DD-STAGE-044, DD-STAGE-049 |
| `TC-STAGE-032` | `E2E` | 1 項目ずつの表示 | 要点カードの章で `→`、`→`、`←` を押す。手順の章を調べる | 表示済みの項目が 0, 1, 2, 1 と変わる。未表示のカードは不透明度 0.2 未満。手順の未表示の丸は不透明のまま | 自動 | FR-STAGE-002, DD-STAGE-044, DTP-SHOW-050 |
| `TC-STAGE-033` | `E2E` | 長い章（続きのページ） | 続きのページに分けた章の 1 ページ目で `→` を押す | 次のシーンが同じ章の 2 ページ目（`.is-continuation`、題の右の印が `2 / <ページの数>`）になる。どのシーンも舞台の中でスクロールしない（スクロールの量と、あふれる量が 0） | 自動 | FR-STAGE-002, DD-STAGE-044, DD-VISUAL-107 |
| `TC-STAGE-034` | `E2E` | 図の表示 | 解説＋図版型の章を調べる。また横長最大化解像度（`1920x945`）でも全シーンを送り、意図的な長尺シーン以外の溢れがないか調べる。さらに `2560x1440` で `notation_sample.md` のシーケンス図・クラス図・ER 図・円グラフ・4 象限・XY チャートを調べる | 図のカードの札は残り（ページの組みを変えない）、操作部品が見えない（`visibility: hidden`）。図が画面の高さと表示枠の幅に収まる（文字の下限はない）。光が線の上にある。`1920x945` でも、どのシーンも縦にあふれない（長い章は続きのページに分かれている）。`2560x1440` でも上記 6 図種が 1 画面に収まる | 自動 | FR-STAGE-002, NFR-005, DD-STAGE-042, DD-STAGE-043, DD-VISUAL-107 |
| `TC-STAGE-035` | `E2E` | 自動進行 | 要点カードの章で `A` を押す。短い文書の最後のシーンで `A` を押す | 項目が自動で送られる。`A` で止まる。最後のシーンの次は先頭へ戻る | 自動 | FR-STAGE-002, DD-STAGE-045 |
| `TC-STAGE-036` | `E2E` | 明暗の切り替え | 発表中に `T` を押す | シーンの番号を保ったまま Light になり、シーンの数が変わらない | 自動 | FR-STAGE-002, DD-STAGE-047 |
| `TC-STAGE-037` | `E2E` | 終了 | 途中のシーンで `Esc` を押す | 開始前の外観（Light）、ビューモード（`Split`）、描画モード（高速モード）に戻る。発表用のクラスが残らず、`rem` の基準が 16px に戻り、最後の章が見える位置にある | 自動 | FR-STAGE-002, DD-STAGE-048 |
| `TC-STAGE-038` | `E2E` | 章のない文書 | 本文が空の状態で「発表」を押す | 発表が始まらず、通知が出て、外観とビューモードが元のまま | 自動 | FR-STAGE-002 |
| `TC-STAGE-039` | `Manual` | 見た目 | 全シーンの画像（`work/test/shots/show-scene-<番号>.png`、`show-dark-*.png`、`show-light-*.png`）を確認する | デザイン仕様（`DTP-SHOW-010`〜`060`）のとおりで、文字や図が重ならず、ビューアーの操作部品が見えない。デザインの校正のゲラとして使う | 目視 | FR-STAGE-002, NFR-007 |
| `TC-STAGE-040` | `E2E` | 俯瞰 | `visual-sample.md` の 5 番目のシーンで `O` を押し、2 フレーム後までの時間を測る。並びを調べる。`→`、`↓`、`↑`、`End`、`Home`、`←` で選択を動かし、`→` と `Enter` で入る。もう一度開いて 11 番目の縮小図をクリックする。もう一度開いて `→` の後に `Esc` を押す。画像（`work/test/shots/show-overview.png`）を確認する | 0.5 秒未満で開き、すべてのシーンが 4〜6 列に並び、画面の幅に収まり、升目の縦横比がページと同じ 16:10。5 番目が選ばれ、位置の表示が `05 / <シーンの数>`。光はすべて止まる。選択は 6 → （6 + 列の数）→ 6 → 最後 → 1 → 1 番目。`Enter` で 2 番目のシーンだけが表示され、発表が続く。クリックで 11 番目のシーンに入り、光が流れる。`Esc` で 11 番目のシーン（開く前）に戻る | 自動・目視 | FR-STAGE-003, DTP-SHOW-070, DD-STAGE-050〜055 |
| `TC-STAGE-041` | `E2E` | 光のポインター | 発表中に `L` を押し、マウスを (200, 200) から (820, 460) へ 30 段階で動かす。その間の `getBoundingClientRect`・`getComputedStyle`・`getClientRects` の呼び出しを数える。`T` で Light に切り替えてポインターの色味と操作案内（`? ショートカット一覧`）を確認し、`?` でショートカット一覧が開き `Esc` で発表を終了せずに閉じることを確認する。`O` を押す。俯瞰を閉じて `L` を押してから `Esc` で発表を終える。画像（`work/test/shots/show-pointer.png`）を確認する | ポインターが表示され、スポットライトの中心（`--px`, `--py`）と粒の位置が (820px, 460px)。動かしている間の呼び出しは 0 回。Light では高彩度クリムゾン（`#E11D48`）の芯で背景から明確に浮き立つ。俯瞰では消え、発表の終了で消えて `html` に発表・俯瞰・ポインターのクラスが残らない | 自動・目視 | FR-STAGE-004, DTP-SHOW-080, DD-STAGE-056 |
| `TC-STAGE-042` | `E2E` | 幕間・質疑スタンバイカーテン＆Vivo アンビエント・パルス | 発表中に `B` で幕間を開き、軌道シンボル（`luminous-orbit.svg`）・章番号ピル・光の停止を確認する。章番号ピル（`08`）をクリックして直接遷移し、`Q` で再表示後 `Esc` で発表を終了せずに幕だけ閉じることを確認する。最終シーンから自動進行（`A`）で先頭へループ帰還したときの `.is-stage-ambient` を確認する | `B` / `Q` で `.stage-curtain` が表示され、全シーン分（シーンの数と同じ数）の章番号ピルが並び、光が止まり、ピルクリックで該当シーンへ移動し、`Esc` で幕だけ閉じる。最終シーンから自動進行で先頭へ戻ると `autoLooped: true` かつ `html.is-stage-ambient`（`lucivo-ambient-breathe`）が有効になる | 自動・目視 | FR-STAGE-005, FR-STAGE-006, DD-STAGE-057, DD-STAGE-058, DTP-SHOW-090, DTP-SHOW-095 |
| `TC-STAGE-043` | `E2E` | HUD の文字サイズと操作ボタンの大きさ（#124） | デスクトップ（`1440×900`）およびモバイル横長（`891×411`）・縦長（`390×844`、`hasTouch: true`）で発表を開始し、`.stage-hud`・`.stage-hint`・`.stage-hud-actions button` の文字サイズ、ボタン高さ、操作説明とバーの位置関係、および OS システムバー回避余白を確認する | ルート `html.is-stage-show` の縮小に引きずられず、デスクトップで 13px 以上、モバイルで 14px 以上・ボタン高さ 36px 以上になり、`.stage-hint` と `.stage-hud-bar` が重ならず、縦長下部 44px 以上・横長右端 60px 以上・下部 20px 以上の余白がある | 自動 | FR-STAGE-002 |
| `TC-STAGE-044` | `E2E` | シーンの配置（#144） | 発表を始め、`→` で 2〜5 枚目のシーンを順に表示し、シーンの位置と大きさを測る | シーン（ページ）は左右の余白が 2px 以内で等しく、画面の中に収まり、縦横比が 16:10。背の低い章が 1 つ以上あり、本文が題の下の残りの高さの上下中央に置かれている（`--page-center-pad` がある） | 自動 | `FR-STAGE-002`, `DTP-SHOW-020`, `DD-VISUAL-107` |
| `TC-STAGE-045` | `E2E` | ステージ発表のエンドカード（#212） | フロントマターに `closing` と `url` を書いた文書を Visualモードで開き、通常表示とステージ発表の最終シーン（`End` キー）を調べる。また `javascript:` スキームの `url` でも確認する | 通常表示では `.vs-endcard` が `display: none` であり、ステージ発表の最終シーンでのみ結びの一文・題名/作者・安全な `http(s)/mailto` リンクが表示される。不正な URL スキームはリンク化されない | 自動 | `FR-STAGE-002`, `DD-VISUAL-058` |
| `TC-STAGE-046` | `E2E` | スマホの左右スワイプでの送り戻し（#436） | タッチ主体のスマホの縦長（`390×844`、`hasTouch: true`）で、表紙と 3 章の文書の発表を始め、タップ → 左スワイプ 2 回 → 右スワイプ → 横 30px の短い動き → 縦の動き（横 60px・縦 300px）を順に送り、そのつどシーンの番号を調べる | タップで次へ（0 → 1）、左スワイプで次へ（→ 2 → 3）、右スワイプで前へ（→ 2）進む。短い動きと縦の動きでは送られない。舞台の `touch-action` が `pan-y` で、ページのエラーが出ない | 自動 | `FR-STAGE-002`, `DD-STAGE-046` |
| `TC-STAGE-047` | `E2E` | 円形拡大鏡（#450） | 発表中に `M` キーで拡大鏡を開き、マウスを 30 段階で動かしてレイアウト計測呼び出し回数を測る。HUD の直径ボタン（`30%` / `60%`）・`1`〜`3` キー・倍率ボタンを切り替え、クリックで次へ進めること、ポインター（`L`）との排他、俯瞰（`O`）と終了（`Esc`）での解除を確認し、ゲラ（`work/test/shots/show-magnifier.png`）を撮影する | 拡大鏡が表示され（`html.is-stage-magnifier`、カーソル非表示）、追従中のレイアウト計測が 0 回。既定の直径は 45%（`sizeIdx: 1`）、倍率切替と `1`〜`3` 切替が反映され、クリックでシーンが進み、`L`・`O`・`Esc` で解除される | 自動・目視 | `FR-STAGE-007`, `DTP-SHOW-085`, `NFR-007` |
| `TC-STAGE-048` | `E2E` | 発表モードの URL 自動起動（`FR-STAGE-009`, `ARC-PRESENTMODE-011`, `#397`） | Web 版で `?url=<配色ミュージアム>&mode=visual&theme=dark&present=museum-walk` を開き、起動後の状態・アドレスバーからの `present` 削除・`Esc` 復帰、およびスマホ端末での起動とスタンドアロン版での無視を確かめる | Web 版 PC・スマホ双方で Dark 外観でミュージアム・ウォークが起動し、アドレスバーから `present` が消え、`Esc` で Dark の Visualモードに戻る。スタンドアロン版では無視される | 自動 | `FR-STAGE-009`, `ARC-PRESENTMODE-011` |

## 廃止・置き換えたテストケース

現在、廃止・置き換え済みの TC はない（廃止時は ID を再利用せず本表へ記録する）。
