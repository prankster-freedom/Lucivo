# 作業計画: visual-design-style-director の見本画像の高品質化

最終更新: 2026-12-16（JST）

## 目的

`prankster-freedom/Lucivo` と `prankster-freedom/kumie` の共有スキル `.claude/skills/visual-design-style-director/` の見本画像（`references/samples/`）を、Web で調べた実例に基づいて高品質にする。各スタイル 3 枚程度。調べた結果と見本を比べ、定義ファイル（`references/<category>.md`）で不足していた記述も補う。

## 確定した方針（ユーザー指示）

- 素材: 歴史様式は**パブリックドメイン（PD）の実作品**（出典・作者・没年・ライセンスを確かめて明記）、現代のスタイルは**オリジナル描画**（HTML/CSS を Playwright で撮影、または SVG）。実在サービスの画面・著作権が残る作品は使わない。
- 画像形式: 指定がなければ **JXL**。SVG（ベクターの平面図形で十分なもの）・WebP（アニメーション等）のほうが適切な場合だけそれらを使う。
- 定義ファイル: 調査結果と見本を比べ、不足していた視覚特徴・代表事例（作品名・作家名・特徴の言葉）を補う。
- 進め方: **サブエージェントは使わない**。カテゴリ単位で区切り、1 カテゴリを仕上げたら両リポジトリの `canary` へ push し、次のカテゴリは**新しい会話**で本ファイルを読んで再開する。
- フィードバックのスキル反映: 見本画像の作り方・形式の規則を `knowledge-intake` スキル 4 章へ反映済み（第 0 段で実施）。
- コミット: 名義はユーザー本人（`prankster-freedom <65154426+prankster-freedom@users.noreply.github.com>`）、AI 署名なし。`.claude/` は共有ファイルのため、Lucivo で作って kumie へ同じ内容を写し、同じメッセージでコミットする。

## 進捗

| 段 | 対象 | 状態 |
| :- | :--- | :--- |
| 0 | 作業計画、フィードバックのスキル反映（knowledge-intake） | 完了 |
| 1 | graphic-historical（バウハウス、アール・デコ、アール・ヌーヴォー、ポップアート、メンフィス。ロシア構成主義はユーザー指示でスキルから削除済み） | 完了（canary の履歴整理後は Lucivo `acad9d2`・kumie `da9c674` の「visual-design-style-director スキルを追加する」1 コミットに統合済み。knowledge-intake の改定は別コミット） |
| 2 | digital-ui（14 スタイル） | 完了（Lucivo `b83c94e`・kumie `a5de322` を各 `canary` へ push 済み。JXL 36 枚＋SVG 6 枚＝42 枚、`digital-ui.md` に代表事例を追加） |
| 3 | trend-minimal（9 スタイル） | 未着手 |
| 4 | aesthetics-dark-cultural（7 スタイル） | 未着手 |

## 1 カテゴリの手順

1. 各スタイルを Web で調べる（代表作家・作品、決め手となる視覚特徴、PD の実作品があるか）。PD 画像は Wikimedia Commons の API でライセンスを確かめる。
2. 見本を 3 枚程度作る（PD 実作品・オリジナル描画の組み合わせ）。`references/samples/img/<スタイル>-<n>.<jxl|svg|webp>`。JXL は `uv run --with pillow --with pillow-jxl-plugin` で変換する。
3. 一覧を撮影して見た目を確かめる（特定の製品・作品の再現になっていないか、スタイルの決め手が見えるか）。
4. `references/samples/<category>.md` を更新（画像・見どころ・出典）。定義ファイルの不足を補う。
5. `node agents-support-tools/skill-lint/skill-lint.cjs`、`node tools/check-control-chars.cjs`、`node tools/check-doc-quality.cjs`。
6. Lucivo でコミット → kumie へ写してコミット → 両方の `canary` と作業ブランチへ push。本ファイルの進捗を更新して push。

## 段 1 で分かったこと（次の段で使う）

- **素材の取得先**: Wikimedia Commons の API は混雑時に「too many requests」で長く止まる。代わりに次が使える。
  - シカゴ美術館 API（`https://api.artic.edu/api/v1/artworks/search?q=...&fields=id,title,artist_title,date_display,is_public_domain,image_id`、画像は `https://www.artic.edu/iiif/2/<image_id>/full/843,/0/default.jpg`）。`is_public_domain: true` だけを使う（画像は CC0）。リシツキー等は米国基準で非 PD 扱い。
  - 米国議会図書館（`https://www.loc.gov/photos/?q=...&fo=json`）。Carol M. Highsmith の写真は「No known restrictions on publication」。
  - メトロポリタン美術館 API は `v1/search` が廃止され `v1.1/search`（`limit`・`offset`）に移行済み。
  - User-Agent には個人やリポジトリを特定する情報を入れない（例: `StyleSampleResearch/0.1`）。
- **作画**: HTML/SVG を Playwright（640×400）で撮影し、`uv run -q --with pillow --with pillow-jxl-plugin python -I tojxl.py <png のフォルダ> <img フォルダ>` で JXL（quality 85、effort 7、640×400 に収める）へ変換した。1 枚 10〜60 KB。Chromium 158 で JXL の表示を確認済み。
- **既存作品への類似の点検**: 描いた後に全枚を一覧で確かめる。段 1 では、実在ポスターの題名・構図（カッサンドルの客船や「Nord Express」、ウォーホルのスープ缶、リシツキーの赤い楔の構図、バウハウスの実在の標語）に寄った案を差し替えた。
- **検査**: Lucivo の `tools/check-control-chars.cjs` に `jxl`・`avif` を除外として追加済み。両リポジトリの `.gitattributes` に `*.jxl binary` を追加済み。
- **定義の更新**: 6 項目目「代表事例」を追加した（`SKILL.md` も 6 項目に更新済み）。段 2〜4 では各スタイルに代表事例を足し、調べた特徴を視覚特徴・プロンプトキーワード・NG 要素に補う。
- **見本集の書式**: `references/samples/graphic-historical.md` を手本にする（3 列の表に画像、下に番号付きの見どころ、実作品は出典 URL とライセンス）。

## 段 2 で分かったこと（次の段で使う）

- **素材**: 現代の UI スタイルに PD の実作品はなく、全 42 枚をオリジナル描画にした。段 3（trend-minimal）・段 4（aesthetics-dark-cultural）のうち歴史・文化系（日本趣味、ダークアカデミア等）は、段 1 と同様に PD の実作品（シカゴ美術館 API・LOC）を探す価値がある。
- **作画の方法**: スタイルごとに HTML（CSS のグラデーション・`backdrop-filter`・SVG フィルター）を 1 本の Node スクリプトに並べ、Playwright で 640×400 を撮影、`tojxl.py` で JXL へ変換した。平面図形だけで足りるもの（フラット・アイソメ）は SVG をそのまま出力した（アイソメは箱を 3 面の明度差で描く小関数）。スクリプトは作業場所（スクラッチ）にあり、リポジトリには入れていない。再利用するなら `work/` に置く。
- **形式の判断**: ぼかし・光沢・ノイズを含むものは JXL、ベタ塗りの図形は SVG。
- **点検で直した例**: 文字が枠からはみ出す（折り返し）、ゴーイー効果の高光が真っ白に潰れる、ノイズのフィルターが要素の外へ漏れる（`overflow:hidden` が必要）、グリッドの自動配置で行が増える。撮影後に必ず一覧で見る。
- **事実の裏取り**: Web 検索で確認できたのはニューモーフィズム（2019 年末の Dribbble、綴りは Plyuto）、Malewicz による命名、Brutalist Websites（Pascal Deville）、Frutiger Aero の由来と Bliss。オーロラ UI とエコ・ブルータリズムは原典を検証できず、定義にその旨を書いた。段 3・4 でも、未検証の事例は断定せず「検証できていない」と書く。
- **作業環境**: 開始時に作業ブランチが `canary` から外れており、`origin/canary` から作り直した。コミッターの設定（`user.name`・`user.email`）も毎回確かめる。

## 未解決（ユーザー判断待ち）

- なし。コミッターが `Claude` になっていた `canary` のコミット（依存更新 `480e3b5` と段 1 の 2 コミット）は、ユーザーの指示でユーザー名義に作り直し、`canary` を `46ee086` へ force push した（ツリーは変更前と一致）。`origin/main..origin/canary` のコミッターはすべてユーザー名義。再発防止として、両リポジトリのローカル設定（`user.name`・`user.email`）をユーザー名義にした。

## 再開時の注意

- 作業ブランチ: `canary` から分岐（現在は `claude/funny-dijkstra-bw21si`）。開始時に `git fetch origin canary` し、`canary` に新しいコミットがあればその上で作業する。
- コミット前に `git config user.name` がユーザー名義かを確かめる（コミッターも含む）。
- 本ファイルは orphan ブランチ `agent-notes/visual-design-samples`（Lucivo）にある。
