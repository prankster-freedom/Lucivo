// index.html が <script> で先に読み込むグローバルの型宣言（型検査 npm run typecheck 用。実行時のコードは含まない）。
// 本体はそれぞれ public/vendor/ のライブラリと src/ts/emoji/index.ts が window に載せる。
declare const marked: any;
declare const DOMPurify: any;
declare const __LUCIVO_STRUCTURIZR__: boolean;
declare const __LUCIVO_PDF2MD__: boolean;
// 配布先（tools/build-app.cjs --channel。doc/2.ARCHITECTURE.md 6.1 ARC-DELIVERY-010・014）
declare const __LUCIVO_CHANNEL__: 'web' | 'standalone' | 'vscode';

interface Window {
  LucivoEmoji: any;
  LucivoStructurizr: any;
  LucivoPlantUml: any;
  LucivoMermaidLayout?: any;
  LucivoPdf2Md?: any;
  LucivoJxlDecoder?: {
    decodeJxlBytesToBlobUrl: (bytes: ArrayBuffer | Uint8Array) => Promise<string | null>;
  };
  LucivoStage?: import('./stage/contract').LucivoStageApi;
  LucivoDiff?: import('./diff/contract').LucivoDiffApi;
  katex: any;
}
