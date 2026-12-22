/* ==========================================================================
   PlantUML ユースケース図・パッケージ図 遅延読み込みバンドル（js/plantuml.js）エントリーポイント
   Web 版・スタンドアロン版・VS Code 拡張版の全チャネルでビルドされ、
   window.LucivoPlantUml として公開する。
   ========================================================================== */
import { mountPlantUmlBlock } from './controller';
import { serializePlantUmlExportSvg } from './renderer';
import { clearPlantUmlSessionEdits, getPlantUmlControllerForFrame } from './manual-layout';
import { deriveLucivoLayoutFileName, replacePlantUmlBlockInMarkdown } from '../layout-core/persistence';

const api = {
  mountBlock: mountPlantUmlBlock,
  serializeExportSvg: serializePlantUmlExportSvg,
  getControllerForFrame: getPlantUmlControllerForFrame,
  clearSessionEdits: clearPlantUmlSessionEdits,
  replacePlantUmlBlockInMarkdown,
  deriveLucivoLayoutFileName
};

(window as any).LucivoPlantUml = api;
