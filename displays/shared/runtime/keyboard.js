// 显示端共享键盘工具（纯函数，不依赖 DOM / 模块级可变状态）
// 提取自 displays/display-1/displayWindowLogic.js，语义逐字保持一致。

/**
 * 把 KeyboardEvent 的 key/code 规范化为统一的按键名。
 * - NumpadEnter → Enter
 * - 空格（' ' / Spacebar / space）→ Space
 * - 单个字母 → KeyX（如 'a' → 'KeyA'）
 * - 其余原样返回
 * @param {string} name - 原始按键名（key 或 code）
 * @returns {string} - 规范化后的按键名；空值原样返回
 */
export function normalizeKeyNameGlobal(name) {
  if (!name) return name;
  const s = String(name);
  if (s === 'NumpadEnter') return 'Enter';
  if (s === ' ' || s.toLowerCase() === 'spacebar') return 'Space';
  if (/^space$/i.test(s)) return 'Space';
  if (/^[a-zA-Z]$/.test(s)) return 'Key' + s.toUpperCase();
  return s;
}
