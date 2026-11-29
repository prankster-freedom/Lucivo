---
title: Lucivo 実装ドキュメント tests/e2e.cjs
description: tests/e2e.cjs の依存関係と、コードからは読み取りにくい実装上の注意点。
tags: ["Lucivo", "実装", "テスト", "Playwright"]
---

# tests/e2e.cjs

ソース: [tests/e2e.cjs](../../../tests/e2e.cjs)／TC との対応: [doc/4.test_spec/](../../4.test_spec/README.md)（コード中のコメントに TC の ID を書いている）

リポジトリの `package.json` が `"type": "module"` のため、CommonJS の拡張子 `.cjs` にしている。

## 依存関係

```mermaid
flowchart TD
  subgraph Dependencies
    pw["playwright（リポジトリ直下の node_modules、Chromium）"]
    app["dist/index.html / js/app.js（file:// で開く。npm test の pretest が作る。Web 版のテストは public/ をサーバーで配る）"]
    sample["samples/notation_sample.md"]
  end
  e2e["tests/e2e.cjs"]
  pw --> e2e
  app --> e2e
  sample --> e2e
  subgraph Consumers
    out["work/test/results.json, work/test/shots/"]
  end
  e2e --> out
```

## 変更するときの注意

- **`samples/notation_sample.md` への依存**: 図の並び（1 つ目がフローチャート）、数式・フロントマター・大きな図の内容や個数を前提にした判定がある。`samples/notation_sample.md` を変えたら、テストの判定とテスト仕様も見直す。
- **ページ内で実行する関数**: `inspect*` の関数は `page.evaluate` でページ内で実行する。Node.js の変数は参照できないため、必要な値は引数で渡す。
- **アプリのグローバルへの依存**: `state`、`renderApp`、`lastLoadedMarkdown`、`followedKey`（追従の鍵）、`#telemetry-status` の文言、`LucivoStage` を直接参照している（[workspace.md](../../3.sw_design_notes/features/workspace.md) と [stage.md](../../3.sw_design_notes/features/stage.md) の「実装上の注意」）。
- **`samples/visual-sample.md` への依存**: `TC-LIGHT-*`、`TC-SHOW-*` は、章の番号と図の並び（9 章のフローチャートが 1 つ目、シーケンス図が 4 つ目）を前提にしている。`TC-VTPL-014` は全スラブの雛形の並び（16 章が用語集、17 章がコールアウト）を、`TC-DIAG-023` は 13・14 章の見出しを照合する。発表のシーン数は定数 `SHOWCASE_SCENES`（表紙＋前書き＋章の数）1 か所で持つため、章を増減したらこの定数を直す。
- **印刷の確認**: `page.pdf()` は印刷の CSS で出力する。ただし `page.emulateMedia({ media: 'screen' })` を明示した後は画面の CSS で出力されるため、印刷の CSS を調べた後は `media: null` に戻してから PDF を作る（`TC-VTPL-022`）。ページ数と用紙の向きは `inspectPdf()` で PDF の文字列から読む。
- **スクロールの確認**: 編集位置への追従（`TC-DIAG-022`, `023`）は、動きを減らす設定（`reducedMotion: 'reduce'`）で開き、スクロールを即座に終えてから位置を調べる。スムーズスクロールのままでは、長い距離で 1.5 秒ほどかかり、途中の位置を読む。
- **スタイルの選択**: スタイルバーは Visualモードのときだけ表示されるため、テストでスタイルを選ぶときは `selectVisualStyle()`（先に Visualモードにしてからスタイルのボタンを押す）を使う。高速モードのままスタイルのボタンを押すと、要素が見えず `page.click` が待ち続ける。高速モードからモードとスタイルを同時に切り替える操作は、キーボードの `1`〜`4` で確かめる（`TC-DIAG-002`、`TC-DIAG-024`）。
- **色の明るさ**: ページの中では色の文字列だけを集め、明るさはテスト側の `luminance()` で計算する。関数をページへ文字列で渡して `eval` する書き方はしない。
- **後片付けの確認**: 構文エラーの図（`TC-DIAG-025`）は、プレビューの表示だけでなく、`body` の直下に Mermaid の一時的な要素が残らないことまで確かめる。表示の結果だけを見ると、ページのほかの場所に残るものを見逃す。
- **光の確認**: 時刻で変わる光は `LucivoStage.seekLights()` で止めてから調べる。止めずに撮影すると、画像が実行のたびに変わる。
- **出力の上書き**: 実行すると `work/test/` を上書きする。前回の出力を残す場合は、実行前に別のフォルダへ移す（test スキル）。
- **部分実行と結果の差分更新**: 引数にテスト関数名または TC ID（例: `node tests/e2e.cjs TC-SHOW-011`、`node tests/e2e.cjs testCoverAndTables`）を渡すと、該当するテスト関数だけを実行し、既存の `work/test/results.json` の該当 TC 分だけを上書き更新する。各スイートには、止まったスイートを打ち切るためのタイムアウト（既定 90 秒）を設けている。所要時間が既定に近いスイートは、`SUITES` の `timeoutMs` で個別に延ばす（`testDiagramRendering` は 10 モード × 全図のスクリーンショットで、直列でローカル約 90 秒、並列では約 135〜210 秒かかるため 360 秒）。スイートを増やす・重くするときは、所要時間を測り、既定の半分を超えるなら `timeoutMs` を設定する（`testVisualTemplates` はローカルで約 50 秒のため 150 秒、`testStageShow` は全シーンの撮影で約 80 秒のため 180 秒）。所要時間と上限は、実行のたびに `SUITE <スイート名> <秒> / <上限>` として出力する。1 つのスイートが例外・タイムアウトで止まっても残りのスイートは実行し、`RUNTIME <スイート名>` を失敗として記録する。
- **並列実行**: スイートは 1 つのブラウザの上で、同時に複数を流す。同時に流す数は環境変数 `E2E_WORKERS` で指定する（既定は CPU の数から 1 を引いた数、上限 3。`E2E_WORKERS=1` で従来どおり直列）。上限（`timeoutMs`）の長いスイートから先に始め、全体の終わりを早める。各スイートは `browser.newPage()` で別のコンテキストを使い、手元のサーバーはポート 0 で起動するため、`localStorage` やポートは衝突しない。ローカル（4 コア）の所要時間は、直列で約 744 秒、並列（workers=3）で約 480 秒。
  - **`serial: true` のスイート**: 並列の分が終わった後に 1 つずつ流す。対象は、時間を測るスイート（`testStartupAndCache`・`testPerfBudget`・`testPerfOptimizations`。他のスイートの負荷で値が乱れるため）と、アニメーションの終わりを決め打ちの待ち時間（`waitForTimeout`）で待つスイート（`testStageShow`・`testMuseumWalk`。並列で CPU が混むとアニメーションが待ち時間内に終わらず、`TC-SHOW-004`・`TC-MWLK-009` が失敗したため）。待ち方を条件待ちに直したら、後者の `serial: true` を外す（#341）。スイートを足すときに、時間を測る・決め打ちの待ち時間で動きを待つ場合は `serial: true` を付ける
  - **記録の順番**: 記録（`record()`）には、`AsyncLocalStorage` で実行中のスイート名を付ける。`results.json` は、スイートの登録順に並べ直して書き出す（並列では記録の順番が実行のたびに変わるため）。コンソールの `PASS`・`FAIL` の行は、末尾にスイート名を `[testXxx]` の形で付ける
  - **所要時間の上限**: 並列では各スイートが遅くなる。`testDiagramRendering` は並列で約 135〜210 秒かかるため上限を 360 秒に、`testCoverAndTables` は直列で約 44 秒、CI の並列で約 73 秒かかるため上限を 150 秒にしている
