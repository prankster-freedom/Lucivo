---
title: Lucivo テスト仕様書 旧 TC ID → 新 TC ID 移行対応表
description: テストケース ID を `TC-<DOMAIN>-<nnn>` へ刷新したときの、旧 ID（FILE・DIAG・VTPL 等）と新 ID の対応表。
tags: ["Lucivo", "テスト仕様", "ID", "移行"]
---

# 旧 TC ID → 新 TC ID 移行対応表

旧い略号（`DIAG`・`EDGE`・`FILE`・`FM`・`KEY`・`LIGHT`・`MATH`・`MD`・`MODE`・`MWLK`・`OFF`・`PERF`・`SHOW`・`UI`・`VTPL`）の ID を、ソース・テスト・文書の移行期間中に新しい ID へ引けるようにする。`I18N` は既存の `TC-I18N-001`〜`009` を維持し、単体テスト分（`010`〜`012`）を追加した。`PERF` は `TC-PERFORMANCE-001`〜`015`, `017` へ 1 対 1 で移行し、`TC-PERF-016` は `MARKDOWN` ドメイン（`TC-MARKDOWN-060`）へ移管した。

| 旧 ID          | 新 ID                | ドメイン      | 観点                                                         |
| :------------- | :------------------- | :------------ | :----------------------------------------------------------- |
| `TC-DIAG-001`  | `TC-WORKSPACE-010`   | `WORKSPACE`   | Visualモードへの初回の切り替え                               |
| `TC-DIAG-002`  | `TC-WORKSPACE-011`   | `WORKSPACE`   | 描画中のモード切替                                           |
| `TC-DIAG-007`  | `TC-WORKSPACE-012`   | `WORKSPACE`   | カードのボタンの操作対象                                     |
| `TC-DIAG-022`  | `TC-WORKSPACE-013`   | `WORKSPACE`   | Split 表示の編集位置への追従（高速モード）                   |
| `TC-DIAG-023`  | `TC-WORKSPACE-014`   | `WORKSPACE`   | Split 表示の編集位置への追従（Visualモード・コードブロック） |
| `TC-DIAG-042`  | `TC-WORKSPACE-015`   | `WORKSPACE`   | Split 表示の逆向き追従（プレビュー → エディタ）              |
| `TC-UI-003`    | `TC-WORKSPACE-016`   | `WORKSPACE`   | Split 表示の境目ドラッグと比率保存                           |
| `TC-DIAG-024`  | `TC-WORKSPACE-020`   | `WORKSPACE`   | スタイルバーの表示                                           |
| `TC-DIAG-041`  | `TC-WORKSPACE-021`   | `WORKSPACE`   | トーン刷新とその他メニュー化                                 |
| `TC-UI-001`    | `TC-WORKSPACE-022`   | `WORKSPACE`   | 狭い画面・中間幅でのヘッダー・初期表示・メニュー操作         |
| `TC-UI-004`    | `TC-WORKSPACE-023`   | `WORKSPACE`   | スマホ幅の Visualモード                                      |
| `TC-UI-005`    | `TC-WORKSPACE-024`   | `WORKSPACE`   | 操作系のディテール                                           |
| `TC-FILE-017`  | `TC-WORKSPACE-025`   | `WORKSPACE`   | ウィンドウのタイトル                                         |
| `TC-FILE-043`  | `TC-WORKSPACE-030`   | `WORKSPACE`   | URL パラメータによる表示状態の復元と同期                     |
| `TC-FILE-047`  | `TC-WORKSPACE-031`   | `WORKSPACE`   | 狭い画面でのカスタマイズ済み URL パラメータ保持              |
| `TC-FILE-014`  | `TC-WORKSPACE-032`   | `WORKSPACE`   | 公開リポジトリと README への導線                             |
| `TC-FILE-034`  | `TC-WORKSPACE-033`   | `WORKSPACE`   | 更新の確認とヘルプ                                           |
| `TC-UI-002`    | `TC-WORKSPACE-034`   | `WORKSPACE`   | Web 版での「更新を確認」非表示                               |
| `TC-SHOW-013`  | `TC-WORKSPACE-035`   | `WORKSPACE`   | キーボードナビゲーション                                     |
| `TC-KEY-005`   | `TC-WORKSPACE-036`   | `WORKSPACE`   | 一元化キーマップ（ヘルプ自動生成・IME 変換中ガード）         |
| `TC-FILE-048`  | `TC-WORKSPACE-040`   | `WORKSPACE`   | Web 版の利用状況計測と抑止                                   |
| `TC-FILE-001`  | `TC-FILEIO-010`      | `FILEIO`      | 起動直後の初期表示とブランドロゴ                             |
| `TC-FILE-002`  | `TC-FILEIO-011`      | `FILEIO`      | メニューの開閉と同梱サンプル項目                             |
| `TC-FILE-003`  | `TC-FILEIO-012`      | `FILEIO`      | 未編集の状態での読み込みと同梱サンプル選択                   |
| `TC-FILE-004`  | `TC-FILEIO-013`      | `FILEIO`      | 編集後の読み込み（取消）                                     |
| `TC-FILE-005`  | `TC-FILEIO-014`      | `FILEIO`      | 編集後の読み込み（置換）                                     |
| `TC-FILE-006`  | `TC-FILEIO-015`      | `FILEIO`      | 同じファイルの再選択                                         |
| `TC-FILE-007`  | `TC-FILEIO-016`      | `FILEIO`      | `file://` での動作                                           |
| `TC-FILE-008`  | `TC-FILEIO-017`      | `FILEIO`      | 埋め込みサンプルの削除                                       |
| `TC-FILE-009`  | `TC-FILEIO-018`      | `FILEIO`      | 実ブラウザでのファイル選択                                   |
| `TC-FILE-021`  | `TC-FILEIO-019`      | `FILEIO`      | 開く・保存のメニュー                                         |
| `TC-FILE-011`  | `TC-FILEIO-020`      | `FILEIO`      | 読み込み直後の読み取り専用                                   |
| `TC-FILE-012`  | `TC-FILEIO-021`      | `FILEIO`      | 保存                                                         |
| `TC-FILE-013`  | `TC-FILEIO-022`      | `FILEIO`      | 起動直後の編集と保存名                                       |
| `TC-FILE-015`  | `TC-FILEIO-023`      | `FILEIO`      | 読み取り専用に戻す                                           |
| `TC-FILE-016`  | `TC-FILEIO-024`      | `FILEIO`      | 切り替えの見た目                                             |
| `TC-FILE-018`  | `TC-FILEIO-025`      | `FILEIO`      | ドラッグ&ドロップでの読み込み                                |
| `TC-FILE-019`  | `TC-FILEIO-026`      | `FILEIO`      | 開けないファイルとファイルでないもののドラッグ               |
| `TC-FILE-020`  | `TC-FILEIO-027`      | `FILEIO`      | 実ブラウザでのドラッグ&ドロップと PDF の既定のファイル名     |
| `TC-FILE-032`  | `TC-FILEIO-028`      | `FILEIO`      | フォルダのドラッグ&ドロップ                                  |
| `TC-FILE-033`  | `TC-FILEIO-029`      | `FILEIO`      | 待った後に中身が読めなくなるドロップ                         |
| `TC-FILE-029`  | `TC-FILEIO-030`      | `FILEIO`      | 文字コードと改行コード                                       |
| `TC-FILE-030`  | `TC-FILEIO-031`      | `FILEIO`      | UTF-8 以外の文書の保存                                       |
| `TC-FILE-031`  | `TC-FILEIO-032`      | `FILEIO`      | フォルダから開く文書の文字コード                             |
| `TC-FILE-036`  | `TC-FILEIO-033`      | `FILEIO`      | 読み込み時の整形                                             |
| `TC-FILE-037`  | `TC-FILEIO-034`      | `FILEIO`      | 整形の結果が変わらない                                       |
| `TC-FILE-038`  | `TC-FILEIO-035`      | `FILEIO`      | 読み込み時の整形のオフ                                       |
| `TC-FILE-039`  | `TC-FILEIO-036`      | `FILEIO`      | 今の文書を整える                                             |
| `TC-FILE-040`  | `TC-FILEIO-037`      | `FILEIO`      | 同梱サンプルと起動時                                         |
| `TC-FILE-046`  | `TC-FILEIO-038`      | `FILEIO`      | ローカルファイルの外部更新の自動反映                         |
| `TC-FILE-022`  | `TC-FILEIO-040`      | `FILEIO`      | フォルダを開く（入力欄の方式）                               |
| `TC-FILE-023`  | `TC-FILEIO-041`      | `FILEIO`      | 一覧を隠す・戻す・フォルダを閉じる                           |
| `TC-FILE-024`  | `TC-FILEIO-042`      | `FILEIO`      | File System Access API の方式と前回のフォルダ                |
| `TC-FILE-025`  | `TC-FILEIO-043`      | `FILEIO`      | File System Access API が使えないとき                        |
| `TC-FILE-026`  | `TC-FILEIO-044`      | `FILEIO`      | 実機でのフォルダを開く                                       |
| `TC-FILE-027`  | `TC-FILEIO-045`      | `FILEIO`      | 文書の中の Markdown へのリンク                               |
| `TC-FILE-028`  | `TC-FILEIO-046`      | `FILEIO`      | 同梱サンプルの画像とリンク                                   |
| `TC-FILE-049`  | `TC-FILEIO-047`      | `FILEIO`      | フォルダ内文書の横断全文検索と移動・強調                     |
| `TC-FILE-051`  | `TC-FILEIO-048`      | `FILEIO`      | 起動画面サムネイルカードと Web 版 GitHub 参照                |
| `TC-FILE-035`  | `TC-FILEIO-050`      | `FILEIO`      | 公開 URL パラメータからの読み込み                            |
| `TC-FILE-041`  | `TC-FILEIO-051`      | `FILEIO`      | GitHub `blob` URL の読み替えと `?url=` 反映                  |
| `TC-FILE-042`  | `TC-FILEIO-052`      | `FILEIO`      | 公開 URL のドラッグ&ドロップ                                 |
| `TC-FILE-044`  | `TC-FILEIO-053`      | `FILEIO`      | 公開 URL 文書内の相対パス画像・リンク解決                    |
| `TC-FILE-045`  | `TC-FILEIO-054`      | `FILEIO`      | GitHub `tree` URL からのフォルダ読み込み                     |
| `TC-FILE-050`  | `TC-FILEIO-055`      | `FILEIO`      | 起動画面の公開 URL 貼り付け入力欄                            |
| `TC-MD-001`    | `TC-MARKDOWN-010`    | `MARKDOWN`    | 見出し                                                       |
| `TC-MD-002`    | `TC-MARKDOWN-011`    | `MARKDOWN`    | リスト                                                       |
| `TC-MD-003`    | `TC-MARKDOWN-012`    | `MARKDOWN`    | リンク                                                       |
| `TC-MD-004`    | `TC-MARKDOWN-013`    | `MARKDOWN`    | コード                                                       |
| `TC-MD-005`    | `TC-MARKDOWN-014`    | `MARKDOWN`    | 引用                                                         |
| `TC-MD-006`    | `TC-MARKDOWN-015`    | `MARKDOWN`    | 表の列の寄せ                                                 |
| `TC-MD-007`    | `TC-MARKDOWN-016`    | `MARKDOWN`    | 水平線                                                       |
| `TC-MD-008`    | `TC-MARKDOWN-017`    | `MARKDOWN`    | 標準の HTML 要素                                             |
| `TC-MD-009`    | `TC-MARKDOWN-018`    | `MARKDOWN`    | サンプルの HTML の例                                         |
| `TC-MD-010`    | `TC-MARKDOWN-019`    | `MARKDOWN`    | 見た目                                                       |
| `TC-MD-011`    | `TC-MARKDOWN-020`    | `MARKDOWN`    | 発展サンプルの検証                                           |
| `TC-MD-012`    | `TC-MARKDOWN-021`    | `MARKDOWN`    | コールアウト                                                 |
| `TC-MD-022`    | `TC-MARKDOWN-022`    | `MARKDOWN`    | タスクのチェックボックス                                     |
| `TC-MD-023`    | `TC-MARKDOWN-023`    | `MARKDOWN`    | 折りたたみの開閉                                             |
| `TC-MD-017`    | `TC-MARKDOWN-024`    | `MARKDOWN`    | フォルダ構成のツリー                                         |
| `TC-MD-018`    | `TC-MARKDOWN-025`    | `MARKDOWN`    | ツリーにしないもの                                           |
| `TC-MD-019`    | `TC-MARKDOWN-026`    | `MARKDOWN`    | Visualモードと同梱サンプル                                   |
| `TC-MD-020`    | `TC-MARKDOWN-027`    | `MARKDOWN`    | GFM の脚注                                                   |
| `TC-MD-021`    | `TC-MARKDOWN-028`    | `MARKDOWN`    | 絵文字のショートコード                                       |
| `TC-MD-013`    | `TC-MARKDOWN-030`    | `MARKDOWN`    | ローカルの画像の表示                                         |
| `TC-MD-014`    | `TC-MARKDOWN-031`    | `MARKDOWN`    | 読み込めない画像の表示                                       |
| `TC-MD-015`    | `TC-MARKDOWN-032`    | `MARKDOWN`    | 画像とリンクの安全性                                         |
| `TC-MD-016`    | `TC-MARKDOWN-033`    | `MARKDOWN`    | Windows の実機でのローカルの画像                             |
| `TC-MATH-001`  | `TC-MARKDOWN-040`    | `MARKDOWN`    | 本文の数式の描画                                             |
| `TC-MATH-002`  | `TC-MARKDOWN-041`    | `MARKDOWN`    | 数式にしない `$`                                             |
| `TC-MATH-003`  | `TC-MARKDOWN-042`    | `MARKDOWN`    | 誤りのある数式                                               |
| `TC-MATH-004`  | `TC-MARKDOWN-043`    | `MARKDOWN`    | KaTeX を読み込めない場合                                     |
| `TC-MATH-005`  | `TC-MARKDOWN-044`    | `MARKDOWN`    | 数式の見た目                                                 |
| `TC-MATH-006`  | `TC-MARKDOWN-045`    | `MARKDOWN`    | 安全性                                                       |
| `TC-MATH-009`  | `TC-MARKDOWN-046`    | `MARKDOWN`    | HTML エクスポート（保留）                                    |
| `TC-FM-001`    | `TC-MARKDOWN-050`    | `MARKDOWN`    | 起動直後は OFF                                               |
| `TC-FM-002`    | `TC-MARKDOWN-051`    | `MARKDOWN`    | ON の表示                                                    |
| `TC-FM-003`    | `TC-MARKDOWN-052`    | `MARKDOWN`    | モードをまたいだ切替                                         |
| `TC-FM-004`    | `TC-MARKDOWN-053`    | `MARKDOWN`    | フロントマターでない `---`                                   |
| `TC-FM-005`    | `TC-MARKDOWN-054`    | `MARKDOWN`    | 安全性                                                       |
| `TC-FM-006`    | `TC-MARKDOWN-055`    | `MARKDOWN`    | 見た目                                                       |
| `TC-PERF-016`  | `TC-MARKDOWN-060`    | `MARKDOWN`    | 文書モデル層と増分字句解析の単体検証                         |
| `TC-DIAG-003`  | `TC-MERMAID-010`     | `MERMAID`     | SVG 内 id の一意性                                           |
| `TC-DIAG-004`  | `TC-MERMAID-011`     | `MERMAID`     | 全図種の描画                                                 |
| `TC-DIAG-005`  | `TC-MERMAID-012`     | `MERMAID`     | 全図種の見た目                                               |
| `TC-DIAG-006`  | `TC-MERMAID-013`     | `MERMAID`     | シーケンス図の視認性                                         |
| `TC-DIAG-008`  | `TC-MERMAID-014`     | `MERMAID`     | 構文エラー時の直前の正常描画                                 |
| `TC-DIAG-025`  | `TC-MERMAID-015`     | `MERMAID`     | 構文エラーの図の後片付け                                     |
| `TC-DIAG-015`  | `TC-MERMAID-016`     | `MERMAID`     | Mermaid の図の中の安全性                                     |
| `TC-DIAG-016`  | `TC-MERMAID-017`     | `MERMAID`     | Visualモードの見出しの安全性                                 |
| `TC-DIAG-029`  | `TC-MERMAID-018`     | `MERMAID`     | 長いラベルを持つノードの文字切れ防止                         |
| `TC-DIAG-030`  | `TC-MERMAID-019`     | `MERMAID`     | ユーザー指定スタイルの保持                                   |
| `TC-DIAG-009`  | `TC-MERMAID-020`     | `MERMAID`     | 2-Tier Cards の記号の順序と重複                              |
| `TC-DIAG-010`  | `TC-MERMAID-021`     | `MERMAID`     | Visualモードのマーカーの大きさ                               |
| `TC-DIAG-011`  | `TC-MERMAID-022`     | `MERMAID`     | 空のエッジラベル                                             |
| `TC-DIAG-018`  | `TC-MERMAID-023`     | `MERMAID`     | Visualモードの細部                                           |
| `TC-DIAG-019`  | `TC-MERMAID-024`     | `MERMAID`     | Dark の Visualモード                                         |
| `TC-DIAG-020`  | `TC-MERMAID-025`     | `MERMAID`     | Dark の Visualモードの見た目                                 |
| `TC-DIAG-031`  | `TC-MERMAID-026`     | `MERMAID`     | 図表の組版品質改善                                           |
| `TC-DIAG-033`  | `TC-MERMAID-027`     | `MERMAID`     | Light の枝の色                                               |
| `TC-DIAG-034`  | `TC-MERMAID-028`     | `MERMAID`     | 円グラフの扇と凡例の見分け                                   |
| `TC-DIAG-035`  | `TC-MERMAID-029`     | `MERMAID`     | ガント・タイムライン・ジャーニーの文字                       |
| `TC-DIAG-036`  | `TC-MERMAID-030`     | `MERMAID`     | 4 象限チャートの点の名前と塗り                               |
| `TC-DIAG-037`  | `TC-MERMAID-031`     | `MERMAID`     | ノードの文字の折り返し                                       |
| `TC-MATH-007`  | `TC-MERMAID-032`     | `MERMAID`     | 図の中の数式                                                 |
| `TC-MATH-008`  | `TC-MERMAID-033`     | `MERMAID`     | シーケンス図の数式の間隔と色                                 |
| `TC-MATH-010`  | `TC-MERMAID-034`     | `MERMAID`     | 図の中の数式の見た目                                         |
| `TC-DIAG-012`  | `TC-MERMAID-040`     | `MERMAID`     | Fit で図全体が表示枠に収まる                                 |
| `TC-DIAG-013`  | `TC-MERMAID-041`     | `MERMAID`     | スマホの幅の Fit                                             |
| `TC-DIAG-014`  | `TC-MERMAID-042`     | `MERMAID`     | 大きな図                                                     |
| `TC-DIAG-017`  | `TC-MERMAID-043`     | `MERMAID`     | 小さな図の拡大の上限                                         |
| `TC-DIAG-039`  | `TC-MERMAID-044`     | `MERMAID`     | 図のカードの表示倍率                                         |
| `TC-DIAG-040`  | `TC-MERMAID-045`     | `MERMAID`     | Expand の画面の表示倍率                                      |
| `TC-DIAG-026`  | `TC-MERMAID-046`     | `MERMAID`     | 図のドラッグ移動                                             |
| `TC-DIAG-027`  | `TC-MERMAID-047`     | `MERMAID`     | Ctrl + ホイールの拡大・縮小                                  |
| `TC-DIAG-028`  | `TC-MERMAID-048`     | `MERMAID`     | 倍率の解除と受け付けない場面                                 |
| `TC-DIAG-021`  | `TC-MERMAID-049`     | `MERMAID`     | Visualモードの自動 2 段組み                                  |
| `TC-DIAG-032`  | `TC-MERMAID-050`     | `MERMAID`     | 2 段組みの図のカードの札                                     |
| `TC-DIAG-038`  | `TC-MERMAID-051`     | `MERMAID`     | 2 段組みの解説の置き方                                       |
| `TC-EDGE-001`  | `TC-MERMAID-060`     | `MERMAID`     | 既定の形状と選択の有無                                       |
| `TC-EDGE-002`  | `TC-MERMAID-061`     | `MERMAID`     | 図ごとの選択                                                 |
| `TC-EDGE-003`  | `TC-MERMAID-062`     | `MERMAID`     | モードの切替と旧 UI の廃止                                   |
| `TC-EDGE-004`  | `TC-MERMAID-063`     | `MERMAID`     | 読み込み直しで既定に戻る                                     |
| `TC-EDGE-005`  | `TC-MERMAID-064`     | `MERMAID`     | 見た目                                                       |
| `TC-EDGE-006`  | `TC-MERMAID-065`     | `MERMAID`     | 状態遷移図とクラス図の選択                                   |
| `TC-EDGE-007`  | `TC-MERMAID-066`     | `MERMAID`     | 直角のクラス図の端の向き                                     |
| `TC-DIAG-043`  | `TC-STRUCTURIZR-010` | `STRUCTURIZR` | Structurizr 多ビュー描画・初期ビュー・ドリルダウン・暗黙的関係・警告バッジ |
| `TC-DIAG-044`  | `TC-STRUCTURIZR-011` | `STRUCTURIZR` | Structurizr Expand 切替・SVG 実色展開・単一ビュー非表示・致命的構文エラー |
| `TC-DIAG-045`  | `TC-STRUCTURIZR-012` | `STRUCTURIZR` | Structurizr 全ビュー印刷                                     |
| `TC-DIAG-046`  | `TC-STRUCTURIZR-013` | `STRUCTURIZR` | Structurizr ステージ発表内ビュー切替                         |
| `TC-DIAG-047`  | `TC-STRUCTURIZR-014` | `STRUCTURIZR` | Structurizr スタンドアロン版フォールバック                   |
| `TC-DIAG-048`  | `TC-STRUCTURIZR-015` | `STRUCTURIZR` | Structurizr Phase 2a（階層識別子・定数展開・内蔵テーマ）     |
| `TC-DIAG-049`  | `TC-STRUCTURIZR-016` | `STRUCTURIZR` | Structurizr Phase 2b（`filtered` ビュー・式フィルタ）        |
| `TC-VTPL-001`  | `TC-VISUAL-010`      | `VISUAL`      | サンプルの雛形の判定                                         |
| `TC-VTPL-002`  | `TC-VISUAL-011`      | `VISUAL`      | 判定の境界                                                   |
| `TC-VTPL-003`  | `TC-VISUAL-012`      | `VISUAL`      | 内容の保持                                                   |
| `TC-VTPL-004`  | `TC-VISUAL-013`      | `VISUAL`      | 要点カード型の割り付け                                       |
| `TC-VTPL-005`  | `TC-VISUAL-014`      | `VISUAL`      | 手順型の割り付け                                             |
| `TC-VTPL-006`  | `TC-VISUAL-015`      | `VISUAL`      | ステートメント型・リード型                                   |
| `TC-VTPL-007`  | `TC-VISUAL-016`      | `VISUAL`      | スタイル別の配色                                             |
| `TC-VTPL-008`  | `TC-VISUAL-017`      | `VISUAL`      | 視認性（Light / Dark）                                       |
| `TC-VTPL-009`  | `TC-VISUAL-018`      | `VISUAL`      | 高速モードへの影響                                           |
| `TC-VTPL-010`  | `TC-VISUAL-019`      | `VISUAL`      | Visualモードの再描画の軽さ                                   |
| `TC-VTPL-011`  | `TC-VISUAL-020`      | `VISUAL`      | 見た目                                                       |
| `TC-VTPL-012`  | `TC-VISUAL-021`      | `VISUAL`      | ベクター装飾素材の描画                                       |
| `TC-VTPL-013`  | `TC-VISUAL-022`      | `VISUAL`      | 動的ステージ演出                                             |
| `TC-VTPL-014`  | `TC-VISUAL-023`      | `VISUAL`      | `visual-sample.md` の検証                                    |
| `TC-VTPL-035`  | `TC-VISUAL-024`      | `VISUAL`      | 全トーン × Light / Dark の手順型視認性と外観調和             |
| `TC-VTPL-036`  | `TC-VISUAL-025`      | `VISUAL`      | スタイル別見出し書体（声色）と配布先出し分け                 |
| `TC-VTPL-041`  | `TC-VISUAL-026`      | `VISUAL`      | Visualモードのレイアウト＆スタイル指紋                       |
| `TC-VTPL-015`  | `TC-VISUAL-030`      | `VISUAL`      | 表紙                                                         |
| `TC-VTPL-016`  | `TC-VISUAL-031`      | `VISUAL`      | 誌面の表                                                     |
| `TC-VTPL-018`  | `TC-VISUAL-032`      | `VISUAL`      | KPI メトリクス・ショーケース                                 |
| `TC-VTPL-019`  | `TC-VISUAL-033`      | `VISUAL`      | タイムライン＆Before / After 比較                            |
| `TC-VTPL-020`  | `TC-VISUAL-034`      | `VISUAL`      | コード・ショーケース＆表紙スペックバッジ                     |
| `TC-VTPL-021`  | `TC-VISUAL-035`      | `VISUAL`      | 定義リスト型（用語集）                                       |
| `TC-VTPL-025`  | `TC-VISUAL-036`      | `VISUAL`      | 数式の補足グラフ（ラスター画像併記）                         |
| `TC-VTPL-026`  | `TC-VISUAL-037`      | `VISUAL`      | Visual モードの組版ディティール                              |
| `TC-VTPL-027`  | `TC-VISUAL-038`      | `VISUAL`      | 章の中の小見出しの階層                                       |
| `TC-VTPL-030`  | `TC-VISUAL-039`      | `VISUAL`      | 要点カード型の主役カード修飾                                 |
| `TC-VTPL-031`  | `TC-VISUAL-040`      | `VISUAL`      | アンビエント・グラデーション＆有機的揺らぎ演出               |
| `TC-VTPL-032`  | `TC-VISUAL-041`      | `VISUAL`      | 章番号の透かしあしらい                                       |
| `TC-VTPL-033`  | `TC-VISUAL-042`      | `VISUAL`      | 表の評価記号バッジ化                                         |
| `TC-VTPL-034`  | `TC-VISUAL-043`      | `VISUAL`      | 長い標準章の 2 段組み                                        |
| `TC-VTPL-038`  | `TC-VISUAL-044`      | `VISUAL`      | 解説＋図版型の語とノードの光連動                             |
| `TC-VTPL-039`  | `TC-VISUAL-045`      | `VISUAL`      | コードブロックのテーマ連動シンタックスハイライト             |
| `TC-VTPL-017`  | `TC-VISUAL-046`      | `VISUAL`      | スラブ画像エクスポート（保留）                               |
| `TC-VTPL-024`  | `TC-VISUAL-047`      | `VISUAL`      | 章の画像化の操作部の停止                                     |
| `TC-VTPL-040`  | `TC-VISUAL-050`      | `VISUAL`      | ページ単位（16:10）とシングルページ表示の切替・URL 連携・印刷保護 |
| `TC-VTPL-042`  | `TC-VISUAL-051`      | `VISUAL`      | 版面の比率を当てる条件                                       |
| `TC-VTPL-043`  | `TC-VISUAL-052`      | `VISUAL`      | 詰める・背の低い章                                           |
| `TC-VTPL-044`  | `TC-VISUAL-053`      | `VISUAL`      | 分ける                                                       |
| `TC-VTPL-045`  | `TC-VISUAL-054`      | `VISUAL`      | 決め直す                                                     |
| `TC-VTPL-046`  | `TC-VISUAL-055`      | `VISUAL`      | ステージ発表連携                                             |
| `TC-VTPL-047`  | `TC-VISUAL-056`      | `VISUAL`      | ページ単位の印刷                                             |
| `TC-VTPL-048`  | `TC-VISUAL-057`      | `VISUAL`      | 版面のゲラ                                                   |
| `TC-VTPL-049`  | `TC-VISUAL-058`      | `VISUAL`      | ページの大きさ                                               |
| `TC-VTPL-050`  | `TC-VISUAL-059`      | `VISUAL`      | 縦 10:16 の版面                                              |
| `TC-VTPL-051`  | `TC-VISUAL-060`      | `VISUAL`      | 比率の選び方                                                 |
| `TC-VTPL-052`  | `TC-VISUAL-061`      | `VISUAL`      | 縦 10:16 のステージ発表                                      |
| `TC-VTPL-053`  | `TC-VISUAL-062`      | `VISUAL`      | 縦 10:16 の印刷                                              |
| `TC-VTPL-054`  | `TC-VISUAL-063`      | `VISUAL`      | 比率の切り替えと戻し方                                       |
| `TC-VTPL-022`  | `TC-VISUAL-064`      | `VISUAL`      | 印刷・PDF の配布資料                                         |
| `TC-VTPL-023`  | `TC-VISUAL-065`      | `VISUAL`      | 印刷・PDF の見た目                                           |
| `TC-VTPL-028`  | `TC-VISUAL-066`      | `VISUAL`      | 印刷の改ページ                                               |
| `TC-VTPL-029`  | `TC-VISUAL-067`      | `VISUAL`      | 印刷・PDF の確認サンプル                                     |
| `TC-VTPL-037`  | `TC-VISUAL-068`      | `VISUAL`      | 印刷の 1 ページ収容                                          |
| `TC-LIGHT-001` | `TC-STAGE-010`       | `STAGE`       | シグナル・ライト 01                                          |
| `TC-LIGHT-002` | `TC-STAGE-011`       | `STAGE`       | シグナル・ライト 02                                          |
| `TC-LIGHT-003` | `TC-STAGE-012`       | `STAGE`       | シグナル・ライト 03                                          |
| `TC-LIGHT-004` | `TC-STAGE-013`       | `STAGE`       | シグナル・ライト 04                                          |
| `TC-LIGHT-005` | `TC-STAGE-014`       | `STAGE`       | シグナル・ライト 05                                          |
| `TC-LIGHT-006` | `TC-STAGE-015`       | `STAGE`       | シグナル・ライト 06                                          |
| `TC-LIGHT-007` | `TC-STAGE-016`       | `STAGE`       | シグナル・ライト 07                                          |
| `TC-LIGHT-008` | `TC-STAGE-017`       | `STAGE`       | シグナル・ライト 08                                          |
| `TC-LIGHT-009` | `TC-STAGE-018`       | `STAGE`       | シグナル・ライト 09                                          |
| `TC-LIGHT-010` | `TC-STAGE-019`       | `STAGE`       | シグナル・ライト 10                                          |
| `TC-LIGHT-011` | `TC-STAGE-020`       | `STAGE`       | シグナル・ライト 11                                          |
| `TC-LIGHT-012` | `TC-STAGE-021`       | `STAGE`       | シグナル・ライト 12                                          |
| `TC-SHOW-001`  | `TC-STAGE-030`       | `STAGE`       | ステージ発表 01                                              |
| `TC-SHOW-002`  | `TC-STAGE-031`       | `STAGE`       | ステージ発表 02                                              |
| `TC-SHOW-003`  | `TC-STAGE-032`       | `STAGE`       | ステージ発表 03                                              |
| `TC-SHOW-004`  | `TC-STAGE-033`       | `STAGE`       | ステージ発表 04                                              |
| `TC-SHOW-005`  | `TC-STAGE-034`       | `STAGE`       | ステージ発表 05                                              |
| `TC-SHOW-006`  | `TC-STAGE-035`       | `STAGE`       | ステージ発表 06                                              |
| `TC-SHOW-007`  | `TC-STAGE-036`       | `STAGE`       | ステージ発表 07                                              |
| `TC-SHOW-008`  | `TC-STAGE-037`       | `STAGE`       | ステージ発表 08                                              |
| `TC-SHOW-009`  | `TC-STAGE-038`       | `STAGE`       | ステージ発表 09                                              |
| `TC-SHOW-010`  | `TC-STAGE-039`       | `STAGE`       | ステージ発表 10                                              |
| `TC-SHOW-011`  | `TC-STAGE-040`       | `STAGE`       | ステージ発表 11（俯瞰ライトテーブル）                        |
| `TC-SHOW-012`  | `TC-STAGE-041`       | `STAGE`       | ステージ発表 12（光のポインター）                            |
| `TC-SHOW-014`  | `TC-STAGE-042`       | `STAGE`       | 幕間・質疑スタンバイカーテン＆Vivo アンビエント・パルス      |
| `TC-SHOW-025`  | `TC-STAGE-043`       | `STAGE`       | HUD の文字サイズと操作ボタンの大きさ                         |
| `TC-SHOW-026`  | `TC-STAGE-044`       | `STAGE`       | シーンの配置                                                 |
| `TC-SHOW-027`  | `TC-STAGE-045`       | `STAGE`       | ステージ発表のエンドカード                                   |
| `TC-SHOW-028`  | `TC-STAGE-046`       | `STAGE`       | スマホの左右スワイプでの送り戻し                             |
| `TC-SHOW-029`  | `TC-STAGE-047`       | `STAGE`       | 円形拡大鏡                                                   |
| `TC-FILE-052`  | `TC-STAGE-048`       | `STAGE`       | 発表モードの URL 自動起動                                    |
| `TC-MODE-001`  | `TC-PRESENTMODE-001` | `PRESENTMODE` | 拡張発表モード共通の品質の関門 01                            |
| `TC-MODE-002`  | `TC-PRESENTMODE-002` | `PRESENTMODE` | 拡張発表モード共通の品質の関門 02                            |
| `TC-MODE-003`  | `TC-PRESENTMODE-003` | `PRESENTMODE` | 拡張発表モード共通の品質の関門 03                            |
| `TC-MODE-004`  | `TC-PRESENTMODE-004` | `PRESENTMODE` | 拡張発表モード共通の品質の関門 04                            |
| `TC-MODE-005`  | `TC-PRESENTMODE-005` | `PRESENTMODE` | 拡張発表モード共通の品質の関門 05                            |
| `TC-MODE-006`  | `TC-PRESENTMODE-006` | `PRESENTMODE` | 拡張発表モード共通の品質の関門 06                            |
| `TC-MWLK-001`  | `TC-PRESENTMODE-101` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 01                          |
| `TC-MWLK-002`  | `TC-PRESENTMODE-102` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 02                          |
| `TC-MWLK-003`  | `TC-PRESENTMODE-103` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 03                          |
| `TC-MWLK-004`  | `TC-PRESENTMODE-104` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 04                          |
| `TC-MWLK-005`  | `TC-PRESENTMODE-105` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 05                          |
| `TC-MWLK-006`  | `TC-PRESENTMODE-106` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 06                          |
| `TC-MWLK-007`  | `TC-PRESENTMODE-107` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 07                          |
| `TC-MWLK-008`  | `TC-PRESENTMODE-108` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 08                          |
| `TC-MWLK-009`  | `TC-PRESENTMODE-109` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 09                          |
| `TC-MWLK-010`  | `TC-PRESENTMODE-110` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 10                          |
| `TC-MWLK-011`  | `TC-PRESENTMODE-111` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 11                          |
| `TC-MWLK-012`  | `TC-PRESENTMODE-112` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 12                          |
| `TC-MWLK-013`  | `TC-PRESENTMODE-113` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 13                          |
| `TC-MWLK-014`  | `TC-PRESENTMODE-114` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 14                          |
| `TC-MWLK-015`  | `TC-PRESENTMODE-115` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 15                          |
| `TC-MWLK-016`  | `TC-PRESENTMODE-116` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 16                          |
| `TC-MWLK-017`  | `TC-PRESENTMODE-117` | `PRESENTMODE` | ミュージアム・ウォーク固有テスト 17                          |
| `TC-I18N-001`  | `TC-I18N-001`        | `I18N`        | 多言語表示・自動判定・手動切替（既存 ID 維持）               |
| `TC-I18N-002`  | `TC-I18N-002`        | `I18N`        | 英語表示時の日本語残存自動検査（既存 ID 維持）               |
| `TC-I18N-003`  | `TC-I18N-003`        | `I18N`        | 起動画面サムネイル・サンプル自動切替（既存 ID 維持）         |
| `TC-I18N-004`  | `TC-I18N-004`        | `I18N`        | Visual モード英語表示の組版（既存 ID 維持）                  |
| `TC-I18N-005`  | `TC-I18N-005`        | `I18N`        | Web 版ルートからの転送（既存 ID 維持）                       |
| `TC-I18N-006`  | `TC-I18N-006`        | `I18N`        | 言語別ページの `?lang=` とディレクトリ優先（既存 ID 維持）   |
| `TC-I18N-007`  | `TC-I18N-007`        | `I18N`        | 言語別ページの静的な `<head>`（既存 ID 維持）                |
| `TC-I18N-008`  | `TC-I18N-008`        | `I18N`        | 言語切り替えによるアドレスバー移動と文言（既存 ID 維持）     |
| `TC-I18N-009`  | `TC-I18N-009`        | `I18N`        | `/ja/`・`/en/` でのアセット読込（既存 ID 維持）              |
| `TC-OFF-001`   | `TC-DELIVERY-010`    | `DELIVERY`    | 外部への通信ゼロ                                             |
| `TC-OFF-002`   | `TC-DELIVERY-011`    | `DELIVERY`    | フォント同梱                                                 |
| `TC-OFF-003`   | `TC-DELIVERY-012`    | `DELIVERY`    | HTML エクスポート（保留）                                    |
| `TC-OFF-004`   | `TC-DELIVERY-013`    | `DELIVERY`    | HTML の書き出しの停止                                        |
| `TC-PERF-001`  | `TC-PERFORMANCE-001` | `PERFORMANCE` | 起動時の読み込み                                             |
| `TC-PERF-002`  | `TC-PERFORMANCE-002` | `PERFORMANCE` | 再描画のキャッシュ                                           |
| `TC-PERF-003`  | `TC-PERFORMANCE-003` | `PERFORMANCE` | 長い文書の編集位置追従                                       |
| `TC-PERF-004`  | `TC-PERFORMANCE-004` | `PERFORMANCE` | 図のキャッシュ上限（LRU）                                    |
| `TC-PERF-005`  | `TC-PERFORMANCE-005` | `PERFORMANCE` | 可視領域優先・非同期図描画                                   |
| `TC-PERF-006`  | `TC-PERFORMANCE-006` | `PERFORMANCE` | 画面外ブロックのレイアウト・描画省略                         |
| `TC-PERF-007`  | `TC-PERFORMANCE-007` | `PERFORMANCE` | 差分ブロック再描画と DOM 一致                                |
| `TC-PERF-008`  | `TC-PERFORMANCE-008` | `PERFORMANCE` | 性能の予算計測と報告                                         |
| `TC-PERF-009`  | `TC-PERFORMANCE-009` | `PERFORMANCE` | 幅変更時の強制レイアウト集約                                 |
| `TC-PERF-010`  | `TC-PERFORMANCE-010` | `PERFORMANCE` | 画面外の手順アニメーション停止                               |
| `TC-PERF-011`  | `TC-PERFORMANCE-011` | `PERFORMANCE` | 静的塗りへの置き換え                                         |
| `TC-PERF-012`  | `TC-PERFORMANCE-012` | `PERFORMANCE` | 図のノード影のグループ化                                     |
| `TC-PERF-013`  | `TC-PERFORMANCE-013` | `PERFORMANCE` | Visualモード差分組み直しと画面外レイアウト省略               |
| `TC-PERF-014`  | `TC-PERFORMANCE-014` | `PERFORMANCE` | 長大文書のスクロール・リサイズ最適化                         |
| `TC-PERF-015`  | `TC-PERFORMANCE-015` | `PERFORMANCE` | 表・コールアウトのレンダラー出力                             |
| `TC-PERF-017`  | `TC-PERFORMANCE-017` | `PERFORMANCE` | 脚注付き差分再描画・表紙保持・見出し走査省略                 |
