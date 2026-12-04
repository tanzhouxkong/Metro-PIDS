// UI 1.0（深圳地铁 17 号线风格）设计令牌
//
// 参考稿：%TEMP%\d4ui1\{ov,arr,next}.png（线路全图 / 停靠站 / 下一站）
// 所有三屏共用这里的颜色与尺寸变量，避免各屏各写一套色值。

export const UI1_COLORS = {
  pageBg: '#EFEFEF',
  headerBg: '#F1F1F1',
  headerBorder: '#9A9A9A',
  panelBg: '#FBFBFB',
  text: '#1A1A1A',
  subText: '#5A5A5A',
  faintText: '#8C8C8C',
  terminusBar: '#4D4D4D',
  linePink: '#EFC9D9',
  linePinkSoft: '#F3DAE4',
  green: '#2BA84A',
  greenRing: '#BDBDBD',
  yellow: '#FFD400',
  orange: '#F5A623',
  blue: '#1E73BE',
  purple: '#7B4FA0',
  grayLine: '#9E9E9E',
  grayDot: '#C9C9C9',
  divider: '#9E9E9E'
}

/**
 * 注入到 UI 1.0 根容器的 CSS 变量。
 * @returns {Record<string,string>}
 */
export function ui1Vars() {
  return {
    '--ui1-page-bg': UI1_COLORS.pageBg,
    '--ui1-header-bg': UI1_COLORS.headerBg,
    '--ui1-header-border': UI1_COLORS.headerBorder,
    '--ui1-panel-bg': UI1_COLORS.panelBg,
    '--ui1-text': UI1_COLORS.text,
    '--ui1-sub-text': UI1_COLORS.subText,
    '--ui1-faint-text': UI1_COLORS.faintText,
    '--ui1-terminus-bar': UI1_COLORS.terminusBar,
    '--ui1-line': UI1_COLORS.linePink,
    '--ui1-line-soft': UI1_COLORS.linePinkSoft,
    '--ui1-green': UI1_COLORS.green,
    '--ui1-green-ring': UI1_COLORS.greenRing,
    '--ui1-yellow': UI1_COLORS.yellow,
    '--ui1-orange': UI1_COLORS.orange,
    '--ui1-blue': UI1_COLORS.blue,
    '--ui1-purple': UI1_COLORS.purple,
    '--ui1-gray-line': UI1_COLORS.grayLine,
    '--ui1-gray-dot': UI1_COLORS.grayDot,
    '--ui1-divider': UI1_COLORS.divider
  }
}
