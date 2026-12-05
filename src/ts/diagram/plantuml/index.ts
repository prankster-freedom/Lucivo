/* ==========================================================================
   PlantUML ユースケース図 遅延読み込みバンドル（js/plantuml.js）エントリーポイント
   Web 版・スタンドアロン版の双方でビルドされ、window.LucivoPlantUml として公開する。
   ========================================================================== */
import { mountPlantUmlBlock } from './controller';
import { serializePlantUmlExportSvg } from './renderer';

const api = {
  mountBlock: mountPlantUmlBlock,
  serializeExportSvg: serializePlantUmlExportSvg
};

(window as any).LucivoPlantUml = api;
