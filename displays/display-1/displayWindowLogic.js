// 共享纯函数运行时：文本 / 颜色 / 键盘 / 几何工具
// 已抽取到 displays/shared/runtime/，display-1 与 display-3 复用同一套实现。
import {
  parseColorMarkup,
  escapeHtmlAttr,
  shortenLineNameForTag
} from '../shared/runtime/text.js';
import { getContrastColor } from '../shared/runtime/color.js';
import { normalizeKeyNameGlobal } from '../shared/runtime/keyboard.js';
import { polarToCartesian } from '../shared/runtime/geometry.js';
import { createDisplayTitleBar } from '../shared/components/createTitleBar.js';

// HMR：display-1 是命令式建 DOM（initDisplayWindow），组件热替换不会重新执行初始化。
// 逻辑文件变化时整页 reload 一次，避免出现“DOM 还在、动画/状态已经半失效”的假象。
if (import.meta.hot) {
  import.meta.hot.accept(() => {
    window.location.reload();
  });
}

function collectTransferArrowColors(st, appData, stationIdx = -1) {
  const colors = [];
  const themeColor = (appData && appData.meta)
    ? getThemeColorByStationIndex(appData.meta, stationIdx, '#00b894')
    : '#00b894';
  colors.push(themeColor);
  if (st && Array.isArray(st.xfer)) {
    st.xfer.forEach((x) => {
      if (!x || !x.color) return;
      colors.push(x.color);
    });
  }
  // 去重并限制数量，防止小圆点内图形过密
  return Array.from(new Set(colors)).slice(0, 6);
}

function buildTransferDotArrowHTML(st, appData, stationIdx = -1) {
  const colors = collectTransferArrowColors(st, appData, stationIdx);
  if (colors.length <= 1) return '';
  const count = colors.length;
  const step = 360 / count;
  // 加大段间空隙，确保能明显看出“箭头与箭头之间有间隔”
  const gapDeg = Math.max(12, step * 0.24);
  // 预留一部分角度专门给箭头头部，避免看起来像纯圆弧
  const headReserveDeg = Math.min(14, step * 0.22);
  const sweep = Math.max(14, step - gapDeg - headReserveDeg);
  const cx = 50;
  const cy = 50;
  const r = 36;
  const headLen = 9.5;
  const headWidth = 6;

  const arcs = colors.map((color, idx) => {
    const startDeg = (-90) + (idx * step) + (gapDeg / 2);
    const bodyEndDeg = startDeg + sweep;
    const endDeg = bodyEndDeg + headReserveDeg;
    const start = polarToCartesian(cx, cy, r, startDeg);
    const bodyEnd = polarToCartesian(cx, cy, r, bodyEndDeg);
    const end = polarToCartesian(cx, cy, r, endDeg);
    const largeArcFlag = sweep > 180 ? 1 : 0;
    const safeColor = escapeHtmlAttr(color);

    // 箭头头部按切线方向绘制（三角形）
    const tangentDeg = endDeg + 90;
    const tangentRad = (tangentDeg * Math.PI) / 180;
    const nx = Math.cos(tangentRad);
    const ny = Math.sin(tangentRad);
    const ux = -ny;
    const uy = nx;
    const tipX = end.x;
    const tipY = end.y;
    const baseX = tipX - (nx * headLen);
    const baseY = tipY - (ny * headLen);
    const leftX = baseX + (ux * headWidth);
    const leftY = baseY + (uy * headWidth);
    const rightX = baseX - (ux * headWidth);
    const rightY = baseY - (uy * headWidth);

    const arcPath = `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${bodyEnd.x.toFixed(2)} ${bodyEnd.y.toFixed(2)}`;
    const headPath = `M ${tipX.toFixed(2)} ${tipY.toFixed(2)} L ${leftX.toFixed(2)} ${leftY.toFixed(2)} L ${rightX.toFixed(2)} ${rightY.toFixed(2)} Z`;
    return `<g class="dot-transfer-segment"><path d="${arcPath}" stroke="${safeColor}" stroke-width="9" stroke-linecap="butt" fill="none"></path><path d="${headPath}" fill="${safeColor}"></path></g>`;
  }).join('');

  return `<div class="dot-transfer-ring" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" class="dot-transfer-ring-svg">${arcs}</svg></div>`;
}

function getThemeColorByStationIndex(meta, stationIdx, fallback = '#00b894') {
  try {
    const idx = Number(stationIdx);
    if (meta && Array.isArray(meta.customColorRanges)) {
      for (const range of meta.customColorRanges) {
        const s = range && range.startIdx !== undefined ? parseInt(range.startIdx, 10) : -1;
        const e = range && range.endIdx !== undefined ? parseInt(range.endIdx, 10) : -1;
        const c = range && range.color ? range.color : null;
        if (s >= 0 && e >= 0 && idx >= s && idx < e && c) return c;
      }
    }
  } catch (e) {
    // ignore
  }
  return (meta && meta.themeColor) || fallback;
}

function isSkippedByService(st, idx, len, meta) {
  if (!st) return true;
  if (st.skip) return true;
  const mode = (meta && meta.serviceMode) || 'normal';
  const expressKeep = st.expressStop !== undefined ? !!st.expressStop : false; // 默认不保留停靠，需要明确设置
  const isEnd = idx === 0 || idx === len - 1;
  if (mode === 'direct') {
    return !isEnd;
  }
  if (mode === 'express') {
    if (isEnd) return false;
    // 大站车模式下：只有明确设置 expressStop 为 true 的站点才停靠
    return !expressKeep;
  }
  return false;
}
function getScalerBaseSizeFromQuery() {
  try {
    const sp = new URLSearchParams((window.location && window.location.search) ? window.location.search : '');
    const isWsBrowserMode = ['1', 'true', 'yes', 'on'].includes(String(sp.get('ws') || '').toLowerCase())
      && !(typeof window !== 'undefined' && window.electronAPI);
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    const touchPoints = (typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number') ? navigator.maxTouchPoints : 0;
    const mobileLikeUA = /Android|iPhone|iPad|iPod|Mobile|Tablet|Windows Phone|HarmonyOS/i.test(ua);
    const mobileLikeDevice = mobileLikeUA || touchPoints > 1;

    if (isWsBrowserMode && mobileLikeDevice) {
      const viewportWidthRaw = Number(window.innerWidth || document.documentElement?.clientWidth || screen?.width || 1280);
      const viewportHeightRaw = Number(window.innerHeight || document.documentElement?.clientHeight || screen?.height || 720);
      const viewportWidth = Number.isFinite(viewportWidthRaw) && viewportWidthRaw > 0 ? Math.round(viewportWidthRaw) : 1280;
      const viewportHeight = Number.isFinite(viewportHeightRaw) && viewportHeightRaw > 0 ? Math.round(viewportHeightRaw) : 720;
      return { width: viewportWidth, height: viewportHeight };
    }

    const widthRaw = Number(sp.get('dw') || sp.get('designWidth') || 1900);
    const heightRaw = Number(sp.get('dh') || sp.get('designHeight') || 600);
    const width = Number.isFinite(widthRaw) && widthRaw > 0 ? Math.round(widthRaw) : 1900;
    const height = Number.isFinite(heightRaw) && heightRaw > 0 ? Math.round(heightRaw) : 600;
    return { width, height };
  } catch (e) {
    return { width: 1900, height: 600 };
  }
}
const DISPLAY_SCALE_BASE = getScalerBaseSizeFromQuery();
const SCALER_W = DISPLAY_SCALE_BASE.width;
const SCALER_H = DISPLAY_SCALE_BASE.height;
const DISPLAY_SNAPSHOT_KEY = 'metro_pids_display_snapshot';

// =========================
// Display-3 开发环境开关（仅 DEV 生效）
// 用途：在开发环境快速确认是否展示「出站换乘 / 大站停靠 / 暂缓开通」相关标签与提示
//
// 使用方式（仅在 DEV 下生效，支持 URL 参数并持久化到 localStorage）：
// - ?d3_tags=0|1                 一键控制全部（出站/大站/暂缓/提示）
// - ?d3_showExitTransfer=0|1     是否显示“出站”子标签（关闭时退化为普通换乘标签）
// - ?d3_showExpressStop=0|1      是否显示“大站停靠”标签
// - ?d3_showSuspended=0|1        是否显示“暂缓/暂缓开通”相关（关闭时换乘暂缓退化为普通换乘标签、站点暂缓标签隐藏、检测提示不输出暂缓内容）
// - ?d3_showXferCheck=0|1        是否显示右上角⚠换乘检测提示
// =========================
const DISPLAY3_DEV_FLAGS_KEY = 'metro-pids:display3:devFlags';
const DISPLAY1_WALLPAPER_KEY = 'metro-pids:display1:wallpaper';
const DISPLAY1_VIRTUAL_POSITION_KEY = 'metro-pids:display1:virtualPosition';

function normalizeDisplay1VirtualPosition(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (['left', 'l', '左', '左侧'].includes(text)) return 'left';
  if (['right', 'r', '右', '右侧'].includes(text)) return 'right';
  if (['center', 'middle', 'c', 'mid', '中', '中间', '居中'].includes(text)) return 'center';
  return 'center';
}

let display1VirtualPosition = 'center';

function applyDisplay1VirtualPosition(value) {
  display1VirtualPosition = normalizeDisplay1VirtualPosition(value);
  try {
    window.localStorage.setItem(DISPLAY1_VIRTUAL_POSITION_KEY, display1VirtualPosition);
    console.log('[Display-1] 已应用屏幕虚拟位置：', {
      raw: value,
      normalized: display1VirtualPosition
    });
  } catch (e) {
    // ignore persistence errors
  }

  // 通知 UI（状态栏控件）刷新
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('metroPids:display1:virtualPosition', {
        detail: { virtualPosition: display1VirtualPosition }
      }));
    }
  } catch (e) {
    // ignore
  }
}

function restoreDisplay1VirtualPositionPreference() {
  try {
    const saved = window.localStorage.getItem(DISPLAY1_VIRTUAL_POSITION_KEY);
    applyDisplay1VirtualPosition(saved || 'center');
  } catch (e) {
    display1VirtualPosition = 'center';
  }
}

function _parseBoolLike(v) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().toLowerCase();
  if (s === '' || s === '1' || s === 'true' || s === 'yes' || s === 'on') return true;
  if (s === '0' || s === 'false' || s === 'no' || s === 'off') return false;
  return null;
}

function _isDevBuild() {
  try {
    // electron-vite/vite: import.meta.env.DEV
    if (typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.DEV === 'boolean') {
      return !!import.meta.env.DEV;
    }
  } catch (e) {
    // ignore
  }
  return false;
}

const DISPLAY3_IS_DEV = _isDevBuild();
let _display3DevFlagsCache = null;

function getDisplay3DevFlags() {
  // 非开发环境：保持原逻辑（全部视为开启）
  if (!DISPLAY3_IS_DEV) {
    return {
      showExitTransfer: true,
      showExpressStop: true,
      showSuspended: true,
      showXferCheck: true
    };
  }

  if (_display3DevFlagsCache) return _display3DevFlagsCache;

  const defaults = {
    showExitTransfer: true,
    showExpressStop: true,
    showSuspended: true,
    showXferCheck: true
  };

  let flags = { ...defaults };

  // 读取 localStorage
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(DISPLAY3_DEV_FLAGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          flags = { ...flags, ...parsed };
        }
      }
    }
  } catch (e) {
    // ignore
  }

  // URL 参数覆盖（并持久化）
  try {
    const sp = new URLSearchParams((window.location && window.location.search) ? window.location.search : '');
    let touched = false;

    const all = _parseBoolLike(sp.get('d3_tags'));
    if (all !== null) {
      flags.showExitTransfer = all;
      flags.showExpressStop = all;
      flags.showSuspended = all;
      flags.showXferCheck = all;
      touched = true;
    }

    const map = [
      ['d3_showExitTransfer', 'showExitTransfer'],
      ['d3_showExpressStop', 'showExpressStop'],
      ['d3_showSuspended', 'showSuspended'],
      ['d3_showXferCheck', 'showXferCheck']
    ];
    for (const [q, k] of map) {
      const v = _parseBoolLike(sp.get(q));
      if (v !== null) {
        flags[k] = v;
        touched = true;
      }
    }

    if (touched && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(DISPLAY3_DEV_FLAGS_KEY, JSON.stringify(flags));
    }
  } catch (e) {
    // ignore
  }

  _display3DevFlagsCache = flags;
  return flags;
}

// Display-3 标签/提示开关（仅用于开发调试）：不再读取线路/设置中的 display3Tags，
// 只在 DEV 环境下通过 URL / localStorage 控制是否显示出站换乘 / 大站停靠 / 暂缓 / ⚠ 提示。
function getDisplay3RuntimeFlags() {
  const defaults = {
    showExitTransfer: true,
    showExpressStop: true,
    showSuspended: true,
    showXferCheck: true
  };
  // 生产环境：始终开启全部标签
  if (!DISPLAY3_IS_DEV) return defaults;
  try {
    const dev = getDisplay3DevFlags();
    return { ...defaults, ...dev };
  } catch (e) {
    return defaults;
  }
}

const displayStyleSheet = `
#display-titlebar.custom-titlebar {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  height: 35px;
  width: 100%;
  z-index: 9999;
  background: var(--titlebar-bg, rgba(255, 255, 255, 0.85));
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-bottom: 1px solid var(--titlebar-border, rgba(0, 0, 0, 0.08));
  color: var(--text, #333);
  padding-left: 12px;
  font-size: 14px;
  user-select: none;
  -webkit-app-region: drag;
  box-shadow: 0 1px 10px rgba(0, 0, 0, 0.05);
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  /* 为系统控制按钮留出空间 */
  padding-right: 140px;
  pointer-events: none;
}
#display-titlebar.custom-titlebar [role="controls"] { 
  -webkit-app-region: no-drag; 
}

/* MacOS 适配：标题居中显示 */
#display-titlebar.custom-titlebar.darwin {
  justify-content: center;
}

/* Linux 适配：隐藏自定义标题栏 */
#display-titlebar.custom-titlebar.linux {
  display: none;
}

#display-app {
    --theme: #00b894;
    --font: "Microsoft YaHei", sans-serif;
    --gold: #ffaa00;
    --dark: #2d3436;
    --contrast-color: #fff;
    width: 100vw;
    height: 100vh;
    font-family: var(--font);
    display: flex;
    justify-content: center;
    align-items: center;
    background: transparent;
    --app-bg: #090d12;
    /* 确保在高DPI下正确显示 */
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    overflow: hidden;
    margin: 0;
    padding: 0;
    box-sizing: border-box;
}
/* 通过伪元素绘制内容背景，从标题栏下方开始，避免状态栏区域被涂满 */
#display-app::before {
  content: "";
  position: absolute;
  top: 35px;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--app-bg);
  z-index: 0;
  pointer-events: none;
}
/* 确保内容层在背景伪元素之上，否则顶栏/头部会被遮住 */
#display-app > * {
  position: relative;
  z-index: 1;
}
/* 状态栏（任务栏）样式：统一由 displays/shared/components/titleBarStyles.js 注入，
   Vue 组件 DisplayTitleBar.vue 与原生工厂 createTitleBar.js 共用，display-1 这里不再重复定义。 */

/* display-1 wallpaper rendering (arrival + welcome-end only) */
#display-app.display-1.display1-wallpaper-enabled #arrival-screen,
#display-app.display-1.display1-wallpaper-enabled #welcome-end-screen {
  position: relative;
}
#display-app.display-1.display1-wallpaper-enabled #arrival-screen::before,
#display-app.display-1.display1-wallpaper-enabled #welcome-end-screen::before {
  content: "";
  position: absolute;
  inset: 0;
  background-image: var(--display1-wallpaper-url, none);
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  opacity: var(--display1-wallpaper-opacity, 0.35);
  z-index: 0;
  pointer-events: none;
}
#display-app.display-1.display1-wallpaper-enabled #arrival-screen > *,
#display-app.display-1.display1-wallpaper-enabled #welcome-end-screen > * {
  position: relative;
  z-index: 1;
}
#display-app.display-1.display1-wallpaper-enabled .as-body { background: transparent; }
#display-app.display-1.display1-wallpaper-enabled .welcome-end-body { background: transparent; }
/* controls container visibility helper */
#display-window-controls { transition: opacity 160ms ease, transform 160ms ease; opacity: 0; transform: translateY(-6px); pointer-events: none; }
#display-window-controls.visible { opacity: 1; transform: translateY(0); pointer-events: auto; }
#display-app *,
#display-app *::before,
#display-app *::after {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    user-select: none;
    outline: none;
}
#display-app #scaler {
    width: 1900px;
    height: 600px;
    background: transparent;
    --scaler-bg: #fff;
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    box-shadow: none;
    transform-origin: center center;
    /* 确保在高DPI下渲染清晰 */
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
}
/* scaler 的背景也从标题栏下方开始绘制，保证 Mica 能透出到顶部条 */
#display-app #scaler::before {
  content: "";
  position: absolute;
  top: 35px;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--scaler-bg);
  z-index: 0;
  pointer-events: none;
}
/* 同理：scaler 内部各块内容需要盖在 ::before 之上 */
#display-app #scaler > * {
  position: relative;
  z-index: 1;
}
/* 确保顶栏(header)覆盖在下面内容之上，避免卡片阴影/圆角被遮挡 */
#display-app #scaler > .header {
  z-index: 20;
}
#display-app .header {
  height: 80px;
  margin-top: 15px; /* 顶栏下移，避免覆盖状态栏 */
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: none; /* 去掉顶栏与内容区域分割线 */
  background: var(--theme);
  flex-shrink: 0;
}
#display-app .h-left {
  width: 25%;
  display: flex;
  align-items: center;
  gap: 20px;
  padding-left: 20px;
  border-right: none;
}
#display-app .h-left .app-title {
  font-size: 20px;
  font-weight: 900;
  color: var(--contrast-color);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif;
  white-space: nowrap;
  flex-shrink: 0;
  margin-right: 10px;
}
#display-app .logo-area {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    margin-right: 20px;
}
#display-app .logo-icon {
    font-size: 30px;
    color: var(--contrast-color);
    margin-bottom: 2px;
}
#display-app .logo-txt {
    font-size: 20px;
    font-weight: 900;
    color: var(--contrast-color);
    line-height: 1;
}
#display-app .logo-en {
    font-size: 10px;
    font-weight: bold;
    color: var(--contrast-color);
    letter-spacing: 1px;
}
#display-app .line-info {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-left: 0;
    padding-right: 0;
    flex: 1;
    min-width: 0;
    overflow: hidden;
}
#display-app .line-badge {
    font-size: 36px;
    font-weight: 900;
    color: var(--contrast-color);
    line-height: 1;
    overflow: hidden;
    white-space: nowrap;
    max-width: 200px; /* 限制最大宽度 */
    text-overflow: ellipsis; /* 超出部分显示省略号 */
}
#display-app .h-next {
    flex: 0 0 35%; /* 固定宽度，不随内容变长而撑大 */
    width: 35%;
    max-width: 35%;
    min-width: 0;
    background: #fff;
    color: #000;
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    /* 顶栏(.header)里默认 center 会把 110px 卡片向上挤压到状态栏；
       这里改成从顶部对齐，让多出来的高度只向下发展。 */
    align-self: flex-start;
    padding-left: 30px;
    position: relative;
    border: 3px solid #fff;
    /* 下落阴影（向下为主），避免溢出到状态栏 */
    box-shadow: 0 8px 20px rgba(0,0,0,0.25);
    margin: 0;
    height: 90px;
    /* 顶部两个圆角取消（顶部设为 0），底部圆角保留 */
    border-radius: 0 0 8px 8px;
    padding-right: 30px;
    z-index: 10;
    margin-left: 90px; /* 让中间白框整体向右偏移 */
    overflow: hidden; /* 关键：裁切阴影/圆角溢出，避免进入状态栏区域 */
    top: 0;
}

/* overflow: hidden 后，不需要额外“延续”层，避免溢出裁切失真 */
#display-app .h-next::after { display: none; }

/* 确保文字内容盖在白色延伸层之上 */
#display-app .h-next .lbl,
#display-app .h-next .val {
  position: relative;
  z-index: 1;
  overflow: hidden;
}
#display-app .h-next .lbl {
    font-size: 36px;
    font-weight: bold;
    line-height: 1.2;
    text-align: center;
    flex-shrink: 0;
    color: #000;
}
#display-app .h-next,
#display-app .h-next .lbl,
#display-app .h-next .val,
#display-app .h-next .marquee-content {
  outline: none !important;
  -webkit-text-stroke: 0 transparent !important;
  text-shadow: none !important;
}
#display-app .h-next .lbl .en {
    font-size: 12px;
    font-weight: bold;
    opacity: 0.9;
    display: block;
    color: #666;
}
#display-app .h-next .val {
    font-size: 36px;
    font-weight: 900;
    line-height: 1.1;
    margin-top: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: center;
    flex: 1 1 0%; /* 只占剩余空间，不被内容撑大 */
    min-width: 0;
    display: flex;
    justify-content: center;
    align-items: center;
    color: #000;
}
#display-app .h-next .val #d-next-st {
    display: block;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    overflow: hidden;
    text-align: center;
}
#display-app .h-next .val .en {
    font-size: 16px;
    font-weight: bold;
    opacity: 0.9;
    display: block;
    text-align: center;
    color: #666;
}
#display-app .h-door {
    display: none;
}
#display-app .h-term {
    width: 40%;
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    padding-right: 30px;
    padding-left: 50px;
    color: var(--contrast-color);
    min-width: 0;
    gap: 0;
}
/* 首末站两列等宽，各行 marquee 独立裁剪（避免长文案把 flex 撑成一整条“合并滚动”） */
#display-app .h-term-station {
    flex: 1 1 0;
    min-width: 0;
    width: 0;
    max-width: 100%;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    overflow: hidden;
    text-align: center;
    box-sizing: border-box;
}
#display-app .h-term-station .marquee-box {
    min-width: 0;
}
#display-app .h-term .lbl {
    font-size: 24px;
    font-weight: bold;
    line-height: 1.2;
    text-align: right;
    margin-right: 15px;
    color: var(--contrast-color);
}
#display-app .h-term .lbl .en {
    font-size: 12px;
    font-weight: bold;
    display: block;
    color: var(--contrast-color);
    opacity: 0.8;
}
#display-app .h-term .val {
    font-size: 36px;
    font-weight: 900;
    line-height: 1;
    color: var(--contrast-color);
}
#display-app .h-term .val .en {
    font-size: 14px;
    font-weight: bold;
    display: block;
    color: var(--contrast-color);
    opacity: 0.8;
}
#display-app .route-arrows {
    display: flex;
    gap: 5px;
    margin: 0 20px;
    flex-shrink: 0;
}
#display-app .route-arrows i {
    font-size: 30px;
    color: var(--contrast-color);
    opacity: 0;
    transform-origin: center center;
    will-change: opacity, transform, filter;
}
#display-app .map-arrow { color: #fff; }
#display-app .map-arrow-current { color: #c00; }
#display-app .track-arrow { color: #ccc !important; }
#display-app .track-arrow-current { color: var(--theme) !important; }
#display-app .track-arrow i { color: inherit; }
#display-app .track-arrow-current i { color: inherit; }
#display-app .segment-arrow { color: #fff; }
#display-app .segment-arrow-default { color: #fff; }
/* 当前站→下一站段：白色/红黄交替闪烁（恢复旧版行为；主题接近红色时用黄色） */
#display-app .segment-arrow-current { 
    animation: arrow-white-yellow-blink 2s infinite;
}
/* 包装器 left 动画：整段站间平移；时长由 --arrow-slide-duration 随站间距略调 */
#display-app .segment-arrow-pair-slide {
    /* 首帧前即有位移，避免部分内核在 var 未参与布局时整段 left 无效 */
    left: var(--arrow-slide-start);
    animation: segment-arrow-slide-x var(--arrow-slide-duration, 3.2s) linear infinite;
}
@keyframes segment-arrow-slide-x {
    /* 整组箭头同步淡入/淡出：
       - 末端同时 opacity:0，避免“第一个箭头已被圆点挡住、后面的还没到”这种半个箭头组消失的观感
       - 起点也做短淡入，避免 infinite 循环时从 0 直接跳到 1 的闪烁 */
    0% {
        left: var(--arrow-slide-start);
        opacity: 0;
    }
    8% {
        opacity: 1;
    }
    94% {
        opacity: 1;
    }
    100% {
        left: var(--arrow-slide-end);
        opacity: 0;
    }
}
/* 直线站间箭头：与 .track-double / .track-segment 一致 — top:50% + translateY(-50%)，中心对准线路条几何中心 */
#display-app .segment-arrow-wrap {
    top: 50%;
    transform: translate(-50%, -50%);
    transform-origin: center center;
    line-height: 1;
}
#display-app .segment-arrow-wrap.segment-arrow-dir-rev {
    transform: translate(-50%, -50%) rotate(180deg);
}
/* C 型：默认箭头白色；当前段箭头恢复白/红黄闪烁 */
#display-app .c-type-map-arrow .segment-arrow,
#display-app .c-type-map-arrow .segment-arrow-default {
    color: #fff;
}
#display-app .c-type-map-arrow .segment-arrow-current {
    color: #fff;
    animation: arrow-white-yellow-blink 2s infinite;
}
/* 环线箭头与直线 segment-arrow 一致：默认白色，当前段白/红黄闪烁 */
#display-app .ring-arrow { color: #fff; }
#display-app .ring-arrow-default { color: #fff; }
#display-app .ring-arrow-current {
    animation: arrow-white-yellow-blink 2s infinite;
}
@keyframes arrow-white-yellow-blink {
    0%, 100% { color: #fff; }
    50% { color: var(--arrow-blink-accent-color, #c00); }
}
#display-app .a1,
#display-app .a2,
#display-app .a3,
#display-app .a4,
#display-app .a5 {
    animation-duration: 3s;
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
}
#display-app .a1 { animation-name: route-arrow-step-1; }
#display-app .a2 { animation-name: route-arrow-step-2; }
#display-app .a3 { animation-name: route-arrow-step-3; }
#display-app .a4 { animation-name: route-arrow-step-4; }
#display-app .a5 { animation-name: route-arrow-step-5; }
@keyframes route-arrow-step-1 {
    0%, 10% {
        opacity: 0;
        transform: scale(0.95);
        filter: none;
    }
    14%, 82% {
        opacity: 0.26;
        transform: scale(1);
        filter: none;
    }
    83%, 100% {
        opacity: 0;
        transform: scale(0.96);
        filter: none;
    }
}
@keyframes route-arrow-step-2 {
    0%, 24% {
        opacity: 0;
        transform: scale(0.95);
        filter: none;
    }
    28%, 82% {
        opacity: 0.42;
        transform: scale(1.02);
        filter: none;
    }
    83%, 100% {
        opacity: 0;
        transform: scale(0.96);
        filter: none;
    }
}
@keyframes route-arrow-step-3 {
    0%, 38% {
        opacity: 0;
        transform: scale(0.95);
        filter: none;
    }
    42%, 82% {
        opacity: 0.58;
        transform: scale(1.03);
        filter: none;
    }
    83%, 100% {
        opacity: 0;
        transform: scale(0.96);
        filter: none;
    }
}
@keyframes route-arrow-step-4 {
    0%, 52% {
        opacity: 0;
        transform: scale(0.95);
        filter: none;
    }
    56%, 82% {
        opacity: 0.78;
        transform: scale(1.04);
        filter: none;
    }
    83%, 100% {
        opacity: 0;
        transform: scale(0.96);
        filter: none;
    }
}
@keyframes route-arrow-step-5 {
    0%, 66% {
        opacity: 0;
        transform: scale(0.95);
        filter: none;
    }
    70%, 82% {
        opacity: 1;
        transform: scale(1.05);
        filter: none;
    }
    83%, 100% {
        opacity: 0;
        transform: scale(0.96);
        filter: none;
    }
}

@keyframes pulse-yellow {
    0% { box-shadow: 0 0 0 0 rgba(241, 196, 15, 0.7); transform: scale(1); }
    50% { box-shadow: 0 0 20px 0 rgba(241, 196, 15, 0.6); transform: scale(1.2); }
    100% { box-shadow: 0 0 0 0 rgba(241, 196, 15, 0); transform: scale(1); }
}
@keyframes pulse-yellow-centered {
    0% { box-shadow: 0 0 0 0 rgba(241, 196, 15, 0.7); transform: translate(-50%, -50%) scale(1); }
    50% { box-shadow: 0 0 20px 0 rgba(241, 196, 15, 0.6); transform: translate(-50%, -50%) scale(1.2); }
    100% { box-shadow: 0 0 0 0 rgba(241, 196, 15, 0); transform: translate(-50%, -50%) scale(1); }
}
@keyframes dot-target-scale-pulse {
    0% { scale: 1; }
    50% { scale: 1.18; }
    100% { scale: 1; }
}
/* 环线方向：外环=顺时针，内环=逆时针（与线路图箭头/站序统一） */
@keyframes spin-inner { 0% { transform: rotate(0deg); } 100% { transform: rotate(-360deg); } }
@keyframes spin-outer { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
#display-app .marquee-box {
    overflow: hidden;
    white-space: nowrap;
    position: relative;
    display: block;
    width: 100%;
    max-width: 100%;
}
#display-app .marquee-content {
    display: inline-block;
    white-space: nowrap;
}
#display-app .marquee-content.scrolling {
    animation: marquee-scroll 8s linear infinite;
    padding-right: 0;
    will-change: transform;
    transform: translate3d(0, 0, 0);
}
@keyframes marquee-scroll {
    0% { transform: translate3d(0, 0, 0); }
    100% { transform: translate3d(calc(-1 * var(--marquee-distance, 50%)), 0, 0); }
}
#display-app .btm-map {
    flex: 1;
    width: 100%;
    background: #fff;
    position: relative;
    overflow: hidden;
    scrollbar-width: none;
    display: flex;
    align-items: center;
    padding-bottom: 100px;
}
#display-app .btm-map::-webkit-scrollbar { display: none; }
#display-app .node { position: absolute; z-index: 10; transition: left 0.5s, top 0.5s; }
#display-app .node .dot {
    width: 24px;
    height: 24px;
    background: #fff;
    border: 4px solid var(--theme);
    border-radius: 50%;
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    transition: 0.3s;
    z-index: 2;
  overflow: hidden;
}
#display-app .node .n-txt {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    background: none;
    color: #333;
    text-shadow: none;
    padding: 5px 0;
    text-align: center;
    font-weight: bold;
    transition: 0.3s;
    min-width: 140px;
    z-index: 1;
    font-size: 18px;
    /* 环线/C 型站名默认不换行，避免倾斜文字在圆点两侧断行 */
    white-space: nowrap;
}
#display-app .node .n-txt .en {
    font-size: 12px;
    font-weight: bold;
    color: #666;
    margin-top: 2px;
}
#display-app .node .n-txt .x-tag {
    font-size: 10px;
    padding: 1px 4px;
    border-radius: 3px;
    margin: 1px;
    color: #fff;
    vertical-align: middle;
}
#display-app .node .n-txt .defer {
    font-size: 10px;
    padding: 1px 4px;
    border-radius: 3px;
    margin: 1px;
    background: #f0f0f0 !important;
    color: #999 !important;
    border: 1px solid #ccc;
    box-shadow: none;
    vertical-align: middle;
}
/* 环线内侧换乘标签：强制横排（与 C 型一致），子项为 span 直接横排 */
#display-app .node .x-box {
    display: flex !important;
    flex-direction: row !important;
    flex-wrap: wrap !important;
    align-items: center;
    justify-content: center;
    gap: 3px;
    width: max-content !important;
    min-width: max-content !important;
    writing-mode: horizontal-tb !important;
    direction: ltr !important;
}
#display-app .node .x-box .x-tag {
    flex-shrink: 0;
    display: inline-flex !important;
    flex-direction: row !important;
    flex-wrap: nowrap !important;
    align-items: center;
    writing-mode: horizontal-tb !important;
    direction: ltr !important;
}
#display-app .node .x-box .x-tag .sub {
    writing-mode: horizontal-tb !important;
    direction: ltr !important;
}
#display-app .map-l {
    padding-left: 0;
    overflow-x: auto;
    /* .btm-map 默认 overflow:hidden 会裁掉垂直方向；箭头在站间略偏下时整段被剪没 */
    overflow-y: visible;
    align-items: center;
}
/* 双类提高优先级，覆盖 .btm-map 的 overflow:hidden 垂直分量 */
#display-app .btm-map.map-l {
    overflow-x: auto;
    overflow-y: visible;
}
#display-app .l-box {
    position: relative;
    height: 100%;
    display: flex;
    align-items: center;
    overflow: visible;
}
#display-app .l-node {
    width: 90px;
    height: 100%;
    flex-shrink: 0;
    position: relative;
    /* 高于线路条(z0)与箭头(z3)，圆点随节点整体压在箭头之上 */
    z-index: 5;
    display: flex;
    justify-content: center;
    align-items: center;
    overflow: visible;
}
#display-app .track-double {
    position: absolute;
    left: 0;
    width: 100%;
    top: 50%;
    transform: translateY(-50%);
    height: 18px;
    border-top: 5px solid transparent;
    border-bottom: 5px solid transparent;
    z-index: 0;
}
#display-app .track-segment {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    height: 18px;
    border-top: 5px solid transparent;
    border-bottom: 5px solid transparent;
    z-index: 0;
}
#display-app {
  /* variables to keep track marker size and gap consistent */
  --dot-inner-size: 30px;
  --dot-border: 5px;
  --dot-gap: 14px; /* gap between dot edge and text */
}

#display-app .l-node .dot {
  position: relative;
  width: var(--dot-inner-size);
  height: var(--dot-inner-size);
  background: #fff;
  border: var(--dot-border) solid var(--theme);
  border-radius: 50%;
  z-index: 10;
  margin: 0;
  transition: 0.3s;
  overflow: hidden;
}
#display-app .node .dot .dot-transfer-ring,
#display-app .l-node .dot .dot-transfer-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  overflow: hidden;
  pointer-events: none;
  display: flex;
  align-items: center;
  justify-content: center;
}
#display-app .node .dot .dot-transfer-ring-svg,
#display-app .l-node .dot .dot-transfer-ring-svg {
  width: 100%;
  height: 100%;
  animation: transfer-dot-rotate 2.8s linear infinite;
  transform-origin: 50% 50%;
  transform-box: fill-box;
}
#display-app .node .dot .dot-transfer-segment,
#display-app .l-node .dot .dot-transfer-segment {
  position: absolute;
  opacity: 0.95;
}
@keyframes transfer-dot-rotate {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* 显示器3：下一站页面（#d-map）圆点尺寸，统一为 30px 内径、5px 边框
   这里单独把 box-sizing 改回 content-box，保证 30px 是白色内圆直径 */
#display-app.display-3 #d-map .l-node .dot {
  box-sizing: content-box;
  width: 30px;
  height: 30px;
  border-width: 5px;
}
#display-app .l-node .info-top {
  position: absolute;
  bottom: 50%;
  left: 50%;
  /* shift up from center by half dot + border + further reduced gap to bring closer to track */
  transform: translate(-50%, calc(-1 * (calc(var(--dot-inner-size) / 2) + var(--dot-border) + var(--dot-gap) - 10px)));
  transform-origin: center bottom;
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  width: 90px;
  max-width: 90px;
  /* 允许标签阴影完整显示，不裁切 */
  overflow: visible;
  z-index: 5;
}
#display-app .l-node .info-top .x-tag {
    font-size: 12px;
    padding: 2px 6px;
    border-radius: 3px;
    color: #fff;
    font-weight: bold;
    white-space: nowrap;
    box-shadow: 0 2px 4px rgba(0,0,0,0.2);
}
#display-app .l-node .info-top .x-tag.suspended {
    background: #f0f0f0 !important;
    color: #999 !important;
    border: 1px solid #ccc;
    box-shadow: none;
    display: flex;
    align-items: center;
    gap: 2px;
}
#display-app .l-node .info-top .x-tag.suspended .sub {
    font-size: 9px;
    background: #999;
    color: #fff;
    padding: 0 2px;
    border-radius: 2px;
    margin-left: 2px;
}
#display-app .l-node .info-btm {
  position: absolute;
  top: 50%;
  left: 50%;
  /* shift down from center by half dot + border + gap to align with track */
  transform: translate(-50%, calc((calc(var(--dot-inner-size) / 2) + var(--dot-border) + var(--dot-gap))));
  margin-top: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  z-index: 5;
  writing-mode: vertical-rl;
  box-sizing: content-box;
  position: absolute;
}
/* 直线模式 #d-map：站名容器内部「上中文、下英文」，整体贴近圆点
   根治：align-items: flex-start 使中英文第一个字同高，且整块在圆点下方，不会跑到圆点上面 */
#display-app #d-map .l-node .info-btm {
  justify-content: flex-start;
  align-items: flex-start;   /* 必须 flex-start：中英文顶部对齐，长英文不会顶到圆点上方 */
  min-height: auto;
}
/* 直线模式 #d-map：确保中文和英文顶部对齐 */
#display-app #d-map .l-node .info-btm .name {
  margin-bottom: 0;
}
#display-app .l-node .info-btm .name {
  font-size: 26px;
  font-weight: bold;
  color: #333;
  letter-spacing: 2px;
  margin: 0;
  margin-bottom: -5px;
  line-height: 1;
  white-space: nowrap;
  transition: 0.3s;
}
#display-app .l-node .info-btm .en {
  font-size: 14px;
  color: #666;
  font-weight: bold;
  writing-mode: vertical-rl;
  text-orientation: sideways;
  margin: 0;
  /* 直线模式使用 JS 控制 <br> 换行，这里禁止浏览器自动换行；C 型/到达页仍然受自身布局控制 */
  white-space: nowrap;
  transition: 0.3s;
}
#display-app .l-node .info-top .defer {
    font-size: 11px;
    background: #95a5a6;
    color: #fff;
    padding: 2px 5px;
    border-radius: 3px;
    font-weight: bold;
    white-space: nowrap;
    box-shadow: 0 2px 4px rgba(0,0,0,0.2);
}
#display-app .l-node.passed .dot { background: #fff; border-color: #ccc; }
/* 已过站：站名/英文整体压暗，效果对齐暂缓车站 */
#display-app .l-node.passed .name { color: #999; opacity: 0.7; }
#display-app .l-node.passed .en { color: #ccc; opacity: 0.7; }
#display-app .map-r {
    display: flex;
    justify-content: center;
    align-items: center;
}
#display-app .arr {
    position: absolute;
    top: 50%;
    width: 40px;
    height: 40px;
    display: flex;
    justify-content: center;
    align-items: center;
    font-size: 32px;
    z-index: 15;
    filter: drop-shadow(0 0 5px rgba(241, 196, 15, 0.8));
}
#display-app #rec-tip {
    position: absolute;
    top: 10px;
    left: 10px;
    background: #fff;
    color: red;
    padding: 5px 15px;
    border-radius: 20px;
    font-weight: bold;
    animation: blink 1s infinite;
    display: none;
    z-index: 9999;
    box-shadow: 0 2px 10px rgba(0,0,0,0.2);
}
@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.5} }
#display-app #arrival-screen {
    width: 100%;
    flex: 1;
    display: none;
    flex-direction: column;
    background: #fff;
    font-family: "Microsoft YaHei", sans-serif;
    overflow: hidden;
}
#display-app #welcome-end-screen {
    width: 100%;
    flex: 1;
    display: none;
    flex-direction: column;
    background: #090d12;
    font-family: "Microsoft YaHei", sans-serif;
    overflow: hidden;
}
#display-app .welcome-end-body {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #090d12;
}
#display-app .as-body {
    flex: 1;
    display: flex;
    background: #fff;
    padding: 0;
    gap: 0;
    overflow: hidden;
}
#display-app .as-panel-left {
  width: 35%;
  display: flex;
  flex-direction: column;
  padding: 80px 16px; /* increase top padding to lower left block */
  justify-content: center;
}
#display-app .as-door-area {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  width: 100%;
  box-sizing: border-box;
  padding: 48px 0; /* increase vertical padding so icon/text shift down */
}
#display-app .as-door-graphic {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 6px;
}
#display-app .as-door-img.door-indicator {
  width: 300px;
  height: 200px;
  filter: drop-shadow(0 5px 15px rgba(0,0,0,0.2));
  z-index: 2;
  margin-top: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  padding: 0 10px;
  box-sizing: content-box;
}

#display-app .as-door-img .door-arrow-svg {
  width: 100%;
  height: 100%;
}
#display-app .as-door-img .door-panel-icon .leaf-body {
  fill: var(--theme);
  stroke: transparent;
  stroke-width: 0;
}
#display-app .as-door-img .door-panel-icon .leaf-window {
  fill: #ffffff;
}
#display-app .as-door-img .door-panel-icon .door-center-line {
  stroke: transparent;
  stroke-width: 1.6;
}

/* 门片开启动画（对齐显示器3 的视觉效果） */
#display-app .as-door-img.door-indicator.mode-this .door-leaf,
#display-app .as-door-img.door-indicator.mode-both .door-leaf,
#display-app .as-door-img.door-indicator.mode-left .door-leaf.left,
#display-app .as-door-img.door-indicator.mode-right .door-leaf.right {
  opacity: 1;
  filter: drop-shadow(0 1px 0 rgba(255, 255, 255, 0.35));
}

#display-app .as-door-img.door-indicator.mode-this .door-leaf.left,
#display-app .as-door-img.door-indicator.mode-both .door-leaf.left {
  animation: door-open-left 1.4s linear infinite alternate;
}

#display-app .as-door-img.door-indicator.mode-this .door-leaf.right,
#display-app .as-door-img.door-indicator.mode-both .door-leaf.right {
  animation: door-open-right 1.4s linear infinite alternate;
}

#display-app .as-door-img.door-indicator.mode-left .door-leaf.left {
  animation: door-open-left 1.4s linear infinite alternate;
}

#display-app .as-door-img.door-indicator.mode-right .door-leaf.right {
  animation: door-open-right 1.4s linear infinite alternate;
}

#display-app .as-door-img.door-indicator.mode-opposite .door-leaf {
  opacity: 0.72;
}

#display-app .as-door-img .door-no-open-icon {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 114px;
  height: 114px;
  transform: translate(-50%, -50%);
  pointer-events: none;
  animation: no-open-pulse 1.2s linear infinite alternate;
  display: none;
}

@keyframes door-open-left {
  0% { transform: translateX(0); }
  100% { transform: translateX(-8px); }
}

@keyframes door-open-right {
  0% { transform: translateX(0); }
  100% { transform: translateX(8px); }
}

@keyframes no-open-pulse {
  0% { transform: translate(-50%, -50%) scale(0.92); }
  100% { transform: translate(-50%, -50%) scale(1.08); }
}
#display-app #watermark {
    position: fixed;
    bottom: 8px;
    right: 8px;
    z-index: 10000;
    font-size: 11px;
    color: rgba(0, 0, 0, 0.3);
    font-family: "Microsoft YaHei", sans-serif;
    pointer-events: none;
    user-select: none;
    background: rgba(255, 255, 255, 0.6);
    padding: 4px 8px;
    border-radius: 4px;
    backdrop-filter: blur(2px);
    line-height: 1.4;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-end;
}
#display-app #watermark > div:not(#xfer-check) {
    white-space: nowrap;
    display: flex;
    flex-direction: row;
    gap: 12px;
    align-items: center;
}
#display-app #xfer-check {
    font-size: 14px;
    color: rgba(0, 0, 0, 0.5);
    font-family: "Microsoft YaHei", sans-serif;
    pointer-events: auto;
    user-select: none;
    line-height: 1.4;
    max-width: 100%;
    white-space: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    text-align: right;
    display: flex;
    align-items: center;
    gap: 4px;
    justify-content: flex-end;
    scrollbar-width: thin;
    scrollbar-color: rgba(0, 0, 0, 0.3) transparent;
}
#display-app #xfer-check::-webkit-scrollbar {
    height: 4px;
}
#display-app #xfer-check::-webkit-scrollbar-track {
    background: transparent;
}
#display-app #xfer-check::-webkit-scrollbar-thumb {
    background: rgba(0, 0, 0, 0.3);
    border-radius: 2px;
}
#display-app #xfer-check::-webkit-scrollbar-thumb:hover {
    background: rgba(0, 0, 0, 0.5);
}
#display-app #xfer-check .warning-icon {
    display: inline-block;
    color: #ff5722;
    font-weight: bold;
    font-size: 18px;
    line-height: 1;
    flex-shrink: 0;
}
#display-app #xfer-check .xfer-check-content {
    flex-shrink: 0;
    white-space: nowrap;
}
#display-app #xfer-check.hidden {
    display: none;
}
#display-app #display-warning {
    position: fixed;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    z-index: 10001;
    background: rgba(255, 87, 34, 0.95);
    color: #fff;
    padding: 20px 40px;
    border-radius: 8px;
    font-family: "Microsoft YaHei", sans-serif;
    font-size: 18px;
    font-weight: bold;
    display: none;
    align-items: center;
    gap: 12px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
    pointer-events: none;
    user-select: none;
}
#display-app #display-warning.show {
    display: flex;
}
#display-app #display-warning .warning-icon {
    font-size: 24px;
}
#display-app #display-warning .warning-text {
    white-space: nowrap;
}
#display-app .as-door-text {
    text-align: center;
    margin-top: 22px; /* extra space between icon and text */
}
#display-app .as-door-t-cn {
    font-size: 42px;
    font-weight: bold;
    margin-bottom: 5px;
    color: #333;
}
#display-app .as-door-t-en {
    font-size: 18px;
    font-weight: bold;
    color: #666;
}
#display-app .as-car-area {
    height: 150px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
}
#display-app .as-car-diag {
    display: flex;
    gap: 2px;
    margin-top: 10px;
}
#display-app .as-car {
    width: 60px;
    height: 40px;
    border: 2px solid #999;
    display: flex;
    justify-content: center;
    align-items: center;
    font-weight: bold;
    color: #666;
    font-size: 18px;
}
#display-app .as-car-exits {
    display: flex;
    gap: 2px;
    margin-bottom: 5px;
    width: 100%;
    justify-content: center;
}
#display-app .as-exit-tag {
    background: #f39c12;
    color: #fff;
    font-size: 12px;
    padding: 2px 5px;
    border-radius: 2px;
    position: relative;
    top: 0px;
    margin: 0 10px;
}
#display-app .as-panel-right {
  flex: 1;
  padding: 8px 40px 0; /* reduce top padding to lift content */
  display: flex;
  align-items: flex-start;
  overflow: hidden;
  position: relative;
  left: -150px;
}
#display-app .as-map-track {
    position: absolute;
    top: 50%;
    left: 0;
    width: 100%;
    height: 18px;
    background: none;
    border-top: 5px solid var(--theme);
    border-bottom: 5px solid var(--theme);
    transform: translateY(-50%);
    z-index: 0;
}
#display-app .as-map-nodes {
    display: flex;
    align-items: center;
    width: 100%;
    z-index: 1;
    justify-content: space-around;
}

/* 显示器3（C型显示器）专用：只在下一站页面调整底部线路条为近似 C 型样式 */
#display-app.display-3 #arrival-screen .as-panel-right {
    flex: 1;
    padding: 10px 40px 0;
    display: flex;
    align-items: center;
    /* 允许到达站右侧 C 型线路图中的标签和圆点阴影完整显示 */
    overflow: visible;
    position: relative;
}
#display-app.display-3 #arrival-screen .as-map-track {
    position: absolute;
    top: 50%;
    left: 0;
    width: 100%;
    height: 120px;
    background: none;
    border: 6px solid #00b463;
    border-radius: 60px;
    transform: translateY(-50%);
    z-index: 0;
}
#display-app.display-3 #arrival-screen .as-map-nodes {
    display: flex;
    align-items: center;
    width: 100%;
    justify-content: space-around;
    z-index: 1;
}
#display-app.display-3 #arrival-screen .as-m-dot {
    width: 20px;
    height: 20px;
    background: #ffffff;
    border: 5px solid #00b463;
    border-radius: 50%;
    margin: 20px 0;
    box-shadow: 0 0 0 2px #ffffff;
    transition: 0.3s;
}
#display-app.display-3 #arrival-screen .as-m-node.past .as-m-dot {
    background: #f3f4f6;
    border-color: #9ca3af;
}
#display-app.display-3 #arrival-screen .as-m-node.curr .as-m-dot {
    width: 30px;
    height: 30px;
    border-color: #00b463;
    background: #ffffff;
    box-shadow: 0 0 18px rgba(0,180,99,0.9);
}

/* 显示器3 下一站页面 C 型线路图：站名排布与到达站类似，但整体倾斜 */
#display-app.display-3 #d-map .c-type-node {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
}

/* 圆点：保持统一尺寸 */
#display-app.display-3 #d-map .c-type-node .dot {
    width: 20px;
    height: 20px;
    border-width: 4px;
    border-radius: 50%;
    flex-shrink: 0;
    margin: 0;
}

/* 顶部换乘标签：横向排列（不参与倾斜） */
#display-app.display-3 #d-map .c-type-node .info-top {
    margin-bottom: 4px;
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;  /* 居中，让整串标签与圆点竖直对齐 */
    gap: 3px;
    writing-mode: horizontal-tb;
    /* 允许标签阴影完整显示，不裁切 */
    overflow: visible;
    /* 左右加宽一些，减少标签被裁切的概率 */
    width: 140px;
    max-width: 140px;
}
/* 每个标签的包裹 div 改为宽度自适应，否则 width:100% 会竖着堆叠 */
#display-app.display-3 #d-map .c-type-node .info-top > div {
    width: auto;
    max-width: none;
}

/* 站名容器：简单规则——始终在圆点“正下方一点点”，然后整体倾斜（分层渲染，纯 CSS 控制） */
#display-app.display-3 #d-map .c-type-node .info-btm {
    order: 3;
    margin: 0;                        /* 位置由 JavaScript 的 left/top 控制 */
    display: flex;
    flex-direction: column;
    align-items: flex-end;            /* 让最后一个字贴近圆点一侧 */
    writing-mode: horizontal-tb;
    text-align: right;
    gap: 2px;
    /* transform 和 transform-origin 由 JavaScript 设置 */
}

#display-app.display-3 #d-map .c-type-node .info-btm .name {
    /* C 型线路图站名：比默认略大，更接近实车效果 */
    font-size: 20px;
    font-weight: bold;
    color: #1a1a1a;
    line-height: 1.4;
    /* 不允许自动换行，保持整站名一条斜线展示 */
    white-space: nowrap;
    text-align: right;
    margin-bottom: 0;
    letter-spacing: 1px;
}

#display-app.display-3 #d-map .c-type-node .info-btm .en {
    font-size: 10px;
    color: #666;
    font-weight: bold;
    writing-mode: horizontal-tb;
    text-orientation: mixed;
    text-align: right;
    white-space: normal;
    word-break: normal;
    overflow-wrap: break-word;
    line-height: 1.1;
    min-width: 0;
    width: 100%;
    max-width: 220px;
    box-sizing: border-box;
}
/* C 型线路图：已过站/短交路等标记为 passed 时，站名压暗，效果对齐暂缓车站 */
#display-app.display-3 #d-map .c-type-node.passed .info-btm .name {
    color: #999;
    opacity: 0.7;
}

#display-app.display-3 #d-map .c-type-node.passed .info-btm .en {
    color: #ccc;
    opacity: 0.7;
}
/* 英文换行内层：table 固定宽度，子元素强制换行 */
#display-app.display-3 #d-map .c-type-node .c-type-en-inner {
    display: table !important;
    table-layout: fixed !important;
    width: 220px !important;
    max-width: 220px !important;
}
#display-app.display-3 #d-map .c-type-node .c-type-en-inner > * {
    white-space: normal !important;
    word-break: normal !important;
    overflow-wrap: anywhere !important;
}

#display-app.display-3 #d-map .c-type-node .info-top .x-tag {
    font-size: 10px;
    padding: 1px 4px;
    border-radius: 3px;
    margin: 0;
    writing-mode: horizontal-tb;
}
#display-app.display-3 #d-map .c-type-node .info-top .defer {
    writing-mode: horizontal-tb;
}

/* 换乘标签：取消溢出横向滚动（保持静止显示） */
#display-app.display-3 #d-map .c-type-node .info-top .c-xfer-scroll {
    display: flex;
    gap: 3px;
    animation: none !important;
    will-change: auto;
    transform: none !important;
}
@keyframes c-xfer-scroll {
    from { transform: translateX(0); }
    to   { transform: translateX(calc(-1 * var(--c-xfer-scroll-dist, 0px))); }
}

#display-app #arrival-screen .l-node {
    width: 160px;
}
/* 到达站 7 个站：上方标签（换乘等）稍大 */
#display-app #arrival-screen .l-node .info-top .x-tag,
#display-app #arrival-screen .l-node .info-top .defer {
    font-size: 14px;
    padding: 3px 8px;
    border-radius: 4px;
}
#display-app #arrival-screen .l-node .info-top .x-tag.suspended .sub {
    font-size: 11px;
    padding: 0 3px;
}
/* 到达站 7 个站：站名样式与 C 型一致 */
#display-app #arrival-screen .l-node .info-btm {
    writing-mode: horizontal-tb;
    margin: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    text-align: right;
    gap: 2px;
    width: 100%;
}
#display-app #arrival-screen .l-node .info-btm .name {
    font-size: 24px;
    font-weight: bold;
    color: #1a1a1a;
    line-height: 1.4;
    white-space: nowrap;
    text-align: right;
    margin-bottom: 0;
    letter-spacing: 1px;
}
#display-app #arrival-screen .l-node .info-btm .en {
    writing-mode: horizontal-tb;
    text-orientation: mixed;
    font-size: 14px;
    color: #666;
    font-weight: bold;
    text-align: right;
    white-space: normal;
    line-height: 1.1;
}
#display-app #arrival-screen .l-node.passed .info-btm .name {
    color: #999;
    opacity: 0.7;
}
#display-app #arrival-screen .l-node.passed .info-btm .en {
    color: #ccc;
    opacity: 0.7;
}
/* 到达站 7 站英文换行内层：与 C 型一致 */
#display-app #arrival-screen .l-node .info-btm .c-type-en-inner {
    display: table !important;
    table-layout: fixed !important;
    width: 220px !important;
    max-width: 220px !important;
}
#display-app #arrival-screen .l-node .info-btm .c-type-en-inner > * {
    white-space: normal !important;
    word-break: normal !important;
    overflow-wrap: anywhere !important;
}
#display-app .as-m-node {
    display: flex;
    flex-direction: column;
    align-items: center;
    position: relative;
    min-width: 100px;
}
#display-app .as-m-dot {
    width: 30px;
    height: 30px;
    background: #fff;
    border: 5px solid #005bac;
    border-radius: 50%;
    margin: 20px 0;
    z-index: 2;
    transition: 0.3s;
}
#display-app .as-m-node.past .as-m-dot {
    background: #ccc;
    border-color: #999;
}
#display-app .as-m-node.curr .as-m-dot {
    width: 50px;
    height: 50px;
    background: #fff;
    border: 5px solid #f39c12;
    box-shadow: 0 0 15px #f39c12;
    border-radius: 50%;
    display: flex;
    justify-content: center;
    align-items: center;
}
#display-app .as-m-node.curr .as-m-dot::after {
    content: "\f239";
    font-family: "Font Awesome 6 Free";
    font-weight: 900;
    color: #f39c12;
    font-size: 24px;
}
#display-app .as-m-name {
    font-size: 20px;
    font-weight: bold;
    color: #333;
    text-align: center;
}
#display-app .as-m-en {
    font-size: 12px;
    font-weight: bold;
    color: #999;
    text-align: center;
}
#display-app .as-m-node.past .as-m-name { color: #999; }
#display-app .as-xfer-row {
  position: absolute;
  top: -12px;
  display: flex;
  gap: 3px;
}
#display-app .as-xfer-badge {
    background: #f39c12;
    color: #fff;
    font-size: 10px;
    padding: 2px 6px;
    border-radius: 4px;
}
`;

function injectDisplayStyles() {
  const existing = document.getElementById('display-window-styles');
  if (existing) {
    try {
      existing.textContent = displayStyleSheet;
      return;
    } catch (e) {
      existing.remove();
    }
  }
  const style = document.createElement('style');
  style.id = 'display-window-styles';
  style.textContent = displayStyleSheet;
  document.head.appendChild(style);
}

function loadDisplay1WallpaperState() {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(DISPLAY1_WALLPAPER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const dataUrl = typeof parsed.dataUrl === 'string' ? parsed.dataUrl : '';
    const opacity = Number.isFinite(parsed.opacity) ? parsed.opacity : parseFloat(parsed.opacity);
    const normalizedOpacity = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 0.35;
    return { dataUrl, opacity: normalizedOpacity };
  } catch (e) {
    return null;
  }
}

function saveDisplay1WallpaperState(state) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DISPLAY1_WALLPAPER_KEY, JSON.stringify(state || {}));
  } catch (e) {
    // ignore (quota etc.)
  }
}

function applyDisplay1Wallpaper(root, state) {
  if (!root) return;
  const dataUrl = state && typeof state.dataUrl === 'string' ? state.dataUrl : '';
  const opacity = state && Number.isFinite(state.opacity) ? state.opacity : 0.35;

  if (dataUrl && dataUrl.trim()) {
    root.style.setProperty('--display1-wallpaper-url', `url("${dataUrl}")`);
    root.classList.add('display1-wallpaper-enabled');
  } else {
    root.style.setProperty('--display1-wallpaper-url', 'none');
    root.classList.remove('display1-wallpaper-enabled');
  }
  root.style.setProperty('--display1-wallpaper-opacity', String(Math.max(0, Math.min(1, opacity))));
}

// 自动检测首末站是否为暂缓车站，如果是则自动应用短交路逻辑
export function autoApplyShortTurnIfNeeded(appData) {
  if (!appData || !appData.stations || !appData.stations.length) return;
  const meta = appData.meta || {};
  const stations = appData.stations;
  const len = stations.length;
  
  // 如果已经手动设置了短交路（非自动生成的），则不自动应用
  // 检查是否有手动设置的标记（如果 autoShortTurn 为 false 或不存在，且 startIdx/termIdx 已设置，则认为是手动设置）
  const hasManualShortTurn = (meta.startIdx !== undefined && meta.startIdx !== -1) || 
                             (meta.termIdx !== undefined && meta.termIdx !== -1);
  const isAutoShortTurn = meta.autoShortTurn === true;
  
  // 如果已有手动设置的短交路且不是自动生成的，则不处理
  if (hasManualShortTurn && !isAutoShortTurn) return;
  
  // 检查首站和末站是否为暂缓车站
  const firstStation = stations[0];
  const lastStation = stations[len - 1];
  const firstIsSuspended = firstStation && firstStation.skip === true;
  const lastIsSuspended = lastStation && lastStation.skip === true;
  
  // 如果首站或末站是暂缓车站，自动应用短交路
  if (firstIsSuspended || lastIsSuspended) {
    // 找到第一个非暂缓站点作为起点
    let autoStartIdx = 0;
    for (let i = 0; i < len; i++) {
      if (!stations[i].skip) {
        autoStartIdx = i;
        break;
      }
    }
    
    // 找到最后一个非暂缓站点作为终点
    let autoTermIdx = len - 1;
    for (let i = len - 1; i >= 0; i--) {
      if (!stations[i].skip) {
        autoTermIdx = i;
        break;
      }
    }
    
    // 只有当找到的有效站点与首末站不同时，才设置短交路
    if (autoStartIdx > 0 || autoTermIdx < len - 1) {
      meta.startIdx = autoStartIdx;
      meta.termIdx = autoTermIdx;
      meta.autoShortTurn = true; // 标记为自动生成的短交路
    }
  } else {
    // 如果首末站都不是暂缓车站，且当前是自动生成的短交路，则清除
    if (isAutoShortTurn) {
      meta.startIdx = -1;
      meta.termIdx = -1;
      meta.autoShortTurn = false;
    }
  }
}

function getNextValidSt(currentIdx, step, appData) {
  if (!appData) return currentIdx;
  const stations = appData.stations || [];
  const len = stations.length;
  if (!len) return currentIdx;
  const dir = step > 0 ? 1 : -1;
  let nextIdx = currentIdx;
  const meta = appData.meta || {};
  const sIdx = (meta.startIdx !== undefined && meta.startIdx !== -1) ? parseInt(meta.startIdx) : 0;
  const eIdx = (meta.termIdx !== undefined && meta.termIdx !== -1) ? parseInt(meta.termIdx) : len - 1;
  const minIdx = Math.min(sIdx, eIdx);
  const maxIdx = Math.max(sIdx, eIdx);
  const hasShortTurn = (meta.startIdx !== undefined && meta.startIdx !== -1) || (meta.termIdx !== undefined && meta.termIdx !== -1);
  for (let i = 0; i < len; i++) {
    nextIdx += dir;
    if (meta.mode === 'loop') {
      // 环线 + 短交路：与直线一致，不绕环，限制在运营区内，避免“上一站/下一站”卡出运营区域
      if (hasShortTurn) {
        if (nextIdx > maxIdx) nextIdx = maxIdx;
        if (nextIdx < minIdx) nextIdx = minIdx;
      } else {
        if (nextIdx >= len) nextIdx = 0;
        if (nextIdx < 0) nextIdx = len - 1;
      }
    } else {
      if (nextIdx > maxIdx) return maxIdx;
      if (nextIdx < minIdx) return minIdx;
    }
    const candidate = stations[nextIdx];
    if (!candidate) continue;
    
    // 遵守站台 dock 限制：仅方向匹配才允许上下客；缺省或 both 则放行
    const dirType = appData && appData.meta ? appData.meta.dirType : null;
    if (candidate.dock && candidate.dock !== 'both') {
      if (candidate.dock === 'up' && !(dirType === 'up' || dirType === 'outer')) {
        continue;
      }
      if (candidate.dock === 'down' && !(dirType === 'down' || dirType === 'inner')) {
        continue;
      }
    }
    
    // 如果站点被跳过（暂缓或运营模式），跳过该站点
    if (isSkippedByService(candidate, nextIdx, len, appData.meta)) {
      continue;
    }
    
    // 站点未被跳过，可以停靠
    return nextIdx;
  }
  return nextIdx;
}

function isStopAllowedAtIndex(idx, appData) {
  if (!appData) return false;
  const stations = appData.stations || [];
  const len = stations.length;
  const st = stations[idx];
  if (!st) return false;
  // 暂缓 / 运营模式跳过
  if (isSkippedByService(st, idx, len, appData.meta)) return false;
  // 站台上下行限制：方向不匹配视为不可停靠
  const dirType = appData && appData.meta ? appData.meta.dirType : null;
  if (st.dock && st.dock !== 'both') {
    if (st.dock === 'up' && !(dirType === 'up' || dirType === 'outer')) return false;
    if (st.dock === 'down' && !(dirType === 'down' || dirType === 'inner')) return false;
  }
  return true;
}

// 显示端容错：当 rt.idx 指向暂缓/不可停靠站时，选择一个“可停靠”的站用于渲染（不改动主控端状态）
function getEffectiveStopIdxForDisplay(currentIdx, appData) {
  const stations = (appData && Array.isArray(appData.stations)) ? appData.stations : [];
  const len = stations.length;
  if (!len) return currentIdx;
  let idx = Number.isFinite(currentIdx) ? currentIdx : parseInt(currentIdx);
  if (!Number.isFinite(idx)) idx = 0;
  idx = Math.max(0, Math.min(len - 1, idx));

  if (isStopAllowedAtIndex(idx, appData)) return idx;

  const meta = appData.meta || {};
  const preferStep = (meta.dirType === 'up' || meta.dirType === 'outer') ? 1 : -1;

  // 优先按行车方向找下一可停靠站；若到边界则反向找
  let cand = getNextValidSt(idx, preferStep, appData);
  if (cand !== idx && isStopAllowedAtIndex(cand, appData)) return cand;
  cand = getNextValidSt(idx, -preferStep, appData);
  if (cand !== idx && isStopAllowedAtIndex(cand, appData)) return cand;

  // 极端兜底：整条线扫描一个可停靠站
  for (let i = 0; i < len; i++) {
    if (isStopAllowedAtIndex(i, appData)) return i;
  }
  return idx;
}

function mkNode(st, i, mode, appData, rtState) {
  const node = document.createElement('div');
  node.className = mode === 'loop' ? 'node' : 'l-node';
  let isPassed = false;
  let isCurr = false;
  const state = rtState.state;
  const dir = appData.meta ? appData.meta.dirType : null;
  const devFlags = getDisplay3RuntimeFlags();
  if (mode === 'loop') {
    if (i === rtState.idx) {
      if (state === 0) isCurr = true;
      else isPassed = true;
    }
  } else {
    if (dir === 'up' || dir === 'outer') {
      if (i < rtState.idx) isPassed = true;
      else if (i === rtState.idx && state === 1) isPassed = true;
    } else {
      if (i > rtState.idx) isPassed = true;
      else if (i === rtState.idx && state === 1) isPassed = true;
    }
    if (i === rtState.idx && state === 0) isCurr = true;
  }
  if (isPassed) node.classList.add('passed');
  if (isCurr) node.classList.add('curr');
  const hasStartIdx = appData && appData.meta && appData.meta.startIdx !== undefined && appData.meta.startIdx !== -1;
  const hasTermIdx = appData && appData.meta && appData.meta.termIdx !== undefined && appData.meta.termIdx !== -1;
  const shortTurnEnabled = (() => {
    if (!hasStartIdx || !hasTermIdx || !appData || !Array.isArray(appData.stations)) return false;
    const total = appData.stations.length;
    if (total <= 0) return false;
    const sIdx = Number(appData.meta.startIdx);
    const eIdx = Number(appData.meta.termIdx);
    if (!Number.isInteger(sIdx) || !Number.isInteger(eIdx)) return false;
    if (sIdx < 0 || eIdx < 0 || sIdx >= total || eIdx >= total) return false;
    // 仅当运营区间小于全线时才认定为短交路（首末站全程不算短交路）
    return (Math.abs(eIdx - sIdx) + 1) < total;
  })();
  let xferHTML = '';
  if (st.xfer) {
    st.xfer.forEach((x) => {
      const label = shortenLineNameForTag(x.line);
      if (x.suspended) {
        // 暂缓相关：开关关闭时完全不显示该标签
        if (devFlags.showSuspended) {
          xferHTML += `<span class="x-tag suspended" style="background:#ccc; color:#666; border:1px solid #999;">${label}<span class="sub">暂缓</span></span>`;
        }
      } else if (x.exitTransfer) {
        // 出站换乘：支持在下一站页面显示“出站”子标签
        if (devFlags.showExitTransfer) {
          xferHTML += `<span class="x-tag exit-transfer" style="background:${x.color}; display:inline-flex; align-items:center; gap:2px;">${label}<span class="sub" style="font-size:8px; background:rgba(0,0,0,0.4); color:#fff; padding:0 2px; border-radius:2px; margin-left:2px; font-weight:bold;">出站</span></span>`;
        } else {
          xferHTML += `<span class="x-tag" style="background:${x.color}">${label}</span>`;
        }
      } else {
        xferHTML += `<span class="x-tag" style="background:${x.color}">${label}</span>`;
      }
    });
  }
  // 以下站名压暗 / 暂缓标签 / 仅上行仅下行 / 大站停靠逻辑，与显示器1 保持一致
  let nameStyle = '';
  let deferTag = '';
  let dockTag = '';
  let expressStopTag = '';
  let dotStyle = '';
  const limitedDock = st.dock && st.dock !== 'both';
  const isDirMatch =
    (st.dock === 'up' && (dir === 'up' || dir === 'outer')) ||
    (st.dock === 'down' && (dir === 'down' || dir === 'inner')) ||
    (!st.dock || st.dock === 'both');
  const skipByMode = isSkippedByService(st, i, (appData.stations || []).length, appData.meta);
  const serviceMode = (appData.meta && appData.meta.serviceMode) ? appData.meta.serviceMode : 'normal';
  // 站点本身被标记为暂缓（st.skip）时，无论什么模式都显示"暂缓"标签
  // 因运营模式被跳过（skipByMode）时，只有普通模式才显示"暂缓"标签
  const shouldShowDeferTag = !shortTurnEnabled && (st.skip || (skipByMode && serviceMode === 'normal'));
  if (st.skip || skipByMode) {
    nameStyle = 'color:#999; opacity:0.7;';
    // 站点本身被标记为暂缓时，无论什么模式都显示暂缓标签
    if (st.skip) {
      deferTag = '<span class="defer">暂缓</span>';
    } else if (shouldShowDeferTag) {
      deferTag = '<span class="defer">暂缓</span>';
    }
  }
  if (limitedDock) {
    const txt = st.dock === 'up' ? '仅上行' : (st.dock === 'down' ? '仅下行' : '');
    if (!isDirMatch) {
      if (!nameStyle) nameStyle = 'color:#999; opacity:0.7;';
      // 圆点保持与暂缓站一致的默认样式，仅文字压暗
    }
    if (txt) dockTag = `<span class="x-tag" style="background:${isDirMatch ? '#1e90ff' : '#444'}; padding:2px 5px; font-size:11px; border-radius:3px; color:#fff;">${txt}</span>`;
  }
  // 大站停靠标签：常驻显示，只要站点设置了expressStop就显示
  if (st.expressStop !== false) {
    expressStopTag = `<span class="x-tag" style="background:#ffa502; padding:2px 5px; font-size:11px; border-radius:3px; color:#fff;">大站停靠</span>`;
  }
  
  // 计算标签数量：换乘站、暂缓、进上下行停靠、大站停靠
  if (mode === 'loop') {
    const parsedName = parseColorMarkup(st.name);
    const parsedEn = parseColorMarkup(st.en);
    // 环线模式：换乘标签与直线模式一致（样式、布局统一）
    const fontSize = 12;
    const padding = '2px 6px';
    const borderRadius = 3;
    let xferHTMLFormatted = '';
    if (st.xfer && st.xfer.length > 0) {
      const xferTags = [];
      st.xfer.forEach((x) => {
        const label = shortenLineNameForTag(x.line);
        let tagHTML = '';
        if (x.suspended) {
          if (devFlags.showSuspended) {
            const subFontSize = Math.max(7, fontSize - 2);
            tagHTML = `<span class="x-tag suspended" style="background:#f0f0f0 !important; color:#999 !important; border:1px solid #ccc; font-size:${fontSize}px; padding:${padding}; border-radius:${borderRadius}px; display:inline-flex; align-items:center; gap:2px; box-shadow:none; writing-mode:horizontal-tb; direction:ltr;">${label}<span class="sub" style="font-size:${subFontSize}px; background:#999; color:#fff; padding:0 2px; border-radius:2px; margin-left:2px; writing-mode:horizontal-tb; direction:ltr;">暂缓</span></span>`;
          }
        } else if (x.exitTransfer) {
          if (devFlags.showExitTransfer) {
            const subFontSize = Math.max(7, fontSize - 2);
            tagHTML = `<span class="x-tag exit-transfer" style="background:${x.color}; color:${x.textColor || '#fff'}; font-size:${fontSize}px; padding:${padding}; border-radius:${borderRadius}px; display:flex; align-items:center; gap:2px; box-shadow:2px 3px 6px rgba(0,0,0,0.35) !important;">${label}<span class="sub" style="font-size:${subFontSize}px; background:rgba(0,0,0,0.4); color:#fff; padding:0 2px; border-radius:2px; margin-left:2px; font-weight:bold;">出站</span></span>`;
          } else {
            tagHTML = `<span class="x-tag" style="background:${x.color}; color:#fff; font-size:${fontSize}px; padding:${padding}; border-radius:${borderRadius}px; font-weight:bold; white-space:nowrap; box-shadow:2px 3px 6px rgba(0,0,0,0.35);">${label}</span>`;
          }
        } else {
          tagHTML = `<span class="x-tag" style="background:${x.color}; color:#fff; font-size:${fontSize}px; padding:${padding}; border-radius:${borderRadius}px; font-weight:bold; white-space:nowrap; box-shadow:2px 3px 6px rgba(0,0,0,0.35);">${label}</span>`;
        }
        if (tagHTML) {
          xferTags.push(tagHTML);
        }
      });
      // 与 C 型一致：标签直接平铺，不包一层 div，便于 x-box 横排
      if (xferTags.length > 0) {
        xferHTMLFormatted = xferTags.join('');
      }
    }
    // 默认顺序：名字在前，换乘标签在后（在drawRing中会根据上下半环调整）
    const dotArrowHTML = buildTransferDotArrowHTML(st, appData, i);
    node.innerHTML = `<div class="dot"${dotStyle}>${dotArrowHTML}</div><div class="n-txt"><div style="${nameStyle}">${parsedName}</div><div class="en">${parsedEn}</div>${deferTag}${dockTag}${expressStopTag}<div class="x-box">${xferHTMLFormatted}</div></div>`;
  } else {
    // 线性模式：标签每个单独一行（一栏）
    // 首先收集所有标签的文本信息，用于计算动态样式
    const tagInfos = [];
    
    // 收集换乘标签信息（标签只显示简称：2号线→2，济阳线→济阳）
    if (st.xfer && st.xfer.length > 0) {
      st.xfer.forEach((x) => {
        const label = shortenLineNameForTag(x.line);
        if (x.suspended) {
          if (devFlags.showSuspended) {
            tagInfos.push({ text: label, type: 'xfer-suspended', bgColor: '#ccc', textColor: '#666', hasSub: true });
          }
        } else if (x.exitTransfer) {
          if (devFlags.showExitTransfer) {
            tagInfos.push({ text: label, type: 'xfer-exit', bgColor: x.color, textColor: '#fff', hasSub: true, subText: '出站' });
          } else {
            tagInfos.push({ text: label, type: 'xfer', bgColor: x.color, textColor: '#fff', hasSub: false });
          }
        } else {
          tagInfos.push({ text: label, type: 'xfer', bgColor: x.color, textColor: '#fff', hasSub: false });
        }
      });
    }
    
    // 收集进上下行停靠标签信息
    if (limitedDock) {
      const txt = st.dock === 'up' ? '仅上行' : (st.dock === 'down' ? '仅下行' : '');
      if (txt) {
        tagInfos.push({ text: txt, type: 'dock', bgColor: isDirMatch ? '#1e90ff' : '#444', textColor: '#fff', hasSub: false });
      }
    }
    
    // 收集大站停靠标签信息
    if (st.expressStop !== false && devFlags.showExpressStop) {
      tagInfos.push({ text: '大站停靠', type: 'express', bgColor: '#ffa502', textColor: '#fff', hasSub: false });
    }
    
    // 收集暂缓标签信息
    if (deferTag && devFlags.showSuspended) {
      tagInfos.push({ text: '暂缓', type: 'defer', bgColor: '#95a5a6', textColor: '#fff', hasSub: false });
    }
    
    // 固定样式设置
    const fontSize = 12;
    const padding = '2px 6px';
    const borderRadius = 3;
    const maxLengthPerRow = 4; // 超过4个字单独一行
    
    // 生成标签HTML和字数信息
    const tags = [];
    tagInfos.forEach(info => {
      // 计算标签字数（暂缓/出站标签如果有子标签，需要加上子文本字数）
      let textLength = info.text.length;
      if ((info.type === 'xfer-suspended' || info.type === 'xfer-exit') && info.hasSub) {
        textLength += 2; // 加上"暂缓"或"出站"2个字
      }
      
      let tagHTML = '';
      if (info.type === 'xfer-suspended' && info.hasSub) {
        // 暂缓的换乘标签
        const subFontSize = Math.max(7, fontSize - 2);
        tagHTML = `<span class="x-tag suspended" style="background:${info.bgColor}; color:${info.textColor}; border:1px solid #999; font-size:${fontSize}px; padding:${padding}; border-radius:${borderRadius}px; display:flex; align-items:center; gap:2px; box-shadow:2px 3px 6px rgba(0,0,0,0.35) !important;">${info.text}<span class="sub" style="font-size:${subFontSize}px; background:#999; color:#fff; padding:0 2px; border-radius:2px; margin-left:2px;">暂缓</span></span>`;
      } else if (info.type === 'xfer-exit' && info.hasSub) {
        // 出站换乘标签
        const subFontSize = Math.max(7, fontSize - 2);
        tagHTML = `<span class="x-tag exit-transfer" style="background:${info.bgColor}; color:${info.textColor}; font-size:${fontSize}px; padding:${padding}; border-radius:${borderRadius}px; display:flex; align-items:center; gap:2px; box-shadow:2px 3px 6px rgba(0,0,0,0.35) !important;">${info.text}<span class="sub" style="font-size:${subFontSize}px; background:rgba(0,0,0,0.4); color:#fff; padding:0 2px; border-radius:2px; margin-left:2px; font-weight:bold;">${info.subText || '出站'}</span></span>`;
      } else if (info.type === 'defer') {
        // 暂缓标签
        tagHTML = `<span class="defer" style="font-size:${fontSize}px; padding:${padding}; border-radius:${borderRadius}px; background:${info.bgColor}; color:${info.textColor}; font-weight:bold; white-space:nowrap; box-shadow:2px 3px 6px rgba(0,0,0,0.35);">${info.text}</span>`;
      } else {
        // 其他标签
        tagHTML = `<span class="x-tag" style="background:${info.bgColor}; color:${info.textColor}; font-size:${fontSize}px; padding:${padding}; border-radius:${borderRadius}px; font-weight:bold; white-space:nowrap; box-shadow:2px 3px 6px rgba(0,0,0,0.35);">${info.text}</span>`;
      }
      
      tags.push({ html: tagHTML, length: textLength });
    });
    
    // 每个标签单独一行（一栏）
    let tagsContent = '';
    if (tags.length > 0) {
      const rows = [];
      tags.forEach(tag => {
        // 允许标签的阴影完整显示，不再裁切
        rows.push(`<div style="display:flex; gap:3px; justify-content:center; width:100%; max-width:84px; overflow:visible;">${tag.html}</div>`);
      });
      tagsContent = rows.join('');
    }
    
    const parsedName = parseColorMarkup(st.name);
    const parsedEn = parseColorMarkup(st.en);
    const dotArrowHTML = buildTransferDotArrowHTML(st, appData, i);
    node.innerHTML = `
      <div class="info-top">${tagsContent}</div>
      <div class="dot"${dotStyle}>${dotArrowHTML}</div>
      <div class="info-btm">
        <div class="name" style="${nameStyle}">${parsedName}</div>
        <div class="en">${parsedEn}</div>
      </div>
    `;
  }
  return node;
}

// 直线模式：下一站页面英文站名换行逻辑（竖排，但换行由 JS 控制）
// 仅在 #d-map 中使用，避免浏览器自动根据宽度随意断行
// 要求：与 C 型布局/到达页使用同一套“按字符数+单词”拆行算法
function applyLinearEnglishWrap(node) {
  if (!node) return;
  const infoBtm = node.querySelector('.info-btm');
  if (!infoBtm) return;
  const enEl = infoBtm.querySelector('.en');
  if (!enEl) return;

  // 直接基于当前 HTML 内容做拆分（已包含颜色标记等）
  const rawHtml = (enEl.innerHTML || '').replace(/\u00A0/g, ' ');
  const plain = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain) return;

  // 按单词拆分，控制每行大致字符数，生成显式 <br>
  // 核心逻辑与 C 型布局/到达页英文换行一致：maxCharsPerLine = 24
  const words = plain.split(' ');
  const maxCharsPerLine = 40;
  const lines = [];
  let line = '';

  for (const w of words) {
    const next = line ? line + ' ' + w : w;
    if (next.length <= maxCharsPerLine) {
      line = next;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);

  // 用显式 <br> 替换原内容，让竖排下的英文按我们给的行切分
  enEl.innerHTML = lines.length ? lines.join('<br>') : rawHtml;
}

// 环线模式：下一站页面英文换行逻辑（与 C 型一致）
function applyLoopEnglishWrapLikeCType(node) {
  if (!node) return;
  const label = node.querySelector('.n-txt');
  if (!label) return;
  const enEl = label.querySelector('.en');
  if (!enEl) return;

  const rawHtml = (enEl.innerHTML || '').replace(/\u00A0/g, ' ');
  const plain = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain) return;

  const words = plain.split(' ');
  const maxCharsPerLine = 24;
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? line + ' ' + w : w;
    if (next.length <= maxCharsPerLine) {
      line = next;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);

  enEl.style.display = 'block';
  enEl.style.whiteSpace = 'normal';
  enEl.style.wordBreak = 'normal';
  enEl.style.overflowWrap = 'anywhere';
  enEl.innerHTML = lines.length ? lines.join('<br>') : rawHtml;
}

// 直线模式：通过 JS 精确控制站名块相对圆点的垂直位置
// 目标：中文和英文的第一个字都在同一高度，都在圆点下方
function applyLinearNamePositionForBox(box, options = {}) {
  if (!box || !box.querySelectorAll) return;
  const gap = Number.isFinite(options.gap) ? options.gap : 4;
  // 用 rAF 确保节点已经完成布局，可以正确拿到尺寸
  requestAnimationFrame(() => {
    const nodes = box.querySelectorAll('.l-node');
    nodes.forEach((node) => {
      const infoBtm = node.querySelector('.info-btm');
      const dot = node.querySelector('.dot');
      const nameEl = infoBtm && infoBtm.querySelector ? infoBtm.querySelector('.name') : null;
      const enEl = infoBtm && infoBtm.querySelector ? infoBtm.querySelector('.en') : null;
      if (!infoBtm || !dot || !nameEl) return;

      // 用 offset 系列（布局坐标，不受父级 transform 缩放影响）计算，
      // 避免整图缩放后 getBoundingClientRect 的缩放值被直接写进 CSS top，导致站名上移压到线路。
      const infoWidth = infoBtm.offsetWidth;
      const dotOffsetTop = dot.offsetTop;
      const dotOffsetHeight = dot.offsetHeight;
      const dotCenterXInNode = dot.offsetLeft + dot.offsetWidth / 2;

      // 期望：中文和英文的第一个字都在圆点下方一个固定 gap（同一高度）
      const desiredTopInNode = dotOffsetTop + dotOffsetHeight + gap;
      const desiredLeftInNode = dotCenterXInNode - (infoWidth / 2);

      // 直接设置 infoBtm 的顶部位置，确保 name 和 en 的顶部都在同一高度
      // 因为 infoBtm 是 flex column，justify-content: flex-start，所以 name 和 en 都会从顶部开始
      infoBtm.style.top = `${desiredTopInNode}px`;
      infoBtm.style.left = `${desiredLeftInNode}px`;
      infoBtm.style.transform = 'none';
    });
  });
}

// 检测运行环境
function detectEnvironment() {
  try {
    // 检测 Electron 环境 - 多种方式检测
    if (typeof window !== 'undefined') {
      // 方式1: 检查 window.process
      if (window.process && window.process.type) {
        return 'Electron';
      }
      // 方式2: 检查 window.electronAPI (如果有 preload 脚本暴露)
      if (window.electronAPI) {
        return 'Electron';
      }
      // 方式3: 检查 window.require (Electron 中可能可用)
      if (typeof window.require === 'function') {
        try {
          const { app } = window.require('electron');
          if (app) return 'Electron';
        } catch (e) {
          // require 存在但无法加载 electron，可能是 Node.js 环境但不是 Electron
        }
      }
      // 方式4: 检测用户代理
      if (typeof navigator !== 'undefined' && navigator.userAgent) {
        const ua = navigator.userAgent.toLowerCase();
        if (ua.includes('electron')) {
          return 'Electron';
        }
      }
    }
    return 'Browser';
  } catch (e) {
    return 'Browser';
  }
}

// 获取版本号（异步）
async function getAppVersion() {
  try {
    // 优先使用 Electron API 获取版本号
    if (typeof window !== 'undefined' && window.electronAPI && window.electronAPI.getAppVersion) {
      try {
        const result = await window.electronAPI.getAppVersion();
        if (result && result.ok && result.version) {
          return result.version;
        }
      } catch (e) {
        console.warn('Failed to get app version from Electron API:', e);
      }
    }
    // 尝试从 window 对象获取版本号（如果 Electron 提供了的话）
    if (typeof window !== 'undefined' && window.APP_VERSION) {
      return window.APP_VERSION;
    }
    // 尝试从 package.json 或者 meta 标签获取
    if (typeof document !== 'undefined') {
      const metaVersion = document.querySelector('meta[name="app-version"]');
      if (metaVersion) {
        return metaVersion.content;
      }
    }
    // 默认版本号（降级方案）
    return '1.3.9';
  } catch (e) {
    console.warn('Failed to get app version:', e);
    return '1.3.9';
  }
}

// 获取操作系统版本（异步）
async function getOSVersion() {
  try {
    // 优先使用 Electron API 获取操作系统版本
    if (typeof window !== 'undefined' && window.electronAPI && window.electronAPI.getOSVersion) {
      try {
        const result = await window.electronAPI.getOSVersion();
        if (result && result.ok && result.osVersion) {
          return result.osVersion;
        }
      } catch (e) {
        console.warn('Failed to get OS version from Electron API:', e);
      }
    }
    // 降级方案：使用 navigator.userAgent 或 navigator.platform
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      const platform = navigator.platform || '';
      if (platform) {
        return platform;
      }
    }
    return 'Unknown';
  } catch (e) {
    console.warn('Failed to get OS version:', e);
    return 'Unknown';
  }
}

// 创建警告提示
function createWarningMessage(root) {
  const warning = document.createElement('div');
  warning.id = 'display-warning';
  warning.innerHTML = `
    <div class="warning-icon">⚠️</div>
    <div class="warning-text">软件UI显示异常，请重启软件</div>
  `;
  
  const container = root || document.body;
  if (container) {
    container.appendChild(warning);
  }
  
  return warning;
}

// 创建状态栏（无边框窗口的拖动条）
// 标记与样式已抽到 displays/shared/components/createTitleBar.js，
// 与 Vue 版 DisplayTitleBar.vue 共用同一份 CSS；新显示端直接复用组件即可，不再复制这段 DOM。
function createStatusBar(root, options) {
  return createDisplayTitleBar(root, {
    id: 'display-statusbar',
    title: 'Metro PIDS',
    variant: 'plain',
    height: 35,
    ...(options || {})
  });
}

// 创建水印
function createWatermark(root) {
  const watermark = document.createElement('div');
  watermark.id = 'watermark';
  
  const env = detectEnvironment();
  
  // 获取物理分辨率
  // window.screen.width 返回的是逻辑像素（受缩放影响），需要乘以 devicePixelRatio 得到物理分辨率
  const logicalWidth = window.screen.width || window.innerWidth;
  const logicalHeight = window.screen.height || window.innerHeight;
  const scaleFactor = window.devicePixelRatio || 1.0;
  const physicalWidth = Math.round(logicalWidth * scaleFactor);
  const physicalHeight = Math.round(logicalHeight * scaleFactor);
  const resolution = `${physicalWidth} × ${physicalHeight}`;
  
  // 获取缩放比例
  const scalePercent = Math.round(scaleFactor * 100);
  
  // 创建信息行
  const infoRow = document.createElement('div');
  infoRow.style.display = 'flex';
  infoRow.style.flexDirection = 'row';
  infoRow.style.gap = '12px';
  infoRow.style.alignItems = 'center';
  infoRow.innerHTML = `
    <div>环境: ${env === 'Electron' ? 'Electron' : '浏览器'}</div>
    <div>版本: v--</div>
    <div>系统: --</div>
    <div>分辨率: ${resolution}</div>
    <div>缩放: ${scalePercent}%</div>
  `;
  
  // 如果根元素存在，添加到根元素，否则添加到 body
  const container = root || document.body;
  if (container) {
    container.appendChild(watermark);
  }
  
  // 将infoRow存储到watermark上，稍后添加（在换乘检测提示之后）
  watermark._infoRow = infoRow;
  
  // 异步获取版本号并更新
  Promise.all([
    getAppVersion(),
    getOSVersion()
  ]).then(([version, osVersion]) => {
    const infoRow = watermark._infoRow || watermark.querySelector('div:last-child');
    if (infoRow) {
      const versionDiv = infoRow.querySelector('div:nth-child(2)');
      const osDiv = infoRow.querySelector('div:nth-child(3)');
      if (versionDiv) {
        versionDiv.textContent = `版本: v${version}`;
      }
      if (osDiv) {
        osDiv.textContent = `系统: ${osVersion}`;
      }
    }
  }).catch(err => {
    console.warn('Failed to update watermark version/OS:', err);
  });
  
  return watermark;
}

// 检测换乘线路和站点暂未开通出站换乘
function checkExitTransferStatus(appData) {
  if (!appData || !appData.stations || !appData.stations.length) {
    return {
      suspendedLines: [],
      exitTransferLines: [],
      suspendedStations: []
    };
  }
  
  const suspendedLines = new Set();
  const exitTransferLines = new Set();
  const suspendedStations = [];
  const stations = appData.stations;
  
  stations.forEach((st, idx) => {
    // 检查站点是否暂缓开通
    if (st.skip) {
      suspendedStations.push({
        stationName: st.name || `站点${idx + 1}`,
        stationIdx: idx
      });
    }
    
    // 检查换乘线路
    if (st.xfer && st.xfer.length > 0) {
      st.xfer.forEach((xfer) => {
        const lineName = xfer.line || '未知线路';
        if (xfer.suspended) {
          // 暂缓开通的线路
          suspendedLines.add(lineName);
        } else if (xfer.exitTransfer) {
          // 出站换乘的线路
          exitTransferLines.add(lineName);
        }
      });
    }
  });
  
  return {
    suspendedLines: Array.from(suspendedLines),
    exitTransferLines: Array.from(exitTransferLines),
    suspendedStations: suspendedStations
  };
}

// 创建换乘检测提示
function createXferCheck(watermarkElement) {
  const xferCheck = document.createElement('div');
  xferCheck.id = 'xfer-check';
  xferCheck.className = 'hidden';
  
  // 添加到水印元素中，让它们显示在一起
  if (watermarkElement) {
    watermarkElement.appendChild(xferCheck);
  }
  
  return xferCheck;
}

// 更新换乘检测显示
function updateXferCheck(xferCheckElement, appData, rtState) {
  if (!xferCheckElement) return;

  const devFlags = getDisplay3RuntimeFlags();

  // 开关：可关闭右上角⚠换乘检测提示
  if (!devFlags.showXferCheck) {
    xferCheckElement.classList.add('hidden');
    return;
  }
  
  const issues = checkExitTransferStatus(appData);
  
  const parts = [];
  
  // 暂缓开通的线路
  if (issues.suspendedLines.length > 0 && devFlags.showSuspended) {
    parts.push(`${issues.suspendedLines.join('、')}暂缓开通`);
  }
  
  // 出站换乘的线路
  if (issues.exitTransferLines.length > 0 && devFlags.showExitTransfer) {
    parts.push(`${issues.exitTransferLines.join('、')}出站换乘`);
  }
  
  // 暂缓开通的站点
  if (issues.suspendedStations.length > 0 && devFlags.showSuspended) {
    // 按站序索引排序
    const sorted = [...issues.suspendedStations].sort((a, b) => a.stationIdx - b.stationIdx);
    const ranges = [];
    let rangeStart = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
      const curr = sorted[i];
      // 连续站点：索引相邻
      if (curr.stationIdx === prev.stationIdx + 1) {
        prev = curr;
        continue;
      }
      // 结束当前区间
      ranges.push({ start: rangeStart, end: prev });
      rangeStart = curr;
      prev = curr;
    }
    // 推入最后一个区间
    ranges.push({ start: rangeStart, end: prev });

    const rangeTexts = ranges.map(r => {
      if (!r.start || !r.end) return '';
      if (r.start.stationIdx === r.end.stationIdx) {
        // 单独一个站：直接显示站名
        return r.start.stationName;
      }
      // 连续区间：A站—D站
      return `${r.start.stationName}—${r.end.stationName}`;
    }).filter(Boolean);

    if (rangeTexts.length > 0) {
      parts.push(`${rangeTexts.join('、')}暂缓开通`);
    }
  }
  
  if (parts.length === 0) {
    xferCheckElement.classList.add('hidden');
    return;
  }
  
  xferCheckElement.classList.remove('hidden');
  
  const content = parts.join('。');
  xferCheckElement.innerHTML = `<span class="warning-icon">⚠</span><span class="xfer-check-content">${content}</span>`;
}

export function initDisplayWindow(rootElement) {
  const root = rootElement || document.getElementById('display-app');
  if (!root) return () => {};

  let display1WallpaperState = null;
  if (typeof window !== 'undefined') {
    // 恢复显示器1 的虚拟定位偏好（缺省居中）
    restoreDisplay1VirtualPositionPreference();
  }
  try {
    const pathname = window.location && window.location.pathname ? window.location.pathname : '';
    // display.html?displayId=display-1 与旧的 /display-1/ 路径等价，保证 .display-1 样式类不丢
    const displayIdParam = new URLSearchParams(window.location.search || '').get('displayId');
    if ((typeof pathname === 'string' && pathname.includes('/display-1/')) || displayIdParam === 'display-1') {
      root.classList.add('display-1');
    }
  } catch (e) {
    // ignore
  }

  // 布局模式：直线(linear) 或 C型(c-type)，可由 URL 参数 ?layout= 指定，也可通过状态栏按钮切换
  let layoutMode = 'linear';
  try {
    const urlParams = typeof window !== 'undefined' && window.location && window.location.search
      ? new URLSearchParams(window.location.search) : null;
    const layoutParam = urlParams && urlParams.get('layout');
    if (layoutParam === 'c-type' || layoutParam === 'ctype') {
      layoutMode = 'c-type';
    } else if (layoutParam === 'linear') {
      layoutMode = 'linear';
    } else {
      // 按路径区分：display-1 默认直线，display-3 默认 C 型
      // display.html?displayId=xxx 场景下路径是 /display.html，改用 displayId 参数判断
      const pathname = window.location && window.location.pathname ? window.location.pathname : '';
      const displayIdParam = urlParams && urlParams.get('displayId');
      if ((typeof pathname === 'string' && pathname.includes('/display-3/')) || displayIdParam === 'display-3') {
        layoutMode = 'c-type';
      } else if ((typeof pathname === 'string' && pathname.includes('/display-1/')) || displayIdParam === 'display-1') {
        layoutMode = 'linear';
      }
    }
    if (layoutMode === 'c-type') {
      root.classList.add('display-3');
      console.log('[DisplayWindowLogic] 布局: C型 (可由状态栏按钮切换为直线)');
    } else {
      root.classList.remove('display-3');
      console.log('[DisplayWindowLogic] 布局: 直线 (可由状态栏按钮切换为C型)');
    }
  } catch (e) {
    // 忽略解析失败
  }
  const isCTypeLayout = () => layoutMode === 'c-type';
  const setLayoutModeAndRedraw = (mode, redraw) => {
    if (mode !== 'linear' && mode !== 'c-type') return;
    layoutMode = mode;
    if (layoutMode === 'c-type') {
      root.classList.add('display-3');
    } else {
      root.classList.remove('display-3');
    }
    if (typeof redraw === 'function') redraw();
  };

  injectDisplayStyles();
  
  // 状态栏在 renderDisp 定义之后创建，以便传入布局切换回调
  
  // 创建水印
  const watermarkElement = createWatermark(root);
  
  // 创建换乘检测提示（添加到水印中，会显示在上面）
  const xferCheckElement = createXferCheck(watermarkElement);
  
  // 将信息行添加到水印中（显示在换乘检测提示下面）
  if (watermarkElement._infoRow) {
    watermarkElement.appendChild(watermarkElement._infoRow);
    delete watermarkElement._infoRow;
  }
  
  // 创建警告提示
  const warningElement = createWarningMessage(root);
  
  // 存储初始分辨率和缩放比例
  let initialScreenWidth = window.screen.width;
  let initialScreenHeight = window.screen.height;
  let initialDevicePixelRatio = window.devicePixelRatio || 1.0;
  
  // 检查并显示警告的函数
  const checkAndShowWarning = () => {
    const currentScreenWidth = window.screen.width;
    const currentScreenHeight = window.screen.height;
    const currentDevicePixelRatio = window.devicePixelRatio || 1.0;
    
    // 检查分辨率是否变化
    const resolutionChanged = (currentScreenWidth !== initialScreenWidth || currentScreenHeight !== initialScreenHeight);
    
    // 检查缩放比例是否变化
    const scaleChanged = Math.abs(currentDevicePixelRatio - initialDevicePixelRatio) > 0.01;
    
    // 如果分辨率或缩放变化，显示警告
    if (resolutionChanged || scaleChanged) {
      if (warningElement) {
        warningElement.classList.add('show');
      }
    } else {
      if (warningElement) {
        warningElement.classList.remove('show');
      }
    }
  };
  
  // 初始检查
  checkAndShowWarning();
  
  // 监听窗口大小变化（可能表示分辨率或缩放变化）
  const resizeHandler = () => {
    checkAndShowWarning();
  };
  
  window.addEventListener('resize', resizeHandler);
  
  // 定期检查（因为某些缩放变化可能不会触发resize事件）
  const checkInterval = setInterval(() => {
    checkAndShowWarning();
  }, 1000);
  
  // 清理函数：移除事件监听器和定时器
  const cleanupWarning = () => {
    window.removeEventListener('resize', resizeHandler);
    if (checkInterval) {
      clearInterval(checkInterval);
    }
  };
  
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('metro_pids_v3') : null;
  const wsQuery = (() => {
    try {
      return new URLSearchParams((window.location && window.location.search) ? window.location.search : '');
    } catch (e) {
      return new URLSearchParams('');
    }
  })();
  const wsEnabled = ['1', 'true', 'yes', 'on'].includes(String(wsQuery.get('ws') || '').toLowerCase());
  const wsHost = (wsQuery.get('wsHost') || window.location.hostname || 'localhost').trim();
  const wsPort = (wsQuery.get('wsPort') || '9400').trim();
  const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  // 可选鉴权：与主进程 WebSocket Bridge 的 METRO_PIDS_WS_TOKEN 对应。
  // 支持在 URL 中传 wsToken 或 token：?ws=1&wsHost=...&wsPort=...&wsToken=xxx
  const wsToken = String(wsQuery.get('wsToken') || wsQuery.get('token') || '').trim();
  const wsUrl = (() => {
    const base = `${wsProto}//${wsHost}:${wsPort}`;
    if (!wsToken) return base;
    try {
      const u = new URL(base);
      u.searchParams.set('token', wsToken);
      return u.toString();
    } catch (e) {
      return `${base}/?token=${encodeURIComponent(wsToken)}`;
    }
  })();
  // 外部浏览器（ws 协同）渲染时用 contain，Electron 固定窗口用 cover。
  // 之前仅依赖 `window.electronAPI` 判断 Electron，若 preload 未暴露 electronAPI 会误判为浏览器，
  // 导致缩放使用 contain，从而出现 letterbox（你截图里显示器1的白色留边）。
  const isElectronRuntime = (() => {
    try {
      if (typeof window === 'undefined') return false;
      if (window.electronAPI) return true;
      if (window.process && window.process.type) return true;
      if (typeof navigator !== 'undefined' && navigator.userAgent && /electron/i.test(navigator.userAgent)) return true;
    } catch (e) {}
    return false;
  })();
  const isExternalBrowserRenderMode = wsEnabled && !isElectronRuntime;

  // 浏览器环境下，多屏协同依赖 WS 与主程序同步；连接失败时显示提示弹窗
  let wsFirstSyncReceived = false;
  let wsPromptTimer = null;
  let wsPromptMutedUntil = 0;
  const ensureWsAccessPrompt = () => {
    const container = root;
    if (!container) return null;
    let overlay = container.querySelector('#ws-access-prompt');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'ws-access-prompt';
    overlay.style.position = 'fixed';
    overlay.style.inset = '0';
    overlay.style.zIndex = '10002';
    overlay.style.display = 'none';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.background = 'rgba(0,0,0,0.45)';
    overlay.style.pointerEvents = 'auto';

    const card = document.createElement('div');
    card.style.width = 'min(860px, calc(100vw - 64px))';
    card.style.borderRadius = '12px';
    card.style.boxShadow = '0 4px 20px rgba(0,0,0,0.3)';
    card.style.background = 'rgba(255,255,255,0.98)';
    card.style.color = '#333';
    card.style.fontFamily = '"Microsoft YaHei", sans-serif';
    card.style.padding = '18px 20px';
    card.style.userSelect = 'none';

    card.innerHTML = `
      <div style="display:flex;align-items:center;gap:12px;">
        <div style="font-size:22px;font-weight:900;color:#ff5722;line-height:1;">⚠</div>
        <div style="flex:1;">
          <div style="font-size:16px;font-weight:900;">无法连接到客户端</div>
          <div id="ws-access-prompt-reason" style="margin-top:4px;font-size:13px;color:#666;line-height:1.45;">正在等待客户端同步数据...</div>
        </div>
        <button id="ws-access-prompt-close" style="width:32px;height:28px;border:0;border-radius:6px;background:rgba(0,0,0,0.06);cursor:pointer;font-size:18px;line-height:28px;color:#333;">×</button>
      </div>
      <div style="margin-top:12px;font-size:13px;color:#333;line-height:1.6;">
        <div>此显示页运行在浏览器中，需要启动客户端。</div>
        <div style="margin-top:6px;color:#666;">检查项：1、 客户端是否正常运行。 2、 设备在同一局域网。 3、 多屏协同 IP 地址正确。 </div>
      </div>
    `;

    overlay.appendChild(card);
    container.appendChild(overlay);

    const closeBtn = overlay.querySelector('#ws-access-prompt-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        overlay.style.display = 'none';
        // 静默一段时间，避免频繁弹出
        wsPromptMutedUntil = Date.now() + 30_000;
      });
    }
    return overlay;
  };

  const setWsAccessPromptVisible = (visible, reasonText) => {
    if (!isExternalBrowserRenderMode) return;
    if (Date.now() < wsPromptMutedUntil) return;
    const overlay = ensureWsAccessPrompt();
    if (!overlay) return;
    if (visible) {
      const reasonEl = overlay.querySelector('#ws-access-prompt-reason');
      if (reasonEl && typeof reasonText === 'string' && reasonText.trim()) {
        reasonEl.textContent = reasonText.trim();
      }
      overlay.style.display = 'flex';
    } else {
      overlay.style.display = 'none';
    }
  };

  const startWsAccessPromptWatchdog = () => {
    if (!isExternalBrowserRenderMode || !wsEnabled) return;
    if (wsPromptTimer) return;

    // 首次进入时给一点时间建立连接/同步
    setTimeout(() => {
      if (wsFirstSyncReceived) return;
      setWsAccessPromptVisible(true, '尚未收到主程序同步数据（SYNC），请检查 WebSocket 连接/鉴权/网络。');
    }, 2500);

    wsPromptTimer = setInterval(() => {
      if (wsFirstSyncReceived) {
        setWsAccessPromptVisible(false);
        clearInterval(wsPromptTimer);
        wsPromptTimer = null;
        return;
      }
      setWsAccessPromptVisible(true, '仍未收到主程序同步数据（SYNC）。');
    }, 8000);
  };
  const getAdaptiveRenderMetrics = () => {
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || SCALER_W;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || SCALER_H;
    if (isExternalBrowserRenderMode) {
      const normalizedScale = 1.0;
      return {
        scaleFactor: normalizedScale,
        screenWidth: Math.round(viewportWidth),
        screenHeight: Math.round(viewportHeight),
        physicalWidth: Math.round(viewportWidth * normalizedScale),
        physicalHeight: Math.round(viewportHeight * normalizedScale)
      };
    }
    const scaleFactor = window.devicePixelRatio || 1.0;
    const screenWidth = window.screen.width;
    const screenHeight = window.screen.height;
    return {
      scaleFactor,
      screenWidth,
      screenHeight,
      physicalWidth: Math.round(screenWidth * scaleFactor),
      physicalHeight: Math.round(screenHeight * scaleFactor)
    };
  };
  let wsClient = null;
  let wsReconnectTimer = null;
  let wsManualClose = false;

  const postRealtimeMessage = (payload) => {
    if (!payload || typeof payload !== 'object') return;
    if (bc) {
      try { bc.postMessage(payload); } catch (e) {}
    }
    if (wsClient && wsClient.readyState === 1) {
      try { wsClient.send(JSON.stringify(payload)); } catch (e) {}
    }
  };

  const stopWsBridgeClient = () => {
    wsManualClose = true;
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (wsClient) {
      try { wsClient.close(); } catch (e) {}
      wsClient = null;
    }
  };

  const connectWsBridgeClient = () => {
    if (!wsEnabled || !wsHost) return;
    try {
      wsClient = new WebSocket(wsUrl);
    } catch (e) {
      wsClient = null;
      return;
    }

    wsClient.addEventListener('open', () => {
      // 若服务端启用了 token 鉴权：优先 HELLO(携带 token) 以兼容“消息级鉴权”，同时 URL 中也会带 token 做连接级鉴权。
      if (wsToken) {
        try { wsClient.send(JSON.stringify({ t: 'HELLO', token: wsToken, meta: { system: 'browser-display' } })); } catch (e) {}
      }
      try { wsClient.send(JSON.stringify({ t: 'REQ' })); } catch (e) {}
    });

    wsClient.addEventListener('message', (event) => {
      let msg = null;
      try {
        msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch (e) {
        msg = null;
      }
      if (!msg || !msg.t) return;

      if (msg.t === 'SYNC') {
        wsFirstSyncReceived = true;
        setWsAccessPromptVisible(false);
      }

      if (msg.t === 'AUTH_REQUIRED') {
        console.warn('[WS] 需要鉴权：请在 URL 添加 wsToken=... 或关闭主程序 METRO_PIDS_WS_TOKEN');
        setWsAccessPromptVisible(true, 'WebSocket 需要鉴权：请在 URL 添加 wsToken=...');
      }
      handleBroadcastMessage({ data: msg });
    });

    wsClient.addEventListener('close', () => {
      wsClient = null;
      if (wsManualClose) return;
      if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
      wsReconnectTimer = setTimeout(connectWsBridgeClient, 1500);
      if (!wsFirstSyncReceived) {
        setWsAccessPromptVisible(true, 'WebSocket 已断开，正在重连...');
      }
    });

    wsClient.addEventListener('error', () => {
      if (wsClient) {
        try { wsClient.close(); } catch (e) {}
      }
      if (!wsFirstSyncReceived) {
        setWsAccessPromptVisible(true, 'WebSocket 连接错误，正在重试...');
      }
    });
  };

  let appData = null;
  let rt = { idx: 0, state: 0 };
  let arrivalTimer = null;
  let lastArrivalIdx = -1;
  let lastArrivalDirType = null;
  let asViewMode = 0;
  let recorder = null;
  let chunks = [];
  let clockTimer = null;
  // 保存上一次顶栏终点站信息，用于判断是否需要更新（避免打断滚动动画）
  let lastTopBarTerminalInfo = {
    startStationName: null,
    termStationName: null,
    mode: null, 
    dirType: null,
    lineName: null
  };
  // 保存上一次顶栏“下一站/到达站/终点站”滚动渲染信息，用于缓存并避免频繁重建 DOM
  // 到达站模式下，当线路图切换到站名视图（asViewMode 由 0 -> 1）时需要强制刷新滚动动画
  let lastTopBarNextMarqueeInfo = {
    stationKey: null,
    cn: null,
    en: null,
    metaMode: null,
    dirType: null,
    isArriving: null,
    isTerminal: null,
    asViewMode: 0
  };

  const fitScreen = () => {
    const scaler = root.querySelector('#scaler');
    if (!scaler) return;
    scaler.style.width = `${SCALER_W}px`;
    scaler.style.height = `${SCALER_H}px`;
    
    // 使用多种方式获取窗口尺寸，确保准确性
    // 优先使用视口单位计算，因为它最准确反映实际可用空间
    const visualWidth = window.innerWidth || document.documentElement.clientWidth || document.body.clientWidth;
    // 顶栏（标题栏/控制条）占用一部分高度；显示器3 也使用 -35px 计算舞台缩放
    const visualHeightRaw = window.innerHeight || document.documentElement.clientHeight || document.body.clientHeight;
    const visualHeight = Math.max(1, visualHeightRaw - 35);
    
    // 计算缩放比例
    // Electron 固定窗口场景维持 cover（Math.max）以消除黑边；
    // 浏览器兼容场景使用 contain（Math.min）避免比例不一致时内容偏移/被裁切
    const scaleX = visualWidth / SCALER_W;
    const scaleY = visualHeight / SCALER_H;
    const scale = isExternalBrowserRenderMode ? Math.min(scaleX, scaleY) : Math.max(scaleX, scaleY);
    
    // 应用缩放，使用transform-origin确保从中心缩放
    scaler.style.transform = `scale(${scale})`;
    scaler.style.transformOrigin = 'center center';
    
    // 确保scaler容器居中并填满整个窗口（消除黑边）
    const displayApp = root;
    if (displayApp) {
      displayApp.style.display = 'flex';
      displayApp.style.justifyContent = 'center';
      displayApp.style.alignItems = 'center';
      displayApp.style.width = '100vw';
      displayApp.style.height = '100vh';
      displayApp.style.overflow = 'hidden';
      displayApp.style.margin = '0';
      displayApp.style.padding = '0';
      // 与 display-3 一致：标题栏区域 35px 不参与舞台缩放与居中
      displayApp.style.paddingTop = '35px';
      displayApp.style.boxSizing = 'border-box';
      displayApp.style.position = 'fixed';
      displayApp.style.top = '0';
      displayApp.style.left = '0';
      displayApp.style.right = '0';
      displayApp.style.bottom = '0';
    }
    
    // 确保body和html也填满窗口
    if (document.body) {
      document.body.style.margin = '0';
      document.body.style.padding = '0';
      document.body.style.width = '100vw';
      document.body.style.height = '100vh';
      document.body.style.overflow = 'hidden';
      document.body.style.position = 'fixed';
      document.body.style.top = '0';
      document.body.style.left = '0';
      document.body.style.right = '0';
      document.body.style.bottom = '0';
    }
    if (document.documentElement) {
      document.documentElement.style.margin = '0';
      document.documentElement.style.padding = '0';
      document.documentElement.style.width = '100vw';
      document.documentElement.style.height = '100vh';
      document.documentElement.style.overflow = 'hidden';
    }
  };

  const updateClock = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const dEl = root.querySelector('#date');
    const tEl = root.querySelector('#time');
    if (dEl) dEl.innerText = `${y}-${m}-${d}`;
    if (tEl) tEl.innerText = `${hh}:${mm}`;
  };

  const handleKeyDown = (e) => {
    const targetTag = e.target && e.target.tagName;
    if (targetTag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) return;
    if (e.code === 'Space' || e.code === 'Enter') e.preventDefault();
    const ignore = new Set(['ShiftLeft','ShiftRight','ControlLeft','ControlRight','AltLeft','AltRight','MetaLeft','MetaRight','CapsLock','NumLock','ScrollLock','ContextMenu']);
    if (ignore.has(e.code)) return;
    try {
      const normCode = normalizeKeyNameGlobal(e.code || e.key);
      const normKey = normalizeKeyNameGlobal(e.key || e.code || null);
      postRealtimeMessage({ t: 'CMD_KEY', code: e.code, key: e.key, normCode, normKey });
    } catch (err) {
      // 忽略异常
    }
  };

  const locate = (selector) => root.querySelector(selector);
  const locateId = (id) => root.querySelector(`#${id}`);

  const cleanupArrivalTimer = () => {
    if (arrivalTimer) {
      clearInterval(arrivalTimer);
      arrivalTimer = null;
    }
  };

  // 根据主题色计算“反色”主色，用于箭头闪烁 & 当前站/下一站圆点
  function computeArrowAccentColor(themeColor) {
    const yellowColor = '#f1c40f';
    const redColor = '#c00';
    let arrowBlinkColor = redColor;
    try {
      const m = /^#?([0-9a-f]{6})$/i.exec(themeColor || '');
      if (m) {
        const intVal = parseInt(m[1], 16);
        const r = (intVal >> 16) & 0xff;
        const g = (intVal >> 8) & 0xff;
        const b = intVal & 0xff;
        const redRef = { r: 0xe7, g: 0x4c, b: 0x3c };
        const dist = (c1, c2) => {
          const dr = c1.r - c2.r;
          const dg = c1.g - c2.g;
          const db = c1.b - c2.b;
          return Math.sqrt(dr * dr + dg * dg + db * db);
        };
        const distToRed = dist({ r, g, b }, redRef);
        if (distToRed < 100) {
          // 背景接近红色 → 反色用黄色
          arrowBlinkColor = yellowColor;
        }
        // 其他情况保持红色
      }
    } catch (e) {
      arrowBlinkColor = redColor;
    }
    return arrowBlinkColor;
  }

  // 顶栏「下一站 ↔ 到达站」与主画面之间的切换动画（参考 metro-lcd-emu 的整屏切换感）
  let lastScreenMode = null;
  const playScreenSwitchAnimation = (mode, el, headerChanged = true) => {
    if (!el || typeof el.animate !== 'function') return;
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    } catch (e) {}
    el.getAnimations().forEach((animation) => {
      try { animation.cancel(); } catch (e) {}
    });
    const fromFrames = mode === 'arrival'
      ? { opacity: 0, transform: 'translateY(52px)' }
      : mode === 'welcome'
        ? { opacity: 0, transform: 'scale(1.02)' }
        : { opacity: 0, transform: 'translateY(-52px)' };
    el.animate([
      fromFrames,
      { opacity: 1, transform: 'translateY(0)' }
    ], {
      duration: 560,
      easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)'
    });
    // 顶栏卡片本身不动，只让卡片里的文字上下滑动；
    // 不用 opacity，避免站名 marquee 重建时闪烁。
    // 出发/到达站名相同（如终点站到站）时保持静止，不播放文字滑动。
    const hNext = root.querySelector('.h-next');
    if (hNext) {
      const offset = mode === 'arrival' ? 18 : -18;
      // 左侧「下一站/到达站」每次都滑动；站名文字只有站名变化时才滑动。
      [
        [hNext.querySelector('.lbl'), true],
        [hNext.querySelector('.val'), headerChanged]
      ].forEach(([el, shouldAnimate]) => {
        if (!shouldAnimate || !el || typeof el.animate !== 'function') return;
        el.getAnimations().forEach((animation) => {
          try { animation.cancel(); } catch (e) {}
        });
        el.animate([
          { transform: `translateY(${offset}px)` },
          { transform: 'translateY(0)' }
        ], {
          duration: 460,
          easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)'
        });
      });
    }
  };

  const renderDisp = () => {
    if (!appData || !appData.stations || !appData.stations.length) return;
    const meta = appData.meta || {};
    const themeColor = meta.themeColor || '#00b894';
    root.style.setProperty('--theme', themeColor);
    root.style.setProperty('--contrast-color', getContrastColor(themeColor));
    // 箭头闪烁 & 当前站/下一站圆点使用统一的“反色”主色
    const arrowBlinkColor = computeArrowAccentColor(themeColor);
    root.style.setProperty('--arrow-blink-accent-color', arrowBlinkColor);
    
    // 设置 header 背景渐变
    const headerEl = locate('.header');
    if (headerEl) {
      const customColorRanges = meta.customColorRanges || [];
      let headerBackground = '';
      
      // 如果只有一个或没有颜色范围，使用单一颜色
      if (customColorRanges.length <= 1) {
        headerBackground = themeColor;
      } else {
        // 如果有多个颜色范围，生成渐变
        // 提取所有唯一的颜色
        const colors = customColorRanges.map(range => range.color || themeColor);
        // 移除重复的颜色（保持顺序）
        const uniqueColors = [];
        for (const color of colors) {
          if (!uniqueColors.includes(color)) {
            uniqueColors.push(color);
          }
        }
        
        // 如果只有一个唯一颜色，使用单一颜色
        if (uniqueColors.length <= 1) {
          headerBackground = uniqueColors[0] || themeColor;
        } else {
          // 生成线性渐变，从左到右
          const gradientStops = uniqueColors.map((color, index) => {
            const percentage = (index / (uniqueColors.length - 1)) * 100;
            return `${color} ${percentage}%`;
          }).join(', ');
          
          headerBackground = `linear-gradient(90deg, ${gradientStops})`;
        }
      }
      
      headerEl.style.background = headerBackground;
    }
    
    const sts = appData.stations;
    const mapDiv = locateId('d-map');
    const arrivalScreen = locateId('arrival-screen');
    const welcomeEndScreen = locateId('welcome-end-screen');
    const header = locate('.header');
    const getHeaderStationText = () => {
      const el = locateId('d-next-st');
      return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
    };
    const headerStationBefore = getHeaderStationText();
    const screenMode = rt.state === 2 ? 'welcome' : rt.state === 0 ? 'arrival' : 'normal';
    const screenModeChanged = lastScreenMode !== null && lastScreenMode !== screenMode;
    lastScreenMode = screenMode;
    
    // 欢迎结束页面（rt.state === 2）
    if (rt.state === 2) {
      cleanupArrivalTimer();
      lastArrivalIdx = -1;
      lastArrivalDirType = null;
      if (mapDiv) mapDiv.style.display = 'none';
      if (header) header.style.display = 'none';
      if (arrivalScreen) arrivalScreen.style.display = 'none';
      if (welcomeEndScreen) {
        welcomeEndScreen.style.display = 'flex';
        renderWelcomeEndScreen(sts, meta);
        if (screenModeChanged) playScreenSwitchAnimation('welcome', welcomeEndScreen);
      }
      return;
    }
    
    // 如果当前不是到达站状态，才完整渲染正常页面（包括顶栏）
    // 如果是到达站状态，只更新地图等部分，不更新顶栏，避免中断滚动动画
    renderNormalScreen(sts, meta);
    if (rt.state === 0) {
      const currentArrivalDirType = meta?.dirType || meta?.direction || null;
      const shouldResetArrivalTimer =
        rt.idx !== lastArrivalIdx || currentArrivalDirType !== lastArrivalDirType;
      if (shouldResetArrivalTimer) {
        lastArrivalIdx = rt.idx;
        lastArrivalDirType = currentArrivalDirType;
        asViewMode = 0;
        cleanupArrivalTimer();
        arrivalTimer = setInterval(() => {
          asViewMode = (asViewMode + 1) % 2;
          const latestStations = Array.isArray(appData?.stations) ? appData.stations : sts;
          const latestMeta = appData?.meta || meta;
          renderArrivalScreen(latestStations, latestMeta);
        }, 5000);
      } else if (!arrivalTimer) {
        arrivalTimer = setInterval(() => {
          asViewMode = (asViewMode + 1) % 2;
          const latestStations = Array.isArray(appData?.stations) ? appData.stations : sts;
          const latestMeta = appData?.meta || meta;
          renderArrivalScreen(latestStations, latestMeta);
        }, 5000);
      }
      if (mapDiv) mapDiv.style.display = 'none';
      if (header) header.style.display = 'flex';
      if (arrivalScreen) {
        arrivalScreen.style.display = 'flex';
        renderArrivalScreen(sts, meta);
        const headerChanged = getHeaderStationText() !== headerStationBefore;
        if (screenModeChanged) playScreenSwitchAnimation('arrival', arrivalScreen, headerChanged);
      }
      if (welcomeEndScreen) welcomeEndScreen.style.display = 'none';
    } else {
      cleanupArrivalTimer();
      lastArrivalIdx = -1;
      lastArrivalDirType = null;
      if (mapDiv) mapDiv.style.display = 'flex';
      if (header) header.style.display = 'flex';
      if (arrivalScreen) arrivalScreen.style.display = 'none';
      if (welcomeEndScreen) welcomeEndScreen.style.display = 'none';
      const headerChanged = getHeaderStationText() !== headerStationBefore;
      if (screenModeChanged) playScreenSwitchAnimation('normal', mapDiv, headerChanged);
    }
  };

  // 创建状态栏
  createStatusBar(root);

  // 显示器1：点击顶栏左侧“Metro PIDS”弹窗选择屏幕虚拟位置（left/center/right）
  const setupDisplay1VirtualPositionPopup = () => {
    if (!root.classList.contains('display-1')) return;
    const titleEl = root.querySelector('.header .app-title');
    if (!titleEl) return;
    if (titleEl.dataset && titleEl.dataset.vposBound === '1') return;
    if (titleEl.dataset) titleEl.dataset.vposBound = '1';

    const ensureModal = () => {
      let overlay = root.querySelector('#display1-vpos-modal');
      if (overlay) return overlay;

      overlay = document.createElement('div');
      overlay.id = 'display1-vpos-modal';
      overlay.style.position = 'fixed';
      overlay.style.inset = '0';
      overlay.style.zIndex = '10003';
      overlay.style.display = 'none';
      overlay.style.alignItems = 'center';
      overlay.style.justifyContent = 'center';
      overlay.style.background = 'rgba(0,0,0,0.45)';
      overlay.style.pointerEvents = 'auto';

      const card = document.createElement('div');
      card.style.width = 'min(680px, calc(100vw - 64px))';
      card.style.borderRadius = '12px';
      card.style.boxShadow = '0 4px 20px rgba(0,0,0,0.3)';
      card.style.background = 'rgba(255,255,255,0.98)';
      card.style.color = '#333';
      card.style.fontFamily = '"Microsoft YaHei", sans-serif';
      card.style.padding = '16px 18px';
      card.style.userSelect = 'none';

      card.innerHTML = `
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="font-size:18px;font-weight:900;color:#333;">屏幕虚拟位置</div>
          <div style="flex:1;"></div>
          <button id="display1-vpos-close" style="width:32px;height:28px;border:0;border-radius:6px;background:rgba(0,0,0,0.06);cursor:pointer;font-size:18px;line-height:28px;color:#333;">×</button>
        </div>
        <div style="margin-top:12px;display:flex;gap:10px;align-items:center;justify-content:flex-start;flex-wrap:wrap;">
          <button data-v="left" class="display1-vpos-btn" style="height:34px;min-width:120px;padding:0 14px;border:1px solid rgba(0,0,0,0.12);border-radius:10px;background:rgba(255,255,255,0.7);cursor:pointer;font-size:14px;font-weight:900;color:#333;">左侧屏幕</button>
          <button data-v="center" class="display1-vpos-btn" style="height:34px;min-width:120px;padding:0 14px;border:1px solid rgba(0,0,0,0.12);border-radius:10px;background:rgba(255,255,255,0.7);cursor:pointer;font-size:14px;font-weight:900;color:#333;">中间屏幕</button>
          <button data-v="right" class="display1-vpos-btn" style="height:34px;min-width:120px;padding:0 14px;border:1px solid rgba(0,0,0,0.12);border-radius:10px;background:rgba(255,255,255,0.7);cursor:pointer;font-size:14px;font-weight:900;color:#333;">右侧屏幕</button>
        </div>
        <div style="margin-top:10px;font-size:12px;color:#666;line-height:1.6;">用于多屏协同：选择当前显示器在实际屏幕墙上的虚拟位置（左/中/右）。</div>
      `;

      overlay.appendChild(card);
      root.appendChild(overlay);

      const closeBtn = overlay.querySelector('#display1-vpos-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          overlay.style.display = 'none';
        });
      }

      overlay.addEventListener('click', () => {
        overlay.style.display = 'none';
      });
      card.addEventListener('click', (e) => {
        e.stopPropagation();
      });

      const refreshButtons = () => {
        const v = display1VirtualPosition || 'center';
        const btns = overlay.querySelectorAll('.display1-vpos-btn');
        btns.forEach((b) => {
          const active = b && b.getAttribute('data-v') === v;
          b.style.background = active ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.7)';
          b.style.borderColor = active ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.12)';
        });
      };

      overlay._refreshButtons = refreshButtons;
      refreshButtons();

      const btns = overlay.querySelectorAll('.display1-vpos-btn');
      btns.forEach((b) => {
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          const next = b.getAttribute('data-v') || 'center';
          applyDisplay1VirtualPosition(next);
          try { renderDisp(); } catch (err) {}
          try { postRealtimeMessage({ t: 'CMD', cmd: 'SET_VIRTUAL_POSITION', displayId: 'display-1', virtualPosition: next }); } catch (err) {}
          try { overlay._refreshButtons && overlay._refreshButtons(); } catch (err) {}
          overlay.style.display = 'none';
        });
      });

      try {
        window.addEventListener('metroPids:display1:virtualPosition', () => {
          try { overlay._refreshButtons && overlay._refreshButtons(); } catch (e) {}
        });
      } catch (e) {}

      return overlay;
    };

    const openModal = () => {
      const overlay = ensureModal();
      if (!overlay) return;
      try { overlay._refreshButtons && overlay._refreshButtons(); } catch (e) {}
      overlay.style.display = 'flex';
    };

    titleEl.style.cursor = 'pointer';
    titleEl.addEventListener('click', (e) => {
      e.stopPropagation();
      openModal();
    });
  };

  setupDisplay1VirtualPositionPopup();

  // display-1：壁纸（由主程序“编辑显示端”下发；本地 localStorage 作为兜底缓存）
  if (root.classList.contains('display-1')) {
    display1WallpaperState = loadDisplay1WallpaperState() || { dataUrl: '', opacity: 0.35 };
    applyDisplay1Wallpaper(root, display1WallpaperState);
  }

  // 顶栏下一站/到达站 marquee：结构只创建一次，后续只替换文字。
  // 之前每次切换都清空 nextStBox 再重建，容器宽高会重新测量，导致卡片轻微跳动。
  const ensureHeaderMarquee = (nextStBox) => {
    let wrapper = nextStBox.querySelector(':scope > .marquee-box');
    let nameBox = wrapper ? wrapper.children[0] : null;
    let enBox = wrapper ? wrapper.children[1] : null;
    if (
      wrapper && nameBox && enBox &&
      nameBox.querySelector('.marquee-content') &&
      enBox.querySelector('.marquee-content')
    ) {
      return {
        wrapper,
        nameBox,
        enBox,
        nameContent: nameBox.querySelector('.marquee-content'),
        enContent: enBox.querySelector('.marquee-content')
      };
    }

    nextStBox.innerHTML = '';
    wrapper = document.createElement('div');
    wrapper.className = 'marquee-box';
    Object.assign(wrapper.style, {
      width: '100%', maxWidth: '100%', minWidth: '0',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      overflow: 'hidden'
    });

    nameBox = document.createElement('div');
    nameBox.className = 'marquee-box';
    Object.assign(nameBox.style, {
      width: '100%', maxWidth: '100%', minWidth: '0',
      height: '40px', overflow: 'hidden', textAlign: 'center',
      lineHeight: '1.12', paddingBottom: '2px',
      fontSize: '36px', fontWeight: '900', color: '#000'
    });
    const nameContent = document.createElement('span');
    nameContent.className = 'marquee-content';
    nameBox.appendChild(nameContent);

    enBox = document.createElement('div');
    enBox.className = 'marquee-box';
    Object.assign(enBox.style, {
      width: '100%', maxWidth: '100%', minWidth: '0',
      fontSize: '16px', fontWeight: 'bold', color: '#666',
      overflow: 'hidden', lineHeight: '1.2',
      paddingBottom: '2px', textAlign: 'center'
    });
    const enContent = document.createElement('span');
    enContent.className = 'marquee-content';
    enBox.appendChild(enContent);

    wrapper.appendChild(nameBox);
    wrapper.appendChild(enBox);
    nextStBox.appendChild(wrapper);

    return { wrapper, nameBox, enBox, nameContent, enContent };
  };

  const fitHeaderMarquee = (content, box, html, divisor) => {
    content.classList.remove('scrolling');
    content.style.animation = '';
    content.style.removeProperty('--marquee-distance');
    content.innerHTML = html;
    requestAnimationFrame(() => {
      if (content.offsetWidth > box.offsetWidth) {
        const segmentW = content.offsetWidth;
        const gapHtml = '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
        content.innerHTML = `${html}${gapHtml}${html}`;
        content.classList.add('scrolling');
        const totalW = content.offsetWidth;
        const shift = totalW - segmentW;
        content.style.setProperty('--marquee-distance', `${shift}px`);
        let dur = (shift + 50) / divisor;
        if (dur < 3) dur = 3;
        content.style.animationDuration = `${dur}s`;
      }
    });
  };

  const applyHeaderMarqueeText = (parts, nameHtml, enHtml) => {
    fitHeaderMarquee(parts.nameContent, parts.nameBox, nameHtml, 50);
    fitHeaderMarquee(parts.enContent, parts.enBox, enHtml, 40);
  };

  const renderNormalScreen = (sts, meta) => {
    const lineEl = locateId('d-line-no');
    if (lineEl) {
      // 父容器层控制宽度和内边距，保持与 line-info 一致并可容纳多段
      lineEl.style.padding = '0 16px';
      lineEl.style.boxSizing = 'border-box';
      lineEl.style.width = '100%';
      lineEl.style.maxWidth = '100%';
      lineEl.style.display = 'flex';
      lineEl.style.justifyContent = 'flex-end';

      const cleanText = (t) => (t || '').replace(/<[^>]+>([^<]*)<\/>/g, '$1').trim();
      // 仅当显式为 true 或字符串 "true" 时启用合并，其他都视为关闭
      const mergeEnabled = (meta.lineNameMerge === true || meta.lineNameMerge === 'true');
      const segments = Array.isArray(meta.throughLineSegments) ? meta.throughLineSegments : [];
      let mergedCandidates = [];

      if (mergeEnabled) {
        if (Array.isArray(meta.mergedLineNames) && meta.mergedLineNames.length > 0) {
          mergedCandidates = meta.mergedLineNames;
        } else if (segments.length > 0) {
          mergedCandidates = segments.map(s => s.lineName);
        } else if (meta.lineALineName || meta.lineBLineName) {
          mergedCandidates = [meta.lineALineName, meta.lineBLineName].filter(Boolean);
        } else if (meta.lineName) {
          // 模板兜底：支持贯通/非贯通多段线路名
          // 例如：
          //  - “济南地铁4号线 - 济南地铁8号线 (贯通)”
          //  - “4号线、8号线” / “4号线, 8号线” / “4号线/8号线”
          const plain = cleanText(meta.lineName).replace(/\(.*?\)/g, '').trim();
          const parts = plain
            .split(/\s*(?:[-–—－]|、|,|，|\/|﹑)\s*/i)
            .map(p => p.trim())
            .filter(Boolean);
          if (parts.length >= 2) {
            mergedCandidates = parts;
          } else if (parts.length === 1) {
            mergedCandidates = parts;
          }
        }
        if (mergeEnabled && mergedCandidates.length === 0 && meta.lineName) {
          mergedCandidates = [meta.lineName];
        }
      }

      let mergedNames = mergeEnabled
        ? Array.from(new Set(mergedCandidates.map(cleanText).filter(Boolean)))
        : [];

      // 兜底：普通线路在开启合并时，如果前面没有识别出任何候选，就至少用整条线路名生成一个块
      if (mergeEnabled && mergedNames.length === 0 && meta.lineName) {
        const fallback = cleanText(meta.lineName) || meta.lineName;
        if (fallback && fallback.trim()) {
          mergedNames = [fallback.trim()];
        }
      }
      // 线路号按数字从小到大排序，保证左到右递增
      if (mergeEnabled && mergedNames.length > 0) {
        const getNum = (name) => {
          const m = name.match(/(\d+)/);
          return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
        };
        mergedNames.sort((a, b) => getNum(a) - getNum(b));
      }

      lineEl.innerHTML = '';

      // 如果开启了线路名合并：
      //  - 有可用的 mergedNames：只渲染合并块
      //  - 没有可用 mergedNames：直接隐藏，不走单线路块逻辑
      if (mergeEnabled) {
        if (mergedNames.length >= 1) {
          // 线路名合并展示：逐段展示，如"4号线 8号线"，单段也走块样式
          const wrap = document.createElement('div');
          wrap.style.display = 'flex';
          wrap.style.gap = '12px';
          wrap.style.alignItems = 'center';
          wrap.style.justifyContent = 'flex-start';
          wrap.style.flexDirection = 'row'; // 从左到右排列线路块
          wrap.style.width = '100%';
          wrap.style.maxWidth = '100%';
          wrap.style.flexWrap = 'nowrap'; // 三段也保持单行
          wrap.style.overflow = 'hidden';
          wrap.style.position = 'relative';

          // 如果线路块超过2个，启用滚动
          const shouldScroll = mergedNames.length > 2;
          
          // 创建内部滚动容器
          const scrollContainer = document.createElement('div');
          scrollContainer.style.display = 'flex';
          scrollContainer.style.gap = '12px';
          scrollContainer.style.alignItems = 'center';
          scrollContainer.style.flexDirection = 'row';
          scrollContainer.style.flexWrap = 'nowrap';
          if (shouldScroll) {
            scrollContainer.style.animation = 'marquee-scroll 15s linear infinite';
            scrollContainer.style.paddingRight = '50px';
          }

          const toEn = (name) => {
            const m = name.match(/(\d+)/);
            return m ? `Line ${m[1]}` : name;
          };

          // 性能优化：使用 DocumentFragment 批量插入节点，减少重排
          const fragment = document.createDocumentFragment();
          mergedNames.forEach((nm) => {
            // 去前缀，提取数字和"号线"后缀
            const simplify = (name) => {
              const stripped = name
                .replace(/^(?:[\u4e00-\u9fa5]{1,6}(?:省|市|县|区|自治区|特别行政区)?)(?:地铁|轨道交通|轨交|城轨|城市轨道交通)?\s*/i, '')
                .trim();
              return stripped || name;
            };

            const textOnlyNm = simplify(cleanText(nm));
            const baseName = textOnlyNm || simplify(nm) || cleanText(nm) || nm || '--';
            // 支持多条贯通线：数字可多段，以首个数字为主，后缀默认"号线"
            const numMatch = baseName.match(/^(\d+)(.*)$/);
            const numPart = numMatch ? numMatch[1] : baseName;
            const suffixPart = (() => {
              // 若存在非数字部分（含多线路名称），保留原文本；否则补"号线"
              const rest = numMatch ? (numMatch[2] || '').trim() : '';
              return rest || '号线';
            })();

            const block = document.createElement('div');
            block.style.display = 'flex';
            block.style.alignItems = 'center';
            block.style.justifyContent = 'flex-start';
            block.style.gap = '10px';
            block.style.padding = '4px 6px';
            block.style.borderRadius = '4px';
            block.style.background = 'transparent';

            const numBox = document.createElement('div');
            numBox.style.fontSize = '46px';
            numBox.style.fontWeight = '900';
            numBox.style.color = 'var(--contrast-color)';
            numBox.style.lineHeight = '1';
            numBox.style.minWidth = '48px';
            numBox.style.textAlign = 'center';
            numBox.textContent = numPart;

            const rightCol = document.createElement('div');
            rightCol.style.display = 'flex';
            rightCol.style.flexDirection = 'column';
            rightCol.style.justifyContent = 'center';
            rightCol.style.alignItems = 'flex-start';
            rightCol.style.gap = '2px';

            const cn = document.createElement('div');
            cn.className = 'marquee-box';
            cn.style.fontSize = '28px';
            cn.style.fontWeight = '900';
            cn.style.color = 'var(--contrast-color)';
            cn.style.lineHeight = '1.05';
            cn.style.textAlign = 'left';
            const cnContent = document.createElement('span');
            cnContent.className = 'marquee-content';
            cnContent.innerHTML = parseColorMarkup(suffixPart);
            cn.appendChild(cnContent);

            const en = document.createElement('div');
            en.style.fontSize = '14px';
            en.style.fontWeight = '700';
            en.style.color = 'var(--contrast-color)';
            en.style.opacity = '0.92';
            en.style.textAlign = 'left';
            en.textContent = toEn(baseName);

            rightCol.appendChild(cn);
            rightCol.appendChild(en);

            block.appendChild(numBox);
            block.appendChild(rightCol);
            fragment.appendChild(block);
          });
          // 一次性插入所有节点，只触发一次重排
          scrollContainer.appendChild(fragment);

          // 如果超过2个，需要复制内容以实现无缝滚动
          if (shouldScroll) {
            // 创建一个包装容器用于滚动
            const scrollWrapper = document.createElement('div');
            scrollWrapper.style.display = 'flex';
            scrollWrapper.style.flexDirection = 'row';
            scrollWrapper.style.width = '100%';
            scrollWrapper.style.overflow = 'hidden';
            
            // 复制所有块到第二个容器
            const clonedContainer = scrollContainer.cloneNode(true);
            clonedContainer.style.animation = 'marquee-scroll 15s linear infinite';
            clonedContainer.style.paddingRight = '50px';
            
            scrollWrapper.appendChild(scrollContainer);
            scrollWrapper.appendChild(clonedContainer);
            
            wrap.appendChild(scrollWrapper);
            
            // 调整动画时间，根据实际宽度动态计算
            setTimeout(() => {
              const totalWidth = scrollContainer.scrollWidth;
              const containerWidth = wrap.offsetWidth;
              if (totalWidth > containerWidth) {
                // 速度约为50px/s，根据总宽度计算时间
                let dur = (totalWidth + 50) / 50;
                if (dur < 10) dur = 10; // 最小10秒
                if (dur > 30) dur = 30; // 最大30秒
                scrollContainer.style.animationDuration = `${dur}s`;
                clonedContainer.style.animationDuration = `${dur}s`;
              }
            }, 100);
          } else {
            wrap.appendChild(scrollContainer);
          }

          lineEl.appendChild(wrap);
        }
        // 合并模式下不再执行后面的单线路块逻辑，但继续执行中间白框的更新
      }
      
      // 未开启合并：整行直接显示原始线路名（不再使用大号数字线路块）
      if (!mergeEnabled) {
        const rawLineName = meta.lineName || '--';
        const cleanText = (t) => (t || '').replace(/<[^>]+>([^<]*)<\/>/g, '$1').trim();
        // plainFull 仅用于计算长度，保留 rawLineName 以支持颜色标记（十六进制 / 英文颜色名 / RGB）
        const plainFull = cleanText(rawLineName);
        
        // 计算中文字符数（中文字符、日文、韩文等宽字符算1个字）
        const countChineseChars = (str) => {
          let count = 0;
          for (let i = 0; i < str.length; i++) {
            const char = str.charAt(i);
            // 中文字符范围：\u4e00-\u9fa5，日文：\u3040-\u309f\u30a0-\u30ff，韩文：\uac00-\ud7a3
            if (/[\u4e00-\u9fa5\u3040-\u309f\u30a0-\u30ff\uac00-\ud7a3]/.test(char)) {
              count++;
            } else if (char.trim()) {
              // 非空白字符也算半个字（英文字母、数字等）
              count += 0.5;
            }
          }
          return Math.ceil(count);
        };
        
        const charCount = countChineseChars(plainFull);
        const shouldScroll = charCount > 9;

        const box = document.createElement('div');
        box.className = 'marquee-box';
        box.style.fontSize = '28px';
        box.style.fontWeight = '900';
        box.style.color = 'var(--contrast-color)';
        box.style.lineHeight = '1.1';
        box.style.textAlign = 'left';

        const span = document.createElement('span');
        span.className = 'marquee-content';
        // 使用原始线路名解析颜色标记（如 <lime>K</>101、<#ff0000>…</>、<rgb(255,0,0)>…</>）
        const parsedContent = parseColorMarkup(rawLineName);
        span.innerHTML = parsedContent;
        box.appendChild(span);

        lineEl.appendChild(box);
        
        // 如果超过9个字，启用滚动效果
        if (shouldScroll) {
          setTimeout(() => {
            if (span.offsetWidth > box.offsetWidth) {
              const w = span.offsetWidth; // 复制前宽度（用于估算速度）
              const gapHtml = '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
              // 复制内容并添加间距，实现无缝滚动
              span.innerHTML = `${parsedContent}${gapHtml}${parsedContent}`;
              span.classList.add('scrolling');
              // 无缝循环：位移须为「单段 + 间距」= totalW - segmentW；用 totalW/2 会差半段间距，每圈回到起点会跳闪
              const totalW = span.offsetWidth;
              const shift = totalW - w;
              span.style.setProperty('--marquee-distance', `${shift}px`);
              // 根据位移距离计算滚动时间，速度约为50px/s
              let dur = (shift + 50) / 50;
              if (dur < 8) dur = 8; // 最小8秒
              if (dur > 20) dur = 20; // 最大20秒
              span.style.animationDuration = `${dur}s`;
            }
          }, 100);
        }
      }
    }
    const termBox = locate('.h-term');
    const nextLbl = locate('.h-next .lbl');
    if (!termBox) return;
    
    // 检查终点站内容是否需要更新（避免打断滚动动画）
      const getFirst = () => {
        for (let i = 0; i < sts.length; i++) if (!sts[i].skip) return sts[i];
        return sts[0];
      };
      const getLast = () => {
        for (let i = sts.length - 1; i >= 0; i--) if (!sts[i].skip) return sts[i];
        return sts[sts.length - 1];
      };
      let startSt = getFirst();
      let termSt = getLast();
      if (meta.startIdx !== undefined && meta.startIdx !== -1) {
        const s = sts[meta.startIdx];
      if (s) startSt = s;
        }
      if (meta.termIdx !== undefined && meta.termIdx !== -1) {
        const t = sts[meta.termIdx];
      if (t) termSt = t;
    }
    
    const currentStartStationName = startSt ? (startSt.name || '') : '';
    const currentTermStationName = termSt ? (termSt.name || '') : '';
      const currentLineName = meta.lineName || '';
      
    // 检查是否是首次渲染
    const isFirstRender = lastTopBarTerminalInfo.lineName === null;
    
    // 检查终点站内容是否改变
    const terminalInfoChanged = isFirstRender ||
      lastTopBarTerminalInfo.startStationName !== currentStartStationName ||
      lastTopBarTerminalInfo.termStationName !== currentTermStationName ||
      lastTopBarTerminalInfo.mode !== meta.mode ||
      lastTopBarTerminalInfo.dirType !== meta.dirType ||
      lastTopBarTerminalInfo.lineName !== currentLineName;
    
    // 只有在内容改变时才更新终点站，避免打断滚动动画
    if (terminalInfoChanged) {
        // 更新缓存
      lastTopBarTerminalInfo.startStationName = currentStartStationName;
      lastTopBarTerminalInfo.termStationName = currentTermStationName;
      lastTopBarTerminalInfo.mode = meta.mode;
      lastTopBarTerminalInfo.dirType = meta.dirType;
      lastTopBarTerminalInfo.lineName = currentLineName;
      
      termBox.innerHTML = '';
    }
    
    const createScrollBlock = (st) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'h-term-station';
      const nameBox = document.createElement('div');
      nameBox.className = 'marquee-box';
      nameBox.style.fontSize = '32px';
      nameBox.style.fontWeight = '900';
      nameBox.style.color = 'var(--contrast-color)';
      nameBox.style.lineHeight = '1';
      nameBox.style.width = '100%';
      nameBox.style.maxWidth = '100%';
      nameBox.style.minWidth = '0';
      const nameContent = document.createElement('span');
      nameContent.className = 'marquee-content';
      const parsedName = parseColorMarkup(st.name);
      const parsedEn = parseColorMarkup(st.en);
      nameContent.innerHTML = parsedName;
      nameBox.appendChild(nameContent);
      const enBox = document.createElement('div');
      enBox.className = 'marquee-box';
      enBox.style.fontSize = '14px';
      enBox.style.color = 'var(--contrast-color)';
      enBox.style.opacity = '0.8';
      enBox.style.fontWeight = 'bold';
      enBox.style.width = '100%';
      enBox.style.maxWidth = '100%';
      enBox.style.minWidth = '0';
      const enContent = document.createElement('span');
      enContent.className = 'marquee-content';
      enContent.innerHTML = parsedEn;
      enBox.appendChild(enContent);
      wrapper.appendChild(nameBox);
      wrapper.appendChild(enBox);
      setTimeout(() => {
        if (nameContent.offsetWidth > nameBox.offsetWidth) {
          const segmentW = nameContent.offsetWidth;
          const gapHtml = '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
          nameContent.innerHTML = `${parsedName}${gapHtml}${parsedName}`;
          nameContent.classList.add('scrolling');
          const totalW = nameContent.offsetWidth;
          const shift = totalW - segmentW;
          nameContent.style.setProperty('--marquee-distance', `${shift}px`);
          let dur = (shift + 50) / 50;
          if (dur < 3) dur = 3;
          nameContent.style.animationDuration = `${dur}s`;
        }
        if (enContent.offsetWidth > enBox.offsetWidth) {
          const segmentW = enContent.offsetWidth;
          const gapHtml = '&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;';
          enContent.innerHTML = `${parsedEn}${gapHtml}${parsedEn}`;
          enContent.classList.add('scrolling');
          const totalW = enContent.offsetWidth;
          const shift = totalW - segmentW;
          enContent.style.setProperty('--marquee-distance', `${shift}px`);
          let dur = (shift + 50) / 40;
          if (dur < 3) dur = 3;
          enContent.style.animationDuration = `${dur}s`;
        }
      }, 0);
      return wrapper;
    };
    
    // 只有在内容改变时才重新渲染终点站
    if (terminalInfoChanged) {
      if (meta.mode === 'loop') {
        const dirMap = { outer: '外环运行', inner: '内环运行' };
        const iconClass = meta.dirType === 'outer' ? 'fas fa-redo' : 'fas fa-undo';
        const anim = meta.dirType === 'outer' ? 'spin-outer 3s linear infinite' : 'spin-inner 3s linear infinite';
        termBox.innerHTML = `
          <div style="display:flex; align-items:center; gap:15px; height:100%;">
            <div style="width: 54px; height: 54px; background: var(--contrast-color); border-radius: 50%; display: flex; justify-content: center; align-items: center; box-shadow: 0 2px 5px rgba(0,0,0,0.2); flex-shrink: 0;">
              <i class="${iconClass}" style="font-size: 38px; color: var(--theme); animation: ${anim};"></i>
            </div>
            <div style="display:flex; flex-direction:column; align-items:flex-start; justify-content:center;">
              <div style="font-size:36px; font-weight:900; color:var(--contrast-color); line-height:1.1;">${dirMap[meta.dirType] || '--'}</div>
              <div style="font-size:14px; font-weight:bold; color:var(--contrast-color); opacity:0.8;">${meta.dirType ? meta.dirType.toUpperCase() + ' LOOP' : '--'}</div>
            </div>
          </div>
        `;
      } else {
        // 重新获取站点（已经在上面计算过，但需要在这里使用）
        const getFirst = () => {
          for (let i = 0; i < sts.length; i++) if (!sts[i].skip) return sts[i];
          return sts[0];
        };
        const getLast = () => {
          for (let i = sts.length - 1; i >= 0; i--) if (!sts[i].skip) return sts[i];
          return sts[sts.length - 1];
        };
        let startSt = getFirst();
        let termSt = getLast();
        if (meta.startIdx !== undefined && meta.startIdx !== -1) {
          const s = sts[meta.startIdx];
          if (s) startSt = s;
        }
        if (meta.termIdx !== undefined && meta.termIdx !== -1) {
          const t = sts[meta.termIdx];
          if (t) termSt = t;
        }
        let arrowHTML = '';
        //右侧顶部三角
        if (meta.dirType === 'up' || meta.dirType === 'outer') {
          arrowHTML = `
            <i class="fas fa-chevron-right a1"></i>
            <i class="fas fa-chevron-right a2"></i>
            <i class="fas fa-chevron-right a3"></i>
            <i class="fas fa-chevron-right a4"></i>
            <i class="fas fa-chevron-right a5"></i>
          `;
        } else {
          // 左向箭头沿显示方向推进：右侧先亮，最后整体一起熄灭
          arrowHTML = `
            <i class="fas fa-chevron-left a5"></i>
            <i class="fas fa-chevron-left a4"></i>
            <i class="fas fa-chevron-left a3"></i>
            <i class="fas fa-chevron-left a2"></i>
            <i class="fas fa-chevron-left a1"></i>
          `;
        }
        termBox.appendChild(createScrollBlock(startSt));
        const arrows = document.createElement('div');
        arrows.className = 'route-arrows';
        arrows.innerHTML = arrowHTML;
        termBox.appendChild(arrows);
        termBox.appendChild(createScrollBlock(termSt));
      }
    }
    let targetSt;
    let isArriving = (rt.state === 0);
    let isAtTerm = false;
    if (meta.mode !== 'loop') {
      let checkNext;
      if (meta.mode === 'loop') {
        checkNext = meta.dirType === 'outer' ? getNextValidSt(rt.idx, 1, appData) : getNextValidSt(rt.idx, -1, appData);
      } else {
        checkNext = (meta.dirType === 'up' || meta.dirType === 'outer') ? getNextValidSt(rt.idx, 1, appData) : getNextValidSt(rt.idx, -1, appData);
      }
      if (checkNext === rt.idx && !isArriving) {
        isAtTerm = true;
      }
    }
    // 计算下一站索引
    let nextIdx;
    if (meta.mode === 'loop') {
      nextIdx = (meta.dirType === 'outer') ? getNextValidSt(rt.idx, 1, appData) : getNextValidSt(rt.idx, -1, appData);
    } else {
      nextIdx = (meta.dirType === 'up' || meta.dirType === 'outer') ? getNextValidSt(rt.idx, 1, appData) : getNextValidSt(rt.idx, -1, appData);
    }
    
    // 检查是否是终点站
    // 1. 如果 getNextValidSt 返回当前索引，说明已到达边界
    // 2. 根据方向和短交路设置判断终点站
    let terminalIdx = -1;
    if (meta.termIdx !== undefined && meta.termIdx !== -1 && meta.startIdx !== undefined && meta.startIdx !== -1) {
      // 有短交路设置：根据方向判断终点
      if (meta.dirType === 'up' || meta.dirType === 'outer') {
        terminalIdx = parseInt(meta.termIdx);
      } else {
        terminalIdx = parseInt(meta.startIdx);
      }
    } else if (meta.termIdx !== undefined && meta.termIdx !== -1) {
      terminalIdx = parseInt(meta.termIdx);
    } else if (meta.startIdx !== undefined && meta.startIdx !== -1) {
      terminalIdx = parseInt(meta.startIdx);
    } else {
      // 没有短交路设置：根据方向判断终点
      if (meta.dirType === 'up' || meta.dirType === 'outer') {
        terminalIdx = sts.length - 1;
      } else {
        terminalIdx = 0;
      }
    }
    
    const isTerminal = (nextIdx === rt.idx) || (terminalIdx !== -1 && rt.idx === terminalIdx);
    
    if (isArriving) {
      // 到达站：显示下一站（因为当前站正在到达，下一站是即将到达的站）
      // 如果下一站存在，显示下一站；否则显示当前站
      if (!isTerminal && nextIdx !== rt.idx && nextIdx >= 0 && nextIdx < sts.length) {
        targetSt = sts[nextIdx];
        if (nextLbl) nextLbl.innerHTML = '下一站:<br><span class="en">Next Station:</span>';
      } else {
        targetSt = sts[rt.idx];
        if (nextLbl) nextLbl.innerHTML = '到达站:<br><span class="en">Arriving Station:</span>';
      }
    } else {
      // 非到达状态：显示下一站或终点站
      if (isTerminal) {
        targetSt = sts[rt.idx];
        if (nextLbl) nextLbl.innerHTML = '终点站:<br><span class="en">Terminal Station:</span>';
      } else {
        targetSt = sts[nextIdx];
        if (nextLbl) nextLbl.innerHTML = '下一站:<br><span class="en">Next Station:</span>';
      }
    }
    const nextStBox = locateId('d-next-st');
    if (!nextStBox || !targetSt) return;
    const currentStationKey = (
      (targetSt.id !== undefined && targetSt.id !== null) ? targetSt.id :
      (targetSt.idx !== undefined && targetSt.idx !== null) ? targetSt.idx :
      `${targetSt.name || ''}||${targetSt.en || ''}`
    );

    // 到达站模式下：当线路图切到站名视图（asViewMode 由 0 -> 1）时强制刷新滚动
    const forceRefreshByView =
      isArriving &&
      lastTopBarNextMarqueeInfo.asViewMode !== asViewMode &&
      asViewMode === 1;

    const nextMarqueeNeedsUpdate =
      lastTopBarNextMarqueeInfo.stationKey === null ||
      lastTopBarNextMarqueeInfo.stationKey !== currentStationKey ||
      lastTopBarNextMarqueeInfo.metaMode !== meta.mode ||
      lastTopBarNextMarqueeInfo.dirType !== meta.dirType ||
      lastTopBarNextMarqueeInfo.cn !== (targetSt.name || '') ||
      lastTopBarNextMarqueeInfo.en !== (targetSt.en || '') ||
      lastTopBarNextMarqueeInfo.isTerminal !== isTerminal ||
      forceRefreshByView;

    if (nextMarqueeNeedsUpdate) {
      // 复用已存在的 marquee DOM，只替换文字；避免清空容器导致顶栏宽高重新测量而跳动
      const parts = ensureHeaderMarquee(nextStBox);
      applyHeaderMarqueeText(
        parts,
        parseColorMarkup(targetSt.name),
        parseColorMarkup(targetSt.en)
      );

      // 更新缓存
      lastTopBarNextMarqueeInfo.stationKey = currentStationKey;
      lastTopBarNextMarqueeInfo.cn = targetSt.name || '';
      lastTopBarNextMarqueeInfo.en = targetSt.en || '';
      lastTopBarNextMarqueeInfo.metaMode = meta.mode;
      lastTopBarNextMarqueeInfo.dirType = meta.dirType;
      lastTopBarNextMarqueeInfo.isArriving = isArriving;
      lastTopBarNextMarqueeInfo.isTerminal = isTerminal;
    }

    // 即使不更新，也要同步当前视图模式，便于判断 0 -> 1 的切换
    lastTopBarNextMarqueeInfo.asViewMode = asViewMode;
    const mapBox = locateId('d-map');
    if (!mapBox) return;
    if (meta.mode === 'linear') drawLinear(mapBox, sts, meta);
    else drawRing(mapBox, sts, meta);
  };

  const renderArrivalScreen = (sts, meta) => {
    const effectiveIdx = getEffectiveStopIdxForDisplay(rt.idx, appData);
    const st = sts[effectiveIdx];
    if (!st) return;
    
    // 更新顶栏中间的到达站显示
    const nextLbl = locate('.h-next .lbl');
    const nextStBox = locateId('d-next-st');
    if (nextLbl && nextStBox) {
      let isTerminal = false;
      // 检查是否是终点站
      if (meta.mode !== 'loop') {
        let nextIdx;
        if (meta.dirType === 'up' || meta.dirType === 'outer') {
          nextIdx = getNextValidSt(effectiveIdx, 1, appData);
        } else {
          nextIdx = getNextValidSt(effectiveIdx, -1, appData);
        }
        // 检查是否是终点站
        // 1. 如果 getNextValidSt 返回当前索引，说明已到达边界
        // 2. 根据方向和短交路设置判断终点站
        let terminalIdx = -1;
        if (meta.termIdx !== undefined && meta.termIdx !== -1 && meta.startIdx !== undefined && meta.startIdx !== -1) {
          // 有短交路设置：根据方向判断终点
          if (meta.dirType === 'up' || meta.dirType === 'outer') {
            terminalIdx = parseInt(meta.termIdx);
          } else {
            terminalIdx = parseInt(meta.startIdx);
          }
        } else if (meta.termIdx !== undefined && meta.termIdx !== -1) {
          terminalIdx = parseInt(meta.termIdx);
        } else if (meta.startIdx !== undefined && meta.startIdx !== -1) {
          terminalIdx = parseInt(meta.startIdx);
        } else {
          // 没有短交路设置：根据方向判断终点
          if (meta.dirType === 'up' || meta.dirType === 'outer') {
            terminalIdx = sts.length - 1;
          } else {
            terminalIdx = 0;
          }
        }
        
        isTerminal = (nextIdx === effectiveIdx) || (terminalIdx !== -1 && effectiveIdx === terminalIdx);
      }
      
      if (isTerminal) {
        nextLbl.innerHTML = '终点站:<br><span class="en">Terminal Station:</span>';
      } else {
        nextLbl.innerHTML = '到达站:<br><span class="en">Arriving Station:</span>';
      }
      
      // 到达站模式下顶栏滚动（中英文 marquee）做缓存：避免频繁重建导致动画被打断
      // 但当线路图切换到站名视图（asViewMode 由 0 -> 1）时强制刷新滚动
      const currentStationKey = (
        (st.id !== undefined && st.id !== null) ? st.id :
        (st.idx !== undefined && st.idx !== null) ? st.idx :
        `${st.name || ''}||${st.en || ''}`
      );
      const forceRefreshByView =
        lastTopBarNextMarqueeInfo.asViewMode !== asViewMode &&
        asViewMode === 1;
      const shouldReRenderMarquee =
        lastTopBarNextMarqueeInfo.stationKey === null ||
        lastTopBarNextMarqueeInfo.stationKey !== currentStationKey ||
        lastTopBarNextMarqueeInfo.metaMode !== meta.mode ||
        lastTopBarNextMarqueeInfo.dirType !== meta.dirType ||
        lastTopBarNextMarqueeInfo.cn !== (st.name || '') ||
        lastTopBarNextMarqueeInfo.en !== (st.en || '') ||
        lastTopBarNextMarqueeInfo.isTerminal !== isTerminal ||
        forceRefreshByView;

      if (shouldReRenderMarquee) {
        // 复用 marquee DOM，只替换文字，避免到站/发车切换时重新测量造成跳动
        const parts = ensureHeaderMarquee(nextStBox);
        applyHeaderMarqueeText(
          parts,
          parseColorMarkup(st.name),
          parseColorMarkup(st.en)
        );

        // 更新缓存（仅当需要重建滚动时）
        lastTopBarNextMarqueeInfo.stationKey = currentStationKey;
        lastTopBarNextMarqueeInfo.cn = st.name || '';
        lastTopBarNextMarqueeInfo.en = st.en || '';
        lastTopBarNextMarqueeInfo.metaMode = meta.mode;
        lastTopBarNextMarqueeInfo.dirType = meta.dirType;
        lastTopBarNextMarqueeInfo.isArriving = true;
        lastTopBarNextMarqueeInfo.isTerminal = isTerminal;
        lastTopBarNextMarqueeInfo.asViewMode = asViewMode;
      }
    }

    const doorCn = locateId('as-door-msg-cn');
    const doorEn = locateId('as-door-msg-en');
    const doorPanel = root.querySelector('.as-door-img.door-indicator');
    const doorNoOpenIcon = root.querySelector('.as-door-img .door-no-open-icon');
    const lArrow = root.querySelector('.l-arrow');
    const rArrow = root.querySelector('.r-arrow');

    // 旧版箭头样式统一清理（模板中已移除，保留防御性代码）
    if (lArrow) lArrow.classList.remove('active');
    if (rArrow) rArrow.classList.remove('active');
    // 根据车站 turnback 设置计算有效开门侧
    const invertDoor = (door) => {
      if (!door) return 'left';
      if (door === 'left') return 'right';
      if (door === 'right') return 'left';
      return door; // “双侧”或其他保持原样
    };

    // 到站页每次重绘都按当前方向重新计算，避免 5 秒轮播后退回切换前方向
    // 注意：station.dock 表示“仅上行/仅下行/双向停靠”，不是开门侧，不能作为 door 的回退值。
    const baseDoor = (st.door || st._effectiveDoor || 'left');
    const turnbackRaw = String(st.turnback ?? '').trim().toLowerCase();
    const turnbackType = (st.turnback === true || turnbackRaw === 'pre')
      ? 'pre'
      : (turnbackRaw === 'post' ? 'post' : 'none');
    const dirType = String(meta.dirType || meta.direction || '').trim().toLowerCase();
    const isDownbound = dirType === 'down' || dirType === 'inner';
    let effectiveDoor = baseDoor;
    const appliedFlip = turnbackType === 'pre' && baseDoor !== 'both' && isDownbound;
    if (appliedFlip) {
      effectiveDoor = invertDoor(baseDoor);
    }

    // === 虚拟定位 + 开门提示（与显示器3 对齐的门逻辑） ===
    const actualSide = effectiveDoor; // 真实有效开门侧：left / right / both
    const virtualSide = display1VirtualPosition || 'center'; // 屏幕虚拟朝向：left / right / center

    let doorPresentation = {
      mode: 'this',        // this / both / left / right / opposite
      layout: 'left',      // left / right / center
      cn: '本侧开门',
      en: 'Doors will be opened on this side',
      showForbidden: false // 是否显示禁用图标
    };

    if (actualSide === 'both') {
      doorPresentation = {
        mode: 'both',
        layout: 'center',
        cn: '双侧开门',
        en: 'Doors will be opened on both sides',
        showForbidden: false
      };
    } else if (virtualSide === 'center') {
      if (actualSide === 'left') {
        doorPresentation = {
          mode: 'left',
          layout: 'left',
          cn: '左侧开门',
          en: 'Doors will be opened on the left side',
          showForbidden: false
        };
      } else if (actualSide === 'right') {
        doorPresentation = {
          mode: 'right',
          layout: 'right',
          cn: '右侧开门',
          en: 'Doors will be opened on the right side',
          showForbidden: false
        };
      } else {
        doorPresentation = {
          mode: 'this',
          layout: 'center',
          cn: '本侧开门',
          en: 'Doors will be opened on this side',
          showForbidden: false
        };
      }
    } else if (actualSide === 'left' || actualSide === 'right') {
      const sameSide = actualSide === virtualSide;
      if (sameSide) {
        doorPresentation = {
          mode: 'this',
          layout: actualSide,
          cn: '本侧开门',
          en: 'Doors will be opened on this side',
          showForbidden: false
        };
      } else {
        doorPresentation = {
          mode: 'opposite',
          layout: actualSide,
          cn: '对侧开门',
          en: 'Doors will be opened on the opposite side',
          showForbidden: true
        };
      }
    } else {
      doorPresentation = {
        mode: 'this',
        layout: virtualSide === 'right' ? 'right' : 'left',
        cn: '本侧开门',
        en: 'Doors will be opened on this side',
        showForbidden: false
      };
    }

    if (doorCn) doorCn.innerText = doorPresentation.cn;
    if (doorEn) doorEn.innerText = doorPresentation.en;

    // 调试开关：localStorage.setItem('metro_pids_debug_turnback_door', '1')
    try {
      const isDebug =
        typeof window !== 'undefined' &&
        !!window.localStorage &&
        window.localStorage.getItem('metro_pids_debug_turnback_door') === '1';
      if (isDebug) {
        console.warn('[turnback-door][display-1][arrival-screen]', {
          idx: effectiveIdx,
          stationName: st?.name || '',
          dirType: meta?.dirType || meta?.direction || '',
          turnback: st?.turnback,
          turnbackType,
          stationDoor: st?.door || '',
          stationDock: st?.dock || '',
          stationEffectiveDoor: st?._effectiveDoor || '',
          appliedFlip,
          computedEffectiveDoor: effectiveDoor,
          actualSide,
          virtualSide,
          presentationMode: doorPresentation?.mode || '',
          presentationLayout: doorPresentation?.layout || '',
          showForbidden: !!doorPresentation?.showForbidden
        });
      }
    } catch (e) {}

    // 按模式切换门片动画 class
    if (doorPanel) {
      doorPanel.classList.remove('mode-this', 'mode-both', 'mode-left', 'mode-right', 'mode-opposite');
      const modeClass = `mode-${doorPresentation.mode}`;
      doorPanel.classList.add(modeClass);
    }

    // 禁用图标显示控制（对侧开门时高亮“禁止开门”标记）
    if (doorNoOpenIcon) {
      doorNoOpenIcon.style.display = doorPresentation.showForbidden ? 'block' : 'none';
    }
    // 车门主体区域填充逻辑（已关闭，统一使用 CSS 默认样式）
    // try {
    //   if (doorPanel) {
    //     const leafBodies = doorPanel.querySelectorAll('.leaf-body');
    //     leafBodies.forEach((el) => {
    //       el.style.fill = 'var(--theme)';
    //     });
    //   }
    // } catch (e) {
    //   // 忽略车门填充异常，避免影响主流程
    // }
    // 上下行提示
    if (st.dock && st.dock !== 'both') {
      if (st.dock === 'up') {
        if (doorCn) doorCn.innerText += '\n(仅上行停靠)';
        if (doorEn) doorEn.innerText += '\n(Only dock for upbound trains)';
      } else if (st.dock === 'down') {
        if (doorCn) doorCn.innerText += '\n(仅下行停靠)';
        if (doorEn) doorEn.innerText += '\n(Only dock for downbound trains)';
      }
    }
    const mapPanel = root.querySelector('.as-panel-right');
    if (!mapPanel) return;
    if (asViewMode === 1) {
      mapPanel.innerHTML = '';
      mapPanel.style.display = 'flex';
      mapPanel.style.flexDirection = 'column';
      mapPanel.style.justifyContent = 'center';
      mapPanel.style.alignItems = 'center';
      mapPanel.style.padding = '0';
      mapPanel.style.overflowX = 'hidden';
      const len = st.name.length;
      let cnSize = 140;
      if (len === 4) cnSize = 130;
      else if (len >= 5 && len <= 7) cnSize = 130;
      else if (len > 7) cnSize = 70;
      const enSize = Math.max(30, cnSize * 0.5);
      const parsedName = parseColorMarkup(st.name);
      const parsedEn = parseColorMarkup(st.en);
      mapPanel.innerHTML = `
        <div style="font-size: ${cnSize}px; font-weight: 900; color: #000; line-height: 1.2; letter-spacing: 5px; text-align: center;">${parsedName}</div>
        <div style="font-size: ${enSize}px; font-weight: bold; color: #666; font-family: Arial, sans-serif; margin-top: 20px; text-align: center; max-width: 95%; word-wrap: break-word;">${parsedEn}</div>
      `;
      return;
    }
    mapPanel.style.display = 'block';
    mapPanel.style.padding = '0 20px';
    mapPanel.style.overflowX = 'hidden';
    mapPanel.style.overflowY = 'hidden';
    mapPanel.style.touchAction = 'none';
    mapPanel.style.alignItems = 'center';
    const box = document.createElement('div');
    box.className = 'l-box';
    box.style.minWidth = '100%';
    
    // 创建track容器（用于放置独立的线段）
    const trackContainer = document.createElement('div');
    trackContainer.className = 'track-double';
    trackContainer.style.position = 'absolute';
    trackContainer.style.left = '0';
    trackContainer.style.width = '100%';
    trackContainer.style.top = '50%';
    trackContainer.style.transform = 'translateY(-50%)';
    trackContainer.style.height = '18px';
    trackContainer.style.border = 'none';
    trackContainer.style.zIndex = '0';
    
    // 如果没有箭头（站点数 <= 1），不显示线路条
    // 注意：这里先创建 trackContainer，在后面渲染箭头后再判断是否显示
    box.appendChild(trackContainer);
    /* lift the entire track + nodes group up slightly */
    box.style.transform = 'translateY(-22px)';
    const nextStep = (meta.dirType === 'up' || meta.dirType === 'outer') ? 1 : -1;
    const prevStep = -nextStep;
    const getNextRaw = (idx, step) => {
      let next = idx + step;
      const len = sts.length;
      const metaStart = (meta.startIdx !== undefined && meta.startIdx !== -1) ? parseInt(meta.startIdx) : 0;
      const metaTerm = (meta.termIdx !== undefined && meta.termIdx !== -1) ? parseInt(meta.termIdx) : len - 1;
      const minIdx = Math.min(metaStart, metaTerm);
      const maxIdx = Math.max(metaStart, metaTerm);
      if (meta.mode === 'loop') {
        if (next >= len) next = 0;
        if (next < 0) next = len - 1;
        return next;
      }
      if (next > maxIdx || next < minIdx) return idx;
      return next;
    };
    const displaySts = [];
    const curr = effectiveIdx;
    
    // 根据系统缩放比例和分辨率计算最大显示站点数
    // 获取缩放因子（devicePixelRatio，例如 1.0 = 100%, 1.25 = 125%, 2.0 = 200%, 2.5 = 250%, 3.0 = 300%）
    const { scaleFactor, physicalWidth, physicalHeight } = getAdaptiveRenderMetrics();
    
    // 检测是否为4K或2K分辨率
    // 注意：在Electron中，window.screen.width/height 返回的是逻辑像素，需要考虑缩放
    // 使用 window.screen.width 和 window.screen.height 获取屏幕分辨率
    const screenWidth = window.screen.width;
    const screenHeight = window.screen.height;
    
    // 4K分辨率判断：物理宽度3800-3900，高度2100-2200（覆盖3840×2160等4K分辨率）
    const is4KResolution = physicalWidth >= 3800 && physicalWidth <= 3900 && 
                           physicalHeight >= 2100 && physicalHeight <= 2200;
    
    // 2K分辨率判断：物理宽度2500-2600，高度1400-1500（覆盖2560×1440等2K分辨率）
    const is2KResolution = physicalWidth >= 2500 && physicalWidth <= 2600 && 
                           physicalHeight >= 1400 && physicalHeight <= 1500;
    
    let targetTotal = 7; // 默认7站（100%缩放）
    
    // 4K分辨率特殊处理
    if (is4KResolution) {
      if (scaleFactor >= 3.0) {
        targetTotal = 5; // 4K 300%缩放：最多显示5站
      } else if (scaleFactor >= 2.5) {
        targetTotal = 5; // 4K 250%缩放：最多显示5站
      } else if (scaleFactor >= 2.0) {
        targetTotal = 6; // 4K 200%缩放：最多显示6站
      } else if (scaleFactor >= 1.25) {
        targetTotal = 7; // 4K 125%缩放：最多显示7站
      } else {
        targetTotal = 7; // 4K 100%缩放：最多显示7站
      }
    } else if (is2KResolution) {
      // 2K分辨率特殊处理
      if (scaleFactor >= 1.75) {
        targetTotal = 6; // 2K 175%缩放：最多显示6站
      } else if (scaleFactor >= 1.5) {
        targetTotal = 6; // 2K 150%缩放：最多显示6站
      } else if (scaleFactor >= 1.25) {
        targetTotal = 7; // 2K 125%缩放：最多显示7站
      } else {
        targetTotal = 7; // 2K 100%缩放：最多显示7站
      }
    } else {
      // 非4K/2K分辨率，使用原有逻辑
      if (scaleFactor >= 1.75) {
        targetTotal = 4; // 175%及以上缩放：最多显示4站
      } else if (scaleFactor >= 1.5) {
        targetTotal = 5; // 150%缩放：最多显示5站
      } else if (scaleFactor >= 1.25) {
        targetTotal = 6; // 125%缩放：最多显示6站
      } else {
        targetTotal = 7; // 100%缩放：默认7站
      }
    }
    
    const metaStart = (meta.startIdx !== undefined && meta.startIdx !== -1) ? parseInt(meta.startIdx) : 0;
    const metaTerm = (meta.termIdx !== undefined && meta.termIdx !== -1) ? parseInt(meta.termIdx) : sts.length - 1;
    const minIdx = Math.min(metaStart, metaTerm);
    const maxIdx = Math.max(metaStart, metaTerm);
    const futureSts = [];
    const pastSts = [];
    let temp = curr;
    for (let i = 0; i < 5; i++) {
      const next = getNextRaw(temp, nextStep);
      if (next === temp || next === curr) break;
      if (next < minIdx || next > maxIdx) break;
      futureSts.push(sts[next]);
      temp = next;
    }
    temp = curr;
    const minPast = 2;
    for (let i = 0; i < minPast; i++) {
      const prev = getNextRaw(temp, prevStep);
      if (prev === temp || prev === curr || futureSts.includes(sts[prev])) break;
      if (prev < minIdx || prev > maxIdx) break;
      pastSts.push(sts[prev]);
      temp = prev;
    }
    const neededPast = Math.max(0, targetTotal - 1 - futureSts.length);
    let morePastNeeded = neededPast - pastSts.length;
    temp = pastSts.length > 0 ? sts.indexOf(pastSts[pastSts.length - 1]) : curr;
    for (let i = 0; i < morePastNeeded; i++) {
      const prev = getNextRaw(temp, prevStep);
      if (prev === temp || prev === curr || pastSts.includes(sts[prev]) || futureSts.includes(sts[prev])) break;
      if (prev < minIdx || prev > maxIdx) break;
      pastSts.push(sts[prev]);
      temp = prev;
    }
    let currentTotal = 1 + futureSts.length + pastSts.length;
    if (currentTotal < targetTotal) {
      const neededFuture = targetTotal - currentTotal;
      let lastFutureIdx = sts.indexOf(futureSts.length > 0 ? futureSts[futureSts.length - 1] : sts[curr]);
      temp = lastFutureIdx;
      for (let i = 0; i < neededFuture; i++) {
        const next = getNextRaw(temp, nextStep);
        if (next === temp || next === curr || futureSts.includes(sts[next]) || pastSts.includes(sts[next])) break;
        if (next < minIdx || next > maxIdx) break;
        futureSts.push(sts[next]);
        temp = next;
      }
    }
    currentTotal = 1 + pastSts.length + futureSts.length;
    if (currentTotal > targetTotal) {
      let overflow = currentTotal - targetTotal;
      while (overflow > 0 && futureSts.length > 0) {
        futureSts.pop();
        overflow--;
      }
      while (overflow > 0 && pastSts.length > minPast) {
        pastSts.pop();
        overflow--;
      }
    }
    pastSts.reverse();
    displaySts.push(...pastSts, sts[curr], ...futureSts);
    const isReversed = (meta.dirType === 'down' || meta.dirType === 'inner');
    if (isReversed) displaySts.reverse();
    
    // 计算当前高亮范围（包含下一站/目标站）
    // 在到达站页面，目标站应该是下一站（无论 rt.state 是什么）
    let targetIdx = (meta.dirType === 'up' || meta.dirType === 'outer') ? getNextValidSt(rt.idx, 1, appData) : getNextValidSt(rt.idx, -1, appData);
    // 如果获取下一站失败（例如已到终点），使用当前站
    if (targetIdx === rt.idx) {
      targetIdx = rt.idx;
    }
    
    // 计算高亮范围（与 drawLinear 保持一致）
    // 上行方向：从当前位置到终点站；下行方向：从起点站到目标站
    const highlightStartIdx = (meta.dirType === 'up' || meta.dirType === 'outer') ? Math.max(rt.idx, minIdx) : minIdx;
    // 对于下行方向，高亮范围应该包含到目标站的线段
    // 线段 i 表示从站点 i 到站点 i+1，所以如果目标站点是 targetIdx，线段 targetIdx-1 应该高亮
    // 因此 highlightEndIdx 应该是 targetIdx + 1（线段索引小于 targetIdx + 1 时高亮）
    // 对于上行方向，需要包含到最后一站的线段，所以应该是 maxIdx + 1（线段索引小于 maxIdx + 1 时高亮，包含从 maxIdx-1 到 maxIdx 的线段）
    const highlightEndIdx = (meta.dirType === 'up' || meta.dirType === 'outer') ? maxIdx + 1 : Math.min(targetIdx + 1, maxIdx + 1);
    
    
    // 为每两个相邻站点创建独立的线段（基于displaySts）
    for (let i = 0; i < displaySts.length - 1; i++) {
      const st1 = displaySts[i];
      const st2 = displaySts[i + 1];
      if (!st1 || !st2) continue;
      
      const st1Idx = sts.indexOf(st1);
      const st2Idx = sts.indexOf(st2);
      
      // 判断线段颜色（已关闭暂缓车站检查，暂缓车站之间也正常显示主题色高亮）
      // const isBothSkipped = (st1.skip && st2.skip); // 连续暂缓车站（已禁用）
      // const isSegmentGray = (st1.skip || st2.skip); // 任一站点是暂缓车站（已禁用）
      
      // 判断线段是否在高亮范围内
      // 线段在高亮范围内：如果线段的两端都在高亮范围内，或者线段从到达站到目标站
      // 注意：highlightEndIdx 现在是 targetIdx + 1，所以判断条件应该是 st1Idx < highlightEndIdx 和 st2Idx < highlightEndIdx
      const st1InRange = (st1Idx >= highlightStartIdx && st1Idx < highlightEndIdx);
      const st2InRange = (st2Idx >= highlightStartIdx && st2Idx < highlightEndIdx);
      // 特殊处理：从到达站到目标站的线段应该高亮（即使目标站不在高亮范围内）
      const isFromArrivalToTarget = (st1Idx === rt.idx && st2Idx === targetIdx) || (st1Idx === targetIdx && st2Idx === rt.idx);
      // 线段在高亮范围内：如果线段的两端都在高亮范围内，或者是从到达站到目标站的线段
      const isInHighlightRange = (st1InRange && st2InRange) || isFromArrivalToTarget;
      
      // 检查是否在自定义颜色范围内（到达站页面也支持多种颜色）
      let customColor = null;
      if (meta.customColorRanges && Array.isArray(meta.customColorRanges)) {
        for (const range of meta.customColorRanges) {
          const rangeStart = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
          const rangeEnd = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
          const rangeColor = range.color || '#ff0000';
          // 检查线段是否在自定义颜色范围内（线段从st1Idx到st2Idx，需要检查st1Idx是否在范围内）
          if (rangeStart >= 0 && rangeEnd >= 0 && st1Idx >= rangeStart && st1Idx < rangeEnd) {
            customColor = rangeColor;
            break;
          }
        }
      }
      
      // 确定线段颜色
      let segmentColor = '#ccc'; // 默认灰色
      
      // 优先级：高亮范围判断 > 自定义颜色（仅在高亮范围内）> 默认灰色
      // 已关闭暂缓车站检查，暂缓车站之间也正常显示主题色高亮
      // if (isBothSkipped || isSegmentGray) {
      //   // 如果有连续暂缓车站或任一暂缓车站，显示为灰色（最高优先级）（已禁用）
      //   segmentColor = '#ccc';
      // } else 
      if (isInHighlightRange) {
        // 如果线段在高亮范围内，使用自定义颜色或主题色
        if (customColor) {
          // 在高亮范围内，使用自定义颜色
          segmentColor = customColor;
        } else {
          // 在高亮范围内，但没有自定义颜色，使用主题色
          segmentColor = 'var(--theme)';
        }
      } else {
        // 如果线段不在高亮范围内（已过站），显示为灰色
        // 即使有自定义颜色，过站的线段也应该显示为灰色
        segmentColor = '#ccc';
      }
      
      // 调试日志：输出关键线段的高亮判断（包括所有线段，便于排查）
      // 移除调试日志
      
      // 创建线段元素
      const segment = document.createElement('div');
      segment.className = 'track-segment';
      segment.style.height = '18px';
      segment.style.borderTop = '5px solid transparent';
      segment.style.borderBottom = '5px solid transparent';
      segment.style.background = segmentColor;
      
      // 线段位置和宽度将在后面根据布局方式设置
      segment.dataset.segmentIndex = i;
      segment.dataset.station1Idx = st1Idx;
      segment.dataset.station2Idx = st2Idx;
      segment.dataset.displayIdx = i;
      
      trackContainer.appendChild(segment);
    }
    
    // 计算总站点数量（在有效范围内）
    const total = maxIdx - minIdx + 1;
    const MAX_POSITIONS = 7;
    const nodeWidth = 160; // 到达站页面站点宽度
    let positionMap = null; // 站点索引到位置的映射
    
    // 如果开启缩放，检查实际站点数是否小于缩放限制的站点数
    // 使用较小的值来决定是否使用特殊处理逻辑
    const effectiveMaxPositions = Math.min(MAX_POSITIONS, targetTotal);
    
    // 按「实际显示的站数」创建位置映射（与整条线总站数 total 无关）
    const displayCount = displaySts.length;
    if (displayCount <= effectiveMaxPositions) {
      const endPosition = effectiveMaxPositions - 1;
      positionMap = new Map();
      for (let i = 0; i < displayCount; i++) {
        const realIdx = sts.indexOf(displaySts[i]);
        if (i === 0) {
          positionMap.set(realIdx, 0);
        } else if (i === displayCount - 1) {
          positionMap.set(realIdx, endPosition);
        } else {
          const position = displayCount > 1 ? Math.round((i / (displayCount - 1)) * endPosition) : 0;
          positionMap.set(realIdx, position);
        }
      }
    }
    
    // 当实际显示站数 ≤ 7 时使用绝对定位 + arrivalNodeWidth
    if (displayCount <= effectiveMaxPositions && positionMap) {
      box.style.position = 'relative';
      box.style.width = '100%';
      box.style.height = '100%';
      const arrivalLeftPadding = 200;
      box.style.paddingLeft = arrivalLeftPadding + 'px';
      box.style.boxSizing = 'border-box';
      box.style.overflow = 'visible';
      mapPanel.style.paddingLeft = arrivalLeftPadding + 'px';
      mapPanel.style.boxSizing = 'border-box';
      mapPanel.style.overflowX = 'hidden';
      box.style.transform = 'translateY(-90px)';
      // 7 个站与线路条整体左移 50px
      const arrivalOffsetX = -100;
      // 7 站站间距缩小：使用较小站宽，整体更紧凑
      const arrivalNodeWidth = 140;
      
      // 计算track的实际宽度：需要包含终点站的中心位置
      const endPositionIndex = effectiveMaxPositions - 1; // 终点站位置索引（最大位置索引）
      const trackWidth = endPositionIndex * arrivalNodeWidth + arrivalNodeWidth / 2;
      trackContainer.style.width = trackWidth + 'px';
      
      // 计算站点中心位置的辅助函数
      const getStationCenter = (stationIdx, posIndex) => {
        if (stationIdx === minIdx) {
          return arrivalNodeWidth / 2;
        }
        if (stationIdx === maxIdx) {
          return posIndex * arrivalNodeWidth + arrivalNodeWidth / 2;
        }
        return posIndex * arrivalNodeWidth;
      };
      
      // 计算实际显示的站点数量，确保站点均匀分布
      const displayStsCount = displaySts.length;
      
      // 计算可用宽度：从起点站中心到终点站中心
      const startCenter = arrivalNodeWidth / 2; // 起点站中心位置
      const endCenter = trackWidth - arrivalNodeWidth / 2; // 终点站中心位置
      const availableWidth = endCenter - startCenter; // 可用宽度
      
      // 计算每个站点之间的间距（如果只有一个站点，间距为0）
      const spacing = displayStsCount > 1 ? availableWidth / (displayStsCount - 1) : 0;
      const extensionLengthForLayout = spacing;
      const leftRealIdxForLayout = displayStsCount > 0 ? sts.indexOf(displaySts[0]) : -1;
      const rightRealIdxForLayout = displayStsCount > 0 ? sts.indexOf(displaySts[displayStsCount - 1]) : -1;
      const showLeftExtensionForLayout = displayStsCount > 1 && !(leftRealIdxForLayout === minIdx || leftRealIdxForLayout === maxIdx);
      const showRightExtensionForLayout = displayStsCount > 1 && !(rightRealIdxForLayout === minIdx || rightRealIdxForLayout === maxIdx);
      const leftExtraForLayout = extensionLengthForLayout;
      const rightExtraForLayout = extensionLengthForLayout;
      const rightClipSafetyOffset = 20;
      const contentOffsetX = arrivalOffsetX + leftExtraForLayout - rightClipSafetyOffset;
      const extendedTrackWidth = trackWidth + leftExtraForLayout + rightExtraForLayout;
      trackContainer.style.left = contentOffsetX + 'px';
      trackContainer.style.width = extendedTrackWidth + 'px';
      
      displaySts.forEach((stNode, displayIdx) => {
        const realIdx = sts.indexOf(stNode);
        const node = mkNode(stNode, realIdx, 'linear', appData, rt);
        node.dataset.realIdx = String(realIdx);
        
        // 设置绝对定位
        node.style.position = 'absolute';
        
        // 所有站点按均匀间距分布（含首尾），保证站间距一致
        const centerX = startCenter + (displayIdx * spacing);
        if (displayIdx === 0) {
          node.style.left = contentOffsetX + 'px';
          node.style.transform = 'none';
        } else {
          node.style.left = (centerX + contentOffsetX) + 'px';
          node.style.transform = 'translateX(-50%)';
        }
        // 强制覆盖 CSS 中的 width:160px，确保 arrivalNodeWidth 生效
        node.style.setProperty('width', arrivalNodeWidth + 'px', 'important');
        node.style.setProperty('min-width', arrivalNodeWidth + 'px', 'important');
        node.style.setProperty('max-width', arrivalNodeWidth + 'px', 'important');
        
        const dot = node.querySelector('.dot');
        // 判断是否已过站
        const isPassed = node.classList.contains('passed');
        const isStopAllowed = isStopAllowedAtIndex(realIdx, appData);
        
        if (realIdx === rt.idx) {
          if (dot) {
            dot.style.background = '#fff';
            dot.style.boxShadow = 'none';
            if (!isStopAllowed) {
              // 不停靠站按“已过站/暂缓”灰色空心样式显示
              dot.style.setProperty('border-color', '#ccc', 'important');
              dot.style.animation = 'none';
            } else {
              // 到达站圆点：白底 + 主题色描边 + 放大呼吸动画
              const accent = getThemeColorByStationIndex(meta, realIdx, '#00b894');
              dot.style.borderColor = accent;
              dot.style.animation = 'dot-target-scale-pulse 1.1s ease-in-out infinite';
            }
          }
          const name = node.querySelector('.name');
          const en = node.querySelector('.en');
          const highlightNameColor = (stNode && Array.isArray(stNode.xfer) && stNode.xfer.length > 0)
            ? '#c00'
            : getThemeColorByStationIndex(meta, realIdx, '#00b894');
          if (name) name.style.color = highlightNameColor;
          if (en) en.style.color = highlightNameColor;
        } else if (dot) {
          // 如果已过站，使用灰色（保持passed类的样式）
          // 优先检查 passed 类，确保已过站的圆点显示为灰色
          if (isPassed || node.classList.contains('passed') || !isStopAllowed) {
            dot.style.background = '#fff';
            dot.style.setProperty('border-color', '#ccc', 'important');
          } else {
            // 应用自定义颜色范围到圆点边框
            let nodeCustomColor = null;
            if (meta.customColorRanges && Array.isArray(meta.customColorRanges)) {
              for (const range of meta.customColorRanges) {
                const colorRangeStart = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
                const colorRangeEnd = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
                const rangeColor = range.color || '#ff0000';
                // 检查站点是否在自定义颜色范围内
                if (colorRangeStart >= 0 && colorRangeEnd >= 0 && realIdx >= colorRangeStart && realIdx < colorRangeEnd) {
                  nodeCustomColor = rangeColor;
                  break;
                }
              }
            }
            // 如果找到自定义颜色，使用它；否则使用默认主题色
            if (nodeCustomColor) {
              dot.style.borderColor = nodeCustomColor;
            }
          }
        }
        // 到达站页面：换乘站只要未过站，站名始终红色（优先级高）
        if (
          stNode && Array.isArray(stNode.xfer) && stNode.xfer.length > 0 &&
          !(isPassed || node.classList.contains('passed')) &&
          !(stNode && stNode.skip) &&
          isStopAllowedAtIndex(realIdx, appData)
        ) {
          const name = node.querySelector('.name');
          const en = node.querySelector('.en');
          if (name) name.style.color = '#c00';
          if (en) en.style.color = '#c00';
        }
// 到达站 7 个站：站名在圆点下方、倾斜与 C 型一致（-45°），最后一个字对准圆点；英文换行与 C 型一致
        const infoBtm = node.querySelector('.info-btm');
        if (infoBtm) {
          infoBtm.style.position = 'absolute';
          infoBtm.style.textAlign = 'end';
          infoBtm.style.transformOrigin = 'right center';
          infoBtm.style.transform = 'rotate(-45deg)';
          infoBtm.style.top = '60px';
          infoBtm.style.opacity = '0';
          const enEl = infoBtm.querySelector('.en');
          const enWrapWidth = 220;
          if (enEl) {
            enEl.style.writingMode = 'horizontal-tb';
            enEl.style.textOrientation = 'mixed';
            enEl.style.display = 'block';
            enEl.style.flex = 'none';
            enEl.style.width = enWrapWidth + 'px';
            enEl.style.maxWidth = enWrapWidth + 'px';
            enEl.style.minWidth = '0';
            enEl.style.boxSizing = 'border-box';
            enEl.style.textAlign = 'right';
            const enInner = document.createElement('div');
            enInner.className = 'c-type-en-inner';
            enInner.style.display = 'table';
            enInner.style.tableLayout = 'fixed';
            enInner.style.width = enWrapWidth + 'px';
            enInner.style.maxWidth = enWrapWidth + 'px';
            enInner.style.boxSizing = 'border-box';
            enInner.style.textAlign = 'right';
            const enCell = document.createElement('div');
            enCell.style.display = 'table-cell';
            enCell.style.width = enWrapWidth + 'px';
            enCell.style.whiteSpace = 'normal';
            enCell.style.wordBreak = 'normal';
            enCell.style.overflowWrap = 'anywhere';
            enCell.style.textAlign = 'right';
            enCell.style.verticalAlign = 'top';
            const rawHtml = (enEl.innerHTML || '').replace(/\u00A0/g, ' ');
            const plain = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            const words = plain ? plain.split(' ') : [];
            const maxCharsPerLine = 24;
            const lines = [];
            let line = '';
            for (const w of words) {
              const next = line ? line + ' ' + w : w;
              if (next.length <= maxCharsPerLine) {
                line = next;
              } else {
                if (line) lines.push(line);
                line = w;
              }
            }
            if (line) lines.push(line);
            enCell.innerHTML = lines.length ? lines.join('<br>') : rawHtml;
            enEl.innerHTML = '';
            enInner.appendChild(enCell);
            enEl.appendChild(enInner);
          }
          infoBtm.style.width = enWrapWidth + 'px';
          infoBtm.style.maxWidth = enWrapWidth + 'px';
        }
        box.appendChild(node);
      });

      // 设置track容器宽度
      trackContainer.style.width = extendedTrackWidth + 'px';
      
      // 为每个线段设置位置和宽度
      const segments = trackContainer.querySelectorAll('.track-segment');
      segments.forEach(segment => {
        const displayIdx = parseInt(segment.dataset.displayIdx);
        const st1Idx = parseInt(segment.dataset.station1Idx);
        const st2Idx = parseInt(segment.dataset.station2Idx);
        
        // 找到两个站点在displaySts中的索引
        const st1DisplayIdx = displaySts.findIndex(st => sts.indexOf(st) === st1Idx);
        const st2DisplayIdx = displaySts.findIndex(st => sts.indexOf(st) === st2Idx);
        
        if (st1DisplayIdx === -1 || st2DisplayIdx === -1) {
          segment.style.display = 'none';
          return;
        }
        
        // 计算两个站点的中心位置
        let center1, center2;
        
        // 计算两个站点的中心（与节点一致：全部用均匀间距 startCenter + i*spacing）
        center1 = startCenter + (st1DisplayIdx * spacing);
        center2 = startCenter + (st2DisplayIdx * spacing);
        
        const segmentLeft = center1;
        const segmentWidth = center2 - center1;
        
        segment.style.left = segmentLeft + 'px';
        segment.style.width = segmentWidth + 'px';
      });

      // 在左右无首末站时增加补充线路条（含同款箭头）
      const leftRealIdx = leftRealIdxForLayout;
      const rightRealIdx = rightRealIdxForLayout;
      const leftHasTerminal = !showLeftExtensionForLayout;
      const rightHasTerminal = !showRightExtensionForLayout;
      const forwardToRight = !isReversed;
      const leftStationThemeColor = getThemeColorByStationIndex(meta, leftRealIdx, '#00b894');
      const rightStationThemeColor = getThemeColorByStationIndex(meta, rightRealIdx, '#00b894');
      const leftExtensionColor = forwardToRight ? '#ccc' : leftStationThemeColor;
      const rightExtensionColor = forwardToRight ? rightStationThemeColor : '#ccc';
      const extensionLength = extensionLengthForLayout;
      const segmentArrowPairGap = 20;
      const segmentArrowFontSize = '24px';

      const appendSegmentArrowPair = (centerX) => {
        for (let k = 0; k <= 1; k++) {
          const wrapper = document.createElement('div');
          wrapper.className = 'segment-arrow-wrap';
          if (isReversed) wrapper.classList.add('segment-arrow-dir-rev');
          wrapper.style.position = 'absolute';
          const offset = (k === 0) ? -segmentArrowPairGap / 2 : segmentArrowPairGap / 2;
          wrapper.style.left = (centerX + offset) + 'px';
          wrapper.style.zIndex = '3';
          const arrow = document.createElement('div');
          arrow.innerHTML = `<i class="fas fa-chevron-right"></i>`;
          const arrowI = arrow.firstElementChild;
          if (arrowI) arrowI.classList.add('segment-arrow');
          arrow.style.fontSize = segmentArrowFontSize;
          wrapper.appendChild(arrow);
          box.appendChild(wrapper);
        }
      };

      const createSideExtension = (side, color) => {
        const segment = document.createElement('div');
        segment.className = 'track-segment track-segment-extension';
        segment.style.position = 'absolute';
        segment.style.height = '18px';
        segment.style.borderTop = '5px solid transparent';
        segment.style.borderBottom = '5px solid transparent';
        segment.style.background = color;
        segment.style.top = '50%';
        segment.style.transform = 'translateY(-50%)';
        segment.style.zIndex = '0';

        if (side === 'left') {
          segment.style.left = (contentOffsetX + startCenter - extensionLength) + 'px';
        } else {
          segment.style.left = (contentOffsetX + endCenter) + 'px';
        }
        segment.style.width = extensionLength + 'px';
        box.appendChild(segment);

        const arrowCenterBase = side === 'left'
          ? (contentOffsetX + startCenter - extensionLength / 2)
          : (contentOffsetX + endCenter + extensionLength / 2);
        appendSegmentArrowPair(arrowCenterBase);
      };

      if (displaySts.length > 1) {
        if (!leftHasTerminal) createSideExtension('left', leftExtensionColor);
        if (!rightHasTerminal) createSideExtension('right', rightExtensionColor);
      }
      
      // 如果没有箭头（站点数 <= 1），不显示线路条
      if (displaySts.length <= 1) {
        trackContainer.style.display = 'none';
      }
      
      // 计算箭头位置（与节点一致：全部用均匀间距）
      const getArrowPosition = (i) => {
        if (i < 0 || i >= displayStsCount - 1) return 0;
        const currentCenter = startCenter + (i * spacing);
        const nextCenter = startCenter + ((i + 1) * spacing);
        return (currentCenter + nextCenter) / 2;
      };
      
      // 如果没有箭头（站点数 <= 1），不显示线路条
      if (displaySts.length <= 1) {
        trackContainer.style.display = 'none';
      } else {
        for (let i = 0; i < displaySts.length - 1; i++) {
          const st1 = displaySts[i];
          const st2 = displaySts[i + 1];
          if (!st1 || !st2) continue;
          
          const st1Idx = sts.indexOf(st1);
          const st2Idx = sts.indexOf(st2);
          
          // 判断线段是否在高亮范围内（复用之前的逻辑）
          // 注意：highlightEndIdx 现在是 targetIdx + 1，所以判断条件应该是 st1Idx < highlightEndIdx 和 st2Idx < highlightEndIdx
          const st1InRange = (st1Idx >= highlightStartIdx && st1Idx < highlightEndIdx);
          const st2InRange = (st2Idx >= highlightStartIdx && st2Idx < highlightEndIdx);
          const isFromArrivalToTarget = (st1Idx === rt.idx && st2Idx === targetIdx) || (st1Idx === targetIdx && st2Idx === rt.idx);
          const isInHighlightRange = (st1InRange && st2InRange) || isFromArrivalToTarget;
          
          const arrowCenter = getArrowPosition(i);
          // 改为两个箭头，以节点中间为中心对称分布（与 7 站整体右移一致）
          appendSegmentArrowPair(arrowCenter + contentOffsetX);
        }
      }
      mapPanel.replaceChildren(box);
      // 替换后立即同步完成站名定位并显示，避免闪烁（强制 reflow 后设置 left/top）
      void box.offsetHeight;
      const arrivalNameGap = isExternalBrowserRenderMode ? -14 : -8;
      box.querySelectorAll('.l-node').forEach((node) => {
        const infoBtm = node.querySelector('.info-btm');
        const dot = node.querySelector('.dot');
        if (!infoBtm) return;
        const applyLeft = () => {
          if (!node.isConnected) return;
          void infoBtm.offsetHeight;
          const blockWidth = infoBtm.scrollWidth || infoBtm.offsetWidth || 0;
          const nodeRect = node.getBoundingClientRect();
          const dotRect = dot && dot.isConnected ? dot.getBoundingClientRect() : null;
          const dotCenterX = dotRect ? (dotRect.left - nodeRect.left) + (dotRect.width / 2) : (node.offsetWidth / 2);
          infoBtm.style.left = `${dotCenterX - blockWidth}px`;
        };
        applyLeft();
        if (dot && dot.isConnected) {
          const nodeRect = node.getBoundingClientRect();
          const dotRect = dot.getBoundingClientRect();
          infoBtm.style.top = `${dotRect.bottom - nodeRect.top + arrivalNameGap}px`;
        }
        infoBtm.style.opacity = '1';
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            applyLeft();
            try { new ResizeObserver(() => { applyLeft(); }).observe(infoBtm); } catch (e) {}
          });
        });
      });
    } else {
      // 站点数量 > 7 时使用 flexbox，平均分布站间距
      mapPanel.style.paddingLeft = '20px';
      mapPanel.style.boxSizing = '';
      box.style.justifyContent = 'space-between';
      const flexNodeWidth = 160; // 每站固定宽度，保证站心距均匀
    displaySts.forEach((stNode) => {
      const realIdx = sts.indexOf(stNode);
      const node = mkNode(stNode, realIdx, 'linear', appData, rt);
      node.dataset.realIdx = String(realIdx);
      node.style.flex = `0 0 ${flexNodeWidth}px`;
      node.style.width = flexNodeWidth + 'px';
      node.style.minWidth = flexNodeWidth + 'px';
      node.style.maxWidth = flexNodeWidth + 'px';
      const dot = node.querySelector('.dot');
      // 判断是否已过站
      const isPassed = node.classList.contains('passed');
      const isStopAllowed = isStopAllowedAtIndex(realIdx, appData);
      
      if (realIdx === rt.idx) {
        if (dot) {
          dot.style.background = '#fff';
          dot.style.boxShadow = 'none';
          if (!isStopAllowed) {
            dot.style.setProperty('border-color', '#ccc', 'important');
            dot.style.animation = 'none';
          } else {
            // 到达站圆点：白底 + 主题色描边 + 放大呼吸动画
            const accent = getThemeColorByStationIndex(meta, realIdx, '#00b894');
            dot.style.borderColor = accent;
            dot.style.animation = 'dot-target-scale-pulse 1.1s ease-in-out infinite';
          }
        }
        const name = node.querySelector('.name');
        const en = node.querySelector('.en');
        const highlightNameColor = (stNode && Array.isArray(stNode.xfer) && stNode.xfer.length > 0)
          ? '#c00'
          : getThemeColorByStationIndex(meta, realIdx, '#00b894');
        if (name) name.style.color = highlightNameColor;
        if (en) en.style.color = highlightNameColor;
      } else if (dot) {
        // 如果已过站，使用灰色（保持passed类的样式）
        // 优先检查 passed 类，确保已过站的圆点显示为灰色
        if (isPassed || node.classList.contains('passed') || !isStopAllowed) {
          dot.style.background = '#fff';
          dot.style.setProperty('border-color', '#ccc', 'important');
        } else {
          // 应用自定义颜色范围到圆点边框
          let nodeCustomColor = null;
          if (meta.customColorRanges && Array.isArray(meta.customColorRanges)) {
            for (const range of meta.customColorRanges) {
              const colorRangeStart = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
              const colorRangeEnd = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
              const rangeColor = range.color || '#ff0000';
              // 检查站点是否在自定义颜色范围内
              if (colorRangeStart >= 0 && colorRangeEnd >= 0 && realIdx >= colorRangeStart && realIdx < colorRangeEnd) {
                nodeCustomColor = rangeColor;
                break;
              }
            }
          }
          // 如果找到自定义颜色，使用它；否则使用默认主题色
          if (nodeCustomColor) {
            dot.style.borderColor = nodeCustomColor;
          }
        }
      }
      // 到达站页面：换乘站只要未过站，站名始终红色（优先级高）
      if (
        stNode && Array.isArray(stNode.xfer) && stNode.xfer.length > 0 &&
        !(isPassed || node.classList.contains('passed')) &&
        !(stNode && stNode.skip) &&
        isStopAllowedAtIndex(realIdx, appData)
      ) {
        const name = node.querySelector('.name');
        const en = node.querySelector('.en');
        if (name) name.style.color = '#c00';
        if (en) en.style.color = '#c00';
      }
      // 到达站站名在圆点下方、倾斜与 C 型一致（-45°），最后一个字对准圆点
      const infoBtm = node.querySelector('.info-btm');
      if (infoBtm) {
        infoBtm.style.position = 'absolute';
        infoBtm.style.textAlign = 'end';
        infoBtm.style.transformOrigin = 'right center';
        infoBtm.style.transform = 'rotate(-45deg)';
        infoBtm.style.top = '60px';
        infoBtm.style.opacity = '0';
        // 到达站站名动态缩放已关闭
      }
      box.appendChild(node);
    });
    mapPanel.replaceChildren(box);
    void box.offsetHeight;
    const arrivalNameGap = isExternalBrowserRenderMode ? -14 : -8;
    box.querySelectorAll('.l-node').forEach((node) => {
      const infoBtm = node.querySelector('.info-btm');
      const dot = node.querySelector('.dot');
      if (!infoBtm) return;
      const applyLeft = () => {
        if (!node.isConnected) return;
        void infoBtm.offsetHeight;
        const blockWidth = infoBtm.scrollWidth || infoBtm.offsetWidth || 0;
        const nodeRect = node.getBoundingClientRect();
        const dotRect = dot && dot.isConnected ? dot.getBoundingClientRect() : null;
        const dotCenterX = dotRect ? (dotRect.left - nodeRect.left) + (dotRect.width / 2) : (node.offsetWidth / 2);
        infoBtm.style.left = `${dotCenterX - blockWidth}px`;
      };
      applyLeft();
      if (dot && dot.isConnected) {
        const nodeRect = node.getBoundingClientRect();
        const dotRect = dot.getBoundingClientRect();
        infoBtm.style.top = `${dotRect.bottom - nodeRect.top + arrivalNameGap}px`;
      }
      infoBtm.style.opacity = '1';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          applyLeft();
          try { new ResizeObserver(() => { applyLeft(); }).observe(infoBtm); } catch (e) {}
        });
      });
    });
    const nodeEls = Array.from(box.querySelectorAll('.l-node'));
    if (nodeEls.length > 0) {
      const boxRect = box.getBoundingClientRect();
      const centers = nodeEls.map((el) => {
        const r = el.getBoundingClientRect();
        return (r.left - boxRect.left) + (r.width / 2);
      });
      let currNodeIdx = nodeEls.findIndex((el) => Number(el.dataset.realIdx) === rt.idx);
      if (currNodeIdx === -1) currNodeIdx = Math.floor(nodeEls.length / 2);
      const currCenter = centers[currNodeIdx];
      const pct = Math.max(0, Math.min(100, (currCenter / boxRect.width) * 100));
      const travelTerminalIdx = (meta.dirType === 'up' || meta.dirType === 'outer') ? maxIdx : minIdx;
      // 为每个线段设置位置和宽度（基于flexbox布局）
      const segments = trackContainer.querySelectorAll('.track-segment');
      segments.forEach(segment => {
        const displayIdx = parseInt(segment.dataset.displayIdx);
        const st1Idx = parseInt(segment.dataset.station1Idx);
        const st2Idx = parseInt(segment.dataset.station2Idx);
        
        // 找到两个站点在nodeEls中的索引
        const st1NodeIdx = nodeEls.findIndex((el) => Number(el.dataset.realIdx) === st1Idx);
        const st2NodeIdx = nodeEls.findIndex((el) => Number(el.dataset.realIdx) === st2Idx);
        
        if (st1NodeIdx === -1 || st2NodeIdx === -1) {
          segment.style.display = 'none';
          return;
        }
        
        // 计算两个站点的中心位置
        const center1 = centers[st1NodeIdx];
        const center2 = centers[st2NodeIdx];
        
        // 线段从第一个站点中心开始，到第二个站点中心结束
        const segmentLeft = center1;
        const segmentWidth = center2 - center1;
        
        segment.style.left = segmentLeft + 'px';
        segment.style.width = segmentWidth + 'px';
      });
      
      // 设置track容器宽度
      trackContainer.style.width = boxRect.width + 'px';
    }
      // 如果没有箭头（站点数 <= 1），不显示线路条
      if (displaySts.length <= 1) {
        trackContainer.style.display = 'none';
      } else {
    // 为每个线段创建箭头，并根据高亮范围设置颜色
    for (let i = 0; i < displaySts.length - 1; i++) {
      const st1 = displaySts[i];
      const st2 = displaySts[i + 1];
      if (!st1 || !st2) continue;
      
      const st1Idx = sts.indexOf(st1);
      const st2Idx = sts.indexOf(st2);
      
      // 判断线段是否在高亮范围内（复用之前的逻辑）
      // 注意：highlightEndIdx 现在是 targetIdx + 1，所以判断条件应该是 st1Idx < highlightEndIdx 和 st2Idx < highlightEndIdx
      const st1InRange = (st1Idx >= highlightStartIdx && st1Idx < highlightEndIdx);
      const st2InRange = (st2Idx >= highlightStartIdx && st2Idx < highlightEndIdx);
      const isFromArrivalToTarget = (st1Idx === rt.idx && st2Idx === targetIdx) || (st1Idx === targetIdx && st2Idx === rt.idx);
      const isInHighlightRange = (st1InRange && st2InRange) || isFromArrivalToTarget;
      
      const arrowCenter = (i + 1) * 160;
      // 改为两个箭头，以节点中间为中心对称分布
      for (let k = 0; k <= 1; k++) {
        const wrapper = document.createElement('div');
        wrapper.style.position = 'absolute';
        // 计算箭头位置：第一个向左偏移 spacing/2，第二个向右偏移 spacing/2
        const offset = (k === 0) ? -20 / 2 : 20 / 2;
        wrapper.style.left = (arrowCenter + offset) + 'px';
        wrapper.style.zIndex = '3';
        wrapper.className = 'segment-arrow-wrap';
        if (isReversed) wrapper.classList.add('segment-arrow-dir-rev');
        const arrow = document.createElement('div');
        arrow.innerHTML = `<i class="fas fa-chevron-right"></i>`;
        const arrowI = arrow.firstElementChild;
        if (arrowI) {
          // 到达站页面的箭头都显示为白色
          arrowI.classList.add('segment-arrow');
        }
        arrow.style.fontSize = '24px';
        wrapper.appendChild(arrow);
        box.appendChild(wrapper);
      }
    }
      }
    }
    
    mapPanel.replaceChildren(box);
  };

  const renderWelcomeEndScreen = (sts, meta) => {
    // 欢迎结束页面：空白页面，不显示任何内容
    // 这个页面可以用于欢迎或结束场景
    const welcomeEndBody = root.querySelector('.welcome-end-body');
    if (welcomeEndBody) {
      // 保持空白，或者可以在这里添加自定义内容
      welcomeEndBody.innerHTML = '';
    }
  };

  const drawLinear = (c, sts, m) => {
    c.innerHTML = '';
    c.className = 'btm-map map-l';
    // 若为 C 型布局则增加 paddingBottom 以容纳更多内容
    c.style.paddingBottom = isCTypeLayout() ? '1000px' : '200px';
    
    // 显示器3 不再通过 padding/负 margin 做大幅位移，避免线路条被顶出可视区域
    // 这里保持与其他线性模式一致的 paddingBottom，便于站名排版
    
    const box = document.createElement('div');
    box.className = 'l-box';
    const sIdx = (m.startIdx !== undefined && m.startIdx !== -1) ? parseInt(m.startIdx) : 0;
    const eIdx = (m.termIdx !== undefined && m.termIdx !== -1) ? parseInt(m.termIdx) : sts.length - 1;
    const rangeStart = Math.min(sIdx, eIdx);
    const rangeEnd = Math.max(sIdx, eIdx);
    // 创建track容器（用于放置独立的线段）
    const trackContainer = document.createElement('div');
    trackContainer.className = 'track-double';
    trackContainer.style.position = 'absolute';
    trackContainer.style.left = '0';
    trackContainer.style.width = '100%';
    trackContainer.style.top = '50%';
    trackContainer.style.transform = 'translateY(-50%)';
    trackContainer.style.height = '18px';
    trackContainer.style.border = 'none';
    trackContainer.style.zIndex = '0';
    const total = sts.length;
    
    // 创建位置映射：当站点数量少于27站时，将终点站映射到第27站的位置
    // 这个映射将在后面根据27站的值来填充
    let positionMap = null;
    const BASE_STATION_COUNT = 27; // 固定使用27站作为基准
    
    // 根据系统缩放比例和分辨率计算最大位置数
    // 获取缩放因子（devicePixelRatio，例如 1.0 = 100%, 1.25 = 125%, 2.0 = 200%, 2.5 = 250%）
    const { scaleFactor, physicalWidth, physicalHeight } = getAdaptiveRenderMetrics();
    
    // 检测是否为4K或2K分辨率
    // 注意：window.screen.width 返回的是逻辑像素，需要考虑缩放
    // 在Electron中，window.screen.width返回的是逻辑像素（受缩放影响）
    // 物理分辨率 = 逻辑像素 × devicePixelRatio
    const screenWidth = window.screen.width;
    const screenHeight = window.screen.height;
    
    // 4K分辨率判断：物理宽度3800-3900，高度2100-2200（覆盖3840×2160等4K分辨率）
    const is4KResolution = physicalWidth >= 3800 && physicalWidth <= 3900 && 
                           physicalHeight >= 2100 && physicalHeight <= 2200;
    
    // 2K分辨率判断：物理宽度2500-2600，高度1400-1500（覆盖2560×1440等2K分辨率）
    const is2KResolution = physicalWidth >= 2500 && physicalWidth <= 2600 && 
                           physicalHeight >= 1400 && physicalHeight <= 1500;
    
    let targetMaxPositions = 21; // 默认21个位置（100%缩放）
    
    // 4K分辨率特殊处理
    if (is4KResolution) {
      if (scaleFactor >= 3.0) {
        targetMaxPositions = 15; // 4K 300%缩放：15个位置
      } else if (scaleFactor >= 2.5) {
        targetMaxPositions = 15; // 4K 250%缩放：15个位置
      } else if (scaleFactor >= 1.0) {
        targetMaxPositions = 21; // 4K 100%-249%缩放：21个位置
      } else {
        targetMaxPositions = 21; // 4K 100%以下缩放：21个位置（默认）
      }
    } else if (is2KResolution) {
      // 2K分辨率特殊处理
      if (scaleFactor >= 1.25 && scaleFactor < 1.5) {
        targetMaxPositions = 21; // 2K 125%缩放：21个位置
      } else if (scaleFactor < 1.25) {
        targetMaxPositions = 21; // 2K 100%缩放：21个位置
      } else if (scaleFactor >= 1.5) {
        // 2K 150%及以上缩放
        if (scaleFactor >= 1.75) {
          targetMaxPositions = 17; // 2K 175%缩放：17个位置
        } else {
          targetMaxPositions = 17; // 2K 150%缩放：17个位置
        }
      }
    } else {
      // 非4K/2K分辨率，使用原有逻辑
      if (scaleFactor >= 1.75) {
        targetMaxPositions = 14; // 175%及以上缩放：14个位置
      } else if (scaleFactor >= 1.5) {
        targetMaxPositions = 15; // 150%缩放：15个位置
      } else if (scaleFactor >= 1.25) {
        targetMaxPositions = 17; // 125%缩放：17个位置
      } else {
        targetMaxPositions = 21; // 100%缩放：21个位置
      }
    }
    
    // showAllStations 已废弃：不再支持“显示全部站点”
    const showAllStations = false;
    const MAX_POSITIONS = targetMaxPositions;
    // 直线模式“站间距（含圆点/箭头视觉密度）”基准：越小越紧凑
    let spacing = 70;
    // 密集站线路的视觉缩放系数：1 = 基准（27 站 / 1900px），小于 1 时线路条/圆点/箭头按比例缩小
    let denseScale = 1;
    
    // 计算渐变位置：如果站点数量少于或等于MAX_POSITIONS，使用flexbox布局；否则使用原始计算
    let pStart, pEnd, pCurr;
    
    // 计算当前高亮范围，以及当前站(prevIdx)/下一站(targetIdx)索引
    let targetIdx = rt.idx;
    let prevIdx = -1;
    if (rt.state === 1) {
      // 发车状态：当前站作为 prevIdx，高亮到下一站 targetIdx
      prevIdx = rt.idx;
      targetIdx = (m.dirType === 'up' || m.dirType === 'outer') ? getNextValidSt(rt.idx, 1, appData) : getNextValidSt(rt.idx, -1, appData);
    }
    // 如果获取下一站失败（例如已到终点），使用当前站
    if (targetIdx === rt.idx && rt.state === 1) {
      // 如果无法获取下一站，说明已到终点，高亮范围应该到当前站
      targetIdx = rt.idx;
    }
    
    const highlightStartIdx = (m.dirType === 'up' || m.dirType === 'outer') ? Math.max(rt.idx, rangeStart) : rangeStart;
    // 对于下行方向，高亮范围应该包含到目标站的线段
    // 线段 i 表示从站点 i 到站点 i+1
    // 如果目标站点是 targetIdx，那么线段 targetIdx-1（从站点 targetIdx-1 到站点 targetIdx）应该高亮
    // 所以 highlightEndIdx 应该是 targetIdx（线段索引小于 targetIdx 时高亮）
    // 但是，如果目标站点是 targetIdx，我们希望包含到目标站点的线段，所以应该包含线段 targetIdx-1
    // 因此 highlightEndIdx 应该是 targetIdx（线段 i < targetIdx 时高亮）
    let highlightEndIdx;
    if (m.dirType === 'up' || m.dirType === 'outer') {
      highlightEndIdx = rangeEnd;
    } else {
      // 下行方向：高亮范围应该包含到目标站的线段
      // 如果目标站点是 targetIdx，那么线段 targetIdx-1（从站点 targetIdx-1 到站点 targetIdx）应该高亮
      // 所以 highlightEndIdx 应该是 targetIdx（线段索引小于 targetIdx 时高亮）
      // 但是，如果当前站点是 rt.idx，目标站点是 targetIdx，我们希望高亮从起点到目标站点的所有线段
      // 所以 highlightEndIdx 应该是 targetIdx + 1（包含线段 targetIdx，即从站点 targetIdx 到站点 targetIdx+1）
      // 但是，通常目标站点是下一站，所以应该是 targetIdx（线段 targetIdx-1 应该高亮）
      highlightEndIdx = Math.min(targetIdx + 1, rangeEnd);
    }
    
    
    // 为每两个相邻站点创建独立的线段
    // 在短交路情况下，需要绘制所有站点之间的线段，包括非运营区域
    // 非运营区域的线段显示为灰色，运营区域的线段根据高亮范围显示
    for (let i = 0; i < sts.length - 1; i++) {
      const st1 = sts[i];
      const st2 = sts[i + 1];
      if (!st1 || !st2) continue;
      
      // 判断线段颜色（已关闭暂缓车站检查，暂缓车站之间也正常显示主题色高亮）
      // const isBothSkipped = (st1.skip && st2.skip); // 连续暂缓车站（已禁用）
      // const isSegmentGray = (st1.skip || st2.skip); // 任一站点是暂缓车站（已禁用）
      
      // 判断线段是否在运营区域内
      const isInServiceRange = (i >= rangeStart && i < rangeEnd);
      
      // 判断线段是否在高亮范围内（必须在运营区域内）
      const isInHighlightRange = isInServiceRange && (i >= highlightStartIdx && i < highlightEndIdx);
      
      // 检查是否在自定义颜色范围内
      let customColor = null;
      if (m.customColorRanges && Array.isArray(m.customColorRanges)) {
        for (const range of m.customColorRanges) {
          const colorRangeStart = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
          const colorRangeEnd = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
          const rangeColor = range.color || '#ff0000';
          // 检查线段是否在自定义颜色范围内（线段从i到i+1，需要检查i是否在范围内）
          if (colorRangeStart >= 0 && colorRangeEnd >= 0 && i >= colorRangeStart && i < colorRangeEnd) {
            customColor = rangeColor;
            break;
          }
        }
      }
      
      // 确定线段颜色
      let segmentColor = '#ccc'; // 默认灰色
      
      // 优先级：高亮范围判断 > 自定义颜色（仅在高亮范围内）> 默认灰色
      // 已关闭暂缓车站检查，暂缓车站之间也正常显示主题色高亮
      // if (isBothSkipped || isSegmentGray) {
      //   // 如果有连续暂缓车站或任一暂缓车站，显示为灰色（最高优先级）（已禁用）
      //   segmentColor = '#ccc';
      // } else 
      if (isInHighlightRange && isInServiceRange) {
        // 如果线段在高亮范围内且在运营区域内，使用自定义颜色或主题色
        if (customColor) {
          // 在高亮范围内，使用自定义颜色
          segmentColor = customColor;
        } else {
          // 在高亮范围内，但没有自定义颜色，使用主题色
          segmentColor = 'var(--theme)';
        }
      } else if (!isInServiceRange) {
        // 如果线段不在运营区域内（非运营区域），显示为灰色
        segmentColor = '#ccc';
      } else {
        // 如果线段在运营区域内但不在高亮范围内（已过站），显示为灰色
        // 即使有自定义颜色，过站的线段也应该显示为灰色
        segmentColor = '#ccc';
      }
      
      // 创建线段元素
      const segment = document.createElement('div');
      segment.className = 'track-segment';
      segment.style.height = '18px';
      segment.style.borderTop = '5px solid transparent';
      segment.style.borderBottom = '5px solid transparent';
      segment.style.background = segmentColor;
      
      // 线段位置和宽度将在后面根据布局方式设置
      segment.dataset.segmentIndex = i;
      segment.dataset.station1Idx = i;
      segment.dataset.station2Idx = i + 1;
      
      trackContainer.appendChild(segment);
    }
    
    // 若为 C 型布局，使用 C 型线路图（左侧开口、上绿下灰双轨、站点上下两排）
    if (isCTypeLayout()) {
      // 清空已创建的普通布局元素，重新构建C型布局
      trackContainer.innerHTML = '';
      box.innerHTML = '';
      const cTypeBoxHeight = 220; // C 型区域高度
      box.style.position = 'relative';
      box.style.width = '100%';
      box.style.height = cTypeBoxHeight + 'px';
      box.style.display = 'block';
      box.style.marginTop = '0px';

      const paddingX = 140; // 左侧留口略缩小，减少空白但保留「口」字形开口
      const paddingRight = 40; // 右侧少量留白，减少空白
      // 使用多种方式获取容器宽度，确保初始渲染时也能正确计算
      const containerWidth = c.offsetWidth || c.clientWidth || c.getBoundingClientRect().width || 1900;
      const width = containerWidth > (paddingX + paddingRight) ? containerWidth - paddingX - paddingRight : 1200;
      const trackHeight = 200; // 增大上下两轨间距（160+40），让C型更明显，上下两排站点更分开
      const trackTop = (cTypeBoxHeight - trackHeight) / 2 - 100; // 垂直居中后上移100px
      // 右侧使用「小 R 角 + 垂直段」过渡，上下两排在右侧通过一段带圆角的轨道相连
      const cornerR = Math.min(50, trackHeight / 2); // 右侧圆角半径（不要太大，接近实车小 R 效果）
      const rightEdge = paddingX + width; // 右侧边缘位置（垂直段所在的 X）
      const arcStartX = rightEdge - cornerR; // 上下水平段在进入圆角前的终点 X
      const horizontalLength = arcStartX - paddingX; // 水平段长度
      const topY = trackTop;
      const bottomY = trackTop + trackHeight;
      const topCount = Math.ceil(total / 2);
      const bottomCount = total - topCount;

      // ---------- 微调：高亮线路条、圆点、箭头（仅改下面数值即可） ----------
      const C3_TUNING = {
        trackStrokeWidth: 18,           // 线路条粗细（背景轨 + 高亮轨）
        dotSizeNormal: 30,              // 普通/过站圆点直径（px）
        dotBorderNormal: 5,             // 普通圆点边框宽度（px）
        dotSizeSkip: 24,                // 暂缓站圆点直径（px）
        dotSizeTarget: 20,              // 下一站圆点直径（px），可与 dotSizeNormal 不同做突出
        arrowFontSize: 20,              // 箭头图标字号（px）
        /* 相对 SVG 路径中心线微调；箭头挂在 trackContainer 内与 path 同源坐标 */
        arrowOffsetY: 0,
        arrowRatios: [0.45, 0.55],     // 箭头在线段上的位置比例（两个箭头）
        bridgeReserveCorner: 10,        // 桥接段：距 R 角留白（px，会乘 scale）
        bridgeArrowWindow: 120,         // 桥接段：放箭头的窗口长度（px，会乘 scale）
        bridgeReserveBeforeDot: 10,    // 桥接段：下排圆点前留白（px，会乘 scale）
      };
      // ---------- 微调结束 ----------

      // 清空 trackContainer，重新构建 C 型路径
      trackContainer.innerHTML = '';
      trackContainer.style.position = 'absolute';
      trackContainer.style.left = '0';
      /* 轨道 SVG 层；箭头作为其子元素时用与 path 相同的局部坐标即可贴线路条中心 */
      trackContainer.style.top = '370px';
      trackContainer.style.width = '100%';
      trackContainer.style.height = cTypeBoxHeight + 'px';
      trackContainer.style.border = 'none';
      trackContainer.style.background = 'transparent';
      trackContainer.style.pointerEvents = 'none';

      // 创建 SVG 绘制 C 型路径（与环线模式一致：灰色背景轨 + 分段高亮）
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.style.position = 'absolute';
      svg.style.left = '0';
      svg.style.top = '0';
      svg.style.width = '100%';
      svg.style.height = cTypeBoxHeight + 'px';
      svg.style.overflow = 'visible';
      svg.style.zIndex = '0';

      // C 型路径：左上 -> 右上（直线）-> 右侧小 R 角下折 -> 左下（直线）
      // 右侧为「小圆角 + 垂直段 + 小圆角」，形成类似实车右侧半环的效果
      const d = `
        M ${paddingX} ${topY}
        L ${arcStartX} ${topY}
        A ${cornerR} ${cornerR} 0 0 1 ${rightEdge} ${topY + cornerR}
        L ${rightEdge} ${bottomY - cornerR}
        A ${cornerR} ${cornerR} 0 0 1 ${arcStartX} ${bottomY}
        L ${paddingX} ${bottomY}
      `.trim();

      // 右侧过渡段长度：两段 1/4 圆弧 + 中间垂直直线
      const verticalLen = Math.max(0, trackHeight - 2 * cornerR);
      const arcLen = Math.PI * cornerR + verticalLen;
      const perimeter = 2 * horizontalLength + arcLen;

      // 站点沿路径的距离：上排从左到右，下排从右到左（与站点分布一致）
      // 不在右侧半环上放站点：上排只沿上水平段分布，下排只沿下水平段分布
      // 为了实现「圆点 → 箭头 → R 角」，在靠近右侧圆角的位置预留一小段轨道只给箭头使用，
      // 站点圆点不会贴到圆角起点，视觉上更接近实车效果。
      const topPathLen = horizontalLength; // 仅上边线（不占用右侧垂直段）
      // 为圆角和箭头预留的长度：上排略小、下排略大，使上下两排在右侧看起来更自然
      const nodeCornerReserveTop = Math.min(80, horizontalLength * 0.15);
      const nodeCornerReserveBottom = Math.min(110, horizontalLength * 0.2);
      const getStDist = (k) => {
        if (k < topCount) {
          // 上排：仅均匀分布在上水平段，末端预留 nodeCornerReserve 给箭头和圆角
          if (topCount <= 1) return topPathLen / 2;
          const usableLen = Math.max(0, topPathLen - nodeCornerReserveTop);
          return (k / (topCount - 1)) * usableLen;
        }
        const bIdx = k - topCount;
        // 下排：仅均匀分布在下水平段（从右到左），同样在靠右侧预留 nodeCornerReserve
        const btmStart = horizontalLength + arcLen;
        if (bottomCount <= 1) {
          // 单个站点时放在下水平段中间
          const mid = btmStart + nodeCornerReserveBottom / 2 + (horizontalLength - nodeCornerReserveBottom) / 2;
          return mid;
        }
        // 让第一个下排站点从 btmStart + nodeCornerReserveBottom 开始，左侧均匀排布
        const usableLenBtm = Math.max(0, horizontalLength - nodeCornerReserveBottom);
        const btmFirst = btmStart + nodeCornerReserveBottom;
        return btmFirst + (bIdx / (bottomCount - 1)) * usableLenBtm;
      };

      // 创建隐藏的测量路径，用于精确计算站点位置和法线方向
      const measurePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      measurePath.setAttribute('d', d);
      measurePath.style.display = 'none';
      measurePath.style.visibility = 'hidden';
      svg.appendChild(measurePath);
      
      // 计算实际路径长度（用于缩放理论距离）
      const actualPerimeter = measurePath.getTotalLength();
      const scale = actualPerimeter / perimeter;

      // 先绘制灰色背景轨（与环线模式一致）
      const trackBackground = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      trackBackground.setAttribute('d', d);
      trackBackground.setAttribute('fill', 'none');
      trackBackground.setAttribute('stroke', '#ccc');
      trackBackground.setAttribute('stroke-width', String(C3_TUNING.trackStrokeWidth));
      svg.appendChild(trackBackground);

      // 为每两个相邻站点创建独立高亮线段（与环线模式一致，支持贯通线路多颜色）
      for (let i = 0; i < sts.length - 1; i++) {
        const nextI = i + 1;
        const st1 = sts[i];
        const st2 = sts[nextI];
        if (!st1 || !st2) continue;

        const isInServiceRange = (i >= rangeStart && i < rangeEnd);
        const isInHighlightRange = isInServiceRange && (i >= highlightStartIdx && i < highlightEndIdx);

        // 检查是否命中自定义颜色区间（用于贯通线路两种主题色）
        let customColor = null;
        if (m.customColorRanges && Array.isArray(m.customColorRanges)) {
          for (const range of m.customColorRanges) {
            const colorRangeStart = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
            const colorRangeEnd = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
            const rangeColor = range.color || '#ff0000';
            if (colorRangeStart >= 0 && colorRangeEnd >= 0 && i >= colorRangeStart && i < colorRangeEnd) {
              customColor = rangeColor;
              break;
            }
          }
        }

        let segmentColor = '#ccc';
        if (isInHighlightRange) {
          // 高亮范围内优先使用自定义颜色，否则回退到主题色
          segmentColor = customColor || m.themeColor || 'var(--theme)';
        }
        if (segmentColor === '#ccc') continue;

        let d1 = getStDist(i);
        let d2 = getStDist(nextI);
        const segLen = d2 - d1;
        const dashOffset = -d1;

        const segmentPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        segmentPath.setAttribute('d', d);
        segmentPath.setAttribute('fill', 'none');
        segmentPath.setAttribute('stroke', segmentColor);
        segmentPath.setAttribute('stroke-width', String(C3_TUNING.trackStrokeWidth));
        segmentPath.setAttribute('stroke-dasharray', `${segLen} ${perimeter}`);
        segmentPath.setAttribute('stroke-dashoffset', `${dashOffset}`);
        segmentPath.dataset.segmentIndex = i;
        segmentPath.dataset.station1Idx = i;
        segmentPath.dataset.station2Idx = nextI;
        svg.appendChild(segmentPath);
      }
      trackContainer.appendChild(svg);

      // 左侧标签：起始线 / 机场联络线（可从贯通段或 m 取，无则用默认）
      const labelBox = document.createElement('div');
      labelBox.className = 'c-type-labels';
      labelBox.style.position = 'absolute';
      labelBox.style.left = '8px';
      labelBox.style.top = `${trackTop - 20}px`;
      labelBox.style.zIndex = '2';
      labelBox.style.display = 'flex';
      labelBox.style.flexDirection = 'column';
      labelBox.style.gap = '4px';
      labelBox.style.pointerEvents = 'none';
      const segments = Array.isArray(m.throughLineSegments) ? m.throughLineSegments : [];
      const firstSegment = segments[0];
      const secondSegment = segments[1];
      const lineALabel = (m.lineALineName && String(m.lineALineName).trim()) || (firstSegment && firstSegment.lineName) || '起始线';
      const lineBLabel = (m.lineBLineName && String(m.lineBLineName).trim()) || (secondSegment && secondSegment.lineName) || '机场联络线';
      const labelStyle = 'font-size:12px;color:#666;background:#f0f0f0;padding:2px 8px;border-radius:4px;white-space:nowrap;';
      const s1 = document.createElement('span');
      s1.className = 'c-type-label';
      s1.style.cssText = labelStyle;
      s1.textContent = lineALabel;
      labelBox.appendChild(s1);
      const s2 = document.createElement('span');
      s2.className = 'c-type-label';
      s2.style.cssText = labelStyle;
      s2.textContent = lineBLabel;
      labelBox.appendChild(s2);
      box.appendChild(labelBox);

      box.appendChild(trackContainer);

      // 站点沿C型路径分布：上排沿上边线，下排沿下边线（topCount/bottomCount 已在上面定义）
      const arcCenterX = rightEdge; // 圆弧大致中心X（右侧边缘）
      const arcCenterY = trackTop + trackHeight / 2; // 圆弧大致中心Y
      
      console.log(`[Display-3 C型图] 总站点数: ${total}, 上排: ${topCount}, 下排: ${bottomCount}`);
      console.log(`[Display-3 C型图] 轨道: top=${trackTop}, height=${trackHeight}, 水平段长度=${horizontalLength}, 圆角半径=${cornerR}, 圆弧中心=(${arcCenterX}, ${arcCenterY})`);

      // 换乘标签显示规则（更接近实车）：如“2号线”显示“2”，“济阳线”显示“济阳”
      const normalizeXferLabel = (raw) => {
        const s = String(raw || '').trim();
        if (!s) return '';
        // 优先取数字线路（包含数字就只显示数字）
        const digits = s.match(/\d+/g);
        if (digits && digits.length) return digits.join('');
        // 非数字线路：去掉常见后缀
        return s.replace(/(号线|线路|线)$/g, '');
      };

      sts.forEach((st, idx) => {
        const node = mkNode(st, idx, 'linear', appData, rt);
        node.classList.add('c-type-node');
        node.style.position = 'absolute';
        node.style.transform = 'translateX(-50%)';
        node.style.zIndex = '1';

        // 短交路/非运营区间适配（对齐显示器1）：
        // 区间外站点强制视为“已过站”，统一灰色样式（不参与贯通段配色）
        if (idx < rangeStart || idx > rangeEnd) {
          node.classList.add('passed');
          node.classList.remove('curr');
        }

        // 使用 SVG 路径的 getPointAtLength 精确计算站点位置
        const theoreticalDist = getStDist(idx);
        const actualDist = theoreticalDist * scale;
        const pt = measurePath.getPointAtLength(actualDist);
        
        const x = pt.x;
        // 站点位置：pt.y 是相对于 SVG 的坐标，SVG 在 trackContainer 中
        // 轨道层向下移动了1200px，站点层整体下移400px后再上移200px
        // 所以站点位置 = pt.y + 200（相对于 box）
        const y = pt.y + 150;
        
        // 计算切线方向（通过获取相邻两点的角度）
        const delta = 1; // 小偏移量用于计算切线
        const distBefore = Math.max(0, actualDist - delta);
        const distAfter = Math.min(actualPerimeter, actualDist + delta);
        const ptBefore = measurePath.getPointAtLength(distBefore);
        const ptAfter = measurePath.getPointAtLength(distAfter);
        
        // 切线方向（路径方向）
        const tangentAngle = Math.atan2(ptAfter.y - ptBefore.y, ptAfter.x - ptBefore.x);
        
        // 法线方向（垂直于切线）
        // 上排站点：法线向下（+90度）；下排站点：法线向上（-90度）
        const normalAngle = idx < topCount 
          ? tangentAngle + Math.PI / 2  // 上排：法线向下
          : tangentAngle - Math.PI / 2;  // 下排：法线向上
        
        // 站名标签距离圆点的距离（沿法线方向，视觉间距固定）
        const labelOffset = 150; // 可调整的间距值（像素）
        let labelX = x + Math.cos(normalAngle) * labelOffset;
        let labelY = y + Math.sin(normalAngle) * labelOffset;

        // 为了让长站名（>5 字）最后一个字更贴近圆点，
        // 根据字数额外沿线路切线方向向圆点方向微调一段距离。
        if (st.name && st.name.length > 5) {
          const extraChars = st.name.length - 5;
          const baseAdjust = 4; // 每超过一个字，额外收紧约 4px
          const adjustDist = extraChars * baseAdjust;
          // 切线方向与线路方向一致，向圆点方向的位移取反（让整体向圆点侧收紧）
          labelX -= Math.cos(tangentAngle) * adjustDist;
          labelY -= Math.sin(tangentAngle) * adjustDist;
        }
        
        if (idx < topCount) {
          node.classList.add('c-type-top-row');
        } else {
          node.classList.add('c-type-bottom-row');
        }

        node.style.left = `${x}px`;
        node.style.top = `${y}px`;
        
        // C 型图换乘标签：统一横向、居中，并保证“整串标签”与圆点竖向对齐
        // mkNode 的 info-top 里可能存在多个 wrapper div（会导致竖向堆叠），这里重组 DOM 为单一横向容器
        const infoTop = node.querySelector('.info-top');
        if (infoTop) {
          const tags = Array.from(infoTop.querySelectorAll('.x-tag, .defer'));
          tags.forEach((el) => {
            if (el.classList && el.classList.contains('x-tag')) {
              el.textContent = normalizeXferLabel(el.textContent);
            }
          });

          // 重建为单一横向容器，避免每个 wrapper 100% 宽导致换行/竖排
          const row = document.createElement('div');
          row.className = 'c-xfer-row';
          row.style.display = 'flex';
          row.style.flexDirection = 'row';
          row.style.flexWrap = 'nowrap';
          row.style.alignItems = 'center';
          row.style.justifyContent = 'center';
          row.style.gap = '3px';
          row.style.width = 'max-content';
          row.style.margin = '0 auto';

          // 清空并重新挂载（保留原 tag 节点本身）
          infoTop.innerHTML = '';
          tags.forEach((el) => row.appendChild(el));
          infoTop.appendChild(row);

          // 这里节点尚未 append 到 DOM，尺寸为 0；append 后用 rAF 计算是否需要滚动
          const applyXferScroll = () => {
            if (!node.isConnected) return;
            const containerW = infoTop.clientWidth || 0;
            const rowW = row.scrollWidth || 0;
            const overflow = Math.max(0, rowW - containerW);
            // 取消滚动效果：不再根据溢出启用 c-xfer-scroll 动画
            row.classList.remove('c-xfer-scroll');
            row.style.setProperty('--c-xfer-scroll-dist', `0px`);
          };
          requestAnimationFrame(applyXferScroll);
        }
        
        // 方案三最终版：使用 text-align: end + transform-origin: right center
        // 核心：文本右对齐，旋转中心在右边缘，最后一个字符自动对齐圆点
        const infoBtm = node.querySelector('.info-btm');
        if (infoBtm) {
          const nameEl = infoBtm.querySelector('.name');
          const enEl = infoBtm.querySelector('.en');
          // 中文站名达到「浦东1号2号航站楼」长度（9 字）及以上时缩小字号
          if (nameEl && st.name && st.name.length >= 9) {
            nameEl.style.fontSize = '16px';
            nameEl.style.letterSpacing = '0.5px';
          }
          // 强制横排 + 换行：覆盖 .l-node 的 vertical-rl，否则“宽度”作用在竖排方向，英文不会换行
          infoBtm.style.writingMode = 'horizontal-tb';
          infoBtm.style.direction = 'ltr';
          // 英文换行宽度：220px 内按单词断行；用内层 div 固定宽度，否则 flex 子项易被内容撑开不换行
          const enWrapWidth = 220;
          if (enEl) {
            enEl.style.writingMode = 'horizontal-tb';
            enEl.style.textOrientation = 'mixed';
            enEl.style.display = 'block';
            enEl.style.flex = 'none';
            enEl.style.width = enWrapWidth + 'px';
            enEl.style.maxWidth = enWrapWidth + 'px';
            enEl.style.minWidth = '0';
            enEl.style.boxSizing = 'border-box';
            enEl.style.textAlign = 'right';
            // 内层用 table 布局强制 220px 内换行（table-layout:fixed 在旋转父级下也生效）
            const enInner = document.createElement('div');
            enInner.className = 'c-type-en-inner';
            enInner.style.display = 'table';
            enInner.style.tableLayout = 'fixed';
            enInner.style.width = enWrapWidth + 'px';
            enInner.style.maxWidth = enWrapWidth + 'px';
            enInner.style.boxSizing = 'border-box';
            enInner.style.textAlign = 'right';
            const enCell = document.createElement('div');
            enCell.style.display = 'table-cell';
            enCell.style.width = enWrapWidth + 'px';
            enCell.style.whiteSpace = 'normal';
            enCell.style.wordBreak = 'normal';
            enCell.style.overflowWrap = 'anywhere';
            enCell.style.textAlign = 'right';
            enCell.style.verticalAlign = 'top';
            const rawHtml = (enEl.innerHTML || '').replace(/\u00A0/g, ' ');
            // 旋转父级下 CSS 换行常失效，改为 JS 按约 24 字符/行插入 <br> 强制换行（10px 约 220px 宽）
            const plain = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            const words = plain ? plain.split(' ') : [];
            const maxCharsPerLine = 24;
            const lines = [];
            let line = '';
            for (const w of words) {
              const next = line ? line + ' ' + w : w;
              if (next.length <= maxCharsPerLine) {
                line = next;
              } else {
                if (line) lines.push(line);
                line = w;
              }
            }
            if (line) lines.push(line);
            enCell.innerHTML = lines.length ? lines.join('<br>') : rawHtml;
            enEl.innerHTML = '';
            enInner.appendChild(enCell);
            enEl.appendChild(enInner);
          }
          // 设置基本样式（与英文换行宽度一致，整块才能正确测量）
          infoBtm.style.position = 'absolute';
          infoBtm.style.margin = '0';
          infoBtm.style.padding = '0';
          infoBtm.style.textAlign = 'end';
          infoBtm.style.width = enWrapWidth + 'px';
          infoBtm.style.maxWidth = enWrapWidth + 'px';
          
          // 旋转角度：上下两排都向上倾斜45度（都在圆点下方，但文字向上倾斜）
          const rotationAngle = -45;
          
          // 设置旋转中心和旋转角度
          infoBtm.style.transformOrigin = 'right center'; // 关键：以右边缘为中心旋转
          infoBtm.style.transform = `rotate(${rotationAngle}deg)`;
          
          // 位置：文本右边缘（最后一个字符）对齐到圆点中心
          // 上下两排站名都在圆点下方
          const dotRadius = 15;
          const textGap = 100; // 增加间距，让站名更靠下
          const baseY = dotRadius + textGap; // 统一在圆点下方
          
          // 先设置临时位置，让浏览器渲染文本以便测量
          // 初始隐藏站名，避免显示在错误位置
          infoBtm.style.opacity = '0';
          infoBtm.style.left = '0px';
          infoBtm.style.top = `${baseY}px`;
          
          const alignTweak = idx < topCount ? -8 : 8; // 上排向左 8px，下排向右 8px
          const applyInfoBtmLeft = () => {
            if (!node.isConnected) return;
            void infoBtm.offsetHeight; // 强制重排，拿到换行后的布局
            const blockWidth = infoBtm.scrollWidth || infoBtm.offsetWidth || 0;
            if (blockWidth <= 0) {
              const fallback = nameEl ? (nameEl.scrollWidth || nameEl.offsetWidth || 0) : 0;
              if (fallback <= 0) return;
              const anchor = node.offsetWidth / 2; // 圆点在节点中心
              infoBtm.style.left = `${-fallback + anchor + alignTweak}px`;
              infoBtm.style.opacity = '1'; // 位置设置好后显示
              return;
            }
            // 换行时整块右边缘对齐圆点：left + blockWidth = anchor，故 left = anchor - blockWidth
            const anchor = node.offsetWidth / 2;
            infoBtm.style.left = `${-blockWidth + anchor + alignTweak}px`;
            infoBtm.style.opacity = '1'; // 位置设置好后显示
          };
          
          // 换行且防错位：等换行布局完成后再测 blockWidth，并用 ResizeObserver 兜底
          let rafScheduled = false;
          const scheduleApply = () => {
            if (rafScheduled) return;
            rafScheduled = true;
            requestAnimationFrame(() => {
              rafScheduled = false;
              applyInfoBtmLeft();
            });
          };
          setTimeout(() => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                applyInfoBtmLeft();
                const ro = new ResizeObserver(() => {
                  if (!node.isConnected) {
                    ro.disconnect();
                    return;
                  }
                  scheduleApply(); // 防抖：同一帧内多次 resize 只算一次
                });
                ro.observe(infoBtm);
              });
            });
          }, 80);
        }

        // C 型图站点圆点：逻辑与显示器1一致，支持贯通/下一站高亮（尺寸用 C3_TUNING 微调）
        const dot = node.querySelector('.dot');
        if (dot) {
          const isPassedNode = node.classList.contains('passed');

          // 贯通模式圆点主题色：若命中自定义颜色区间（m.customColorRanges），则圆点边框使用该段颜色
          // 规则：站点 idx 命中 [startIdx, endIdx) 则使用 range.color；否则回退 m.themeColor
          const getDotThemeColor = () => {
            try {
              if (m.customColorRanges && Array.isArray(m.customColorRanges)) {
                for (const range of m.customColorRanges) {
                  const s = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
                  const e = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
                  const c = range.color || null;
                  if (s >= 0 && e >= 0 && idx >= s && idx < e && c) return c;
                }
              }
            } catch (e) {
              // ignore
            }
            return m.themeColor || 'var(--theme)';
          };
          const dotThemeColor = getDotThemeColor();

          // 暂缓停靠车站 & 已过站：统一为灰色空心圆，尺寸等参数保持一致
          if (st.skip || isPassedNode || !isStopAllowedAtIndex(idx, appData)) {
            dot.style.background = '#fff';
            dot.style.setProperty('border-color', '#ccc', 'important');
            dot.style.boxShadow = 'none';
          } else if (idx === targetIdx) {
            // 下一站：白底 + 线路主题色描边 + 放大呼吸动画
            const accent = getThemeColorByStationIndex(m, idx, '#00b894');
            dot.style.background = '#fff';
            dot.style.borderColor = accent;
            dot.style.boxShadow = 'none';
            dot.style.animation = 'dot-target-scale-pulse 1.1s ease-in-out infinite';
            dot.style.width = C3_TUNING.dotSizeTarget + 'px';
            dot.style.height = C3_TUNING.dotSizeTarget + 'px';
          } else {
            // 其它站点：保持 mkNode 生成的默认样式，不额外加光晕
            dot.style.borderColor = dotThemeColor;
            dot.style.boxShadow = 'none';
          }
        }

        // 下一站站名变色（与直线模式一致）
        if (idx === targetIdx) {
          const infoBtm = node.querySelector('.info-btm');
          if (infoBtm) {
            const nameEl = infoBtm.querySelector('.name');
            const enEl = infoBtm.querySelector('.en');
            const highlightNameColor = (st && Array.isArray(st.xfer) && st.xfer.length > 0)
              ? '#c00'
              : getThemeColorByStationIndex(m, idx, '#00b894');
            if (nameEl) nameEl.style.color = highlightNameColor;
            if (enEl) enEl.style.color = highlightNameColor;
          }
        }

        // 与直线模式保持一致：未过站且非暂缓的换乘站，站名统一红色
        if (st && Array.isArray(st.xfer) && st.xfer.length > 0 && !st.skip && !node.classList.contains('passed') && isStopAllowedAtIndex(idx, appData)) {
          const infoBtm = node.querySelector('.info-btm');
          if (infoBtm) {
            const nameEl = infoBtm.querySelector('.name');
            const enEl = infoBtm.querySelector('.en');
            if (nameEl) nameEl.style.color = '#c00';
            if (enEl) enEl.style.color = '#c00';
          }
        }

        box.appendChild(node);

        // C 型图换乘标签：append 后再测宽度（已取消滚动效果，不再创建滚动容器）
        requestAnimationFrame(() => {
          const infoTop = node.querySelector('.info-top');
          if (!infoTop || !node.isConnected) return;
          // 兼容旧 DOM：如果存在 c-xfer-scroll，去掉 class，避免遗留动画
          const scrollEl = infoTop.querySelector('.c-xfer-scroll');
          if (scrollEl) {
            scrollEl.classList.remove('c-xfer-scroll');
            scrollEl.style.setProperty('--c-xfer-scroll-dist', '0px');
          }
        });
      });

      // 箭头挂在 trackContainer 内，与 path 同源坐标；当前站→下一站段沿弧线采样关键帧做线性周期移动（同直线 left 动画语义）
      const placeArrowsInRange = (segStart, segEnd, ratios, segIndex) => {
        const segLenLocal = segEnd - segStart;
        if (segLenLocal <= 0) return;

        const arrowSpacing = 20;
        const spacingInPath = arrowSpacing / scale;
        const halfGap = spacingInPath / 2;
        const midDist = segStart + segLenLocal / 2;
        const arrowDists = [
          midDist - spacingInPath / 2,
          midDist + spacingInPath / 2
        ];

        const isCurrSeg = (() => {
          // 箭头是装饰性动画：到站（state=0）时也保持当前区间滑动，
          // 避免“停站后箭头突然静止”看起来像动画坏了。
          if (m.dirType === 'up' || m.dirType === 'outer') return segIndex === rt.idx;
          return segIndex === Math.max(rt.idx - 1, 0);
        })();
        const upDir = (m.dirType === 'up' || m.dirType === 'outer');
        const padPath = Math.min(segLenLocal * 0.12, Math.max(3 * scale, halfGap * 0.5));
        let centerStart;
        let centerEnd;
        if (upDir) {
          centerStart = segStart + halfGap + padPath;
          centerEnd = segEnd - halfGap - padPath;
        } else {
          centerStart = segEnd - halfGap - padPath;
          centerEnd = segStart + halfGap + padPath;
        }
        // 所有区间箭头都保持流动；只有当前区间的箭头额外做红/黄闪烁。
        const canSlideFull = Math.abs(centerEnd - centerStart) > 4;

        const tangentAngleAt = (dist) => {
          const t = Math.min(actualPerimeter, Math.max(0, dist));
          const distBefore = Math.max(0, t - 2);
          const distAfter = Math.min(actualPerimeter, t + 2);
          const pA = measurePath.getPointAtLength(distBefore);
          const pB = measurePath.getPointAtLength(distAfter);
          let ang = Math.atan2(pB.y - pA.y, pB.x - pA.x) * 180 / Math.PI;
          if (m.dirType === 'down' || m.dirType === 'inner') ang += 180;
          return ang;
        };
        const unwrapAngleDeg = (prevDeg, rawDeg) => {
          let a = rawDeg;
          while (a - prevDeg > 180) a -= 360;
          while (a - prevDeg < -180) a += 360;
          return a;
        };

        const appendArrowAtDist = (aDist, pathDistFrom, pathDistTo) => {
          const t0 = Math.min(actualPerimeter, Math.max(0, aDist));
          const ptArr = measurePath.getPointAtLength(t0);
          const angle0 = tangentAngleAt(t0);

          const wrapper = document.createElement('div');
          wrapper.classList.add('c-type-map-arrow');
          wrapper.style.position = 'absolute';
          wrapper.style.left = ptArr.x + 'px';
          wrapper.style.top = (ptArr.y + C3_TUNING.arrowOffsetY) + 'px';
          wrapper.style.transform = 'translate(-50%, -50%)';
          wrapper.style.zIndex = '4';
          wrapper.style.pointerEvents = 'none';

          const arrow = document.createElement('div');
          arrow.innerHTML = '<i class="fas fa-chevron-right"></i>';
          arrow.style.lineHeight = '1';
          const arrowI = arrow.firstElementChild;
          if (arrowI) {
            arrowI.classList.add('segment-arrow');
            if (isCurrSeg) arrowI.classList.add('segment-arrow-current');
            else arrowI.classList.add('segment-arrow-default');
          }
          arrow.style.transform = `rotate(${angle0}deg)`;
          arrow.style.fontSize = C3_TUNING.arrowFontSize + 'px';
          wrapper.appendChild(arrow);
          trackContainer.appendChild(wrapper);

          // display-3 风格：C 型箭头静止，仅当前区间闪烁，不做位移动画
          const doAnim = false;

          if (doAnim && typeof wrapper.animate === 'function') {
            const steps = 20;
            const offY = C3_TUNING.arrowOffsetY;
            const kfLeftTop = [];
            const kfRot = [];
            // 两个箭头共享同一套透明度曲线：到达下一站圆点时整组一起淡出，
            // 避免“前一个已被圆点挡住、后一个还露着”的半消失观感。
            const arrowOpacityAt = (u) => {
              if (u <= 0) return 0;
              if (u < 0.08) return u / 0.08;
              if (u > 0.94) return Math.max(0, (1 - u) / 0.06);
              return 1;
            };
            const tc0 = Math.min(actualPerimeter, Math.max(0, pathDistFrom));
            let prevRot = tangentAngleAt(tc0);
            for (let s = 0; s <= steps; s++) {
              const u = s / steps;
              const d = pathDistFrom + (pathDistTo - pathDistFrom) * u;
              const tc = Math.min(actualPerimeter, Math.max(0, d));
              const p = measurePath.getPointAtLength(tc);
              kfLeftTop.push({
                left: `${p.x}px`,
                top: `${p.y + offY}px`,
                offset: u,
                opacity: arrowOpacityAt(u)
              });
              const raw = tangentAngleAt(tc);
              const rot = s === 0 ? prevRot : unwrapAngleDeg(prevRot, raw);
              prevRot = rot;
              kfRot.push({ transform: `rotate(${rot}deg)`, offset: u });
            }
            const travel = Math.abs(pathDistTo - pathDistFrom);
            const durationMs = 1000 * Math.min(6, Math.max(2.4, travel / 85));
            const opts = { duration: durationMs, iterations: Infinity, easing: 'linear' };
            try {
              wrapper.animate(kfLeftTop, opts);
              arrow.animate(kfRot, opts);
            } catch (e) {
              // ignore
            }
          }
        };

        const validDists = arrowDists.filter((d) => d >= segStart && d <= segEnd);
        if (validDists.length === 0) {
          appendArrowAtDist(Math.min(segEnd, Math.max(segStart, midDist)), null, null);
          return;
        }
        validDists.forEach((aDist, k) => {
          let dFrom = null;
          let dTo = null;
          if (canSlideFull) {
            if (validDists.length >= 2) {
              dFrom = centerStart + (k === 0 ? -halfGap : halfGap);
              dTo = centerEnd + (k === 0 ? -halfGap : halfGap);
            } else {
              dFrom = centerStart;
              dTo = centerEnd;
            }
          }
          appendArrowAtDist(aDist, dFrom, dTo);
        });
      };
      // 箭头：在服务范围内均显示；当前站→下一站段纯白强调（与直线模式一致，不红闪）
      for (let i = 0; i < sts.length - 1; i++) {
        const isInServiceRange = (i >= rangeStart && i < rangeEnd);
        if (!isInServiceRange) continue;

        const theoreticalD1 = getStDist(i);
        const theoreticalD2 = getStDist(i + 1);
        const actualD1 = theoreticalD1 * scale;
        const actualD2 = theoreticalD2 * scale;

        // 特殊处理「上排最后一站 → 下排第一站」这段：
        // 这段在路径上会穿过右侧圆角和竖直段，为了实现
        // 「上排最后一站：圆点 → 箭头 → R 角」以及
        // 「下排最右一站：圆点 → 箭头 → R 角」，
        // 需要在同一线段上分别在上、下两侧各放一组箭头。
        const isBridgeSegment = (i === topCount - 1);
        if (isBridgeSegment) {
          const topActualEnd = topPathLen * scale; // 上水平段在路径上的末端距离

          // 上侧：只在上水平段的最后一小段放箭头，预留出一小段给 R 角
          // 使用实际站点距离（actualD1）作为起点，而不是固定窗口，使箭头间隔能动态跟随
          const reserveForCornerTop = C3_TUNING.bridgeReserveCorner * scale;
          const topSegEnd = Math.max(0, topActualEnd - reserveForCornerTop);
          const topSegStart = actualD1; // 直接使用实际站点距离，与普通箭头一致
          if (topSegEnd > topSegStart) {
            // 右上侧桥接段：使用固定间距（与普通箭头一致）
            placeArrowsInRange(topSegStart, topSegEnd, null, i);
          }

          // 下侧：只在「R 角之后 → 下排最右一站圆点之前」这一小段直线里放箭头
          const bottomActualStart = (horizontalLength + arcLen) * scale;
          const firstBottomIdx = topCount;
          const bottomNodeDist = getStDist(firstBottomIdx) * scale;
          const reserveFromCorner = C3_TUNING.bridgeReserveCorner * scale;
          const reserveBeforeDot = C3_TUNING.bridgeReserveBeforeDot * scale;

          const bottomSegStart = Math.max(bottomActualStart + reserveFromCorner, actualD1);
          const bottomSegEnd = Math.min(bottomNodeDist - reserveBeforeDot, actualD2);
          if (bottomSegEnd > bottomSegStart) {
            // 右下侧桥接段：使用固定间距（与普通箭头一致）
            placeArrowsInRange(bottomSegStart, bottomSegEnd, null, i);
          }

          continue;
        }

        // 普通段：整段都可放箭头，使用固定间距（与直线布局一致）
        placeArrowsInRange(actualD1, actualD2, null, i);
      }

      // 多站 C 型：站名是倾斜的，实际占用宽度比路径本身大，左右两端容易被裁掉。
      // 这里按所有节点/站名的真实包围盒整体等比缩放，确保完整落在面板内。
      const fitCTypeMapToPanel = () => {
        try {
          if (box.dataset.fitted === '1') return;
          const boxRect = box.getBoundingClientRect();
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          const collect = (el) => {
            const rect = el.getBoundingClientRect();
            if (!rect.width && !rect.height) return;
            minX = Math.min(minX, rect.left - boxRect.left);
            maxX = Math.max(maxX, rect.right - boxRect.left);
            minY = Math.min(minY, rect.top - boxRect.top);
            maxY = Math.max(maxY, rect.bottom - boxRect.top);
          };
          box.querySelectorAll('.c-type-node, .c-type-node .info-btm, .c-type-node .info-top, .c-type-node .dot').forEach(collect);
          if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return;
          const contentWidth = maxX - minX;
          const contentHeight = maxY - minY;
          const availableWidth = c.clientWidth || 1900;
          const availableHeight = c.clientHeight || 360;
          const fitScale = Math.min(1, availableWidth / Math.max(1, contentWidth), availableHeight / Math.max(1, contentHeight));
          if (fitScale >= 0.995) return;
          box.style.transformOrigin = '0 0';
          box.style.transform = `translate(${-minX * fitScale}px, ${-minY * fitScale}px) scale(${fitScale})`;
          box.dataset.fitted = '1';
          c.style.overflow = 'hidden';
        } catch (e) {
          // ignore
        }
      };
      fitCTypeMapToPanel();
      requestAnimationFrame(fitCTypeMapToPanel);

      c.appendChild(box);
      return;
    }

    // 如果站点数量少于或等于MAX_POSITIONS，使用flexbox均匀分布
    if (total <= MAX_POSITIONS) {
      // 计算动态缩放比例（仅在启用 showAllStations 时）
      // 注意：当站点数量少于MAX_POSITIONS时，不应该缩小站间距，应该保持正常站间距
      // 终点站会映射到最后一个位置，站点均匀分布在起点站和终点站之间
      let scaleRatio = 1.0;
      let nodeWidth = 70; // 默认节点宽度（同时作为站点中心间距）
      let nameFontSize = 26; // 默认站点名称字体大小
      let enFontSize = 16; // 默认英文名称字体大小
      let trackHeight = 16; // 默认线路条高度
      let dotSize = 28; // 默认圆点大小（内径）
      let dotBorder = 4; // 默认圆点边框宽度
      let arrowFontSize = 22; // 默认箭头字体大小
      let arrowSpacing = 18; // 默认箭头间距
      
      // 只有当站点数量大于MAX_POSITIONS时才缩小站间距
      // 当站点数量少于MAX_POSITIONS时，保持正常站间距，终点站会映射到最后一个位置
      if (showAllStations && total > MAX_POSITIONS) {
        // 基准值：假设 21 个站点时使用正常大小
        const baseStationCount = 21;
        // 计算缩放比例：站点越多，缩放越小，但最小不低于 0.4
        scaleRatio = Math.max(0.4, Math.min(1.0, baseStationCount / total));
        
        // 根据缩放比例调整各项尺寸
        nodeWidth = Math.max(36, Math.round(70 * scaleRatio)); // 最小宽度 36px
        nameFontSize = Math.max(10, Math.round(26 * scaleRatio)); // 最小字体 10px
        enFontSize = Math.max(6, Math.round(16 * scaleRatio)); // 最小字体 6px
        trackHeight = Math.max(8, Math.round(16 * scaleRatio)); // 最小高度 8px
        dotSize = Math.max(12, Math.round(28 * scaleRatio)); // 最小圆点大小 12px
        dotBorder = Math.max(2, Math.round(4 * scaleRatio)); // 最小边框 2px
        arrowFontSize = Math.max(10, Math.round(22 * scaleRatio)); // 最小箭头字体 10px
        arrowSpacing = Math.max(8, Math.round(18 * scaleRatio)); // 最小箭头间距 8px
      }
      
      box.style.position = 'relative'; // 确保箭头绝对定位的基准
      box.style.display = 'flex';
      // 直线模式：固定站间距（不再把站点撑满整宽），整体居中
      box.style.justifyContent = 'center';
      box.style.alignItems = 'center';
      box.style.width = '100%';
      box.style.height = '100%';
      // 直线模式：先插入线路条容器（在节点下方/背后），再插入站点节点
      box.appendChild(trackContainer);
      
      // 固定站间距布局：计算每个站点中心（整体居中）
      // 如果站点数量少于27站，使用27站作为基准来计算总宽度，但站点均匀分布
      // 如果站点数量大于等于27站，使用实际站点数量
      const boxWidth = 1900; // box的实际宽度（scaler宽度）
      const stationStep = nodeWidth; // 站点中心间距（正常站间距，不缩小）
      // 如果站点数量少于27站，使用27站作为基准；否则使用实际站点数量
      const effectiveStationCount = total < BASE_STATION_COUNT ? BASE_STATION_COUNT : total;
      const groupWidth = effectiveStationCount * stationStep;
      const groupLeft = Math.max(0, (boxWidth - groupWidth) / 2);
      
      // 填充位置映射：当站点数量少于27站时，将终点站映射到第27站的位置
      // 使用精确的浮点数计算，确保站间距均匀分布
      if (total < BASE_STATION_COUNT) {
        const endPosition = BASE_STATION_COUNT - 1; // 终点站位置索引（第27站的位置，索引26）
        
        // 计算起点站和终点站的实际中心位置（基于固定站间距）
        const startCenter = groupLeft + (0 * stationStep) + stationStep / 2;
        const endCenter = groupLeft + (endPosition * stationStep) + stationStep / 2;
        const availableWidth = endCenter - startCenter;
        
        // 计算每个站点之间的均匀间距
        const spacing = total > 1 ? availableWidth / (total - 1) : 0;
        
        positionMap = new Map();
        if (total > 0) {
          for (let i = 0; i < total; i++) {
            const realIdx = rangeStart + i;
            // 计算站点应该显示的实际中心位置
            const actualCenter = startCenter + (i * spacing);
            // 存储实际像素位置（相对于groupLeft的偏移）
            positionMap.set(realIdx, actualCenter - groupLeft);
          }
        }
      }
      
      const getStationCenter = (idx) => {
        // 如果站点数量少于27站，使用位置映射来获取站点的显示位置
        // 位置映射中存储的是实际像素位置（相对于groupLeft），确保站间距均匀
        if (positionMap && positionMap.has(idx)) {
          const offset = positionMap.get(idx);
          return groupLeft + offset;
        } else {
          // 如果没有位置映射，使用原始逻辑（站点数量>=27站的情况）
          return groupLeft + (idx * stationStep) + stationStep / 2;
        }
      };
      
      // 性能优化：使用 DocumentFragment 批量插入节点，减少重排
      const fragment = document.createDocumentFragment();
      sts.forEach((st, i) => {
        const node = mkNode(st, i, 'linear', appData, rt);
        const dot = node.querySelector('.dot');
        const name = node.querySelector('.name');
        const en = node.querySelector('.en');

        // 仅在直线模式主线路图 (#d-map) 中，对英文站名/站名位置应用 JS 控制逻辑
        applyLinearEnglishWrap(node);
        
        // 固定站间距：节点宽度始终跟随 nodeWidth（兼容 showAllStations 的缩放）
        node.style.width = nodeWidth + 'px';
        node.style.minWidth = nodeWidth + 'px';
        node.style.maxWidth = nodeWidth + 'px';

        // 应用动态缩放（仅字体/圆点/标签等按比例缩放）
        if (showAllStations && scaleRatio < 1.0) {
          
          // 调整站点名称字体大小
          if (name) {
            name.style.fontSize = nameFontSize + 'px';
          }
          
          // 调整英文名称字体大小
          if (en) {
            en.style.fontSize = enFontSize + 'px';
          }
          
          // 调整圆点大小
          if (dot) {
            dot.style.width = dotSize + 'px';
            dot.style.height = dotSize + 'px';
            dot.style.borderWidth = dotBorder + 'px';
          }
          
          // 调整 info-top 和 info-btm 的宽度以适应节点宽度
          const infoTop = node.querySelector('.info-top');
          const infoBtm = node.querySelector('.info-btm');
          
          // 计算缩放后的圆点相关尺寸
          const dotGap = Math.max(4, Math.round(14 * scaleRatio)); // 默认 gap 14px (--dot-gap)
          const dotHalfSize = dotSize / 2;
          const dotBorderWidth = dotBorder;
          
          if (infoTop) {
            infoTop.style.width = nodeWidth + 'px';
            infoTop.style.maxWidth = nodeWidth + 'px';
            // 调整 info-top 的 transform，根据缩放后的圆点大小调整位置
            // 原始公式：calc(-1 * (calc(var(--dot-inner-size) / 2) + var(--dot-border) + var(--dot-gap) - 10px))
            const translateY = -(dotHalfSize + dotBorderWidth + dotGap - 10 * scaleRatio);
            infoTop.style.transform = `translate(-50%, ${translateY}px)`;
            // 调整 gap
            const gap = Math.max(2, Math.round(3 * scaleRatio)); // 默认 3px
            infoTop.style.gap = gap + 'px';
          }
          
          if (infoBtm) {
            infoBtm.style.width = nodeWidth + 'px';
            infoBtm.style.maxWidth = nodeWidth + 'px';
            // 调整文字容器的 transform，根据缩放后的圆点大小调整位置
            // 原始公式：calc((calc(var(--dot-inner-size) / 2) + var(--dot-border) + var(--dot-gap)))
            const translateY = dotHalfSize + dotBorderWidth + dotGap;
            infoBtm.style.transform = `translate(-50%, ${translateY}px)`;
          }
          
          // 调整站点名称的字间距和行高
          if (name) {
            const letterSpacing = Math.max(1, Math.round(2 * scaleRatio)); // 默认 2px
            name.style.letterSpacing = letterSpacing + 'px';
            const marginBottom = Math.max(-2, Math.round(-5 * scaleRatio)); // 默认 -5px
            name.style.marginBottom = marginBottom + 'px';
          }
          
          // 调整英文名称的 padding
          if (en) {
            const paddingBottom = Math.max(1, Math.round(2 * scaleRatio)); // 默认约 2px
            en.style.paddingBottom = paddingBottom + 'px';
          }
          
          // 调整 info-top 中的标签字体大小
          const xTags = node.querySelectorAll('.info-top .x-tag');
          xTags.forEach(tag => {
            const tagFontSize = Math.max(8, Math.round(12 * scaleRatio)); // 默认 12px
            tag.style.fontSize = tagFontSize + 'px';
            const tagPadding = Math.max(1, Math.round(2 * scaleRatio)) + 'px ' + Math.max(3, Math.round(6 * scaleRatio)) + 'px';
            tag.style.padding = tagPadding;
            const tagBorderRadius = Math.max(2, Math.round(3 * scaleRatio));
            tag.style.borderRadius = tagBorderRadius + 'px';
          });
          
          // 调整 info-top 中的 defer 标签字体大小
          const deferTags = node.querySelectorAll('.info-top .defer');
          deferTags.forEach(tag => {
            const deferFontSize = Math.max(7, Math.round(11 * scaleRatio)); // 默认 11px
            tag.style.fontSize = deferFontSize + 'px';
            const deferPadding = Math.max(1, Math.round(2 * scaleRatio)) + 'px ' + Math.max(2, Math.round(5 * scaleRatio)) + 'px';
            tag.style.padding = deferPadding;
          });
        }
        
        // 固定站间距：使用绝对定位，基于站间距计算位置
        node.style.position = 'absolute';
        const stationCenter = getStationCenter(i);
        node.style.left = (stationCenter - nodeWidth / 2) + 'px';
        node.style.top = '50%';
        node.style.transform = 'translateY(-50%)';
        
        if (i < rangeStart || i > rangeEnd) {
          // 非运营区域使用已过站样式
          node.classList.add('passed');
          node.classList.remove('curr');
          // 移除opacity，使用passed类的样式
          node.style.opacity = '';
          // 确保圆点、文字使用已过站样式（通过passed类自动应用）
          if (dot) {
            dot.style.background = '#fff';
            dot.style.borderColor = '#ccc';
          }
          if (name) {
            name.style.color = '#999';
          }
          if (en) {
            en.style.color = '#ccc';
          }
          // 标签也应该使用已过站样式（灰色）
          const infoTop = node.querySelector('.info-top');
          if (infoTop) {
            const tags = infoTop.querySelectorAll('.x-tag, .defer');
            tags.forEach(tag => {
              if (!tag.classList.contains('suspended')) {
                tag.style.background = '#ccc';
                tag.style.color = '#999';
                tag.style.border = '1px solid #999';
                tag.style.boxShadow = 'none';
              }
            });
          }
        } else {
          const isStopAllowed = isStopAllowedAtIndex(i, appData);
          if ((st.skip || !isStopAllowed) && dot) {
            dot.style.background = '#fff';
            dot.style.borderColor = '#ccc';
            dot.style.width = dotSize + 'px';
            dot.style.height = dotSize + 'px';
          } else if (i === targetIdx && dot) {
            // 下一站：白底 + 线路主题色描边 + 放大呼吸动画
            const accent = getThemeColorByStationIndex(m, i, '#00b894');
            dot.style.background = '#fff';
            dot.style.borderColor = accent;
            dot.style.boxShadow = 'none';
            dot.style.animation = 'dot-target-scale-pulse 1.1s ease-in-out infinite';
            const highlightNameColor = (st && Array.isArray(st.xfer) && st.xfer.length > 0)
              ? '#c00'
              : getThemeColorByStationIndex(m, i, '#00b894');
            if (name) name.style.color = highlightNameColor;
            if (en) en.style.color = highlightNameColor;
          } else if (dot) {
            // 如果已过站，使用灰色（保持passed类的样式）
            // 优先检查 passed 类，确保已过站的圆点显示为灰色
            if (node.classList.contains('passed')) {
              dot.style.background = '#fff';
              dot.style.setProperty('border-color', '#ccc', 'important');
            } else {
              // 应用自定义颜色范围到圆点边框
              let nodeCustomColor = null;
              if (m.customColorRanges && Array.isArray(m.customColorRanges)) {
                for (const range of m.customColorRanges) {
                  const colorRangeStart = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
                  const colorRangeEnd = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
                  const rangeColor = range.color || '#ff0000';
                  // 检查站点是否在自定义颜色范围内
                  if (colorRangeStart >= 0 && colorRangeEnd >= 0 && i >= colorRangeStart && i < colorRangeEnd) {
                    nodeCustomColor = rangeColor;
                    break;
                  }
                }
              }
              // 如果找到自定义颜色，使用它；否则使用默认主题色
              if (nodeCustomColor) {
                dot.style.borderColor = nodeCustomColor;
              }
            }
          }
          // 规则：换乘站只要未过站，站名始终红色（优先级高）
          if (st && Array.isArray(st.xfer) && st.xfer.length > 0 && !st.skip && !node.classList.contains('passed') && isStopAllowedAtIndex(i, appData)) {
            if (name) name.style.color = '#c00';
            if (en) en.style.color = '#c00';
          }
        }
        fragment.appendChild(node);
      });
      // 一次性插入所有节点，只触发一次重排
      box.appendChild(fragment);

      // 节点插入后，根据圆点位置精确调整 info-btm 位置（外部浏览器与客户端分别微调）
      const linearNameGap = isExternalBrowserRenderMode ? -2 : 4;
      applyLinearNamePositionForBox(box, { gap: linearNameGap });
      
      // 设置track容器宽度
      const trackWidth = boxWidth; // track宽度与box宽度一致
      trackContainer.style.width = trackWidth + 'px';
      
      // 应用线路条高度缩放
      if (showAllStations && scaleRatio < 1.0) {
        trackContainer.style.height = trackHeight + 'px';
        // 调整所有线段的边框和高度
        const segments = trackContainer.querySelectorAll('.track-segment');
        segments.forEach(segment => {
          segment.style.height = trackHeight + 'px';
          // 调整边框宽度，保持比例
          const borderWidth = Math.max(2, Math.round(5 * scaleRatio));
          segment.style.borderTop = borderWidth + 'px solid transparent';
          segment.style.borderBottom = borderWidth + 'px solid transparent';
        });
      }
      
      // 为每个线段设置位置和宽度（使用之前定义的 getStationCenter）
      const segments = trackContainer.querySelectorAll('.track-segment');
      segments.forEach(segment => {
        const segIdx = parseInt(segment.dataset.segmentIndex);
        const st1Idx = parseInt(segment.dataset.station1Idx);
        const st2Idx = parseInt(segment.dataset.station2Idx);
        
        // 不再隐藏非运营区域的线段，让它们也能显示出来（显示为灰色）
        // if (st1Idx < rangeStart || st2Idx > rangeEnd) {
        //   segment.style.display = 'none';
        //   return;
        // }
        
        // 计算两个站点的中心位置
        const center1 = getStationCenter(st1Idx);
        const center2 = getStationCenter(st2Idx);
        
        // 线段从第一个站点中心开始，到第二个站点中心结束
        const segmentLeft = center1;
        const segmentWidth = center2 - center1;
        
        segment.style.left = segmentLeft + 'px';
        segment.style.width = segmentWidth + 'px';
      });
    } else {
      // 普通布局：站点数量 > MAX_POSITIONS 时使用固定间距
      // 站数超过基准位置数时：按面板宽度自适应站间距，让整条线路正好铺满面板。
      // 以前固定 70px 站间距会让内容宽于面板，随后被 fitLinearMapToPanel 整图等比缩小，
      // 站名/换乘标签也被一起压小（42 站时实际只剩约 0.65 倍字号）。
      const panelWidth = c.clientWidth || 1900;
      spacing = Math.max(24, Math.min(70, Math.floor((panelWidth - 16) / Math.max(1, total))));
      denseScale = spacing / 70;
      // 线路条/圆点/站名间距随站间距同比缩小，保持线路图原有比例；文字单独放大以保证可读
      const denseDotInner = Math.max(14, Math.round(30 * denseScale));
      const denseDotBorder = Math.max(2, Math.round(5 * denseScale));
      const denseDotGap = Math.max(8, Math.round(14 * denseScale));
      box.style.setProperty('--dot-inner-size', denseDotInner + 'px');
      box.style.setProperty('--dot-border', denseDotBorder + 'px');
      box.style.setProperty('--dot-gap', denseDotGap + 'px');
      const denseTrackHeight = Math.max(8, Math.round(18 * denseScale));
      const denseTrackBorder = Math.max(1, Math.round(5 * denseScale));
      trackContainer.style.height = denseTrackHeight + 'px';
      trackContainer.style.borderTopWidth = denseTrackBorder + 'px';
      trackContainer.style.borderBottomWidth = denseTrackBorder + 'px';
      trackContainer.querySelectorAll('.track-segment').forEach((seg) => {
        seg.style.height = denseTrackHeight + 'px';
        seg.style.borderTopWidth = denseTrackBorder + 'px';
        seg.style.borderBottomWidth = denseTrackBorder + 'px';
      });
      // 直线模式：先插入线路条容器，再插入站点节点
      box.appendChild(trackContainer);
      // 为每个线段设置位置和宽度（基于固定间距）
      const segments = trackContainer.querySelectorAll('.track-segment');
      segments.forEach(segment => {
        const segIdx = parseInt(segment.dataset.segmentIndex);
        const st1Idx = parseInt(segment.dataset.station1Idx);
        const st2Idx = parseInt(segment.dataset.station2Idx);
        
        // 不再隐藏非运营区域的线段，让它们也能显示出来（显示为灰色）
        // if (st1Idx < rangeStart || st2Idx > rangeEnd) {
        //   segment.style.display = 'none';
        //   return;
        // }
        
        // 计算两个站点的中心位置（基于固定间距）
        const center1 = (st1Idx + 0.5) * spacing;
        const center2 = (st2Idx + 0.5) * spacing;
        
        // 线段从第一个站点中心开始，到第二个站点中心结束
        const segmentLeft = center1;
        const segmentWidth = center2 - center1;
        
        segment.style.left = segmentLeft + 'px';
        segment.style.width = segmentWidth + 'px';
      });
      
      // 原有逻辑：站点数量 >= 17 时使用 flexbox
      sts.forEach((st, i) => {
        const node = mkNode(st, i, 'linear', appData, rt);
        const dot = node.querySelector('.dot');
        const name = node.querySelector('.name');
        const en = node.querySelector('.en');
        // 仅在直线模式主线路图 (#d-map) 中，对英文站名/站名位置应用 JS 控制逻辑
        applyLinearEnglishWrap(node);
        
        // 固定站间距：使用绝对定位，基于站间距计算位置
        node.style.position = 'absolute';
        const stationCenter = (i + 0.5) * spacing;
        // 节点宽度等于站间距，确保站点中心之间的距离就是 spacing
        node.style.width = spacing + 'px';
        node.style.minWidth = spacing + 'px';
        node.style.maxWidth = spacing + 'px';
        node.style.left = (stationCenter - spacing / 2) + 'px';
        node.style.top = '50%';
        node.style.transform = 'translateY(-50%)';
        
        if (i < rangeStart || i > rangeEnd) {
          // 非运营区域使用已过站样式
          node.classList.add('passed');
          node.classList.remove('curr');
          // 移除opacity，使用passed类的样式
          node.style.opacity = '';
          // 确保圆点、文字使用已过站样式（通过passed类自动应用）
          if (dot) {
            dot.style.background = '#fff';
            dot.style.borderColor = '#ccc';
          }
          if (name) {
            name.style.color = '#999';
          }
          if (en) {
            en.style.color = '#ccc';
          }
          // 标签也应该使用已过站样式（灰色）
          const infoTop = node.querySelector('.info-top');
          if (infoTop) {
            const tags = infoTop.querySelectorAll('.x-tag, .defer');
            tags.forEach(tag => {
              if (!tag.classList.contains('suspended')) {
                tag.style.background = '#ccc';
                tag.style.color = '#999';
                tag.style.border = '1px solid #999';
                tag.style.boxShadow = 'none';
              }
            });
          }
        } else {
          const isStopAllowed = isStopAllowedAtIndex(i, appData);
          if ((st.skip || !isStopAllowed) && dot) {
            dot.style.background = '#fff';
            dot.style.borderColor = '#ccc';
            // 跳停站圆点略小，随密集线路的站间距同比缩放
            const skipDotSize = Math.max(14, Math.round(28 * denseScale));
            dot.style.width = skipDotSize + 'px';
            dot.style.height = skipDotSize + 'px';
          } else if (i === targetIdx && dot) {
            // 下一站：白底 + 线路主题色描边 + 放大呼吸动画
            const accent = getThemeColorByStationIndex(m, i, '#00b894');
            dot.style.background = '#fff';
            dot.style.borderColor = accent;
            dot.style.boxShadow = 'none';
            dot.style.animation = 'dot-target-scale-pulse 1.1s ease-in-out infinite';
            const highlightNameColor = (st && Array.isArray(st.xfer) && st.xfer.length > 0)
              ? '#c00'
              : getThemeColorByStationIndex(m, i, '#00b894');
            if (name) name.style.color = highlightNameColor;
            if (en) en.style.color = highlightNameColor;
          } else if (dot) {
            // 如果已过站，使用灰色（保持passed类的样式）
            // 优先检查 passed 类，确保已过站的圆点显示为灰色
            if (node.classList.contains('passed')) {
              dot.style.background = '#fff';
              dot.style.setProperty('border-color', '#ccc', 'important');
            } else {
              // 应用自定义颜色范围到圆点边框
              let nodeCustomColor = null;
              if (m.customColorRanges && Array.isArray(m.customColorRanges)) {
                for (const range of m.customColorRanges) {
                  const colorRangeStart = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
                  const colorRangeEnd = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
                  const rangeColor = range.color || '#ff0000';
                  // 检查站点是否在自定义颜色范围内
                  if (colorRangeStart >= 0 && colorRangeEnd >= 0 && i >= colorRangeStart && i < colorRangeEnd) {
                    nodeCustomColor = rangeColor;
                    break;
                  }
                }
              }
              // 如果找到自定义颜色，使用它；否则使用默认主题色
              if (nodeCustomColor) {
                dot.style.borderColor = nodeCustomColor;
              }
            }
          }
          // 规则：换乘站只要未过站，站名始终红色（优先级高）
          if (st && Array.isArray(st.xfer) && st.xfer.length > 0 && !st.skip && !node.classList.contains('passed') && isStopAllowedAtIndex(i, appData)) {
            if (name) name.style.color = '#c00';
            if (en) en.style.color = '#c00';
          }
        }
        box.appendChild(node);
      });
      // 站数较多时：按最终站间距缩放站名/英文名/换乘标签，并保证最小可读字号。
      // 关键点：必须放在 applyLinearNamePositionForBox 之前，位置计算才会按新字号重新居中。
      if (total > 27) {
        const denseNameFont = Math.max(16, Math.min(24, Math.round(spacing * 0.46)));
        const denseEnFont = Math.max(10, Math.min(14, Math.round(spacing * 0.27)));
        const denseTagFont = Math.max(11, Math.min(13, Math.round(spacing * 0.30)));
        box.querySelectorAll('.l-node .name').forEach((el) => {
          el.style.fontSize = denseNameFont + 'px';
        });
        box.querySelectorAll('.l-node .en').forEach((el) => {
          el.style.fontSize = denseEnFont + 'px';
        });
        box.querySelectorAll('.l-node .info-top .x-tag, .l-node .info-top .defer').forEach((el) => {
          el.style.fontSize = denseTagFont + 'px';
          el.style.padding = '2px 4px';
        });
      }
      // 节点插入后，根据圆点位置精确调整 info-btm 位置（外部浏览器与客户端分别微调）
      const linearNameGap = isExternalBrowserRenderMode ? -2 : 4;
      applyLinearNamePositionForBox(box, { gap: linearNameGap });
    }
    c.appendChild(box);
    
    // 计算箭头位置（需要访问外部的缩放变量）
    // 注意：如果启用了 showAllStations 且在 flexbox 布局中，nodeWidth 已经在上面计算过了
    const getArrowPosition = (i) => {
      if (total <= MAX_POSITIONS) {
        // 固定站间距布局：箭头位置在两个站点中心的中间
        const boxWidth = 1900; // box的实际宽度（scaler宽度），与track宽度一致
        // 当站点数量少于MAX_POSITIONS时，保持正常站间距，不缩小
        // 只有当站点数量大于MAX_POSITIONS时才缩小站间距
        let currentNodeWidth = 70; // 默认值（正常站间距）
        if (showAllStations && total > MAX_POSITIONS) {
          const baseStationCount = 21;
          const scaleRatio = Math.max(0.4, Math.min(1.0, baseStationCount / total));
          currentNodeWidth = Math.max(36, Math.round(70 * scaleRatio));
        }
        const stationStep = currentNodeWidth;
        // 如果站点数量少于27站，使用27站作为基准来计算总宽度；否则使用实际站点数量
        const effectiveStationCount = total < BASE_STATION_COUNT ? BASE_STATION_COUNT : total;
        const groupWidth = effectiveStationCount * stationStep;
        const groupLeft = Math.max(0, (boxWidth - groupWidth) / 2);
        // 使用位置映射来获取站点的显示位置
        if (positionMap) {
          const realIdx1 = rangeStart + i;
          const realIdx2 = rangeStart + i + 1;
          // 位置映射中存储的是实际像素位置偏移（相对于groupLeft）
          const offset1 = positionMap.get(realIdx1);
          const offset2 = positionMap.get(realIdx2);
          if (offset1 !== undefined && offset2 !== undefined) {
            const center1 = groupLeft + offset1;
            const center2 = groupLeft + offset2;
            return (center1 + center2) / 2;
          }
        }
        // 如果没有位置映射，使用原始逻辑
        const center1 = groupLeft + (i * stationStep) + stationStep / 2;
        const center2 = groupLeft + ((i + 1) * stationStep) + stationStep / 2;
        return (center1 + center2) / 2;
      } else {
        return (i + 1) * spacing;
      }
    };

    /** 相邻两站中心距（与 getArrowPosition 同一套坐标），用于站间平移幅度 */
    const getSegmentSlideWidth = (segIdx) => {
      if (total <= MAX_POSITIONS) {
        const boxWidth = 1900;
        let currentNodeWidth = 70;
        if (showAllStations && total > MAX_POSITIONS) {
          const baseStationCount = 21;
          const scaleRatio = Math.max(0.4, Math.min(1.0, baseStationCount / total));
          currentNodeWidth = Math.max(36, Math.round(70 * scaleRatio));
        }
        const stationStep = currentNodeWidth;
        const effectiveStationCount = total < BASE_STATION_COUNT ? BASE_STATION_COUNT : total;
        const groupWidth = effectiveStationCount * stationStep;
        const groupLeft = Math.max(0, (boxWidth - groupWidth) / 2);
        if (positionMap) {
          const realIdx1 = rangeStart + segIdx;
          const realIdx2 = rangeStart + segIdx + 1;
          const offset1 = positionMap.get(realIdx1);
          const offset2 = positionMap.get(realIdx2);
          if (offset1 !== undefined && offset2 !== undefined) {
            const center1 = groupLeft + offset1;
            const center2 = groupLeft + offset2;
            return Math.abs(center2 - center1);
          }
        }
        const center1 = groupLeft + (segIdx * stationStep) + stationStep / 2;
        const center2 = groupLeft + ((segIdx + 1) * stationStep) + stationStep / 2;
        return Math.abs(center2 - center1);
      }
      return Math.abs(spacing);
    };

    // 计算当前站点位置（用于滚动）：使用简单的比例计算（与之前版本保持一致）
    const getCurrentPosition = (idx) => {
      if (total <= MAX_POSITIONS) {
        // 使用flexbox布局时，站点位置基于比例计算
        const availableWidth = 1900 - 40; // 减去左右padding
        return (idx / (total - 1)) * availableWidth;
      } else {
        return idx * spacing;
      }
    };
    
    // 获取箭头缩放值（如果启用了缩放）
    let currentArrowFontSize = 22;
    let currentArrowSpacing = 18;
    if (showAllStations && total > 0) {
      const baseStationCount = 21;
      const scaleRatio = Math.max(0.4, Math.min(1.0, baseStationCount / total));
      currentArrowFontSize = Math.max(10, Math.round(22 * scaleRatio));
      currentArrowSpacing = Math.max(8, Math.round(18 * scaleRatio));
    } else if (denseScale < 1) {
      // 密集站线路：箭头随站间距同比缩小，避免压到相邻圆点
      currentArrowFontSize = Math.max(12, Math.round(22 * denseScale));
      currentArrowSpacing = Math.max(8, Math.round(18 * denseScale));
    }
    
    for (let i = 0; i < sts.length - 1; i++) {
      if (i < rangeStart || i >= rangeEnd) continue;
      const arrowCenter = getArrowPosition(i);
      const segW = getSegmentSlideWidth(i);
      const mid = arrowCenter;
      const cLo = mid - segW / 2;
      const cHi = mid + segW / 2;
      /* 距两端圆点留白，避免箭头压到站点中心 */
      const segEndPad = Math.max(6, Math.round(12 * denseScale));
      const forwardAlongLine = (m.dirType === 'up' || m.dirType === 'outer');
      let pairStart;
      let pairEnd;
      if (forwardAlongLine) {
        pairStart = cLo + currentArrowSpacing / 2 + segEndPad;
        pairEnd = cHi - currentArrowSpacing / 2 - segEndPad;
      } else {
        pairStart = cHi - currentArrowSpacing / 2 - segEndPad;
        pairEnd = cLo + currentArrowSpacing / 2 + segEndPad;
      }
      const fullTravel = pairEnd - pairStart;
      const canSlideFullSegment = fullTravel > 4;
      const slideDurationSec = Math.min(6, Math.max(2.4, segW / 85));
      const isCurrSeg = (() => {
        // 到站（state=0）时也保持当前区间滑动，避免箭头突然静止
        if (m.dirType === 'up' || m.dirType === 'outer') {
          return i === rt.idx;
        }
        return i === rt.idx - 1;
      })();
      // 改为两个箭头，以节点中间为中心对称分布
      // k = 0: 左箭头 (arrowCenter - spacing/2)
      // k = 1: 右箭头 (arrowCenter + spacing/2)
      for (let k = 0; k <= 1; k++) {
        const wrapper = document.createElement('div');
        wrapper.classList.add('segment-arrow-wrap');
        if (m.dirType === 'down' || m.dirType === 'inner') wrapper.classList.add('segment-arrow-dir-rev');
        wrapper.style.position = 'absolute';
        // 计算箭头位置：第一个向左偏移 spacing/2，第二个向右偏移 spacing/2
        const offset = (k === 0) ? -currentArrowSpacing / 2 : currentArrowSpacing / 2;
        const baseLeft = arrowCenter + offset;
        // display-3 风格：箭头静止，不做整段滑动；只有当前区间做红/黄闪烁。
        wrapper.style.left = baseLeft + 'px';
        /* 线路条 z-index:0；箭头低于站点节点(z-index:5)，圆点压在箭头之上；垂直锚在圆点底缘见 .segment-arrow-wrap */
        wrapper.style.zIndex = '3';
        const arrow = document.createElement('div');
        arrow.innerHTML = `<i class="fas fa-chevron-right"></i>`;
        const ai = arrow.firstElementChild;
        if (ai) {
          ai.classList.add('segment-arrow');
          if (isCurrSeg) ai.classList.add('segment-arrow-current'); else ai.classList.add('segment-arrow-default');
        }
        arrow.style.fontSize = currentArrowFontSize + 'px';
        wrapper.appendChild(arrow);
        box.appendChild(wrapper);
      }
    }
    // 站名/英文名/换乘标签的字号已在节点插入后按最终站间距设置（见上方 denseNameFont 逻辑），
    // 这里不再二次缩小，避免把可读字号又压回 7px。

    // 多站线路：如果节点总宽度超过地图可视宽度，整体等比缩放，避免两端被裁掉/需要横向滚动。
    // 参考 metro-lcd-emu 的做法：压缩到面板内，而不是让内容溢出。
    const fitLinearMapToPanel = () => {
      try {
        if (box.dataset.fitted === '1') return;
        const boxRect = box.getBoundingClientRect();
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        const collect = (el) => {
          const rect = el.getBoundingClientRect();
          if (!rect.width && !rect.height) return;
          minX = Math.min(minX, rect.left - boxRect.left);
          maxX = Math.max(maxX, rect.right - boxRect.left);
          minY = Math.min(minY, rect.top - boxRect.top);
          maxY = Math.max(maxY, rect.bottom - boxRect.top);
        };
        box.querySelectorAll('.l-node, .l-node .info-btm, .l-node .info-top, .l-node .dot, .node, .node .info-btm, .node .info-top, .node .dot').forEach(collect);
        if (!Number.isFinite(minX) || !Number.isFinite(maxX)) return;
        const contentWidth = maxX - minX;
        const contentHeight = maxY - minY;
        const availableWidth = c.clientWidth || 1900;
        const availableHeight = c.clientHeight || 360;
        const fitScale = Math.min(1, availableWidth / Math.max(1, contentWidth), availableHeight / Math.max(1, contentHeight));
        if (fitScale >= 0.995) return;
        box.style.transformOrigin = '0 0';
        box.style.transform = `translate(${-minX * fitScale}px, ${-minY * fitScale}px) scale(${fitScale})`;
        box.dataset.fitted = '1';
        c.style.overflow = 'hidden';
        c.scrollLeft = 0;
      } catch (e) {
        // ignore
      }
    };
    fitLinearMapToPanel();
    requestAnimationFrame(fitLinearMapToPanel);

    setTimeout(() => {
      try {
        if (box.dataset.fitted === '1') return;
        // 确保 rt.idx 在有效范围内
        if (rt && rt.idx !== undefined && rt.idx >= 0 && rt.idx < sts.length) {
          const currentPos = getCurrentPosition(rt.idx);
          if (currentPos !== undefined && !isNaN(currentPos)) {
            const containerWidth = c.clientWidth || 2080;
            const scrollLeft = Math.max(0, currentPos - containerWidth / 2 + 45);
            c.scrollTo({
              left: scrollLeft,
              behavior: 'smooth'
            });
          }
        }
      } catch (e) {
        // 静默处理滚动错误
      }
    }, 50);
  };

  //环线实现代码
  const drawRing = (c, sts, m) => {
    c.innerHTML = '';
    c.className = 'btm-map map-r';
    c.style.overflowX = 'auto';
    c.style.justifyContent = 'flex-start';
    c.style.display = 'flex';
    c.style.paddingBottom = '0';
    const H = 360;
    const trackGap = 100;
    const cornerR = 30;
    const totalSt = sts.length;
    const topCount = Math.ceil(totalSt / 2);
    const btmCount = totalSt - topCount;
    const minSpacing = 160;
    const minTotalW = 1400;
    const RING_TRACK_LENGTH_MAX = 1670; // 环线高亮线路条长度上限
    const w = Math.min(RING_TRACK_LENGTH_MAX, Math.max(minTotalW, topCount * minSpacing));
    const ringWidth = w + 2 * (cornerR + 20);
    const W = Math.max(2080, ringWidth + 75); // 减小左右边距，改为75px
    const cx = W / 2;
    const cy = H / 2;
    const x1 = cx - w / 2;
    const x2 = cx + w / 2;
    const y1 = cy - trackGap / 2;
    const y2 = cy + trackGap / 2;
    const d = `M ${x1} ${y1} L ${x2} ${y1} A ${cornerR} ${cornerR} 0 0 1 ${x2 + cornerR} ${y1 + cornerR} L ${x2 + cornerR} ${y2 - cornerR} A ${cornerR} ${cornerR} 0 0 1 ${x2} ${y2} L ${x1} ${y2} A ${cornerR} ${cornerR} 0 0 1 ${x1 - cornerR} ${y2 - cornerR} L ${x1 - cornerR} ${y1 + cornerR} A ${cornerR} ${cornerR} 0 0 1 ${x1} ${y1} Z`;
    const RING_OFFSET_LEFT = 80; // 环线整体向左偏移
    const RING_OFFSET_TOP = 24; // 环线整体向上偏移
    const wrapper = document.createElement('div');
    wrapper.style.position = 'relative';
    wrapper.style.width = `${W}px`;
    wrapper.style.height = `${H}px`;
    wrapper.style.flexShrink = '0';
    wrapper.style.marginLeft = `-${RING_OFFSET_LEFT}px`;
    wrapper.style.marginTop = `-${RING_OFFSET_TOP}px`;
    c.appendChild(wrapper);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.style.position = 'absolute';
    svg.style.left = '0';
    svg.style.top = '0';
    const vertLen = trackGap - 2 * cornerR;
    const arcLen = Math.PI * cornerR + vertLen;
    const perimeter = 2 * w + 2 * arcLen;
    const topStep = topCount > 0 ? w / topCount : 0;
    const btmStep = btmCount > 0 ? w / btmCount : 0;
    const getStDist = (k) => {
      if (k < topCount) {
        return topStep * k + topStep / 2;
      }
      const kb = k - topCount;
      return (w + arcLen) + (btmStep * kb + btmStep / 2);
    };
    // 计算起点和终点（含短交路运营区间）
    const meta = appData.meta || {};
    const hasStartTerm = (meta.startIdx !== undefined && meta.startIdx !== -1) || (meta.termIdx !== undefined && meta.termIdx !== -1);
    const startIdx = (meta.startIdx !== undefined && meta.startIdx !== -1) ? parseInt(meta.startIdx) : 0;
    const termIdx = (meta.termIdx !== undefined && meta.termIdx !== -1) ? parseInt(meta.termIdx) : (sts.length - 1);
    const minIdx = Math.min(startIdx, termIdx);
    const maxIdx = Math.max(startIdx, termIdx);
    let targetIdx = rt.idx;
    let prevIdx = -1;
    let highlightStartIdx, highlightEndIdx;
    
    if (rt.state === 1) {
      prevIdx = rt.idx;
      targetIdx = (m.dirType === 'outer') ? getNextValidSt(rt.idx, 1, appData) : getNextValidSt(rt.idx, -1, appData);
      // 短交路：环线 getNextValidSt 会绕环，可能返回运营区外索引，与直线一致地限制在运营区内
      if (hasStartTerm && (targetIdx < minIdx || targetIdx > maxIdx)) {
        targetIdx = rt.idx;
      }
      // 运行状态：高亮从当前站点（或prevIdx）到终点站
      if (hasStartTerm) {
        // 如果有起点和终点设置，高亮从起点到终点
        highlightStartIdx = startIdx;
        highlightEndIdx = termIdx;
      } else {
        // 如果没有设置，高亮从prevIdx到终点（整个环线）
        highlightStartIdx = prevIdx;
        highlightEndIdx = prevIdx; // 环线：终点就是起点
      }
    } else {
      targetIdx = rt.idx;
      prevIdx = -1;
      // 静止状态：高亮从当前站点到终点站
      if (hasStartTerm) {
        // 如果有起点和终点设置，高亮从起点到终点
        highlightStartIdx = startIdx;
        highlightEndIdx = termIdx;
      } else {
        // 如果没有设置，高亮从当前站点到终点（整个环线）
        highlightStartIdx = rt.idx;
        highlightEndIdx = rt.idx; // 环线：终点就是起点
      }
    }
    
    // 先绘制灰色背景（整个路径）
    const trackBackground = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    trackBackground.setAttribute('d', d);
    trackBackground.setAttribute('fill', 'none');
    trackBackground.setAttribute('stroke', '#ccc');
    trackBackground.setAttribute('stroke-width', '18');
    svg.appendChild(trackBackground);

    // 已过站判定：与直线/C 型一致，已过站区间不再绘制高亮色段（显示为灰底）
    const ringDir = (m && (m.dirType === 'inner' || m.dirType === 'down')) ? 'inner' : 'outer';
    const currIdxForRun = (rt && typeof rt.idx === 'number') ? rt.idx : 0;
    const stateForRun = (rt && typeof rt.state === 'number') ? rt.state : 0;
    const getRunStatus = (idx) => {
      if (idx === currIdxForRun && stateForRun === 0) return 'current';
      if (ringDir === 'outer') {
        if (idx < currIdxForRun) return 'past';
        if (idx === currIdxForRun && stateForRun === 1) return 'past';
        return 'future';
      }
      if (idx > currIdxForRun) return 'past';
      if (idx === currIdxForRun && stateForRun === 1) return 'past';
      return 'future';
    };
    
    // 为每两个相邻站点创建独立的线段
    for (let i = 0; i < sts.length; i++) {
      const nextI = (i + 1) % sts.length;
      const st1 = sts[i];
      const st2 = sts[nextI];
      if (!st1 || !st2) continue;
      
      // 短交路：线段必须在运营区内才可高亮，运营区外（含左侧半环等）一律灰色
      const isInServiceRange = !hasStartTerm || (
        (minIdx <= maxIdx && i >= minIdx && i < maxIdx) ||
        (minIdx > maxIdx && (i >= minIdx || i < maxIdx))
      );
      
      // 判断线段是否在高亮范围内
      // 环线模式：高亮从highlightStartIdx到highlightEndIdx的线段
      let isInHighlightRange = false;
      
      // 判断首末站之间的线段（从最后一个站点到第一个站点的线段）
      // 在环线中，如果i是最后一个站点（sts.length - 1），那么nextI是0（第一个站点）
      const isLastToFirstSegment = (i === sts.length - 1 && nextI === 0);
      
      // 如果起点和终点相同，高亮整个环线
      if (highlightStartIdx === highlightEndIdx) {
        isInHighlightRange = true;
      } else {
        // 先判断是否是首末站之间的线段，如果是，优先处理
        if (isLastToFirstSegment) {
          // 首末站之间的线段：在环线模式下，如果高亮范围跨越了首末站，或者高亮范围包含了最后一个站点或第一个站点，首末站之间的线段应该被高亮
          // 情况1：高亮范围跨越了首末站（起点在终点之后，或终点在起点之后）
          const crossesStartEnd = (highlightStartIdx > highlightEndIdx) || (highlightEndIdx < highlightStartIdx);
          // 情况2：高亮范围包含第一个站点（起点是0，或终点是0）
          const includesFirstStation = (highlightStartIdx === 0) || (highlightEndIdx === 0);
          // 情况3：高亮范围包含最后一个站点（终点是最后一个站点，或起点是最后一个站点）
          const includesLastStation = (highlightEndIdx === sts.length - 1) || (highlightStartIdx === sts.length - 1);
          // 情况4：高亮范围从第一个站点开始且到最后一个站点结束（完整环线）
          const fullLoop = (highlightStartIdx === 0 && highlightEndIdx === sts.length - 1) || 
                          (highlightStartIdx === sts.length - 1 && highlightEndIdx === 0);
          
          // 在环线模式下，如果高亮范围包含第一个站点或最后一个站点，首末站之间的线段应该被高亮
          // 这是因为在环线中，从最后一个站点到第一个站点是连续的
          // 特别地，如果高亮范围从第一个站点开始且到最后一个站点结束，那么首末站之间的线段应该被高亮
          if (crossesStartEnd || includesFirstStation || includesLastStation || fullLoop) {
            isInHighlightRange = true;
          }
          
        } else {
          // 非首末站之间的线段：正常判断
        if (m.dirType === 'outer') {
          // 外环：从highlightStartIdx向前到highlightEndIdx
          if (highlightStartIdx < highlightEndIdx) {
            // 正常情况：从startIdx到termIdx的线段
            isInHighlightRange = (i >= highlightStartIdx && i < highlightEndIdx);
          } else {
            // 跨过起点的情况（起点在终点之后）
            isInHighlightRange = (i >= highlightStartIdx || i < highlightEndIdx);
          }
        } else {
          // 内环：从highlightEndIdx向前到highlightStartIdx（方向相反）
          if (highlightEndIdx < highlightStartIdx) {
            // 正常情况：从termIdx到startIdx
            isInHighlightRange = (i >= highlightEndIdx && i < highlightStartIdx);
          } else {
            // 跨过起点的情况（终点在起点之后）
            isInHighlightRange = (i >= highlightEndIdx || i < highlightStartIdx);
          }
          }
        }
      }
      
      // 检查是否在自定义颜色范围内
      let customColor = null;
      if (m.customColorRanges && Array.isArray(m.customColorRanges)) {
        for (const range of m.customColorRanges) {
          const rangeStart = range.startIdx !== undefined ? parseInt(range.startIdx) : -1;
          const rangeEnd = range.endIdx !== undefined ? parseInt(range.endIdx) : -1;
          const rangeColor = range.color || '#ff0000';
          // 检查线段是否在自定义颜色范围内
          // 对于环线，需要处理循环的情况
          let isInCustomRange = false;
          if (rangeStart >= 0 && rangeEnd >= 0) {
            if (rangeStart <= rangeEnd) {
              // 正常范围（不跨过起点）
              isInCustomRange = (i >= rangeStart && i < rangeEnd);
            } else {
              // 跨过起点的情况（例如从最后一个站点到第一个站点）
              isInCustomRange = (i >= rangeStart || i < rangeEnd);
            }
            // 特殊处理：首末站之间的线段
            if (isLastToFirstSegment && (rangeStart === 0 || rangeEnd === sts.length - 1 || rangeStart > rangeEnd)) {
              isInCustomRange = true;
            }
          }
          if (isInCustomRange) {
            customColor = rangeColor;
            break;
          }
        }
      }
      
      // 确定线段颜色
      let segmentColor = '#ccc'; // 默认灰色
      // 短交路：运营区外线段（含左侧半环）一律灰色，不高亮
      if (!isInServiceRange) {
        segmentColor = '#ccc';
      } else if (isLastToFirstSegment && isInHighlightRange) {
        // 首末站之间的线段在运营区内且在高亮范围内，使用主题色
        segmentColor = m.themeColor || 'var(--theme)';
      } else if (customColor) {
        segmentColor = customColor;
      } else if (isInHighlightRange) {
        // 线段在运营区内且在高亮范围内，使用主题色
        segmentColor = m.themeColor || 'var(--theme)';
      }

      // 已过站：不绘制高亮色段，保留灰底轨
      if (segmentColor !== '#ccc') {
        const status1 = getRunStatus(i);
        const status2 = getRunStatus(nextI);
        if (status1 === 'past' && status2 === 'past') {
          segmentColor = '#ccc';
        }
      }
      
      // 如果线段是灰色，不需要单独绘制（背景已经是灰色）
      if (segmentColor === '#ccc') continue;
      
      // 计算线段在路径上的距离
      let d1 = getStDist(i);
      let d2 = getStDist(nextI);
      // 处理循环路径的情况
      const isWrapping = (d2 < d1);
      if (isWrapping) d2 += perimeter;
      const segLen = d2 - d1;
      
      // 计算stroke-dashoffset
      // 对于首末站之间的线段（跨过起点），需要特殊处理
      let dashOffset = -d1;
      if (isLastToFirstSegment && isWrapping) {
        // 对于首末站之间的线段，d1接近perimeter，d2已经加上了perimeter
        // 线段实际上是从d1到perimeter，然后从0到d2_original
        // 由于路径是闭合的，我们需要调整偏移量
        // 当d1接近perimeter时，使用perimeter - d1作为偏移量
        // 这样线段会从路径末尾正确显示到路径开头
        const d2Original = d2 - perimeter; // 第一个站点的原始距离
        // 线段从d1开始，到d2Original结束（通过perimeter）
        // 偏移量应该让线段从d1位置开始显示
        // 由于d1接近perimeter，我们需要确保偏移量正确
        // 使用perimeter - d1作为偏移量，这样线段会从d1位置开始
        if (d1 >= perimeter) {
          // 如果d1 >= perimeter，使用模运算
          dashOffset = -(d1 % perimeter);
        } else {
          // 正常情况，使用-d1
          // 对于闭合路径，-d1应该能正确工作
          dashOffset = -d1;
        }
      }
      
      // 创建独立的线段路径
      if (isLastToFirstSegment && isWrapping) {
        // 对于首末站之间的线段，需要分成两段绘制：
        // 1. 从d1到perimeter的线段
        // 2. 从0到d2Original的线段
        const d2Original = d2 - perimeter;
        const segLen1 = perimeter - d1; // 从d1到perimeter的长度
        const segLen2 = d2Original; // 从0到d2Original的长度
        
        // 第一段：从d1到perimeter
        if (segLen1 > 0) {
          const segmentPath1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          segmentPath1.setAttribute('d', d);
          segmentPath1.setAttribute('fill', 'none');
          segmentPath1.setAttribute('stroke', segmentColor);
          segmentPath1.setAttribute('stroke-width', '18');
          segmentPath1.setAttribute('stroke-dasharray', `${segLen1} ${perimeter}`);
          segmentPath1.setAttribute('stroke-dashoffset', `-${d1}`);
          segmentPath1.dataset.segmentIndex = i;
          segmentPath1.dataset.station1Idx = i;
          segmentPath1.dataset.station2Idx = nextI;
          segmentPath1.dataset.part = '1';
          svg.appendChild(segmentPath1);
        }
        
        // 第二段：从0到d2Original
        if (segLen2 > 0) {
          const segmentPath2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          segmentPath2.setAttribute('d', d);
          segmentPath2.setAttribute('fill', 'none');
          segmentPath2.setAttribute('stroke', segmentColor);
          segmentPath2.setAttribute('stroke-width', '18');
          segmentPath2.setAttribute('stroke-dasharray', `${segLen2} ${perimeter}`);
          segmentPath2.setAttribute('stroke-dashoffset', '0');
          segmentPath2.dataset.segmentIndex = i;
          segmentPath2.dataset.station1Idx = i;
          segmentPath2.dataset.station2Idx = nextI;
          segmentPath2.dataset.part = '2';
          svg.appendChild(segmentPath2);
        }
      } else {
        // 正常线段：使用单一路径
      const segmentPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      segmentPath.setAttribute('d', d);
      segmentPath.setAttribute('fill', 'none');
      segmentPath.setAttribute('stroke', segmentColor);
      segmentPath.setAttribute('stroke-width', '18');
      // 使用stroke-dasharray和stroke-dashoffset来只显示线段部分
      // dasharray格式: "线段长度 总长度"，然后通过offset偏移到正确位置
      segmentPath.setAttribute('stroke-dasharray', `${segLen} ${perimeter}`);
        segmentPath.setAttribute('stroke-dashoffset', `${dashOffset}`);
      segmentPath.dataset.segmentIndex = i;
      segmentPath.dataset.station1Idx = i;
      segmentPath.dataset.station2Idx = nextI;
      svg.appendChild(segmentPath);
      }
    }
    const measurePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    measurePath.setAttribute('d', d);
    measurePath.style.display = 'none';
    svg.appendChild(measurePath);
    sts.forEach((st, i) => {
      const dist = getStDist(i);
      const pt = measurePath.getPointAtLength(dist);
      const node = mkNode(st, i, 'loop', appData, rt);
      applyLoopEnglishWrapLikeCType(node);
      node.style.left = `${pt.x}px`;
      node.style.top = `${pt.y}px`;
      const label = node.querySelector('.n-txt');
      const isUpperHalf = pt.y < cy;
      // 环线站名倾斜：先按路径切线计算角度，在水平段（切线约 0°）改用固定倾角，与 C 型/参考图一致
      const distPrev = (dist - 8 + perimeter) % perimeter;
      const distNext = (dist + 8) % perimeter;
      const pPrev = measurePath.getPointAtLength(distPrev);
      const pNext = measurePath.getPointAtLength(distNext);
      let angle = Math.atan2(pNext.y - pPrev.y, pNext.x - pPrev.x) * 180 / Math.PI;
      const RING_TILT_DEG = 38; // 固定倾角（度），与 C 型风格一致
      const isNearHorizontal = Math.abs(angle) < 10 || Math.abs(Math.abs(angle) - 180) < 10;
      if (isNearHorizontal) {
        // 水平段（切线约 0° 或 180°）：上下半环都往左倾斜
        angle = -RING_TILT_DEG;
      }
      // 换乘/暂缓等标签移到环线内侧空白区域（两轨之间的空隙），不压在圆点上
      const xBox = label.querySelector('.x-box');
      if (xBox) {
        xBox.remove();
        node.insertBefore(xBox, node.firstChild); // 插入到节点最前（在 .dot 前）
        xBox.style.position = 'absolute';
        xBox.style.left = '50%';
        xBox.style.transform = 'translateX(-50%)';
        xBox.style.pointerEvents = 'none';
        xBox.style.zIndex = '12';
        xBox.style.writingMode = 'horizontal-tb';
        xBox.style.direction = 'ltr';
        // 与 C 型一致：横排布局，多标签一行显示；显式设 flex-direction 与 width 避免被父级压成竖排
        xBox.style.display = 'flex';
        xBox.style.flexDirection = 'row';
        xBox.style.flexWrap = 'wrap';
        xBox.style.alignItems = 'center';
        xBox.style.justifyContent = 'center';
        xBox.style.gap = '3px';
        xBox.style.width = 'max-content';
        xBox.style.minWidth = 'max-content';
        // 允许环线换乘标签的阴影完整显示，不裁切
        xBox.style.overflow = 'visible';
        // 子元素为 span 标签，设为不收缩以便横排稳定
        Array.from(xBox.children).forEach((child) => {
          if (child && child.style) {
            child.style.flexShrink = '0';
          }
        });
        // 上半环：圆点在上轨，内侧在下方 → 标签放在圆点下方
        // 下半环：圆点在下轨，内侧在上方 → 标签放在圆点上方
        if (isUpperHalf) {
          xBox.style.top = 'calc(50% + 20px)';
          xBox.style.transform = 'translate(-50%, 0)';
        } else {
          xBox.style.top = 'calc(50% - 20px)';
          xBox.style.transform = 'translate(-50%, -100%)';
        }
      }
      if (isUpperHalf) {
        // 上半环：第一个字靠近圆点（与 C 型一致），左边缘对齐圆点，左对齐文本
        label.style.top = '0';
        label.style.bottom = 'auto';
        label.style.left = '50%'; // 圆点在节点中心
        label.style.textAlign = 'left';
        label.style.transformOrigin = '0% 100%'; // 以标签左下为旋转中心，贴近圆点
        label.style.transform = `translate(0, calc(-100% - 10px)) rotate(${angle}deg)`;
      } else {
        // 下半环：最后一个字靠近圆点（与 C 型一致），右边缘对齐圆点，右对齐文本；缩小与圆点间距
        label.style.top = '16px';
        label.style.bottom = 'auto';
        label.style.left = '50%'; // 圆点在节点中心
        label.style.textAlign = 'right';
        label.style.transformOrigin = '100% 0%'; // 以标签右上为旋转中心，贴近圆点
        label.style.transform = `translate(-100%, 0) rotate(${angle}deg)`;
      }
      const dot = node.querySelector('.dot');
      const isStopAllowed = isStopAllowedAtIndex(i, appData);
      if ((st.skip || !isStopAllowed) && dot) {
        dot.style.background = '#fff';
        dot.style.borderColor = '#ccc';
        dot.style.width = '24px';
        dot.style.height = '24px';
        if (label) label.style.opacity = '0.6';
      } else if (i === targetIdx && dot) {
        // 下一站：白底 + 线路主题色描边 + 放大呼吸动画
        const accent = getThemeColorByStationIndex(m, i, '#00b894');
        dot.style.background = '#fff';
        dot.style.borderColor = accent;
        dot.style.boxShadow = 'none';
        dot.style.animation = 'dot-target-scale-pulse 1.1s ease-in-out infinite';
        if (label) {
          const highlightNameColor = (st && Array.isArray(st.xfer) && st.xfer.length > 0)
            ? '#c00'
            : getThemeColorByStationIndex(m, i, '#00b894');
          label.style.color = highlightNameColor;
          const enEl = label.querySelector('.en');
          if (enEl) enEl.style.color = highlightNameColor;
        }
      } else if (i === prevIdx && dot) {
        dot.style.background = '#fff';
        dot.style.borderColor = '#ccc';
        dot.style.boxShadow = 'none';
        if (label) label.style.color = '#999';
      }

      // 已过站：圆点压灰（与环线线路条一致，保留下一站反色圆点）
      if (dot && !st.skip && i !== targetIdx) {
        try {
          const status = getRunStatus(i);
          if (status === 'past') {
            dot.style.background = '#fff';
            dot.style.borderColor = '#ccc';
            dot.style.boxShadow = 'none';

            // 站名也压灰
            if (label) {
              label.style.color = '#999';
              label.style.opacity = '0.7';
              const enEl = label.querySelector('.en');
              if (enEl) {
                enEl.style.color = '#ccc';
                enEl.style.opacity = '0.7';
              }
            }
          }
        } catch (e) {}
      }
      // 短交路：运营区外站点与圆点压暗（与直线模式一致）
      const isOutsideRange = hasStartTerm && (
        (minIdx <= maxIdx && (i < minIdx || i > maxIdx)) ||
        (minIdx > maxIdx && i > maxIdx && i < minIdx)
      );
      if (isOutsideRange && dot) {
        dot.style.background = '#fff';
        dot.style.borderColor = '#ccc';
        dot.style.width = '24px';
        dot.style.height = '24px';
        dot.style.boxShadow = 'none';
        dot.style.animation = 'none';
        if (label) label.style.opacity = '0.6';
        if (label) label.style.color = '#999';
      }
      // 规则：换乘站只要未过站，站名始终红色（优先级高）
      if (label && st && Array.isArray(st.xfer) && st.xfer.length > 0 && !st.skip && !isOutsideRange && isStopAllowedAtIndex(i, appData)) {
        let isPast = false;
        try {
          isPast = getRunStatus(i) === 'past';
        } catch (e) {
          isPast = false;
        }
        if (!isPast) {
          label.style.color = '#c00';
          const enEl = label.querySelector('.en');
          if (enEl) enEl.style.color = '#c00';
        }
      }
      // 环线绘制
      wrapper.appendChild(node);
      const nextI = (i + 1) % sts.length;
      let d1 = dist;
      let d2 = getStDist(nextI);
      if (d2 < d1) d2 += perimeter;
      const segLen = d2 - d1;
      const isCurrentSeg = rt.state === 1 && ((prevIdx === i && targetIdx === nextI) || (prevIdx === nextI && targetIdx === i));
      // 短交路：仅运营区内线段显示箭头，运营区外不显示（与直线模式一致）
      const isInServiceRange = !hasStartTerm || (
        (minIdx <= maxIdx && i >= minIdx && i < maxIdx) ||
        (minIdx > maxIdx && (i >= minIdx || i < maxIdx))
      );
      if (isInServiceRange) {
        // 环线箭头：间距与线性图同款缩放；当前站→下一站沿 path 采样关键帧周期滑动（与 C 型、直线语义一致）
        const baseStationCount = 21;
        const baseSpacingPx = 20;
        const scaleRatio = Math.max(0.4, Math.min(1.0, baseStationCount / sts.length));
        const desiredGapPx = Math.max(8, Math.round(baseSpacingPx * scaleRatio));
        const maxGapPx = segLen * 0.6;
        const gapPx = Math.min(desiredGapPx, maxGapPx);
        const halfGap = gapPx / 2;
        const centerU = d1 + segLen / 2;
        const forwardAlongSeg = (prevIdx === i && targetIdx === nextI);
        const padPath = Math.min(segLen * 0.12, Math.max(2, halfGap * 0.5));
        let centerStart;
        let centerEnd;
        if (forwardAlongSeg) {
          centerStart = d1 + halfGap + padPath;
          centerEnd = d2 - halfGap - padPath;
        } else {
          centerStart = d2 - halfGap - padPath;
          centerEnd = d1 + halfGap + padPath;
        }
        const canSlide = Math.abs(centerEnd - centerStart) > 4;
        const normDist = (x) => ((x % perimeter) + perimeter) % perimeter;

        const tangentAngleAtRing = (distU) => {
          const t = normDist(distU);
          const pA = measurePath.getPointAtLength((t - 2 + perimeter) % perimeter);
          const pB = measurePath.getPointAtLength((t + 2) % perimeter);
          let ang = Math.atan2(pB.y - pA.y, pB.x - pA.x) * 180 / Math.PI;
          if (m.dirType === 'inner') ang += 180;
          return ang;
        };
        /** 相邻关键帧与 atan2 的 ±180° 不连续点对齐，避免 rotate 插值扫一整圈（左半环更易触发） */
        const unwrapAngleDeg = (prevDeg, rawDeg) => {
          let a = rawDeg;
          while (a - prevDeg > 180) a -= 360;
          while (a - prevDeg < -180) a += 360;
          return a;
        };

        const appendRingArrow = (aDistMod, pathDistFrom, pathDistTo) => {
          // display-3 风格：环线箭头静止，仅当前区间闪烁
          const useAnim = false;
          const t0 = useAnim ? normDist(pathDistFrom) : normDist(aDistMod);
          const ptArr = measurePath.getPointAtLength(t0);
          const angle0 = tangentAngleAtRing(t0);

          const wrap = document.createElement('div');
          wrap.style.position = 'absolute';
          wrap.style.left = `${ptArr.x}px`;
          wrap.style.top = `${ptArr.y}px`;
          wrap.style.transform = 'translate(-50%, -50%)';
          wrap.style.zIndex = '3';
          wrap.style.pointerEvents = 'none';

          const arrow = document.createElement('div');
          arrow.innerHTML = '<i class="fas fa-chevron-right"></i>';
          arrow.style.lineHeight = '1';
          const arrowI = arrow.firstElementChild;
          if (arrowI) {
            arrowI.classList.add('segment-arrow');
            if (isCurrentSeg) arrowI.classList.add('segment-arrow-current');
            else arrowI.classList.add('segment-arrow-default');
          }
          arrow.style.transform = `rotate(${angle0}deg)`;
          arrow.style.fontSize = '20px';
          wrap.appendChild(arrow);
          wrapper.appendChild(wrap);

          if (useAnim && typeof wrap.animate === 'function') {
            const steps = 20;
            const kfPos = [];
            const kfRot = [];
            const arrowOpacityAt = (u) => {
              if (u <= 0) return 0;
              if (u < 0.08) return u / 0.08;
              if (u > 0.94) return Math.max(0, (1 - u) / 0.06);
              return 1;
            };
            let prevRot = angle0;
            for (let s = 0; s <= steps; s++) {
              const u = s / steps;
              const d = pathDistFrom + (pathDistTo - pathDistFrom) * u;
              const tc = normDist(d);
              const p = measurePath.getPointAtLength(tc);
              kfPos.push({ left: `${p.x}px`, top: `${p.y}px`, offset: u, opacity: arrowOpacityAt(u) });
              const raw = tangentAngleAtRing(d);
              const rot = s === 0 ? angle0 : unwrapAngleDeg(prevRot, raw);
              prevRot = rot;
              kfRot.push({ transform: `rotate(${rot}deg)`, offset: u });
            }
            const travel = Math.abs(pathDistTo - pathDistFrom);
            const durationMs = 1000 * Math.min(6, Math.max(2.4, travel / 85));
            const opts = { duration: durationMs, iterations: Infinity, easing: 'linear' };
            try {
              wrap.animate(kfPos, opts);
              arrow.animate(kfRot, opts);
            } catch (e) {}
          }
        };

        const offsets = [-halfGap, halfGap];
        offsets.forEach((off, k) => {
          const aDistMod = (centerU + off + perimeter) % perimeter;
          let dFrom = null;
          let dTo = null;
          if (canSlide) {
            dFrom = centerStart + (k === 0 ? -halfGap : halfGap);
            dTo = centerEnd + (k === 0 ? -halfGap : halfGap);
          }
          appendRingArrow(aDistMod, dFrom, dTo);
        });
      }
    });
    wrapper.appendChild(svg);
    // 环线不再根据当前站点移动视口，保持固定视图
  };

  const startRec = async (bps) => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return;
    try {
      // 降低帧率到 30fps 以提高兼容性和稳定性，避免某些机器上的花屏问题
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser', frameRate: 30 },
        audio: false
      });
      const recTip = locateId('rec-tip');
      if (recTip) recTip.style.display = 'block';
      
      // 优先使用 VP8（兼容性更好），如果支持 VP9 再使用 VP9
      let options = { mimeType: 'video/webm;codecs=vp8', videoBitsPerSecond: bps };
      if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) {
        options.mimeType = 'video/webm;codecs=vp9';
      } else if (!MediaRecorder.isTypeSupported(options.mimeType)) {
        options.mimeType = 'video/webm';
      }
      
      recorder = new MediaRecorder(stream, options);
      chunks = [];
      recorder.ondataavailable = (e) => {
        // 验证数据有效性，避免损坏的帧导致花屏
        if (e.data && e.data.size > 0) {
          chunks.push(e.data);
        }
      };
      recorder.onerror = (e) => {
        console.error('录制错误:', e);
        if (recTip) recTip.style.display = 'none';
        if (bc) bc.postMessage({ t: 'REC_STOP_ERR' });
      };
      recorder.onstop = () => {
        // 验证所有数据块是否有效
        if (chunks.length === 0) {
          alert('录制失败：未捕获到任何数据');
          if (recTip) recTip.style.display = 'none';
          return;
        }
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'MetroPIDS_' + new Date().toISOString().replace(/[:.]/g, '-') + '.webm';
        a.click();
        // 清理资源
        setTimeout(() => {
          URL.revokeObjectURL(url);
          chunks = [];
        }, 100);
        if (recTip) recTip.style.display = 'none';
      };
      // 添加 timeslice 参数（1000ms），定期触发 dataavailable，避免数据块过大导致内存问题或花屏
      recorder.start(1000);
      postRealtimeMessage({ t: 'REC_STARTED' });
    } catch (err) {
      console.error(err);
      alert('录制启动失败，请检查浏览器权限');
      postRealtimeMessage({ t: 'REC_STOP_ERR' });
    }
  };

  const stopRec = () => {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  };

  // SYNC 去重：主进程/WebSocket 会周期性推送同样的数据。
  // 之前每次 SYNC 都重建整张线路图，会把箭头 CSS/WAAPI 动画不断重置，
  // 看起来就像“箭头不动了”。只有数据/实时状态真的变化时才重绘。
  let lastSyncAppDataJson = null;
  let lastSyncRtIdx = null;
  let lastSyncRtState = null;
  const shouldRenderSync = (nextAppData, nextRt) => {
    let json = null;
    try {
      json = JSON.stringify(nextAppData || null);
    } catch (e) {
      json = String(nextAppData);
    }
    const rtIdx = nextRt && Number.isFinite(Number(nextRt.idx)) ? Number(nextRt.idx) : null;
    const rtState = nextRt && Number.isFinite(Number(nextRt.state)) ? Number(nextRt.state) : null;
    const changed =
      json !== lastSyncAppDataJson ||
      rtIdx !== lastSyncRtIdx ||
      rtState !== lastSyncRtState;
    lastSyncAppDataJson = json;
    lastSyncRtIdx = rtIdx;
    lastSyncRtState = rtState;
    return changed;
  };

  const handleBroadcastMessage = (event) => {
    const data = event.data;
    if (!data || !data.t) return;
    if (data.t === 'SYNC') {
      const syncChanged = shouldRenderSync(data.d, data.r || rt);
      appData = data.d;
      try {
        if (appData && appData.meta && data.settings && data.settings.display) {
          const pathnameForMerge = typeof window !== 'undefined' && window.location && window.location.pathname ? window.location.pathname : '';
          const mergeVal = pathnameForMerge.includes('/display-3/')
            ? data.settings.display.display3LineNameMerge
            : data.settings.display.display1LineNameMerge;
          if (mergeVal !== undefined) {
            appData.meta.lineNameMerge = !!mergeVal;
          }
        }
      } catch (e) {}
      // 自动检测并应用短交路逻辑（如果首末站是暂缓车站）
      if (appData) {
        autoApplyShortTurnIfNeeded(appData);
      }
      rt = data.r || rt;
      // 主应用下发的线路图布局（显示端设置中的「线路图布局」）
      const pathname = typeof window !== 'undefined' && window.location && window.location.pathname ? window.location.pathname : '';
      const preferredLayout = pathname.includes('/display-3/')
        ? (data.settings && data.settings.display && data.settings.display.display3LayoutMode)
        : (data.settings && data.settings.display && data.settings.display.display1LayoutMode);
      if (preferredLayout === 'linear' || preferredLayout === 'c-type') {
        if (preferredLayout !== layoutMode) {
          setLayoutModeAndRedraw(preferredLayout, () => {
            renderDisp();
          });
        }
      }
      // display-1：壁纸（到站/结束页）
      try {
        if (root.classList.contains('display-1') && data.settings && data.settings.display) {
          const wpUrl = data.settings.display.display1WallpaperDataUrl;
          const wpOpacity = data.settings.display.display1WallpaperOpacity;
          const vPos =
            (data.settings.display.displays &&
              data.settings.display.displays['display-1'] &&
              data.settings.display.displays['display-1'].virtualPosition) ||
            data.settings.display.display1VirtualPosition ||
            data.settings.display1VirtualPosition;
          if (wpUrl !== undefined || wpOpacity !== undefined) {
            if (!display1WallpaperState) display1WallpaperState = loadDisplay1WallpaperState() || { dataUrl: '', opacity: 0.35 };
            const next = { ...display1WallpaperState };
            if (wpUrl !== undefined) next.dataUrl = (typeof wpUrl === 'string') ? wpUrl : '';
            if (wpOpacity !== undefined) {
              const op = Number.isFinite(wpOpacity) ? wpOpacity : parseFloat(wpOpacity);
              next.opacity = Number.isFinite(op) ? Math.max(0, Math.min(1, op)) : next.opacity;
            }
            display1WallpaperState = next;
            applyDisplay1Wallpaper(root, display1WallpaperState);
            saveDisplay1WallpaperState(display1WallpaperState);
          }
          if (vPos !== undefined) {
            applyDisplay1VirtualPosition(vPos);
          }
        }
      } catch (e) {
        // ignore
      }
      // 更新换乘检测显示（需要当前 rt.state 以支持“下一站/到站”范围开关）
      updateXferCheck(xferCheckElement, appData, rt);
      if (syncChanged) renderDisp();
    }
    if (data.t === 'REC_START') {
      startRec(data.bps);
    }
    if (data.t === 'REC_STOP') {
      stopRec();
    }
  };

  const handleWindowMessage = (event) => {
    const data = event.data;
    if (!data || data.t !== 'SYNC') return;
    const syncChanged = shouldRenderSync(data.d, data.r || rt);
    appData = data.d;
    try {
      if (appData && appData.meta && data.settings && data.settings.display) {
        const pathnameForMerge = typeof window !== 'undefined' && window.location && window.location.pathname ? window.location.pathname : '';
        const mergeVal = pathnameForMerge.includes('/display-3/')
          ? data.settings.display.display3LineNameMerge
          : data.settings.display.display1LineNameMerge;
        if (mergeVal !== undefined) {
          appData.meta.lineNameMerge = !!mergeVal;
        }
      }
    } catch (e) {}
    // 自动检测并应用短交路逻辑（如果首末站是暂缓车站）
    if (appData) {
      autoApplyShortTurnIfNeeded(appData);
    }
    rt = data.r || rt;
    // 主应用下发的线路图布局
    const pathname = typeof window !== 'undefined' && window.location && window.location.pathname ? window.location.pathname : '';
    const preferredLayout = pathname.includes('/display-3/')
      ? (data.settings && data.settings.display && data.settings.display.display3LayoutMode)
      : (data.settings && data.settings.display && data.settings.display.display1LayoutMode);
    if (preferredLayout === 'linear' || preferredLayout === 'c-type') {
      if (preferredLayout !== layoutMode) {
        setLayoutModeAndRedraw(preferredLayout, () => {
          renderDisp();
        });
      }
    }
    // display-1：壁纸（到站/结束页）
    try {
      if (root.classList.contains('display-1') && data.settings && data.settings.display) {
        const wpUrl = data.settings.display.display1WallpaperDataUrl;
        const wpOpacity = data.settings.display.display1WallpaperOpacity;
        if (wpUrl !== undefined || wpOpacity !== undefined) {
          if (!display1WallpaperState) display1WallpaperState = loadDisplay1WallpaperState() || { dataUrl: '', opacity: 0.35 };
          const next = { ...display1WallpaperState };
          if (wpUrl !== undefined) next.dataUrl = (typeof wpUrl === 'string') ? wpUrl : '';
          if (wpOpacity !== undefined) {
            const op = Number.isFinite(wpOpacity) ? wpOpacity : parseFloat(wpOpacity);
            next.opacity = Number.isFinite(op) ? Math.max(0, Math.min(1, op)) : next.opacity;
          }
          display1WallpaperState = next;
          applyDisplay1Wallpaper(root, display1WallpaperState);
          saveDisplay1WallpaperState(display1WallpaperState);
        }
      }
    } catch (e) {
      // ignore
    }
    // 更新换乘检测显示（需要当前 rt.state 以支持“下一站/到站”范围开关）
    updateXferCheck(xferCheckElement, appData, rt);
    if (syncChanged) renderDisp();
  };

  const restoreSnapshot = () => {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const raw = window.localStorage.getItem(DISPLAY_SNAPSHOT_KEY);
    if (!raw) return false;
    try {
      const data = JSON.parse(raw);
      if (!data || data.t !== 'SYNC') return false;
      appData = data.d;
      // 自动检测并应用短交路逻辑（如果首末站是暂缓车站）
      if (appData) {
        autoApplyShortTurnIfNeeded(appData);
      }
      rt = data.r || rt;
      // 更新换乘检测显示（需要当前 rt.state 以支持“下一站/到站”范围开关）
      updateXferCheck(xferCheckElement, appData, rt);
      if (appData) renderDisp();
      return true;
    } catch (err) {
      console.warn('Failed to restore display snapshot', err);
      return false;
    } finally {
      window.localStorage.removeItem(DISPLAY_SNAPSHOT_KEY);
    }
  };

  window.addEventListener('resize', fitScreen);
  clockTimer = setInterval(updateClock, 1000);
  updateClock();
  fitScreen();
  let restored = false;
  if (bc) {
    bc.addEventListener('message', handleBroadcastMessage);
    bc.postMessage({ t: 'REQ' });
    restored = restoreSnapshot();
  } else {
    restored = restoreSnapshot();
  }
  if (wsEnabled) {
    wsManualClose = false;
    connectWsBridgeClient();
    startWsAccessPromptWatchdog();
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('message', handleWindowMessage);
  }
  document.addEventListener('keydown', handleKeyDown);
  renderDisp();

  // 调试辅助：在浏览器控制台调用可绘制示例环线
  if (typeof window !== 'undefined') {
    window.debugRenderRing = function(count = 18, idx = 2, dir = 'outer') {
      try {
        const c = locateId('d-map') || root.querySelector('#scaler');
        if (!c) return console.warn('No container found for ring render');
        const m = { dirType: dir, themeColor: getComputedStyle(root).getPropertyValue('--theme') || '#00b894', mode: 'loop' };
        const sts = [];
        for (let i = 0; i < count; i++) sts.push({ name: `站 ${i+1}`, en: `St ${i+1}` });
        // 确保 drawRing 在此作用域可用
        if (typeof drawRing === 'function') drawRing(c, sts, m);
        else console.warn('drawRing() not available');
      } catch (err) { console.warn('debugRenderRing failed', err); }
    };
  }

  return () => {
    // 清理警告相关的事件监听器和定时器
    cleanupWarning();
    
    window.removeEventListener('resize', fitScreen);
    document.removeEventListener('keydown', handleKeyDown);
    if (bc) bc.removeEventListener('message', handleBroadcastMessage);
    stopWsBridgeClient();
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', handleWindowMessage);
    }
    if (wsPromptTimer) {
      clearInterval(wsPromptTimer);
      wsPromptTimer = null;
    }
    if (clockTimer) clearInterval(clockTimer);
    cleanupArrivalTimer();
    stopRec();
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  };
}
