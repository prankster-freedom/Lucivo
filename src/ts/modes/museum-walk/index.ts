// ミュージアム・ウォーク（#63、FR-PRESENTMODE-001, DD-PRESENTMODE-010〜020）。
// 文書を 1 本の連続した建築空間（回廊・広間・小部屋）に置き直し、歩いて読み進む。
// js/modes/museum-walk.js として別にビルドし、ヘッダーの「発表」のドロップダウンで選んだときだけ読み込む（NFR-006）。
// 本体のモジュールは import せず、enter(host) で受け取る host だけを使う（ARC-PRESENTMODE-006）。
// Visualモードの DOM は読むだけで書き換えない。空間は <body> の直下の重ね（#museum-walk）に作る。
import { readOutline, isOutlineEmpty } from './outline';
import { layout, elevationAt, rampSpans, type Plan } from './layout';
import { CAMERA_SPEC, REDUCED_MOTION, defaultCamera, loadCamera, direct, clamp, type Cam, type CameraValues } from './camera';
import { buildWorld, createMeasurer, preloadPartImages, updateWorld, updateStandAppearance, perspectiveFor, RENDER_LEVELS, type LightLevel, type WorldRefs } from './world';
import { attachInput, stepWalk, type Input } from './input';
import { figureImages, revokeFigures, type FigureImages } from './figure';

// enter(host) で受け取る、本体の機能（doc/2.ARCHITECTURE.md 5.8 の host の表）。このモードが使う分だけを書く
interface ModeHost {
  showVisualCanvas(opts?: { appearance?: 'dark' | 'light' }): Promise<HTMLElement | null>;
  restoreView(): void;
  isDocumentEmpty(): boolean;
  setLights(on: boolean): void;
  toast(message: string): void;
  appearance(): 'dark' | 'light';
  setAppearance(appearance: 'dark' | 'light'): Promise<HTMLElement | null>;
  lang?(): 'ja' | 'en';
}

const APPEARANCE_KEY = 'lucivo-museum-walk-appearance';
// 大きさの分からない作品（読み込めなかった画像）の、仮の大きさ（3:2 の横長）
const WORK_FALLBACK = { width: 1200, height: 800 };

function loadAppearance(): 'dark' | 'light' {
  try {
    return localStorage.getItem(APPEARANCE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function saveAppearance(appearance: 'dark' | 'light'): void {
  try {
    localStorage.setItem(APPEARANCE_KEY, appearance);
  } catch {
    // storage 利用不可時は保存を省略する
  }
}

// 描画の軽さ（#426、DD-PRESENTMODE-021）。決める順は、URL の指定 → 保存した段階 → 端末の既定
const LIGHT_KEY = 'lucivo-museum-walk-light';

function parseLight(value: string | null): LightLevel | null {
  const n = Number(value);
  return value !== null && Number.isInteger(n) && n >= 1 && n <= 4 ? (n as LightLevel) : null;
}

// スマホ（タッチ主体の小さい画面）か
function isPhoneScreen(): boolean {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches
    && Math.min(window.innerWidth, window.innerHeight) <= 768;
}

function resolveLight(): LightLevel {
  const q = location.search + location.hash;
  const fromUrl = q.match(/[?&#]museum-light=(\d+)(?![0-9])/);
  const urlLevel = fromUrl ? parseLight(fromUrl[1]) : null;
  if (urlLevel) return urlLevel;
  // museum-mem は、確認用に配った切り替え。段階 3 の別名として残す（#421）
  if (/museum-mem/.test(q)) return 3;
  try {
    const saved = parseLight(localStorage.getItem(LIGHT_KEY));
    if (saved) return saved;
  } catch {
    // storage 利用不可時は、保存した段階を使わない
  }
  return isPhoneScreen() ? 3 : 1;
}

const S = {
  active: false,
  starting: false,
  host: null as ModeHost | null,
  root: null as HTMLElement | null,
  plan: null as Plan | null,
  refs: null as WorldRefs | null,
  lightness: 1 as LightLevel,
  input: null as Input | null,
  figuresByAppearance: {} as Partial<Record<'dark' | 'light', FigureImages[]>>,
  appearanceGen: 0,
  cam: null as Cam | null,
  camera: defaultCamera() as CameraValues,
  gaze: true,
  light: false,
  reduced: false,
  P: 800,
  raf: 0,
  last: 0,
  fullscreen: false,
  panel: null as HTMLElement | null
};

function isPortrait(): boolean {
  return window.innerWidth < window.innerHeight * 0.8;
}

function syncPerspective(): void {
  if (!S.refs || !S.cam) return;
  const nextP = perspectiveFor(S.cam.fov, window.innerWidth);
  if (Math.abs(nextP - S.P) > 0.5) {
    S.P = nextP;
    S.refs.view.style.perspective = `${S.P}px`;
  }
}

function fit(): void {
  if (!S.refs) return;
  const fov = S.cam ? S.cam.fov : S.camera.fov;
  S.P = perspectiveFor(fov, window.innerWidth);
  S.refs.view.style.perspective = `${S.P}px`;
}

function frame(now: number): void {
  if (!S.active || !S.cam || !S.plan || !S.refs || !S.input) return;
  const dt = Math.min(0.05, (now - S.last) / 1000);
  S.last = now;
  stepWalk(S.cam, S.input.held, dt, S.camera, S.plan.start, S.plan.end, now);
  direct(S.cam, dt, S.plan, S.camera, S.gaze, isPortrait());
  syncPerspective();
  updateWorld(S.refs, S.plan, S.cam, S.P, S.reduced);
  S.raf = requestAnimationFrame(frame);
}

function setLight(on: boolean): void {
  S.light = on;
  S.root?.classList.toggle('is-light', on);
}

async function applyStandAppearance(target: 'dark' | 'light'): Promise<void> {
  const gen = ++S.appearanceGen;
  let figs = S.figuresByAppearance[target];
  if (!figs) {
    const host = S.host;
    if (!host) return;
    const source = await host.setAppearance(target);
    if (!S.active || gen !== S.appearanceGen || !source) return;
    figs = readOutline(source).figures.map(svg => figureImages(svg));
    if (!S.active || gen !== S.appearanceGen) {
      revokeFigures(figs);
      return;
    }
    S.figuresByAppearance[target] = figs;
  }
  if (!S.active || !S.refs) return;
  updateStandAppearance(S.refs, figs, target);
}

function backToEntrance(): void {
  if (!S.cam || !S.plan) return;
  S.cam.z = S.plan.start;
  S.cam.y = elevationAt(S.plan, S.plan.start);
  S.cam.vel = 0;
  S.cam.userYaw = 0;
  S.cam.zoom = 0;
  S.cam.zoomTarget = 0;
  S.cam.zoomPhase = 0;
  S.cam.fov = S.camera.fov;
  syncPerspective();
}

// 歩く以外のキー
function command(key: string): boolean {
  if (key === 'Escape') exit();
  else if (key === 'g' || key === 'G') S.gaze = !S.gaze;
  else if (key === 't' || key === 'T') {
    const next = !S.light;
    const nextAppearance = next ? 'light' : 'dark';
    saveAppearance(nextAppearance);
    setLight(next);
    void applyStandAppearance(nextAppearance);
  }
  else if (key === 'r' || key === 'R' || key === 'Home') backToEntrance();
  else if ((key === 'c' || key === 'C') && S.panel) S.panel.hidden = !S.panel.hidden;
  else return false;
  return true;
}

function isEnLang(host?: ModeHost | null): boolean {
  if (host && typeof host.lang === 'function') return host.lang() === 'en';
  return typeof document !== 'undefined' && document.documentElement.lang === 'en';
}

function emptyMessage(host?: ModeHost | null): string {
  return isEnLang(host)
    ? 'No document to show in Museum Walk'
    : 'ミュージアム・ウォークで見せる文書がありません';
}

function buildChrome(root: HTMLElement, en: boolean): void {
  const hud = document.createElement('div');
  hud.className = 'mw-hud';
  hud.innerHTML = en
    ? '<span class="mw-hint-wide">Scroll · ↑ ↓ · Swipe to walk / Ctrl+Wheel · + - Zoom / Drag to look / G Auto-gaze / T Theme / R Entrance / Esc Exit</span>'
      + '<span class="mw-hint-narrow">Swipe to walk · Drag to look around</span>'
    : '<span class="mw-hint-wide">スクロール・↑ ↓・スワイプで歩く ／ Ctrl+ホイール・+ - 近寄る ／ ドラッグで見回す ／ G 視線の自動 ／ T 明暗 ／ R 入口へ ／ Esc 終了</span>'
      + '<span class="mw-hint-narrow">スワイプで歩く ・ ドラッグで見回す</span>';
  root.appendChild(hud);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'mw-exit';
  close.setAttribute('aria-label', en ? 'Exit Museum Walk' : 'ミュージアム・ウォークを終える');
  close.textContent = '✕';
  close.addEventListener('click', () => exit());
  root.appendChild(close);
}

// カメラワークの調整のパネル（DD-PRESENTMODE-019）。URL に museum-tune を含めて開いたときだけ作る。CAMERA_SPEC から作る
function buildPanel(root: HTMLElement): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'mw-panel';
  panel.hidden = true;
  const box = document.createElement('textarea');
  box.spellcheck = false;
  const sliders = new Map<string, { input: HTMLInputElement; out: HTMLOutputElement }>();
  const exportValues = () => {
    const o: CameraValues = {};
    for (const row of CAMERA_SPEC) if (row.length > 1) o[row[0]] = S.camera[row[0]];
    box.value = JSON.stringify(o);
  };
  const sync = () => {
    sliders.forEach((s, key) => {
      s.input.value = String(S.camera[key]);
      s.out.textContent = String(S.camera[key]);
    });
    exportValues();
    fit();
  };
  for (const row of CAMERA_SPEC) {
    if (row.length === 1) {
      const h = document.createElement('h4');
      h.textContent = row[0];
      panel.appendChild(h);
      continue;
    }
    const [key, label, , min, max, step] = row;
    const line = document.createElement('label');
    const name = document.createElement('span');
    name.textContent = label;
    const out = document.createElement('output');
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.addEventListener('input', () => {
      S.camera[key] = Number(input.value);
      out.textContent = input.value;
      exportValues();
      fit();
    });
    // 矢印キーを、つまみではなく歩く操作に戻す
    input.addEventListener('change', () => input.blur());
    line.append(name, out, input);
    panel.appendChild(line);
    sliders.set(key, { input, out });
  }
  const buttons = document.createElement('div');
  buttons.className = 'mw-panel-buttons';
  const button = (text: string, fn: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => {
      fn();
      b.blur();
    });
    buttons.appendChild(b);
  };
  button('コピー', () => {
    box.select();
    navigator.clipboard?.writeText(box.value).catch(() => {});
  });
  button('読み込む', () => {
    try {
      loadCamera(S.camera, JSON.parse(box.value));
    } catch {
      // 読めない値は無視する
    }
    sync();
  });
  button('初期値', () => {
    S.camera = defaultCamera();
    sync();
  });
  panel.append(buttons, box);
  panel.addEventListener('wheel', e => e.stopPropagation());
  root.appendChild(panel);
  sync();
  return panel;
}

function getFullscreenElement(): Element | null {
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

function onFullscreenChange(): void {
  if (getFullscreenElement()) {
    if (S.active) S.fullscreen = true;
  } else if (S.active && S.fullscreen) {
    exit();
  }
}

/* ------------------------------------------------------------------------
   始める・終える（DD-PRESENTMODE-011）
   ------------------------------------------------------------------------ */
async function enter(host: ModeHost, opts: { appearance?: 'dark' | 'light' } = {}): Promise<boolean> {
  if (S.active || S.starting) return true;
  const en = isEnLang(host);
  if (host.isDocumentEmpty()) {
    host.toast(emptyMessage(host));
    return false;
  }
  S.starting = true;
  let aborted = false;
  const onStartingKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      aborted = true;
    }
  };
  document.addEventListener('keydown', onStartingKey, true);
  try {
    // URL で外観を指定されたとき（?theme=…&present=…）は、覚えている外観より優先する。覚えている値は上書きしない（FR-STAGE-009）
    const appearance = opts.appearance ?? loadAppearance();
    // 今の表示を覚えて Visualモードの Canvas 表示と目的の外観に一度で切り替える（図の二重描画を防ぐ）。戻すのは host.restoreView()
    const source = await host.showVisualCanvas({ appearance });
    if (aborted) {
      host.restoreView();
      return false;
    }
    let outline = source ? readOutline(source) : null;
    if (!outline || isOutlineEmpty(outline)) {
      host.restoreView();
      host.toast(emptyMessage(host));
      return false;
    }
    if (host.appearance() !== appearance) {
      const themed = await host.setAppearance(appearance);
      if (aborted) {
        host.restoreView();
        return false;
      }
      const themedOutline = themed ? readOutline(themed) : null;
      if (themedOutline) outline = themedOutline;
    }
    S.host = host;
    // 重ねの下の Visualモードは見えないため、図の光を止める
    host.setLights(false);

    const root = document.createElement('div');
    root.id = 'museum-walk';
    root.setAttribute('role', 'application');
    root.setAttribute('aria-label', en ? 'Museum Walk' : 'ミュージアム・ウォーク');
    document.body.appendChild(root);
    document.documentElement.classList.add('is-museum-walk');
    S.root = root;
    setLight(appearance === 'light');
    S.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    S.camera = defaultCamera();
    if (S.reduced) Object.assign(S.camera, REDUCED_MOTION);
    S.gaze = true;

    const imageSizes = await preloadPartImages(root, outline);
    if (aborted) {
      root.remove();
      S.root = null;
      document.documentElement.classList.remove('is-museum-walk');
      host.restoreView();
      return false;
    }
    const measurer = createMeasurer(root, imageSizes);
    S.plan = layout(outline, measurer.measure);
    measurer.dispose();
    const initialFigs = outline.figures.map(svg => figureImages(svg));
    S.figuresByAppearance = { [appearance]: initialFigs };
    // 描画の軽さの段階で、見える距離と床・天井の届く距離を決め、同時に描く面を減らす（#426）
    S.lightness = resolveLight();
    // 画像の作品は、割り付けの前に読み込んだ大きさで額縁を組む（読み込めなかったときは、横長の仮の大きさ。DD-PRESENTMODE-023）
    const works = outline.works.map(w => {
      const size = imageSizes.get(w.src);
      return { src: w.src, alt: w.alt, width: size ? size.w : WORK_FALLBACK.width, height: size ? size.h : WORK_FALLBACK.height };
    });
    S.refs = buildWorld(root, S.plan, initialFigs, appearance, RENDER_LEVELS[S.lightness], works);
    buildChrome(root, en);
    S.panel = /museum-tune/.test(location.search + location.hash) ? buildPanel(root) : null;

    S.cam = { z: S.plan.start, x: S.camera.x, y: elevationAt(S.plan, S.plan.start), yaw: 0, pitch: 0, userYaw: 0, vel: 0, bob: 0, zoom: 0, zoomTarget: 0, zoomPhase: 0, fov: S.camera.fov };
    S.input = attachInput(root, { cam: S.cam, camera: () => S.camera, command });
    window.addEventListener('resize', fit);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    fit();
    (document.activeElement as HTMLElement | null)?.blur?.();
    S.active = true;
    S.last = performance.now();
    updateWorld(S.refs, S.plan, S.cam, S.P, S.reduced);
    S.raf = requestAnimationFrame(frame);

    const fullscreen = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
    if (fullscreen) fullscreen.then(() => { if (S.active) S.fullscreen = true; }, () => {});
    return true;
  } finally {
    document.removeEventListener('keydown', onStartingKey, true);
    S.starting = false;
  }
}

function exit(): void {
  if (!S.active) return;
  S.active = false;
  cancelAnimationFrame(S.raf);
  S.input?.detach();
  S.input = null;
  window.removeEventListener('resize', fit);
  document.removeEventListener('fullscreenchange', onFullscreenChange);
  document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
  S.root?.remove();
  S.root = null;
  S.refs = null;
  S.panel = null;
  S.appearanceGen++;
  for (const figs of Object.values(S.figuresByAppearance)) {
    if (figs) revokeFigures(figs);
  }
  S.figuresByAppearance = {};
  document.documentElement.classList.remove('is-museum-walk');
  if (S.fullscreen && getFullscreenElement() && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  S.fullscreen = false;
  // 表示（高速 / Visual、Split / Canvas、スクロール位置、光の演出のオン・オフ）を、enter() の前に戻す
  S.host?.restoreView();
}

/* ------------------------------------------------------------------------
   テストの入口（DD-PRESENTMODE-020）
   ------------------------------------------------------------------------ */
function info() {
  const plan = S.plan;
  return {
    active: S.active,
    z: S.cam ? S.cam.z : 0,
    yaw: S.cam ? S.cam.yaw : 0,
    pitch: S.cam ? S.cam.pitch : 0,
    vel: S.cam ? S.cam.vel : 0,
    userYaw: S.cam ? S.cam.userYaw : 0,
    x: S.cam ? S.cam.x : 0,
    y: S.cam ? S.cam.y : 0,
    zoom: S.cam ? S.cam.zoom : 0,
    zoomTarget: S.cam ? S.cam.zoomTarget : 0,
    fov: S.cam ? S.cam.fov : S.camera.fov,
    bob: S.cam ? S.cam.bob : 0,
    start: plan ? plan.start : 0,
    end: plan ? plan.end : 0,
    appearance: S.light ? 'light' : 'dark',
    gaze: S.gaze,
    reducedMotion: S.reduced,
    lightness: S.lightness,
    render: S.refs ? { ...S.refs.render } : { ...RENDER_LEVELS[S.lightness] },
    gates: plan ? plan.gates.map(g => ({ z: g.z, no: g.no, title: g.title, cover: !!g.cover })) : [],
    sections: plan ? plan.sections.map(s => ({ name: s.name || 'passage', from: s.from, to: s.to, elev: s.elev })) : [],
    ramps: plan ? rampSpans(plan) : [],
    stands: plan ? plan.stands.length : 0,
    // 広間に立てたもの（図は figure、題名のある画像は work。DD-PRESENTMODE-023）
    exhibits: plan ? plan.stands.map(s => ({ kind: s.work !== undefined ? 'work' : 'figure', z: s.z, label: s.label, caption: s.caption })) : [],
    parts: plan ? plan.parts.map(p => ({ kind: p.kind, side: p.side, z: p.z, y: p.y, w: p.w, small: !!p.small })) : []
  };
}

// その位置へ移り、向きと立つ位置を、その場所の落ち着き先まで進める（テストと確認用）
function walkTo(z: number): void {
  if (!S.active || !S.cam || !S.plan || !S.refs) return;
  S.cam.z = clamp(z, S.plan.end + 520, S.plan.start);
  S.cam.vel = 0;
  for (let i = 0; i < 30; i++) direct(S.cam, 0.2, S.plan, S.camera, S.gaze, isPortrait());
  syncPerspective();
  updateWorld(S.refs, S.plan, S.cam, S.P, S.reduced);
}

// 本体が読み込んだとき（発表のドロップダウンで選ばれたとき）に、自分を登録する。walkTo はテストが使う
(window as unknown as { LucivoModes: { register(id: string, mode: object): void } }).LucivoModes.register('museum-walk', { enter, exit, info, walkTo });
