import { t, getLang, resolveSampleFileName, getHomeUrl, type I18nKey } from '../i18n';
import { hasBundledSamples, samplesRawUrl, isPresentModeAvailable } from './sample-source';
import { assetUrl } from './asset-url';

// 公開リポジトリ（最新版の配布元。FR-WORKSPACE-008）
export const REPOSITORY_URL = 'https://github.com/prankster-freedom/Lucivo';
// 新しいタブで開き、開いたページから Lucivo の画面を操作されないようにする
export const REPOSITORY_LINK_ATTRS = `href="${REPOSITORY_URL}" target="_blank" rel="noopener noreferrer"`;
// VS Code 拡張版（Visual Studio Marketplace）
export const VSCODE_MARKETPLACE_URL = 'https://marketplace.visualstudio.com/items?itemName=miyabitones.lucivo';
export const VSCODE_MARKETPLACE_LINK_ATTRS = `href="${VSCODE_MARKETPLACE_URL}" target="_blank" rel="noopener noreferrer"`;

// 起動画面のサンプルのカード（FR-FILEIO-001, ARC-DELIVERY-008）。サムネイルは assets/thumbs/ に同梱し、表示言語に合わせる
interface SampleLink {
  file: string;
  label: I18nKey;
}
interface SampleCard {
  id: string;
  thumbAlt: I18nKey;
  desc: I18nKey;
  links: SampleLink[];
  mode?: 'visual';
  presentMode?: string;
  webOnly?: boolean;
}

const SAMPLE_CARDS: SampleCard[] = [
  { id: 'visual', thumbAlt: 'sample.visual', desc: 'empty.sampleVisualDesc', mode: 'visual', links: [{ file: 'visual-sample.md', label: 'sample.visual' }] },
  { id: 'stage', thumbAlt: 'sample.stageDemo', desc: 'empty.sampleStageDesc', mode: 'visual', presentMode: 'stage', links: [{ file: 'stage-demo-sample.md', label: 'sample.stageDemo' }] },
  { id: 'color-museum', thumbAlt: 'sample.colorMuseum', desc: 'empty.sampleColorMuseumDesc', mode: 'visual', links: [{ file: 'color-museum-sample.md', label: 'sample.colorMuseum' }], presentMode: 'museum-walk' },
  { id: 'git-graph', thumbAlt: 'sample.gitGraph', desc: 'empty.sampleGitGraphDesc', mode: 'visual', links: [{ file: 'notation-extra-17-git-graph.md', label: 'sample.gitGraph' }] },
  { id: 'mermaid', thumbAlt: 'sample.mermaidDiagrams', desc: 'empty.sampleMermaidDesc', mode: 'visual', links: [{ file: 'mermaid-diagrams-sample.md', label: 'sample.mermaidDiagrams' }] },
  {
    id: 'plantuml',
    thumbAlt: 'sample.plantumlUseCase',
    desc: 'empty.samplePlantumlDesc',
    mode: 'visual',
    links: [
      { file: 'plantuml-usecase-sample.md', label: 'sample.plantumlUseCase' },
      { file: 'plantuml-package-sample.md', label: 'sample.plantumlPackage' }
    ]
  },
  { id: 'structurizr', thumbAlt: 'sample.structurizr', desc: 'empty.sampleStructurizrDesc', links: [{ file: 'sample-Structurizr.md', label: 'sample.structurizr' }], webOnly: true },
  { id: 'math-plots', thumbAlt: 'sample.mathPlots', desc: 'empty.sampleMathPlotsDesc', mode: 'visual', links: [{ file: 'notation-extra-16-math-plots.md', label: 'sample.mathPlots' }] },
  {
    id: 'notation',
    thumbAlt: 'sample.notation',
    desc: 'empty.sampleNotationDesc',
    links: [
      { file: 'notation_sample.md', label: 'sample.notation' },
      { file: 'notation_sample_extra1.md', label: 'sample.notationExtra' }
    ]
  }
];

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// リンク先。Web 版は GitHub 上のサンプルを開く URL、スタンドアロン版は同梱を開くので移動しない（FR-I18N-001）
function sampleCardHref(file: string, presentMode?: string, mode?: 'visual'): string {
  if (hasBundledSamples()) return '#';
  const params = [`url=${encodeURIComponent(samplesRawUrl(resolveSampleFileName(file)))}`];
  if (presentMode) params.push('mode=visual', 'theme=dark', `present=${presentMode}`);
  else if (mode === 'visual') params.push('mode=visual');
  return `./?${params.join('&')}`;
}

export function getSampleCardsHtml(): string {
  const lang = getLang();
  const web = !hasBundledSamples();
  return SAMPLE_CARDS
    .filter(card => (!card.webOnly || web) && (!card.presentMode || card.presentMode === 'stage' || (web && isPresentModeAvailable(card.presentMode))))
    .map(card => {
      const modeAttr = card.mode ? ` data-empty-mode="${card.mode}"` : '';
      const presentAttr = card.presentMode === 'stage' ? ' data-empty-present="stage"' : '';
      const attr = (file: string) => (web
        ? ' target="_blank" rel="noopener noreferrer"'
        : ` data-empty-sample="${escapeAttr(file)}"${modeAttr}${presentAttr}`);
      const first = card.links[0];
      const links = card.links
        .map(link => `<a class="empty-guide-sample-link" href="${escapeAttr(sampleCardHref(link.file, card.presentMode, card.mode))}"${attr(link.file)}>${t(link.label)}</a>`)
        .join('');
      return `      <div class="empty-guide-sample-card" data-sample-card="${card.id}">
        <a class="empty-guide-sample-thumb" href="${escapeAttr(sampleCardHref(first.file, card.presentMode, card.mode))}"${attr(first.file)} tabindex="-1" aria-hidden="true">
          <img src="${assetUrl(`assets/thumbs/${card.id}.${lang}.webp`)}" width="640" height="400" loading="lazy" decoding="async" alt="${escapeAttr(t(card.thumbAlt))}" />
        </a>
        <div class="empty-guide-sample-body">
          <div class="empty-guide-sample-links">${links}</div>
          <span class="empty-guide-sample-desc">${t(card.desc)}</span>
        </div>
      </div>`;
    })
    .join('\n');
}

// 起動画面の「使い方」（FR-FILEIO-001）。長い説明文の代わりに「操作 → 結果」を 1 行ずつ並べ、一目で伝える。
// PDF の変換は Web 版だけ（FR-PDF2MD-004）なので、ほかの版では項目ごと出さない。
const HOWTO_ICON_ATTRS = 'class="empty-guide-howto-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const HOWTO_ITEMS: { id: string; title: I18nKey; desc: I18nKey; icon: string; webOnly?: boolean }[] = [
  { id: 'md', title: 'empty.howtoMdTitle', desc: 'empty.howtoMdDesc', icon: '<path d="M14 3.5H7A2 2 0 0 0 5 5.5V18.5A2 2 0 0 0 7 20.5H17A2 2 0 0 0 19 18.5V8.5Z"/><path d="M14 3.5V8.5H19"/><path d="M8.5 16V12.5L10.25 14.5L12 12.5V16M14.5 12.5V16M13.25 14.75L14.5 16L15.75 14.75"/>' },
  { id: 'folder', title: 'empty.howtoFolderTitle', desc: 'empty.howtoFolderDesc', icon: '<path d="M3.5 7A2 2 0 0 1 5.5 5H9.5L11.5 7H18.5A2 2 0 0 1 20.5 9V17A2 2 0 0 1 18.5 19H5.5A2 2 0 0 1 3.5 17Z"/><path d="M8 16L10.5 13L12.5 15L14 13.5L16 16Z" fill="currentColor" fill-opacity="0.22"/>' },
  { id: 'pdf', title: 'empty.howtoPdfTitle', desc: 'empty.howtoPdfDesc', webOnly: true, icon: '<path d="M14 3.5H7A2 2 0 0 0 5 5.5V18.5A2 2 0 0 0 7 20.5H17A2 2 0 0 0 19 18.5V8.5Z"/><path d="M14 3.5V8.5H19"/><path d="M8.5 15H15.5M13 12.5L15.5 15L13 17.5"/>' },
  { id: 'menu', title: 'empty.howtoMenuTitle', desc: 'empty.howtoMenuDesc', icon: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9H20.5"/><path d="M7.5 13H12M7.5 16H10.5"/><path d="M15.5 12.5V16.5M13.75 14.75L15.5 16.5L17.25 14.75"/>' },
];

function getHowtoHtml(): string {
  const pdf = typeof __LUCIVO_PDF2MD__ !== 'undefined' && Boolean(__LUCIVO_PDF2MD__);
  const items = HOWTO_ITEMS.filter(item => !item.webOnly || pdf);
  const rows = items
    .map(item => `    <li class="empty-guide-howto-item" data-howto="${item.id}"><svg ${HOWTO_ICON_ATTRS}>${item.icon}</svg><span class="empty-guide-howto-text"><strong>${t(item.title)}</strong><span class="empty-guide-howto-result">${t(item.desc)}</span></span></li>`)
    .join('\n');
  return `<ul class="empty-guide-howto" data-count="${items.length}" aria-label="${t('empty.howtoLabel')}">\n${rows}\n  </ul>`;
}

export function getEmptyGuideHtml(): string {
  const homeAttrs = `href="${getHomeUrl()}" target="_blank" rel="noopener noreferrer"`;
  const urlIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path stroke-linecap="round" stroke-linejoin="round" d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/></svg>';
  return `
<div class="empty-guide">
  <div class="empty-guide-logo">
    <a class="brand-link" ${homeAttrs} title="${t('brand.openHomeTitle')}">
      <img class="brand-logo-light" src="${assetUrl('assets/logos/light/logo_full.svg')}" alt="${t('brand.fullLogoAlt')}" width="264" height="72" />
      <img class="brand-logo-dark" src="${assetUrl('assets/logos/dark/logo_full.svg')}" alt="${t('brand.fullLogoAlt')}" width="264" height="72" />
    </a>
  </div>
  <h3 class="empty-guide-title">${t('empty.title')}</h3>
  ${getHowtoHtml()}

  <form class="empty-guide-url-form" data-empty-url-form novalidate>
    <input type="url" inputmode="url" class="empty-guide-url-input" data-empty-url-input aria-label="${t('empty.urlLabel')}" placeholder="${t('empty.urlPlaceholder')}" autocomplete="off" autocapitalize="off" spellcheck="false" />
    <button type="submit" class="empty-guide-url-btn">${urlIcon}<span>${t('empty.urlOpen')}</span></button>
  </form>

  <div class="empty-guide-modes">
    <div class="empty-guide-card">
      <h4><svg class="empty-guide-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M13.5 3.5L6.5 13H12L10.5 20.5L17.5 11H12L13.5 3.5Z" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="currentColor" fill-opacity="0.14"/><path d="M3.5 8.5H6.5M3 15.5H5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-opacity="0.5"/></svg><span>${t('empty.cardFastTitle')}</span></h4>
      <p>${t('empty.cardFastDesc')}</p>
    </div>
    <div class="empty-guide-card empty-guide-card-featured">
      <h4><svg class="empty-guide-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="3" stroke="currentColor" stroke-width="1.75"/><path d="M7 9.5H12.5M7 13H10.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><polygon points="16.5,8.5 19.2,12 16.5,15.5 13.8,12" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" fill="currentColor" fill-opacity="0.22"/></svg><span>${t('empty.cardVisualTitle')}</span></h4>
      <p>${t('empty.cardVisualDesc')}</p>
    </div>
    <div class="empty-guide-card">
      <h4><svg class="empty-guide-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="12.5" rx="2.5" stroke="currentColor" stroke-width="1.75"/><path d="M10.25 8.25L14.75 10.5L10.25 12.75V8.25Z" fill="currentColor" fill-opacity="0.25" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12 16.5V20M8.5 20H15.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg><span>${t('empty.cardStageTitle')}</span></h4>
      <p>${t('empty.cardStageDesc')}</p>
    </div>
  </div>

  <div class="empty-guide-samples" role="group" aria-label="${t('menu.bundledSamples')}">
    <span class="empty-guide-samples-label">${t('empty.samplesLabel')}</span>
    <div class="empty-guide-sample-cards">
${getSampleCardsHtml()}
    </div>
  </div>

  <p class="empty-guide-footer"><svg class="empty-guide-footer-icon" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 2V14M2 8H14" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-opacity="0.45"/><polygon points="8,3.2 9.4,6.6 12.8,8 9.4,9.4 8,12.8 6.6,9.4 3.2,8 6.6,6.6" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/></svg><span>${t('empty.footer')}</span></p>
  <p class="empty-guide-latest"><span class="empty-guide-latest-label">${t('update.latestHere')}</span>: <a class="empty-guide-latest-link" ${REPOSITORY_LINK_ATTRS}>github.com/prankster-freedom/Lucivo</a> &nbsp;·&nbsp; <span class="empty-guide-vscode-label">${t('update.vscodeHere')}</span>: <a class="empty-guide-vscode-link" ${VSCODE_MARKETPLACE_LINK_ATTRS}>Visual Studio Marketplace</a></p>
  <p class="empty-guide-update">Lucivo <span class="update-check-version"></span> <button type="button" class="btn-check-update" title="${t('update.btnTitle')}">${t('update.btnLabel')}</button> <span class="update-check-result" role="status" aria-live="polite"></span></p>
</div>`;
}

export const EMPTY_GUIDE_HTML = getEmptyGuideHtml();
