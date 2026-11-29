---
title: Lucivo 詳細設計書 旧 DD ID → 新 DD ID 移行対応表
description: 詳細設計の ID を `DD-<DOMAIN>-<nnn>` へ刷新したときの、旧 ID（DIAG・FILE・VTPL など）と新 ID の対応表。
tags: ["Lucivo", "詳細設計", "ID", "移行"]
---

# 旧 DD ID → 新 DD ID 移行対応表

旧い略号（`DIAG`・`FILE`・`VTPL`・`MD`・`FM`・`MATH`・`EDGE`・`SHOW`・`LIGHT`・`KEY`・`MWLK`・`OFF`）の ID を、ソース・テスト・文書の移行期間中に新しい ID へ引けるようにする。ソース・テスト・文書の参照を新 ID へ更新し終えたら、この表は不要になる。ID の体系は [README.md](README.md) を参照する。


| 旧 ID          | 新 ID                | ドメイン      | 題名                                                       |
| :------------- | :------------------- | :------------ | :--------------------------------------------------------- |
| `DD-DIAG-001`  | `DD-WORKSPACE-010`   | `WORKSPACE`   | 非表示側の破棄                                             |
| `DD-DIAG-002`  | `DD-WORKSPACE-011`   | `WORKSPACE`   | 描画世代                                                   |
| `DD-DIAG-003`  | `DD-WORKSPACE-012`   | `WORKSPACE`   | 書き込み先の探索範囲                                       |
| `DD-FILE-007`  | `DD-WORKSPACE-020`   | `WORKSPACE`   | ブランドロゴと Favicon（`#app-favicon`、`.brand-logo-light`、`.brand-logo-dark`） |
| `DD-FILE-050`  | `DD-WORKSPACE-021`   | `WORKSPACE`   | ウィンドウのタイトル                                       |
| `DD-FILE-084`  | `DD-WORKSPACE-030`   | `WORKSPACE`   | 版の埋め込み                                               |
| `DD-FILE-085`  | `DD-WORKSPACE-031`   | `WORKSPACE`   | 更新の確認の表示                                           |
| `DD-FILE-086`  | `DD-WORKSPACE-032`   | `WORKSPACE`   | 最新リリースの問い合わせ                                   |
| `DD-FILE-093`  | `DD-WORKSPACE-040`   | `WORKSPACE`   | URL パラメータによる表示状態の復元と同期                   |
| `DD-FILE-095`  | `DD-WORKSPACE-050`   | `WORKSPACE`   | Web 版の利用状況計測                                       |
| `DD-DIAG-060`  | `DD-WORKSPACE-060`   | `WORKSPACE`   | 見出しの元の行                                             |
| `DD-DIAG-061`  | `DD-WORKSPACE-061`   | `WORKSPACE`   | 追従の契機と間引き                                         |
| `DD-DIAG-062`  | `DD-WORKSPACE-062`   | `WORKSPACE`   | 送り先と送り直しの判定                                     |
| `DD-DIAG-065`  | `DD-WORKSPACE-063`   | `WORKSPACE`   | 逆向きの追従（プレビュー → エディタ）                      |
| `DD-DIAG-063`  | `DD-WORKSPACE-070`   | `WORKSPACE`   | Visualモードのときだけ表示                                 |
| `DD-DIAG-080`  | `DD-WORKSPACE-080`   | `WORKSPACE`   | 表示領域に近い図の優先描画                                 |
| `DD-DIAG-081`  | `DD-WORKSPACE-081`   | `WORKSPACE`   | メインスレッドへの譲歩                                     |
| `DD-DIAG-082`  | `DD-WORKSPACE-082`   | `WORKSPACE`   | 画面外ブロックの描画省略（#238）                           |
| `DD-DIAG-083`  | `DD-WORKSPACE-083`   | `WORKSPACE`   | 高速モード・Visualモードの差分再描画（#235, #251, #329）   |
| `DD-KEY-001`   | `DD-WORKSPACE-090`   | `WORKSPACE`   | 入力ガードとイベント捕捉                                   |
| `DD-KEY-002`   | `DD-WORKSPACE-091`   | `WORKSPACE`   | 章スクロール（J/K・]/[）                                   |
| `DD-KEY-003`   | `DD-WORKSPACE-092`   | `WORKSPACE`   | モード・スタイル切替                                       |
| `DD-KEY-004`   | `DD-WORKSPACE-093`   | `WORKSPACE`   | 発表開始とヘルプ                                           |
| `DD-FILE-001`  | `DD-FILEIO-010`      | `FILEIO`      | 開くボタン（`#btn-file-menu`）                             |
| `DD-FILE-002`  | `DD-FILEIO-011`      | `FILEIO`      | 開くメニュー（`#file-menu`）                               |
| `DD-FILE-003`  | `DD-FILEIO-012`      | `FILEIO`      | ファイル選択（`#file-input`）                              |
| `DD-FILE-004`  | `DD-FILEIO-013`      | `FILEIO`      | 初期案内（`EMPTY_GUIDE_HTML`）                             |
| `DD-FILE-005`  | `DD-FILEIO-014`      | `FILEIO`      | Markdown の保存（`#btn-save-markdown`）                    |
| `DD-FILE-006`  | `DD-FILEIO-015`      | `FILEIO`      | 編集の状態（`#editor-lock`、`#btn-edit-lock`、`#btn-edit-unlock`） |
| `DD-FILE-008`  | `DD-FILEIO-016`      | `FILEIO`      | ドロップの受け付けの表示（`#drop-overlay`）                |
| `DD-FILE-009`  | `DD-FILEIO-017`      | `FILEIO`      | 保存ボタンと保存メニュー（`#btn-save-menu`、`#save-menu`） |
| `DD-FILE-077`  | `DD-FILEIO-018`      | `FILEIO`      | フォルダの一覧（`#folder-pane`、`#folder-list`）と帯（`#btn-folder-show`） |
| `DD-FILE-078`  | `DD-FILEIO-019`      | `FILEIO`      | フォルダの選択（`#folder-input`）                          |
| `DD-FILE-010`  | `DD-FILEIO-020`      | `FILEIO`      | ファイルの読み込み                                         |
| `DD-FILE-015`  | `DD-FILEIO-021`      | `FILEIO`      | 同梱サンプルのワンクリック読み込み                         |
| `DD-FILE-020`  | `DD-FILEIO-022`      | `FILEIO`      | 起動時の初期表示                                           |
| `DD-FILE-030`  | `DD-FILEIO-023`      | `FILEIO`      | 保存                                                       |
| `DD-FILE-040`  | `DD-FILEIO-024`      | `FILEIO`      | 読み取り専用                                               |
| `DD-FILE-041`  | `DD-FILEIO-025`      | `FILEIO`      | 読み取り専用に戻す                                         |
| `DD-FILE-060`  | `DD-FILEIO-030`      | `FILEIO`      | ドラッグ&ドロップでの読み込み                              |
| `DD-FILE-070`  | `DD-FILEIO-040`      | `FILEIO`      | フォルダを開く                                             |
| `DD-FILE-071`  | `DD-FILEIO-041`      | `FILEIO`      | 入力欄の方式                                               |
| `DD-FILE-072`  | `DD-FILEIO-042`      | `FILEIO`      | Markdown を集める                                          |
| `DD-FILE-073`  | `DD-FILEIO-043`      | `FILEIO`      | 前回のフォルダ                                             |
| `DD-FILE-074`  | `DD-FILEIO-044`      | `FILEIO`      | 一覧の表示と隠す                                           |
| `DD-FILE-075`  | `DD-FILEIO-045`      | `FILEIO`      | 一覧からファイルを開く                                     |
| `DD-FILE-076`  | `DD-FILEIO-050`      | `FILEIO`      | 相対パスの画像                                             |
| `DD-FILE-079`  | `DD-FILEIO-051`      | `FILEIO`      | 文書の中の Markdown へのリンク                             |
| `DD-FILE-080`  | `DD-FILEIO-052`      | `FILEIO`      | 見出しへのリンク                                           |
| `DD-FILE-081`  | `DD-FILEIO-053`      | `FILEIO`      | 同梱サンプルの相対パス                                     |
| `DD-FILE-082`  | `DD-FILEIO-060`      | `FILEIO`      | 文字コードの判定と改行コード                               |
| `DD-FILE-083`  | `DD-FILEIO-061`      | `FILEIO`      | 読み込みと保存の知らせ                                     |
| `DD-FILE-087`  | `DD-FILEIO-070`      | `FILEIO`      | 公開 URL パラメータ・読み替え・ドロップ読み込み            |
| `DD-FILE-088`  | `DD-FILEIO-080`      | `FILEIO`      | 整形の部品と入口                                           |
| `DD-FILE-089`  | `DD-FILEIO-081`      | `FILEIO`      | 記法の修正と行末の空白                                     |
| `DD-FILE-090`  | `DD-FILEIO-082`      | `FILEIO`      | 表の列のそろえ                                             |
| `DD-FILE-091`  | `DD-FILEIO-083`      | `FILEIO`      | 整形する場面                                               |
| `DD-FILE-092`  | `DD-FILEIO-084`      | `FILEIO`      | 整形の設定                                                 |
| `DD-FILE-094`  | `DD-FILEIO-090`      | `FILEIO`      | ローカルファイルの外部更新検知と自動反映                   |
| `DD-FILE-096`  | `DD-FILEIO-100`      | `FILEIO`      | フォルダ内文書の横断全文検索と移動・強調                   |
| `DD-MD-001`    | `DD-MARKDOWN-010`    | `MARKDOWN`    | 適用範囲                                                   |
| `DD-MD-002`    | `DD-MARKDOWN-011`    | `MARKDOWN`    | 色                                                         |
| `DD-MD-003`    | `DD-MARKDOWN-012`    | `MARKDOWN`    | 線の色                                                     |
| `DD-MD-004`    | `DD-MARKDOWN-013`    | `MARKDOWN`    | 既存の定義                                                 |
| `DD-MD-010`    | `DD-MARKDOWN-020`    | `MARKDOWN`    | 見出し `h3` / `h4` / `h5`, `h6`                            |
| `DD-MD-011`    | `DD-MARKDOWN-021`    | `MARKDOWN`    | 箇条書き・番号付きリスト                                   |
| `DD-MD-012`    | `DD-MARKDOWN-022`    | `MARKDOWN`    | タスクリスト                                               |
| `DD-MD-013`    | `DD-MARKDOWN-023`    | `MARKDOWN`    | リンク                                                     |
| `DD-MD-014`    | `DD-MARKDOWN-024`    | `MARKDOWN`    | インラインコード                                           |
| `DD-MD-015`    | `DD-MARKDOWN-025`    | `MARKDOWN`    | コードブロック                                             |
| `DD-MD-016`    | `DD-MARKDOWN-026`    | `MARKDOWN`    | 引用                                                       |
| `DD-MD-017`    | `DD-MARKDOWN-027`    | `MARKDOWN`    | 表の列の寄せ                                               |
| `DD-MD-020`    | `DD-MARKDOWN-028`    | `MARKDOWN`    | 表の横幅収容と折り返し                                     |
| `DD-MD-018`    | `DD-MARKDOWN-029`    | `MARKDOWN`    | 水平線                                                     |
| `DD-MD-019`    | `DD-MARKDOWN-030`    | `MARKDOWN`    | 標準の HTML 要素                                           |
| `DD-MD-021`    | `DD-MARKDOWN-031`    | `MARKDOWN`    | コールアウトの判定と出力（markdown/block-renderers.ts）    |
| `DD-MD-022`    | `DD-MARKDOWN-032`    | `MARKDOWN`    | コールアウトの表示（css/style.css）                        |
| `DD-MD-025`    | `DD-MARKDOWN-033`    | `MARKDOWN`    | コードブロックのシンタックスハイライト（`markdown/syntax-highlight.ts`、`#330`） |
| `DD-MD-030`    | `DD-MARKDOWN-040`    | `MARKDOWN`    | HTML の例                                                  |
| `DD-MD-040`    | `DD-MARKDOWN-050`    | `MARKDOWN`    | 無害化で画像の `src` の `file:` を残す                     |
| `DD-MD-041`    | `DD-MARKDOWN-051`    | `MARKDOWN`    | 読み込めない画像の表示                                     |
| `DD-MD-042`    | `DD-MARKDOWN-052`    | `MARKDOWN`    | パスの直し方（`toLocalImageUrl()`）                        |
| `DD-MD-043`    | `DD-MARKDOWN-053`    | `MARKDOWN`    | HTML で直に書いた画像                                      |
| `DD-MD-050`    | `DD-MARKDOWN-060`    | `MARKDOWN`    | 対象の判定                                                 |
| `DD-MD-051`    | `DD-MARKDOWN-061`    | `MARKDOWN`    | 行の読み方                                                 |
| `DD-MD-052`    | `DD-MARKDOWN-062`    | `MARKDOWN`    | 階層と種類                                                 |
| `DD-MD-053`    | `DD-MARKDOWN-063`    | `MARKDOWN`    | 線の決め方と HTML                                          |
| `DD-MD-054`    | `DD-MARKDOWN-064`    | `MARKDOWN`    | 線とアイコンの描き方                                       |
| `DD-MD-060`    | `DD-MARKDOWN-065`    | `MARKDOWN`    | 脚注の定義                                                 |
| `DD-MD-061`    | `DD-MARKDOWN-066`    | `MARKDOWN`    | 脚注の参照                                                 |
| `DD-MD-062`    | `DD-MARKDOWN-067`    | `MARKDOWN`    | 番号と一覧                                                 |
| `DD-MD-063`    | `DD-MARKDOWN-068`    | `MARKDOWN`    | 章への組み込みとリンク                                     |
| `DD-MD-070`    | `DD-MARKDOWN-069`    | `MARKDOWN`    | ショートコードの拡張                                       |
| `DD-MD-071`    | `DD-MARKDOWN-070`    | `MARKDOWN`    | 表の読み込みと置き換え                                     |
| `DD-MD-072`    | `DD-MARKDOWN-071`    | `MARKDOWN`    | 表の入手元と同梱                                           |
| `DD-FM-001`    | `DD-MARKDOWN-080`    | `MARKDOWN`    | 切り出し                                                   |
| `DD-FM-002`    | `DD-MARKDOWN-081`    | `MARKDOWN`    | 空のフロントマター                                         |
| `DD-FM-010`    | `DD-MARKDOWN-082`    | `MARKDOWN`    | 表示の状態                                                 |
| `DD-FM-011`    | `DD-MARKDOWN-083`    | `MARKDOWN`    | 切替ボタン                                                 |
| `DD-FM-020`    | `DD-MARKDOWN-084`    | `MARKDOWN`    | 表示の HTML                                                |
| `DD-FM-021`    | `DD-MARKDOWN-085`    | `MARKDOWN`    | 色分け                                                     |
| `DD-FM-022`    | `DD-MARKDOWN-086`    | `MARKDOWN`    | サニタイズ                                                 |
| `DD-FM-030`    | `DD-MARKDOWN-087`    | `MARKDOWN`    | 見た目                                                     |
| `DD-MATH-001`  | `DD-MARKDOWN-090`    | `MARKDOWN`    | 登録                                                       |
| `DD-MATH-010`  | `DD-MARKDOWN-091`    | `MARKDOWN`    | ブロック数式                                               |
| `DD-MATH-011`  | `DD-MARKDOWN-092`    | `MARKDOWN`    | インライン数式                                             |
| `DD-MATH-012`  | `DD-MARKDOWN-093`    | `MARKDOWN`    | 置き場所の要素                                             |
| `DD-MATH-020`  | `DD-MARKDOWN-100`    | `MARKDOWN`    | `renderMath(container)`                                    |
| `DD-MATH-021`  | `DD-MARKDOWN-101`    | `MARKDOWN`    | 誤りのある数式                                             |
| `DD-MATH-024`  | `DD-MARKDOWN-102`    | `MARKDOWN`    | 遅延読み込みとキャッシュ                                   |
| `DD-MATH-022`  | `DD-MARKDOWN-103`    | `MARKDOWN`    | KaTeX がない場合                                           |
| `DD-MATH-023`  | `DD-MARKDOWN-104`    | `MARKDOWN`    | 表示                                                       |
| `DD-DIAG-004`  | `DD-MERMAID-010`     | `MERMAID`     | 直前の正常描画                                             |
| `DD-DIAG-005`  | `DD-MERMAID-011`     | `MERMAID`     | 拡大表示の後始末                                           |
| `DD-DIAG-010`  | `DD-MERMAID-020`     | `MERMAID`     | id の一意化                                                |
| `DD-DIAG-011`  | `DD-MERMAID-021`     | `MERMAID`     | ノード装飾を適用する図種                                   |
| `DD-DIAG-012`  | `DD-MERMAID-022`     | `MERMAID`     | シーケンス図の装飾                                         |
| `DD-DIAG-013`  | `DD-MERMAID-023`     | `MERMAID`     | マーカーの大きさ                                           |
| `DD-DIAG-043`  | `DD-MERMAID-024`     | `MERMAID`     | Mermaid 12 の出力への対応                                  |
| `DD-DIAG-035`  | `DD-MERMAID-025`     | `MERMAID`     | ノードの文字の折り返し                                     |
| `DD-DIAG-064`  | `DD-MERMAID-030`     | `MERMAID`     | Mermaid にエラーの図を描かせない                           |
| `DD-DIAG-020`  | `DD-MERMAID-040`     | `MERMAID`     | シーケンス図の配色                                         |
| `DD-DIAG-021`  | `DD-MERMAID-041`     | `MERMAID`     | Visualモードの配色                                         |
| `DD-DIAG-022`  | `DD-MERMAID-042`     | `MERMAID`     | 図種別の配色変数                                           |
| `DD-DIAG-023`  | `DD-MERMAID-043`     | `MERMAID`     | 空のエッジラベル                                           |
| `DD-DIAG-024`  | `DD-MERMAID-044`     | `MERMAID`     | Dark の Visualモード                                       |
| `DD-DIAG-025`  | `DD-MERMAID-045`     | `MERMAID`     | Dark の枝ごとの色と円グラフの色                            |
| `DD-DIAG-026`  | `DD-MERMAID-046`     | `MERMAID`     | Light の Visualモードの枝ごとの色                          |
| `DD-DIAG-027`  | `DD-MERMAID-047`     | `MERMAID`     | Light の Visualモードの円グラフの色                        |
| `DD-DIAG-028`  | `DD-MERMAID-048`     | `MERMAID`     | ガント・タイムライン・ジャーニーの文字と余白               |
| `DD-DIAG-029`  | `DD-MERMAID-049`     | `MERMAID`     | 4 象限チャートの点の名前と象限の塗り                       |
| `DD-DIAG-030`  | `DD-MERMAID-050`     | `MERMAID`     | 判読できる幅と `1:1` の原寸幅                              |
| `DD-DIAG-031`  | `DD-MERMAID-051`     | `MERMAID`     | シーケンス図の数式のずらし                                 |
| `DD-DIAG-033`  | `DD-MERMAID-052`     | `MERMAID`     | 小さな図の拡大の上限                                       |
| `DD-DIAG-034`  | `DD-MERMAID-053`     | `MERMAID`     | 計算結果のキャッシュ                                       |
| `DD-DIAG-032`  | `DD-MERMAID-054`     | `MERMAID`     | 表示枠からはみ出す図                                       |
| `DD-DIAG-040`  | `DD-MERMAID-060`     | `MERMAID`     | 2 段組み対象スラブの構築                                   |
| `DD-DIAG-041`  | `DD-MERMAID-061`     | `MERMAID`     | 2 段組みの CSS グリッド                                    |
| `DD-DIAG-042`  | `DD-MERMAID-062`     | `MERMAID`     | 幅超過時の 1 段組みへの自動フォールバック                  |
| `DD-DIAG-044`  | `DD-MERMAID-063`     | `MERMAID`     | 2 段組みの解説の置き方と図の拡大の上限                     |
| `DD-DIAG-045`  | `DD-MERMAID-064`     | `MERMAID`     | 図の表示倍率（Fit / 1:n / n:1 / 100%）                     |
| `DD-DIAG-070`  | `DD-MERMAID-070`     | `MERMAID`     | ドラッグ移動                                               |
| `DD-DIAG-071`  | `DD-MERMAID-071`     | `MERMAID`     | Ctrl + ホイールの拡大・縮小                                |
| `DD-DIAG-072`  | `DD-MERMAID-072`     | `MERMAID`     | カーソルの位置を保つ                                       |
| `DD-DIAG-073`  | `DD-MERMAID-073`     | `MERMAID`     | 倍率の解除                                                 |
| `DD-DIAG-074`  | `DD-MERMAID-074`     | `MERMAID`     | つかめることの表示                                         |
| `DD-DIAG-075`  | `DD-MERMAID-075`     | `MERMAID`     | 受け付けない場面                                           |
| `DD-EDGE-001`  | `DD-MERMAID-080`     | `MERMAID`     | 対象の判定                                                 |
| `DD-EDGE-002`  | `DD-MERMAID-081`     | `MERMAID`     | 既定の形状                                                 |
| `DD-EDGE-003`  | `DD-MERMAID-082`     | `MERMAID`     | 選択の保持                                                 |
| `DD-EDGE-004`  | `DD-MERMAID-083`     | `MERMAID`     | 描画への反映                                               |
| `DD-EDGE-005`  | `DD-MERMAID-084`     | `MERMAID`     | 直角のクラス図のレイアウト                                 |
| `DD-EDGE-010`  | `DD-MERMAID-085`     | `MERMAID`     | 選択の UI                                                  |
| `DD-EDGE-011`  | `DD-MERMAID-086`     | `MERMAID`     | 選択の操作                                                 |
| `DD-EDGE-020`  | `DD-MERMAID-087`     | `MERMAID`     | 廃止する UI                                                |
| `DD-DIAG-090`  | `DD-STRUCTURIZR-010` | `STRUCTURIZR` | `:scope > svg` 制約との整合                                |
| `DD-DIAG-091`  | `DD-STRUCTURIZR-011` | `STRUCTURIZR` | ELK 複合座標の絶対座標化とレイアウトキャッシュ             |
| `DD-DIAG-092`  | `DD-STRUCTURIZR-012` | `STRUCTURIZR` | レキサーでの `#HEX` カラーと `#` コメントの区別            |
| `DD-DIAG-093`  | `DD-STRUCTURIZR-013` | `STRUCTURIZR` | エクスポート時の CSS 変数インライン展開                    |
| `DD-DIAG-094`  | `DD-STRUCTURIZR-014` | `STRUCTURIZR` | 非同期プリレンダリングと印刷フック                         |
| `DD-DIAG-095`  | `DD-STRUCTURIZR-015` | `STRUCTURIZR` | 階層識別子スコープ解決（`!identifiers hierarchical`）      |
| `DD-DIAG-096`  | `DD-STRUCTURIZR-016` | `STRUCTURIZR` | 定数・変数展開（`!const` / `!constant` / `!var`）          |
| `DD-DIAG-097`  | `DD-STRUCTURIZR-017` | `STRUCTURIZR` | 内蔵 `default` テーマのカスケード順（`themes.ts`）         |
| `DD-DIAG-098`  | `DD-STRUCTURIZR-018` | `STRUCTURIZR` | 式フィルタのトークン再構築と逐次評価（`expression.ts`）    |
| `DD-DIAG-099`  | `DD-STRUCTURIZR-019` | `STRUCTURIZR` | `filtered` ビュー解決とベースビュー非表示                  |
| `DD-VTPL-001`  | `DD-VISUAL-010`      | `VISUAL`      | 雛形の判定                                                 |
| `DD-VTPL-002`  | `DD-VISUAL-011`      | `VISUAL`      | 判定の呼び出し                                             |
| `DD-VTPL-003`  | `DD-VISUAL-012`      | `VISUAL`      | スタイルの配色                                             |
| `DD-VTPL-010`  | `DD-VISUAL-013`      | `VISUAL`      | リード型の組み替え                                         |
| `DD-VTPL-011`  | `DD-VISUAL-014`      | `VISUAL`      | 要点カード型の組み替え                                     |
| `DD-VTPL-012`  | `DD-VISUAL-015`      | `VISUAL`      | 手順型の組み替え                                           |
| `DD-VTPL-013`  | `DD-VISUAL-016`      | `VISUAL`      | ステートメント型の組み替え                                 |
| `DD-VTPL-014`  | `DD-VISUAL-017`      | `VISUAL`      | ベクター装飾素材の要素付与                                 |
| `DD-VTPL-015`  | `DD-VISUAL-018`      | `VISUAL`      | 動的スポットライトの制御                                   |
| `DD-VTPL-016`  | `DD-VISUAL-019`      | `VISUAL`      | ダイアグラム結線の光                                       |
| `DD-VTPL-017`  | `DD-VISUAL-020`      | `VISUAL`      | 要点カードの派生判定（KPI・タイムライン・比較）            |
| `DD-VTPL-018`  | `DD-VISUAL-021`      | `VISUAL`      | コード・ショーケースの装飾とコピー                         |
| `DD-VTPL-019`  | `DD-VISUAL-022`      | `VISUAL`      | 定義リスト型の判定と組み替え                               |
| `DD-VTPL-038`  | `DD-VISUAL-023`      | `VISUAL`      | 要点カード型の主役カード修飾                               |
| `DD-VTPL-039`  | `DD-VISUAL-024`      | `VISUAL`      | アンビエント演出のオプション制御                           |
| `DD-VTPL-020`  | `DD-VISUAL-030`      | `VISUAL`      | 雛形の要素スタイル                                         |
| `DD-VTPL-021`  | `DD-VISUAL-031`      | `VISUAL`      | 項目ごとの色                                               |
| `DD-VTPL-022`  | `DD-VISUAL-032`      | `VISUAL`      | 版面の幅での切替                                           |
| `DD-VTPL-023`  | `DD-VISUAL-033`      | `VISUAL`      | 文節での折り返し                                           |
| `DD-VTPL-024`  | `DD-VISUAL-034`      | `VISUAL`      | ベクター装飾素材の描画                                     |
| `DD-VTPL-025`  | `DD-VISUAL-035`      | `VISUAL`      | スポットライトとホバー                                     |
| `DD-VTPL-026`  | `DD-VISUAL-036`      | `VISUAL`      | 手順の光                                                   |
| `DD-VTPL-030`  | `DD-VISUAL-037`      | `VISUAL`      | スタイル別の配色                                           |
| `DD-VTPL-031`  | `DD-VISUAL-038`      | `VISUAL`      | Dark の外観                                                |
| `DD-VTPL-032`  | `DD-VISUAL-039`      | `VISUAL`      | 定義リスト型の表示                                         |
| `DD-VTPL-033`  | `DD-VISUAL-040`      | `VISUAL`      | Visualモードのコールアウト                                 |
| `DD-VTPL-034`  | `DD-VISUAL-041`      | `VISUAL`      | アンビエント・グラデーション＆有機的揺らぎの描画           |
| `DD-VTPL-035`  | `DD-VISUAL-042`      | `VISUAL`      | スタイル別見出し書体の遅延読み込みと配布先出し分け         |
| `DD-VTPL-040`  | `DD-VISUAL-050`      | `VISUAL`      | 表紙の値の読み取り                                         |
| `DD-VTPL-041`  | `DD-VISUAL-051`      | `VISUAL`      | 表の列の判定                                               |
| `DD-VTPL-042`  | `DD-VISUAL-052`      | `VISUAL`      | 目次の組み立てと移動                                       |
| `DD-VTPL-043`  | `DD-VISUAL-053`      | `VISUAL`      | 表紙の表示                                                 |
| `DD-VTPL-044`  | `DD-VISUAL-054`      | `VISUAL`      | 表の表示                                                   |
| `DD-VTPL-045`  | `DD-VISUAL-055`      | `VISUAL`      | 表紙のスペックバッジと透かし                               |
| `DD-VTPL-046`  | `DD-VISUAL-056`      | `VISUAL`      | 章番号の透かしあしらい                                     |
| `DD-VTPL-047`  | `DD-VISUAL-057`      | `VISUAL`      | 表の評価記号バッジ化                                       |
| `DD-VTPL-048`  | `DD-VISUAL-058`      | `VISUAL`      | ステージ発表のエンドカード                                 |
| `DD-VTPL-049`  | `DD-VISUAL-059`      | `VISUAL`      | 長い標準章の 2 段組み                                      |
| `DD-VTPL-050`  | `DD-VISUAL-060`      | `VISUAL`      | 解説＋図版型の語とノードの光連動                           |
| `DD-VTPL-120`  | `DD-VISUAL-070`      | `VISUAL`      | スラブ操作ツールバー                                       |
| `DD-VTPL-121`  | `DD-VISUAL-071`      | `VISUAL`      | スラブ画像レンダリング                                     |
| `DD-VTPL-122`  | `DD-VISUAL-072`      | `VISUAL`      | クリップボード書き込み                                     |
| `DD-VTPL-123`  | `DD-VISUAL-073`      | `VISUAL`      | PNG ファイル保存                                           |
| `DD-VTPL-124`  | `DD-VISUAL-074`      | `VISUAL`      | 0.2.0 での操作部の停止                                     |
| `DD-VTPL-130`  | `DD-VISUAL-080`      | `VISUAL`      | 用紙と流し方                                               |
| `DD-VTPL-131`  | `DD-VISUAL-081`      | `VISUAL`      | 刷らないもの                                               |
| `DD-VTPL-132`  | `DD-VISUAL-082`      | `VISUAL`      | 図の大きさ                                                 |
| `DD-VTPL-133`  | `DD-VISUAL-083`      | `VISUAL`      | 印刷の入口                                                 |
| `DD-VTPL-134`  | `DD-VISUAL-084`      | `VISUAL`      | 16:10 の版面                                               |
| `DD-VTPL-135`  | `DD-VISUAL-085`      | `VISUAL`      | 見出しを本文と離さない                                     |
| `DD-VTPL-136`  | `DD-VISUAL-086`      | `VISUAL`      | 表・表紙・白紙のページ                                     |
| `DD-VTPL-137`  | `DD-VISUAL-087`      | `VISUAL`      | 上下中央に置く                                             |
| `DD-VTPL-138`  | `DD-VISUAL-088`      | `VISUAL`      | ノンブルと柱                                               |
| `DD-VTPL-139`  | `DD-VISUAL-089`      | `VISUAL`      | 印刷の 1 ページ収容（2 段組み保持・段階的コンパクト化）    |
| `DD-VTPL-140`  | `DD-VISUAL-090`      | `VISUAL`      | TeX 数式の正規化と抽出                                     |
| `DD-VTPL-141`  | `DD-VISUAL-091`      | `VISUAL`      | 安全な再帰下降構文解析器                                   |
| `DD-VTPL-142`  | `DD-VISUAL-092`      | `VISUAL`      | 定義域と値域の自動決定                                     |
| `DD-VTPL-143`  | `DD-VISUAL-093`      | `VISUAL`      | オフスクリーン Canvas による PNG ラスター生成とキャッシュ  |
| `DD-VTPL-144`  | `DD-VISUAL-094`      | `VISUAL`      | 数式と補足グラフの併記                                     |
| `DD-VTPL-150`  | `DD-VISUAL-100`      | `VISUAL`      | 比率を当てる条件                                           |
| `DD-VTPL-151`  | `DD-VISUAL-101`      | `VISUAL`      | ページの箱                                                 |
| `DD-VTPL-152`  | `DD-VISUAL-102`      | `VISUAL`      | 詰める段階                                                 |
| `DD-VTPL-153`  | `DD-VISUAL-103`      | `VISUAL`      | 収まりの測り方                                             |
| `DD-VTPL-154`  | `DD-VISUAL-104`      | `VISUAL`      | 分け方の手順                                               |
| `DD-VTPL-155`  | `DD-VISUAL-105`      | `VISUAL`      | 分けた章の印と戻し方                                       |
| `DD-VTPL-156`  | `DD-VISUAL-106`      | `VISUAL`      | 決め直す時機と軽さ                                         |
| `DD-VTPL-157`  | `DD-VISUAL-107`      | `VISUAL`      | ステージ発表                                               |
| `DD-VTPL-158`  | `DD-VISUAL-108`      | `VISUAL`      | 印刷                                                       |
| `DD-VTPL-159`  | `DD-VISUAL-109`      | `VISUAL`      | 他の処理                                                   |
| `DD-VTPL-160`  | `DD-VISUAL-110`      | `VISUAL`      | 縦 10:16 の組み                                            |
| `DD-VTPL-161`  | `DD-VISUAL-111`      | `VISUAL`      | 比率を選ぶ UI                                              |
| `DD-VTPL-162`  | `DD-VISUAL-112`      | `VISUAL`      | URL の `ratio`                                             |
| `DD-LIGHT-001` | `DD-STAGE-010`       | `STAGE`       | 遅延読み込み                                               |
| `DD-LIGHT-002` | `DD-STAGE-011`       | `STAGE`       | 取り付け                                                   |
| `DD-LIGHT-003` | `DD-STAGE-012`       | `STAGE`       | 2 枚の Canvas                                              |
| `DD-LIGHT-004` | `DD-STAGE-013`       | `STAGE`       | 動作の範囲                                                 |
| `DD-LIGHT-005` | `DD-STAGE-014`       | `STAGE`       | アニメーション ON/OFF トグル                               |
| `DD-LIGHT-010` | `DD-STAGE-020`       | `STAGE`       | 計画の作成                                                 |
| `DD-LIGHT-011` | `DD-STAGE-021`       | `STAGE`       | 線の座標                                                   |
| `DD-LIGHT-012` | `DD-STAGE-022`       | `STAGE`       | 線とノードの対応                                           |
| `DD-LIGHT-013` | `DD-STAGE-023`       | `STAGE`       | 伝わる順序                                                 |
| `DD-LIGHT-014` | `DD-STAGE-024`       | `STAGE`       | 時間の上限                                                 |
| `DD-LIGHT-020` | `DD-STAGE-030`       | `STAGE`       | 粒の画像                                                   |
| `DD-LIGHT-021` | `DD-STAGE-031`       | `STAGE`       | 座標の変換                                                 |
| `DD-LIGHT-022` | `DD-STAGE-032`       | `STAGE`       | 解像度                                                     |
| `DD-LIGHT-023` | `DD-STAGE-033`       | `STAGE`       | 余韻の間                                                   |
| `DD-LIGHT-030` | `DD-STAGE-034`       | `STAGE`       | 手順の光                                                   |
| `DD-LIGHT-031` | `DD-STAGE-035`       | `STAGE`       | 丸の反応                                                   |
| `DD-SHOW-001`  | `DD-STAGE-040`       | `STAGE`       | 開始                                                       |
| `DD-SHOW-002`  | `DD-STAGE-041`       | `STAGE`       | シーン                                                     |
| `DD-SHOW-003`  | `DD-STAGE-042`       | `STAGE`       | 拡大                                                       |
| `DD-SHOW-004`  | `DD-STAGE-043`       | `STAGE`       | 図の大きさ                                                 |
| `DD-SHOW-010`  | `DD-STAGE-044`       | `STAGE`       | 送りの順序                                                 |
| `DD-SHOW-011`  | `DD-STAGE-045`       | `STAGE`       | 自動進行                                                   |
| `DD-SHOW-012`  | `DD-STAGE-046`       | `STAGE`       | スワイプの送り戻し                                         |
| `DD-SHOW-020`  | `DD-STAGE-047`       | `STAGE`       | 再描画の扱い                                               |
| `DD-SHOW-021`  | `DD-STAGE-048`       | `STAGE`       | 終了                                                       |
| `DD-SHOW-030`  | `DD-STAGE-049`       | `STAGE`       | 操作の受け取り                                             |
| `DD-SHOW-040`  | `DD-STAGE-050`       | `STAGE`       | 俯瞰の開閉                                                 |
| `DD-SHOW-041`  | `DD-STAGE-051`       | `STAGE`       | 俯瞰の並べ方                                               |
| `DD-SHOW-042`  | `DD-STAGE-052`       | `STAGE`       | 俯瞰の転換                                                 |
| `DD-SHOW-043`  | `DD-STAGE-053`       | `STAGE`       | 俯瞰の操作                                                 |
| `DD-SHOW-044`  | `DD-STAGE-054`       | `STAGE`       | 光の停止と再開                                             |
| `DD-SHOW-045`  | `DD-STAGE-055`       | `STAGE`       | 再描画と終了                                               |
| `DD-SHOW-050`  | `DD-STAGE-056`       | `STAGE`       | 光のポインター                                             |
| `DD-SHOW-060`  | `DD-STAGE-057`       | `STAGE`       | 幕間・質疑スタンバイカーテン                               |
| `DD-SHOW-065`  | `DD-STAGE-058`       | `STAGE`       | Vivo アンビエント・パルス                                  |
| `DD-OFF-001`   | `DD-DELIVERY-010`    | `DELIVERY`    | 同梱するファイル                                           |
| `DD-OFF-002`   | `DD-DELIVERY-011`    | `DELIVERY`    | フォント                                                   |
| `DD-OFF-003`   | `DD-DELIVERY-012`    | `DELIVERY`    | HTML エクスポート                                          |
| `DD-OFF-004`   | `DD-DELIVERY-013`    | `DELIVERY`    | 第三者のライセンス                                         |
| `DD-OFF-005`   | `DD-DELIVERY-014`    | `DELIVERY`    | HTML の書き出しの停止                                      |
| `DD-MWLK-001`  | `DD-PRESENTMODE-010` | `PRESENTMODE` | 部品と入口                                                 |
| `DD-MWLK-002`  | `DD-PRESENTMODE-011` | `PRESENTMODE` | 始める・終える                                             |
| `DD-MWLK-003`  | `DD-PRESENTMODE-012` | `PRESENTMODE` | 文書の読み取り                                             |
| `DD-MWLK-004`  | `DD-PRESENTMODE-013` | `PRESENTMODE` | 空間の割り付け                                             |
| `DD-MWLK-005`  | `DD-PRESENTMODE-014` | `PRESENTMODE` | カメラワーク                                               |
| `DD-MWLK-006`  | `DD-PRESENTMODE-015` | `PRESENTMODE` | 組み立てと更新                                             |
| `DD-MWLK-007`  | `DD-PRESENTMODE-016` | `PRESENTMODE` | 図の画像化                                                 |
| `DD-MWLK-008`  | `DD-PRESENTMODE-017` | `PRESENTMODE` | 入力                                                       |
| `DD-MWLK-009`  | `DD-PRESENTMODE-018` | `PRESENTMODE` | 動きを減らす設定                                           |
| `DD-MWLK-010`  | `DD-PRESENTMODE-019` | `PRESENTMODE` | 調整のパネル                                               |
| `DD-MWLK-011`  | `DD-PRESENTMODE-020` | `PRESENTMODE` | テストの入口                                               |
| `DD-MWLK-012`  | `DD-PRESENTMODE-021` | `PRESENTMODE` | 描画の軽さ                                                 |
| `DD-MWLK-013`  | `DD-PRESENTMODE-022` | `PRESENTMODE` | 描画の軽さの設定                                           |
