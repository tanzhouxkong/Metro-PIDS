// 显示端共享几何工具（纯函数，不依赖 DOM / 模块级可变状态）
// 提取自 displays/display-1/displayWindowLogic.js 与 display-3 的 DisplayWindow.vue，
// 两处实现的数学语义完全一致。

/**
 * 极坐标转直角坐标（角度以度为单位，0° 指向 x 轴正方向，顺时针增长）。
 * @param {number} cx - 圆心 x
 * @param {number} cy - 圆心 y
 * @param {number} r - 半径
 * @param {number} deg - 角度（度）
 * @returns {{x: number, y: number}} - 直角坐标点
 */
export function polarToCartesian(cx, cy, r, deg) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: cx + (r * Math.cos(rad)),
    y: cy + (r * Math.sin(rad))
  };
}
