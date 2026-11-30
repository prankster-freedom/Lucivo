// 「その他（アプリ設定）」の、通常モード（Split / Canvas）のプレビューの幅（FR-MARKDOWN-010、DD-MARKDOWN-072〜073、#498）。
// 選んだ値を localStorage の 'lucivo-preview-width' に保存し、<html> の data-preview-width に反映する。
// 幅の値は CSS（src/css/typography.css）が持つ。ここでは、選択の保存と属性の切り替えだけを行う。
import { showToast } from './toast';
import { t } from '../i18n';

export const PREVIEW_WIDTH_KEY = 'lucivo-preview-width';

export type PreviewWidthChoice = 'standard' | 'wide' | 'max';

function isChoice(value: string | null): value is PreviewWidthChoice {
  return value === 'standard' || value === 'wide' || value === 'max';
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

export function setupPreviewWidthSetting(): void {
  const initial = loadPreviewWidthChoice();
  applyPreviewWidth(initial);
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
