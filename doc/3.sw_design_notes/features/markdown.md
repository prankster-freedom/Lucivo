---
title: Lucivo 詳細設計書 MARKDOWN（Markdown 記法と文書の表示）
description: Markdown 要素の表示、YAML フロントマター、TeX 数式、コールアウト、脚注、絵文字、ローカル画像の詳細設計と、MARKDOWN ドメインの責務・統合契約・変更軸。
tags: ["Lucivo", "詳細設計", "MARKDOWN"]
---

# MARKDOWN（Markdown 記法と文書の表示）の詳細設計

要求: [markdown.md](../../1.SRS/features/markdown.md)（`FR-MARKDOWN-001`〜`010`）／アーキテクチャ: [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 5.3（`ARC-MARKDOWN-001`〜`007`）／主なソース: `src/ts/markdown/*`, `src/ts/emoji/index.ts`, `src/ts/ui/fragment-renderer.ts`

## 設計の 5 要素

### Functional Responsibilities

- ドキュメントシートの外観（高速モード・Visualモード）と、Markdown / GFM 要素の表示
- YAML フロントマター、TeX 数式（KaTeX）、コールアウト、脚注、絵文字のショートコード、フォルダ構成のツリー
- ローカル・フォルダ相対の画像の表示と、読み込めない画像の案内

### Encapsulated Knowledge

- Marked の拡張（数式・見出しの行番号・脚注・コールアウト）と DOMPurify のサニタイズ設定
- KaTeX の遅延読み込みとキャッシュ（KaTeX の出力はサニタイズにかけない）
- 文書モデル（`DocumentModel`、`DocBlock`）と増分の字句解析

### Subdomain Classification

Generic（揮発性: 低。ただし Marked / KaTeX などの版更新の影響を閉じ込める必要がある）。根拠は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.1。

### Integration Contracts

結合度の評価は [2.ARCHITECTURE.md](../../2.ARCHITECTURE.md) 4.2 が正本で、本書では再評価しない。

| 相手                                 | 方向                  | 強度      | 共有する知識                      | 契約の定義箇所     |
| :----------------------------------- | :-------------------- | :-------- | :-------------------------------- | :----------------- |
| Vendor（Marked / DOMPurify / KaTeX） | MARKDOWN → ライブラリ | Contract  | サニタイズとプレースホルダの境界  | `ARC-MARKDOWN-004` |
| `js/emoji.js`（遅延バンドル）        | MARKDOWN → 対応表     | Contract  | 辞書の参照                        | `ARC-MARKDOWN-007` |
| `MERMAID` / `VISUAL`（`diagram/*`、`math/plot.ts`） | MARKDOWN → Core | **Functional / Model（現状）** | 図枠の生成、補足グラフの描画の直接 `import` | `ARC 4.4` の Risk 4（Minor） |
| `FILEIO`（`folder-browser.ts`）      | MARKDOWN → FILEIO     | Intrusive | フォルダ内の内部 Map への直接参照 | Issue `#490`       |

### Change Vectors

次の変更は、MARKDOWN だけで済む。

- Marked・KaTeX の版更新、GFM 記法の追加（新しい拡張）
- コールアウトの種類・脚注の置き方・フロントマターの色分けの変更

## 適用範囲と色の決め方

| ID              | 項目       | 設計                                                                                                                                                     | 対応する要求      |
| :-------------- | :--------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| DD-MARKDOWN-010 | 適用範囲   | `style.css` の「Markdown 要素」の節で、`:is(.prose-doc, .exhibition-slab)` の子孫の要素に適用する。高速モードと Visualモードの本文で同じ定義を使う       | `FR-MARKDOWN-002` |
| DD-MARKDOWN-011 | 色         | 色は Light / Dark のデザイントークン（`--text-primary`, `--text-secondary`, `--text-muted`, `--panel-sub`, `--border-strong`, `--accent`）から取る。リンクの色はパレット（`--accent`）に連動する | `FR-MARKDOWN-002` |
| DD-MARKDOWN-012 | 線の色     | 引用の左線・水平線・コードの枠など、背景と見分ける必要がある線は `--border-strong` を使う。`--border-subtle` は使わない                                  | `FR-MARKDOWN-002` |
| DD-MARKDOWN-013 | 既存の定義 | 既存の `.prose-doc h1`, `.prose-doc h2`, `.exhibition-slab h2`, 表（`th`, `td`）の定義は変えない。`p` の下余白は、Visualモードの本文にも同じ値を適用する | `FR-MARKDOWN-001` |

- **背景（DD-MARKDOWN-012）**: Dark の Visualモードでは、本文のスラブの背景（`#1E293B`）と `--border-subtle`（`#1E293B`）が同じ色になり、線が見えなくなるため。

## 要素ごとの表示

| ID              | 要素                                | 表示 |
| :-------------- | :---------------------------------- | :--- |
| DD-MARKDOWN-020 | 見出し `h3` / `h4` / `h5`, `h6`     | `h3`: 1.05rem・太さ 700・`--text-primary`。`h4`: 0.95rem・太さ 700・`--text-primary`。`h5`, `h6`: 0.875rem・太さ 700・`--text-muted`。上余白 1.25〜1.5rem、下余白 0.5rem |
| DD-MARKDOWN-021 | 箇条書き・番号付きリスト            | `ul` は `disc`、入れ子は `circle`、さらに入れ子は `square`。`ol` は `decimal`。左余白 1.5rem で字下げする。記号・番号の色は `--text-muted` |
| DD-MARKDOWN-022 | タスクリスト                        | チェックボックスを含む項目（`li:has(> input[type="checkbox"])`）は記号を出さず、チェックボックスを記号の位置に置く。チェックボックスは `appearance: none` で既定の見た目を消し、`1.05rem` 角・角丸 5px・枠 1.75px（`--check-c` を 40% 混ぜた `--border-strong`）で描く。チェックしたものは地と枠を `--check-c` にし、`::after` に白で `--icon-task-check`（`AST-117`、`assets/icons/task-check.svg` と同一の data URI）を `mask` で塗る。`--check-c` は高速モードが `--accent`、Visualモードが `--vs-c1` |
| DD-MARKDOWN-023 | リンク                              | `--accent` の色、下線あり（下線との間隔 2px）。ポインターを重ねると下線を太くする |
| DD-MARKDOWN-024 | インラインコード                    | 等幅フォント（JetBrains Mono）・0.85em、背景 `--panel-sub`、枠 1px `--border-strong`、角丸 4px、色 `--text-primary` |
| DD-MARKDOWN-025 | コードブロック                      | `pre` に背景 `--panel-sub`、枠 1px `--border-strong`、角丸 10px、内側余白、横スクロールを付ける。`pre code` は DD-MARKDOWN-024 の背景・枠・余白を打ち消す |
| DD-MARKDOWN-026 | 引用                                | 左線 4px `--border-strong`、左の内側余白 1rem、色 `--text-secondary`（Dark で `--text-muted` は背景とのコントラストが不足するため）。入れ子の引用も同じ表示で、さらに字下げされる。背景は付けない |
| DD-MARKDOWN-027 | 表の列の寄せ                        | `th` / `td` の `align` 属性（Marked が出力する `left` / `center` / `right`）に合わせて `text-align` を指定する |
| DD-MARKDOWN-028 | 表の横幅収容と折り返し              | Marked のレンダラー（`setupMarkedBlocks()` の `renderer.table`、`markdown/block-renderers.ts`）が、Markdown の表を最初から `<div class="table-container">`（`width: 100%; max-width: 100%; overflow-x: auto;`）で包む。あわせて `th, td` の折り返しを `word-break: normal !important; overflow-wrap: break-word !important;`、セル内コード（`:is(th, td) code`）を `white-space: nowrap;` とし、識別子の途中改行を防ぎつつ多列の表をスラブ・文書の版面幅に収め、最小幅を下回る狭い画面では `.table-container` 内で横スクロールさせる。Markdown に直接書かれた HTML の `<table>` はレンダラーを通らないため、本文にあるときだけ（`runtime.rawHtmlBlocks`）、`renderApp()` が従来どおり `wrapTables()` で包む |
| DD-MARKDOWN-029 | 水平線                              | 枠線を消し、高さ 1rem・上下の余白 1.75rem。背景に、中央の幅 3.4rem を空けて両端へ透明に消える 1px の罫（`--border-strong` の `linear-gradient`）を引き、`::after`（幅 3rem・高さ 1rem、中央）に `--motif-hr-prism`（`AST-115`、`assets/motifs/hr-prism-divider.svg` と同一の data URI）を `mask` で置いて `--hr-c` で塗る。`--hr-c` は高速モードが `--accent`、Visualモードが `--vs-c1`。強制カラーモードでは、罫を `CanvasText` の 1px にし、飾りを `CanvasText` で塗る |
| DD-MARKDOWN-030 | 標準の HTML 要素                    | `details`: 枠 1px `--border-strong`・角丸 10px・内側余白。`summary`: 太さ 600・`--text-primary`・ポインター。`list-style: none` と `::-webkit-details-marker` の非表示で既定の三角を消し、`::before`（1rem 角）に `--icon-disclosure`（`AST-116`、`assets/icons/disclosure-chevron.svg` と同一の data URI）を `mask` で置いて `--details-c` で塗る。開くと `rotate: 90deg`（0.2s）。開閉は、`interpolate-size: allow-keywords` と `::details-content` の `block-size: 0 → auto`・`content-visibility`（`allow-discrete`）の 0.28s の遷移で動かす。`prefers-reduced-motion: reduce` と非対応のブラウザでは即時に開閉する。`--details-c` は高速モードが `--accent`、Visualモードが `--vs-c1` を文字色に寄せた色（地に `--vs-c1` を 4% 敷く）。`kbd`: 等幅フォント・枠 1px（下 2px）`--border-strong`・背景 `--panel-sub`。`mark`: Light は `#FDE68A`、Dark は `rgba(250, 204, 21, 0.35)` の背景に `--text-primary` の文字 |
| DD-MARKDOWN-031 | コールアウトの判定と出力（markdown/block-renderers.ts） | Marked のレンダラー（`setupMarkedBlocks()` の `renderer.blockquote`）は、引用の最初の段落の最初のテキストトークンが `ALERT_MARKER_RE`（`[!NOTE]`・`[!TIP]`・`[!IMPORTANT]`・`[!WARNING]`・`[!CAUTION]`、大文字・小文字を問わない、後ろは改行か終わり）に一致するものだけを、`div.md-alert.md-alert-<種類>`（`role="note"`）として出力する。マーカーの文字（と直後の `br`）を除き、見える文字も画像・数式もなくなった最初の段落を除き、先頭に題の行 `p.md-alert-title`（アイコン `span.md-alert-icon` とラベル `Note` など）を置いて、引用の残りを続ける。マーカーでない引用は、標準の描画に任せる（`false` を返す）。出力した HTML は、ほかの HTML と一緒に 1 回だけサニタイズされる。Visualモードでは、HTML をつくる時点で `div.md-alert` になっているため、雛形の判定の前に置き換わっている。Markdown に直接書かれた HTML の `<blockquote>` はレンダラーを通らないため、本文にあるときだけ（`runtime.rawHtmlBlocks`）、従来の `decorateAlerts(container)`（サニタイズ後の DOM の書き換え）が同じ判定で置き換える |
| DD-MARKDOWN-032 | コールアウトの表示（css/style.css） | `.md-alert` は `--alert-c`（種類ごとの意味の色。Light: `#2563EB`・`#059669`・`#7C3AED`・`#D97706`・`#DC2626`、Dark: `#60A5FA`・`#34D399`・`#A78BFA`・`#FBBF24`・`#F87171`）を持ち、左線 4px `--alert-c`、背景は `--alert-c` を 7%（Dark は 10%）混ぜた色、角丸 `0 10px 10px 0`、色 `--text-secondary`。題の行は JetBrains Mono・0.72rem・700・字間 0.14em・`text-transform: uppercase`、色 `--alert-ink`（Light は `--alert-c` 72% に `#0F172A` を混ぜる、Dark は `--alert-c`）。アイコンは `:root` の `--icon-alert-*`（`assets/icons/alert-*.svg` と同一の data URI）を `mask` で読み込み、1.4em 角を `--alert-c` で塗る |
| DD-MARKDOWN-033 | コードブロックのシンタックスハイライト（`markdown/syntax-highlight.ts`、`#330`） | `setupMarkedBlocks()` の `renderer.code` で `highlightCodeSyntax(text, lang)` を呼び出し、言語ファミリ（C 系 / JS / TS / Python / Shell / JSON / YAML / HTML・XML / CSS / SQL / Diff / Markdown）に応じて構文トークンを `<span class="hl-<種別>">`（`kw` / `str` / `num` / `cmt` / `fn` / `type` / `attr` / `op`）で包んで出力する。外部ライブラリ（highlight.js 等）を追加しないため配布物の容量を増やさず（`NFR-006`, `NFR-008`）、`public/vendor/` や `EXPORT_URLS` の 3 か所同期の負担も生じない。またテキストノードの文字を一切増減させないため、`code.textContent` によるワンクリックコピーや `TC-VISUAL-012` の文字・タグ数一致をそのまま保つ。配色は `typography.css` で高速モード Light / Dark の `--hl-*` を定義し、`visual-widgets.css` の `.exhibition-slab pre.vs-code-block` で Visualモードの `--vs-c1`〜`--vs-c4` と `color-mix(in oklab, ...)` によりスタイル・トーン・外観（Light / Dark・ステージ発表）に連動させる |

- **背景（DD-MARKDOWN-022・029・030、#197）**: 1px の直線・ブラウザ既定の三角・OS 既定のチェックボックスは、展示パネルの中で簡易ビューアーの部品に見える。素材は `mask` で使い、色を CSS の変数で塗るため、外観（Light / Dark）・パレット・Visualモードのスタイルに 1 つの素材で追従する。チェックマークを枠線の回転で描いていた Visualモードの描き方は、高速モードと形をそろえるために共通の `mask` の描き方へ移した。開閉の遷移を `::details-content` で書くのは、JavaScript で高さを測らずに済み、非対応のブラウザでは規則ごと無視されて即時の開閉に戻るため。
- **背景（DD-MARKDOWN-026）**: コールアウト（`DD-MARKDOWN-032`）は、意味の色の左線と背景を持つ。引用は背景を付けず灰色の左線にして、コールアウトと見分けられるようにする。
- **背景（DD-MARKDOWN-028・031、#287）**: 表の包みとコールアウトは、以前は、HTML を作ってサニタイズして DOM に入れたあとに、DOM を走査して書き換えていた。DOM を書き換える方式は、Marked の版を上げても影響を受けにくく、判定が引用の最初の文字だけで済むという理由で選んだ。しかし、文書が大きいほど、すべての `table`・`blockquote` を探す走査と、要素の HTML の定義が 2 段に分かれることの保守の手間が増える。数式・絵文字・脚注は、すでに Marked の拡張で文字列の段階で出力している前例があるため、表の包みとコールアウトも、レンダラーで最初から出力する方式に改めた。解析（トークナイザー）は変えず、標準の引用・表として解析した結果のトークンを使うため、Marked の版を上げても影響を受けにくい点は保つ。判定は引用の最初のトークンだけを見るため、入力のたびの描画（`NFR-006`）を重くしない。出力した要素は、アプリが決めたクラスと文字だけを持ち、ほかの HTML と一緒にサニタイズされる（`role`・`aria-hidden` はサニタイザーの既定で許可されるため、許可の追加は要らない）ため、安全性（`NFR-003`）を損なわない。Visualモードで雛形の判定の前に置き換わるのは、`blockquote` のままだとコールアウトだけの章がステートメント型（`DTP-VTPL-050`）になるため。**採らなかった案**: 図の枠（`.lucivo-slot` の置き換え）も同じ増分でレンダラーへ移す案。図の枠は、SVG のキャッシュの状態（描画済みか描画待ちか）で中身が変わる。HTML に含めると、差分の再描画（#235）がブロックの HTML をキャッシュする前提（キャッシュの状態によらず HTML が同じ）が崩れるため、別の増分で扱う。
- **背景（DD-MARKDOWN-032）**: ラベルは小さな太字のため、Light で意味の色をそのまま使うと琥珀（`#D97706`）などは白地とのコントラストが不足する。濃紺を混ぜて読みやすさを確保する。ラベルの文字を DOM で大文字にしないのは、コピーした文字が `NOTE` のように叫び調にならないようにするため。
- **背景（DD-MARKDOWN-027）**: 既存の `th, td { text-align: left; }` が `align` 属性より優先され、すべて左寄せになっていた。属性セレクタ（`td[align="center"]` など）は詳細度が高いため、既存の定義を変えずに上書きできる。
- `sub` / `sup`、`strong`、`em`、`del` は、Tailwind の Preflight が初期化しない（または表示用の値を定義している）ため、追加の定義は不要。

## 同梱サンプル（`notation_sample.md`）

| ID              | 項目      | 設計 | 対応する要求      |
| :-------------- | :-------- | :--- | :---------------- |
| DD-MARKDOWN-040 | HTML の例 | 7 章の HTML の例は、`class` 属性を使わず、`details` / `summary`、`kbd`、`mark`、`sub` / `sup` の標準の要素で書く。いずれも DOMPurify の既定の許可対象 | `FR-MARKDOWN-002` |

## ローカルの画像

| ID              | 項目                                   | 設計 |
| :-------------- | :------------------------------------- | :--- |
| DD-MARKDOWN-050 | 無害化で画像の `src` の `file:` を残す | `setupLocalImages()` で、DOMPurify の `uponSanitizeAttribute` フックを足す。`img` の `src` だけを対象に、`toLocalImageUrl()` が直せた値（`file://` の URL）を `setAttribute()` で書き戻し、`forceKeepAttr` を立てて残す。直せない値（相対パス、`https:`、`data:`、`javascript:` など）は何もせず、DOMPurify の既定の判定に任せる |
| DD-MARKDOWN-051 | 読み込めない画像の表示                 | `document` の `error` をキャプチャの段階で受け取り（`error` は泡立たない）、`#preview-scroll` の中の `img` を、枠（`.img-missing`）に置き換える。枠には「画像を読み込めません」、`src`（等幅）、相対パスのときは案内（`.img-missing-hint`。「フォルダを開く…」で開くか、絶対パスで書く）を入れ、`role="img"` と `aria-label`（alt または src）を付ける。描き直しで元の `img` に戻り、再び読み込みを試す |
| DD-MARKDOWN-052 | パスの直し方（`toLocalImageUrl()`）    | `\` と、Marked が URL の `\` を変えた `%5C` を `/` にそろえてから判定する。ドライブ名で始まる（`^[a-z]:/`）→ `file:///` を前に付ける。`//` で始まり、元の値に `\` か `%5C` がある（ネットワーク上のパス）→ `file:` を前に付ける。`file://` で始まる → そのまま。それ以外 → `null`（直さない）。`/` で始まる絶対パスは、DOMPurify が既定で許し、`file://` の `index.html` から見た絶対パスとして読み込まれるため、直さない |
| DD-MARKDOWN-053 | HTML で直に書いた画像                  | 段落に入らない `<img>`（HTML ブロック）は、`:is(.prose-doc, .exhibition-slab) > img` で `display: block`・上下 `0.75rem` の余白・`max-width: 100%` にする。前後の段落と画像がくっつかないようにする |

- **背景（DD-MARKDOWN-050、forceKeepAttr と setAttribute）**: DOMPurify（3.4）は、フックで `forceKeepAttr` を立てると、`attrValue` を属性に書き戻さずに次の属性へ進む。そのため、直した URL はフックの中で `setAttribute()` で書き込む。
- **背景（DD-MARKDOWN-050、画像だけに許す理由）**: リンクの `file:` を許すと、クリックでローカルのファイルを開かせる誘導ができる。画像は表示するだけのため、`src` に限る。
- **背景（DD-MARKDOWN-051）**: 読み込めない画像は、ブラウザが代わりの文字を細い 1 行で出すだけで、壊れた画像の印も出ない。どの画像が、どのパスで読み込めなかったかを、利用者が文書を直せるように示す。

## フォルダ構成のツリー（`DD-MARKDOWN-060`〜`064`）

| ID              | 項目                 | 設計                                                                                                                                                                                                                                                                                                                                                                                                                                                                | 対応する要求      |
| :-------------- | :------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------- |
| DD-MARKDOWN-060 | 対象の判定           | `renderApp()` のトークンの処理で、Mermaid 以外のトークンを `treeTokenFor(token)` に渡す。コードブロックは、言語名が `TREE_LANGS`（`tree` / `filetree` / `dirtree`）なら `parseTreeText(text, 'tree')`、言語名がなければ `'code'`。段落は `parseTreeText(raw, 'paragraph')`。ツリーと読めたら、`buildTreeHtml()` の HTML を `type: 'html'` のトークンにして差し替える。見出しの元の行（`DD-WORKSPACE-060`）は、差し替える前のトークンの `raw` で数えるため、ずれない | `FR-MARKDOWN-007` |
| DD-MARKDOWN-061 | 行の読み方           | `splitTreeLine()` は、行の先頭から、空白（全角は 2 列）、縦線（`│` `┃` `\|`）、枝（`├` `┣` `└` `┗` `+` `` ` ``、`\` と `\|` は後ろに横線が続くときだけ）、枝の後の横線（`─` `━` `-`）を読み、最初の枝の列（`branchCol`）、字下げ、ASCII の記号を使ったか、名前を返す。縦線だけの行は飛ばす。枝の後に名前がない行は、ツリーではないとみなす                                                                                                                          | `FR-MARKDOWN-007` |
| DD-MARKDOWN-062 | 階層と種類           | 枝のある行の列を小さい順に並べ、何番目かを深さ（1〜）にする。枝のない行は深さ 0（根）。枝が 1 つもなく、言語名が `tree` のときは、字下げの量を小さい順に並べて深さにする。深さは 1 段ずつしか深くならないようにそろえる。行末の注釈は `TREE_NOTE_RE` で分ける。種類は `treeNodeKind()`（末尾の `/` か子があればフォルダ、拡張子、拡張子のないよく使うファイル名、言葉の順）                                                                                         | `FR-MARKDOWN-007` |
| DD-MARKDOWN-063 | 線の決め方と HTML    | 各ノードについて「後に同じ深さの兄弟があるか」（`hasNextSibling`）を求める。行ごとに、祖先の段は、その祖先に兄弟が続くなら縦線（`is-pipe`）、続かなければ空き（`is-blank`）、自分の段は、兄弟が続くなら `is-tee`、最後なら `is-end` の `.md-tree-g` を並べる。行は `.md-tree-row`（`is-root`、省略の行は `is-ellipsis`）に、アイコン（`.md-tree-icon.is-<種類>`）と名前（`.md-tree-name`。`escapeHtml()` で入れる）を置く。注釈が 1 つでもあれば `.has-notes` を付け、行ごとに `.md-tree-note` を続けて 2 列の grid にする | `FR-MARKDOWN-007` |
| DD-MARKDOWN-064 | 線とアイコンの描き方 | 線は `.md-tree-g` の `::before`（縦線。`is-end` は上半分と角）と `::after`（横線）の枠線で描く。アイコンは、コールアウトと同じく、データ URI の SVG を `mask` にして `background` の色で塗る（`DD-MARKDOWN-032`）。全角の空白は、見えない文字を直接書かないよう `String.fromCharCode(0x3000)` で持つ（`npm run lint`）                                                                                                                                              | `FR-MARKDOWN-007` |

- **背景（DD-MARKDOWN-060、段落も対象にする理由）**: Markdown では、罫線の行を空行なしで続けると 1 つの段落になり、行が改行なしでつながって表示される。段落のままでは読めないため、段落も対象にした。自動の判定は、罫線の行が 2 行以上あり、1 行目が根で、すべての行がツリーの行と読めるときだけにして、文章を誤ってツリーにしないようにした。
- **背景（DD-MARKDOWN-062、列で深さを決める理由）**: 罫線の書き方は、`├── `（4 列で 1 段）と `├`（1 列で 1 段）のように、1 段の幅が文書ごとに違う。枝の記号の列を並べて何番目かを数えれば、幅によらず深さが決まる。

## GFM の脚注（`DD-MARKDOWN-065`〜`068`）

| ID              | 項目       | 設計                                                                                                                                                                                                                                                                                                                                                                                       | 対応する要求      |
| :-------------- | :--------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| DD-MARKDOWN-065 | 脚注の定義 | `footnoteDef`（`src/ts/markdown/footnotes.ts`）は、Marked のブロックの拡張。行頭の `[^label]:` から、字下げした続きの行までを 1 つの定義にし、本文をインラインのトークンにして記録する。描画は空（一覧は DD-MARKDOWN-067 で別に作る）。コードブロックの中は、Marked がコードとして先に読むため定義にならない                                                                               | `FR-MARKDOWN-008` |
| DD-MARKDOWN-066 | 脚注の参照 | `footnoteRef` は、インラインの拡張。`[^label]` のうち、定義のあるものだけを参照にする。定義のない `[^x]` は本文の文字のまま。インラインコードの中は、コードのトークンが先に読むため参照にならない                                                                                                                                                                                          | `FR-MARKDOWN-008` |
| DD-MARKDOWN-067 | 番号と一覧 | `applyFootnotes(tokens, splitAtH2)` が、トークンの列を先頭から順に調べ、参照に番号（最初に参照された順）・何回目か・どの章か（`seg`）を付ける。一覧のブロック（`.lucivo-footnotes`、項目 `.fn-item`）を、Visualモードは各章の最後のトークンの後に、高速モードは文書の最後に挿入する。`parseMarkdownAndMermaidSlots()` が、描画のたびに `resetFootnotes()` で前の文書の定義を捨ててから呼ぶ | `FR-MARKDOWN-008` |
| DD-MARKDOWN-068 | 章への組み込みとリンク | `buildVisualStageHtml()` は、章の中の `.lucivo-footnotes` を雛形の判定の前に取り外し、章の本文の後ろ（操作バーの前）に付け直す（脚注の有無で雛形が変わらないように）。ID は `fn-<番号>-<章>`・`fnref-<番号>-<何回目>` とし、章をまたいで同じ脚注を再掲しても重複しない。`#fn-…`・`#fnref-…` のリンクは、`setupDocumentLinks()` が既定の動作を止め、その要素までプレビューを送る | `FR-MARKDOWN-008` |

- **背景（DD-MARKDOWN-065〜067、自前の拡張にした理由）**: 変換部品の Marked は公式の脚注の拡張を持たない。外部の拡張を同梱すると、`public/vendor/` と `EXPORT_URLS`（`AGENTS.repo.md` 7 章）の 3 か所を揃えて保守する費用が増える。脚注の仕様は小さい（参照と定義と番号）ため、自前で持つ。
- **背景（DD-MARKDOWN-067、一覧を `ol` にしない理由）**: Visualモードの標準の `ol` は、番号を CSS のカウンターで振り直す（`vs-ol`）。脚注は文書の通しの番号（章によって 2 番から始まる）を保つ必要があるため、`div` の並びにして番号を文字で出す。

## 絵文字のショートコード（`DD-MARKDOWN-069`〜`071`）

| ID              | 項目                   | 設計                                                                                                                                                                                                                                                                                  | 対応する要求      |
| :-------------- | :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------- |
| DD-MARKDOWN-069 | ショートコードの拡張   | `emojiShortcode`（`src/ts/markdown/emoji.ts`）は、Marked のインラインの拡張。`:名前:` のうち、名前に英字を含むもの（と `100`・`1234`・`+1`・`-1`）だけを対象にする（時刻の `:30:` を除く）。表を読み込み済みなら、絵文字の `span`（`.lucivo-emoji`、`role="img"`）を出し、表にない名前は元の文字にする。未読み込みなら、元の文字を入れた置き場所（`.lucivo-emoji-pending`）を出す。コード・URL の中は、Marked が先にコード・URL として読むため対象にならない | `FR-MARKDOWN-009` |
| DD-MARKDOWN-070 | 表の読み込みと置き換え | 置き場所が描画の結果にあるときだけ、`renderEmoji()` が `loadLibrary('emoji')`（`js/emoji.js`）を読み込み、置き場所を絵文字に置き換える。表にない名前は包みを外して文字に戻す。読み込めなければ元の文字のまま。数式（`renderMath`）と同じ流れで、`renderApp()` の後処理に置く          | `FR-MARKDOWN-009` |
| DD-MARKDOWN-071 | 表の入手元と同梱       | 表は GitHub と同じ gemoji（npm、MIT）。`src/ts/emoji/index.ts` が `window.LucivoEmoji.lookup()` を公開し、`tools/build-app.cjs` の `LAZY_ENTRIES` が `js/emoji.js`（約 52KB）にまとめる。`public/vendor/` と `EXPORT_URLS` には足さない（書き出す HTML には変換後の絵文字が入るため） | `FR-MARKDOWN-009` |

- **背景（DD-MARKDOWN-069、数字だけの名前を除く理由）**: 文書には時刻（`10:30:15`）が多い。数字だけの `:30:` を対象にすると、絵文字を使わない文書でも表の読み込みが起きる。
- **背景（DD-MARKDOWN-071、遅延読み込みにした理由）**: 表は約 52KB あり、絵文字を使わない文書の起動に乗せる必要がない（`NFR-006`）。整形（`formatter.js`）と同じ、必要なときだけ読む部品の構成に合わせる。

## プレビューの幅の設定（`DD-MARKDOWN-072`〜`073`）

| ID              | 項目                     | 設計                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 対応する要求      |
| :-------------- | :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------- |
| DD-MARKDOWN-072 | 幅の式と適用             | 幅の式は CSS（`src/css/typography.css`）が持つ。`<html>` の `data-preview-width`（`fit`・`width`・`height`。標準は属性なし）で切り替え、Canvas エリアの大きさを `--preview-area-w` / `--preview-area-h` で受ける。紙面の比率 `--preview-page-ratio` は 1.6（16:10）。`fit` は `min(エリアの幅, エリアの高さ × 比率)`、`width` はエリアの幅、`height` はエリアの高さ × 比率を、`.prose-doc` の `width` にする（`max-width` は外す）。3 つとも、`#standard-doc-wrapper` の `padding` を 0、カードの角丸を 0 にする。`@media screen` の中に書き、印刷は変えない | `FR-MARKDOWN-010` |
| DD-MARKDOWN-073 | 選択の保存とエリアの測定 | `src/ts/ui/preview-width-setting.ts` が、「その他（アプリ設定）」の選択（`#setting-preview-width`）を localStorage の `lucivo-preview-width` に保存し、起動時に読んで属性を付ける。標準は保存を消す。保存・読み出しの失敗は標準に戻す。`#preview-scroll` の `clientWidth` / `clientHeight`（縦スクロールバーを除いた内側）を `ResizeObserver` で測り、`--preview-area-w` / `--preview-area-h` に写す。変更時は `resize` を送り、図の収まり（Fit）に幅の変化を測り直させる | `FR-MARKDOWN-010` |

- **背景（DD-MARKDOWN-072、式を図の倍率にそろえた理由）**: 図の倍率（`FR-MERMAID-004`）は、Fit が全体、1:n が横、n:1 が縦を、描画領域に合わせる。本文カードも同じ 3 通りにすると、操作の考え方が同じになる。固定の割合（当初案の枠の 90%）は、この考え方と合わず、採らなかった。
- **背景（DD-MARKDOWN-072、`padding` を 0 にする理由）**: 「エリアにちょうど合う」を、カードの外形で成り立たせるため。余白を残すと、エリアの幅や高さより小さくなる。
- **背景（DD-MARKDOWN-073、CSS だけで測らない理由）**: エリアの高さは、`height: 100%` の連鎖や `cqh`（コンテナの `size` 指定が要り、`flex` の枠の大きさに影響する）では安定しないため、`ResizeObserver` で測る。
- **背景（DD-MARKDOWN-072、Visualモードなどを変えない理由）**: Visualモードは誌面の幅（`--visual-page-width`）、発表モードと印刷はページの幅（`--page-width`）で、版面の比率を保つ設計のため。

## YAML フロントマター：処理の流れ

```mermaid
flowchart TD
  A["renderApp()"] --> B["splitFrontMatter(エディタの内容)"]
  B --> C{"フロントマターがあるか"}
  C -->|ない| D["文書全体を本文として Marked に渡す"]
  C -->|ある| E["残りの部分を本文として Marked に渡す"]
  E --> F{"state.showFrontMatter"}
  F -->|OFF| G["フロントマターは表示しない"]
  F -->|ON| H["buildFrontMatterHtml(YAML) を本文の HTML の先頭に付ける"]
  D --> I["DOMPurify でサニタイズ → 表示"]
  G --> I
  H --> I
```

## YAML フロントマター：設計

| ID              | 項目        | 設計                                                                                                                                                                                                                                                           | 対応する要求      |
| :-------------- | :---------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| DD-MARKDOWN-080 | 切り出し    | `splitFrontMatter(text)` は、正規表現 `^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?(?:---\|\.\.\.)[ \t]*(?:\r?\n\|$)` で文書の先頭だけを調べる。一致したら `{ yaml, body }`（`body` は一致した部分より後ろ）、一致しなければ `{ yaml: null, body: text }` を返す        | `FR-MARKDOWN-003` |
| DD-MARKDOWN-081 | 空のフロントマター | `---` と `---` の間が空の場合も、フロントマターとして切り出す（中身が空の枠を表示する）                                                                                                                                                                 | `FR-MARKDOWN-003` |
| DD-MARKDOWN-082 | 表示の状態  | `state.showFrontMatter`（初期値 `false`）で保持する。モードの切替では変えない                                                                                                                                                                                  | `FR-MARKDOWN-003` |
| DD-MARKDOWN-083 | 切替ボタン  | ヘッダー右側に `#btn-front-matter`（表示は「YAML」、`aria-pressed`）を置く。押すと `state.showFrontMatter` を反転し、`aria-pressed` と見た目（`is-active`）を更新して `renderApp()` を呼ぶ                                                                     | `FR-MARKDOWN-003` |
| DD-MARKDOWN-084 | 表示の HTML | `buildFrontMatterHtml(yaml)` は `<section class="front-matter"><div class="front-matter-label">Front Matter</div><pre class="front-matter-body"><code>…</code></pre></section>` を返す。`code` の中は行ごとに DD-MARKDOWN-085 で色分けした HTML を改行でつなぐ | `FR-MARKDOWN-003` |
| DD-MARKDOWN-085 | 色分け      | 行ごとに、コメント行（`#` で始まる）→ `span.fm-comment`、キーの行（`キー:` の形。先頭の `- ` を含んでもよい）→ キーを `span.fm-key`、値を `span.fm-value`、それ以外の行（複数行の値の続きなど）→ `span.fm-value` とする。行の字下げはそのまま残す。各部分は `escapeHtml` でエスケープしてから `span` で囲む | `FR-MARKDOWN-003`, `NFR-003` |
| DD-MARKDOWN-086 | サニタイズ  | 本文の HTML の先頭に付けてから、本文と一緒に DOMPurify でサニタイズする（`class` は許可済み）                                                                                                                                                                  | `NFR-003`         |
| DD-MARKDOWN-087 | 見た目      | 枠は本文の前に置き、背景 `--panel-sub`、枠 1px `--border-strong`、角丸 10px。ラベル「Front Matter」は等幅・大文字・`--text-muted`。キーは `--accent`、値は `--text-primary`、コメントは `--text-muted` で斜体にしない                                          | `FR-MARKDOWN-003` |

- **背景（DD-MARKDOWN-080）**: 文書の途中の `---` を誤ってフロントマターにしないよう、文書の先頭だけを調べる。閉じの行がない場合に一致させないのは、先頭の水平線（`---` の後に本文が続く文書）を誤って隠さないため。
- **背景（DD-MARKDOWN-085）**: YAML の完全な解析はしない（アーキテクチャ 5.3（`ARC-MARKDOWN-003`））。行単位の色分けでも、キー・値・コメントを見分ける目的には足りる。色分けの誤り（たとえば値の中の `:`）は、表示の色が変わるだけで、内容は書いたとおりに表示される。
- Visualモードでは、フロントマターの枠は最初のスラブ（最初の `h2` より前の内容）に入る。`h1` はヒーローに移るため、枠はスラブの先頭に表示される。

## 数式：処理の流れ

```mermaid
flowchart TD
  A["renderApp()"] --> B["marked.lexer()：数式の拡張（DD-MARKDOWN-091, 092）で数式トークンを作る"]
  B --> C["marked.parser()：数式トークンを置き場所の要素に変換する（DD-MARKDOWN-093）"]
  C --> D["DOMPurify でサニタイズする"]
  D --> E["表示する側のコンテナに HTML を設定する"]
  E --> F["renderMath(container)：置き場所に KaTeX で描画する（DD-MARKDOWN-100）"]
```

## 数式：検出（Marked の拡張）

| ID              | 項目           | 設計                                                                                                                                                                                           | 対応する要求      |
| :-------------- | :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| DD-MARKDOWN-090 | 登録           | `marked.use({ extensions: [mathBlock, mathInline] })` で、アプリの起動時に 1 回だけ登録する                                                                                                    | `FR-MARKDOWN-004` |
| DD-MARKDOWN-091 | ブロック数式   | ブロックレベルの拡張 `mathBlock`。行頭の `$$` から、`$$` だけの行（または行末の `$$`）までを 1 つのブロック数式とする。正規表現: `^\$\$[^\S\n]*\n?([\s\S]+?)\n?[^\S\n]*\$\$[^\S\n]*(?:\n+\|$)` | `FR-MARKDOWN-004` |
| DD-MARKDOWN-092 | インライン数式 | インラインレベルの拡張 `mathInline`。`$$…$$` はディスプレイ数式、`$…$` はインライン数式とする。`$…$` は、開きの直後と閉じの直前が空白でなく、閉じの直後が数字でない場合だけ数式とする。数式の中身にはバッククォートを含めない。正規表現: ``^\$\$((?:\\.\|[^\\$`])+?)\$\$`` と ``^\$(?!\s)((?:\\.\|[^\\$`\n])+?)(?<!\s)\$(?!\d)`` | `FR-MARKDOWN-004` |
| DD-MARKDOWN-093 | 置き場所の要素 | ブロック数式は `<div class="lucivo-math" data-display="true" data-tex="…">…</div>`、インライン数式は `<span class="lucivo-math" data-display="false" data-tex="…">…</span>`。属性値と中身は HTML エスケープした TeX の原文（`$` を含む）とする | `FR-MARKDOWN-004`, `NFR-003` |

- `\$` は、Marked の既定のエスケープ処理（`\` の後の記号を文字にする）で `$` になる。数式の拡張は `\` で始まる位置に一致しないため、追加の処理は不要。
- インラインコード・コードブロック（Mermaid のブロックを含む）は Marked がコードとして先に切り出すため、その中の `$` は数式の拡張にかからない。
- ただし、インラインの拡張は文の前から順に試されるため、コードより前にある `$` から、後ろのインラインコードの中の `$` までを 1 つの数式として拾うおそれがある（例: ``$10 のように `$` は``）。数式の中身にバッククォートを含めないことで防ぐ。TeX の数式でバッククォートを使うことはまれなため、制約として許容する。
- 拡張の `start()` で次の `$` の位置を返し、Marked の通常の文字列処理が `$` を読み飛ばさないようにする。

## 数式：描画

| ID              | 項目             | 設計                                                                                                                                                            | 対応する要求      |
| :-------------- | :--------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------- |
| DD-MARKDOWN-100 | `renderMath(container)` | `renderApp()` が表示する側のコンテナに HTML を設定した直後に呼ぶ。コンテナ内の `.lucivo-math` ごとに `katex.render(tex, el, { displayMode, throwOnError: false, trust: false, output: 'htmlAndMathml' })` を呼ぶ | `FR-MARKDOWN-004`, `NFR-003` |
| DD-MARKDOWN-101 | 誤りのある数式   | `throwOnError: false` により、KaTeX は誤りのある数式を、原文と誤りの内容を示す赤字（`.katex-error`）で表示する。他の数式・本文の描画は続ける                    | `FR-MARKDOWN-004` |
| DD-MARKDOWN-102 | 遅延読み込みとキャッシュ | KaTeX は、置き場所が初めて現れたときに `loadLibrary('katex')` で JavaScript と CSS を読み込み、読み込み後に描画し直す。描画結果は `katex.renderToString()` の結果を TeX と表示形式ごとに `mathCache` に保存し、入力のたびに描画し直さない | `NFR-006` |
| DD-MARKDOWN-103 | KaTeX がない場合 | `window.katex` がない場合は何もしない。置き場所の中身（TeX の原文）がそのまま表示される                                                                         | `FR-MARKDOWN-004` |
| DD-MARKDOWN-104 | 表示             | ブロック数式は中央寄せで上下に余白を取り、横に長い場合は横スクロールする（`.lucivo-math[data-display="true"]`、`overflow-x: auto`）。文字色は本文の色を継承する | `FR-MARKDOWN-004` |

- `trust: false` により、`\href` や `\htmlClass` などの、リンクや任意の属性を生成するコマンドは描画されない（KaTeX の既定）。
- KaTeX の CSS（`katex.min.css`）は `index.html` の `<head>` で読み込む。CSS はフォントを CSS からの相対パスで読み込むため、`public/vendor/katex/` に CSS とフォントを一緒に置く。

## 実装上の注意

コードからは読み取りにくい点と、過去にはまった点。変えるときに確かめる。

- **表の包みとコールアウトの出力**: Markdown の表とコールアウトは、Marked のレンダラー（`setupMarkedBlocks()`、`markdown/block-renderers.ts`）が最初から出力する。DOM を書き換える `wrapTables()`・`decorateAlerts()` は、Markdown に直接書かれた HTML の `<table>`・`<blockquote>` がある文書のためだけに残してあり、`renderApp()` が本文を調べて立てる `runtime.rawHtmlBlocks`（`noteRawHtmlBlocks()`）が偽のときは何もしない。レンダラーを足す・上書きするときは、`renderer.table` と `renderer.blockquote` を上書きしないこと。上書きすると、表の枠とコールアウトが出力されない（`DD-MARKDOWN-028`・`DD-MARKDOWN-031`）。コールアウトは HTML をつくる時点で `div.md-alert` になるため、Visualモードの雛形の判定（`buildVisualStageHtml()`）より前に置き換わっている。判定の後に動かすと、コールアウトだけの章がステートメント型になる。
- **サニタイズの順序**: 本文とフロントマターの HTML は DOMPurify を通してから DOM に入れる。KaTeX の数式だけは、サニタイズ後に置き場所へ描画する（KaTeX の出力はサニタイズで崩れるため、`DD-MARKDOWN-100`）。
- **サンプルとテスト**: `samples/notation_sample.md` の図の並び（1 つ目がフローチャート、など）と、章の雛形（冒頭はリード、2 章・26 章は要点カード、など）を前提にしたテストがある。図や章を追加・削除したら、`tests/e2e.cjs` とテスト仕様の対応する TC も見直す。
- **初期化されたスタイル**: Tailwind の Preflight と、`src/css/tokens.css` の `* { margin: 0; padding: 0; }` で、ブラウザ標準のスタイルは消えている。新しく表示する要素には、余白や見た目を明示する（`DD-MARKDOWN-010`）。
- **本文の要素**: 高速モードと Visualモードの両方に効くよう `:is(.prose-doc, .exhibition-slab)` で書く。
- **線の色**: 背景と見分ける線には `--border-strong` を使う。Dark の Visualモードでは `--border-subtle` がスラブの背景と同じ色になる（`DD-MARKDOWN-012`）。
- **コールアウトのアイコン**: `assets/icons/alert-*.svg`（`AST-113`）と同一の定義を、`:root` の `--icon-alert-*` に data URI で持つ（`file://` の CORS のため。モチーフと同じ理由）。アイコンを直すときは、素材のファイルと data URI の両方を直す（`DD-MARKDOWN-032`）。
- 絵文字の対応表（`js/emoji.js`）は、起動時に読み込まない（`NFR-006`）。`src/ts/markdown/emoji.ts` が、`:名前:` の形が文書に現れたときだけ `loadLibrary('emoji')` で読み込む。
- 生成物は `public/js/` の中のため、コミットしない。`gemoji` のライセンス（MIT）は `node_modules` に残る。ライブラリの更新は、`package.json` の版を上げて `npm run build` し、`TC-MARKDOWN-028` を通す。
- HTML の書き出しは、置き換えた後の絵文字をそのまま含むため、配布先に表は要らない（`EXPORT_URLS` に足さない）。
