const path = require('path');
const fs = require('fs');
const {
  ROOT_DIR,
  APP_DIR,
  APP_URL,
  SAMPLE,
  OUT_DIR,
  SHOT_DIR,
  CAPTURE_SHOTS,
  captureShot,
  VISUAL_STYLES,
  MODES,
  DIAGRAM_MODES,
  SHOWCASE_SCENES,
  sceneCount,
  record,
  openApp,
  waitRendered,
  formattedForLoad,
  loadSample,
  selectVisualStyle,
  setMode,
  selectScale,
  openStagePage,
  setDocument,
  scrollToSlab,
  seekLight,
  ENCODING_FIXTURE,
  FORMAT_FIXTURE,
  MD_MODES,
  startWebServer,
  openWebPageWithSample,
  isWebKit
} = require('../helpers.cjs');

async function testDiagramRendering(browser) {
  const page = await openApp(browser, { mode: 'fast' });
  await loadSample(page);
  const expected = await page.evaluate(() => document.querySelectorAll('#standard-doc-container [data-stage-index]').length);

  // TC-WORKSPACE-010 Visual Stage への初回の切り替え
  await page.click('#btn-visual-mode');
  await waitRendered(page);
  const first = await page.evaluate(() => ({
    svgs: document.querySelectorAll('#visual-stage-container [data-stage-index] svg').length,
    pending: document.querySelectorAll('#visual-stage-container .animate-pulse').length,
    hiddenSide: document.getElementById('standard-doc-container').children.length,
    visualActive: document.getElementById('btn-visual-mode').classList.contains('is-active'),
    fastActive: document.getElementById('btn-mode-fast').classList.contains('is-active')
  }));
  record('TC-WORKSPACE-010', first.svgs === expected && first.pending === 0 && first.hiddenSide === 0 && first.visualActive && !first.fastActive, JSON.stringify({ expected, ...first }));

  // TC-WORKSPACE-011 描画中のモード切替。高速モードではスタイルバーが隠れるため、スタイルはキーボードの 3（circles）・4（editorial）で選ぶ
  await page.click('#btn-visual-mode');
  await page.keyboard.press('3');
  await page.click('#btn-visual-mode');
  await page.keyboard.press('4');
  await waitRendered(page);
  const rapid = await page.evaluate(() => {
    const vps = Array.from(document.querySelectorAll('#visual-stage-container [data-stage-index]'));
    return {
      svgs: vps.filter(vp => vp.querySelector('svg')).length,
      pending: document.querySelectorAll('.animate-pulse').length,
      allVisualDefs: vps.every(vp => !vp.querySelector('svg') || vp.querySelector('[id*="vis-soft-shadow"]')),
      stdChildren: document.getElementById('standard-doc-container').children.length
    };
  });
  record('TC-WORKSPACE-011', rapid.svgs === expected && rapid.pending === 0 && rapid.allVisualDefs && rapid.stdChildren === 0, JSON.stringify(rapid));

  // TC-MERMAID-010〜013, 021, 022, 040, 041 各モード（表示枠が画面・ペイン幅に応じる縦スクロール scroll で確かめる）
  await page.evaluate(() => { state.visualLayout = 'scroll'; });
  const perMode = { ids: [], render: [], seq: [], marker: [], edgeLabel: [], fit: [], wide: [], large: [], math: [] };
  if (CAPTURE_SHOTS) fs.mkdirSync(SHOT_DIR, { recursive: true });
  for (const mode of DIAGRAM_MODES) {
    await setMode(page, mode);
    const tag = `${mode.style}-${mode.appearance}`;
    const r = await page.evaluate(() => {
      const ids = Array.from(document.querySelectorAll('[id]')).map(e => e.id);
      const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
      // url(#…) が同じ SVG 内の要素を指しているか
      const badRefs = [];
      document.querySelectorAll('[data-stage-index] svg *').forEach(el => {
        Array.from(el.attributes).forEach(a => {
          const m = /url\(\s*['"]?#([^)'"\s]+)/.exec(a.value);
          if (m) {
            const target = document.getElementById(m[1]);
            if (!target || target.closest('svg') !== el.closest('svg')) badRefs.push(m[1]);
          }
        });
      });
      const container = document.querySelector(state.isVisualMode ? '#visual-stage-container' : '#standard-doc-container');
      const vps = Array.from(container.querySelectorAll('[data-stage-index]'));
      const errors = vps.filter(vp => /構文エラー/.test(vp.textContent)).map(vp => vp.dataset.stageIndex);
      const types = vps.map(vp => (vp.querySelector('svg') || { getAttribute: () => 'none' }).getAttribute('aria-roledescription'));
      // シーケンス図の視認性
      const seqSvg = vps.map(vp => vp.querySelector('svg')).find(s => s && s.getAttribute('aria-roledescription') === 'sequence');
      const cs = el => getComputedStyle(el);
      const lifeline = seqSvg.querySelector('line[id*="actor"]');
      const act = seqSvg.querySelector('rect[class^="activation"]');
      const msg = seqSvg.querySelector('line.messageLine0');
      const reply = seqSvg.querySelector('line.messageLine1');
      const arrowRef = /url\(\s*['"]?#([^)'"\s]+)/.exec(msg.getAttribute('marker-end') || '');
      const arrow = arrowRef && document.getElementById(arrowRef[1]);
      const seq = {
        lifeline: cs(lifeline).stroke, lifelineDash: cs(lifeline).strokeDasharray,
        actFill: cs(act).fill, actStroke: cs(act).stroke,
        msg: cs(msg).stroke, replyDash: cs(reply).strokeDasharray,
        arrowFill: arrow ? cs(arrow.querySelector('path')).fill : null,
        arrowInSameSvg: !!arrow && arrow.closest('svg') === seqSvg
      };
      // 状態遷移図のマーカー（すべての状態遷移図）
      const stateSvgs = vps.map(vp => vp.querySelector('svg')).filter(s => s && s.getAttribute('aria-roledescription') === 'stateDiagram');
      const markerUnits = stateSvgs.flatMap(s => Array.from(s.querySelectorAll('marker')).map(m => m.getAttribute('markerUnits')));
      // 空のエッジラベル
      const emptyLabels = Array.from(container.querySelectorAll('svg span.edgeLabel')).filter(s => s.textContent.trim() === '');
      const paddedEmpty = emptyLabels.filter(s => parseFloat(cs(s).paddingLeft) > 0).length;
      // TC-MERMAID-040 Fit 表示で、図全体が表示枠に収まる（横スクロールがない。文字の大きさの下限はない）
      const fit = vps.map(vp => {
        const svg = vp.querySelector(':scope > svg');
        const v = vp.getBoundingClientRect();
        const r = svg.getBoundingClientRect();
        const ok = vp.classList.contains('is-scale-fit') && vp.scrollWidth <= vp.clientWidth + 1
          && r.left >= v.left - 1 && r.right <= v.right + 1;
        return { idx: vp.dataset.stageIndex, w: Math.round(r.width), vpW: vp.clientWidth, scrollW: vp.scrollWidth, ok };
      });
      // 判読できる幅（文字 10px）が表示枠より広い図。TC-MERMAID-040 が下限なしで収めていることの裏付け
      const wide = vps.filter(vp => {
        const svg = vp.querySelector(':scope > svg');
        return (parseFloat(svg.dataset.readableWidth) || 0) > vp.clientWidth;
      }).map(vp => vp.dataset.stageIndex);
      // TC-MERMAID-042 大きな図
      const nodeCount = s => s.querySelectorAll('g.node').length;
      const flowSizes = vps.map(vp => vp.querySelector('svg')).filter(s => s && s.getAttribute('aria-roledescription') === 'flowchart-v2').map(nodeCount);
      const stateSizes = stateSvgs.map(nodeCount);
      // TC-MERMAID-032, 033 図の中の数式と、シーケンス図の数式とメッセージ線の間隔
      const mathSvgs = vps.map(vp => vp.querySelector('svg')).filter(s => s && s.querySelector('math'))
        .map(s => ({ type: s.getAttribute('aria-roledescription'), math: s.querySelectorAll('math').length }));
      const seqMathSvg = vps.map(vp => vp.querySelector('svg')).find(s => s && s.getAttribute('aria-roledescription') === 'sequence' && s.querySelector('math'));
      const gaps = seqMathSvg ? Array.from(seqMathSvg.querySelectorAll(':scope > foreignObject')).map(fo => {
        const bottom = fo.querySelector('math').getBoundingClientRect().bottom;
        const lineTops = Array.from(seqMathSvg.querySelectorAll('line[class^="messageLine"]')).map(l => l.getBoundingClientRect().top).filter(t => t >= bottom - 20);
        return +(Math.min(...lineTops) - bottom).toFixed(1);
      }) : [];
      // 数式の文字の明るさ（0〜1）。カードの背景が明るいモードでは暗い文字、通常モードの Dark では明るい文字であること
      const lum = c => { const [r, g, b] = c.match(/\d+/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
      const mathLums = seqMathSvg ? Array.from(seqMathSvg.querySelectorAll(':scope > foreignObject math')).map(m => +lum(cs(m).color).toFixed(2)) : [];
      return { dup: [...new Set(dup)], badRefs: [...new Set(badRefs)], count: vps.length, errors, types, seq, markerUnits, emptyLabels: emptyLabels.length, paddedEmpty,
        fit, wide, flowSizes, stateSizes, mathSvgs, gaps, mathLums };
    });
    perMode.fit.push({ tag, bad: r.fit.filter(f => !f.ok), count: r.fit.length });
    perMode.wide.push({ tag, wide: r.wide });
    perMode.large.push({ tag, flow: Math.max(...r.flowSizes), state: Math.max(...r.stateSizes) });
    perMode.math.push({ tag, mathSvgs: r.mathSvgs, gaps: r.gaps, lums: r.mathLums, darkBg: tag.endsWith('-dark') });
    perMode.ids.push({ tag, dup: r.dup, badRefs: r.badRefs });
    perMode.render.push({ tag, count: r.count, errors: r.errors, types: r.types });
    perMode.seq.push({ tag, ...r.seq });
    perMode.marker.push({ tag, markerUnits: r.markerUnits });
    perMode.edgeLabel.push({ tag, empty: r.emptyLabels, padded: r.paddedEmpty });
    // TC-MERMAID-012 用の画像（目視確認用ゲラのため E2E_CAPTURE_SHOTS=1 指定時のみ撮影）
    if (CAPTURE_SHOTS) {
      const cards = await page.$$(`${mode.style === 'std' ? '#standard-doc-container' : '#visual-stage-container'} [id^="diagram-frame-"]`);
      for (let i = 0; i < cards.length; i++) {
        await captureShot(cards[i], `${tag}-${String(i).padStart(2, '0')}.png`);
      }
    }
  }
  record('TC-MERMAID-010', perMode.ids.every(m => m.dup.length === 0 && m.badRefs.length === 0), JSON.stringify(perMode.ids.filter(m => m.dup.length || m.badRefs.length)));
  record('TC-MERMAID-011', perMode.render.every(m => m.count === expected && m.errors.length === 0 && !m.types.includes('none')) && page.consoleErrors.length === 0,
    JSON.stringify({ expected, types: perMode.render[0].types, failures: perMode.render.filter(m => m.errors.length), consoleErrors: page.consoleErrors }));
  const bg = { 'std-light': 'rgb(255, 255, 255)', 'std-dark': 'rgb(15, 23, 42)' };
  const seqOk = perMode.seq.every(s => s.lifeline !== (bg[s.tag] || 'none') && s.lifelineDash !== 'none'
    && s.actFill !== 'rgb(255, 255, 255)' && s.actStroke !== 'none' && s.arrowInSameSvg && s.arrowFill === s.msg && s.replyDash !== 'none');
  record('TC-MERMAID-013', seqOk, JSON.stringify(perMode.seq));
  const markerOk = perMode.marker.filter(m => !m.tag.startsWith('std')).every(m => m.markerUnits.every(u => u === 'userSpaceOnUse'));
  record('TC-MERMAID-021', markerOk, JSON.stringify(perMode.marker));
  record('TC-MERMAID-022', perMode.edgeLabel.every(m => m.padded === 0) && perMode.edgeLabel.some(m => m.empty > 0), JSON.stringify(perMode.edgeLabel));
  record('TC-MERMAID-040', perMode.fit.every(m => m.count === expected && m.bad.length === 0) && perMode.wide.every(m => m.wide.length > 0),
    JSON.stringify({ fit: perMode.fit.map(m => ({ tag: m.tag, count: m.count, bad: m.bad })), wide: perMode.wide }));
  // TC-MERMAID-041 スマホの幅（390px）でも、Fit で図全体が表示枠に収まり、ページが横にはみ出さない
  // スマホの幅ではファイルのメニューやモードの切替が畳まれるため、広い幅で切り替えてから幅を狭める
  const desktopViewport = page.viewportSize();
  const phoneResults = [];
  for (const mode of [{ style: 'std', appearance: 'light' }, { style: 'shapes', appearance: 'light' }]) {
    await page.setViewportSize(desktopViewport);
    await setMode(page, mode);
    await page.setViewportSize({ width: 390, height: desktopViewport.height });
    // 機能の確認のため、待ち時間はけちらない（短いと、遅い環境の揺れと機能のデグレを見分けられない）
    await page.waitForTimeout(1000);
    await waitRendered(page);
    phoneResults.push({ tag: `${mode.style}-${mode.appearance}`, ...await page.evaluate(() => {
      const root = document.getElementById(state.isVisualMode ? 'visual-stage-container' : 'standard-doc-container');
      const vps = Array.from(root.querySelectorAll('[data-stage-index]')).filter(vp => vp.querySelector(':scope > svg'));
      const bad = vps.filter(vp => {
        const v = vp.getBoundingClientRect();
        const r = vp.querySelector(':scope > svg').getBoundingClientRect();
        return !(vp.scrollWidth <= vp.clientWidth + 1 && r.left >= v.left - 1 && r.right <= v.right + 1 && v.right <= innerWidth + 1);
      }).map(vp => vp.dataset.stageIndex);
      return { count: vps.length, bad, pageOverflow: document.documentElement.scrollWidth - innerWidth };
    }) });
  }
  await page.setViewportSize(desktopViewport);
  await waitRendered(page);
  record('TC-MERMAID-041', phoneResults.every(m => m.count === expected && m.bad.length === 0 && m.pageOverflow <= 0), JSON.stringify(phoneResults));
  record('TC-MERMAID-042', perMode.large.every(m => m.flow >= 30 && m.state >= 15), JSON.stringify(perMode.large));
  record('TC-MERMAID-032', perMode.math.every(m => m.mathSvgs.map(s => `${s.type}:${s.math}`).join() === 'flowchart-v2:3,sequence:2'), JSON.stringify(perMode.math.map(m => ({ tag: m.tag, mathSvgs: m.mathSvgs }))));
  const lumOk = m => m.lums.length === 2 && m.lums.every(l => (m.darkBg ? l > 0.6 : l < 0.4));
  record('TC-MERMAID-033', perMode.math.every(m => m.gaps.length === 2 && m.gaps.every(g => g >= 2) && lumOk(m)),
    JSON.stringify(perMode.math.map(m => ({ tag: m.tag, gaps: m.gaps, lums: m.lums }))));

  // TC-WORKSPACE-012 カードのボタンは表示中の図を操作する
  await setMode(page, { style: 'shapes', appearance: 'light' });
  await page.click('#visual-stage-container [data-action="zoom"][data-index="0"]');
  const zoomed = await page.evaluate(() => !!document.querySelector('#zoom-canvas [id*="vis-soft-shadow"]'));
  await page.click('#zoom-close-btn');
  const cleared = await page.evaluate(() => document.getElementById('zoom-canvas').innerHTML === '');
  record('TC-WORKSPACE-012', zoomed && cleared, JSON.stringify({ zoomed, cleared }));

  // TC-MERMAID-020 Cards の記号の順序
  await setMode(page, { style: 'cards', appearance: 'light' });
  const letters = await page.evaluate(() => {
    const svg = document.querySelector('#visual-stage-container [data-stage-index="0"] svg');
    return Array.from(svg.querySelectorAll('g.node'))
      .map(g => ({ t: Array.from(g.querySelectorAll(':scope > text')).map(t => t.textContent).join(''), y: g.getBoundingClientRect().top }))
      .filter(n => n.t).sort((a, b) => a.y - b.y).map(n => n.t).join('');
  });
  // 大きなフローチャート（ノードが最も多いフローチャート）の記号が重複しない
  const bigLetters = await page.evaluate(() => {
    const svgs = Array.from(document.querySelectorAll('#visual-stage-container [data-stage-index] > svg'))
      .filter(s => s.getAttribute('aria-roledescription') === 'flowchart-v2');
    const big = svgs.sort((a, b) => b.querySelectorAll('g.node').length - a.querySelectorAll('g.node').length)[0];
    return Array.from(big.querySelectorAll('g.node > text')).map(t => t.textContent);
  });
  // 以前の記号は 8 文字（A〜H）の繰り返しだったため、9 個以上で重複しないことを確かめる
  const unique = new Set(bigLetters).size === bigLetters.length && bigLetters.length > 8;
  record('TC-MERMAID-020', letters === 'ABCD'.slice(0, letters.length) && letters.length > 0 && unique,
    `letters top-to-bottom: ${letters}; big flowchart: ${bigLetters.length} labels, unique=${unique}, last=${bigLetters.slice(-3).join(',')}`);

  // TC-MERMAID-014 構文エラー時は同じモードの直前の正常描画を表示する
  await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    ed.value = ed.value.replace('flowchart TD\n  Start([開始])', 'flowchart TD\n  Start([開始]) -->');
    renderApp();
  });
  await waitRendered(page);
  const lkg = await page.evaluate(() => {
    const vp = document.querySelector('#visual-stage-container [data-stage-index="0"]');
    return { hasSvg: !!vp.querySelector('svg'), visual: !!vp.querySelector('[id*="vis-card-shadow"]'), toast: document.getElementById('toast-message').textContent };
  });
  record('TC-MERMAID-014', lkg.hasSvg && lkg.visual && /直前の正常状態/.test(lkg.toast), JSON.stringify(lkg));
  await page.close();
}

// Markdown 要素の計算後のスタイルを、本文モード（通常 / Visual Stage × Light / Dark）ごとに調べる

async function testSyntaxErrorCleanup(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });
  const ok = '# 図\n\n```mermaid\nflowchart TD\n  A --> B\n```\n';
  const bad = '# 図\n\n```mermaid\nflowchart TD\n  A -->\n```\n';
  const inspect = () => page.evaluate(() => ({
    // Mermaid が描画のために body の直下に置く一時的な要素（id は d + 描画 ID）
    leftovers: document.querySelectorAll('body > [id^="dmermaid-render"]').length,
    // プレビューの外にある Mermaid のエラーの図
    errorSvgsOutside: Array.from(document.querySelectorAll('svg[aria-roledescription="error"]')).filter(s => !s.closest('#preview-scroll')).length,
    previewSvg: Boolean(document.querySelector('#preview-scroll [data-stage-index="0"] svg')),
    previewError: /構文エラー/.test(document.querySelector('#preview-scroll [data-stage-index="0"]')?.textContent || '')
  }));
  const rows = [];
  for (const mode of ['fast', 'visual']) {
    if (mode === 'visual') await page.click('#btn-visual-mode');
    await setDocument(page, ok);
    const okState = await inspect();
    await setDocument(page, bad);
    const bad1 = await inspect();
    await setDocument(page, bad + ' ');
    const bad2 = await inspect();
    await setDocument(page, ok);
    const fixed = await inspect();
    const pass = [okState, bad1, bad2, fixed].every(s => s.leftovers === 0 && s.errorSvgsOutside === 0)
      && (bad1.previewSvg || bad1.previewError) && fixed.previewSvg;
    rows.push({ mode, pass, okState, bad1, bad2, fixed });
  }
  record('TC-MERMAID-015', rows.every(r => r.pass), JSON.stringify(rows));
  await page.context().close();
}

// TC-MERMAID-018 長いラベルを持つノードの文字切れ防止（Issue #56）
async function testDiagramLongLabel(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });
  const doc = `# Mermaid 長いラベルテスト

\`\`\`mermaid
flowchart TD
  A["これは非常に長い日本語ラベルを持つ処理ノードであり、ある程度の文字数を超えても後半が切れることなくノード内に収まるか検証します"] --> B["This is a very long English label designed to verify automatic text wrapping in Mermaid nodes"]
  B --> C["1行目のテキスト<br/>2行目のかなり長いテキストでボックスを突き破らないか確認します<br/>3行目"]
  C --> D["\`Markdown文字列での複数行ラベル\n2行目の長いテキスト\n3行目\`"]
\`\`\`
`;
  const inspectNodes = () => page.evaluate(() => {
    const nodes = Array.from(document.querySelectorAll('.diagram-viewport svg .node, [data-stage-index] svg .node'));
    return nodes.map(n => {
      const rect = n.querySelector('rect.basic, rect.label-container, rect');
      const label = n.querySelector('.nodeLabel, .label div, text');
      if (!rect || !label) return { id: n.id, pass: false, reason: 'missing rect or label' };
      const rBox = rect.getBoundingClientRect();
      const lBox = label.getBoundingClientRect();
      // 余白やパディングの軽微なレンダリング誤差を考慮し、左右2px以内のオーバーフローは許容
      const overflowLeft = lBox.left < rBox.left - 2;
      const overflowRight = lBox.right > rBox.right + 2;
      const overflowBottom = lBox.bottom > rBox.bottom + 2;
      return {
        id: n.id,
        text: label.textContent.trim().substring(0, 20),
        rBox: { width: Math.round(rBox.width), height: Math.round(rBox.height) },
        lBox: { width: Math.round(lBox.width), height: Math.round(lBox.height) },
        pass: !overflowLeft && !overflowRight && !overflowBottom
      };
    });
  });

  await setDocument(page, doc);
  await waitRendered(page);
  const fastResults = await inspectNodes();
  const fastOk = fastResults.length === 4 && fastResults.every(r => r.pass);

  await page.click('#btn-visual-mode');
  await waitRendered(page);
  const visualResults = await inspectNodes();
  const visualOk = visualResults.length === 4 && visualResults.every(r => r.pass);

  record('TC-MERMAID-018', fastOk && visualOk, JSON.stringify({ fast: fastResults, visual: visualResults }));
  await page.context().close();
}

// TC-MERMAID-031 フローチャートのノードの文字は文節の区切りで折り返し、番号だけの行や 1 文字だけの行を作らない（DD-MERMAID-025, #145）
async function testNodeLabelWrap(browser) {
  const page = await openStagePage(browser, { viewport: { width: 1440, height: 900 } });
  // 同梱サンプルの、語の途中で折り返していたフローチャート（visual-sample.md 11.1 と creative-sample.md「物語の流れ」）
  const flowchartWith = (file, text) => {
    const md = fs.readFileSync(path.join(APP_DIR, 'samples', file), 'utf8');
    return (md.match(/```mermaid\r?\nflowchart[\s\S]*?```/g) || []).find(block => block.includes(text)) || '';
  };
  const doc = ['# 図', '', flowchartWith('visual-sample.md', 'ユーザー入力イベント検知'), '', '## 物語', '', flowchartWith('creative-sample.md', '言葉が光になって抜け出す'), ''].join('\n');
  const inspect = () => page.evaluate(() => {
    const root = document.getElementById(state.isVisualMode ? 'visual-stage-container' : 'standard-doc-container');
    return Array.from(root.querySelectorAll('[data-stage-index] > svg g.node')).map(node => {
      const label = node.querySelector('.nodeLabel');
      if (!label) return null;
      // 文字ごとの位置から、表示上の行と字面の範囲（行送りの空きを含めない）を取り出す
      const lines = [];
      const text = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
      let top = null;
      const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
      let textNode;
      while ((textNode = walker.nextNode())) {
        for (let i = 0; i < textNode.data.length; i++) {
          const range = document.createRange();
          range.setStart(textNode, i);
          range.setEnd(textNode, i + 1);
          const rect = range.getClientRects()[0];
          if (!rect) continue;
          if (textNode.data[i].trim()) {
            text.left = Math.min(text.left, rect.left);
            text.right = Math.max(text.right, rect.right);
            text.top = Math.min(text.top, rect.top);
            text.bottom = Math.max(text.bottom, rect.bottom);
          }
          if (top === null || Math.abs(rect.top - top) > 3) lines.push('');
          top = rect.top;
          lines[lines.length - 1] += textNode.data[i];
        }
      }
      const shape = node.querySelector('rect, polygon, path').getBoundingClientRect();
      return {
        lines: lines.map(l => l.trim()),
        inside: text.left >= shape.left - 2 && text.right <= shape.right + 2 && text.bottom <= shape.bottom + 2,
        bottomGap: Math.round(shape.bottom - text.bottom)
      };
    }).filter(Boolean);
  });
  const judge = nodes => {
    const all = nodes.flatMap(n => n.lines);
    const find = head => (nodes.find(n => n.lines.join('').replace(/\s/g, '').startsWith(head)) || { lines: [] }).lines;
    return {
      nodes: nodes.length,
      shortLines: all.filter(l => l.replace(/\s/g, '').length < 2),
      numberOnly: all.filter(l => /^\d+[A-Za-z]?\.$/.test(l)),
      outside: nodes.filter(n => !n.inside).map(n => n.lines.join('/') + ' ' + n.bottomGap),
      // 文節の区切りで折り返す（Chromium の auto-phrase の区切り）
      write: find('自分の言葉を').join('/'),
      gather: find('光が一冊の').join('/'),
      first: find('1.').join('/')
    };
  };
  const rows = {};
  await setDocument(page, doc);
  rows.fast = judge(await inspect());
  // Visualモードは、スタイルごとに文字の太さが違うため、4 スタイルで確かめる
  for (const style of VISUAL_STYLES) {
    await setMode(page, { style, appearance: 'light' });
    rows[style] = judge(await inspect());
  }
  // word-break: auto-phrase による文節区切りは Chromium の漸進的強化とし、WebKit でも短行・番号単独行・枠外はみ出し 0 件と全文保持を確認する
  const phraseOk = r => isWebKit
    ? (r.write.replace(/\//g, '') === '自分の言葉を書き込む' && r.gather.replace(/\//g, '') === '光が一冊の本に集まる' && /^1\.\s?ユーザー入力イベント検知$/.test(r.first.replace(/\//g, '')))
    : (r.write === '自分の言葉を/書き込む' && r.gather === '光が一冊の/本に集まる' && /^1\.\s?ユーザー入力イベント検知$/.test(r.first));
  const ok = Object.values(rows).every(r => r.nodes >= 15 && r.shortLines.length === 0 && r.numberOnly.length === 0 && r.outside.length === 0 && phraseOk(r));
  record('TC-MERMAID-031', ok && page.consoleErrors.length === 0, JSON.stringify({ ...rows, errors: page.consoleErrors }));
  await page.context().close();
}

// TC-MERMAID-019 ユーザー指定のスタイル（style / classDef / linkStyle）の保持（Issue #55）
async function testDiagramUserStyles(browser) {
  const page = await openStagePage(browser, { mode: 'fast' });
  const doc = `# Mermaid ユーザースタイル保持テスト

\`\`\`mermaid
flowchart TD
  A[デフォルトノード] --> B[スタイル指定ノード]
  B --> C[classDefノード]
  style B fill:#ff9999,stroke:#333333,stroke-width:4px,color:#123456
  classDef special fill:#bbbbff,stroke:#ff6666,stroke-width:2px,color:#654321
  class C special
  linkStyle 0 stroke:#ff1122,stroke-width:5px
\`\`\`
`;

  const inspectStyles = () => page.evaluate(() => {
    const svg = document.querySelector('.diagram-viewport svg, [data-stage-index] svg');
    if (!svg) return null;
    const bNode = svg.querySelector('g.node[id*="flowchart-B"]');
    const cNode = svg.querySelector('g.node[id*="flowchart-C"]');
    const bRect = bNode ? bNode.querySelector('rect') : null;
    const cRect = cNode ? cNode.querySelector('rect') : null;
    const bLabel = bNode ? bNode.querySelector('.nodeLabel, text, p, span') : null;
    const cLabel = cNode ? cNode.querySelector('.nodeLabel, text, p, span') : null;
    const links = Array.from(svg.querySelectorAll('.edgePath path.path, path.flowchart-link'));
    const link0 = links[0];

    const bFill = bRect ? window.getComputedStyle(bRect).fill : null;
    const bStroke = bRect ? window.getComputedStyle(bRect).stroke : null;
    const bColor = bLabel ? window.getComputedStyle(bLabel).color : null;

    const cFill = cRect ? window.getComputedStyle(cRect).fill : null;
    const cStroke = cRect ? window.getComputedStyle(cRect).stroke : null;
    const cColor = cLabel ? window.getComputedStyle(cLabel).color : null;

    const l0Stroke = link0 ? window.getComputedStyle(link0).stroke : null;

    const bOk = bFill === 'rgb(255, 153, 153)' && bStroke === 'rgb(51, 51, 51)' && bColor === 'rgb(18, 52, 86)';
    const cOk = cFill === 'rgb(187, 187, 255)' && cStroke === 'rgb(255, 102, 102)' && cColor === 'rgb(101, 67, 33)';
    const lOk = l0Stroke === 'rgb(255, 17, 34)';

    return {
      pass: bOk && cOk && lOk,
      details: { bFill, bStroke, bColor, cFill, cStroke, cColor, l0Stroke }
    };
  });

  await setDocument(page, doc);
  await waitRendered(page);
  const fastRes = await inspectStyles();

  await page.click('#btn-visual-mode');
  await waitRendered(page);
  const visualRes = await inspectStyles();

  record('TC-MERMAID-019', fastRes && fastRes.pass && visualRes && visualRes.pass, JSON.stringify({ fast: fastRes, visual: visualRes }));

  // TC-MERMAID-026 Mermaid 図表の組版品質改善（分岐ラベル揃い・サブグラフ重なり回避・円グラフドーナツ化）（#6〜#9）
  const layoutDoc = [
    '```mermaid',
    'flowchart TD',
    '  A[受付] --> B{在庫はある?}',
    '  B -->|はい| C[出荷]',
    '  B -->|いいえ| D[発注]',
    '  D --> C',
    '  subgraph Inv [在庫の引き当て]',
    '    C --> E[完了]',
    '  end',
    '```',
    '',
    '```mermaid',
    'pie title 利用ブラウザの割合',
    '  "Chrome" : 62',
    '  "Safari" : 20',
    '  "Edge" : 12',
    '  "その他" : 6',
    '```'
  ].join('\n');
  await setDocument(page, layoutDoc);
  await waitRendered(page);
  const diag31 = await page.evaluate(() => {
    const svgs = Array.from(document.querySelectorAll('#visual-stage-container .exhibition-viewport svg'));
    const flow = svgs.find(s => s.getAttribute('aria-roledescription') === 'flowchart-v2');
    const pie = svgs.find(s => s.getAttribute('aria-roledescription') === 'pie');
    const parseY = tr => {
      const m = /translate\(\s*[-\d.]+[\s,]+([-\d.]+)\s*\)/.exec(tr || '');
      return m ? parseFloat(m[1]) : null;
    };
    const labels = flow ? Array.from(flow.querySelectorAll('g.edgeLabel')).filter(l => l.textContent.trim()) : [];
    const ys = labels.map(l => parseY(l.getAttribute('transform'))).filter(y => y !== null);
    const branchAligned = ys.length === 2 && Math.abs(ys[0] - ys[1]) <= 1;
    const cluster = flow ? flow.querySelector('g.cluster') : null;
    const hasClusterPill = !!(cluster && cluster.querySelector('.vs-cluster-pill-bg'));
    const sliceFont = pie && pie.querySelector('text.slice') ? parseFloat(getComputedStyle(pie.querySelector('text.slice')).fontSize) : 0;
    const legendFont = pie && pie.querySelector('g.legend text') ? parseFloat(getComputedStyle(pie.querySelector('g.legend text')).fontSize) : 0;
    const hasDonutHole = !!(pie && pie.querySelector('.vs-pie-donut-hole'));
    return { ys, branchAligned, hasClusterPill, sliceFont, legendFont, hasDonutHole };
  });
  const diag31Ok = diag31.branchAligned && diag31.hasClusterPill && diag31.sliceFont >= 20 && diag31.legendFont >= 18 && diag31.hasDonutHole;
  record('TC-MERMAID-026', diag31Ok, JSON.stringify(diag31));
  await page.context().close();
}


module.exports = {
  testDiagramRendering,
  testSyntaxErrorCleanup,
  testDiagramLongLabel,
  testNodeLabelWrap,
  testDiagramUserStyles
};
