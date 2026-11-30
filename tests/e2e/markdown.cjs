const path = require('path');
const fs = require('fs');
const {
  ROOT_DIR,
  APP_DIR,
  APP_URL,
  SAMPLE,
  OUT_DIR,
  SHOT_DIR,
  VISUAL_STYLES,
  MODES,
  SHOWCASE_SCENES,
  sceneCount,
  record,
  openApp,
  waitRendered,
  formattedForLoad,
  loadSample,
  selectVisualStyle,
  setMode,
  openStagePage,
  setDocument,
  scrollToSlab,
  seekLight,
  ENCODING_FIXTURE,
  FORMAT_FIXTURE,
  MD_MODES,
  startWebServer,
  openWebPageWithSample
} = require('./helpers.cjs');

function inspectMarkdown(isVisual) {
  const root = document.querySelector(isVisual ? '#visual-stage-container' : '#standard-doc-container');
  const q = sel => root.querySelector(sel);
  const cs = (el, pseudo) => getComputedStyle(el, pseudo);
  const isTransparent = c => c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c);
  // 要素の背後にある最も近い不透明な背景色
  const backdrop = el => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const bg = cs(n).backgroundColor;
      if (!isTransparent(bg)) return bg;
    }
    return 'rgb(255, 255, 255)';
  };
  const px = v => parseFloat(v);
  // Visual Stage の段落・リストは、雛形（FR-VISUAL-001）を適用しない標準型の章で調べる（雛形の章は見た目を変えるため）
  const std = isVisual ? '.vs-tpl-standard ' : '';
  const body = q(`${std}h4 ~ p`);
  const h3 = q('h3'), h4 = q('h4');
  const uls = [q(`${std}ul`), q(`${std}ul ul`), q(`${std}ul ul ul`)];
  const ol = q(`${std}ol`);
  const task = Array.from(root.querySelectorAll(`${std}li`)).find(li => li.querySelector(':scope > input[type="checkbox"]'));
  const link = q('a');
  const inline = Array.from(root.querySelectorAll('code')).find(c => !c.closest('pre'));
  const pre = q('pre'), preCode = q('pre code');
  const bq = q('blockquote'), bqInner = q('blockquote blockquote');
  const table = q('table');
  const cells = table ? [2, 3].map(n => ({ th: table.querySelector(`th:nth-child(${n})`), td: table.querySelector(`td:nth-child(${n})`) })) : [];
  const hr = q('hr');
  const details = q('details'), summary = q('summary'), kbd = q('kbd'), mark = q('mark'), sub = q('sub'), sup = q('sup');
  return {
    heading: !!(h3 && h4 && body) && (() => {
      const b = cs(body), a = cs(h3), c = cs(h4);
      const stands = s => px(s.fontSize) > px(b.fontSize) || +s.fontWeight >= +b.fontWeight + 200;
      return { ok: stands(a) && stands(c) && px(a.fontSize) > px(c.fontSize), h3: [a.fontSize, a.fontWeight], h4: [c.fontSize, c.fontWeight], p: [b.fontSize, b.fontWeight] };
    })(),
    list: (() => {
      const types = uls.map(u => u && cs(u).listStyleType);
      const li = [q(`${std}ul > li`), q(`${std}ul ul > li`), q(`${std}ul ul ul > li`)];
      const indented = li.every(Boolean) && li[0].getBoundingClientRect().left < li[1].getBoundingClientRect().left && li[1].getBoundingClientRect().left < li[2].getBoundingClientRect().left;
      const olType = ol && cs(ol).listStyleType;
      const taskType = task && cs(task).listStyleType;
      const styleOk = isVisual
        ? types.join() === 'none,none,none' && olType === 'none' && cs(li[0], '::before').content !== 'none'
        : types.join() === 'disc,circle,square' && olType === 'decimal';
      return { ok: styleOk && indented && taskType === 'none', types, olType, indented, taskType };
    })(),
    link: link && (() => {
      const s = cs(link);
      return { ok: s.color !== cs(body).color && /underline/.test(s.textDecorationLine), color: s.color, p: cs(body).color, deco: s.textDecorationLine };
    })(),
    code: inline && pre && preCode && (() => {
      const i = cs(inline), p = cs(pre), pc = cs(preCode);
      const ed = document.getElementById('markdown-editor');
      const es = ed ? cs(ed) : null;
      const mono = s => /M PLUS 1 Code/.test(s.fontFamily);
      const ok = mono(i) && mono(pc) && (!es || mono(es))
        && !isTransparent(i.backgroundColor) && i.backgroundColor !== backdrop(inline)
        && !isTransparent(p.backgroundColor) && p.backgroundColor !== backdrop(pre)
        && isTransparent(pc.backgroundColor) && px(pc.borderTopWidth) === 0;
      return { ok, inlineFont: i.fontFamily, preFont: pc.fontFamily, editorFont: es && es.fontFamily, inlineBg: i.backgroundColor, inlineBackdrop: backdrop(inline), preBg: p.backgroundColor, preBackdrop: backdrop(pre), preCodeBg: pc.backgroundColor };
    })(),
    blockquote: bq && bqInner && (() => {
      const s = cs(bq);
      const ok = px(s.borderLeftWidth) >= 3 && s.borderLeftColor !== backdrop(bq) && px(s.paddingLeft) > 0 && isTransparent(s.backgroundColor)
        && bqInner.getBoundingClientRect().left > bq.getBoundingClientRect().left && px(cs(bqInner).borderLeftWidth) >= 3;
      return { ok, border: [s.borderLeftWidth, s.borderLeftColor], backdrop: backdrop(bq), bg: s.backgroundColor };
    })(),
    table: cells.length === 2 && (() => {
      const aligns = cells.map(c => [cs(c.th).textAlign, cs(c.td).textAlign]);
      return { ok: aligns[0].every(a => a === 'center') && aligns[1].every(a => a === 'right'), aligns };
    })(),
    // 水平線は、両端へ消える罫（背景のグラデーション）と中央のプリズムの飾り（::after の mask、AST-115）で描く（DD-MARKDOWN-029）
    hr: hr && (() => {
      const s = cs(hr), a = cs(hr, '::after');
      const ok = px(s.borderTopWidth) === 0 && /linear-gradient/.test(s.backgroundImage) && /hr-prism-divider/.test(a.maskImage || a.webkitMaskImage)
        && !isTransparent(a.backgroundColor) && a.backgroundColor !== backdrop(hr) && px(s.height) >= 12;
      return { ok, bg: s.backgroundImage.slice(0, 40), ornament: a.backgroundColor, backdrop: backdrop(hr), height: s.height };
    })(),
    // タスクのチェックボックスは既定の見た目を消し、チェックしたものは AST-117 のマークを mask で描く（DD-MARKDOWN-022）
    task: (() => {
      const boxes = Array.from(root.querySelectorAll(`${std}li > input[type="checkbox"]`));
      const on = boxes.find(b => b.checked), off = boxes.find(b => !b.checked);
      if (!on || !off) return { ok: false, count: boxes.length };
      const so = cs(on), sf = cs(off), after = cs(on, '::after');
      const ok = so.appearance === 'none' && sf.appearance === 'none' && px(sf.borderTopWidth) >= 1 && sf.borderTopColor !== backdrop(off)
        && so.backgroundColor !== sf.backgroundColor && /task-check/.test(after.maskImage || after.webkitMaskImage)
        && Math.abs(px(so.width) - px(so.height)) < 0.5;
      return { ok, on: so.backgroundColor, off: sf.backgroundColor, mark: after.backgroundColor };
    })(),
    html: (() => {
      const present = { details: !!details, summary: !!summary, kbd: !!kbd, mark: !!mark, sub: !!sub, sup: !!sup };
      if (!Object.values(present).every(Boolean)) return { ok: false, present };
      const framed = el => px(cs(el).borderTopWidth) >= 1 && cs(el).borderTopColor !== backdrop(el);
      const m = cs(mark);
      const small = el => px(cs(el).fontSize) < px(cs(el.parentElement).fontSize);
      // 折りたたみは既定の三角を消し、AST-116 のシェブロン（summary::before の mask）を出す（DD-MARKDOWN-030）
      const chevron = cs(summary, '::before');
      const marker = cs(summary).listStyleType === 'none' && cs(summary).display === 'flex'
        && /disclosure-chevron/.test(chevron.maskImage || chevron.webkitMaskImage) && !isTransparent(chevron.backgroundColor);
      const ok = framed(details) && framed(kbd) && marker && !isTransparent(m.backgroundColor) && m.backgroundColor !== backdrop(mark) && small(sub) && small(sup);
      return { ok, marker, details: cs(details).borderTopColor, kbd: cs(kbd).borderTopColor, mark: m.backgroundColor };
    })(),
    // 1〜7 章（最初の図の手前まで）の撮影範囲
    clip: (() => {
      const top = root.getBoundingClientRect().top + window.scrollY;
      const frame = root.querySelector('[id^="diagram-frame-"]');
      const end = isVisual ? frame.closest('.exhibition-slab') : frame;
      const r = root.getBoundingClientRect();
      return { x: r.left, y: top, width: r.width, height: end.getBoundingClientRect().top + window.scrollY - top };
    })()
  };
}

async function testMarkdownTypography(browser) {
  const page = await openApp(browser);
  await waitRendered(page);
  await loadSample(page);
  const checks = { heading: 'TC-MARKDOWN-010', list: 'TC-MARKDOWN-011', link: 'TC-MARKDOWN-012', code: 'TC-MARKDOWN-013', blockquote: 'TC-MARKDOWN-014', table: 'TC-MARKDOWN-015', hr: 'TC-MARKDOWN-016', html: 'TC-MARKDOWN-017', task: 'TC-MARKDOWN-022' };
  const byTc = {};
  for (const mode of MD_MODES) {
    await setMode(page, mode);
    const isVisual = mode.style !== 'std';
    const res = await page.evaluate(inspectMarkdown, isVisual);
    const tag = `${mode.style}-${mode.appearance}`;
    for (const [key, tc] of Object.entries(checks)) {
      (byTc[tc] = byTc[tc] || []).push({ mode: tag, ok: !!(res[key] && res[key].ok), detail: res[key] });
    }
    await page.screenshot({ path: path.join(SHOT_DIR, `md-${tag}.png`), clip: res.clip });
  }
  // TC-MARKDOWN-013 追加: 日本語を含む文字で全角 1 文字 = 半角 2 文字（1:2 等幅）になることを実測する（#259）
  const monoRatio = await page.evaluate(async () => {
    await document.fonts.load('14px "M PLUS 1 Code"', 'あいうえお1234567890');
    await document.fonts.ready;
    const ed = document.getElementById('markdown-editor');
    const c = document.createElement('canvas').getContext('2d');
    c.font = `14px ${getComputedStyle(ed).fontFamily}`;
    const full = c.measureText('あいうえお').width;
    const half = c.measureText('1234567890').width;
    return { ok: Math.abs(full - half) < 0.5 && full > 0, full, half, font: getComputedStyle(ed).fontFamily };
  });
  (byTc['TC-MARKDOWN-013'] = byTc['TC-MARKDOWN-013'] || []).push({ mode: 'mono-1to2', ok: monoRatio.ok, detail: monoRatio });
  // TC-MARKDOWN-023 折りたたみの開閉（DD-MARKDOWN-030）。開くとシェブロンが 90 度回り、中身の高さが 0 から伸びる。動きを減らす設定では即時に開く
  const toggleDetails = () => page.evaluate(async () => {
    const d = document.querySelector('#visual-stage-container details');
    const s = d.querySelector('summary');
    d.open = false;
    await new Promise(r => setTimeout(r, 400));
    s.click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const midHeight = d.getBoundingClientRect().height;
    const anims = d.getAnimations({ subtree: true });
    const running = anims.length;
    await Promise.all(anims.map(a => a.finished.catch(() => null)));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const res = { open: d.open, rotate: getComputedStyle(s, '::before').rotate, midHeight, endHeight: d.getBoundingClientRect().height, running, interp: getComputedStyle(d).interpolateSize };
    d.open = false;
    return res;
  });
  const motion = await toggleDetails();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = await toggleDetails();
  await page.emulateMedia({ reducedMotion: null });
  record('TC-MARKDOWN-023', motion.open && motion.rotate === '90deg' && motion.running > 0 && motion.midHeight < motion.endHeight && motion.interp === 'allow-keywords'
    && still.open && still.running === 0 && still.midHeight === still.endHeight, JSON.stringify({ motion, still }));
  for (const [tc, rows] of Object.entries(byTc)) {
    const failed = rows.filter(r => !r.ok);
    record(tc, failed.length === 0, failed.length ? JSON.stringify(failed) : `${rows.length} モード`);
  }
  // TC-MARKDOWN-018 サンプルの HTML の例に独自の class がない
  const sample = fs.readFileSync(SAMPLE, 'utf8').replace(/```[\s\S]*?```/g, '');
  record('TC-MARKDOWN-018', !/<[a-z][^>]*\sclass=/i.test(sample), '');
  // TC-MARKDOWN-020 発展サンプル（notation_sample_extra1.md）の存在と HTML に独自 class がないこと
  const EXTRA_SAMPLE = path.join(APP_DIR, 'samples', 'notation_sample_extra1.md');
  const hasExtra = fs.existsSync(EXTRA_SAMPLE);
  const extraContent = hasExtra ? fs.readFileSync(EXTRA_SAMPLE, 'utf8').replace(/```[\s\S]*?```/g, '') : '';
  record('TC-MARKDOWN-020', hasExtra && !/<[a-z][^>]*\sclass=/i.test(extraContent), `extra sample exists: ${hasExtra}`);
  if (page.consoleErrors.length) record('TC-MARKDOWN-CONSOLE', false, JSON.stringify(page.consoleErrors));
  await page.close();
}

// 本文の数式（samples/notation_sample.md の 8 章）を調べる
function inspectMath(isVisual) {
  const root = document.querySelector(isVisual ? '#visual-stage-container' : '#standard-doc-container');
  const all = Array.from(root.querySelectorAll('.lucivo-math'));
  const section = Array.from(root.querySelectorAll('h2')).find(h => /数式/.test(h.textContent) && !/図の中/.test(h.textContent));
  // 8 章の段落（見出しの次の要素から、次の h2 まで。Visual Stage ではスラブの中）
  const scope = isVisual ? section.closest('.exhibition-slab') : null;
  const paras = isVisual ? Array.from(scope.querySelectorAll('p')) : (() => {
    const out = [];
    for (let n = section.nextElementSibling; n && n.tagName !== 'H2'; n = n.nextElementSibling) if (n.tagName === 'P') out.push(n);
    return out;
  })();
  const money = paras.find(p => /金額/.test(p.textContent));
  const escaped = paras.find(p => /表示できます/.test(p.textContent));
  const codeWithDollar = Array.from(root.querySelectorAll('code')).filter(c => c.textContent.includes('$'));
  return {
    rendered: {
      total: all.length,
      inline: all.filter(e => e.dataset.display === 'false').length,
      display: all.filter(e => e.dataset.display === 'true' && e.querySelector('.katex-display')).length,
      katex: all.filter(e => e.querySelector('.katex')).length,
      errors: root.querySelectorAll('.katex-error').length
    },
    notMath: {
      money: !!money && !money.querySelector('.lucivo-math') && /\$5 と \$10/.test(money.textContent),
      escaped: !!escaped && /\$100/.test(escaped.textContent) && !/\\\$100/.test(escaped.textContent) && escaped.querySelectorAll('.lucivo-math').length === 0,
      code: codeWithDollar.length >= 3 && codeWithDollar.every(c => !c.querySelector('.lucivo-math'))
    }
  };
}

async function testMathRendering(browser) {
  const page = await openApp(browser);
  await waitRendered(page);
  await loadSample(page);
  const rows = { 'TC-MARKDOWN-040': [], 'TC-MARKDOWN-041': [] };
  for (const mode of MD_MODES) {
    await setMode(page, mode);
    const r = await page.evaluate(inspectMath, mode.style !== 'std');
    const tag = `${mode.style}-${mode.appearance}`;
    const m = r.rendered;
    rows['TC-MARKDOWN-040'].push({ tag, ok: m.total === 5 && m.inline === 3 && m.display === 2 && m.katex === 5 && m.errors === 0, ...m });
    rows['TC-MARKDOWN-041'].push({ tag, ok: Object.values(r.notMath).every(Boolean), ...r.notMath });
  }
  for (const [tc, list] of Object.entries(rows)) record(tc, list.every(x => x.ok), JSON.stringify(list));
  if (page.consoleErrors.length) record('TC-MARKDOWN-CONSOLE2', false, JSON.stringify(page.consoleErrors));

  // TC-MARKDOWN-046（HTML エクスポートの数式）は、0.2.0 で HTML の書き出しを外したため保留（CR-001）
  await setMode(page, { style: 'std', appearance: 'light' });

  // TC-MARKDOWN-042 誤りのある数式・TC-MARKDOWN-045 安全性
  const doc = [
    '誤り: $\\frac{1}{$ の後も描画が続く。正しい数式 $a^2$。',
    '',
    'リンク: $\\href{javascript:alert(1)}{x}$',
    '',
    'タグ: $<img src=x onerror="window.__xss=1">$'
  ].join('\n');
  const bad = await page.evaluate(async src => {
    const ed = document.getElementById('markdown-editor');
    ed.value = src;
    renderApp();
    await new Promise(r => { setTimeout(r, 300); });
    const root = document.getElementById('standard-doc-container');
    return {
      errorShown: root.querySelectorAll('.katex-error').length >= 1,
      validRendered: Array.from(root.querySelectorAll('.lucivo-math .katex')).some(k => /a/.test(k.textContent) && /2/.test(k.textContent)),
      jsLinks: root.querySelectorAll('a[href^="javascript"]').length,
      imgs: root.querySelectorAll('img').length,
      xss: !!window.__xss
    };
  }, doc);
  record('TC-MARKDOWN-042', bad.errorShown && bad.validRendered, JSON.stringify(bad));
  record('TC-MARKDOWN-045', bad.jsLinks === 0 && bad.imgs === 0 && !bad.xss, JSON.stringify(bad));
  await page.close();

  // TC-MARKDOWN-043 KaTeX を読み込めない場合は原文を表示する
  const ctx = await browser.newContext();
  await ctx.route('**/vendor/katex/**', route => route.abort());
  const offline = await ctx.newPage();
  const pageErrors = [];
  offline.on('pageerror', e => pageErrors.push(e.message));
  await offline.goto(APP_URL);
  await offline.waitForFunction(() => typeof renderApp === 'function');
  await offline.setInputFiles('#file-input', SAMPLE);
  await offline.waitForFunction(() => document.getElementById('markdown-editor').value.length > 0);
  await offline.waitForTimeout(500);
  const raw = await offline.evaluate(() => {
    const root = document.getElementById('standard-doc-container');
    return { katex: !!window.katex, text: Array.from(root.querySelectorAll('.lucivo-math')).map(e => e.textContent).slice(0, 2), h1: !!root.querySelector('h1') };
  });
  record('TC-MARKDOWN-043', !raw.katex && raw.text[0] === '$E = mc^2$' && raw.h1 && pageErrors.length === 0, JSON.stringify({ ...raw, pageErrors }));
  await ctx.close();
}

// 色の明るさ（0〜1）。ページ内では色の文字列だけを集め、明るさはテスト側で計算する
function inspectFrontMatter(isVisual) {
  const root = document.querySelector(isVisual ? '#visual-stage-container' : '#standard-doc-container');
  const fm = root.querySelector('.front-matter');
  const btn = document.getElementById('btn-front-matter');
  const isTransparent = c => c === 'transparent' || /rgba\(.*,\s*0\)$/.test(c);
  const backdrop = el => {
    for (let n = el; n; n = n.parentElement) {
      const bg = getComputedStyle(n).backgroundColor;
      if (!isTransparent(bg)) return bg;
    }
    return 'rgb(255, 255, 255)';
  };
  const h1 = isVisual ? root.querySelector('.exhibition-hero h1') : root.querySelector('h1');
  const first = isVisual ? root.querySelector('.exhibition-slab') : root.firstElementChild;
  const info = {
    pressed: btn.getAttribute('aria-pressed'),
    present: !!fm,
    leakedYaml: /draft: false/.test(root.textContent) && !fm,
    hrBeforeH1: !isVisual && !!h1 && Array.from(root.children).indexOf(root.querySelector('hr')) > -1
      && Array.from(root.children).indexOf(root.querySelector('hr')) < Array.from(root.children).indexOf(h1),
    h1: h1 ? h1.textContent.trim() : null
  };
  if (fm) {
    const key = fm.querySelector('.fm-key'), value = fm.querySelector('.fm-value'), comment = fm.querySelector('.fm-comment');
    const bg = backdrop(fm.querySelector('pre'));
    info.label = fm.querySelector('.front-matter-label').textContent.trim();
    info.text = fm.querySelector('pre').textContent;
    info.keys = fm.querySelectorAll('.fm-key').length;
    info.comments = fm.querySelectorAll('.fm-comment').length;
    info.colors = { key: getComputedStyle(key).color, value: getComputedStyle(value).color, comment: getComputedStyle(comment).color, bg };
    info.mono = /JetBrains Mono|monospace/.test(getComputedStyle(fm.querySelector('pre')).fontFamily);
    info.atTop = isVisual ? first.contains(fm) && first.firstElementChild === fm : first === fm;
  }
  return info;
}

async function testFrontMatter(browser) {
  const page = await openApp(browser);
  await waitRendered(page);
  await loadSample(page);
  const sampleYaml = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(SAMPLE, 'utf8'))[1].replace(/\r/g, '');

  // TC-MARKDOWN-050 起動直後は OFF で、フロントマターが本文に現れない
  const off = await page.evaluate(inspectFrontMatter, false);
  record('TC-MARKDOWN-050', off.pressed === 'false' && !off.present && !off.leakedYaml && !off.hrBeforeH1 && off.h1 === 'Lucivo サンプル文書', JSON.stringify(off));

  // TC-MARKDOWN-051 ON にすると、本文モードごとに書いたとおりの YAML が色分けされて本文の前に表示される
  await page.click('#btn-front-matter');
  await waitRendered(page);
  const rows = [];
  for (const mode of MD_MODES) {
    await setMode(page, mode);
    const isVisual = mode.style !== 'std';
    const r = await page.evaluate(inspectFrontMatter, isVisual);
    const c = r.colors || {};
    const ok = r.pressed === 'true' && r.present && r.text === sampleYaml && r.label === 'Front Matter' && r.mono && r.atTop
      && r.keys >= 6 && r.comments === 1 && c.key !== c.value && c.key !== c.bg && c.value !== c.bg && c.comment !== c.bg;
    rows.push({ tag: `${mode.style}-${mode.appearance}`, ok, keys: r.keys, comments: r.comments, colors: c, atTop: r.atTop, textMatches: r.text === sampleYaml });
    const box = await page.$(`${isVisual ? '#visual-stage-container' : '#standard-doc-container'} .front-matter`);
    if (box) await box.screenshot({ path: path.join(SHOT_DIR, `fm-${mode.style}-${mode.appearance}.png`) });
  }
  record('TC-MARKDOWN-051', rows.every(r => r.ok), JSON.stringify(rows));

  // TC-MARKDOWN-052 Visual Stage で OFF にでき、通常モードに戻っても OFF のまま
  await page.click('#btn-front-matter');
  await waitRendered(page);
  const visOff = await page.evaluate(inspectFrontMatter, true);
  await setMode(page, { style: 'std', appearance: 'light' });
  const stdOff = await page.evaluate(inspectFrontMatter, false);
  record('TC-MARKDOWN-052', !visOff.present && visOff.pressed === 'false' && !stdOff.present && stdOff.pressed === 'false', JSON.stringify({ visOff, stdOff }));

  // TC-MARKDOWN-053 フロントマターでない --- は水平線のまま。ON でも枠は出ない
  await page.click('#btn-front-matter');
  const notFm = await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    const root = document.getElementById('standard-doc-container');
    const results = {};
    ed.value = '---\n\n# 見出し\n\n本文';
    renderApp();
    results.unclosed = { fm: !!root.querySelector('.front-matter'), hr: root.querySelectorAll('hr').length };
    ed.value = '# 見出し\n\n---\n\ntitle: x\n\n---\n';
    renderApp();
    results.middle = { fm: !!root.querySelector('.front-matter'), hr: root.querySelectorAll('hr').length };
    ed.value = '---\n---\n# 見出し';
    renderApp();
    results.empty = { fm: !!root.querySelector('.front-matter'), h1: !!root.querySelector('h1'), hr: root.querySelectorAll('hr').length };
    return results;
  });
  record('TC-MARKDOWN-053', !notFm.unclosed.fm && notFm.unclosed.hr === 1 && !notFm.middle.fm && notFm.middle.hr === 2 && notFm.empty.fm && notFm.empty.h1 && notFm.empty.hr === 0,
    JSON.stringify(notFm));

  // TC-MARKDOWN-054 フロントマターの中の HTML は文字として表示され、実行されない
  const safe = await page.evaluate(() => {
    const ed = document.getElementById('markdown-editor');
    ed.value = '---\ntitle: <img src=x onerror="window.__fmxss=1">\n# <script>window.__fmxss=2</script>\n---\n本文';
    renderApp();
    const fm = document.querySelector('#standard-doc-container .front-matter');
    return { fm: !!fm, imgs: fm ? fm.querySelectorAll('img, script').length : -1, shown: fm ? /<img src=x/.test(fm.textContent) : false, xss: !!window.__fmxss };
  });
  await page.waitForTimeout(200);
  const xssAfter = await page.evaluate(() => !!window.__fmxss);
  record('TC-MARKDOWN-054', safe.fm && safe.imgs === 0 && safe.shown && !safe.xss && !xssAfter, JSON.stringify({ ...safe, xssAfter }));
  if (page.consoleErrors.length) record('TC-MARKDOWN-CONSOLE3', false, JSON.stringify(page.consoleErrors));
  await page.close();
}

// フォルダ構成のツリー（TC-MARKDOWN-024〜026）
async function testTree(browser) {
  const page = await openStagePage(browser);
  const md = [
    '# ツリー', '',
    'フォルダ1', '├フォルダ2', '└ファイル', '',
    '```', 'lucivo/', '├── public/', '│   ├── index.html', '│   └── js/', '│       ├── app.js      # 本体', '│       └── profile.png', '└── README  ← 説明', '```', '',
    '```tree', 'project', '|-- src', '|   `-- main.py', '`-- assets', '```', '',
    '```tree', 'docs/', '  guide/', '    intro.md', '  ...', '```', '',
    '```text', '├ そのまま', '└ 表示する', '```', '',
    '├ 1 行だけの罫線は段落のまま', '',
    '記号の入った文章', '|- この行と', '|- この行があっても、段落の ASCII の罫線はツリーにしない', ''
  ].join('\n');
  const inspect = () => page.evaluate(() => {
    const root = document.getElementById(state.isVisualMode ? 'visual-stage-container' : 'standard-doc-container');
    return {
      trees: Array.from(root.querySelectorAll('.md-tree')).map(t => Array.from(t.querySelectorAll('.md-tree-row')).map(r =>
        Array.from(r.querySelectorAll('.md-tree-g')).map(g => g.className.replace('md-tree-g is-', '')).join(',') + '|'
        + r.querySelector('.md-tree-icon').className.replace('md-tree-icon is-', '') + '|' + r.querySelector('.md-tree-name').textContent)),
      notes: Array.from(root.querySelectorAll('.md-tree-note')).map(n => n.textContent).filter(Boolean),
      pres: Array.from(root.querySelectorAll('pre')).map(p => p.textContent.trim().split('\n')[0]),
      paras: Array.from(root.querySelectorAll('p')).map(p => p.textContent.trim()).filter(t => /罫線|文章/.test(t)),
      // 縦線と横線が描かれている（::before / ::after の枠）
      lineShown: (() => {
        const g = root.querySelector('.md-tree-g.is-tee');
        if (!g) return false;
        const before = getComputedStyle(g, '::before');
        const after = getComputedStyle(g, '::after');
        return before.borderLeftStyle === 'solid' && after.borderTopStyle === 'solid';
      })()
    };
  });
  await setDocument(page, md);
  const fast = await inspect();
  const expected = [
    ['|folder|フォルダ1', 'tee|folder|フォルダ2', 'end|file|ファイル'],
    ['|folder|lucivo', 'tee|folder|public', 'pipe,tee|code|index.html', 'pipe,end|folder|js', 'pipe,blank,tee|code|app.js', 'pipe,blank,end|image|profile.png', 'end|file|README'],
    ['|folder|project', 'tee|folder|src', 'pipe,end|code|main.py', 'end|folder|assets'],
    ['|folder|docs', 'tee|folder|guide', 'pipe,end|doc|intro.md', 'end|file|...']
  ];
  // TC-MARKDOWN-024: 段落・言語名なし・ASCII・字下げの書き方を、階層・枝の形・アイコン・注釈として読む
  record('TC-MARKDOWN-024', JSON.stringify(fast.trees) === JSON.stringify(expected) && fast.notes.join() === '本体,説明' && fast.lineShown,
    JSON.stringify({ trees: fast.trees, notes: fast.notes, lineShown: fast.lineShown }));
  // TC-MARKDOWN-025: text と書いたコードブロック、罫線が 1 行だけの段落、記号の入った普通の文章は、ツリーにしない
  record('TC-MARKDOWN-025', fast.pres.length === 1 && fast.pres[0] === '├ そのまま' && fast.paras.length === 2,
    JSON.stringify({ pres: fast.pres, paras: fast.paras }));

  // TC-MARKDOWN-026: Visualモード（Light / Dark）でも同じツリーを描き、同梱の発展サンプルの 12 章もツリーになる
  const visualRows = [];
  for (const appearance of ['light', 'dark']) {
    await setMode(page, { style: 'cards', appearance });
    const v = await inspect();
    visualRows.push({ appearance, same: JSON.stringify(v.trees) === JSON.stringify(expected), lineShown: v.lineShown });
  }
  await setMode(page, { style: 'std', appearance: 'light' });
  await page.evaluate(() => { currentSampleFile = 'notation_sample_extra1.md'; });
  await setDocument(page, fs.readFileSync(path.join(APP_DIR, 'samples', 'notation_sample_extra1.md'), 'utf8'));
  const sample = await inspect();
  record('TC-MARKDOWN-026', visualRows.every(r => r.same && r.lineShown) && sample.trees.length === 3
    && sample.trees[1].join('/') === '|folder|資料/tee|doc|企画書.md/tee|folder|画像フォルダ/pipe,end|image|全体図.png/end|doc|議事録.md'
    && page.consoleErrors.length === 0,
  JSON.stringify({ visualRows, sampleTrees: sample.trees, errors: page.consoleErrors }));
  await page.context().close();
}


async function testFootnotes(browser) {
  const page = await openStagePage(browser);
  const md = [
    '# 脚注', '',
    '## 1. 章 A', '',
    '本文 A[^a] と[^b]、再参照[^a]、定義のない[^zz]。', '',
    '## 2. 章 B', '',
    '本文 B[^b]。', '',
    '```text', '[^a]', '```', '',
    '[^a]: 脚注 A',
    '[^b]: 脚注 B [リンク](https://example.com)',
    '[^unused]: 参照されない脚注', ''
  ].join('\n');
  await setDocument(page, md);
  const inspect = () => page.evaluate(() => {
    const root = document.getElementById(state.isVisualMode ? 'visual-stage-container' : 'standard-doc-container');
    const lists = Array.from(root.querySelectorAll('.lucivo-footnotes')).map(l => ({
      inSlab: !!l.closest('.exhibition-slab'),
      nums: Array.from(l.querySelectorAll('.fn-num')).map(n => n.textContent),
      texts: Array.from(l.querySelectorAll('.fn-text')).map(n => n.textContent),
      link: !!l.querySelector('.fn-text a[href="https://example.com"]')
    }));
    const ids = Array.from(root.querySelectorAll('[id]')).map(e => e.id);
    const hrefs = Array.from(root.querySelectorAll('sup.fn-ref a, .fn-back')).map(a => a.getAttribute('href').slice(1));
    return {
      refs: Array.from(root.querySelectorAll('sup.fn-ref a')).map(a => a.textContent),
      lists,
      duplicateIds: ids.length - new Set(ids).size,
      brokenLinks: hrefs.filter(h => !document.getElementById(h)).length,
      defLeft: /\[\^[a-z]+\]:/.test(root.textContent),
      undefinedLiteral: root.textContent.includes('[^zz]'),
      codeLiteral: Array.from(root.querySelectorAll('pre')).some(p => p.textContent.trim() === '[^a]')
    };
  });
  await setMode(page, { style: 'std', appearance: 'light' });
  const fast = await inspect();
  await page.screenshot({ path: path.join(SHOT_DIR, 'footnotes-fast.png') });
  await setMode(page, { style: 'shapes', appearance: 'light' });
  const visual = await inspect();
  await page.locator('#visual-stage-container .exhibition-slab', { has: page.locator('.lucivo-footnotes') }).first().screenshot({ path: path.join(SHOT_DIR, 'footnotes-visual.png') });
  const common = r => r.defLeft === false && r.undefinedLiteral && r.codeLiteral && r.duplicateIds === 0 && r.brokenLinks === 0;
  const fastOk = JSON.stringify(fast.refs) === '["1","2","1","2"]' && fast.lists.length === 1 && !fast.lists[0].inSlab
    && JSON.stringify(fast.lists[0].nums) === '["1","2"]' && fast.lists[0].link && common(fast);
  const visualOk = JSON.stringify(visual.refs) === '["1","2","1","2"]' && visual.lists.length === 2 && visual.lists.every(l => l.inSlab)
    && JSON.stringify(visual.lists[0].nums) === '["1","2"]' && JSON.stringify(visual.lists[1].nums) === '["2"]' && common(visual);
  record('TC-MARKDOWN-027', fastOk && visualOk && page.consoleErrors.length === 0, JSON.stringify({ fast, visual, errors: page.consoleErrors }));
  await page.close();
}

// TC-MARKDOWN-028 絵文字ショートコード（FR-MARKDOWN-009）。表は、ショートコードを含む文書を描くときだけ読み込む
async function testEmojiShortcodes(browser) {
  const page = await openStagePage(browser);
  const emojiScriptLoaded = () => page.evaluate(() => Array.from(document.scripts).some(s => /js\/emoji\.js/.test(s.src)));
  await setDocument(page, ['# 絵文字なし', '', '## 章', '', '時刻は 10:30:15 です。', ''].join('\n'));
  const beforeLoaded = await emojiScriptLoaded();
  const md = [
    '# 絵文字', '',
    '## 章', '',
    '完了 :white_check_mark: と :rocket: と :+1: と :unknown_name_x: と時刻 10:30:15。',
    'コード `:rocket:` と URL https://example.com/a:rocket:b です。', '',
    '```text', ':rocket:', '```', ''
  ].join('\n');
  await setDocument(page, md);
  await page.waitForFunction(() => !document.querySelector('.lucivo-emoji-pending') && document.querySelector('.lucivo-emoji'), null, { timeout: 15000 });
  const inspect = () => page.evaluate(() => {
    const root = document.getElementById(state.isVisualMode ? 'visual-stage-container' : 'standard-doc-container');
    const text = root.textContent;
    return {
      emojis: Array.from(root.querySelectorAll('.lucivo-emoji')).map(e => e.textContent),
      pending: root.querySelectorAll('.lucivo-emoji-pending').length,
      unknownLiteral: text.includes(':unknown_name_x:'),
      timeLiteral: text.includes('10:30:15'),
      inlineCode: Array.from(root.querySelectorAll('code')).some(c => c.textContent === ':rocket:'),
      codeBlock: Array.from(root.querySelectorAll('pre')).some(p => p.textContent.trim() === ':rocket:'),
      urlLiteral: Array.from(root.querySelectorAll('a')).some(a => a.textContent.includes('a:rocket:b'))
    };
  });
  const afterLoaded = await emojiScriptLoaded();
  const fast = await inspect();
  await setMode(page, { style: 'shapes', appearance: 'light' });
  const visual = await inspect();
  const ok = r => JSON.stringify(r.emojis) === JSON.stringify(['✅', '🚀', '👍']) && r.pending === 0 && r.unknownLiteral && r.timeLiteral && r.inlineCode && r.codeBlock && r.urlLiteral;
  record('TC-MARKDOWN-028', !beforeLoaded && afterLoaded && ok(fast) && ok(visual) && page.consoleErrors.length === 0, JSON.stringify({ beforeLoaded, afterLoaded, fast, visual, errors: page.consoleErrors }));
  await page.close();
}


// ローカルの画像（TC-MARKDOWN-030〜032）
async function testLocalImages(browser) {
  const page = await openStagePage(browser);
  const logo = path.join(APP_DIR, 'assets', 'logos', 'light', 'favicon.svg').replace(/\\/g, '/');
  const fileUrl = 'file://' + (logo.startsWith('/') ? '' : '/') + logo;
  const md = [
    '# 画像',
    `![file-url](${fileUrl})`,
    `<img alt="html-file-url" src="${fileUrl}" width="48">`,
    `![abs](${logo})`,
    '![win-slash](C:/work/a.png)',
    '![win-backslash](C:\\work\\docs\\a.png)',
    '<img alt="html-win" src="C:\\work\\a.png">',
    '<img alt="unc" src="\\\\server\\share\\a.png">',
    '![rel](images/missing.png)',
    '<img alt="js" src="javascript:alert(1)">',
    '[link](file:///etc/hosts) <a href="file:///etc/hosts">a</a>'
  ].join('\n\n');
  const rows = [];
  for (const mode of ['fast', 'visual']) {
    if (mode === 'visual') await page.click('#btn-visual-mode');
    await setDocument(page, md);
    await page.waitForFunction(() => {
      const root = document.getElementById(state.isVisualMode ? 'visual-stage-container' : 'standard-doc-container');
      const imgs = Array.from(root.querySelectorAll('img')).filter(i => i.getAttribute('alt') !== 'js');
      return imgs.every(i => i.complete);
    }, null, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(300);
    rows.push(await page.evaluate(() => {
      const root = document.getElementById(state.isVisualMode ? 'visual-stage-container' : 'standard-doc-container');
      const img = alt => root.querySelector(`img[alt="${alt}"]`);
      const missing = Array.from(root.querySelectorAll('.img-missing')).map(m => ({
        label: m.getAttribute('aria-label'), path: m.querySelector('.img-missing-path').textContent, hint: Boolean(m.querySelector('.img-missing-hint'))
      }));
      const loaded = alt => { const i = img(alt); return Boolean(i && i.complete && i.naturalWidth > 0); };
      return {
        visual: state.isVisualMode,
        fileUrl: loaded('file-url'), htmlFileUrl: loaded('html-file-url'), // 指定した幅（width="48"）を、組んだときの幅で見る。版面の比率のページでは、詰める段階の zoom で画面上の幅が縮むため（DD-VISUAL-102）
        htmlWidth: img('html-file-url') && img('html-file-url').offsetWidth, abs: loaded('abs'),
        missing,
        jsSrc: img('js') ? img('js').getAttribute('src') : 'removed',
        fileLinks: Array.from(root.querySelectorAll('a')).filter(a => /^file:/i.test(a.getAttribute('href') || '')).length
      };
    }));
  }
  const byLabel = (r, alt) => r.missing.find(m => m.label === `画像を読み込めません: ${alt}`);
  // TC-MARKDOWN-030: file:// の URL と絶対パスは表示され、Windows のパスは file:/// の URL に直る
  record('TC-MARKDOWN-030', rows.every(r => r.fileUrl && r.htmlFileUrl && Math.round(r.htmlWidth) === 48 && r.abs
    && (byLabel(r, 'win-slash') || {}).path === 'file:///C:/work/a.png'
    && (byLabel(r, 'win-backslash') || {}).path === 'file:///C:/work/docs/a.png'
    && (byLabel(r, 'html-win') || {}).path === 'file:///C:/work/a.png'
    && (byLabel(r, 'unc') || {}).path === 'file://server/share/a.png'), JSON.stringify(rows));
  // TC-MARKDOWN-031: 読み込めない画像は、読み込めないことと src を示す。相対パスには、相対パスを使えない理由を添える
  record('TC-MARKDOWN-031', rows.every(r => (byLabel(r, 'rel') || {}).path === 'images/missing.png' && byLabel(r, 'rel').hint
    && !byLabel(r, 'win-slash').hint), JSON.stringify(rows.map(r => r.missing)));
  // TC-MARKDOWN-032: 画像の src の javascript: と、リンクの file: は、今までどおり消す
  record('TC-MARKDOWN-032', rows.every(r => r.jsSrc === null && r.fileLinks === 0) && page.consoleErrors.filter(e => !/ERR_FILE_NOT_FOUND|Failed to load resource/.test(e)).length === 0,
    JSON.stringify({ rows: rows.map(r => ({ jsSrc: r.jsSrc, fileLinks: r.fileLinks })), errors: page.consoleErrors }));
  await page.context().close();
}

// TC-MARKDOWN-061〜063 プレビューの幅の設定（FR-MARKDOWN-010, #498）。図の倍率（Fit / 1:n / n:1）と同じ考え方で、
// 選択ごとに本文カードの幅を、Canvas エリア（#preview-scroll）の大きさと比べる。紙面の比率は 16:10
async function testPreviewWidth(browser) {
  const open = async viewport => {
    const page = await openStagePage(browser, { viewport });
    await page.click('[data-view-mode="canvas"]');
    await waitRendered(page);
    return page;
  };
  const measure = page => page.evaluate(() => {
    const area = document.getElementById('preview-scroll');
    return {
      card: Math.round(document.getElementById('standard-doc-container').getBoundingClientRect().width),
      areaW: area.clientWidth,
      areaH: area.clientHeight,
      attr: document.documentElement.getAttribute('data-preview-width'),
      overflowX: area.scrollWidth > area.clientWidth
    };
  });
  const choose = async (page, value) => {
    await page.click('#btn-open-settings');
    await page.selectOption('#setting-preview-width', value);
    await page.click('#btn-close-settings');
    await page.waitForTimeout(300);
  };
  const near = (a, b) => Math.abs(a - b) <= 1.5;

  // 横長の画面（2000 x 1000）: Fit と n:1 は縦で決まり、1:n は横で決まる
  const wideScreen = await open({ width: 2000, height: 1000 });
  const standard = await measure(wideScreen);
  await choose(wideScreen, 'fit');
  const fit = await measure(wideScreen);
  await choose(wideScreen, 'width');
  const width = await measure(wideScreen);
  await choose(wideScreen, 'height');
  const height = await measure(wideScreen);
  record('TC-MARKDOWN-061',
    standard.attr === null && standard.card <= 864 && standard.card > 800
      && fit.attr === 'fit' && near(fit.card, fit.areaH * 1.6) && fit.card < fit.areaW && !fit.overflowX
      && width.attr === 'width' && near(width.card, width.areaW) && !width.overflowX
      && height.attr === 'height' && near(height.card, height.areaH * 1.6) && !height.overflowX
      && wideScreen.consoleErrors.length === 0,
    JSON.stringify({ standard, fit, width, height, errors: wideScreen.consoleErrors }));

  // 保存と復元、および標準へ戻すと属性を外す
  await choose(wideScreen, 'width');
  await wideScreen.reload();
  await wideScreen.waitForFunction(() => typeof renderApp === 'function' && document.getElementById('telemetry-status'));
  await wideScreen.click('[data-view-mode="canvas"]');
  await waitRendered(wideScreen);
  const restored = await measure(wideScreen);
  const selectValue = await wideScreen.evaluate(() => document.getElementById('setting-preview-width').value);
  await choose(wideScreen, 'standard');
  const back = await measure(wideScreen);
  const stored = await wideScreen.evaluate(() => localStorage.getItem('lucivo-preview-width'));
  record('TC-MARKDOWN-062',
    restored.attr === 'width' && near(restored.card, restored.areaW) && selectValue === 'width'
      && back.attr === null && back.card <= 864 && stored === null,
    JSON.stringify({ restored, selectValue, back, stored }));
  await wideScreen.close();

  // 縦に長い画面（1300 x 1400。エリアが 16:10 より縦長）: Fit は横で止まり、n:1 は横にはみ出してスクロールする
  const tallScreen = await open({ width: 1300, height: 1400 });
  await choose(tallScreen, 'fit');
  const tallFit = await measure(tallScreen);
  await choose(tallScreen, 'height');
  const tallHeight = await measure(tallScreen);
  record('TC-MARKDOWN-063',
    near(tallFit.card, tallFit.areaW) && tallFit.card < tallFit.areaH * 1.6 && !tallFit.overflowX
      && near(tallHeight.card, tallHeight.areaH * 1.6) && tallHeight.card > tallHeight.areaW && tallHeight.overflowX
      && tallScreen.consoleErrors.length === 0,
    JSON.stringify({ tallFit, tallHeight, errors: tallScreen.consoleErrors }));
  await tallScreen.close();
}

module.exports = {
  testPreviewWidth,
  testMarkdownTypography,
  testMathRendering,
  testFrontMatter,
  testTree,
  testFootnotes,
  testEmojiShortcodes,
  testLocalImages
};
