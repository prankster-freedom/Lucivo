---
title: Lucivo 詳細設計書 STAGE（ステージ発表と光の演出）
description: シグナル・ライト、ステージ発表、俯瞰、光のポインター、幕間、円形拡大鏡の詳細設計と、STAGE ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "STAGE"]
---

# STAGE（ステージ発表と光の演出）の詳細設計

要求: [stage.md](../../1.SRS/features/stage.md)（`FR-STAGE-001`〜`009`）／デザイン仕様の正本: [0.DTP/features/stage.md](../../0.DTP/features/stage.md)／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.7（`ARC-STAGE-001`〜`010`）／主なソース: `src/ts/stage/*`（遅延バンドル `js/stage.js`）、`src/ts/ui/stage-host.ts`

通常閲覧のキー操作（`keymap.ts`）は、本体側の設計として [workspace.md](workspace.md) にある。

## 設計の 5 要素

### Functional Responsibilities

- シグナル・ライト（図の線に沿って伝わる光）、ステージ発表の全画面、俯瞰（ライトテーブル）、光のポインター
- 幕間・質疑のスタンバイカーテン、自動進行のパルス、円形拡大鏡

### Encapsulated Knowledge

- 光の計画（線の座標とノードの対応、伝わる順序、時間の上限）と、図の座標系（`viewBox`）から画面への変換
- 発表中のシーンの管理、俯瞰の並べ方と転換、ポインターの描画（レイアウトを読まない）

### Subdomain Classification

Core（揮発性: 高）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手          | 方向                 | 強度     | 共有する知識                                      | 契約の定義箇所 |
| :------------ | :------------------- | :------- | :------------------------------------------------ | :------------- |
| `WORKSPACE` / `VISUAL` / `MERMAID` | 双方向（別バンドル） | Contract | `StageHost` / `LucivoStageApi` の型付きメソッド群 | `src/ts/stage/contract.ts`（`ARC-STAGE-010`, `DD-STAGE-015`） |
| `STRUCTURIZR` | STAGE → STRUCTURIZR  | Contract | `LucivoStructurizr` Facade（発表内のビュー切替）  | `ARC-STRUCTURIZR-001` |

### Change Vectors

次の変更は、STAGE だけで済む。

- 光の色・動き・時間の調整、俯瞰・ポインター・拡大鏡の挙動の変更
- 幕間・自動進行の演出の追加

## 読み込みと取り付け

| ID           | 項目                         | 設計                                                                                                                                                                                                                           | 対応する要求・デザイン |
| :----------- | :--------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| DD-STAGE-010 | 遅延読み込み                 | `js/stage.js` は `LIBRARIES.stage` として、Visualモードの描画で初めて `loadLibrary('stage')` を呼んだときに読み込む                                                                                                            | `FR-STAGE-001`, `NFR-006` |
| DD-STAGE-011 | 取り付け                     | `mountStage(container)` が `LucivoStage.mount()` を呼ぶ。`renderApp()` の最後、`processDirtyBlocks()` の図の差し替えの後、拡大モーダルを開いた後に呼ぶ。`renderApp()` は DOM を作り直す前に `LucivoStage.resetLights()` を呼ぶ | `FR-STAGE-001`         |
| DD-STAGE-012 | 2 枚の Canvas                | 図ごとに、図の親（表示枠）へ `canvas.signal-light-canvas` を 2 枚（`.is-back`, `.is-front`）足す。`z-index` で SVG を挟む                                                                                                      | `DTP-LIGHT-030`        |
| DD-STAGE-013 | 動作の範囲                   | `IntersectionObserver` で表示枠が画面に入った図だけを動かす。1 本の `requestAnimationFrame` のループで、動いている図をまとめて描く                                                                                             | `DTP-LIGHT-060`        |
| DD-STAGE-014 | アニメーション ON/OFF トグル | ヘッダーの `#btn-toggle-animation`（`setupAnimationToggle()`）で `state.signalLightsEnabled` と `html.is-animation-off`、および `LucivoStage.toggleLights()` を連動させる。OFF 時は `flows.values()` を重複なく走査して全 Canvas を非表示（`display: none`）にし、`frameId` の描画ループを停止するほか、CSS で `.vs-steps` / `.vs-step-chevron` のアニメーションも同時に停止する。`resetLights()` でも保留中の `frameId` を確実に解除する | `FR-STAGE-001` |
| DD-STAGE-015 | `StageHost` 契約と型付き統合 | 本体（`ui/stage-host.ts`）は `loadLibrary('stage')` 直後に `LucivoStage.configure(stageHost)` を 1 回呼び、状態スナップショット取得（`getSnapshot`）、モード・ビュー・外観・レイアウトの個別および一括遷移（`enterShowView` / `restoreShowView` / `setVisualMode` / `setViewMode` / `setAppearance` / `restoreVisualLayout`）、実効パレット取得（`getPalette`）、2 段組み再計算・スポットライト解除・ページ割りフラッシュ・モーダル開閉・トースト・表示言語（`lang`）を注入する。`src/ts/stage/*` は `@ts-nocheck` を使わず、`window.state` 等の本体内部グローバル参照やヘッダーボタンの `.click()` を行わない | `FR-STAGE-001`, `FR-STAGE-002`, `ARC-STAGE-010` |

- **背景（DD-STAGE-010）**: 高速モードの起動に読み込むものを増やさない（`NFR-006`）。
- **背景（DD-STAGE-012）**: 光を SVG の中に足すと、描画結果のキャッシュと PNG / SVG の書き出しに混ざる（以前は CSS のない線が黒い塗りで書き出された）。SVG の外の Canvas に描くことで、キャッシュと書き出しに手を加えずに済む。Canvas の再描画は図の SVG の再描画を起こさないため、影のフィルターを持つ図でも軽い。

## 光の計画

| ID           | 項目             | 設計                                                                                                       | 対応する要求・デザイン |
| :----------- | :--------------- | :--------------------------------------------------------------------------------------------------------- | :--------------------- |
| DD-STAGE-020 | 計画の作成       | `buildPlan()` は図が初めて画面に入ったときに 1 回だけ、線の座標列・出発の時刻・ノードの反応の時刻を求める  | `FR-STAGE-001`, `NFR-007` |
| DD-STAGE-021 | 線の座標         | `getPointAtLength()` で 3 単位ごとに取り、`getScreenCTM()` から求めた変換で図の座標系（viewBox）へそろえる | `DTP-LIGHT-010`        |
| DD-STAGE-022 | 線とノードの対応 | 線の始点・終点から 16 単位以内で最も近いノードの矩形を、その線の接続先とする                               | `DTP-LIGHT-040`        |
| DD-STAGE-023 | 伝わる順序       | `scheduleGraph()` は、根のノードの時刻を 0 として、届く時刻の早い順に線を処理する（最短到達時間）。根のない閉路は、残った線の先頭を起点にする | `DTP-LIGHT-040` |
| DD-STAGE-024 | 時間の上限       | 光が走る時間が `LIGHT.maxSpan`（13 秒）を超えるときは、全部の線の時刻と速さを同じ割合で変える              | `DTP-LIGHT-040`        |

- **背景（DD-STAGE-022）**: Mermaid の線の `id` やクラスからノードを引く方法は、図の種類で形式が異なり（状態遷移図の線には接続先の情報がない）、`scopeSvgIds()` の影響も受ける。座標の照合なら 1 つの処理で全図種に効く。
- **背景（DD-STAGE-020）**: 計画は描画のたびではなく画面に入ったときに作るため、キャッシュからの再描画を遅くしない（`TC-PERFORMANCE-002`）。

## 光の描画

| ID           | 項目     | 設計                                                                                                                                                     | 対応する要求・デザイン |
| :----------- | :------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| DD-STAGE-030 | 粒の画像 | 色ごとに放射グラデーションの画像を 1 回だけ作り（`glowSprite()`）、`drawImage()` で大きさと不透明度を変えて重ねる                                        | `DTP-LIGHT-010`        |
| DD-STAGE-031 | 座標の変換 | `layoutFlow()` が `getScreenCTM()` から Canvas の変換行列を求める。描画は図の座標系のまま行う。図と表示枠の大きさの変化を `ResizeObserver` で受けて求め直す。止まっている光（画面外の図）は大きさの変化を追わないため、作った直後と `stopFlow()` で Canvas を 0×0 に畳み、古い大きさのまま表示枠からはみ出して横スクロールを生まないようにする。見えたときに `startFlow()` が配置し直す | `FR-STAGE-001` |
| DD-STAGE-032 | 解像度   | `devicePixelRatio`（上限 2）を使う。1 枚の画素数が 800 万を超える場合は倍率を下げる                                                                      | `NFR-007`              |
| DD-STAGE-033 | 余韻の間 | 光も反応もない時刻は、一度消したら描かない（`flow.blank`）                                                                                               | `DTP-LIGHT-060`        |
| DD-STAGE-034 | 手順の光 | `.vs-steps::after` を接続線と同じ幅の箱とし、箱の右端（縦は下端）に彗星を描いて、箱を `transform` だけで動かす。周期 `--vs-cycle` は `(n - 1) × --vs-leg ÷ 0.7` | `DTP-LIGHT-050` |
| DD-STAGE-035 | 丸の反応 | `li::after` の輪とシェブロンのアニメーションを、`--vs-i`（項目の番号。`applySlabTemplate()` が付ける）と `--vs-leg` から求めた遅延で、光の到達に合わせる | `DTP-LIGHT-050`        |

- **背景（DD-STAGE-031）**: 図の大きさが同じでも、`Split` と `Canvas` の切り替えなどで表示枠の幅が変わると図の位置が動く。図だけを監視すると光が線から外れた（`TC-STAGE-013`）ため、表示枠も監視する。
- **背景（DD-STAGE-034）**: 位置（`left`）を動かすと毎フレーム配置の計算が起きる。`transform` の割合は箱自身の幅が基準になるため、線と同じ幅の箱を動かせば、線の長さを JS で測らずに始点から終点まで動かせる。

## ステージ発表

| ID           | 項目           | 設計                                                                                                                                                                                                                                                       | 対応する要求・デザイン    |
| :----------- | :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------ |
| DD-STAGE-040 | 開始           | `enterShow()` は、先に `host.isDocumentEmpty()` で空文書を弾いたうえで、`html.is-stage-show` を先に付与してから `StageHost.enterShowView()`（Visual + Canvas + Dark への一括状態遷移、`renderApp()` は最大 1 回）を呼び、全画面を要求する。全画面が拒否されても、画面いっぱいの表示で続ける | `FR-STAGE-002`, `DTP-SHOW-010`, `NFR-007` |
| DD-STAGE-041 | シーン         | `.exhibition-wrap` 直下のヒーローとスラブをシーンとする。表示中のシーンに `.is-scene` を付け、それ以外は CSS で隠す。新しい DOM は作らず、描画済みの図をそのまま使う                                                                                       | `FR-STAGE-002`            |
| DD-STAGE-042 | 拡大           | `html.is-stage-show` の `font-size` を `clamp(13px, min(1.32vw, 2.34dvh), 36px)` として画面の幅と高さの小さい方に比例させる。誌面の寸法は `rem` のため、横長最大化ウィンドウでも縦に溢れず全体が拡大する                                                   | `DTP-SHOW-020`            |
| DD-STAGE-043 | 図の大きさ     | `fitSceneDiagrams()` が残りの幅と高さ（HUD の余白を差し引いた有効底面余白 `Math.max(SCENE_FIT.bottomMargin, stageBottomPad + 28)` を用い、通常スラブは画面の高さの 60% 以上、`.exhibition-slab-split` は左右分割のテキスト高さと競合しないよう 60% 下限を外して残余高さに収める）から倍率を求め、`--scene-width` に渡す。文字の大きさの下限は設けない（`NFR-005`） | `DTP-SHOW-030`, `NFR-005` |
| DD-STAGE-044 | 送りの順序     | `next()` は、未表示の項目 → 画面に収まらない章のスクロール → 次のシーンの順に進める。`prev()` は逆順。前のシーンへ戻るときは全項目を表示した状態にする                                                                                                     | `DTP-SHOW-050`            |
| DD-STAGE-045 | 自動進行       | `scheduleAuto()` が次の送りを `setTimeout` で予約する。図のあるシーンは光の一巡（`plan.cycle`）を待つ                                                                                                                                                      | `FR-STAGE-002`            |
| DD-STAGE-046 | スワイプの送り戻し | 発表中の舞台（`#visual-stage-container`）で `touchstart`・`touchend` を受け、指 1 本の動きが横に 50px 以上、かつ縦の 1.5 倍以上のとき、左なら `next()`、右なら `prev()` を呼ぶ。俯瞰・幕間の最中、リンク・ボタンの上、横にスクロールする内側の要素の上で始めた動きは対象にしない。スワイプの後 600ms 以内に届くクリックは捨て、二重に送らない。舞台に `touch-action: pan-y` を付け、横の動きをブラウザのスクロールや戻る操作に使わせない（横にスクロールする内側の要素は、それ自身がスクロールの入れ物のため影響を受けない） | `FR-STAGE-002` |
| DD-STAGE-047 | 再描画の扱い   | `LucivoStage.mount()` は発表中なら `refreshScenes()` を呼び、作り直された DOM からシーンを取り直して、番号を保つ                                                                                                                                           | `FR-STAGE-002`            |
| DD-STAGE-048 | 終了           | `exitShow()` はクラスと `--scene-width` を消し、`StageHost.restoreShowView()` で開始時の誌面用途・モード・ビュー・外観へ一括復元して、プレビュー表示時は最後の章を `scrollIntoView` する。`Esc` で全画面が先に解除された場合は `fullscreenchange` から呼ぶ | `FR-STAGE-002`, `NFR-007` |
| DD-STAGE-049 | 操作の受け取り | 発表中はキー操作を捕捉フェーズで受け、クリックは捕捉フェーズで次へ送る。リンクとボタンのクリックは除く                                                                                                                                                     | `FR-STAGE-002`            |

| DD-STAGE-050 | 俯瞰の開閉       | `openOverview()` は自動進行とポインターを止め、光を止め（`suspendLights(true)`）、`layoutOverview()` で並べ方を決めてから `html.is-stage-overview` を付け、開く前のシーンを選ぶ。`closeOverview(index, build)` はクラスとアニメーションを消し、シーンと項目の表示数を決めて `applyScene()` を呼び、光を再開する。別のシーンへ入るときは `applyScene(true)` で通常の転換を見せる | `FR-STAGE-003`, `DTP-SHOW-070` |
| DD-STAGE-051 | 俯瞰の並べ方     | `layoutOverview()` は、列の数 1〜6（`OVERVIEW.maxCols`）ごとに画面の幅の 88% と高さの 78% に収まる縮小率を求め、最も大きくなる列の数と、その縮小率（下限 0.12）を、`.exhibition-wrap` の `--ov-cols`・`--ov-s`・`--ov-gap` に書く。CSS は各シーンを `100vw × 100vh` で組み、`transform: scale(var(--ov-s))`（原点は左上）で縮小し、右と下の負のマージン（`100vw × (s − 1)`）で縮小後の大きさだけを升目に取らせる。発表と同じ余白（`6vh` / `max(6vw, (100vw − 76rem) / 2)` / `9vh`）で組み、中身を上下の中央に置く | `FR-STAGE-003`, `DTP-SHOW-070` |
| DD-STAGE-052 | 俯瞰の転換       | `zoomTile(tile, toTile)` は、縮小図の矩形 `rect` から、全画面の位置 `translate(−rect.left, −rect.top) scale(1)` と縮小図の位置 `scale(s)` の間を、`Element.animate()` で 0.34 秒補間する。開くときは全画面 → 縮小図、入るときは縮小図 → 全画面（`fill: 'forwards'` で保ち、`closeOverview()` で取り消す）。`prefers-reduced-motion: reduce` では動かさない | `FR-STAGE-003`, `DTP-SHOW-070` |
| DD-STAGE-053 | 俯瞰の操作       | `onShowKey()` は俯瞰の間、`onOverviewKey()` に渡す（矢印・`Home` / `End` で `selectTile()`、`Enter` / `Space` で選んだシーン、`O` / `Esc` で開く前のシーンへ `openFromOverview()`、`T` は明暗）。クリックは捕捉フェーズで受け、押したシーンへ入る。転換の途中の操作は `ov.busy` で受け付けない | `FR-STAGE-003` |
| DD-STAGE-054 | 光の停止と再開   | `lightsSuspended` が真の間、`startFlow()` は何もしない。再開時は、俯瞰の間も画面に入っていた図に交差の通知が来ないため、今のシーンの図の `startFlow()` を直接呼ぶ | `FR-STAGE-003`, `DTP-LIGHT-060` |
| DD-STAGE-055 | 再描画と終了     | 俯瞰の間に図が描き直されたら（明暗の切替）、`refreshScenes()` が並べ方と選択を付け直す。`exitShow()` は俯瞰のクラス・CSS 変数・アニメーションと、ポインターを消す | `FR-STAGE-003`, `FR-STAGE-004` |
| DD-STAGE-056 | 光のポインター   | HUD に `.stage-pointer`（`.stage-pointer-dot` を含む）を置く。`pointermove` で位置を覚え、ポインターの表示中だけ `requestAnimationFrame` で `paintPointer()` を 1 回予約する。`paintPointer()` は `--px`・`--py`（スポットライトの放射グラデーションの中心）と粒の `translate3d()` を書き換えるだけで、要素の大きさ・位置を読まない。表示は `html.is-stage-pointer` で切り替える | `FR-STAGE-004`, `DTP-SHOW-080` |
| DD-STAGE-057 | 幕間・質疑スタンバイカーテン | HUD 内に `.stage-curtain`（背景 `AST-107`、軌道シンボル `.stage-curtain-orbit` `AST-108`、題名 `.stage-curtain-title`、章番号ピル列 `.stage-curtain-chapters`）を置く。`B` / `Q` / `.` キーまたは `[data-stage-act="curtain"]` ボタンで `setCurtain(on)` を呼び、`html.is-stage-curtain` の付与、シグナル・ライトの停止（`suspendLights(true)`）、自動進行とポインターの解除を行う。章番号ピル（`[data-curtain-scene]`）のクリックで幕を閉じて該当シーンへ遷移し、幕表示中の `Esc` は発表を終了せず `setCurtain(false)` のみを行う | `FR-STAGE-005`, `AST-107`, `AST-108`, `DTP-SHOW-090` |
| DD-STAGE-058 | Vivo アンビエント・パルス | 自動進行（`next(true)`）で最終シーンから先頭（シーン 0）へループしたときに `show.autoLooped = true` とし、`updateHud()` で `show.active && show.auto && show.autoLooped && show.index === 0 && !ov.active && !curtain.active` の間だけ `html.is-stage-ambient` を付与する。次のシーンへの進行、手動操作、自動進行の停止、俯瞰・幕間の開始、発表終了のいずれかで即座に解除する | `FR-STAGE-006`, `DTP-SHOW-095` |

- **背景（DD-STAGE-041）**: シーンのために図を描き直すと、ページ送りが待たされる（`NFR-007`）。既存の DOM の表示を切り替えるだけなら即座に反応する。
- **背景（DD-STAGE-041 の上下の配置）**: `.exhibition-wrap` は縦の flex で、枠は 16:9 の `aspect-ratio`。シーンに `margin-block: auto` を付けると、枠より短いシーンは上下の中央に置かれ、枠より長いシーンは余白が 0 になって上から置かれる（先頭が切れない）。`align-items: center` や一律の中央寄せは、長いシーンの先頭が画面の外に出るため採らなかった。俯瞰（`is-stage-overview`）は格子の升目に置くため、この指定から外す（#144）
- **背景（DD-STAGE-042）**: 図以外の全要素を個別に拡大する規則を持たずに済む。`transform: scale` は文字がにじみ、図の座標の計算も複雑になるため採らなかった。
- **背景（DD-STAGE-049）**: 発表中のクリックは、要点カードのスポットライト（`DD-VISUAL-018`）より先に受ける。発表者が画面のどこを押しても次へ進むことを優先する。
- **背景（DD-STAGE-051）**: 縮小には `zoom` でなく `transform: scale()` を使う。`transform` は合成だけで動かせるため、転換のアニメーションをレイアウトなしで描ける。`DD-STAGE-042` で `transform: scale` を採らなかったのは、拡大すると文字がにじむためで、縮小図ではこの問題がない（動きが止まると、縮小後の大きさで描き直される）。
- **背景（DD-STAGE-054）**: 俯瞰ではすべての図が画面に入るため、光をそのままにすると、図の数だけ毎フレームの描画が増える。縮小図の光は小さく、見えても意味が伝わらない。
- **背景（DD-STAGE-056）**: 位置の反映は `mousemove` ごとではなく 1 フレームに 1 回にまとめる。高頻度のマウスでも描画は画面の更新の回数を超えない。

## 実装上の注意

コードからは読み取りにくい点と、過去にはまった点。変えるときに確かめる。

- **図の SVG に光を足さない**: 光は `js/stage.js` が SVG の外の Canvas に描く。`postProcessSvg()` の結果はキャッシュされ、PNG / SVG の書き出しにそのまま使うため、見た目の演出の要素を SVG に足すと書き出しに混ざる（`DD-STAGE-012`）。
- **`StageHost` 契約経由の統合**: 本体側の状態参照・パレット取得・モード／外観／ビューモード切替・モーダル操作はすべて `StageHost`（`src/ts/stage/contract.ts`、`ui/stage-host.ts`）を通す。`src/ts/stage/` から `window.state` 等の内部グローバルを参照したり、ヘッダーのボタンへ `.click()` を送ったりしない（`ARC-STAGE-010`, `DD-STAGE-015`）。読み込みは必ず `ui/stage-host.ts`（`ensureStageLoaded()`）を通す。
- **座標系**: 線の座標と光の大きさは図の座標系（viewBox）。画面の大きさへの変換は `flow.matrix` に任せる。`Canvas` の画素で計算しない。
- **図の中身の前提**: 線とノードは Mermaid の出力のクラス（`.flowchart-link`、`.transition`、`.messageLine0/1`、`g.node`）から探す。Mermaid の版を上げるときは `TC-STAGE-010`〜`011` で確かめる。
- **確認用の口**: `LucivoStage.seekLights()`、`lightPlans()`、`showState()` はテストとゲラの撮影で使う（`tests/e2e.cjs`）。`showState()` の `overview`・`selected`・`pointer`・`curtain`・`autoLooped` は俯瞰・ポインター・幕間・ループ待機のテスト（`TC-STAGE-035`, `040`〜`042`）が使う。名前を変えるときはテストも直す。
- **俯瞰の縮小と負のマージン**: 俯瞰の縮小図は、`style.css` の `transform: scale(var(--ov-s))` と、右・下の負のマージン（`100vw × (s − 1)`）の組で升目に収まる。どちらか一方だけを変えると、升目と縮小図がずれる。`--ov-s` は `layoutOverview()` が書く（`DD-STAGE-051`）。
- **俯瞰から戻るときのトランジション**: スラブは `transform` のトランジションを持つため、発表中のシーン（`.is-scene`）では `transition: none` にしている。外すと、俯瞰から戻った後にもう一度拡大する動きが出る。
- **ポインターの処理でレイアウトを読まない**: `paintPointer()` に `getBoundingClientRect()` などを足すと、マウスの動きのたびにレイアウトの計算が起き、`TC-STAGE-041` が不合格になる（`DD-STAGE-056`）。
- **色の二重管理**: 図の光の色（`LIGHT_COLORS`）と手順の光の色（`style.css` の `--vs-glow`）は、デザイン仕様（`DTP-LIGHT-020`）を正として、両方を合わせて直す。
- **発表中の拡大**: `html.is-stage-show` の `font-size` で誌面全体を拡大する。ここに `px` で書いた寸法は拡大されない（`DD-STAGE-042`）。
