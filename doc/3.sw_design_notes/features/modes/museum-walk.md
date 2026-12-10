---
title: Lucivo 詳細設計 発表モード museum-walk
description: 発表モード「ミュージアム・ウォーク」（FR-PRESENTMODE-001）の詳細設計。
tags: ["Lucivo", "詳細設計", "発表モード", "museum-walk"]
---

# 詳細設計: ミュージアム・ウォーク（`museum-walk`）

要求: [museum-walk.md](../../../1.SRS/features/modes/museum-walk.md)（`FR-PRESENTMODE-001`、#63）／デザイン仕様: [museum-walk.md](../../../0.DTP/features/modes/museum-walk.md)（`DTP-MWLK-010`〜`070`）／ソース: `src/ts/modes/museum-walk/`／目次とドメインの責務: [README.md](README.md)

発表モードの登録・host の設計は [2.ARCHITECTURE.md](../../../2.ARCHITECTURE.md) 5.8（`ARC-PRESENTMODE-001`〜`011`）による。この設計は、モード固有の部分だけを書く。

## 部品の分け方

```plantuml
@startuml
skinparam componentStyle rectangle
package "src/ts/modes/museum-walk" {
  [index.ts\n始める・終える・登録] as Index
  [outline.ts\n文書の読み取り] as Outline
  [layout.ts\n空間の割り付け] as Layout
  [camera.ts\nカメラワーク] as Camera
  [world.ts\n組み立てと毎フレームの更新] as World
  [input.ts\n入力] as Input
  [figure.ts\n図の画像化] as Figure
}
[host（本体）] as Host
Index --> Host : showVisualCanvas / restoreView\nappearance / setLights / toast
Index --> Outline : Visualモードの DOM
Outline --> Figure : 図の SVG
Index --> Layout : 文書の構造
Layout --> World : 割り付け（純粋なデータ）
Index --> Input
Input --> World : 歩く・見回す
Camera --> World : 向き・立つ位置
@enduml
```

| ID                 | 項目             | 設計 |
| :----------------- | :--------------- | :--- |
| DD-PRESENTMODE-010 | 部品と入口       | 登録表（`src/ts/modes/modes.json`）の行（`stage: "web"`）から、`src/ts/modes/museum-walk/index.ts` を `js/modes/museum-walk.js`、`style.css` を `css/modes/museum-walk.css` にビルドする。フォルダの中は、上の図の 7 つのファイルに分ける。`index.ts` 以外は、DOM を読み取る `outline.ts`・`figure.ts` と、DOM を作る `world.ts`・`input.ts` を除いて、DOM に触らない純粋な処理にする（`layout.ts`・`camera.ts`）。モードは本体のモジュールを `import` せず、`host` だけを使う（`ARC-PRESENTMODE-006`） |
| DD-PRESENTMODE-011 | 始める・終える   | 始めるときは、`host.isDocumentEmpty()` が真なら `host.toast()` で知らせて何もしない。偽なら `host.showVisualCanvas()` で今の表示（外観を含む）を覚えて Visualモードの Canvas 表示に切り替え、図の描画を待つ。開始外観は `localStorage`（`lucivo-museum-walk-appearance`、未保存時は `'dark'`）から決め、本体の外観と異なるときは `host.setAppearance()` で図を対象外観へ描き直してから文書の構造を読み取る（DD-PRESENTMODE-012）。`<body>` の直下に全画面の重ね（`#museum-walk`）を作って空間を組み立てる。歩いている間は `host.setLights(false)` で図の光を止める（重ねの下の Visualモードは見えないため）。全画面表示を求める（断られても続ける）。終えるときは、毎フレームの更新と入力の受け付けを止め、重ねを消し、図の画像の URL を解放し、全画面表示を戻してから、`host.restoreView()` で覚えた表示（外観・光の有無・スクロールの位置を含む）に戻す。`Esc` と、右上の終了ボタン（スマホには `Esc` がないため）で終える |
| DD-PRESENTMODE-012 | 文書の読み取り   | Visualモードの DOM を読むだけで、書き換えない。表紙（`.exhibition-hero`）の題名（`.vs-cover-title`）と概要（`.vs-cover-deck`）を表紙の門に、章（`.exhibition-slab`）の `h2` の題名（番号の札を除いた文字）を章の門にする。`h2` のない章（最初の `h2` より前の部分）は、表紙の門の後ろの導入にする。章の中は、次の要素を文書の順に取り出す: `h3`〜`h6`（小見出し）、`p`（本文。題名のある画像の段落は作品。DD-PRESENTMODE-023）、`li`・`dl` の行（箇条書き）、`blockquote`・`.md-alert`（引用）、`[data-stage-index]`（図）、`table`・`pre`（表・コード）。取り出した要素の中にある要素は、重ねて取り出さない（例: `li` の中の `p`）。フロントマター（`.front-matter`）と章の操作（`.slab-actions`）は読まない。中身は `cloneNode` で複製し、`id` 属性・ボタン・飾り（`.vs-card-ornament` など）を消してから使う |
| DD-PRESENTMODE-013 | 空間の割り付け   | `layout.ts` が、文書の構造を、奥行き（z）に沿った割り付けに変える。入力は文字の量の代わりに、各パーツの実際の高さ（組み立てたパーツの `offsetHeight` を測った値）を受け取る。`<img>` を含むパーツは、割り付け前に `preloadPartImages()` で読み込み・`decode()`（上限 3 秒）を待って内在サイズ（`width` / `height`）を確定させてから `offsetHeight` を測り、未指定画像が高さ 0 と見積もられて列の下端を越えるのを防ぐ（読み込み失敗時は取得済みサイズのまま扱う。#385）。出力は、断面の区間（通路・広間・小部屋、各区間の基準高さ `elev` を含む）、門、立体図、壁のパーツ（左右・z・y・幅）、突き当たりの位置である。区間が複数あるときは、入口 `0` から中盤にかけて下り後半に少し上へ戻る谷型の起伏を `assignElevations()` で割り当て、スロープ区間を線形補間する `elevationAt(plan, z)` を提供する（#306）。規則は下の「割り付けの規則」による。寸法と間隔は、ファイルの先頭の表（`LAYOUT`）にまとめる |
| DD-PRESENTMODE-014 | カメラワーク     | `camera.ts` に、値の表（`CAMERA_SPEC`）、場所ごとの指示（`cues()`）、組み合わせ方（`direct()`）の 3 つだけを置く。演出を見直すときは、この 3 つだけを直す。`cues()` は、割り付け（門・区間・突き当たりの位置）から、場所ごとの効き具合（0〜1）と、向き・立つ位置・見上げる角度を返す。`direct()` は、歩く速さから「歩いている間は先を見て、止まると壁を向く」基本の向きを決め、その上に `cues()` を重ね、縦長の画面の補正（`DTP-MWLK-060`）と近寄り（`zoom`: 横位置の壁側シフト・視野 `fov` 補正・移動中の上下の揺れ `zoomBob` / `zoomBobSpeed`）を上乗せし、場所ごとの半幅上限でクランプしたうえで指数の追従で滑らかに近づける。また現在位置 `z` の床高さ `elevationAt(plan, cam.z)` へカメラ基準高さ `cam.y` を `elevEase` で滑らかに追従させる（#306）。前進・後退の上下の揺れ（`bob` / `bobStep`）と近寄りの揺れ（`zoomBob` / `zoomBobSpeed`）、および前進・後退のホイール係数（`wheelSpeed`）と近寄りホイール刻み（`zoomWheelStep`）はそれぞれ独立したキーとして `CAMERA_SPEC` に持たせる（#275, #293, #294, #295）。見回しは、`direct()` が基本の向き（`cues()` を重ねた後）`yaw` に対し、見回した分 `cam.userYaw` を `[-lookLimit - yaw, lookLimit - yaw]` に収めてから足す。これで、基本の向きによらず最終の向きが左右対称に `±lookLimit` 度に収まり、範囲の外へ見回した分が溜まらない（#434）。スロープ（#435）: `cues()` は、割り付けのスロープの範囲（`rampSpans()`、`layout.ts`）ごとに、進む向き（`vel` の符号）で入る端と出る端を決め、入る端の `rampLead` 手前から出る端の `rampAfter` 先までを効き具合とし、歩く速さ（`vel` の絶対値 ÷ `walkSpeed`。1 が上限）を掛けて、見上げる角度 `-rampPitchFwd`（前進）・`-rampPitchBack`（後退）を返す。広間の指示より後に置き、重なるときはこちらを優先する。この指示が効いている間は、上下の向きを `rampEase` で追わせる（指示の `pitchEase`。他の指示では `ease`）。動きを減らす設定では、`REDUCED_MOTION` で 2 つの角度を 0 にする |
| DD-PRESENTMODE-015 | 組み立てと更新   | `world.ts` が、割り付けから DOM を作り、毎フレーム更新する。壁・床・天井・スロープ（`.mw-ramp`）・蹴上げ（`.mw-riser`）は、子要素と疑似要素を持たない 1 枚の要素にし、大きさ・`transform`・背景は作るときに 1 度だけ設定する。各区間の床・壁・天井・門・立体図・壁パーツは区間の基準高さ `elev` だけ上下にずらして配置し、高さが変わる境目には蹴上げ板とスロープ板を置く（#306）。毎フレーム書き換えるのは、世界全体の `transform`（`cam.y + cam.bob` を合成）、各要素の `opacity`（霞みは 40 段階に量子化）と `display`、近づくと現れるパーツの `transform` だけで、値が変わったときだけ書く（`DTP-MWLK-070`）。画面の外とカメラの後ろの要素は `display: none` で外す。ただし壁・床・天井のタイルは、横を向いている間（向きの絶対値が 30〜90 度で 0 から 1 へ）だけ、立つ位置より後ろ `BACK_REACH`（1400px）までを描く。真横を向くと、片側の視野の分だけ後ろの面が画面に入るため（#434）。壁のパーツは、手前の端（`z`）から奥へ幅の分だけ広がる。通り過ぎたパーツは、奥の端を過ぎてから `PASS_FADE`（340px）かけて薄くし、横を向いている間は同じ `BACK_REACH` の分だけ遅らせる。真横に立つパーツが、見回した先で薄れないようにするため（#434）。壁の文字のパーツは、2 倍の大きさで組み、`transform` の末尾の `scale(0.5)` で置く（`DTP-MWLK-030`）。壁の小見出し（`.mw-h3` と影 `.mw-h3shadow`）は双方に `line-break: strict; word-break: auto-phrase; text-wrap: balance;` を指定して文節位置と行長の揃った折り返しを保つ（#389）。門の題名は、門の幅に 2 行以内で収まるまで文字を小さくする（204px から 72px まで）。表紙の概要文（`.mw-sub`）は、門の内側の幅の 82% までに収め、3 行を超える分は省略する（`DTP-MWLK-040`、#386）。広間の額縁の中の図は、枠の上端から 104px 下（`STAND.padTop`）に置き、札（`EXHIBIT nn`）と重ねない（`DTP-MWLK-050`、#388）。また手前に浮く接続線層（`dzLines = 70`）とノード層（`dzNodes = 210`）は、広間入口の基準鑑賞距離（`STAND.refDist = 700px`）における透視拡大を打ち消す係数 `m = (refDist - dz) / refDist` で視点中心（`elev`）基準に座標・倍率を縮小配置し（`buildWorld()` および `updateStandAppearance()` の双方に適用）、縦横比にかかわらず額縁内に収める（#387）。画像の作品の額縁は DD-PRESENTMODE-023 による |
| DD-PRESENTMODE-016 | 図の画像化       | `figure.ts` が、図の SVG を `XMLSerializer` で文字列にし、Blob の URL を作って `<img>` で置く。画像の中の SVG は別の文書になるため、元の図と id が重複せず、矢じりやグラデーションの参照が崩れない。流れ図など、ノード（`.nodes`）と線（`.edgePaths`）の層を持つ図は、片方を隠す `<style>` を差し込んだ 2 枚の画像にし、線の層の手前にノードの層を立てる（`DTP-MWLK-050`）。層を持たない図は 1 枚にする。画像は 2 倍の大きさで置いて `scale(0.5)` で縮める。`T` キーで外観を切り替えたときは、選んだ外観を `localStorage` に保存し、`host.setAppearance()` で本体の図を新しい外観で再描画し、外観ごとの画像を取り直して図板（`.mw-fig-frame.is-dark` / `.is-light`）と `<img>` を同期更新する（一度作った画像は外観ごとに保持し、`exit()` で解放する） |
| DD-PRESENTMODE-017 | 入力             | `input.ts` が、ホイール・キー・ポインターを重ねの上で受ける。キーは `document` の捕捉の段階で受け、扱ったキーは本体のショートカットに渡さない。前へ: `↑` `→` `W` `Space` `PageDown` `Enter`、後ろへ: `↓` `←` `S` `PageUp` `Backspace`。押している間は一定の速さで歩き、220ms より短い 1 回押しは歩幅（`stride`）だけ進む。通常ホイールは `CAMERA_SPEC.wheelSpeed` を係数として上回し（`deltaY < 0`）で前へ、下回し（`deltaY > 0`）で後ろへ進み、`Ctrl`＋ホイールのズームイン・アウト（`CAMERA_SPEC.zoomWheelStep`、上回しで近寄る・下回しで離れる）と向きをそろえる（#305, #295）。上下のスワイプで歩き、ドラッグで見回す（見回した向きは、立ち止まって指を離した後もそのまま残る）。見回す量は、マウスは `CAMERA_SPEC.lookMouse`、指（`pointerType` が `mouse` 以外）は `CAMERA_SPEC.lookTouch` を、横の移動量（px）に掛けた角度とする（#434）。指の上下のスワイプで歩く距離は、縦の移動量（px）に `CAMERA_SPEC.swipeWalk` を掛けた値とする。近寄る・離れる・戻る: `Ctrl`＋ホイール、`+`（`=`）・`-`・`0`（`Ctrl` / `Meta` 併用も捕捉してブラウザ標準ズームを上書きする）。ピンチ（#437）: 置かれている指（`pointerType` が `mouse` 以外）を `pointerId` ごとに持ち、2 本になったら 1 本目のドラッグを終えて歩行の滑り（`vel`）を 0 にし、ピンチを始めたときの指の間隔と近寄り目標を基準にする。近寄り目標は、基準 ＋ log2（今の間隔 ÷ 基準の間隔）× `CAMERA_SPEC.zoomPinch` を `zoomMin`〜`zoomMax` に収めた値とする（間隔の比に比例させ、指の動きに連続して追う）。指を離しても近寄り目標は戻さない。ピンチのあとに残った指は、離して置き直すまで見回し・歩行に使わない（向きと位置を飛ばさない）。ドラッグは、始めた指（`pointerId`）の動きだけを見る。歩き出し（歩行キー・通常ホイール・スワイプ）で近寄り目標を自動で 0 に戻す。`G` 視線の自動、`T` 外観、`R`・`Home` 入口へ、`Esc` 終了。始めるときに、エディタなどのフォーカスを外す |
| DD-PRESENTMODE-018 | 動きを減らす設定 | `prefers-reduced-motion: reduce` のときは、止まるときの滑りを短くし（`friction` を 6 に）、1 回押しの歩幅を短くし、歩行・近寄りの上下の揺れを 0 にして近寄りと段差追従（`elevEase`）を即座に切り替え、スロープで足元へ向けず（`rampPitchFwd`・`rampPitchBack` を 0 に。#435）、門を通り抜けるときの光と、パーツが壁から滑り出す動きをなくす（現れるのは不透明度だけにする） |
| DD-PRESENTMODE-019 | 調整のパネル     | URL に `museum-tune` を含めて開いたときだけ、`C` キーでカメラワークの値を動かすパネルを出す。パネルは `CAMERA_SPEC` から作り（近寄りと上下の動き・高さ追従の項目を含む）、決めた値を JSON に書き出せる。書き出した値は `camera.ts` の表へ写す |
| DD-PRESENTMODE-020 | テストの入口     | `info()` は `active`・カメラの位置（`z`, `x`, `y`, `yaw`, `pitch`, `vel`, `zoom`, `zoomTarget`, `fov`, `bob`）・入口と突き当たりの位置・外観・視線の自動の入切・門（位置と題名）・区間（種類・範囲・基準高さ `elev`）・スロープの範囲（`ramps`: 手前の端 `near`・奥の端 `far`）・立体図とパーツの数を返す。テストと確認用に、`walkTo(z)`（その位置へ移り、向きと立つ位置・高さを落ち着き先まで進める）を登録する |
| DD-PRESENTMODE-021 | 描画の軽さ       | 段階（`LightLevel` 1〜4）ごとに、霞みの始まり `fog0`・真っ暗になる距離 `fog1`・床と天井の届く距離 `flat`・壁・床・天井のタイル 1 枚の長さ `tile`（最も軽い段階 4 だけ、切り取る範囲を細かくするため 500px。他は 1000px）・広間の作品を止めた絵にするか `still`（段階 3・4 で真、DD-PRESENTMODE-023） を、`world.ts` の表（`RENDER_LEVELS`）に持つ。段階は、`index.ts` の `resolveLight()` が、URL の `museum-light=<1〜4>`（`museum-mem` は段階 3 の別名）→ 保存した段階（`localStorage` の `lucivo-museum-walk-light`）→ 端末の既定（PC は 1、`pointer: coarse` かつ短辺 768px 以下は 3）の順に決める。範囲外・不正な値は、次の決め方へ進む。`buildWorld()` が段階の値を受け取り、毎フレームの更新（`updateWorld()`）で、壁・文字・門は `fog1` を、床・天井のタイル（`Tile.flat`）は `flat` を、外す距離にする。床・天井は、`fog1 / flat` 倍に縮めた霞みで、`flat` の距離で真っ暗にする（切れ目を見せない）。`info()` は `lightness`（段階）と `render`（`fog0`・`fog1`・`flat`）を返す（`DTP-MWLK-070`、#426） |
| DD-PRESENTMODE-022 | 描画の軽さの設定 | 「その他（アプリ設定）」の画面（`#settings-modal`）に、節 `#setting-museum-light-section` と、プルダウン `#setting-museum-light`（値は `auto`・`1`〜`4`）を置く。処理は `src/ts/ui/museum-light-setting.ts`（本体側）にあり、`app.ts` が起動時に `setupMuseumLightSetting()` を呼ぶ。選んだ値は `localStorage` の `lucivo-museum-walk-light`（`DD-PRESENTMODE-021` と同じ保存先）に書き、`auto` は保存を消す。保存できない環境では、保存を省略する。変更したときは、選んだ段階の名前をトーストで知らせる。ミュージアム・ウォークは、始めるたびに、保存した値を読んで段階を決める（`resolveLight()`）ため、変更は、次の開始から効く。発表モードは本体のコードを読み込まない（`ARC-PRESENTMODE-006`）ため、本体が書き、モードが読む形で受け渡す。節は、ミュージアム・ウォークのない版（スタンドアロン版）では、`isPresentModeAvailable('museum-walk')` が偽のため、`hidden` のままにする。文言は日英（`settings.museumLight*`）。選択の見た目は、専用のクラス `.settings-select`（`tailwind.css` は使うクラスだけを生成するため、`components.css` に書く） |
| DD-PRESENTMODE-023 | 画像の作品の広間 | `outline.ts` の `readWork()` が、`p` の中の画像が 1 枚だけで、その画像に題名（`title` 属性。Markdown の `![代替](URL "題名")`）と `src` があり、画像（文字のないリンクなどの包みを含む）より前に文字がない段落を、作品（`Work`: `src`・`title`・`alt`）として `Outline.works` に足し、ブロック `{ kind: 'work', html: <img> の HTML, work: 添字 }` にする。ページ割りで分けた段落の続き（`data-pf-split`）は作品にしない。同じ段落で画像の後ろに続く中身（`<br>` と空白を除く）は、続けて本文のブロックにする。`layout.ts` は、作品を図と同じ広間（長さ・前後の通路・区間の扱いは図と同じ）にし、`StandPlan` に `work`（添字）を持たせる。札は図と通し番号の `EXHIBIT nn`、説明の文は作品の題名。作品の画像は、`preloadPartImages()`（DD-PRESENTMODE-013）で壁のパーツの画像と一緒に読み込んで内在の大きさを測り、`index.ts` が `WorkImage`（`src`・`alt`・`width`・`height`。読み込めなかったときは仮に 1200×800）にして `buildWorld()` に渡す。`world.ts` は、図の額縁（`.mw-fig-frame`）にクラス `.mw-work` を足した 1 枚の要素に、元の `src` の `<img class="mw-work-img">`（枠の上端から `STAND.padTop`、幅 1100px・高さ 520px に縦横比を保って収める）と題名の銘板を入れて立てる（層に分けず、`dz = 0`）。描画の軽さの段階の `still` が真（段階 3・4）のときは、`<img>` の代わりに、同じクラス・同じ位置の `<canvas class="mw-work-img">`（`stillWork()`。`role="img"`・`aria-label` に代替テキスト）を置き、画像を読み込めた時点の 1 コマを描き写して止めた絵にする。画素は `min(画面の倍率, 2)` 倍、幅は最大 `STILL_MAX_PX`（1200）に抑え、描き終えたら `data-drawn="1"` を付ける。画像は元の URL のまま使い、Blob の URL を作らない（動く画像の動きを保つため。解放も要らない）。`T` で外観を切り替えたときは、額縁のクラス（`is-dark` / `is-light`）だけを替える（`updateStandAppearance()` は、図の番号 `-1` の立体図の画像を取り替えない）。`info().exhibits` に、立てたものの種類（`figure` / `work`）・位置・札・説明の文を返す（`DTP-MWLK-050`、`DTP-MWLK-070`、#390） |

## 割り付けの規則（DD-PRESENTMODE-013）

進む向きは -z で、入口は `z = -300`。壁のパーツは、左の壁に置く（止まると左の壁を向くため）。右の壁には、章ごとに番号と題名の札（種類 `number`）だけを置く。

| 文書の要素                   | 空間                                                                              |
| :--------------------------- | :-------------------------------------------------------------------------------- |
| 題名と概要（表紙）           | 入口から 1000px 先の表紙の門。題名がないときは `MUSEUM WALK` を題名にする         |
| `h2`（章）                   | 前のパーツの奥の端から 700px 先に門。門を通り抜けた 640px 先から、章のパーツを置く。右の壁の門から 900px 先に章の札 |
| `h3`〜`h6`                   | 新しい列を始め、列の一番上（`y = -380`）に置く。後ろに影（`h3shadow`）を重ねる    |
| `p`・表・コード              | 今の列の下に積む。列の下端（`y = 300`）を越えるときは、220px 先に新しい列を始める |
| 画像だけの段落（図。題名のない画像） | 幅 1000px で、今の列に積む（`img` は幅 100%）。図の上端を覚える（#423）           |
| 図のすぐ後ろの短い段落（160 字以内） | 図の列の隣（奥へ 100px）に新しい列を開き、図の上端から 60px 下げて、小さな文字（`is-small`、幅 600px）で置く。続く段落も、その列に積む。160 字を越える段落と、図の後ろに続かない段落は、ふつうの本文 |
| 箇条書き（同じリストの項目） | 1 項目ずつ 280px 先へずらし、前の項目の下に置く（階段状）。下端を越えるときは、新しい列の上から続ける |
| 図                           | 通路を 200px 置いてから、長さ 1800px の広間を開き、真ん中に立体図を立てる。図は、幅 1100px・高さ 520px に収まるよう縮め、枠の下端を目の高さの 180px 下に置く（図の前で止まっても、枠の上端が画面に収まる）。広間の壁にはパーツを置かない。説明の文は、図の前の最も近い小見出し、なければ章の題名 |
| 題名のある画像の段落（作品） | 図と同じく、広間を開き、真ん中に額装した作品を立てる（DD-PRESENTMODE-023）。説明の文は作品の題名。同じ段落で画像の後ろに続く文字は、広間の後ろ（通路を 300px 置いてから）の新しい列に、ふつうの本文として積む |
| `blockquote`・コールアウト   | 通路を 300px 置いてから、小部屋を開き、入って 300px の左の壁に引用の銘板を置く。小部屋の長さは、銘板の幅に 520px を足した長さ（後ろ 220px の余白を含む）。銘板の高さが 380px を越えるときは、文字を小さくし（`is-small`）、それでも越えるときだけ幅を 760px まで広げる（止め位置・向き `alcoveYaw: 68°` で長い引用も画面内に収める） |
| 最後                         | 最後のパーツの奥の端から 900px 先に突き当たりの壁                                 |

- 区間は、奥行きの順に途切れなく並べ、広間と小部屋の間は通路で埋める。パーツの列・門・立体図は、どれも 1 つの区間の中に収める（区間の境目をまたがない）。断面が変わる境目には、袖の壁と垂れ壁を置く（`DTP-MWLK-020`）。
- 区間ごとの色（`--tint`）は、手前にある門の数で決め、5 色を順に使う（`DTP-MWLK-010`）。

## 背景と採らなかった案

- **背景（DD-PRESENTMODE-011・012）**: 図の配色と組版（KaTeX の数式など）は Visualモードで描いたものを使うため、`host.showVisualCanvas()` で Visualモードに切り替えてから読む。Visualモードの DOM は、雛形（`DD-VISUAL-013` 以降）で要素を入れ物に包み直すが、`h3`・`p`・`li` などの要素そのものは残る。そのため、要素の種類で取り出せば、雛形の違いに左右されない。
- **背景（DD-PRESENTMODE-012）**: 複製した中身の `id` を消すのは、見出しの `id` が元の文書と重複し、目次やリンクの飛び先が二重になるため。
- **背景（DD-PRESENTMODE-013）**: パーツの高さを、文字数から見積もらずに測るのは、数式・画像・入れ子の箇条書きなど、文字数では高さが決まらない中身があるため。割り付けを純粋な処理にしたのは、門・広間・小部屋の規則を変えるときに、組み立てや毎フレームの更新に触れずに済ませるため。
- **背景（DD-PRESENTMODE-014）**: 視線の動かし方は、作り込みで見直しが多く入る。空間の組み立てや入力と切り離し、値の表と場所ごとの指示を宣言的に持つことで、見直す場所を 1 つのファイルに閉じる。
- **背景（DD-PRESENTMODE-016）**: 図を `<img>` にするのは、PNG の書き出しと同じ方法で、図の SVG がそれだけで描けることを確かめているため。
- **背景（DD-PRESENTMODE-023）**: 作品を見分けるのに、画像の題名を使うのは、CommonMark の標準の書き方で、独自の記法を足さずに、著者が主役の作品だけを選べるため（大きさや代替テキストで見分けない理由は `DTP-MWLK-050`）。作品の画像を、図のように Blob の URL の SVG に作り直さず、元の `src` のまま置くのは、画像の中の動き（SVG の CSS アニメーション、アニメーション WebP など）をそのまま見せるためと、写真など SVG でない画像もあるため。画像の後ろの文字を広間の先へ回すのは、広間の壁にはパーツを置かない規則（DD-PRESENTMODE-013）を保ちつつ、著者が画像と解説を 1 つの段落に書いた文書（配色ミュージアムのサンプル）を、書き換えずに展示できるようにするため。
- **背景（DD-PRESENTMODE-017）**: 発表用のリモコンは `→` `PageDown` を送る。リモコンの 1 回押しで歩幅だけ進むようにして、展示の場でリモコンでも歩けるようにする（発表の用途は前提にしないが、操作は妨げない）。
- 採らなかった案:
  - 図の SVG を複製し、`id` に接頭辞を付けて置き換える案: Mermaid の `<style>` が `#<id>` で書かれているため、属性と文字列の両方を置き換える必要があり、置き換え漏れで配色が崩れやすい。
  - Visualモードの章を、複製せずにそのまま 3D 空間へ配置してカメラを動かす案: 章の中のパーツを、壁ごとに別々の奥行きへ置けない。終えるときに組版を戻す手間も大きい。
  - Markdown を、モードの中で解析し直す案: Markdown の解析器を、モードの部品にも同梱することになり、読み込みが重くなる。数式と図の描画も、やり直しになる。
  - カメラワークの調整パネルを、いつでも `C` キーで出す案: 利用者に、開発者向けの画面を見せることになる。
  - 試作の `E`（近づくと現れる）・`P`（奥行き）の入切: 試作で演出を比べるためのもので、利用者には要らない。

## 実装の部品と注意

ソース: [src/ts/modes/museum-walk/](../../../../src/ts/modes/museum-walk/)／生成物: `public/js/modes/museum-walk.js`・`public/css/modes/museum-walk.css`（コミットしない）／設計: `DD-PRESENTMODE-010`〜`023`／目次: [README.md](README.md)

発表のドロップダウンで「ミュージアム・ウォーク」を選んだときだけ読み込む部品（登録表の `stage: "web"`）。読み込まれたときに `LucivoModes.register('museum-walk', { enter, exit, info, walkTo })` で自分を登録する。`walkTo` はテストと確認用。

| ファイル    | 役割                                                                                          | DOM      |
| :---------- | :-------------------------------------------------------------------------------------------- | :------- |
| `index.ts`  | 始める・終える（`enter`・`exit`）、毎フレームの更新の呼び出し、終了ボタン、調整のパネル、登録 | 作る     |
| `outline.ts` | Visualモードの DOM から、表紙・章・ブロック（小見出し・本文・箇条書き・表・引用・図・作品）を読み取る | 読むだけ |
| `layout.ts` | 文書の構造を、奥行きに沿った割り付け（区間・門・立体図・パーツ）に変える。寸法の表 `LAYOUT`   | 触らない |
| `camera.ts` | カメラワーク（`CAMERA_SPEC`・`cues()`・`direct()`）                                           | 触らない |
| `world.ts`  | 割り付けから 3D の空間を組み立て、毎フレーム更新する。パーツの高さを測る                      | 作る     |
| `input.ts`  | ホイール・キー・ポインター、歩く速さの計算（`stepWalk()`）                                    | 受けるだけ |
| `figure.ts` | 図の SVG を Blob の URL の画像にする（線とノードの 2 層に分ける）                             | 読むだけ |
| `style.css` | 空間の質感（Dark / Light）、パーツ・門・立体図・画面に固定の表示。すべて `#museum-walk` の中  | —        |

### 変更するときの注意

- **カメラワークの見直し**: `camera.ts` の 3 つ（`CAMERA_SPEC` の値、`cues()` の場所ごとの指示、`direct()` の組み合わせ方）だけを直す。値は、URL に `museum-tune` を含めて開き（例: `index.html?museum-tune`）、`C` キーのパネルで歩きながら動かせる。決めた値は「コピー」で JSON に書き出し、`CAMERA_SPEC` の初期値へ写す。
- **割り付けの見直し**: 門・広間・小部屋の間隔と、パーツの幅は `layout.ts` の `LAYOUT` にまとめている。規則を変えたら、詳細設計の「割り付けの規則」も直す。パーツの列・門・立体図は、区間の境目をまたがないように置く（壁の位置 `half` を、パーツの手前の端の区間で決めるため）。
- **歩いている間に再ペイントしない**: 壁・床・天井のタイル（`.mw-wall`・`.mw-floor`・`.mw-ceil`）に、子要素・疑似要素・CSS 変数の書き換え・`filter` を足さない。毎フレーム書くのは `opacity`・`display`・`transform` だけで、値が変わったときだけ書く（`DTP-MWLK-070`）。画面の外の要素は `visibility: hidden` ではなく `display: none` で外す。
- **文字のぼけ**: 壁の文字のパーツと立体図は、2 倍の大きさで組み、`transform` の末尾の `scale(0.5)` で置く。CSS の文字の大きさは、表示の大きさの 2 倍で書く（例: 本文は 34px 相当を `68px`）。
- **Visualモードの DOM を書き換えない**: `outline.ts` は複製（`cloneNode`）して使い、`id`・ボタン・飾りを消す。元の DOM に触ると、終えたあとの Visualモードが崩れる。
- **図の画像**: `figure.ts` が作る Blob の URL は、外観ごとに保持して `exit()` で解放する。`T` で外観を切り替えたときは、`host.setAppearance()` で図を再描画して図板（`.mw-fig-frame.is-dark` / `.is-light`）と画像を追従させる。Mermaid の図でない層の構造（`.nodes`・`.edgePaths` がない）のときは、1 枚の画像にする。
- **作品の画像**（DD-PRESENTMODE-023）: 元の `src` のまま置くため、Blob の URL を作らず、解放も要らない。額縁の中の `<img>` は `will-change: transform` で別の層にし、動く画像の描き直しを額縁・壁に広げない（`DTP-MWLK-070`）。止めた絵の `<canvas>` は描き直しがないため、別の層にしない（`style.css` の `will-change` は `img.mw-work-img` だけに付ける）。止めた絵にしたのは、実機（スマホ、段階 4）で動くままの作品がほとんど描かれなかったため（`DTP-MWLK-070` 4 の背景）。作品の見分け方（題名・1 枚だけ・前に文字がない）を変えたら、要求仕様・デザイン仕様・テスト（`TC-PRESENTMODE-120`）も合わせる。
- **本体に触れない**: 本体の中身を使わず、`enter(host)` で受け取る host だけを使う（`ARC-PRESENTMODE-006`）。外観の初期値は `localStorage`（`lucivo-museum-walk-appearance`、未保存時は `'dark'`）から決め、本体の外観と異なるときは `host.setAppearance()` で図を描き直して読み取る。終了時は `host.restoreView()` で本体の外観を元に戻す。
- **描画の軽さ（#426）**: 描画のメモリが足りない端末で、門や壁の文字が欠けるのを減らすため、同時に描く面を、4 段階で調整する。段階の値は `world.ts` の `RENDER_LEVELS`（`fog0`・`fog1`・`flat`・`tile`・`still`）にまとめ、段階は `index.ts` の `resolveLight()` が、URL の `museum-light=1`〜`4`（`museum-mem` は段階 3 の別名）→ `localStorage` の `lucivo-museum-walk-light` → 端末の既定（PC は 1、スマホは 3）の順に決める。値を変えるときは、`RENDER_LEVELS` だけを直し、デザイン仕様（`DTP-MWLK-070`）の表とテスト（`TC-PRESENTMODE-113`）も合わせる。保存する側の画面は、本体の `src/ts/ui/museum-light-setting.ts`（`DD-PRESENTMODE-022`）で、保存先の名前を、`index.ts` の `LIGHT_KEY` と、そろえておく。
- **CSS の名前**: クラスは `mw-` で始め、すべて `#museum-walk` の中に書く。本体の CSS（`.wall` などの一般的な名前）とぶつけない。
- **テスト**: `walkTo(z)` で位置を決めて確かめる。画面なしの Chromium は毎秒のコマ数が少なく、1 コマの進みに上限（0.05 秒分）があるため、キーを押し続けるテストは、短い距離を長めに押して確かめる。
