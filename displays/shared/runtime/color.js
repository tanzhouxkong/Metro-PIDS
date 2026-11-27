// 显示端共享颜色工具（纯函数，不依赖 DOM / 模块级可变状态）
// 提取自 displays/display-1/displayWindowLogic.js，语义逐字保持一致。

/**
 * 根据背景色选择一个可读性较好的前景色（黑/白）。
 * 使用 YIQ 感知亮度阈值判断，无法解析的颜色回退为白色。
 * @param {string} hex - 十六进制颜色（支持 #rgb / #rrggbb，可省略 #）
 * @returns {string} - '#000' 或 '#fff'
 */
export function getContrastColor(hex) {
  if (!hex) return '#fff';
  const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
  hex = hex.replace(shorthandRegex, (m, r, g, b) => r + r + g + g + b + b);
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return '#fff';
  const r = parseInt(result[1], 16);
  const g = parseInt(result[2], 16);
  const b = parseInt(result[3], 16);
  const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
  return (yiq >= 128) ? '#000' : '#fff';
}

/**
 * 计算颜色的相对亮度（WCAG 定义），用于对比度计算。
 * 无法解析的颜色返回 0。
 * @param {string} hex - 十六进制颜色（支持 #rgb / #rrggbb，可省略 #）
 * @returns {number} - 相对亮度，范围 0~1
 */
export function getLuminance(hex) {
  if (!hex) return 0;
  const shorthandRegex = /^#?([a-f\d])([a-f\d])([a-f\d])$/i;
  hex = hex.replace(shorthandRegex, (m, r, g, b) => r + r + g + g + b + b);
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return 0;
  const rgb = [parseInt(result[1], 16), parseInt(result[2], 16), parseInt(result[3], 16)];
  const [r, g, b] = rgb.map(val => {
    val = val / 255;
    return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * 计算两个颜色的对比度比率（WCAG 定义，范围 1~21）。
 * @param {string} color1 - 十六进制颜色
 * @param {string} color2 - 十六进制颜色
 * @returns {number} - 对比度比率
 */
export function getContrastRatio(color1, color2) {
  const lum1 = getLuminance(color1);
  const lum2 = getLuminance(color2);
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
}
