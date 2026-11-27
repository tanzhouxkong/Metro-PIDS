// 显示端共享运行时（displays/shared/runtime/*）单元测试
// 运行：node --test scripts/display-runtime.test.mjs
//
// 说明：仓库 package.json 没有 "type": "module"，这些共享模块是带 ESM 语法的 .js，
// Node 24 会按模块语法自动识别（输出一条 MODULE_TYPELESS_PACKAGE_JSON 警告），
// 不影响测试结果；这里不修改 package.json，避免影响 Electron 主进程的 CJS 语义。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseColorMarkup,
  escapeHtmlAttr,
  shortenLineNameForTag
} from '../displays/shared/runtime/text.js';
import {
  getContrastColor,
  getLuminance,
  getContrastRatio
} from '../displays/shared/runtime/color.js';
import { normalizeKeyNameGlobal } from '../displays/shared/runtime/keyboard.js';
import { polarToCartesian } from '../displays/shared/runtime/geometry.js';

/** 浮点数近似断言：极坐标/亮度计算存在浮点误差 */
function assertClose(actual, expected, epsilon = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) <= epsilon,
    `期望 ${actual} ≈ ${expected}`
  );
}

test('parseColorMarkup：颜色名称', () => {
  assert.equal(
    parseColorMarkup('<red>晚点</>'),
    '<span style="color: red;">晚点</span>'
  );
  // 颜色名大小写不敏感，CSS 输出为小写名称
  assert.equal(
    parseColorMarkup('<RED>注意</>'),
    '<span style="color: red;">注意</span>'
  );
});

test('parseColorMarkup：十六进制颜色（3 位 / 6 位）', () => {
  assert.equal(
    parseColorMarkup('<#0a0>正常</>'),
    '<span style="color: #0a0;">正常</span>'
  );
  assert.equal(
    parseColorMarkup('<#00b894>正常</>'),
    '<span style="color: #00b894;">正常</span>'
  );
});

test('parseColorMarkup：rgb / rgba', () => {
  assert.equal(
    parseColorMarkup('<rgb(255, 0, 0)>警告</>'),
    '<span style="color: rgb(255, 0, 0);">警告</span>'
  );
  assert.equal(
    parseColorMarkup('<rgba(0,0,0,0.5)>半透明</>'),
    '<span style="color: rgba(0,0,0,0.5);">半透明</span>'
  );
});

test('parseColorMarkup：非法颜色标记保持原样', () => {
  assert.equal(parseColorMarkup('<notacolor>文本</>'), '<notacolor>文本</>');
  assert.equal(parseColorMarkup('<#12>文本</>'), '<#12>文本</>');
  assert.equal(parseColorMarkup('<rgb(1,2)>文本</>'), '<rgb(1,2)>文本</>');
});

test('parseColorMarkup：标记内容做 HTML 转义（& < > " \'）', () => {
  assert.equal(
    parseColorMarkup('<red>A&B "C" \'D\' > E</>'),
    '<span style="color: red;">A&amp;B &quot;C&quot; &#039;D&#039; &gt; E</span>'
  );
  // 非法颜色时不做任何处理，保留原始文本
  assert.equal(
    parseColorMarkup('<nope>A&B</>'),
    '<nope>A&B</>'
  );
});

test('parseColorMarkup：多个标记与非字符串输入', () => {
  assert.equal(
    parseColorMarkup('<red>甲</>与<blue>乙</>'),
    '<span style="color: red;">甲</span>与<span style="color: blue;">乙</span>'
  );
  assert.equal(parseColorMarkup('没有标记'), '没有标记');
  assert.equal(parseColorMarkup(''), '');
  assert.equal(parseColorMarkup(null), null);
  assert.equal(parseColorMarkup(undefined), undefined);
  assert.equal(parseColorMarkup(123), 123);
});

test('escapeHtmlAttr：属性转义与空值', () => {
  assert.equal(
    escapeHtmlAttr('<a href="x">&\'</a>'),
    '&lt;a href=&quot;x&quot;&gt;&amp;\'&lt;/a&gt;'
  );
  assert.equal(escapeHtmlAttr(null), '');
  assert.equal(escapeHtmlAttr(undefined), '');
  assert.equal(escapeHtmlAttr(0), '0');
});

test('shortenLineNameForTag：线路简称', () => {
  assert.equal(shortenLineNameForTag('2号线'), '2');
  assert.equal(shortenLineNameForTag('济阳线'), '济阳');
  assert.equal(shortenLineNameForTag('地铁4号线'), '地铁4');
  assert.equal(shortenLineNameForTag(' Line 2 '), 'Line 2');
  assert.equal(shortenLineNameForTag(''), '');
  assert.equal(shortenLineNameForTag(null), null);
  assert.equal(shortenLineNameForTag(undefined), undefined);
});

test('getContrastColor：黑/白/简写/非法输入', () => {
  assert.equal(getContrastColor('#000000'), '#fff');
  assert.equal(getContrastColor('#ffffff'), '#000');
  assert.equal(getContrastColor('#fff'), '#000');
  assert.equal(getContrastColor('000'), '#fff');
  assert.equal(getContrastColor('not-a-color'), '#fff');
  assert.equal(getContrastColor(''), '#fff');
  assert.equal(getContrastColor(null), '#fff');
});

test('getLuminance：黑白亮度与非法输入', () => {
  assert.equal(getLuminance('#000000'), 0);
  assertClose(getLuminance('#ffffff'), 1, 1e-6);
  assert.equal(getLuminance('not-a-color'), 0);
  assert.equal(getLuminance(''), 0);
  assert.equal(getLuminance(null), 0);
});

test('getContrastRatio：黑白对比度、同色对比度、对称性', () => {
  assertClose(getContrastRatio('#000000', '#ffffff'), 21, 1e-6);
  assertClose(getContrastRatio('#ffffff', '#000000'), 21, 1e-6);
  assertClose(getContrastRatio('#00b894', '#00b894'), 1, 1e-9);
  assertClose(
    getContrastRatio('#123456', '#abcdef'),
    getContrastRatio('#abcdef', '#123456'),
    1e-12
  );
  // 非法颜色按亮度 0 处理，与纯黑等价
  assertClose(getContrastRatio('not-a-color', '#ffffff'), 21, 1e-6);
  // 注意：'bad' 会被当作合法的三位简写 hex（#bbaadd），并非非法颜色
  assertClose(getContrastRatio('bad', '#bbaadd'), 1, 1e-9);
});

test('normalizeKeyNameGlobal：小键盘回车 / 空格 / 字母 / 其它', () => {
  assert.equal(normalizeKeyNameGlobal('NumpadEnter'), 'Enter');
  assert.equal(normalizeKeyNameGlobal('Enter'), 'Enter');
  assert.equal(normalizeKeyNameGlobal(' '), 'Space');
  assert.equal(normalizeKeyNameGlobal('Spacebar'), 'Space');
  assert.equal(normalizeKeyNameGlobal('space'), 'Space');
  assert.equal(normalizeKeyNameGlobal('SPACE'), 'Space');
  assert.equal(normalizeKeyNameGlobal('a'), 'KeyA');
  assert.equal(normalizeKeyNameGlobal('Z'), 'KeyZ');
  assert.equal(normalizeKeyNameGlobal('ArrowLeft'), 'ArrowLeft');
  assert.equal(normalizeKeyNameGlobal('Escape'), 'Escape');
  assert.equal(normalizeKeyNameGlobal(''), '');
  assert.equal(normalizeKeyNameGlobal(null), null);
  assert.equal(normalizeKeyNameGlobal(undefined), undefined);
});

test('polarToCartesian：0°/90°/180°/半径 0', () => {
  const p0 = polarToCartesian(0, 0, 10, 0);
  assertClose(p0.x, 10);
  assertClose(p0.y, 0);

  const p90 = polarToCartesian(0, 0, 10, 90);
  assertClose(p90.x, 0);
  assertClose(p90.y, 10);

  const p180 = polarToCartesian(100, 100, 10, 180);
  assertClose(p180.x, 90);
  assertClose(p180.y, 100);

  const p360 = polarToCartesian(5, 5, 10, 360);
  assertClose(p360.x, 15);
  assertClose(p360.y, 5);

  // 半径为 0 时始终返回圆心
  assert.deepEqual(polarToCartesian(50, 50, 0, 123), { x: 50, y: 50 });

  // 负角度（-90° 指向 y 轴负方向），与 display-1/display-3 的圆弧起点一致
  const pNeg = polarToCartesian(50, 50, 36, -90);
  assertClose(pNeg.x, 50);
  assertClose(pNeg.y, 14);
});
