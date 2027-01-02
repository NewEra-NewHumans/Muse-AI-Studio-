import { Copy, Download, Film, RotateCcw, Save, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useMuseStore } from '../store/useMuseStore';
import { OriginSubtitleCanvas, splitScriptToTimedCues } from './OriginSubtitleCanvas';

export interface CustomSubtitleStyle {
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  highlightColor?: string;
  highlightBg?: string;
  scalePercent?: number;
  wrapWidthPercent?: number;
  cardWidthPercent?: number;
  cardHeightPercent?: number;
  offsetXPercent?: number;
  offsetYPercent?: number;
  lineHeightPercent?: number;
  letterSpacingPx?: number;
  outlineEnabled?: boolean;
  outlineColor?: string;
  outlineWidth?: number;
  shadowEnabled?: boolean;
  shadowColor?: string;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
  multiStrokeEnabled?: boolean;
  multiStrokeLayers?: number;
  multiStrokeStep?: number;
  multiStrokeFeather?: number;
  multiStrokeColors?: [string, string, string];
  glowBlackEdge?: number;
  glowSpread?: number;
  glowBlur?: number;
  glowEdgeAlpha?: number;
  blackMaskOpacity?: number;
  wordParticleEffect?: 'none' | 'gold-spark' | 'holy-star' | 'snow-dot' | 'neon-orb';
  bgBox?: boolean;
  keepOriginalSkin?: boolean;
  bgColor?: string;
  bgOpacity?: number;
  bgRadius?: number;
  animation?: string;
  autoWrapLong?: boolean;
  maxWordsPerScreen?: number;
  maxWordsPerLine?: number;
  balancedTwoLine?: boolean;
  textAlign?: 'center' | 'left' | 'right';
  rotateDeg?: number;
  tiledFullScreen?: boolean;
  tiledTitle?: string;
  tiledTitleStyle?: 'pill' | 'gold3d';
  tiledTitleBgColor?: string;
  tiledTitleBorderColor?: string;
  tiledLineBg?: boolean;
  tiledKaraoke?: boolean;
  customCode?: string;
  raw?: Record<string, unknown>;
}

const FONT_STYLE_DESC: Record<string, string> = {
  'Alfa Slab One': '超粗力量感海报衬线 (Alfa Slab One)',
  Allura: '浪漫流畅手写签名体 (Allura)',
  Anton: '高冲击窄长巨字 (Anton)',
  Archivo: '现代紧凑新闻标题体 (Archivo)',
  Arimo: '清爽通用无衬线 (Arimo)',
  'Asap Condensed': '紧凑利落窄黑体 (Asap Condensed)',
  'Bad Script': '随性手写日记体 (Bad Script)',
  'Baloo 2': '圆润可爱趣味体 (Baloo 2)',
  'Barlow Condensed': '科技感窄体无衬线 (Barlow Condensed)',
  'Be Vietnam Pro': '越南/菲律宾高可读圆润粗黑 (Be Vietnam Pro)',
  'Bricolage Grotesque': '新潮人文趣味黑体 (Bricolage Grotesque)',
  Calistoga: '复古温润粗衬线 (Calistoga)',
  Carattere: '优雅手写花体 (Carattere)',
  'Cormorant Garamond': '高雅灵修古典衬线 (Cormorant Garamond)',
  'Dancing Script': '灵动舞动连笔手写 (Dancing Script)',
  'Fira Sans': '清晰干练科技黑体 (Fira Sans)',
  'Fjalla One': '醒目北欧窄高标题 (Fjalla One)',
  'Francois One': '综艺感微圆窄粗黑 (Francois One)',
  Fredoka: '饱满卡通圆体 (Fredoka)',
  Gelasio: '柔和经典出版衬线 (Gelasio)',
  'Great Vibes': '华丽宫廷连笔花体 (Great Vibes)',
  Inter: '极简百搭屏幕黑体 (Inter)',
  'Josefin Sans': '几何优雅细高体 (Josefin Sans)',
  Lato: '温和商务通用黑体 (Lato)',
  'League Gothic': '经典超窄海报大字 (League Gothic)',
  'League Spartan': '现代强力几何粗黑 (League Spartan)',
  LiberationSans: '标准清晰通用黑体 (Liberation Sans)',
  Lobster: '复古美式招牌连笔 (Lobster)',
  Lora: '温柔治愈书卷衬线 (Lora)',
  Manrope: '现代圆润几何黑体 (Manrope)',
  Merienda: '活泼手绘软笔刷体 (Merienda)',
  Merriweather: '沉稳长文阅读衬线 (Merriweather)',
  Montserrat: '现代几何无衬线 (Montserrat)',
  'Noto Emoji': '表情符号专用字体 (Noto Emoji)',
  'Noto Sans': '多语言通用黑体 (Noto Sans)',
  'Noto Serif': '思源端庄宋体衬线 (Noto Serif)',
  Nunito: '圆润亲和卡通体 (Nunito)',
  'Open Sans': '通透自然百搭黑体 (Open Sans)',
  Oswald: '硬核新闻窄体粗黑 (Oswald)',
  Pacifico: '阳光海滩手写体 (Pacifico)',
  'Pinyon Script': '贵族信笺古典花体 (Pinyon Script)',
  'Playfair Display': '时尚杂志大刊衬线 (Playfair Display)',
  'Playwrite AT': '手写教学花体 (Playwrite AT)',
  'Playwrite NZ Basic': '基础清晰手写体 (Playwrite NZ Basic)',
  Prata: '精致高对比刀锋衬线 (Prata)',
  Quicksand: '轻盈圆润极简体 (Quicksand)',
  Raleway: '优雅高级时尚黑体 (Raleway)',
  'Road Rage': '街头狂野毛刷涂鸦 (Road Rage)',
  Roboto: '经典稳重现代黑体 (Roboto)',
  'Roboto Condensed': '紧凑清晰字幕窄黑 (Roboto Condensed)',
  'Roboto Slab': '硬派机械粗衬线 (Roboto Slab)',
  Rowdies: '厚重圆润冲击标题 (Rowdies)',
  'SN Pro': '柔和清晰人文无衬线 (SN Pro)',
  'Source Serif 4 Variable': '专业出版级可变衬线 (Source Serif 4)',
  SourceCodeVF: '等宽代码风格体 (Source Code)',
  SourceSans3VF: '纯净专业字幕黑体 (Source Sans 3)',
  Tapestry: '复古艺术手写衬线 (Tapestry)',
  'TikTok Sans': '短视频爆款高辨识黑体 (TikTok Sans)',
  'Yeseva One': '浓郁古典装饰衬线 (Yeseva One)',
  Cinzel: '史诗感古典罗马衬线 (Cinzel)',
  Caveat: '自然随性手写笔记体 (Caveat)',
  Satisfy: '复古连笔签名体 (Satisfy)',
  'Bebas Neue': '经典电影海报窄粗体 (Bebas Neue)',
  Poppins: '现代圆润几何无衬线 (Poppins)',
  'Abril Fatface': '高反差复古杂志大刊体 (Abril Fatface)',
  Bangers: '美式漫画冲击爆炸体 (Bangers)',
  'Permanent Marker': '粗马克笔手绘体 (Permanent Marker)',
  'Amatic SC': '文艺细高涂鸦手写体 (Amatic SC)',
  'DM Serif Display': '优雅时尚大标题衬线 (DM Serif Display)',
  'Kaushan Script': '动感毛笔连笔体 (Kaushan Script)',
  Sacramento: '极简纤细手写签名 (Sacramento)',
  'Space Grotesk': '未来科技几何无衬线 (Space Grotesk)',
  Syne: '先锋艺术宽体展示体 (Syne)',
  Outfit: '现代圆润极简无衬线 (Outfit)',
  'Plus Jakarta Sans': '高端现代产品标题体 (Plus Jakarta Sans)',
  Spectral: '精致出版阅读衬线 (Spectral)',
  'Crimson Pro': '经典书籍典雅衬线 (Crimson Pro)',
  Rubik: '温和圆角几何黑体 (Rubik)',
  'Work Sans': '清晰现代工作无衬线 (Work Sans)',
  Righteous: '复古几何科幻标题体 (Righteous)',
  'Russo One': '硬朗力量运动粗黑 (Russo One)',
  Bungee: '街头霓虹立体海报体 (Bungee)',
  'Titan One': '超胖圆润卡通标题 (Titan One)',
  'Lilita One': '饱满糖果展示粗体 (Lilita One)',
  'Archivo Black': '厚重平面广告超粗黑 (Archivo Black)',
  'Black Ops One': '硬核军事模板体 (Black Ops One)',
  'Bodoni Moda': '奢华高对比时尚杂志衬线 (Bodoni Moda)',
  'Bree Serif': '温和粗衬线标题体 (Bree Serif)',
  'Courgette': '柔和倾斜手写体 (Courgette)',
  'Creepster': '惊悚奇幻海报体 (Creepster)',
  'EB Garamond': '古典人文书籍衬线 (EB Garamond)',
  'Exo 2': '流线型未来科技体 (Exo 2)',
  'Fraunces': '柔美复古可变衬线 (Fraunces)',
  'Gloria Hallelujah': '可爱手写涂鸦体 (Gloria Hallelujah)',
  'Indie Flower': '清新随笔手写体 (Indie Flower)',
  'JetBrains Mono': '清晰等宽数字代码体 (JetBrains Mono)',
  'Kanit': '现代泰/拉丁斜切黑体 (Kanit)',
  'Kalam': '自然马克笔手写体 (Kalam)',
  'Libre Baskerville': '传统出版权威衬线 (Libre Baskerville)',
  'Luckiest Guy': '美式卡通粗大标题 (Luckiest Guy)',
  'Marcellus': '神圣古典罗马铭文体 (Marcellus)',
  'Orbitron': '纯正科幻机甲字体 (Orbitron)',
  'Patrick Hand': '工整学生笔记手写体 (Patrick Hand)',
  'Philosopher': '灵性哲学感优雅衬线 (Philosopher)',
  'Press Start 2P': '复古像素游戏体 (Press Start 2P)',
  'Prompt': '圆润现代无衬线 (Prompt)',
  'PT Serif': '经典稳重人文衬线 (PT Serif)',
  'Rochester': '复古优雅连笔手写 (Rochester)',
  'Shadows Into Light': '轻盈随性手写体 (Shadows Into Light)',
  'Signika': '温和清晰路牌字体 (Signika)',
  'Special Elite': '复古打字机斑驳体 (Special Elite)',
  'Tangerine': '纤细飘逸古典花体 (Tangerine)',
  'Teko': '高窄体育/新闻字幕体 (Teko)',
  'Ultra': '极粗厚重维多利亚衬线 (Ultra)',
  'Varela Round': '极简圆角无衬线 (Varela Round)',
  'Vollkorn': '饱满有力阅读衬线 (Vollkorn)',
  'Yellowtail': '复古美式霓虹手写体 (Yellowtail · Canva同款)',
  'Zilla Slab': '现代工业粗衬线 (Zilla Slab)',
  'Arvo': 'Canva 经典几何粗衬线 (Arvo)',
  'Bitter': 'Canva 清晰报刊衬线 (Bitter)',
  'Chewy': 'Canva 爆款俏皮卡通粗体 (Chewy)',
  'Cinzel Decorative': 'Canva 华丽宗教装饰衬线 (Cinzel Decorative)',
  'Comfortaa': 'Canva 极简圆润几何体 (Comfortaa)',
  'Concert One': 'Canva 立体海报展示体 (Concert One)',
  'DM Sans': 'Canva 爆款高级极简无衬线 (DM Sans)',
  'Gochi Hand': 'Canva 可爱马克笔手写体 (Gochi Hand)',
  'Handlee': 'Canva 温柔手写体 (Handlee)',
  'Jost': 'Canva 经典 Futura 风格几何体 (Jost)',
  'Libre Franklin': 'Canva 现代新闻黑体 (Libre Franklin)',
  'Monoton': 'Canva 复古霓虹双线体 (Monoton)',
  'Nothing You Could Do': 'Canva 浪漫手写签名体 (Nothing You Could Do)',
  'Paytone One': 'Canva 醒目短视频粗黑标题 (Paytone One)',
  'Poiret One': 'Canva 装饰艺术细高体 (Poiret One)',
  'Questrial': 'Canva 纯净几何无衬线 (Questrial)',
  'Reenie Beanie': 'Canva 随笔细手写体 (Reenie Beanie)',
  'Rock Salt': 'Canva 狂野刷笔涂鸦体 (Rock Salt)',
  'Shrikhand': 'Canva 复古波普粗斜体 (Shrikhand)',
  'Six Caps': 'Canva 超窄电影海报体 (Six Caps)',
  'Ubuntu': 'Canva 经典圆角科技黑体 (Ubuntu)',
  'Yanone Kaffeesatz': 'Canva 窄高杂志标题体 (Yanone Kaffeesatz)',
  'Alegreya': 'Canva 典雅人文书卷衬线 (Alegreya)',
};

const GOOGLE_FONT_FAMILIES = [
  'Alfa+Slab+One', 'Allura', 'Anton', 'Archivo:wght@400;700', 'Archivo+Black', 'Arimo:wght@400;700',
  'Asap+Condensed:wght@400;700', 'Bad+Script', 'Baloo+2:wght@400;700', 'Barlow+Condensed:wght@400;700',
  'Be+Vietnam+Pro:wght@400;700', 'Bricolage+Grotesque:wght@400;700', 'Calistoga', 'Carattere',
  'Cormorant+Garamond:wght@400;700', 'Dancing+Script:wght@400;700', 'Fira+Sans:wght@400;700',
  'Fjalla+One', 'Francois+One', 'Fredoka:wght@400;700', 'Gelasio:wght@400;700', 'Great+Vibes',
  'Inter:wght@400;700', 'Josefin+Sans:wght@400;700', 'Lato:wght@400;700', 'Lobster',
  'Lora:wght@400;700', 'Manrope:wght@400;700', 'Merienda:wght@400;700', 'Merriweather:wght@400;700',
  'Montserrat:wght@400;700', 'Noto+Sans:wght@400;700', 'Noto+Serif:wght@400;700',
  'Nunito:wght@400;700', 'Open+Sans:wght@400;700', 'Oswald:wght@400;700', 'Pacifico',
  'Pinyon+Script', 'Playfair+Display:wght@400;700', 'Prata', 'Quicksand:wght@400;700',
  'Raleway:wght@400;700', 'Road+Rage', 'Roboto:wght@400;700', 'Roboto+Condensed:wght@400;700',
  'Roboto+Slab:wght@400;700', 'Rowdies:wght@400;700', 'Source+Serif+4:wght@400;700',
  'Tapestry', 'Yeseva+One', 'Cinzel:wght@400;700', 'Caveat:wght@400;700', 'Satisfy',
  'Bebas+Neue', 'Poppins:wght@400;700', 'Abril+Fatface', 'Bangers', 'Permanent+Marker',
  'Amatic+SC:wght@400;700', 'DM+Serif+Display', 'Kaushan+Script', 'Sacramento',
  'Space+Grotesk:wght@400;700', 'Syne:wght@400;700', 'Outfit:wght@400;700', 'Plus+Jakarta+Sans:wght@400;700',
  'Spectral:wght@400;700', 'Crimson+Pro:wght@400;700', 'Rubik:wght@400;700', 'Work+Sans:wght@400;700',
  'Righteous', 'Russo+One', 'Bungee', 'Titan+One', 'Lilita+One', 'Black+Ops+One',
  'Bodoni+Moda:wght@400;700', 'Bree+Serif', 'Courgette', 'EB+Garamond:wght@400;700', 'Exo+2:wght@400;700',
  'Fraunces:wght@400;700', 'Gloria+Hallelujah', 'Indie+Flower', 'JetBrains+Mono:wght@400;700',
  'Kanit:wght@400;700', 'Kalam:wght@400;700', 'Libre+Baskerville:wght@400;700', 'Luckiest+Guy',
  'Marcellus', 'Orbitron:wght@400;700', 'Patrick+Hand', 'Philosopher:wght@400;700',
  'Press+Start+2P', 'Prompt:wght@400;700', 'PT+Serif:wght@400;700', 'Rochester',
  'Shadows+Into+Light', 'Signika:wght@400;700', 'Special+Elite', 'Tangerine:wght@400;700',
  'Teko:wght@400;700', 'Ultra', 'Varela+Round', 'Vollkorn:wght@400;700', 'Yellowtail', 'Zilla+Slab:wght@400;700',
  'Arvo:wght@400;700', 'Bitter:wght@400;700', 'Chewy', 'Cinzel+Decorative:wght@400;700', 'Comfortaa:wght@400;700',
  'Concert+One', 'DM+Sans:wght@400;700', 'Gochi+Hand', 'Handlee', 'Jost:wght@400;700', 'Libre+Franklin:wght@400;700',
  'Monoton', 'Nothing+You+Could+Do', 'Paytone+One', 'Poiret+One', 'Questrial', 'Reenie+Beanie',
  'Rock+Salt', 'Shrikhand', 'Six+Caps', 'Ubuntu:wght@400;700', 'Yanone+Kaffeesatz:wght@400;700', 'Alegreya:wght@400;700',
];

let googleFontsInjected = false;
function ensureGoogleFontsStylesheet() {
  if (googleFontsInjected || typeof document === 'undefined') return;
  googleFontsInjected = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${GOOGLE_FONT_FAMILIES.map((f) => `family=${f}`).join('&')}&display=swap`;
  document.head.appendChild(link);
}

const DEFAULT_CLOUD_FONTS = Object.keys(FONT_STYLE_DESC);
const loadedCloudFontFaces = new Set<string>();
const pendingCloudFontFaces = new Set<string>();

const TEXT_SWATCHES = ['#FFFFFF', '#FEF08A', '#FDE047', '#1E293B', '#7C2D12', '#F472B6'];
const HIGHLIGHT_SWATCHES = ['#FACC15', '#FB923C', '#38BDF8', '#4ADE80', '#F43F5E', '#A855F7'];

function makeShortCode(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  let n = h >>> 0;
  for (let i = 0; i < 6; i++) {
    out += chars[n % chars.length];
    n = Math.floor(n / chars.length) + ((h >>> (i * 3)) & 31) + 7;
  }
  return `C-${out}`;
}

const SUBTITLE_BASIC_ANIMS = [
  '原片默认',
  'Q弹放大',
  '丝滑上浮',
  '侧滑推入',
  '迷雾聚焦',
  '打字机',
  '逐词高亮跟读',
  '波浪律动',
  '底框擦除',
  '呼吸脉动',
  '静态无动效',
];

const SUBTITLE_AE_ANIMS = [
  '原片默认',
  '圣光棱镜色散',
  '霓虹脉冲扫描',
  '流光粒子扫字',
  '3D弹性翻转',
  '电影胶片淡入',
];

const SCROLL_ANIMS = [
  '原版默认',
  '持续向上滚动',
  '滚动+逐字跟读',
  '静卡逐字打字',
  '静卡逐句高亮',
  '景深变焦卡拉OK滚屏',
  '逐词弹跳波浪滚屏',
  '3D透视翻页聚焦滚屏',
  '光刃火花手写滚屏',
  '流光丝带动态追踪滚屏',
  '左对齐歌词滚屏',
  '炽焰光刃滚屏',
  '胶囊跳词滚屏',
  '3D滚筒景深',
  '荧光笔涂抹',
  '错落侧滑滚屏',
  '激光底线弹跳',
  '撕纸丝带滚屏',
  '霓虹羽笔星火',
  '电影双焦滚屏',
  '静态完整显示',
];

type ModalKind = 'subtitle' | 'scroll' | 'animation' | 'particle' | 'border';

function detectModalKind(item: Record<string, unknown>): ModalKind {
  const cat = String(item.category || '');
  const id = String(item.id || '').toUpperCase();
  if (cat === '覆层' || id.startsWith('O-')) return 'scroll';
  if (cat === '动态边框') return 'border';
  if (cat === '粒子特效') return 'particle';
  if (cat === '动画小元素') return 'animation';
  const assets = (item.assets as Record<string, string>) || {};
  if (assets.webm_alpha_url && id.startsWith('E-')) return 'animation';
  return 'subtitle';
}

export function extractInitialSubtitleStyle(item: Record<string, unknown>): CustomSubtitleStyle {
  const style = (item.style as Record<string, unknown>) || {};
  const layers = Array.isArray(style.layers) ? (style.layers as Array<Record<string, unknown>>) : null;
  const scrollLayer = layers ? layers.find((l) => l.type === 'scroll') || layers[0] : null;
  const maskLayer = layers ? layers.find((l) => l.type === 'solid_mask') : null;

  if (scrollLayer) {
    const bgOn = Boolean(scrollLayer.bg_enabled || scrollLayer.scroll_body_bg_enabled || maskLayer);
    const bgCol = String(scrollLayer.bg_color || scrollLayer.scroll_body_bg_color || maskLayer?.card_color || '#0A1128');
    const bgOp = scrollLayer.bg_enabled
      ? Math.round((Number(scrollLayer.bg_opacity ?? 180) / 255) * 100)
      : maskLayer
        ? Number(maskLayer.card_opacity ?? 60)
        : 60;
    return {
      fontFamily: String(scrollLayer.font_family || item.font_family || 'Lora'),
      color: String(scrollLayer.color || '#FFFFFF'),
      highlightColor: String(scrollLayer.scroll_tw_active_color || scrollLayer.scroll_title_color || '#FACC15'),
      scalePercent: 100,
      offsetXPercent: 0,
      offsetYPercent: 0,
      lineHeightPercent: 100,
      letterSpacingPx: Number(scrollLayer.scroll_letter_spacing ?? 0),
      outlineEnabled: Boolean(scrollLayer.use_stroke && Number(scrollLayer.stroke_width ?? 0) > 0),
      outlineColor: String(scrollLayer.stroke_color || '#000000'),
      outlineWidth: Number(scrollLayer.stroke_width ?? 4),
      bgBox: bgOn,
      keepOriginalSkin: true,
      bgColor: bgCol,
      bgOpacity: bgOp,
      bgRadius: Number(scrollLayer.bg_radius ?? scrollLayer.scroll_body_bg_radius ?? 0),
      animation: '原版默认',
      raw: style,
    };
  }

  const rsp = (style.raw_style_params as Record<string, unknown>) || {};
  const colors = (style.colors as Record<string, unknown>) || {};
  const typo = (style.typography as Record<string, unknown>) || {};
  const rawColorStr = String(rsp.color_text || colors.text || '#FFFFFF');
  const firstColor = rawColorStr.includes(',') ? rawColorStr.split(',')[0].trim() : rawColorStr;
  return {
    fontFamily: String(rsp.font_family || typo.font_family || item.font_family || 'Microsoft YaHei'),
    color: firstColor,
    highlightColor: String(rsp.color_high || colors.highlight || '#FACC15'),
    highlightBg: rsp.color_high_bg ? String(rsp.color_high_bg) : colors.highlight_bg ? String(colors.highlight_bg) : undefined,
    scalePercent: 100,
    offsetXPercent: 0,
    offsetYPercent: 0,
    lineHeightPercent: 100,
    letterSpacingPx: Number(rsp.letter_spacing ?? typo.letter_spacing ?? 0),
    outlineEnabled: rsp.use_stroke !== undefined ? Boolean(rsp.use_stroke) : Boolean(colors.outline || Number(colors.outline_width_px ?? 0) > 0),
    outlineColor: String(rsp.color_outline || colors.outline || '#000000'),
    outlineWidth: Number(rsp.border_width ?? colors.outline_width_px ?? 3),
    bgBox: Boolean(rsp.use_box || colors.box_bg),
    keepOriginalSkin: true,
    bgColor: String(rsp.color_bg || colors.box_bg || '#1E3A8A'),
    bgOpacity:
      rsp.opacity_bg !== undefined
        ? Math.round((Number(rsp.opacity_bg) / 255) * 100)
        : colors.box_opacity_0_255 !== undefined
          ? Math.round((Number(colors.box_opacity_0_255) / 255) * 100)
          : 95,
    bgRadius: Number(rsp.box_radius ?? colors.box_radius_px ?? 10),
    animation: item.category === '覆层' || String(item.id || '').startsWith('O-') ? '原版默认' : '原片默认',
    raw: style,
  };
}

export function SubtitleEditorModal({
  item,
  initialStyle,
  onLiveChange,
  onClose,
  onSave,
}: {
  item: Record<string, unknown>;
  initialStyle?: CustomSubtitleStyle;
  onLiveChange?: (style: CustomSubtitleStyle) => void;
  onClose: () => void;
  onSave: (style: CustomSubtitleStyle) => void;
}) {
  const { showToast } = useMuseStore();
  const kind = detectModalKind(item);
  const code = String(item.id);
  const name = String(item.name || code);
  const assets = (item.assets as Record<string, string>) || {};
  const webmUrl = assets.webm_alpha_url || '';
  const posterUrl = assets.poster_url || '';
  const downloadUrl = assets.download_url || webmUrl || posterUrl;

  const rawStyleObj = (item.style as Record<string, unknown>) || {};
  const rawLayers = Array.isArray(rawStyleObj.layers) ? (rawStyleObj.layers as Array<Record<string, unknown>>) : null;
  const rawScrollLayer = rawLayers ? rawLayers.find((l) => l.type === 'scroll') || rawLayers[0] : null;
  const sampleText =
    kind === 'scroll'
      ? String(
          (rawScrollLayer?.content as string) ||
            (rawStyleObj.sample_text as string) ||
            'Panginoon, hinihiling ko\nngayon\nna alisin ang lahat ng\npangamba,\npagod at kalungkutan\nng bawat nanonood nito.\nBuksan ang pinto ng\nbiyaya\npara sa kanilang pamilya.\nAmen.'
        )
      : String((rawStyleObj.sample_text as string) || (rawStyleObj.sample_text_vi as string) || (rawStyleObj.sample_text_my as string) || 'Panatilihing payapa ang');

  const storageKey = `muse_custom_style_${code}`;
  const defaultStyle = extractInitialSubtitleStyle(item);
  const loadSavedStyle = (): CustomSubtitleStyle | null => {
    try {
      const raw = localStorage.getItem(storageKey);
      return raw ? (JSON.parse(raw) as CustomSubtitleStyle) : null;
    } catch {
      return null;
    }
  };
  const [savedSnapshot, setSavedSnapshot] = useState<CustomSubtitleStyle | null>(() => loadSavedStyle());
  const [st, setSt] = useState<CustomSubtitleStyle>(() => ({ ...defaultStyle, ...savedSnapshot, ...initialStyle }));
  const [stageBg, setStageBg] = useState<'neutral' | 'dark' | 'warm' | 'bright'>('neutral');
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(null);
  const [customBgIsVideo, setCustomBgIsVideo] = useState(false);
  const [sample5s, setSample5s] = useState(false);
  const [animTab, setAnimTab] = useState<'basic' | 'ae'>('basic');
  const [uploadedFontName, setUploadedFontName] = useState<string>('');
  const [fontPickerOpen, setFontPickerOpen] = useState(false);
  const [fontSearch, setFontSearch] = useState('');
  const [cloudFontNames, setCloudFontNames] = useState<string[]>(() => {
    const mapKeys = Object.keys((window.__vnFontsMap as Record<string, unknown>) || {});
    return [...new Set([...mapKeys, ...DEFAULT_CLOUD_FONTS])];
  });
  const [fontLoadTick, setFontLoadTick] = useState(0);
  const [tick, setTick] = useState(0);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const fontInputRef = useRef<HTMLInputElement>(null);
  const firstMountRef = useRef(true);

  const ensureRealFontFace = (family: string) => {
    if (!family || loadedCloudFontFaces.has(family) || pendingCloudFontFaces.has(family)) return;
    const fMap = (window.__vnFontsMap as Record<string, { web_ttf?: string }> | undefined) || {};
    const entry = fMap[family];
    const webTtf = entry?.web_ttf;
    if (!webTtf) return;
    pendingCloudFontFaces.add(family);
    const face = new FontFace(family, `url(/api/subtitle-cloud/font-file?path=${encodeURIComponent(webTtf)})`);
    face
      .load()
      .then((loaded) => {
        document.fonts.add(loaded);
        loadedCloudFontFaces.add(family);
        setFontLoadTick((n) => n + 1);
      })
      .catch(() => {})
      .finally(() => {
        pendingCloudFontFaces.delete(family);
      });
  };

  useEffect(() => {
    ensureGoogleFontsStylesheet();
    const mapKeys = Object.keys((window.__vnFontsMap as Record<string, unknown>) || {});
    if (mapKeys.length > 0) {
      setCloudFontNames([...new Set([...mapKeys, ...DEFAULT_CLOUD_FONTS])]);
      if (st.fontFamily) ensureRealFontFace(st.fontFamily);
    } else {
      fetch('/api/subtitle-cloud/fonts')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          const obj = (j?.fonts || j) as Record<string, unknown> | null;
          if (obj && typeof obj === 'object') {
            const keys = Object.keys(obj);
            if (keys.length > 0) {
              window.__vnFontsMap = obj;
              setCloudFontNames([...new Set([...keys, ...DEFAULT_CLOUD_FONTS])]);
              if (st.fontFamily) ensureRealFontFace(st.fontFamily);
            }
          }
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (st.fontFamily) ensureRealFontFace(st.fontFamily);
  }, [st.fontFamily]);

  useEffect(() => {
    if (!fontPickerOpen) return;
    for (const fam of cloudFontNames.slice(0, 60)) {
      ensureRealFontFace(fam);
    }
  }, [fontPickerOpen, cloudFontNames]);

  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    onLiveChange?.(st);
  }, [st]);

  const normalizeForCompare = (s: CustomSubtitleStyle) => {
    const { raw: _r, customCode: _c, ...rest } = s;
    return JSON.stringify(rest);
  };
  const isModified = normalizeForCompare(st) !== normalizeForCompare(defaultStyle);
  const hasUnsavedChanges = isModified && normalizeForCompare(st) !== normalizeForCompare(savedSnapshot || defaultStyle);
  const effectiveCode = isModified ? st.customCode || makeShortCode(`${code}:${normalizeForCompare(st)}`) : code;

  const scrollLines = (() => {
    const rawLines = sampleText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (rawLines.length > 1) return rawLines;
    const allWords = sampleText.trim().split(/\s+/).filter(Boolean);
    const out: string[] = [];
    for (let i = 0; i < allWords.length; i += 4) {
      out.push(allWords.slice(i, i + 4).join(' '));
    }
    return out.length > 0 ? out : [sampleText];
  })();

  const words = sampleText.trim().split(/\s+/).filter(Boolean);
  useEffect(() => {
    if (st.animation === '静态无动效' || st.animation === '静态完整显示') return;
    const stepCount = kind === 'scroll' ? scrollLines.length : words.length;
    if (stepCount <= 1) return;
    const t = setInterval(() => setTick((x) => (x + 1) % stepCount), kind === 'scroll' ? (sample5s ? 650 : 950) : sample5s ? 300 : 450);
    return () => clearInterval(t);
  }, [kind, st.animation, scrollLines.length, words.length, sample5s]);

  useEffect(() => {
    if (!sample5s) return;
    const timer = setTimeout(() => setSample5s(false), 5000);
    return () => clearTimeout(timer);
  }, [sample5s]);

  const highIdx = st.animation === '静态无动效' || st.animation === '静态完整显示' ? -1 : tick % Math.max(1, words.length);
  const hexWithAlpha = (hex: string, pct: number) => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return hex;
    const a = Math.round((Math.max(0, Math.min(100, pct)) / 100) * 255)
      .toString(16)
      .padStart(2, '0');
    return `#${clean}${a}`;
  };

  const handleUploadBg = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setCustomBgUrl(url);
    setCustomBgIsVideo(file.type.startsWith('video/'));
    showToast(`已载入预览背景：${file.name}`);
  };

  const [presetSaveName, setPresetSaveName] = useState('');
  const [savedSubPresets, setSavedSubPresets] = useState<Array<{ id: string; name: string; style: CustomSubtitleStyle }>>(() => {
    try {
      const raw = localStorage.getItem('muse_custom_subtitle_presets');
      return raw ? (JSON.parse(raw) as Array<{ id: string; name: string; style: CustomSubtitleStyle }>) : [];
    } catch {
      return [];
    }
  });

  const handleSaveNamedPreset = () => {
    const name = presetSaveName.trim() || `${code} 精调预设 ${savedSubPresets.length + 1}`;
    const entry = { id: `subp-${Date.now()}`, name, style: { ...st, customCode: name } };
    const next = [entry, ...savedSubPresets.filter((p) => p.name !== name)].slice(0, 40);
    setSavedSubPresets(next);
    try {
      localStorage.setItem('muse_custom_subtitle_presets', JSON.stringify(next));
    } catch {}
    setPresetSaveName('');
    showToast(`已保存字幕预设「${name}」，下次可直接选用`);
  };

  const handleDeleteNamedPreset = (id: string) => {
    const next = savedSubPresets.filter((p) => p.id !== id);
    setSavedSubPresets(next);
    try {
      localStorage.setItem('muse_custom_subtitle_presets', JSON.stringify(next));
    } catch {}
  };

  const handleUploadFont = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('字体文件不能超过 15MB');
      return;
    }
    try {
      const fontName = `MuseCustomFont_${Date.now()}`;
      const buf = await file.arrayBuffer();
      const face = new FontFace(fontName, buf);
      await face.load();
      document.fonts.add(face);
      setUploadedFontName(file.name);
      setSt((prev) => ({ ...prev, fontFamily: fontName }));
      showToast(`已应用本地字体：${file.name}`);
    } catch {
      showToast('字体加载失败，请确认文件为 TTF / OTF / WOFF');
    }
  };

  const showSaveReset = kind === 'subtitle' || kind === 'scroll' || kind === 'animation';

  return (
    <div className="pointer-events-none fixed inset-y-0 left-[355px] right-0 z-50 flex items-center justify-center bg-black/40 p-4 xl:left-[390px]">
      <div className="pointer-events-auto flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 text-xs shadow-2xl">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-zinc-900 px-5 py-3">
          <div className="font-semibold text-zinc-100">
            {code} · {name}
          </div>
          <div className="flex items-center gap-2">
            {showSaveReset ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const toSave: CustomSubtitleStyle = { ...st, customCode: isModified ? effectiveCode : undefined };
                    try {
                      if (isModified) {
                        localStorage.setItem(storageKey, JSON.stringify(toSave));
                      } else {
                        localStorage.removeItem(storageKey);
                      }
                    } catch {}
                    setSavedSnapshot(isModified ? toSave : null);
                    onSave(toSave);
                    onClose();
                    showToast(`已保存并应用 ${effectiveCode} 调整`);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-500"
                >
                  <Save className="h-3.5 w-3.5" /> 保存我的调整
                </button>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem(storageKey);
                    } catch {}
                    setSavedSnapshot(null);
                    setSt(defaultStyle);
                    showToast(`已恢复 ${code} 默认样式`);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 恢复默认
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onSave(st);
                  onClose();
                  showToast(`已应用 ${code}`);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3.5 py-1.5 font-semibold text-white hover:bg-amber-500"
              >
                <Save className="h-3.5 w-3.5" /> 应用到当前版
              </button>
            )}
            <button type="button" onClick={onClose} className="rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800">
              <X className="inline h-3.5 w-3.5" /> 关闭
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 gap-5 overflow-y-auto p-5 md:grid-cols-[290px_1fr]">
          {/* Left 9:16 Stage Preview */}
          <div className="space-y-2.5">
            <div
              className="relative flex aspect-[9/16] w-full items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 px-3"
              style={{
                background:
                  stageBg === 'neutral'
                    ? 'radial-gradient(circle at 50% 35%, #5b6e52 0%, #2b3525 50%, #121512 100%)'
                    : stageBg === 'dark'
                      ? 'radial-gradient(circle at 50% 35%, #1e2430 0%, #0d1017 60%, #05070a 100%)'
                      : stageBg === 'warm'
                        ? 'radial-gradient(circle at 50% 35%, #6b3d1e 0%, #26160c 55%, #0c0907 100%)'
                        : 'radial-gradient(circle at 50% 35%, #8a94a0 0%, #4b5563 55%, #1f2937 100%)',
              }}
            >
              {customBgUrl &&
                (customBgIsVideo ? (
                  <video src={customBgUrl} autoPlay loop muted playsInline className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <img src={customBgUrl} alt="custom-bg" className="absolute inset-0 h-full w-full object-cover" />
                ))}

              {kind === 'animation' || kind === 'particle' || kind === 'border' ? (
                <div
                  className="relative z-10 flex h-full w-full items-center justify-center"
                  style={
                    kind === 'animation'
                      ? {
                          transform: `translate(${st.offsetXPercent ?? 0}%, ${st.offsetYPercent ?? 0}%) scale(${(st.scalePercent ?? 100) / 100})`,
                        }
                      : undefined
                  }
                >
                  {webmUrl ? (
                    <video
                      src={webmUrl}
                      poster={posterUrl || undefined}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className={kind === 'animation' ? 'max-h-[75%] max-w-[75%] object-contain' : 'h-full w-full object-cover'}
                    />
                  ) : posterUrl ? (
                    <img src={posterUrl} alt={code} className="max-h-full max-w-full object-contain" />
                  ) : (
                    <div className="text-zinc-400">暂无透明媒体预览</div>
                  )}
                </div>
              ) : (kind === 'subtitle' || kind === 'scroll') && Boolean(window.__vnBridge) ? (() => {
                const basePreview =
                  sampleText.trim().split(/\s+/).length <= 4 && kind === 'subtitle'
                    ? `${sampleText.trim()} puso, ang Diyos ay laging gumagabay`
                    : sampleText;
                const cues = splitScriptToTimedCues(basePreview, 6, st as unknown as Record<string, unknown>);
                const previewCueText = cues[0]?.text || basePreview;
                return (
                  <div
                    style={{ transform: `rotate(${st.rotateDeg ?? 0}deg)` }}
                    className="relative z-10 h-full w-full pointer-events-none transition-transform duration-150"
                  >
                    <OriginSubtitleCanvas
                      item={item}
                      styleObj={st.raw || null}
                      customText={previewCueText}
                      adjust={st as unknown as Record<string, unknown>}
                      timeSec={1.2 + (tick % 6) * 0.6}
                      width={290}
                      height={515}
                      className="h-full w-full pointer-events-none object-contain"
                    />
                  </div>
                );
              })() : kind === 'scroll' ? (
                <div
                  className={`relative z-10 flex h-[86%] w-[92%] flex-col justify-center overflow-hidden border-x border-amber-400/50 px-3 py-4 transition-all ${
                    st.animation === '左对齐歌词滚屏' ? 'text-left' : 'text-center'
                  }`}
                  style={{
                    transform: `translateY(${st.offsetYPercent ?? 0}%) scale(${(st.scalePercent ?? 100) / 100})`,
                    fontFamily: st.fontFamily,
                    lineHeight: `${st.lineHeightPercent ?? 100}%`,
                    letterSpacing: `${st.letterSpacingPx ?? 0}px`,
                    backgroundColor: st.bgBox ? hexWithAlpha(st.bgColor || '#1E3A8A', st.bgOpacity ?? 60) : 'rgba(9,10,14,0.35)',
                    borderRadius: st.bgBox ? `${st.bgRadius ?? 8}px` : '4px',
                    maskImage:
                      st.animation === '静态完整显示'
                        ? undefined
                        : 'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                    WebkitMaskImage:
                      st.animation === '静态完整显示'
                        ? undefined
                        : 'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                    perspective: st.animation?.includes('3D') ? '500px' : undefined,
                  }}
                >
                  <div
                    className="space-y-1.5 transition-transform duration-500"
                    style={{
                      transform:
                        st.animation === '持续向上滚动' || st.animation === '滚动+逐字跟读' || st.animation?.includes('滚屏') || st.animation?.includes('滚筒')
                          ? `translateY(${Math.max(-35, Math.min(25, (3 - (tick % scrollLines.length)) * 10))}px)`
                          : undefined,
                    }}
                  >
                    {scrollLines.map((line, idx) => {
                      const activeIdx = st.animation === '静态完整显示' ? -1 : tick % scrollLines.length;
                      const dist = Math.abs(idx - activeIdx);
                      const isActive = idx === activeIdx;
                      const isNear = dist === 1;
                      const tiltDeg = st.animation?.includes('3D') ? (idx - activeIdx) * 14 : 0;
                      const slideX = st.animation === '错落侧滑滚屏' ? (isActive ? 0 : idx % 2 === 0 ? -12 : 12) : 0;
                      return (
                        <div
                          key={idx}
                          className={`transition-all duration-300 font-bold ${
                            isActive ? 'text-[15px] scale-105' : isNear ? 'text-[13px] opacity-85' : 'text-[12px] opacity-45'
                          }`}
                          style={{
                            color: isActive ? st.highlightColor || '#FACC15' : st.color || '#FFFFFF',
                            transform: `rotateX(${tiltDeg}deg) translateX(${slideX}px)`,
                            textShadow: st.outlineEnabled
                              ? `0 0 ${(st.outlineWidth ?? 4) * 1.2}px ${st.outlineColor}, 1px 1px 0 ${st.outlineColor}, -1px -1px 0 ${st.outlineColor}`
                              : isActive
                                ? '0 0 12px rgba(250,204,21,0.45), 0 2px 6px rgba(0,0,0,0.9)'
                                : '0 2px 5px rgba(0,0,0,0.85)',
                            backgroundColor:
                              isActive && (st.animation === '荧光笔涂抹' || st.animation === '胶囊跳词滚屏')
                                ? hexWithAlpha(st.bgColor || '#FACC15', 32)
                                : 'transparent',
                            borderRadius: st.animation === '胶囊跳词滚屏' ? '9999px' : '4px',
                            borderBottom: isActive && st.animation === '激光底线弹跳' ? `2px solid ${st.highlightColor || '#FACC15'}` : undefined,
                            padding: isActive ? '2px 6px' : '1px 4px',
                          }}
                        >
                          {line}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    transform: `translateY(${st.offsetYPercent ?? 0}%) scale(${((st.scalePercent ?? 100) / 100) * (st.animation === 'Q弹放大' && tick % 2 === 0 ? 1.08 : 1)}) translateX(${st.animation === '侧滑推入' ? (tick % 2 === 0 ? 0 : -6) : 0}px)`,
                    fontFamily: st.fontFamily,
                    lineHeight: `${st.lineHeightPercent ?? 100}%`,
                    letterSpacing: `${st.letterSpacingPx ?? 0}px`,
                    backgroundColor: st.bgBox ? hexWithAlpha(st.bgColor || '#1E3A8A', st.bgOpacity ?? 95) : 'transparent',
                    borderRadius: st.bgBox ? `${st.bgRadius ?? 10}px` : undefined,
                    padding: st.bgBox ? '8px 14px' : undefined,
                    textShadow: st.outlineEnabled
                      ? `0 0 ${(st.outlineWidth ?? 3) * 1.5}px ${st.outlineColor}, 1px 1px 0 ${st.outlineColor}, -1px -1px 0 ${st.outlineColor}`
                      : '0 2px 6px rgba(0,0,0,0.85)',
                  }}
                  className="relative z-10 max-w-[92%] text-center text-base font-extrabold transition-all duration-300"
                >
                  {words.map((w, i) =>
                    i === highIdx ? (
                      <span
                        key={i}
                        className="mx-0.5 inline-block rounded px-1 scale-105 transition-transform"
                        style={{ color: st.highlightColor, backgroundColor: st.highlightBg || 'transparent' }}
                      >
                        {w}
                      </span>
                    ) : (
                      <span key={i} style={{ color: st.color }}>
                        {w}{' '}
                      </span>
                    )
                  )}
                </div>
              )}

              {sample5s && (
                <span className="absolute right-2 top-2 z-20 rounded-full bg-amber-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                  5秒小样预览中
                </span>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[
                { id: 'neutral', label: '中调实景' },
                { id: 'dark', label: '深色暗底' },
                { id: 'warm', label: '暖色夜景' },
                { id: 'bright', label: '亮景实拍' },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setCustomBgUrl(null);
                    setStageBg(b.id as typeof stageBg);
                  }}
                  className={`rounded-lg py-1.5 text-[11px] font-medium ${
                    !customBgUrl && stageBg === b.id ? 'bg-zinc-200 text-zinc-900' : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <input ref={bgInputRef} type="file" accept="image/*,video/*" onChange={handleUploadBg} className="hidden" />
              <button
                type="button"
                onClick={() => bgInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                <Upload className="h-3 w-3" /> 上传我的背景
              </button>
              <button
                type="button"
                onClick={() => setSample5s(true)}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-[11px] text-zinc-300 hover:bg-zinc-800"
              >
                <Film className="h-3 w-3 text-purple-400" /> 出5秒小样
              </button>
            </div>
          </div>

          {/* Right Tuning Controls */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              {(kind === 'subtitle' || kind === 'scroll') && (
                <>
                  {/* Font Selector + Upload + Bold/Italic */}
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-200">字体选择</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSt({ ...st, bold: st.bold === false ? true : false })}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                            st.bold !== false ? 'border-amber-500 bg-amber-600 text-white' : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                          }`}
                        >
                          B 粗体
                        </button>
                        <button
                          type="button"
                          onClick={() => setSt({ ...st, italic: !st.italic })}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] italic ${
                            st.italic ? 'border-amber-500 bg-amber-600 text-white' : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                          }`}
                        >
                          I 斜体
                        </button>
                        <input ref={fontInputRef} type="file" accept=".ttf,.otf,.woff,.woff2" onChange={handleUploadFont} className="hidden" />
                        <button
                          type="button"
                          onClick={() => fontInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-zinc-800"
                        >
                          <Upload className="h-3 w-3" /> 上传字体
                        </button>
                        <span className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10px] text-zinc-400">
                          {cloudFontNames.length} 款可用字体
                        </span>
                      </div>
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setFontPickerOpen((v) => !v)}
                        className="flex w-full items-center justify-between rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-left hover:border-amber-500/60"
                      >
                        <div>
                          <div className="text-sm font-semibold text-zinc-100" style={{ fontFamily: st.fontFamily || 'Playfair Display' }}>
                            Panatilihing payapa ang puso
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {uploadedFontName
                              ? `自定义上传字体 (${uploadedFontName})`
                              : FONT_STYLE_DESC[st.fontFamily || ''] || st.fontFamily || 'Playfair Display'}
                          </div>
                        </div>
                        <span className="text-zinc-400">▾</span>
                      </button>

                      {fontPickerOpen && (
                        <div className="absolute left-0 right-0 top-full z-40 mt-1.5 rounded-xl border border-zinc-700 bg-zinc-900 p-2 shadow-2xl">
                          <input
                            value={fontSearch}
                            onChange={(e) => setFontSearch(e.target.value)}
                            placeholder="搜索字体名或风格（如 衬线 / 手写 / Lora）..."
                            className="mb-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100"
                          />
                          <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
                            {cloudFontNames
                              .map((family) => ({
                                family,
                                desc: FONT_STYLE_DESC[family] || family,
                              }))
                              .filter(
                                (f) =>
                                  !fontSearch.trim() ||
                                  f.family.toLowerCase().includes(fontSearch.toLowerCase()) ||
                                  f.desc.toLowerCase().includes(fontSearch.toLowerCase())
                              )
                              .map((f) => (
                                <button
                                  key={`${f.family}-${fontLoadTick}`}
                                  type="button"
                                  onClick={() => {
                                    ensureRealFontFace(f.family);
                                    if (window.__vnBridge?.ensureFontLoaded && window.__vnFontsMap) {
                                      try {
                                        window.__vnBridge.ensureFontLoaded(f.family, window.__vnFontsMap);
                                      } catch {}
                                    }
                                    setUploadedFontName('');
                                    setSt({ ...st, fontFamily: f.family });
                                    setFontPickerOpen(false);
                                  }}
                                  className={`w-full rounded-lg px-2.5 py-2 text-left transition ${
                                    st.fontFamily === f.family ? 'bg-amber-600/25 border border-amber-500/60' : 'hover:bg-zinc-800'
                                  }`}
                                >
                                  <div
                                    className="text-base leading-snug text-zinc-100"
                                    style={{ fontFamily: `"${f.family}", sans-serif`, fontWeight: 400 }}
                                  >
                                    Panatilihing payapa ang puso
                                  </div>
                                  <div className="text-[10px] text-zinc-400">{f.desc}</div>
                                </button>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 主文字色 / 高亮词色 */}
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">主文字色</span>
                          <span className="font-mono text-zinc-300">{st.color || '#FFFFFF'}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {TEXT_SWATCHES.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setSt({ ...st, color: c, keepOriginalSkin: false })}
                              style={{ backgroundColor: c }}
                              className={`h-5 w-5 rounded-full border-2 ${st.color?.toUpperCase() === c ? 'border-amber-400 scale-110' : 'border-zinc-700'}`}
                            />
                          ))}
                          <input type="color" value={st.color || '#FFFFFF'} onChange={(e) => setSt({ ...st, color: e.target.value, keepOriginalSkin: false })} className="h-5 w-6 cursor-pointer rounded bg-transparent" />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-400">高亮词色</span>
                          <span className="font-mono text-zinc-300">{st.highlightColor || '#FACC15'}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {HIGHLIGHT_SWATCHES.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setSt({ ...st, highlightColor: c, keepOriginalSkin: false })}
                              style={{ backgroundColor: c }}
                              className={`h-5 w-5 rounded-full border-2 ${st.highlightColor?.toUpperCase() === c ? 'border-amber-400 scale-110' : 'border-zinc-700'}`}
                            />
                          ))}
                          <input type="color" value={st.highlightColor || '#FACC15'} onChange={(e) => setSt({ ...st, highlightColor: e.target.value, keepOriginalSkin: false })} className="h-5 w-6 cursor-pointer rounded bg-transparent" />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Size / Pos / Spacing */}
                  <div className="grid gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:grid-cols-2">
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">大小调整</span>
                        <span className="font-mono text-zinc-200">{st.scalePercent}%</span>
                      </div>
                      <input type="range" min={60} max={180} value={st.scalePercent ?? 100} onChange={(e) => setSt({ ...st, scalePercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">换行宽度</span>
                        <span className="font-mono text-zinc-200">{st.wrapWidthPercent ?? 82}%</span>
                      </div>
                      <input type="range" min={45} max={96} value={st.wrapWidthPercent ?? 82} onChange={(e) => setSt({ ...st, wrapWidthPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">左右位置</span>
                        <span className="font-mono text-zinc-200">{st.offsetXPercent ?? 0}%</span>
                      </div>
                      <input type="range" min={-35} max={35} value={st.offsetXPercent ?? 0} onChange={(e) => setSt({ ...st, offsetXPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">上下位置</span>
                        <span className="font-mono text-zinc-200">{st.offsetYPercent}%</span>
                      </div>
                      <input type="range" min={-40} max={40} value={st.offsetYPercent ?? 0} onChange={(e) => setSt({ ...st, offsetYPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">行间距</span>
                        <span className="font-mono text-zinc-200">{st.lineHeightPercent}%</span>
                      </div>
                      <input type="range" min={80} max={180} value={st.lineHeightPercent ?? 100} onChange={(e) => setSt({ ...st, lineHeightPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">字间距</span>
                        <span className="font-mono text-zinc-200">{st.letterSpacingPx}px</span>
                      </div>
                      <input type="range" min={-2} max={12} value={st.letterSpacingPx ?? 0} onChange={(e) => setSt({ ...st, letterSpacingPx: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="flex items-center gap-2 text-zinc-200 sm:col-span-2 pt-1 border-t border-zinc-800/80">
                      <input
                        type="checkbox"
                        checked={st.autoWrapLong !== false}
                        onChange={(e) => setSt({ ...st, autoWrapLong: e.target.checked })}
                      />
                      <span>超长字幕自动断行</span>
                      <label className="ml-4 flex items-center gap-1.5 text-zinc-300">
                        <input
                          type="checkbox"
                          checked={Boolean(st.balancedTwoLine)}
                          onChange={(e) => setSt({ ...st, balancedTwoLine: e.target.checked })}
                        />
                        <span>双行均衡分词</span>
                      </label>
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">每屏词数 (0=自动)</span>
                        <span className="font-mono text-zinc-200">{st.maxWordsPerScreen ?? 7}</span>
                      </div>
                      <input type="range" min={0} max={16} value={st.maxWordsPerScreen ?? 7} onChange={(e) => setSt({ ...st, maxWordsPerScreen: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">每行词数 (0=自动)</span>
                        <span className="font-mono text-zinc-200">{st.maxWordsPerLine ?? 0}</span>
                      </div>
                      <input type="range" min={0} max={10} value={st.maxWordsPerLine ?? 0} onChange={(e) => setSt({ ...st, maxWordsPerLine: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">文字对齐</span>
                      </div>
                      <select
                        value={st.textAlign || 'center'}
                        onChange={(e) => setSt({ ...st, textAlign: e.target.value as 'center' | 'left' | 'right' })}
                        className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-zinc-100"
                      >
                        <option value="center">居中对齐 (Center)</option>
                        <option value="left">左对齐 (Left)</option>
                        <option value="right">右对齐 (Right)</option>
                      </select>
                    </label>
                    <label className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-zinc-400">旋转角度</span>
                        <span className="font-mono text-zinc-200">{st.rotateDeg ?? 0}°</span>
                      </div>
                      <input type="range" min={-15} max={15} value={st.rotateDeg ?? 0} onChange={(e) => setSt({ ...st, rotateDeg: Number(e.target.value) })} className="w-full accent-amber-500" />
                    </label>
                    {kind === 'scroll' && (
                      <>
                        <label className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-400">卡片宽度</span>
                            <span className="font-mono text-zinc-200">{st.cardWidthPercent ?? 92}%</span>
                          </div>
                          <input type="range" min={60} max={100} value={st.cardWidthPercent ?? 92} onChange={(e) => setSt({ ...st, cardWidthPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                        </label>
                        <label className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-400">卡片高度</span>
                            <span className="font-mono text-zinc-200">{st.cardHeightPercent ?? 86}%</span>
                          </div>
                          <input type="range" min={50} max={100} value={st.cardHeightPercent ?? 86} onChange={(e) => setSt({ ...st, cardHeightPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                        </label>
                      </>
                    )}
                  </div>

                  {/* Saved Named Subtitle Presets */}
                  <div className="space-y-2 rounded-2xl border border-sky-500/30 bg-sky-950/20 p-3.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sky-200">我的已存字幕预设 ({savedSubPresets.length})</span>
                      <input
                        value={presetSaveName}
                        onChange={(e) => setPresetSaveName(e.target.value)}
                        placeholder="输入预设名称（如：蓝光通透祷告字）"
                        className="flex-1 min-w-[160px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-100"
                      />
                      <button
                        type="button"
                        onClick={handleSaveNamedPreset}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                      >
                        <Save className="h-3 w-3" /> 命名保存
                      </button>
                    </div>
                    {savedSubPresets.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {savedSubPresets.map((p) => (
                          <div key={p.id} className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-zinc-950/80 px-2 py-0.5 text-[11px] text-sky-200">
                            <button
                              type="button"
                              onClick={() => {
                                setSt({ ...st, ...p.style, raw: st.raw });
                                showToast(`已套用字幕预设「${p.name}」`);
                              }}
                              className="hover:text-white"
                            >
                              {p.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNamedPreset(p.id)}
                              className="text-zinc-500 hover:text-rose-400"
                              title="删除预设"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 2. 描边与特效 (Detailed Translucent Glow, Shadow, Multi-Layer Stroke, Black Mask, Word Particles) */}
                  <div className="space-y-3 rounded-2xl border border-zinc-700/80 bg-zinc-900/75 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">
                      <span className="font-bold text-zinc-100">2. 描边与特效（通透光效精调）</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1 text-zinc-400">
                          文字色 <input type="color" value={st.color || '#FFFFFF'} onChange={(e) => setSt({ ...st, color: e.target.value, keepOriginalSkin: false })} className="h-5 w-7 rounded bg-transparent" />
                        </label>
                        <label className="flex items-center gap-1 text-zinc-400">
                          高亮色 <input type="color" value={st.highlightColor || '#FACC15'} onChange={(e) => setSt({ ...st, highlightColor: e.target.value, keepOriginalSkin: false })} className="h-5 w-7 rounded bg-transparent" />
                        </label>
                      </div>
                    </div>

                    {/* 描边 */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 font-medium text-zinc-200">
                          <input type="checkbox" checked={st.outlineEnabled !== false} onChange={(e) => setSt({ ...st, outlineEnabled: e.target.checked, keepOriginalSkin: false })} />
                          描边 · 启用
                        </label>
                        <label className="flex items-center gap-1.5 text-zinc-400">
                          颜色 <input type="color" value={st.outlineColor || '#3B2314'} onChange={(e) => setSt({ ...st, outlineColor: e.target.value, keepOriginalSkin: false })} className="h-5 w-7 rounded bg-transparent" />
                        </label>
                      </div>
                      <label className="flex items-center gap-2">
                        <span className="w-14 text-zinc-400">宽度</span>
                        <input type="range" min={0} max={20} value={st.outlineWidth ?? 3} onChange={(e) => setSt({ ...st, outlineWidth: Number(e.target.value), keepOriginalSkin: false })} className="flex-1 accent-sky-400" />
                        <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.outlineWidth ?? 3}</span>
                      </label>
                    </div>

                    {/* 阴影 */}
                    <div className="space-y-1.5 border-t border-zinc-800/80 pt-2.5">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 font-medium text-zinc-200">
                          <input type="checkbox" checked={st.shadowEnabled !== false} onChange={(e) => setSt({ ...st, shadowEnabled: e.target.checked })} />
                          阴影 · 启用
                        </label>
                        <label className="flex items-center gap-1.5 text-zinc-400">
                          颜色 <input type="color" value={st.shadowColor || '#000000'} onChange={(e) => setSt({ ...st, shadowColor: e.target.value })} className="h-5 w-7 rounded bg-transparent" />
                        </label>
                      </div>
                      <div className="grid gap-1.5">
                        <label className="flex items-center gap-2">
                          <span className="w-14 text-zinc-400">模糊</span>
                          <input type="range" min={0} max={40} value={st.shadowBlur ?? 4} onChange={(e) => setSt({ ...st, shadowBlur: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.shadowBlur ?? 4}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-14 text-zinc-400">X 偏移</span>
                          <input type="range" min={-30} max={30} value={st.shadowOffsetX ?? 0} onChange={(e) => setSt({ ...st, shadowOffsetX: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.shadowOffsetX ?? 0}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-14 text-zinc-400">Y 偏移</span>
                          <input type="range" min={-30} max={30} value={st.shadowOffsetY ?? 2} onChange={(e) => setSt({ ...st, shadowOffsetY: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.shadowOffsetY ?? 2}</span>
                        </label>
                      </div>
                    </div>

                    {/* 多层扩展描边 + 独立光影调节 */}
                    <div className="space-y-2 border-t border-zinc-800/80 pt-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 font-semibold text-zinc-100">
                          <input type="checkbox" checked={Boolean(st.multiStrokeEnabled)} onChange={(e) => setSt({ ...st, multiStrokeEnabled: e.target.checked })} />
                          多层扩展描边 / 独立光影调节
                        </label>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-zinc-400">颜色：</span>
                          {([0, 1, 2] as const).map((ci) => {
                            const cols = st.multiStrokeColors || ['#EF4444', '#22C55E', '#3B82F6'];
                            return (
                              <input
                                key={ci}
                                type="color"
                                value={cols[ci]}
                                onChange={(e) => {
                                  const nextCols: [string, string, string] = [cols[0], cols[1], cols[2]];
                                  nextCols[ci] = e.target.value;
                                  setSt({ ...st, multiStrokeEnabled: true, multiStrokeColors: nextCols });
                                }}
                                className="h-5 w-7 rounded bg-transparent"
                                title={ci === 0 ? '内层描边色' : `第 ${ci + 1} 层主光影色`}
                              />
                            );
                          })}
                        </div>
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-3">
                        <label className="flex items-center gap-1.5">
                          <span className="text-zinc-400">层数</span>
                          <input type="range" min={1} max={5} value={st.multiStrokeLayers ?? 3} onChange={(e) => setSt({ ...st, multiStrokeEnabled: true, multiStrokeLayers: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-6 text-center font-mono text-zinc-200">{st.multiStrokeLayers ?? 3}</span>
                        </label>
                        <label className="flex items-center gap-1.5">
                          <span className="text-zinc-400">步进</span>
                          <input type="range" min={1} max={12} value={st.multiStrokeStep ?? 4} onChange={(e) => setSt({ ...st, multiStrokeEnabled: true, multiStrokeStep: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-6 text-center font-mono text-zinc-200">{st.multiStrokeStep ?? 4}</span>
                        </label>
                        <label className="flex items-center gap-1.5">
                          <span className="text-zinc-400">羽化</span>
                          <input type="range" min={0} max={30} value={st.multiStrokeFeather ?? 8} onChange={(e) => setSt({ ...st, multiStrokeEnabled: true, multiStrokeFeather: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-6 text-center font-mono text-zinc-200">{st.multiStrokeFeather ?? 8}</span>
                        </label>
                      </div>
                      <div className="grid gap-1.5">
                        <label className="flex items-center gap-2">
                          <span className="w-16 text-zinc-400">黑边粗细</span>
                          <input type="range" min={0} max={20} value={st.glowBlackEdge ?? 5} onChange={(e) => setSt({ ...st, multiStrokeEnabled: true, glowBlackEdge: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.glowBlackEdge ?? 5}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-16 text-zinc-400">光影范围</span>
                          <input type="range" min={0} max={60} value={st.glowSpread ?? 22} onChange={(e) => setSt({ ...st, multiStrokeEnabled: true, glowSpread: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.glowSpread ?? 22}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-16 text-zinc-400">光影模糊</span>
                          <input type="range" min={0} max={60} value={st.glowBlur ?? 18} onChange={(e) => setSt({ ...st, multiStrokeEnabled: true, glowBlur: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.glowBlur ?? 18}</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <span className="w-16 text-zinc-400">边缘透明</span>
                          <input type="range" min={0} max={100} value={st.glowEdgeAlpha ?? 70} onChange={(e) => setSt({ ...st, multiStrokeEnabled: true, glowEdgeAlpha: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                          <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.glowEdgeAlpha ?? 70}</span>
                        </label>
                      </div>
                      <p className="text-[10px] text-amber-300/80">💡 边缘透明越低，外光越通透自然；第 2、3 个颜色控制主光影，可直接改成蓝光/金光等颜色。</p>
                    </div>

                    {/* 黑底蒙版 + 当前词粒子特效 */}
                    <div className="space-y-2 border-t border-zinc-800/80 pt-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-16 font-medium text-amber-300">黑底蒙版</span>
                        <input type="range" min={0} max={100} value={st.blackMaskOpacity ?? 0} onChange={(e) => setSt({ ...st, blackMaskOpacity: Number(e.target.value) })} className="flex-1 accent-sky-400" />
                        <span className="w-10 rounded bg-zinc-950 px-1.5 py-0.5 text-center font-mono text-zinc-200">{st.blackMaskOpacity ?? 0}%</span>
                        <button
                          type="button"
                          onClick={() => setSt({ ...st, blackMaskOpacity: 0 })}
                          className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10px] text-zinc-300 hover:bg-zinc-800"
                        >
                          关闭黑底
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-24 text-zinc-400">当前词粒子特效</span>
                        <select
                          value={st.wordParticleEffect || 'none'}
                          onChange={(e) => setSt({ ...st, wordParticleEffect: e.target.value as CustomSubtitleStyle['wordParticleEffect'] })}
                          className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-100"
                        >
                          <option value="none">无粒子</option>
                          <option value="gold-spark">金星闪烁</option>
                          <option value="holy-star">圣光星芒</option>
                          <option value="snow-dot">飞雪光点</option>
                          <option value="neon-orb">霓虹光斑</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Reels Full-Screen Tiled Prayer Mode */}
                  <div className="space-y-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 font-medium text-emerald-200">
                        <input
                          type="checkbox"
                          checked={Boolean(st.tiledFullScreen)}
                          onChange={(e) =>
                            setSt({
                              ...st,
                              tiledFullScreen: e.target.checked,
                              ...(e.target.checked && st.tiledLineBg === undefined ? { tiledLineBg: true } : {}),
                            })
                          }
                        />
                        全屏平铺长文 (Reels 平铺模式)
                      </label>
                      <span className="text-[10px] text-emerald-400/80">整段长文一次居中平铺 · 自动缩字适配</span>
                    </div>
                    {st.tiledFullScreen && (
                      <div className="space-y-2.5 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={st.tiledTitle || ''}
                            onChange={(e) => setSt({ ...st, tiledTitle: e.target.value })}
                            placeholder="顶部大标题（可选，如 PAGALINGIN MO AKO）"
                            className="flex-1 min-w-[200px] rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-100"
                          />
                          <div className="inline-flex rounded-lg border border-zinc-700 bg-zinc-950 p-0.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => setSt({ ...st, tiledTitleStyle: 'pill' })}
                              className={`rounded px-2 py-1 ${(st.tiledTitleStyle || 'pill') === 'pill' ? 'bg-emerald-600 text-white' : 'text-zinc-400'}`}
                            >
                              胶囊绿金框
                            </button>
                            <button
                              type="button"
                              onClick={() => setSt({ ...st, tiledTitleStyle: 'gold3d' })}
                              className={`rounded px-2 py-1 ${st.tiledTitleStyle === 'gold3d' ? 'bg-amber-600 text-white' : 'text-zinc-400'}`}
                            >
                              立体金字
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-300">
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={st.tiledLineBg !== false}
                              onChange={(e) => setSt({ ...st, tiledLineBg: e.target.checked })}
                            />
                            逐行阶梯圆角底框
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(st.tiledKaraoke)}
                              onChange={(e) => setSt({ ...st, tiledKaraoke: e.target.checked })}
                            />
                            随音频逐行高亮
                          </label>
                          {(st.tiledTitleStyle || 'pill') === 'pill' && (
                            <label className="flex items-center gap-1.5 text-zinc-400">
                              标题框色
                              <input
                                type="color"
                                value={st.tiledTitleBgColor || '#165B25'}
                                onChange={(e) => setSt({ ...st, tiledTitleBgColor: e.target.value })}
                                className="h-5 w-7 rounded bg-transparent"
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Box Background / Card Plate */}
                  <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 font-medium text-zinc-200">
                        <input type="checkbox" checked={Boolean(st.bgBox)} onChange={(e) => setSt({ ...st, bgBox: e.target.checked })} />
                        {kind === 'scroll' ? '启用卡片底板' : '启用字幕底框'}
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSt({ ...st, keepOriginalSkin: !st.keepOriginalSkin })}
                          className={`rounded-lg border px-2 py-0.5 text-[10px] ${
                            st.keepOriginalSkin !== false ? 'border-amber-500/60 bg-amber-500/15 text-amber-300' : 'border-zinc-700 text-zinc-400'
                          }`}
                        >
                          {kind === 'scroll' ? '保留原皮肤' : '保留原渐变'}
                        </button>
                        <label className="flex items-center gap-1.5 text-zinc-400">
                          {kind === 'scroll' ? '底板色' : '底框色'}{' '}
                          <input type="color" value={st.bgColor || '#1E3A8A'} onChange={(e) => setSt({ ...st, bgColor: e.target.value })} className="h-6 w-8 rounded bg-transparent" />
                        </label>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-400">不透明度</span>
                          <span className="font-mono text-zinc-200">{st.bgOpacity}%</span>
                        </div>
                        <input type="range" min={0} max={100} value={st.bgOpacity ?? 95} onChange={(e) => setSt({ ...st, bgOpacity: Number(e.target.value) })} className="w-full accent-amber-500" />
                      </label>
                      <label className="space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-400">圆角</span>
                          <span className="font-mono text-zinc-200">{st.bgRadius}px</span>
                        </div>
                        <input type="range" min={0} max={30} value={st.bgRadius ?? 10} onChange={(e) => setSt({ ...st, bgRadius: Number(e.target.value) })} className="w-full accent-amber-500" />
                      </label>
                    </div>
                  </div>

                  {/* Animation Style */}
                  <div className="space-y-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-zinc-300">动画样式</span>
                      {kind === 'subtitle' && (
                        <div className="inline-flex rounded-lg border border-zinc-700 bg-zinc-950 p-0.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setAnimTab('basic')}
                            className={`rounded px-2 py-0.5 ${animTab === 'basic' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'}`}
                          >
                            基础动效
                          </button>
                          <button
                            type="button"
                            onClick={() => setAnimTab('ae')}
                            className={`rounded px-2 py-0.5 ${animTab === 'ae' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'}`}
                          >
                            AE特效
                          </button>
                        </div>
                      )}
                    </div>
                    <div className={kind === 'scroll' ? 'grid grid-cols-3 gap-1.5' : 'flex flex-wrap gap-1.5'}>
                      {(kind === 'scroll' ? SCROLL_ANIMS : animTab === 'basic' ? SUBTITLE_BASIC_ANIMS : SUBTITLE_AE_ANIMS).map((anim) => (
                        <button
                          key={anim}
                          type="button"
                          onClick={() => setSt({ ...st, animation: anim })}
                          className={`rounded-lg border px-2.5 py-1.5 text-[11px] transition ${
                            st.animation === anim
                              ? 'border-amber-500 bg-amber-600 text-white'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {anim}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {(kind === 'animation' || kind === 'particle' || kind === 'border') && (
                <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-zinc-100">
                      {kind === 'animation'
                        ? '透明通道动态元素（支持位置与大小微调）'
                        : kind === 'particle'
                          ? '全屏透明粒子特效（直接复制编号调用）'
                          : '全屏动态边框（直接复制编号调用）'}
                    </div>
                    <span className="shrink-0 rounded bg-zinc-800 px-2 py-0.5 font-mono text-[10px] text-zinc-300">VP9 Alpha · .webm</span>
                  </div>

                  {kind === 'animation' ? (
                    <>
                      <p className="text-[11px] text-zinc-400">
                        调整下方大小、左右或上下位置后即可直接应用或复制到生成指令，按当前尺寸与坐标精准叠加到成片。
                      </p>
                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-zinc-400">大小调整</span>
                          <span className="font-mono text-zinc-200">{st.scalePercent ?? 100}%</span>
                        </div>
                        <input type="range" min={30} max={200} value={st.scalePercent ?? 100} onChange={(e) => setSt({ ...st, scalePercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-400">左右位置</span>
                            <span className="font-mono text-zinc-200">{st.offsetXPercent ?? 0}%</span>
                          </div>
                          <input type="range" min={-45} max={45} value={st.offsetXPercent ?? 0} onChange={(e) => setSt({ ...st, offsetXPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                        </label>
                        <label className="space-y-1">
                          <div className="flex justify-between">
                            <span className="text-zinc-400">上下位置</span>
                            <span className="font-mono text-zinc-200">{st.offsetYPercent ?? 0}%</span>
                          </div>
                          <input type="range" min={-45} max={45} value={st.offsetYPercent ?? 0} onChange={(e) => setSt({ ...st, offsetYPercent: Number(e.target.value) })} className="w-full accent-amber-500" />
                        </label>
                      </div>
                    </>
                  ) : (
                    <p className="text-[11px] text-zinc-400">
                      {kind === 'particle'
                        ? '全屏粒子特效默认全屏自适应叠加，无需微调大小与位置；直接复制下方编号或下载透明原片即可。'
                        : '动态边框默认全屏自适应贴合画面边缘，无需微调大小与位置；直接复制下方编号或下载透明原片即可。'}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5 text-[10px] text-zinc-400">
                    <span className="rounded bg-zinc-950 px-2 py-1 border border-zinc-800">纯透明通道 (yuva420p)</span>
                    <span className="rounded bg-zinc-950 px-2 py-1 border border-zinc-800">24 fps</span>
                    {kind === 'animation' && <span className="rounded bg-zinc-950 px-2 py-1 border border-zinc-800">3s 无缝循环</span>}
                    <span className="rounded bg-zinc-950 px-2 py-1 border border-zinc-800">AI 自由定位缩放</span>
                  </div>

                  {downloadUrl && (
                    <a
                      href={downloadUrl}
                      download={`${code}.webm`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
                    >
                      <Download className="h-3.5 w-3.5" /> 下载透明原文件 (.webm)
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(effectiveCode);
                    showToast(`已复制编号 ${effectiveCode}`);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  <Copy className="h-3.5 w-3.5" /> 复制编号 {effectiveCode}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const { raw: _r, ...cleanParams } = st;
                    navigator.clipboard.writeText(JSON.stringify({ code: effectiveCode, ...cleanParams }, null, 2));
                    showToast(`已复制 ${effectiveCode} 完整参数 JSON`);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 font-medium text-zinc-200 hover:bg-zinc-800"
                >
                  <Copy className="h-3.5 w-3.5" /> 复制完整参数
                </button>
              </div>
              {hasUnsavedChanges && (
                <div className="text-center text-[11px] text-amber-400">
                  当前调整尚未保存，点「💾 保存我的调整」后，下次打开这一款会自动恢复。
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
