# Lucivo Markdown Presenter for VS Code

[English](#english) | [日本語](#日本語)

<p align="center">
  <img src="https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/doc/images/readme/visual-cover.en.png" alt="Lucivo Visual Mode" width="49%">
  <img src="https://raw.githubusercontent.com/prankster-freedom/Lucivo/main/doc/images/readme/visual-cards.en.png" alt="Lucivo Visual Mode cards" width="49%">
</p>

## English

Preview the Markdown file you are editing in [Lucivo](https://github.com/prankster-freedom/Lucivo), the exhibition-grade Markdown viewer, without leaving VS Code.

### Usage

1. Open a Markdown file (`.md`).
2. Click the **Open Preview to the Side** button in the editor title bar, run **Lucivo: Open Preview to the Side** from the Command Palette, right-click a Markdown file in the Explorer, or switch via the editor's **Reopen Editor With...** menu (`Lucivo Preview`). You can also set `Lucivo Preview` as the default editor for `*.md`.
3. The preview follows the active Markdown editor and updates as you type.

- Opens in **Visual Mode (Vertical Scroll)** by default; switch between **Fast Mode** (specification layout) and **Visual Mode** layouts, styles, color tones, and stage presentations in the preview toolbar.
- Starting stage presentation automatically enters VS Code **Zen Mode** (fullscreen) and restores the previous layout when presentation ends.
- Relative image paths are resolved from the Markdown file's folder. Clicking a relative link to another `.md` file opens it in the editor.

### Features

The VS Code edition supports Markdown, Mermaid, PlantUML (use case & package diagrams), Structurizr DSL (C4 model diagrams), KaTeX math, Visual Mode with style-specific heading fonts, PDF to Markdown conversion, and stage presentations. Web-first experimental presentation modes (such as Museum Walk) are Web Edition only.

### Privacy

The preview runs entirely inside VS Code. It does not collect usage data and does not send your documents anywhere. It only loads images that your document itself references from the internet.

### License

MIT. Third-party licenses are listed in `media/app/THIRD_PARTY_LICENSES.txt`, `media/app/vendor/style-fonts/THIRD_PARTY_LICENSES.txt`, `media/app/js/STRUCTURIZR_LICENSES.txt`, and `out/pdf2md/PDF2MD_LICENSES.txt` in the extension, as well as in "About Lucivo" in the preview.

## 日本語

編集中の Markdown を、展示品質の Markdown ビューアー [Lucivo](https://github.com/prankster-freedom/Lucivo) で、VS Code の中でプレビューします。

### 使い方

1. Markdown ファイル（`.md`）を開きます。
2. エディタ右上の **プレビューを横に開く** ボタンを押すか、コマンドパレットで **Lucivo: プレビューを横に開く** を実行します。エクスプローラーで Markdown ファイルを右クリックしたり、エディタ右上の **テキスト エディター ∨**（エディターの再オープン）メニューから **Lucivo プレビュー** を選んだりしても開けます（`*.md` の既定ビューアーに設定することもできます）。
3. プレビューは表示中の Markdown のエディタに追従し、入力に合わせて更新されます。

- 既定では **Visualモード（縦スクロール）** で開き、プレビューの上部で **高速モード**（仕様書レイアウト）や各誌面用途、スタイル、トーン、ステージ発表を切り替えられます。
- ステージ発表を開始すると自動的に VS Code の **Zen モード**（全画面）へ切り替わり、発表を終了すると元の表示へ戻ります。
- 相対パスの画像は Markdown ファイルのフォルダを基準に表示します。他の `.md` への相対パスのリンクを押すと、エディタで開きます。

### 機能

VS Code 拡張版では、Markdown・Mermaid・PlantUML（ユースケース図・パッケージ図）・Structurizr DSL（C4 モデル図）・KaTeX 数式・スタイル別見出し書体を含む Visualモード・PDF to Markdown 変換・ステージ発表を利用できます。ミュージアム・ウォークなど Web 版先行の発表モードは含みません。

### プライバシー

プレビューは VS Code の中だけで動きます。利用状況を計測せず、文書をどこへも送りません。インターネットから読み込むのは、文書の中で参照している画像だけです。

### ライセンス

MIT。第三者ライセンスは、拡張の `media/app/THIRD_PARTY_LICENSES.txt`・`media/app/vendor/style-fonts/THIRD_PARTY_LICENSES.txt`・`media/app/js/STRUCTURIZR_LICENSES.txt`・`out/pdf2md/PDF2MD_LICENSES.txt` と、プレビューの「Lucivo について」に記載しています。
