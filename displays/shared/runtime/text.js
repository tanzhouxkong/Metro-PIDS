// 显示端共享文本工具（纯函数，不依赖 DOM / 模块级可变状态）
// 提取自 displays/display-1/displayWindowLogic.js，语义逐字保持一致。

/**
 * 解析颜色标记文本，将 <color>文字</> 转换为带颜色的 HTML。
 * 支持颜色名称、十六进制、RGB/RGBA 格式；非法颜色标记原样保留。
 * 仅对标记内的文字做 HTML 转义，标记外的文本保持原样。
 * @param {string} text - 包含颜色标记的文本
 * @returns {string} - 转换后的 HTML 字符串（非字符串输入原样返回）
 */
export function parseColorMarkup(text) {
  if (!text || typeof text !== 'string') return text;

  // 匹配 <color>文字</> 格式，支持颜色名称、十六进制、RGB
  // 正则表达式：<([^>]+)>([^<]*)</>
  const regex = /<([^>]+)>([^<]*)<\/>/g;

  let result = text;
  let match;

  while ((match = regex.exec(text)) !== null) {
    const colorValue = match[1].trim();
    const content = match[2];
    const fullMatch = match[0];

    // 验证颜色值是否有效
    let isValidColor = false;
    let cssColor = '';

    // 检查是否是有效的颜色名称（常见颜色）
    const colorNames = {
      'red': 'red', 'blue': 'blue', 'green': 'green', 'yellow': 'yellow',
      'orange': 'orange', 'purple': 'purple', 'pink': 'pink', 'black': 'black',
      'white': 'white', 'gray': 'gray', 'grey': 'grey', 'brown': 'brown',
      'cyan': 'cyan', 'magenta': 'magenta', 'lime': 'lime', 'navy': 'navy',
      'olive': 'olive', 'teal': 'teal', 'aqua': 'aqua', 'silver': 'silver',
      'maroon': 'maroon', 'fuchsia': 'fuchsia'
    };

    if (colorNames[colorValue.toLowerCase()]) {
      isValidColor = true;
      cssColor = colorNames[colorValue.toLowerCase()];
    }
    // 检查是否是十六进制颜色 (#fff, #ffffff, #FFF, #FFFFFF)
    else if (/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(colorValue)) {
      isValidColor = true;
      cssColor = colorValue;
    }
    // 检查是否是RGB格式 (rgb(255,0,0) 或 rgba(255,0,0,1))
    else if (/^rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*(,\s*[\d.]+\s*)?\)$/.test(colorValue)) {
      isValidColor = true;
      cssColor = colorValue;
    }

    if (isValidColor) {
      // 转义HTML特殊字符
      const escapedContent = content
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

      const coloredSpan = `<span style="color: ${cssColor};">${escapedContent}</span>`;
      result = result.replace(fullMatch, coloredSpan);
    }
  }

  return result;
}

/**
 * 转义 HTML 属性值中的特殊字符，避免拼接到 innerHTML 时破坏结构。
 * @param {*} value - 任意值，内部会先转成字符串（null/undefined 视为空串）
 * @returns {string} - 转义后的字符串
 */
export function escapeHtmlAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * 换乘标签用线路简称：2号线→2，济阳线→济阳
 * （参考实车小圆标只显示数字/名称）。
 * @param {string} name - 线路名称
 * @returns {string} - 去掉“号线/线”后缀的名称；非字符串原样返回
 */
export function shortenLineNameForTag(name) {
  if (!name || typeof name !== 'string') return name;
  const s = String(name).trim();
  if (s.endsWith('号线')) return s.slice(0, -2);
  if (s.endsWith('线')) return s.slice(0, -1);
  return s;
}
