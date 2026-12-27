// 割り付けから 3D の空間（DOM）を組み立て、毎フレーム更新する（DD-PRESENTMODE-015、DTP-MWLK-020〜070）。
// 歩いている間に書き換えるのは、世界全体の transform、各要素の opacity と display、近づくと現れるパーツの transform だけで、
// 値が変わったときだけ書く。壁・床・天井のタイルは、子要素と疑似要素を持たない 1 枚の要素にし、大きさと背景は 1 度だけ設定する。
import { safeMod } from '../../utils/safe-math';
import { FLOOR, TINTS, rampLengthFor, tintAt, zoneAt, type Plan, type PartKind, type Measure } from './layout';
import { smooth, sectionAt, type Cam } from './camera';
import type { Outline } from './outline';
import type { FigureImages } from './figure';
import {
  RENDER_LEVELS,
  BACK_REACH,
  STAND,
  EMOTION_TONES,
  computeFogAlpha,
  perspectiveFor,
  standGeometry,
  standLayerTransform,
  computeStillWorkSize,
  computeEmotionSpherePos,
  computeProgressRatio,
  computeGateFlash,
  computeBehindGateFactor,
  computeBehindStandFactor,
  computeTileFrameState,
  computePartFrameState,
  computeGateFrameState,
  type LightLevel,
  type RenderLevel
} from './world-math';

export { RENDER_LEVELS, perspectiveFor };
export type { LightLevel, RenderLevel };

let FOG0 = RENDER_LEVELS[1].fog0;
let FOG1 = RENDER_LEVELS[1].fog1;
let FLAT = RENDER_LEVELS[1].flat;

// flat: 床と天井のタイル（届く距離が FLAT）
interface Tile { el: HTMLElement; near: number; far: number; vis: boolean; key: number; wall: boolean; flat: boolean; }
interface PartRef { el: HTMLElement; kind: PartKind; side: 'L' | 'R'; z: number; y: number; w: number; half: number; key: string; vis: boolean; }
interface StandRef {
  el: HTMLElement;
  z: number;
  baseZ: number;
  dz: number;
  elev: number;
  key: number;
  frame: boolean;
  figure: number;
  role?: 'lines' | 'nodes' | 'all';
  img?: HTMLImageElement;
}
interface GateRef { el: HTMLElement; z: number; tint: string; key: number; }

export interface WorldRefs {
  root: HTMLElement;
  view: HTMLElement;
  world: HTMLElement;
  cap: HTMLElement;
  flash: HTMLElement;
  bar: HTMLElement;
  zone: HTMLElement;
  tiles: Tile[];
  parts: PartRef[];
  stands: StandRef[];
  gates: GateRef[];
  zoneKey: number;
  render: RenderLevel;
}

export function fogA(d: number): number {
  return computeFogAlpha(d, FOG0, FOG1);
}

function el(cls: string, parent: HTMLElement, html?: string): HTMLElement {
  const d = document.createElement('div');
  d.className = cls;
  if (html != null) d.innerHTML = html;
  parent.appendChild(d);
  return d;
}

// 壁の文字のパーツは、2 倍の大きさで組み、3D の中で scale(0.5) に縮めて置く（近づいてもぼけない。DTP-MWLK-030）
function partClass(kind: PartKind): string {
  return `mw-part mw-${kind}`;
}

function fillPart(node: HTMLElement, kind: PartKind, html: string, w: number, label?: string, small?: boolean): void {
  node.innerHTML = html;
  node.style.width = `${w * 2}px`;
  if (label) node.dataset.label = label;
  node.classList.toggle('is-small', !!small);
}

export type PartImageSizes = Map<string, { w: number; h: number }>;

// 割り付け前に壁パーツ候補 HTML 内の画像を読み込み（decode）、内在サイズを確定させる（#385）
export async function preloadPartImages(root: HTMLElement, outline: Outline, timeoutMs = 3000): Promise<PartImageSizes> {
  const sizes: PartImageSizes = new Map();
  const blocks = [...outline.intro, ...outline.chapters.flatMap(c => c.blocks)];
  const htmls = blocks.filter(b => b.kind !== 'figure' && /<img\b/i.test(b.html)).map(b => b.html);
  if (htmls.length === 0) return sizes;

  const box = el('mw-measure', root);
  box.innerHTML = htmls.join('');
  const imgs = Array.from(box.querySelectorAll('img'));
  if (imgs.length === 0) {
    box.remove();
    return sizes;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const tasks = imgs.map(img => new Promise<void>(resolve => {
    const rawSrc = img.getAttribute('src') || '';
    const recordSize = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        const sz = { w: img.naturalWidth, h: img.naturalHeight };
        if (rawSrc) sizes.set(rawSrc, sz);
        if (img.src) sizes.set(img.src, sz);
      }
    };
    const finish = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => {
          recordSize();
          resolve();
        });
      } else {
        recordSize();
        resolve();
      }
    };
    if (img.complete) {
      finish();
      return;
    }
    const onDone = () => {
      img.removeEventListener('load', onDone);
      img.removeEventListener('error', onDone);
      finish();
    };
    img.addEventListener('load', onDone);
    img.addEventListener('error', onDone);
  }));

  await Promise.race([
    Promise.all(tasks),
    new Promise<void>(resolve => { timer = setTimeout(resolve, timeoutMs); })
  ]);
  if (timer !== undefined) clearTimeout(timer);
  box.remove();
  return sizes;
}

// パーツの高さを測る。重ねの中の見えない入れ物に、同じクラスで組んで測る
export function createMeasurer(root: HTMLElement, imageSizes?: PartImageSizes): { measure: Measure; dispose(): void } {
  const box = el('mw-measure', root);
  const probe = el('', box);
  return {
    measure(kind, html, w, label, small) {
      probe.className = partClass(kind);
      delete probe.dataset.label;
      fillPart(probe, kind, html, w, label, small);
      if (imageSizes && imageSizes.size > 0) {
        probe.querySelectorAll('img').forEach(img => {
          if (img.hasAttribute('width') || img.hasAttribute('height')) return;
          const sz = imageSizes.get(img.getAttribute('src') || '') || imageSizes.get(img.src);
          if (sz) {
            img.setAttribute('width', String(sz.w));
            img.setAttribute('height', String(sz.h));
          }
        });
      }
      return probe.offsetHeight / 2;
    },
    dispose() {
      box.remove();
    }
  };
}

// 門の題名を、門の幅に 2 行以内で収まるまで小さくする
function fitTitle(title: HTMLElement, start: number): void {
  let size = start;
  title.style.fontSize = `${size}px`;
  while (size > 72 && (title.scrollWidth > title.clientWidth + 1 || title.offsetHeight > size * 1.1 * 2 + 4)) {
    size = Math.max(72, Math.round(size * 0.9));
    title.style.fontSize = `${size}px`;
  }
}

// 広間に立てる画像の作品（DD-PRESENTMODE-023）。width / height は画像の内在の大きさ（読み込めなかったときは仮の大きさ）
export interface WorkImage { src: string; alt: string; width: number; height: number; }

export function buildWorld(root: HTMLElement, plan: Plan, figures: FigureImages[], figureAppearance: 'dark' | 'light', render: RenderLevel = RENDER_LEVELS[1], works: WorkImage[] = []): WorldRefs {
  FOG0 = render.fog0;
  FOG1 = render.fog1;
  FLAT = render.flat;
  const view = el('mw-view', root);
  const world = el('mw-world', view);
  const tiles: Tile[] = [];

  // 壁・床・天井。区間ごとに断面が違う
  const surface = (cls: string, tf: string, w: number, h: number, near: number, far: number, tint: string, wall: boolean) => {
    const node = el(cls, world);
    node.style.cssText = `transform:${tf};width:${w}px;height:${h}px;--tint:${tint}`;
    tiles.push({ el: node, near, far, vis: true, key: -1, wall, flat: cls === 'mw-floor' || cls === 'mw-ceil' });
  };
  plan.sections.forEach((s, i) => {
    const h = FLOOR - s.ceil;
    const floorY = FLOOR + s.elev;
    const ceilY = s.ceil + s.elev;
    for (let near = s.from; near > s.to; near -= render.tile) {
      const far = Math.max(s.to, near - render.tile);
      const len = near - far;
      const tint = tintAt(plan, (near + far) / 2);
      surface('mw-wall', `translate3d(${-s.half}px, ${ceilY}px, ${near}px) rotateY(90deg)`, len, h, near, far, tint, false);
      surface('mw-wall', `translate3d(${s.half}px, ${ceilY}px, ${far}px) rotateY(-90deg)`, len, h, near, far, tint, false);
      surface('mw-floor', `translate3d(${-s.half}px, ${floorY}px, ${far}px) rotateX(90deg)`, s.half * 2, len, near, far, tint, false);
      surface('mw-ceil', `translate3d(${-s.half}px, ${ceilY}px, ${near}px) rotateX(-90deg)`, s.half * 2, len, near, far, tint, false);
    }
    // 断面や高さが変わる境目の壁（左右の袖・開口部の上の垂れ壁・段差の蹴上げ・スロープ、#306）
    const n = plan.sections[i + 1];
    if (!n) return;
    const wide = Math.max(s.half, n.half);
    const narrow = Math.min(s.half, n.half);
    const nCeilY = n.ceil + n.elev;
    const nFloorY = FLOOR + n.elev;
    const top = Math.min(ceilY, nCeilY);
    const low = Math.max(ceilY, nCeilY);
    const floorHigh = Math.min(floorY, nFloorY);
    const floorLow = Math.max(floorY, nFloorY);
    const tint = tintAt(plan, s.to);
    if (wide > narrow) {
      surface('mw-wall', `translate3d(${-wide}px, ${top}px, ${s.to}px)`, wide - narrow, floorLow - top, s.to, s.to, tint, true);
      surface('mw-wall', `translate3d(${narrow}px, ${top}px, ${s.to}px)`, wide - narrow, floorLow - top, s.to, s.to, tint, true);
    }
    if (low > top) surface('mw-wall', `translate3d(${-narrow}px, ${top}px, ${s.to}px)`, narrow * 2, low - top, s.to, s.to, tint, true);
    if (floorLow > floorHigh) {
      surface('mw-riser', `translate3d(${-narrow}px, ${floorHigh}px, ${s.to}px)`, narrow * 2, floorLow - floorHigh, s.to, s.to, tint, true);
      const rampLen = rampLengthFor(s, n);
      const zNear = n.elev > s.elev ? s.to : s.to + rampLen;
      const zFar = n.elev > s.elev ? s.to - rampLen : s.to;
      const diag = Math.hypot(rampLen, floorY - nFloorY);
      const angleDeg = (Math.atan2(rampLen, floorY - nFloorY) * 180) / Math.PI;
      surface(
        'mw-ramp',
        `translate3d(${-narrow}px, ${nFloorY}px, ${zFar}px) rotateX(${angleDeg.toFixed(3)}deg)`,
        narrow * 2,
        diag,
        zNear,
        zFar,
        tint,
        false
      );
    }
  });

  // 突き当たりの闇（カメラと一緒に動く）
  const cap = el('mw-cap', world);
  cap.style.cssText = 'width:4000px;height:3400px';

  // 広間の真ん中に立つ図。層（枠・線・ノード）を進む向きにずらして置き、手前の層から順に通り抜ける
  const isEnDoc = typeof document !== 'undefined' && document.documentElement.lang === 'en';
  const stands: StandRef[] = [];
  plan.stands.forEach(s => {
    const elev = sectionAt(plan, s.z).elev;
    const tint = tintAt(plan, s.z);
    // 画像の作品は、額縁の中に 1 枚で掛ける（線とノードの層に分けない。動く画像も、そのまま動く。DTP-MWLK-050）
    if (s.work !== undefined) {
      const work = works[s.work];
      if (!work) return;
      const g = standGeometry(work);
      const frame = el(`mw-stand mw-fig-frame mw-work is-${figureAppearance}`, world);
      frame.dataset.label = s.label;
      // 軽い段階（still）では、動く画像を掛けず、1 枚の静止画にする（DTP-MWLK-070）
      const pic = render.still ? stillWork(work, g.iw, g.ih) : document.createElement('img');
      if (typeof HTMLImageElement !== 'undefined' ? pic instanceof HTMLImageElement : pic.tagName === 'IMG') {
        const imgPic = pic as HTMLImageElement;
        imgPic.src = work.src;
        imgPic.alt = work.alt;
        imgPic.decoding = 'async';
      }
      pic.classList.add('mw-work-img');
      pic.style.cssText = `left:${STAND.padX * 2}px;top:${STAND.padTop * 2}px;width:${g.iw * 2}px;height:${g.ih * 2}px`;
      frame.appendChild(pic);
      const caption = document.createElement('span');
      caption.textContent = s.caption;
      frame.appendChild(caption);
      frame.style.cssText = `transform:${standLayerTransform(g, s.z, 0, elev)};width:${g.fw * 2}px;height:${g.fh * 2}px;--tint:${tint}`;
      stands.push({ el: frame, z: s.z, baseZ: s.z, dz: 0, elev, key: -1, frame: true, figure: -1 });
      return;
    }
    const figure = s.figure ?? -1;
    const fig = figures[figure];
    if (!fig) return;
    const g = standGeometry(fig);
    if (fig.isEmotionMap) {
      const boxW = 360, boxH = 240, boxD = 340;
      const cube = el(`mw-stand mw-emotion-cube is-${figureAppearance}`, world);
      cube.style.cssText = `transform:translate3d(${-boxW - 12}px, ${FLOOR - boxH * 2 - 140 + elev}px, ${s.z}px);width:${boxW * 2 + 24}px;height:${boxH * 2}px;--tint:${tint}`;
      const makeBox = (ox: number, oy: number, oz: number) => {
        const box = el('mw-ec-box', cube);
        box.style.cssText = `transform:translate3d(${ox}px,${oy}px,${oz}px);width:${boxW}px;height:${boxH}px;transform-style:preserve-3d;position:absolute;left:0;top:0;`;
        const face = (cls: string, tr: string, w: number, h: number) => {
          const f = el(`mw-ec-face ${cls}`, box);
          f.style.cssText = `width:${w}px;height:${h}px;transform:${tr}`;
        };
        face('is-front', `translate3d(0,0,${boxD / 2}px)`, boxW, boxH);
        face('is-back', `translate3d(0,0,${-boxD / 2}px) rotateY(180deg)`, boxW, boxH);
        face('is-left', `translate3d(${-boxD / 2}px,0,0) rotateY(-90deg)`, boxD, boxH);
        face('is-right', `translate3d(${boxW - boxD / 2}px,0,0) rotateY(90deg)`, boxD, boxH);
        face('is-top', `translate3d(0,${-boxD / 2}px,0) rotateX(90deg)`, boxW, boxD);
        face('is-bottom', `translate3d(0,${boxH - boxD / 2}px,0) rotateX(-90deg)`, boxW, boxD);
      };
      // 添付画像と同じ互い違いの 4 象限ボックス（左柱=手前、右柱=少し右奥上）
      makeBox(0, 0, 0);
      makeBox(0, boxH, 0);
      makeBox(boxW + 24, -36, -150);
      makeBox(boxW + 24, boxH - 36, -150);
      // 14 の配色球体と中央寄せラベル
      EMOTION_TONES.forEach(t => {
        const { px, py, pz } = computeEmotionSpherePos(t, boxW, boxH, boxD);
        const node = el('mw-ec-sphere', cube);
        node.style.cssText = `transform:translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,${pz.toFixed(1)}px)`;
        node.innerHTML = `<i style="background:radial-gradient(circle at 32% 28%,#fff 0%,${t.c2} 28%,${t.c1} 74%,rgba(10,15,28,.88) 100%);box-shadow:0 0 26px ${t.c2}88"></i><b>${isEnDoc ? t.en : t.ja}</b>`;
      });
      stands.push({ el: cube, z: s.z, baseZ: s.z, dz: 0, elev, key: -1, frame: true, figure });
      return;
    }
    const place = (node: HTMLElement, dz: number, role?: 'lines' | 'nodes' | 'all', img?: HTMLImageElement) => {
      node.style.cssText = `transform:${standLayerTransform(g, s.z, dz, elev)};width:${g.fw * 2}px;height:${g.fh * 2}px;--tint:${tint}`;
      stands.push({ el: node, z: s.z + dz, baseZ: s.z, dz, elev, key: -1, frame: dz === 0, figure, role, img });
    };
    const frame = el(`mw-stand mw-fig-frame is-${figureAppearance}`, world);
    frame.dataset.label = s.label;
    const caption = document.createElement('span');
    caption.textContent = s.caption;
    frame.appendChild(caption);
    place(frame, 0);
    fig.layers.forEach(layer => {
      const node = el(`mw-stand mw-fig-layer is-${layer.role}`, world);
      const img = document.createElement('img');
      img.src = layer.url;
      img.alt = '';
      img.decoding = 'async';
      img.style.cssText = `left:${STAND.padX * 2}px;top:${STAND.padTop * 2}px;width:${g.iw * 2}px;height:${g.ih * 2}px`;
      node.appendChild(img);
      place(node, layer.role === 'nodes' ? STAND.dzNodes : STAND.dzLines, layer.role, img);
    });
  });

  // 突き当たりの壁
  const last = plan.sections[plan.sections.length - 1];
  const isEn = typeof document !== 'undefined' && document.documentElement.lang === 'en';
  const end = el(
    'mw-endwall',
    world,
    isEn ? '<b>END</b><span>R to Entrance / Esc to Exit</span>' : '<b>おわり</b><span>R で入口へ戻る ／ Esc で終える</span>'
  );
  end.style.cssText = `transform:translate3d(${-last.half}px, ${last.ceil + last.elev}px, ${plan.end}px);width:${last.half * 2}px;height:${FLOOR - last.ceil}px;--tint:${TINTS[safeMod(zoneAt(plan, plan.end), TINTS.length, 0)]}`;

  // 壁のパーツ
  const parts: PartRef[] = plan.parts.map(p => {
    const sec = sectionAt(plan, p.z);
    const node = el(partClass(p.kind), world);
    fillPart(node, p.kind, p.html, p.w, p.label, p.small);
    node.style.setProperty('--tint', tintAt(plan, p.z));
    return { el: node, kind: p.kind, side: p.side, z: p.z, y: p.y + sec.elev, w: p.w, half: sec.half, key: '', vis: true };
  });

  // 通路の真ん中に立つ門（表紙と章の見出し）
  const gates: GateRef[] = plan.gates.map((g, i) => {
    const s = sectionAt(plan, g.z);
    const gh = 776;
    const gy = FLOOR + s.elev - gh - 2;
    const tint = TINTS[safeMod(i + 1, TINTS.length, 0)];
    const node = el(`mw-gate${g.cover ? ' is-cover' : ''}`, world, '<div class="mw-scrim"></div><div class="mw-label"><div class="mw-no"></div><div class="mw-title"></div></div>');
    (node.querySelector('.mw-no') as HTMLElement).textContent = g.no;
    const title = node.querySelector('.mw-title') as HTMLElement;
    title.textContent = g.title;
    if (g.sub) {
      const sub = document.createElement('div');
      sub.className = 'mw-sub';
      sub.textContent = g.sub;
      node.querySelector('.mw-label')?.appendChild(sub);
    }
    node.style.cssText = `transform:translate3d(${-s.half + 2}px, ${gy}px, ${g.z}px);width:${s.half * 2 - 4}px;height:${gh}px;--tint:${tint}`;
    fitTitle(title, g.cover ? 136 : 204);
    return { el: node, z: g.z, tint, key: -1 };
  });

  // 画面に固定の表示（門を通り抜ける瞬間の光、進み具合、今いる章）
  const flash = el('mw-flash', root);
  const progress = el('mw-progress', root, '<i></i>');
  const zone = el('mw-zone', root);

  return { root, view, world, cap, flash, bar: progress.firstElementChild as HTMLElement, zone, tiles, parts, stands, gates, zoneKey: -1, render: { ...render } };
}

// 作品を 1 枚の静止画（<canvas>）にする。画素は、表示の大きさ（iw × ih）を基準に、画面の画素密度（2 倍まで）を掛け、
// 幅 STILL_MAX_PX までに抑える。画像を読み込めたら 1 度だけ描く（動く画像は、描いた時点の 1 コマになる）
function stillWork(work: WorkImage, iw: number, ih: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const size = computeStillWorkSize(iw, ih, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', work.alt);
  const img = new Image();
  img.decoding = 'async';
  const draw = () => {
    const ctx = canvas.getContext('2d');
    if (ctx && img.naturalWidth > 0) ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.dataset.drawn = '1';
  };
  img.addEventListener('load', draw, { once: true });
  img.src = work.src;
  return canvas;
}

// T キー等で外観を切り替えたときに、広間の図板の色と図の画像を新しい外観へ合わせる（#129）
export function updateStandAppearance(refs: WorldRefs, figures: FigureImages[], figureAppearance: 'dark' | 'light'): void {
  const isLight = figureAppearance === 'light';
  for (const st of refs.stands) {
    const fig = figures[st.figure];
    if (st.frame) {
      st.el.classList.toggle('is-light', isLight);
      st.el.classList.toggle('is-dark', !isLight);
    }
    if (!fig) continue;
    const g = standGeometry(fig);
    st.el.style.transform = standLayerTransform(g, st.baseZ, st.dz, st.elev);
    st.el.style.width = `${g.fw * 2}px`;
    st.el.style.height = `${g.fh * 2}px`;
    if (st.img) {
      const layer = fig.layers.find(l => l.role === st.role) || fig.layers[0];
      if (layer) st.img.src = layer.url;
      st.img.style.width = `${g.iw * 2}px`;
      st.img.style.height = `${g.ih * 2}px`;
    }
  }
}

export function updateWorld(refs: WorldRefs, plan: Plan, cam: Cam, P: number, reduced: boolean): void {
  refs.world.style.transform = `translateZ(${P}px) rotateX(${cam.pitch}deg) rotateY(${-cam.yaw}deg) translate3d(${-cam.x}px, ${-(cam.y + cam.bob)}px, ${-cam.z}px)`;

  // 門を通り抜ける瞬間の光
  const { flashA, flashTint } = computeGateFlash(refs.gates, cam.z);

  // 突き当たりの闇と、各面の霞み（タイル自身の opacity だけを更新する）
  refs.cap.style.transform = `translate3d(-2000px, ${cam.y - 2600}px, ${cam.z - FOG1}px)`;
  // 横を向くと、画面の端に、立つ位置より後ろの壁・床・天井が入る。
  // 向きに応じて、後ろのタイルを BACK_REACH まで描く。正面を向いている間は描かず、描く面を増やさない（#434、#421）
  const back = smooth(30, 90, Math.abs(cam.yaw)) * BACK_REACH;
  for (const t of refs.tiles) {
    const st = computeTileFrameState(t, cam.z, back, FOG0, FOG1, FLAT);
    if (st.vis !== t.vis) {
      t.vis = st.vis;
      t.el.style.display = st.vis ? '' : 'none';
    }
    if (!st.vis) continue;
    if (st.key !== t.key) {
      t.key = st.key;
      t.el.style.opacity = ((40 - st.key) / 40).toFixed(3);
    }
  }

  // 広間の図。層ごとに、近づくと消える（手前の層から順に通り抜ける）
  for (const s of refs.stands) {
    const d = cam.z - s.z;
    const o = d <= 0 ? 0 : smooth(60, 320, d) * (1 - fogA(d)) * computeBehindGateFactor(refs.gates, cam.z, s.z, 0.04);
    const key = Math.round(o * 100);
    if (key !== s.key) {
      s.key = key;
      s.el.style.display = key > 0 ? '' : 'none';
      s.el.style.opacity = (key / 100).toFixed(2);
    }
  }

  // 壁のパーツ。種類ごとに、現れる距離と奥行きが違う
  for (const p of refs.parts) {
    const bg = computeBehindGateFactor(refs.gates, cam.z, p.z, 0.04);
    const st = computePartFrameState(p, cam.z, back, FOG0, FOG1, bg, reduced);
    if (st.vis !== p.vis) {
      p.vis = st.vis;
      p.el.style.display = st.vis ? '' : 'none';
    }
    if (!st.vis) continue;
    if (st.key !== p.key) {
      p.key = st.key;
      p.el.style.opacity = st.opacity;
      p.el.style.transform = st.transform;
    }
  }

  // 門。近づくと文字が消え、紗幕が開く
  for (const g of refs.gates) {
    const bg = computeBehindGateFactor(refs.gates, cam.z, g.z, 0);
    const bs = computeBehindStandFactor(refs.stands, cam.z, g.z);
    const st = computeGateFrameState(g, cam.z, FOG0, FOG1, bg, bs);
    if (st.key !== g.key) {
      g.key = st.key;
      g.el.style.display = st.visible ? '' : 'none';
      g.el.style.opacity = st.opacity;
    }
  }

  refs.flash.style.setProperty('--flash', flashTint);
  refs.flash.style.opacity = reduced ? '0' : (Math.max(0, flashA) * 0.34).toFixed(3);
  refs.bar.style.width = `${(computeProgressRatio(plan.start, plan.end, cam.z) * 100).toFixed(2)}%`;
  const zoneNo = zoneAt(plan, cam.z);
  if (zoneNo !== refs.zoneKey) {
    refs.zoneKey = zoneNo;
    refs.bar.style.background = `rgb(${TINTS[safeMod(zoneNo, TINTS.length, 0)]})`;
    const g = plan.gates[zoneNo - 1];
    refs.zone.textContent = g ? (g.cover ? g.title : `${g.no}  ${g.title}`) : '';
  }
}
