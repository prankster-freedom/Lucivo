// 「その他（アプリ設定）」の、通常モード（Split / Canvas）のプレビューの幅（FR-MARKDOWN-010、DD-MARKDOWN-072〜073、#498）。
// 図の倍率（Fit / 1:n / n:1、FR-MERMAID-004）と同じ考え方で、本文カードの幅を、Canvas エリア（#preview-scroll）の大きさから決める。
// 選んだ値を localStorage の 'lucivo-preview-width' に保存し、<html> の data-preview-width に反映する。
// Canvas エリアの大きさは、--preview-area-w / --preview-area-h（px）として <html> に置く。幅の式は CSS（src/css/typography.css）が持つ。
import { showToast } from './toast';
import { t } from '../i18n';

export const PREVIEW_WIDTH_KEY = 'lucivo-preview-width';

// standard: 従来の幅（54rem まで）／ fit: 16:10 の紙面全体が収まる ／ width: 横幅が Canvas エリアに合う ／ height: 16:10 の紙面の高さが Canvas エリアに合う
export type PreviewWidthChoice = 'standard' | 'fit' | 'width' | 'height';

function isChoice(value: string | null): value is PreviewWidthChoice {
  return value === 'standard' || value === 'fit' || value === 'width' || value === 'height';
}

// 保存した値を返す。未保存・不正な値・保存できない環境は 'standard'
export function loadPreviewWidthChoice(): PreviewWidthChoice {
  try {
    const saved = localStorage.getItem(PREVIEW_WIDTH_KEY);
    return isChoice(saved) ? saved : 'standard';
  } catch {
    return 'standard';
  }
}

function savePreviewWidthChoice(choice: PreviewWidthChoice): void {
  try {
    if (choice === 'standard') localStorage.removeItem(PREVIEW_WIDTH_KEY);
    else localStorage.setItem(PREVIEW_WIDTH_KEY, choice);
  } catch {
    // 保存できない環境では、保存を省略する
  }
}

function applyPreviewWidth(choice: PreviewWidthChoice): void {
  if (choice === 'standard') document.documentElement.removeAttribute('data-preview-width');
  else document.documentElement.setAttribute('data-preview-width', choice);
}

// Canvas エリアの大きさ（縦スクロールバーを除いた内側）を CSS の変数に写す。エリアの大きさが変わるたびに更新する
function trackPreviewArea(): void {
  const area = document.getElementById('preview-scroll');
  if (!area) return;
  const root = document.documentElement;
  const update = () => {
    root.style.setProperty('--preview-area-w', `${area.clientWidth}px`);
    root.style.setProperty('--preview-area-h', `${area.clientHeight}px`);
  };
  update();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(update).observe(area);
  else window.addEventListener('resize', update);
}

export function setupPreviewWidthSetting(): void {
  const initial = loadPreviewWidthChoice();
  applyPreviewWidth(initial);
  trackPreviewArea();
  const select = document.getElementById('setting-preview-width') as HTMLSelectElement | null;
  if (!select) return;
  select.value = initial;
  select.addEventListener('change', () => {
    const choice = isChoice(select.value) ? select.value : 'standard';
    savePreviewWidthChoice(choice);
    applyPreviewWidth(choice);
    // 図の収まり（Fit）は枠の幅から決まるため、幅が変わったことを知らせて測り直させる
    window.dispatchEvent(new Event('resize'));
    const selected = select.selectedOptions[0];
    showToast(t('settings.previewWidthToast', { label: selected ? (selected.textContent || '').trim() : choice }));
  });
}
