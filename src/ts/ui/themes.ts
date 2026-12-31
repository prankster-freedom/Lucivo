import { mixHex } from '../utils/color';
import { t, type I18nKey } from '../i18n';

export const THEMES = {
  light: {
    cobalt: {
      name: 'Cobalt',
      canvasBg: '#FFFFFF',
      clusterBg: '#F8FAFC',
      clusterBorder: '#94A3B8',
      nodeBg: '#FFFFFF',
      nodeStroke: '#2563EB',
      nodeText: '#0F172A',
      edgeStroke: '#475569',
      edgeLabelBg: '#FFFFFF',
      edgeLabelBorder: '#CBD5E1',
      edgeLabelText: '#1E3A8A'
    },
    emerald: {
      name: 'Emerald',
      canvasBg: '#FFFFFF',
      clusterBg: '#F8FAFC',
      clusterBorder: '#94A3B8',
      nodeBg: '#FFFFFF',
      nodeStroke: '#059669',
      nodeText: '#0F172A',
      edgeStroke: '#475569',
      edgeLabelBg: '#FFFFFF',
      edgeLabelBorder: '#CBD5E1',
      edgeLabelText: '#064E3B'
    },
    amber: {
      name: 'Amber',
      canvasBg: '#FFFFFF',
      clusterBg: '#F8FAFC',
      clusterBorder: '#94A3B8',
      nodeBg: '#FFFFFF',
      nodeStroke: '#D97706',
      nodeText: '#0F172A',
      edgeStroke: '#57534E',
      edgeLabelBg: '#FFFFFF',
      edgeLabelBorder: '#CBD5E1',
      edgeLabelText: '#78350F'
    },
    slate: {
      name: 'Royal',
      canvasBg: '#FFFFFF',
      clusterBg: '#F8FAFC',
      clusterBorder: '#94A3B8',
      nodeBg: '#FFFFFF',
      nodeStroke: '#7C3AED',
      nodeText: '#0F172A',
      edgeStroke: '#475569',
      edgeLabelBg: '#FFFFFF',
      edgeLabelBorder: '#CBD5E1',
      edgeLabelText: '#4C1D95'
    }
  },
  dark: {
    cobalt: {
      name: 'Cobalt',
      canvasBg: '#0F172A',
      clusterBg: '#0B1120',
      clusterBorder: '#334155',
      nodeBg: '#1E293B',
      nodeStroke: '#38BDF8',
      nodeText: '#F8FAFC',
      edgeStroke: '#94A3B8',
      edgeLabelBg: '#1E293B',
      edgeLabelBorder: '#475569',
      edgeLabelText: '#E0F2FE'
    },
    emerald: {
      name: 'Emerald',
      canvasBg: '#06120E',
      clusterBg: '#091914',
      clusterBorder: '#1E4638',
      nodeBg: '#0F2920',
      nodeStroke: '#34D399',
      nodeText: '#F8FAFC',
      edgeStroke: '#6EE7B7',
      edgeLabelBg: '#0F2920',
      edgeLabelBorder: '#1E4638',
      edgeLabelText: '#D1FAE5'
    },
    amber: {
      name: 'Amber',
      canvasBg: '#120E07',
      clusterBg: '#1C150B',
      clusterBorder: '#452A0B',
      nodeBg: '#291D0E',
      nodeStroke: '#FBBF24',
      nodeText: '#F8FAFC',
      edgeStroke: '#FCD34D',
      edgeLabelBg: '#291D0E',
      edgeLabelBorder: '#452A0B',
      edgeLabelText: '#FEF3C7'
    },
    slate: {
      name: 'Royal',
      canvasBg: '#0D0917',
      clusterBg: '#150F26',
      clusterBorder: '#3B2366',
      nodeBg: '#21173B',
      nodeStroke: '#C084FC',
      nodeText: '#F8FAFC',
      edgeStroke: '#D8B4FE',
      edgeLabelBg: '#21173B',
      edgeLabelBorder: '#3B2366',
      edgeLabelText: '#F3E8FF'
    }
  }
} as const;

export interface VisualThemeSpec {
  clusterBg: string;
  clusterBorder: string;
  nodeBg: string;
  nodeStroke: string;
  nodeText: string;
  edgeStroke: string;
  edgeLabelBg: string;
  edgeLabelBorder: string;
  edgeLabelText: string;
  secondary: string;
  tertiary: string;
  lifeline: string;
  activationBg: string;
  activationBorder: string;
  canvasBg?: string;
}

// 起動時の既定デザインスタイル（メニュー先頭より「ミニマリズム」）
export const DEFAULT_VISUAL_STYLE = 'minimalism';

// Visual Stage のカード背景はどのスタイルも明るい色のため、Light / Dark によらずこの配色で描画する
export const VISUAL_THEMES: Record<string, VisualThemeSpec> = {
  // グラスモーフィズム: 透明感あるすりガラス面と鮮やかなアクセント
  glassmorphism: {
    clusterBg: '#F4F7FF',
    clusterBorder: '#A5B4FC',
    nodeBg: '#FFFFFF',
    nodeStroke: '#4F46E5',
    nodeText: '#1E1B4B',
    edgeStroke: '#4F46E5',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#C7D2FE',
    edgeLabelText: '#1E1B4B',
    secondary: '#CFFAFE',
    tertiary: '#FCE7F3',
    lifeline: '#6366F1',
    activationBg: '#E0E7FF',
    activationBorder: '#4F46E5'
  },
  // Bento Grid: 弁当箱モジュラータイル、ニュートラル面とクリーンな境界
  bento: {
    clusterBg: '#F5F5F7',
    clusterBorder: '#D1D5DB',
    nodeBg: '#FFFFFF',
    nodeStroke: '#2563EB',
    nodeText: '#111827',
    edgeStroke: '#4B5563',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#E5E7EB',
    edgeLabelText: '#111827',
    secondary: '#E0F2FE',
    tertiary: '#D1FAE5',
    lifeline: '#6B7280',
    activationBg: '#DBEAFE',
    activationBorder: '#2563EB'
  },
  // ニューモーフィズム: 低彩度単色ベース（#E0E5EC）と柔らかい凹凸
  neumorphism: {
    clusterBg: '#E6EAF0',
    clusterBorder: '#C5CDD9',
    nodeBg: '#E0E5EC',
    nodeStroke: '#5B7CFA',
    nodeText: '#2D3748',
    edgeStroke: '#5A677A',
    edgeLabelBg: '#E8ECF2',
    edgeLabelBorder: '#CBD5E1',
    edgeLabelText: '#2D3748',
    secondary: '#D6E4F0',
    tertiary: '#E6DFEC',
    lifeline: '#64748B',
    activationBg: '#DCE5F8',
    activationBorder: '#5B7CFA'
  },
  // サイバーパンク: HUD切り落とし角と高コントラストなネオンシアン・マゼンタ
  cyberpunk: {
    clusterBg: '#EDF7FA',
    clusterBorder: '#0097B2',
    nodeBg: '#F5FBFC',
    nodeStroke: '#0097B2',
    nodeText: '#0F172A',
    edgeStroke: '#C81E6E',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#67E8F9',
    edgeLabelText: '#0F172A',
    secondary: '#CFFAFE',
    tertiary: '#FCE7F3',
    lifeline: '#7E22CE',
    activationBg: '#FCE7F3',
    activationBorder: '#D91B73'
  },
  // コテージコア: クリームとボタニカルなセージグリーン・テラコッタ
  cottagecore: {
    clusterBg: '#FBF7EE',
    clusterBorder: '#C6B598',
    nodeBg: '#FFFDF7',
    nodeStroke: '#7A9468',
    nodeText: '#3A3226',
    edgeStroke: '#7A9468',
    edgeLabelBg: '#FFFDF7',
    edgeLabelBorder: '#D8CBB3',
    edgeLabelText: '#3A3226',
    secondary: '#E7EFE0',
    tertiary: '#F4E3DC',
    lifeline: '#9A8466',
    activationBg: '#E7EFE0',
    activationBorder: '#7A9468'
  },
  // ピクセルアート: 8-16bit レトロゲーム風の明確な輪郭と制限パレット
  pixel: {
    clusterBg: '#F7F5EA',
    clusterBorder: '#2B2B2B',
    nodeBg: '#FFFFFF',
    nodeStroke: '#2B2B2B',
    nodeText: '#1A1A1A',
    edgeStroke: '#2B2B2B',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#2B2B2B',
    edgeLabelText: '#1A1A1A',
    secondary: '#D9E8FF',
    tertiary: '#FFE4C4',
    lifeline: '#4A4A4A',
    activationBg: '#FFD9D4',
    activationBorder: '#D63826'
  },
  // ミニマリズム: 極限の余白とモノクロームの静謐な細線
  minimalism: {
    clusterBg: '#FAFAFA',
    clusterBorder: '#D4D4D8',
    nodeBg: '#FFFFFF',
    nodeStroke: '#27272A',
    nodeText: '#18181B',
    edgeStroke: '#52525B',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#E4E4E7',
    edgeLabelText: '#18181B',
    secondary: '#F4F4F5',
    tertiary: '#E4E4E7',
    lifeline: '#71717A',
    activationBg: '#F4F4F5',
    activationBorder: '#27272A'
  },
  // ジャパンディ: 和の静謐さと北欧の機能美（生成り・セージ・ライトオーク・チャコール）
  japandi: {
    clusterBg: '#F6F3EC',
    clusterBorder: '#C7BDAE',
    nodeBg: '#FCFBF8',
    nodeStroke: '#5C6E58',
    nodeText: '#2E2D2A',
    edgeStroke: '#5C6E58',
    edgeLabelBg: '#FCFBF8',
    edgeLabelBorder: '#D6CEC2',
    edgeLabelText: '#2E2D2A',
    secondary: '#E6ECE3',
    tertiary: '#EFE5D8',
    lifeline: '#8A7E6E',
    activationBg: '#E6ECE3',
    activationBorder: '#5C6E58'
  },
  // わびさび: 手漉き和紙の余白、墨・苔・錆茶・朱の控えめな佇まい
  wabisabi: {
    clusterBg: '#F4EFE6',
    clusterBorder: '#B9AE9C',
    nodeBg: '#FAF7F1',
    nodeStroke: '#5E6B52',
    nodeText: '#2B2824',
    edgeStroke: '#6B6257',
    edgeLabelBg: '#FAF7F1',
    edgeLabelBorder: '#CFC5B5',
    edgeLabelText: '#2B2824',
    secondary: '#E5E9DF',
    tertiary: '#EDE1D6',
    lifeline: '#7C7265',
    activationBg: '#EDE1D6',
    activationBorder: '#8C6248'
  },
  shapes: {
    clusterBg: '#F5FBFA',
    clusterBorder: '#94A3B8',
    nodeBg: '#FBE3B0',
    nodeStroke: '#D9902A',
    nodeText: '#1E293B',
    edgeStroke: '#475569',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#CBD5E1',
    edgeLabelText: '#1E293B',
    secondary: '#C9F1F6',
    tertiary: '#F8D9D3',
    lifeline: '#475569',
    activationBg: '#C9F1F6',
    activationBorder: '#0E7490'
  },
  cards: {
    clusterBg: '#FFFFFF',
    clusterBorder: '#CBD5E1',
    nodeBg: '#FFFFFF',
    nodeStroke: '#E29578',
    nodeText: '#0F172A',
    edgeStroke: '#64748B',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#E2E8F0',
    edgeLabelText: '#0F172A',
    secondary: '#DCE3F6',
    tertiary: '#D3EBEC',
    lifeline: '#7C8BA1',
    activationBg: '#FBE7B5',
    activationBorder: '#C98A12'
  },
  circles: {
    clusterBg: '#F8FAFC',
    clusterBorder: '#7EA6BF',
    nodeBg: '#D7E6EF',
    nodeStroke: '#7EA6BF',
    nodeText: '#2B2D42',
    edgeStroke: '#3D464D',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#7EA6BF',
    edgeLabelText: '#2B2D42',
    secondary: '#F3CFCB',
    tertiary: '#F6E3C8',
    lifeline: '#6D597A',
    activationBg: '#F3CFCB',
    activationBorder: '#D45D53'
  },
  editorial: {
    clusterBg: '#FFFDF7',
    clusterBorder: '#C9BFA5',
    nodeBg: '#FFFFFF',
    nodeStroke: '#D68C8C',
    nodeText: '#2B2D42',
    edgeStroke: '#6F8A55',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#C9BFA5',
    edgeLabelText: '#2B2D42',
    secondary: '#E4ECD9',
    tertiary: '#F3E1E1',
    lifeline: '#8FA876',
    activationBg: '#E4ECD9',
    activationBorder: '#6F8A55'
  },
  // スイス・スタイル: 白地に黒の罫と赤 1 色。角は丸めない（DTP-003）
  swiss: {
    clusterBg: '#FFFFFF',
    clusterBorder: '#1A1A1A',
    nodeBg: '#FFFFFF',
    nodeStroke: '#1A1A1A',
    nodeText: '#1A1A1A',
    edgeStroke: '#1A1A1A',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#1A1A1A',
    edgeLabelText: '#1A1A1A',
    secondary: '#F2F2F2',
    tertiary: '#FBE3E1',
    lifeline: '#4D4D4D',
    activationBg: '#FBE3E1',
    activationBorder: '#D52B1E'
  },
  // シンセウェイヴ: 夕暮れの淡い紫の地にマゼンタとシアン。フローチャートの箱は後処理で夜の紺に塗る（DTP-003）。
  // nodeText は図の地の上に直接描く文字（軸・凡例）にも使われるため、ここでは濃い色にする
  synthwave: {
    clusterBg: '#F6EEFF',
    clusterBorder: '#B04CC8',
    nodeBg: '#FBF7FF',
    nodeStroke: '#D6249F',
    nodeText: '#2A1245',
    edgeStroke: '#0E8FB0',
    edgeLabelBg: '#FFFFFF',
    edgeLabelBorder: '#D8B4FE',
    edgeLabelText: '#3B1366',
    secondary: '#E3D4FF',
    tertiary: '#FFD9F1',
    lifeline: '#7B2FF7',
    activationBg: '#FFD9F1',
    activationBorder: '#D6249F'
  },
  // アール・デコ: アイボリーの地に紺と金の細い線（DTP-003）
  deco: {
    clusterBg: '#FFFDF6',
    clusterBorder: '#B08D3C',
    nodeBg: '#FFFDF6',
    nodeStroke: '#B08D3C',
    nodeText: '#1B2A4A',
    edgeStroke: '#1B2A4A',
    edgeLabelBg: '#FFFDF6',
    edgeLabelBorder: '#D8C48E',
    edgeLabelText: '#1B2A4A',
    secondary: '#E7ECF5',
    tertiary: '#F3E7C8',
    lifeline: '#8A7337',
    activationBg: '#F3E7C8',
    activationBorder: '#B08D3C'
  }
};

// Dark の Visual Stage の配色（DD-MERMAID-044）。カード背景が暗くなるため、背景の上に直接描く線・文字を明るくする。
export const VISUAL_DARK_BASE = {
  clusterBg: '#1B2433',
  clusterBorder: '#64748B',
  nodeBg: '#1E293B',
  nodeText: '#F1F5F9',
  edgeStroke: '#CBD5E1',
  edgeLabelBg: '#1E293B',
  edgeLabelBorder: '#475569',
  edgeLabelText: '#F1F5F9',
  lifeline: '#94A3B8',
  canvasBg: '#111827'
};

export const VISUAL_DARK_ACCENTS: Record<string, Partial<VisualThemeSpec>> = {
  glassmorphism: { clusterBg: '#171C36', clusterBorder: '#6366F1', edgeStroke: '#A5B4FC', secondary: '#164E63', tertiary: '#5B2145', lifeline: '#818CF8', activationBg: '#312E81', activationBorder: '#818CF8', canvasBg: '#0F1224' },
  bento: { clusterBg: '#18181B', clusterBorder: '#3F3F46', edgeStroke: '#A1A1AA', secondary: '#1E3A5F', tertiary: '#143D32', lifeline: '#71717A', activationBg: '#1E3A8A', activationBorder: '#60A5FA', canvasBg: '#111113' },
  neumorphism: { clusterBg: '#262B34', clusterBorder: '#3B4252', edgeStroke: '#94A3B8', secondary: '#243B4A', tertiary: '#372B47', lifeline: '#94A3B8', activationBg: '#28365A', activationBorder: '#7C9BFF', canvasBg: '#1E222A' },
  cyberpunk: { clusterBg: '#0E1529', clusterBorder: '#00D4FF', edgeStroke: '#00F0FF', secondary: '#1B2A4A', tertiary: '#4A1236', lifeline: '#C77DFF', activationBg: '#4A1236', activationBorder: '#FF2A85', canvasBg: '#080C18' },
  cottagecore: { clusterBg: '#25211A', clusterBorder: '#8A9E78', edgeStroke: '#B8C4A8', secondary: '#2F3B28', tertiary: '#4E3128', lifeline: '#B5A184', activationBg: '#2F3B28', activationBorder: '#9EC086', canvasBg: '#1A1712' },
  pixel: { clusterBg: '#1A1A26', clusterBorder: '#E2E2E2', edgeStroke: '#F2F2F2', secondary: '#223A66', tertiary: '#5C3B1E', lifeline: '#A0A0B8', activationBg: '#66241E', activationBorder: '#FF5C48', canvasBg: '#11111A' },
  minimalism: { clusterBg: '#18181B', clusterBorder: '#52525B', edgeStroke: '#D4D4D8', secondary: '#27272A', tertiary: '#3F3F46', lifeline: '#A1A1AA', activationBg: '#27272A', activationBorder: '#E4E4E7', canvasBg: '#0E0E10' },
  japandi: { clusterBg: '#22211D', clusterBorder: '#7D8E78', edgeStroke: '#B8B1A4', secondary: '#2D382B', tertiary: '#45382B', lifeline: '#9A9284', activationBg: '#2D382B', activationBorder: '#8FA889', canvasBg: '#181714' },
  wabisabi: { clusterBg: '#211E1A', clusterBorder: '#7A856F', edgeStroke: '#B3AA9B', secondary: '#2D3427', tertiary: '#473327', lifeline: '#968C7D', activationBg: '#473327', activationBorder: '#BD9274', canvasBg: '#161411' },
  shapes: { clusterBg: '#16302F', secondary: '#155E75', tertiary: '#7C3A2E', activationBg: '#164E63' },
  cards: { secondary: '#3B4A75', tertiary: '#1F5254', activationBg: '#4A3A1A' },
  circles: { secondary: '#2F5266', tertiary: '#6B2E2A', activationBg: '#5A2B27' },
  editorial: { clusterBg: '#2A251C', secondary: '#3F4D33', tertiary: '#5A3535', activationBg: '#3F4D33' },
  swiss: { clusterBg: '#1A1A1A', clusterBorder: '#E6E6E6', edgeStroke: '#F2F2F2', secondary: '#333333', tertiary: '#5C1E19', activationBg: '#5C1E19', activationBorder: '#FF5A4E' },
  synthwave: { clusterBg: '#1A0B35', clusterBorder: '#B04CC8', edgeStroke: '#22E1FF', secondary: '#3B1F6E', tertiary: '#5A1647', lifeline: '#B48CFF', activationBg: '#5A1647', activationBorder: '#FF4FD8', canvasBg: '#0D0620' },
  deco: { clusterBg: '#161B26', clusterBorder: '#C9A54E', edgeStroke: '#E3C06B', secondary: '#243352', tertiary: '#3D3320', lifeline: '#C9A54E', activationBg: '#3D3320', activationBorder: '#E3C06B' }
};

export const VISUAL_THEMES_DARK: Record<string, VisualThemeSpec> = Object.fromEntries(
  Object.entries(VISUAL_THEMES).map(([style, spec]) => [style, { ...spec, ...VISUAL_DARK_BASE, ...(VISUAL_DARK_ACCENTS[style] || {}) }])
);
export const VISUAL_STYLE_KEYS = [
  'minimalism', 'neumorphism', 'cards', 'cyberpunk',
  'deco', 'shapes', 'glassmorphism', 'synthwave',
  'bento', 'swiss', 'cottagecore', 'editorial',
  'japandi', 'pixel', 'wabisabi', 'circles'
];

// スタイルを選んだときに適用する既定の外観。発光・ネオンが主役のスタイルは Dark、それ以外は Light
const DARK_DEFAULT_STYLES: readonly string[] = ['glassmorphism', 'cyberpunk', 'synthwave'];
export function getDefaultAppearance(style: string): 'light' | 'dark' {
  return DARK_DEFAULT_STYLES.includes(style) ? 'dark' : 'light';
}

// Visual Stage のノード装飾（g.node の形・塗りの置き換え）を適用する図種（FR-MERMAID-003）
export const NODE_DECORATED_TYPES = ['flowchart-v2', 'flowchart', 'stateDiagram'];

// 図種ごとの矢印の既定の形状（FR-MERMAID-005）。フローチャートは業務フロー図で一般的な直角にする
export const DEFAULT_CURVES: Record<string, string> = { flowchart: 'step', state: 'smooth', class: 'step' };
export const CURVE_LABELS: Record<string, string> = { smooth: '曲線', step: '直角', straight: '直線' };

// 図の中の文字が判読できる表示上の最小サイズと、小さな図の拡大の上限
export const MIN_FIT_FONT_PX = 10;
export const MAX_FIT_SCALE = 1.5;
// 図の周りの広い余白を詰める図種（DD-MERMAID-048）
export const TIGHT_VIEWBOX_TYPES = ['timeline', 'journey'];

// マインドマップなどの枝ごとの色（cScale）と円グラフの色（pie）（DD-MERMAID-045）
export const DARK_SECTION_HUES = [215, 172, 262, 32, 145, 330, 195, 12, 95, 285, 50, 240];

// スタイルごとの 4 色（CSS の --vs-c1〜c4 と同じ値。DTP-VTPL-070）。赤・黄・緑・青を 4 色とも揃えない（DTP-003）
export const VISUAL_STYLE_PALETTES: Record<string, string[]> = {
  glassmorphism: ['#5B5CE6', '#22A8C4', '#D95B96', '#8B6CE0'],
  bento: ['#3B6FD8', '#2A9AC4', '#2F9E78', '#D69A32'],
  neumorphism: ['#5B7CFA', '#469DA0', '#D47E66', '#8872D6'],
  cyberpunk: ['#18A4BC', '#D63A7E', '#8A4FD4', '#D6952E'],
  cottagecore: ['#7A9468', '#C87D65', '#CCA254', '#9682A4'],
  pixel: ['#D44B3A', '#3A6FD4', '#9B45BE', '#D49E32'],
  minimalism: ['#18181B', '#52525B', '#8E8E98', '#C4C4CC'],
  japandi: ['#5C6E58', '#B08968', '#3D3C38', '#D4BC9E'],
  wabisabi: ['#5E6B52', '#8C6248', '#3B3834', '#B5523C'],
  shapes: ['#E29578', '#EBB453', '#6CC4C9', '#7DA2DB'],
  cards: ['#E29578', '#E6B34B', '#A3B4E4', '#6DB1B4'],
  circles: ['#D45D53', '#7EA6BF', '#ECB674', '#967B9E'],
  editorial: ['#D68C8C', '#8FA876', '#C9A66B', '#9F8EA8'],
  // 黄は誌面の淡い調子に合わせ、枝の塗りの彩度（TC-MERMAID-027）が 0.5 以下に収まる明度・彩度にする
  swiss: ['#D52B1E', '#1A1A1A', '#2F6DB5', '#D9A21F'],
  synthwave: ['#D6249F', '#7B2FF7', '#0E8FB0', '#F2702A'],
  deco: ['#1B2A4A', '#B08D3C', '#745399', '#8A2F3E']
};

// 採用カラートーン（AST-145 より選定、#221）。'default' はスタイル準拠
export interface ToneModeSpec {
  c1: string;
  c2: string;
  c3: string;
  c4: string;
  canvasBg: string;
  cardBg: string;
  edge: string;
  text: string;
  glow: string;
}
export interface ColorToneSpec {
  id: string;
  analyticsId: string;
  label: string;
  light: ToneModeSpec;
  dark: ToneModeSpec;
}
export const COLOR_TONES: ColorToneSpec[] = [
  {
    id: 'default',
    analyticsId: '000-default',
    label: 'スタイル準拠',
    light: { c1: '#2563EB', c2: '#0EA5E9', c3: '#10B981', c4: '#F59E0B', canvasBg: '#FFFFFF', cardBg: '#F8FAFC', edge: '#475569', text: '#0F172A', glow: '#38BDF8' },
    dark: { c1: '#38BDF8', c2: '#818CF8', c3: '#34D399', c4: '#FBBF24', canvasBg: '#0B101B', cardBg: '#161F30', edge: '#94A3B8', text: '#F8FAFC', glow: '#7DD3FC' }
  },
  // 0. 人気上位（GA4 集計 6 回・3 回）
  {
    id: 'coral-shallows',
    analyticsId: '204-coral-shallows',
    label: '珊瑚と浅瀬',
    light: { c1: '#E29578', c2: '#EBB453', c3: '#6CC4C9', c4: '#7DA2DB', canvasBg: '#E6F2F0', cardBg: '#FFFFFF', edge: '#64748B', text: '#1E293B', glow: '#0EA5B7' },
    dark: { c1: '#FF8C6B', c2: '#FFC44D', c3: '#4ADCEB', c4: '#7CAEF5', canvasBg: '#10262A', cardBg: '#16302F', edge: '#7C9DA1', text: '#E6F4F3', glow: '#4FD8E8' }
  },
  {
    id: 'cotton-candy',
    analyticsId: '171-cotton-candy',
    label: '綿菓子',
    light: { c1: '#BDB5DA', c2: '#FCDBC3', c3: '#CEEAF5', c4: '#FDF0F7', canvasBg: '#FDF0F7', cardBg: '#F8EBF5', edge: '#878299', text: '#855070', glow: '#FCDBC3' },
    dark: { c1: '#B6A9E3', c2: '#F5C9A8', c3: '#C5EDFD', c4: '#EBD1DF', canvasBg: '#3D3948', cardBg: '#534E62', edge: '#ACA6BE', text: '#DACFF7', glow: '#F1CCB1' }
  },
  {
    id: 'morning-window',
    analyticsId: '001-morning-window',
    label: '朝の窓辺',
    light: { c1: '#94D8DE', c2: '#CBBCEB', c3: '#A8DBB0', c4: '#A9C4EC', canvasBg: '#EEF5FB', cardBg: '#F9FCFE', edge: '#788E91', text: '#25577B', glow: '#7DD3FC' },
    dark: { c1: '#ACE2E8', c2: '#D5C8F0', c3: '#B8E3BF', c4: '#B9CFF0', canvasBg: '#263345', cardBg: '#3C4D64', edge: '#9BB0CC', text: '#BCD4F5', glow: '#BAE6FD' }
  },
  {
    id: 'spring-mist',
    analyticsId: '002-spring-mist',
    label: '春霞のさくら',
    light: { c1: '#F2D7DA', c2: '#F4ECD2', c3: '#E3D9EE', c4: '#D8E2F0', canvasBg: '#FBF0F2', cardBg: '#FFF8F9', edge: '#997E81', text: '#8B4F5D', glow: '#F4B8C4' },
    dark: { c1: '#E8BCC2', c2: '#E6DBB5', c3: '#D2C0E6', c4: '#BCCCE6', canvasBg: '#42363D', cardBg: '#5D4D56', edge: '#93787B', text: '#EFC7DE', glow: '#F9D5DC' }
  },
  // 1. 新規追加（ビジネス・シック系 5 種 + フェミニン・ボタニカル系 5 種）
  {
    id: 'charcoal-study',
    analyticsId: '008-charcoal-study',
    label: '炭とインクの書斎',
    light: { c1: '#4F3C3F', c2: '#524B39', c3: '#463E54', c4: '#3A4150', canvasBg: '#EAE9E6', cardBg: '#F5F4F2', edge: '#917E81', text: '#352D12', glow: '#64748B' },
    dark: { c1: '#9E8185', c2: '#918871', c3: '#8F84A3', c4: '#7C89A2', canvasBg: '#16181D', cardBg: '#32353D', edge: '#8E7B7D', text: '#CFD7EC', glow: '#94A3B8' }
  },
  {
    id: 'oxford-shirt',
    analyticsId: '102-oxford-shirt',
    label: '青いシャツとスレート',
    light: { c1: '#8598B7', c2: '#586174', c3: '#C4DBF2', c4: '#F0F0F1', canvasBg: '#F0F0F1', cardBg: '#E7E9EC', edge: '#7E8795', text: '#35435C', glow: '#8598B7' },
    dark: { c1: '#9CB7E2', c2: '#8492B0', c3: '#B4DAFF', c4: '#E8E8F2', canvasBg: '#0F131A', cardBg: '#2B313C', edge: '#78818F', text: '#B8C5DA', glow: '#96ACD0' }
  },
  {
    id: 'navy-mustard',
    analyticsId: '198-navy-mustard',
    label: 'ネイビーとマスタード',
    light: { c1: '#FBC96C', c2: '#E6D46F', c3: '#435272', c4: '#F9E9D1', canvasBg: '#FEFCF8', cardBg: '#FDF7EF', edge: '#91846F', text: '#543E01', glow: '#FBC96C' },
    dark: { c1: '#FFCA65', c2: '#EAD55B', c3: '#8B9DC4', c4: '#F0DABB', canvasBg: '#110A01', cardBg: '#352B18', edge: '#8B7F6A', text: '#D7C3A1', glow: '#FFCB6B' }
  },
  {
    id: 'retro-travel',
    analyticsId: '199-retro-travel',
    label: 'レトロな旅',
    light: { c1: '#1396BE', c2: '#E0B37A', c3: '#5F707E', c4: '#E5DFD8', canvasBg: '#FBFAF9', cardBg: '#F6F4F1', edge: '#788991', text: '#2F5261', glow: '#1396BE' },
    dark: { c1: '#52C0E9', c2: '#F4BF7C', c3: '#97AABA', c4: '#E3D7C9', canvasBg: '#0B1418', cardBg: '#263339', edge: '#72848B', text: '#A9C4D0', glow: '#43BAE4' }
  },
  {
    id: 'foggy-harbor',
    analyticsId: '006-foggy-harbor',
    label: '霧の港町',
    light: { c1: '#688794', c2: '#847B96', c3: '#71857A', c4: '#6F7A8C', canvasBg: '#E7ECF1', cardBg: '#F2F5F8', edge: '#7C8794', text: '#3E566E', glow: '#7EA6BF' },
    dark: { c1: '#8AAAB8', c2: '#A69CB8', c3: '#91A69A', c4: '#919DB0', canvasBg: '#232B36', cardBg: '#394453', edge: '#7D8591', text: '#C0D0E5', glow: '#A5C7DC' }
  },
  {
    id: 'spring-ribbon',
    analyticsId: '158-spring-ribbon',
    label: '春のリボン',
    light: { c1: '#ADD1EF', c2: '#FDEFF4', c3: '#E7F3EA', c4: '#E9EBF7', canvasBg: '#FDEFF4', cardBg: '#F7EDF4', edge: '#75899A', text: '#7D465E', glow: '#ADD1EF' },
    dark: { c1: '#A2D1F7', c2: '#ECD0DA', c3: '#C7DFCD', c4: '#D1D4ED', canvasBg: '#313E48', cardBg: '#435562', edge: '#6F8393', text: '#BEE2FE', glow: '#B0DAFD' }
  },
  {
    id: 'morning-lilac',
    analyticsId: '170-morning-lilac',
    label: '朝のライラック',
    light: { c1: '#CDB4D7', c2: '#C4DBF2', c3: '#EEF8FE', c4: '#FEF4EE', canvasBg: '#EEF8FE', cardBg: '#EBF3FB', edge: '#8E8094', text: '#205F7F', glow: '#C4DBF2' },
    dark: { c1: '#CAA3D9', c2: '#B2D3F4', c3: '#D8EDFA', c4: '#ECD5C7', canvasBg: '#413845', cardBg: '#594D5E', edge: '#887A8E', text: '#ECD3F6', glow: '#BDD8F2' }
  },
  {
    id: 'wisteria-dusk',
    analyticsId: '174-wisteria-dusk',
    label: '藤の夕べ',
    light: { c1: '#624F8F', c2: '#A788BE', c3: '#B9C3E4', c4: '#FDEAE3', canvasBg: '#FDEAE3', cardBg: '#F1DEDC', edge: '#888299', text: '#75402C', glow: '#A788BE' },
    dark: { c1: '#987FD5', c2: '#CCA3EA', c3: '#D4DEFF', c4: '#F4D8CD', canvasBg: '#1D1A25', cardBg: '#393444', edge: '#827C93', text: '#C7BDE2', glow: '#BE99D9' }
  },
  {
    id: 'coral-lilac',
    analyticsId: '111-coral-lilac',
    label: 'コーラルとライラック',
    light: { c1: '#C4047F', c2: '#EC6779', c3: '#CDB4D7', c4: '#FDEADF', canvasBg: '#FDEADF', cardBg: '#F8D8D7', edge: '#9A7F7C', text: '#633617', glow: '#EC6779' },
    dark: { c1: '#FF6AB7', c2: '#FF919C', c3: '#DCBFE8', c4: '#F4D9C9', canvasBg: '#1A0F14', cardBg: '#3C2C33', edge: '#917883', text: '#E1B9CA', glow: '#FF7B8B' }
  },
  {
    id: 'pressed-flowers',
    analyticsId: '103-pressed-flowers',
    label: '押し花',
    light: { c1: '#7B3341', c2: '#A9667D', c3: '#F6CFDD', c4: '#FEF4EE', canvasBg: '#FEF4EE', cardBg: '#F4E5E0', edge: '#997E81', text: '#7B4B2A', glow: '#F6CFDD' },
    dark: { c1: '#CC6779', c2: '#E88EAD', c3: '#FFE0EB', c4: '#F0DED3', canvasBg: '#251819', cardBg: '#443233', edge: '#93787B', text: '#E2B4B7', glow: '#F3C6D6' }
  },
  // 2. 既存のその他トーン（デザインスタイル着想・パステル・ビジネス・ナチュラル・クール・シック）
  {
    id: 'celadon-folio',
    analyticsId: '205-celadon-folio',
    label: '青磁の栞',
    light: { c1: '#4E989D', c2: '#7489C9', c3: '#DDA948', c4: '#D9856A', canvasBg: '#F2F5F7', cardBg: '#FFFFFF', edge: '#64748B', text: '#162636', glow: '#4E989D' },
    dark: { c1: '#67CBCF', c2: '#96B0FF', c3: '#FFC857', c4: '#FF9472', canvasBg: '#0D141E', cardBg: '#182334', edge: '#8EA3B8', text: '#EBF2FA', glow: '#67CBCF' }
  },
  {
    id: 'poppy-mobile',
    analyticsId: '206-poppy-mobile',
    label: '朱と水色のモビール',
    light: { c1: '#D45D53', c2: '#7EA6BF', c3: '#ECB674', c4: '#967B9E', canvasBg: '#F4F6F8', cardBg: '#FFFFFF', edge: '#5B656E', text: '#2B2D42', glow: '#E0483D' },
    dark: { c1: '#FF7D70', c2: '#7AC4F5', c3: '#FFC166', c4: '#BF9ECC', canvasBg: '#111418', cardBg: '#1A2029', edge: '#8B95A1', text: '#EEF2F6', glow: '#FF8A7A' }
  },
  {
    id: 'parchment-sage',
    analyticsId: '207-parchment-sage',
    label: '羊皮紙とセージ',
    light: { c1: '#D68C8C', c2: '#8FA876', c3: '#C9A66B', c4: '#9F8EA8', canvasBg: '#EDE9DF', cardBg: '#FFFDF7', edge: '#758068', text: '#2B2D42', glow: '#C95F5F' },
    dark: { c1: '#F09B9B', c2: '#A9CF87', c3: '#E6BE6E', c4: '#C4B0CF', canvasBg: '#17140F', cardBg: '#2A251C', edge: '#969E8E', text: '#EFECE4', glow: '#F0A6A6' }
  },
  {
    id: 'vermilion-press',
    analyticsId: '208-vermilion-press',
    label: '朱と墨の活版',
    light: { c1: '#D52B1E', c2: '#1A1A1A', c3: '#2F6DB5', c4: '#D9A21F', canvasBg: '#EFEFEC', cardBg: '#FFFFFF', edge: '#4D4D4D', text: '#1A1A1A', glow: '#D52B1E' },
    dark: { c1: '#FF5A4E', c2: '#F2F2F2', c3: '#6FA8F0', c4: '#FFC94D', canvasBg: '#0E0E0E', cardBg: '#161616', edge: '#999999', text: '#F2F2F2', glow: '#FF6A5E' }
  },
  {
    id: 'afterglow-neon',
    analyticsId: '209-afterglow-neon',
    label: '残照とネオン',
    light: { c1: '#D6249F', c2: '#7B2FF7', c3: '#0E8FB0', c4: '#F2702A', canvasBg: '#F4E8FF', cardBg: '#FBF7FF', edge: '#8F5DA3', text: '#2A1245', glow: '#D6249F' },
    dark: { c1: '#FF4FD8', c2: '#B48CFF', c3: '#22E1FF', c4: '#FFB347', canvasBg: '#0D0620', cardBg: '#160A30', edge: '#9D6BB5', text: '#F5EDFF', glow: '#FF4FD8' }
  },
  {
    id: 'gilded-navy',
    analyticsId: '210-gilded-navy',
    label: '金箔と紺青',
    light: { c1: '#1B2A4A', c2: '#B08D3C', c3: '#745399', c4: '#8A2F3E', canvasBg: '#EFE8D8', cardBg: '#FFFDF7', edge: '#8F7B4E', text: '#1B2A4A', glow: '#B08D3C' },
    dark: { c1: '#8FA8E0', c2: '#E3C06B', c3: '#C08AE0', c4: '#E07A8A', canvasBg: '#0C0F15', cardBg: '#141922', edge: '#A89057', text: '#F5EFE0', glow: '#E3C06B' }
  },
  {
    id: 'lavender-apricot',
    analyticsId: '054-lavender-apricot',
    label: 'ラベンダーと杏',
    light: { c1: '#FAC294', c2: '#DBB5C9', c3: '#DEDCE4', c4: '#FDEADF', canvasBg: '#FDEADF', cardBg: '#FDE7D9', edge: '#928379', text: '#765744', glow: '#FAC294' },
    dark: { c1: '#FFBB82', c2: '#DDA0C1', c3: '#D3CDE2', c4: '#FFE3D2', canvasBg: '#383029', cardBg: '#52473D', edge: '#8B7D72', text: '#D8C3AF', glow: '#FFC79A' }
  },
  {
    id: 'dried-rose',
    analyticsId: '106-dried-rose',
    label: 'ドライローズ',
    light: { c1: '#D68942', c2: '#7B3341', c3: '#CA9790', c4: '#F7E3E1', canvasBg: '#F7E3E1', cardBg: '#F4DCD4', edge: '#918378', text: '#5B3B38', glow: '#D68942' },
    dark: { c1: '#EEA669', c2: '#D57F8C', c3: '#E3ABA4', c4: '#F2D4D1', canvasBg: '#211A14', cardBg: '#3F342C', edge: '#8B7D72', text: '#D8C4B2', glow: '#E29857' }
  },
  {
    id: 'peach-blossom',
    analyticsId: '052-peach-blossom',
    label: '桃の花',
    light: { c1: '#F8C1B8', c2: '#FEECD9', c3: '#FCE0DE', c4: '#FEECD9', canvasBg: '#FFFCF9', cardBg: '#FFF8F2', edge: '#9A7F7A', text: '#875E2F', glow: '#F8C1B8' },
    dark: { c1: '#F4A295', c2: '#FEE5C9', c3: '#F4C9C6', c4: '#FEE5C9', canvasBg: '#483734', cardBg: '#644E4A', edge: '#947974', text: '#F9CAC1', glow: '#FFC4BA' }
  },
  {
    id: 'lime-aqua-dune',
    analyticsId: '066-lime-aqua-dune',
    label: 'ライムとアクアの砂丘',
    light: { c1: '#F4ED87', c2: '#D9C6A4', c3: '#CDE8EC', c4: '#FDEADF', canvasBg: '#FDEADF', cardBg: '#FCEAD8', edge: '#8F8476', text: '#765744', glow: '#F4ED87' },
    dark: { c1: '#E5DA4A', c2: '#D2B379', c3: '#B0DCE2', c4: '#FFE3D2', canvasBg: '#3D3C32', cardBg: '#535244', edge: '#828171', text: '#D9D7BC', glow: '#E0D978' }
  },
  {
    id: 'lemon-meringue',
    analyticsId: '093-lemon-meringue',
    label: 'レモンメレンゲ',
    light: { c1: '#E5E460', c2: '#F8F09B', c3: '#D4DCEF', c4: '#F7F8F6', canvasBg: '#F7F8F6', cardBg: '#F6F6EA', edge: '#878871', text: '#555519', glow: '#E5E460' },
    dark: { c1: '#DCD900', c2: '#E6DA68', c3: '#C3D0EF', c4: '#D6DDCF', canvasBg: '#3D3D2E', cardBg: '#53533F', edge: '#82836B', text: '#E6E6BD', glow: '#DFDC33' }
  },
  {
    id: 'lilac-snow',
    analyticsId: '160-lilac-snow',
    label: 'ライラックと雪',
    light: { c1: '#ECDDEE', c2: '#FFFAFB', c3: '#ECDDEE', c4: '#FFFAFB', canvasBg: '#FFFAFB', cardBg: '#FDF8FA', edge: '#908093', text: '#905463', glow: '#ECDDEE' },
    dark: { c1: '#E2C9E5', c2: '#E9D5D9', c3: '#E2C9E5', c4: '#E9D5D9', canvasBg: '#423844', cardBg: '#5A4D5D', edge: '#8A7A8C', text: '#E8CCED', glow: '#DFCEE1' }
  },
  {
    id: 'cobalt-workshop',
    analyticsId: '010-cobalt-workshop',
    label: '晴天の工作舎',
    light: { c1: '#1E64C8', c2: '#E0B414', c3: '#0B7A91', c4: '#4E5BC4', canvasBg: '#ECF3FB', cardBg: '#F7FAFE', edge: '#6F8299', text: '#173B5F', glow: '#38BDF8' },
    dark: { c1: '#5494F0', c2: '#ECC63E', c3: '#4AC4DC', c4: '#838EEB', canvasBg: '#101B30', cardBg: '#2A3854', edge: '#877B8F', text: '#C3D6F7', glow: '#7DD3FC' }
  },
  {
    id: 'blush-chambray',
    analyticsId: '023-blush-chambray',
    label: '頬紅とシャンブレー',
    light: { c1: '#D4B6A4', c2: '#FBD3C5', c3: '#D5D6D9', c4: '#FBEFE1', canvasBg: '#FBEFE1', cardBg: '#F8E8DD', edge: '#928379', text: '#725C40', glow: '#FBD3C5' },
    dark: { c1: '#DBA787', c2: '#FFD9CC', c3: '#C9CEDD', c4: '#E9D4BC', canvasBg: '#382F2A', cardBg: '#52463F', edge: '#A8988E', text: '#DBC0B2', glow: '#F6C9B9' }
  },
  {
    id: 'butterfly-sketch',
    analyticsId: '107-butterfly-sketch',
    label: '蝶のスケッチ',
    light: { c1: '#94376B', c2: '#642430', c3: '#FDD59C', c4: '#F2BCD7', canvasBg: '#FFF9F0', cardBg: '#FEF0DC', edge: '#977E89', text: '#62440D', glow: '#FDD59C' },
    dark: { c1: '#E478B1', c2: '#CF717E', c3: '#FDCF8D', c4: '#FBBCDC', canvasBg: '#1A0F14', cardBg: '#3C2C33', edge: '#917883', text: '#E0B7C9', glow: '#FACC8A' }
  },
  {
    id: 'matcha-wagashi',
    analyticsId: '017-matcha-wagashi',
    label: '抹茶と和三盆',
    light: { c1: '#7D9763', c2: '#DFC69E', c3: '#C78A8B', c4: '#5E5448', canvasBg: '#F3EFE2', cardBg: '#FAF8F0', edge: '#81897A', text: '#685E3E', glow: '#9CCB86' },
    dark: { c1: '#99B37F', c2: '#EAD6B5', c3: '#DAA3A4', c4: '#9F9383', canvasBg: '#22281F', cardBg: '#3B4336', edge: '#7B8374', text: '#B9C8B1', glow: '#B8E0A4' }
  },
  {
    id: 'terracotta-courtyard',
    analyticsId: '019-terracotta-courtyard',
    label: 'テラコッタの中庭',
    light: { c1: '#D46A52', c2: '#D69F4E', c3: '#839760', c4: '#B89F8D', canvasBg: '#F5ECE2', cardBg: '#FCF7F1', edge: '#94817D', text: '#705A3F', glow: '#EA6A47' },
    dark: { c1: '#E48670', c2: '#E6B56A', c3: '#9EB37B', c4: '#CBB5A6', canvasBg: '#271E19', cardBg: '#463932', edge: '#8E7B77', text: '#D1B7A9', glow: '#FF9D80' }
  },
  {
    id: 'nordic-frost',
    analyticsId: '018-nordic-frost',
    label: '北欧の霜柱',
    light: { c1: '#7EA6BF', c2: '#A5C7D9', c3: '#B2B8D6', c4: '#CBD5E1', canvasBg: '#EBF3F8', cardBg: '#F6FAFC', edge: '#798993', text: '#436478', glow: '#A5F3FC' },
    dark: { c1: '#9EC1D6', c2: '#BDD9E8', c3: '#C8CDE6', c4: '#9EAEC3', canvasBg: '#2F3B4B', cardBg: '#445368', edge: '#9EB0C6', text: '#C4D5EB', glow: '#CFFAFE' }
  },
  {
    id: 'sea-glass-shore',
    analyticsId: '013-sea-glass-shore',
    label: 'シーグラスの浜辺',
    light: { c1: '#3A4A9A', c2: '#2A6A7A', c3: '#2A9A6A', c4: '#A8C84A', canvasBg: '#E8F5F7', cardBg: '#F4FBFC', edge: '#818695', text: '#38636A', glow: '#0EA5B7' },
    dark: { c1: '#8297FD', c2: '#52A9BE', c3: '#49C48F', c4: '#BFE063', canvasBg: '#1B313A', cardBg: '#2E4B57', edge: '#75828E', text: '#B8D5E2', glow: '#4FD8E8' }
  },
  {
    id: 'amber-sunset',
    analyticsId: '014-amber-sunset',
    label: '琥珀の夕暮れ',
    light: { c1: '#E89B3C', c2: '#E06A5A', c3: '#B84D6F', c4: '#6D597A', canvasBg: '#F9EFE4', cardBg: '#FFF8F1', edge: '#908477', text: '#735B41', glow: '#F59E0B' },
    dark: { c1: '#F2AF5C', c2: '#EB8678', c3: '#D16F8E', c4: '#9983A9', canvasBg: '#231921', cardBg: '#433540', edge: '#8A7E71', text: '#C9B1C4', glow: '#FCD34D' }
  },
  {
    id: 'midnight-library',
    analyticsId: '007-midnight-library',
    label: '夜を編む図書館',
    light: { c1: '#6E2A35', c2: '#6E5C1F', c3: '#4A356B', c4: '#26406A', canvasBg: '#ECE7DC', cardBg: '#F6F3EC', edge: '#9A7E80', text: '#4C3800', glow: '#D4AF37' },
    dark: { c1: '#CC6B79', c2: '#C2A64B', c3: '#9A80C9', c4: '#6389C6', canvasBg: '#121826', cardBg: '#2D3548', edge: '#877B8F', text: '#BBCBEE', glow: '#F3D56B' }
  },
  {
    id: 'black-blossom',
    analyticsId: '113-black-blossom',
    label: '黒と白い花',
    light: { c1: '#F3AE93', c2: '#3A4F59', c3: '#353439', c4: '#D5D6D9', canvasBg: '#F9F9F9', cardBg: '#F0F1F2', edge: '#93827B', text: '#56392E', glow: '#F3AE93' },
    dark: { c1: '#FFB99E', c2: '#7C9AA9', c3: '#918BA6', c4: '#D1D5E0', canvasBg: '#19100D', cardBg: '#3A2D29', edge: '#8D7C75', text: '#DFC4BC', glow: '#FFBCA1' }
  },
  {
    id: 'cyber-prism',
    analyticsId: '020-cyber-prism',
    label: '分光プリズムと黒曜石',
    light: { c1: '#0284C7', c2: '#DB2777', c3: '#7C3AED', c4: '#059669', canvasBg: '#EBF2F8', cardBg: '#F6FAFD', edge: '#728797', text: '#00314F', glow: '#00F0FF' },
    dark: { c1: '#38BDF8', c2: '#F472B6', c3: '#A78BFA', c4: '#34D399', canvasBg: '#0E1422', cardBg: '#2C3548', edge: '#738295', text: '#C8D8F9', glow: '#67E8F9' }
  }
];

export const VISUAL_STYLE_PALETTES_DARK: Record<string, string[]> = {
  glassmorphism: ['#818CF8', '#22D3EE', '#F472B6', '#A78BFA'],
  bento: ['#60A5FA', '#38BDF8', '#34D399', '#FBBF24'],
  neumorphism: ['#7C9BFF', '#4FD1C5', '#F4978E', '#A78BFA'],
  cyberpunk: ['#00F0FF', '#FF2A85', '#C77DFF', '#FFD60A'],
  cottagecore: ['#9EC086', '#E29B84', '#E8C479', '#BDA6CA'],
  pixel: ['#FF5C48', '#5894FF', '#C878FF', '#FFD040'],
  minimalism: ['#F4F4F5', '#A1A1AA', '#71717A', '#D4D4D8'],
  japandi: ['#8FA889', '#D4B08C', '#C8C4BC', '#B89878'],
  wabisabi: ['#8CA07A', '#BD9274', '#C8C0B4', '#D97862'],
  shapes: ['#FF8C6B', '#FFC44D', '#4ADCEB', '#7CAEF5'],
  cards: ['#FF9472', '#FFC857', '#96B0FF', '#56DDD0'],
  circles: ['#FF7D70', '#7AC4F5', '#FFC166', '#BF9ECC'],
  editorial: ['#F09B9B', '#A9CF87', '#E6BE6E', '#C4B0CF'],
  swiss: ['#FF5A4E', '#F2F2F2', '#6FA8F0', '#FFC94D'],
  synthwave: ['#FF4FD8', '#B48CFF', '#22E1FF', '#FFB347'],
  deco: ['#8FA8E0', '#E3C06B', '#C08AE0', '#E07A8A']
};

export function findToneEntry(toneId = 'default'): ColorToneSpec {
  return COLOR_TONES.find(entry => entry.id === toneId) || COLOR_TONES[0];
}

export function resolveVisualPalette(style: string, appearance = 'light', toneId = 'default'): string[] {
  if (toneId && toneId !== 'default') {
    const mode = appearance === 'dark' ? findToneEntry(toneId).dark : findToneEntry(toneId).light;
    return [mode.c1, mode.c2, mode.c3, mode.c4];
  }
  if (appearance === 'dark') {
    return VISUAL_STYLE_PALETTES_DARK[style] || VISUAL_STYLE_PALETTES_DARK.minimalism;
  }
  return VISUAL_STYLE_PALETTES[style] || VISUAL_STYLE_PALETTES.minimalism;
}

export function buildDarkSectionScale(toneId = 'default'): Record<string, string> {
  const vars: Record<string, string> = {};
  if (toneId && toneId !== 'default') {
    const entry = findToneEntry(toneId);
    const palette = [entry.dark.c1, entry.dark.c2, entry.dark.c3, entry.dark.c4];
    const fillWeights = [0.46, 0.58, 0.34];
    const pieWeights = [0.22, 0.42, 0.58];
    for (let i = 0; i < 12; i++) {
      const base = palette[i % 4];
      const band = Math.floor(i / 4);
      vars[`cScale${i}`] = mixHex(base, entry.dark.canvasBg, fillWeights[band]);
      vars[`cScalePeer${i}`] = base;
      vars[`cScaleLabel${i}`] = entry.dark.text;
      vars[`pie${i + 1}`] = mixHex(base, entry.dark.canvasBg, pieWeights[band]);
    }
    return vars;
  }
  DARK_SECTION_HUES.forEach((hue, i) => {
    vars[`cScale${i}`] = `hsl(${hue}, 45%, 38%)`;
    vars[`cScalePeer${i}`] = `hsl(${hue}, 50%, 58%)`;
    vars[`cScaleLabel${i}`] = '#F1F5F9';
    vars[`pie${i + 1}`] = `hsl(${hue}, 45%, 42%)`;
  });
  return vars;
}

const LIGHT_SECTION_TINTS = [0.42, 0.62, 0.28];
export const LIGHT_SECTION_TEXT = '#1E293B';

export function buildLightSectionScale(style: string, toneId = 'default'): Record<string, string> {
  const palette = resolveVisualPalette(style, 'light', toneId);
  const vars: Record<string, string> = {};
  for (let i = 0; i < 12; i++) {
    const base = palette[i % 4];
    vars[`cScale${i}`] = mixHex(base, '#FFFFFF', LIGHT_SECTION_TINTS[Math.floor(i / 4)]);
    vars[`cScalePeer${i}`] = mixHex(base, LIGHT_SECTION_TEXT, 0.18);
    vars[`cScaleInv${i}`] = mixHex(base, LIGHT_SECTION_TEXT, 0.3);
    vars[`cScaleLabel${i}`] = LIGHT_SECTION_TEXT;
  }
  return vars;
}

export function buildLightPieScale(style: string, toneId = 'default'): Record<string, string> {
  const palette = resolveVisualPalette(style, 'light', toneId);
  const vars: Record<string, string> = { pieOpacity: '1' };
  for (let i = 0; i < 12; i++) {
    const base = palette[i % 4];
    const band = Math.floor(i / 4);
    vars[`pie${i + 1}`] = band === 0 ? base : band === 1 ? mixHex(base, '#FFFFFF', 0.42) : mixHex(base, LIGHT_SECTION_TEXT, 0.22);
  }
  return vars;
}

export function buildLightQuadrantScale(style: string, toneId = 'default'): Record<string, string> {
  const palette = resolveVisualPalette(style, 'light', toneId);
  const vars: Record<string, string> = {
    quadrantPointFill: LIGHT_SECTION_TEXT,
    quadrantPointTextFill: LIGHT_SECTION_TEXT,
    quadrantTitleFill: LIGHT_SECTION_TEXT
  };
  [1, 2, 3, 4].forEach((n, i) => {
    vars[`quadrant${n}Fill`] = mixHex(palette[i], '#FFFFFF', 0.5);
    vars[`quadrant${n}TextFill`] = LIGHT_SECTION_TEXT;
  });
  return vars;
}

// Vibrant Circles で、白文字では読みにくい明るい塗り
export const CIRCLE_DARK_TEXT_FILLS = ['#ECB674'];
// シーケンス図のメッセージの数式を、メッセージ線から離す量（SVG の座標単位）
export const SEQUENCE_MATH_LIFT = 6;

export function resolveToneLabel(toneId = 'default'): string {
  const key = `tone.${toneId}` as I18nKey;
  const translated = t(key);
  if (translated !== key) return translated;
  return findToneEntry(toneId).label;
}

export const VISUAL_LAYOUT_IDS = ['scroll', 'a4-portrait-1col', 'a4-portrait-2col', 'a4-landscape-2col', 'slide'] as const;
export type VisualLayoutId = typeof VISUAL_LAYOUT_IDS[number];

export function normalizeVisualLayout(value: unknown): VisualLayoutId {
  return (VISUAL_LAYOUT_IDS as readonly unknown[]).includes(value) ? value as VisualLayoutId : 'scroll';
}

export function resolveLayoutLabel(layoutId = 'slide'): string {
  return t(`layout.${normalizeVisualLayout(layoutId)}` as I18nKey);
}

export const VISUAL_LAYOUTS = [
  { id: 'slide', label: 'スライド（16:10）', desc: 'ステージ発表相当の大きな文字と 16:10 の章ページ' },
  { id: 'scroll', label: '縦スクロール', desc: 'ページ区切りなしの連続した誌面（PC・スマホに自動最適化）' },
  { id: 'a4-portrait-1col', label: 'A4縦 冊子（1段）', desc: 'A4 縦相当（10:16）の 1 段組みページ区切り資料' },
  { id: 'a4-portrait-2col', label: 'A4縦 冊子（2段）', desc: 'A4 縦相当（10:16）の 2 段組みページ区切り資料' },
  { id: 'a4-landscape-2col', label: 'A4横 冊子（2段）', desc: 'A4 横相当（16:10）の 2 段組みページ区切り資料' }
] as const;
