import { t, getLang, resolveSampleFileName, getHomeUrl, type I18nKey } from '../i18n';
import { hasBundledSamples, samplesRawUrl, isPresentModeAvailable } from './sample-source';
import { assetUrl } from './asset-url';

// 公開リポジトリ（最新版の配布元。FR-WORKSPACE-008）
export const REPOSITORY_URL = 'https://github.com/prankster-freedom/Lucivo';
// 新しいタブで開き、開いたページから Lucivo の画面を操作されないようにする
export const REPOSITORY_LINK_ATTRS = `href="${REPOSITORY_URL}" target="_blank" rel="noopener noreferrer"`;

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
  { id: 'plantuml', thumbAlt: 'sample.plantumlUseCase', desc: 'empty.samplePlantumlDesc', mode: 'visual', links: [{ file: 'plantuml-usecase-sample.md', label: 'sample.plantumlUseCase' }] },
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
  <p class="empty-guide-desc">${t('empty.desc')}</p>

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
  <p class="empty-guide-latest"><span class="empty-guide-latest-label">${t('update.latestHere')}</span>: <a class="empty-guide-latest-link" ${REPOSITORY_LINK_ATTRS}>github.com/prankster-freedom/Lucivo</a></p>
  <p class="empty-guide-update">Lucivo <span class="update-check-version"></span> <button type="button" class="btn-check-update" title="${t('update.btnTitle')}">${t('update.btnLabel')}</button> <span class="update-check-result" role="status" aria-live="polite"></span></p>
</div>`;
}

export const EMPTY_GUIDE_HTML = getEmptyGuideHtml();
