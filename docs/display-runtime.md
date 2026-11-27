# 显示端共享运行时（B2）

本文档记录 B2 阶段的两件事：

1. 清理仓库中已无任何引用的历史 `displayWindowLogic.js` 拷贝；
2. 从当前活跃的 `displays/display-1/displayWindowLogic.js` 中抽取**纯函数**，放到
   `displays/shared/runtime/`，供 display-1 与 display-3 复用同一套实现。

目标约束：**不改变渲染行为**，不引入 TypeScript / 新依赖，不做大规模 UI 重构。

---

## 1. 死代码清理（引用审计结论）

审计方式：全仓检索 `displayWindowLogic`（已排除 `node_modules/`、`out/`、`.git/`），
逐条确认 import / require / `<script src>` / 构建入口引用。

| 文件 | 审计结论 | 处理 |
| --- | --- | --- |
| `displays/display-3/displayWindowLogic.js` | 无任何 import/require/script 引用；仅 `display-3/DisplayWindow.vue` 中有一条“与 displayWindowLogic 保持一致”的注释（非引用） | **删除** |
| `src/components/displayWindowLogic.js` | 无任何引用（`src/components/DisplayWindow.vue` 已改为直接复用 display-1 的 SFC） | **删除** |
| 仓库根 `displayWindowLogic.js` | 无任何 import/require/script 引用；仅 `docs/display-registry.md` 有文字性说明 | **删除** |
| `src/utils/displayWindowLogic.js` | 仍被 `debug_display_ring.html`（`drawRing`）与 `src/utils/index.js` 引用 | **保留** |
| `displays/display-1/displayWindowLogic.js` | 当前活跃逻辑：`display-1/display-entry.js`、`display-1/DisplayWindow.vue`、`src/components/DisplayWindow.vue`（经 display-1 SFC）引用 | **保留并改造** |

删除行数（删除前实测）：

- `displays/display-3/displayWindowLogic.js`：7,366 行
- `src/components/displayWindowLogic.js`：3,258 行
- 根目录 `displayWindowLogic.js`：4,560 行

合计删除 15,184 行历史拷贝。

> 旧页面 `display_window.html` 走的是 `src/displayWindowEntry.js` → `src/components/DisplayWindow.vue`
> → `displays/display-1/DisplayWindow.vue`，因此根目录旧拷贝与 `src/components` 旧拷贝均已是死代码。

---

## 2. 共享运行时模块清单

目录：`displays/shared/runtime/`，全部为 ESM `export function`，中文 JSDoc，
**零外部依赖**，不访问 DOM / `window` / `document`，不读写模块级可变状态。

| 模块 | 导出 | 说明 |
| --- | --- | --- |
| `text.js` | `parseColorMarkup(text)` | 解析 `<color>文字</>` 颜色标记：支持颜色名、`#rgb`/`#rrggbb`、`rgb()/rgba()`；只转义标记内文本，非法颜色原样返回 |
| `text.js` | `escapeHtmlAttr(value)` | HTML 属性转义（`& " < >`），`null/undefined` → `''` |
| `text.js` | `shortenLineNameForTag(name)` | 换乘标签线路简称：`2号线` → `2`，`济阳线` → `济阳` |
| `color.js` | `getContrastColor(hex)` | 按 YIQ 亮度返回可读前景色 `#000` / `#fff` |
| `color.js` | `getLuminance(hex)` | WCAG 相对亮度（0~1） |
| `color.js` | `getContrastRatio(a, b)` | WCAG 对比度比率（1~21） |
| `keyboard.js` | `normalizeKeyNameGlobal(name)` | 按键名规范化：`NumpadEnter`→`Enter`、空格→`Space`、单字母→`KeyX` |
| `geometry.js` | `polarToCartesian(cx, cy, r, deg)` | 极坐标转直角坐标（角度制） |

### 抽取原则

1. **纯函数**：给定相同输入必定得到相同输出，不读 DOM、不读全局可变状态。
2. **语义逐字保持一致**：函数体从 display-1 原实现逐字复制（仅增加 `export` 与 JSDoc）；
   已用脚本把 `git HEAD` 中的原实现与新模块逐字对比，8 个函数全部 `IDENTICAL`。
3. **不引入外部依赖**，不引入 TS，不改变调用方行为。
4. **按主题拆文件**：文本 / 颜色 / 键盘 / 几何，避免一个 `utils.js` 变成新的杂物间。
5. **只抽“完全自包含”的函数**；依赖 DOM、主题计算、模块级闭包状态的一律不动。

---

## 3. display-1 的改动

文件：`displays/display-1/displayWindowLogic.js`（本次从 8,191 行降到 8,062 行）。

- 文件顶部新增共享导入：

```js
import {
  parseColorMarkup,
  escapeHtmlAttr,
  shortenLineNameForTag
} from '../shared/runtime/text.js';
import { getContrastColor } from '../shared/runtime/color.js';
import { normalizeKeyNameGlobal } from '../shared/runtime/keyboard.js';
import { polarToCartesian } from '../shared/runtime/geometry.js';
```

- 删除的本地定义（共 8 个函数）：
  `parseColorMarkup`、`shortenLineNameForTag`、`escapeHtmlAttr`、`polarToCartesian`、
  `normalizeKeyNameGlobal`、`getContrastColor`、`getLuminance`、`getContrastRatio`。
- 其余逻辑（布局、状态栏、水印、换乘、键盘事件、动画等）**完全未改动**。
- 说明：`getContrastColor` 在 display-1 中被使用；`getLuminance` / `getContrastRatio`
  在原文件里除彼此调用外并无其它调用点，因此 display-1 不再导入它们（行为不变），
  但仍作为 `color.js` 的公共 API 保留给后续显示端与测试使用。

## 4. display-3 的改动

文件：`displays/display-3/DisplayWindow.vue`（本次从 4,832 行降到 4,784 行）。

- `<script setup>` 顶部新增：

```js
import { parseColorMarkup } from '../shared/runtime/text.js'
import { polarToCartesian } from '../shared/runtime/geometry.js'
```

- 删除 SFC 内本地定义的 `parseColorMarkup`（原 41 行）与 `polarToCartesian`（原 7 行）。
- 模板、样式、其余脚本**完全未改动**。
- display-3 的原实现与 display-1 风格不同（无分号、无注释、`String(content)`），
  已通过行为对比验证等价：`parseColorMarkup` 18 组输入、`polarToCartesian` 10 组输入，
  输出差异为 0。`String(content)` 在正则捕获组上恒为字符串，属无操作。

---

## 5. 未抽取的函数及原因

以下是任务点名或容易误抽、但**本次刻意保留在原文件**的实现：

| 函数（位置） | 未抽取原因 |
| --- | --- |
| `createStatusBar(root, options)`（display-1） | 直接操作 DOM：创建 `#display-statusbar`、写入 `webkitAppRegion`，并读取 `window.electronAPI.platform`；属于 UI 构建，不是纯函数 |
| `createWatermark(root)`（display-1） | 依赖 `detectEnvironment()`、`getAppVersion()`、`getOSVersion()`，读取 `window.screen` / `devicePixelRatio`，还有异步版本号回填；抽到 `shared/ui` 会把 3 个依赖一起搬走，超出“零行为变化”的安全范围，故本次不做 |
| `buildTransferDotArrowHTML` / `collectTransferArrowColors`（display-1） | 依赖 `getThemeColorByStationIndex`（主题/站点索引计算）与 `appData` 结构，不是自包含函数 |
| display-1 其余约 7.9k 行布局/同步/状态机逻辑 | 大量依赖模块级状态、`root` 闭包、DOM 查询与 Electron API；B2 明确不做大规模重构 |

> 任务中的“可选”项（把 `createStatusBar` / `createWatermark` 抽到 `displays/shared/ui/`）
> 经评估**未执行**：两者都依赖 display-1 私有函数与 DOM 环境，抽取需要连带迁移依赖，
> 与“优先保证零行为变化”冲突。

---

## 6. 测试与校验

### 单元测试

```powershell
node --test scripts/display-runtime.test.mjs
```

覆盖：颜色标记（名称 / hex / rgb / rgba / 非法 / HTML 转义 / 多标记 / 非字符串）、
`escapeHtmlAttr`、`shortenLineNameForTag`、对比度三函数、按键规范化、极坐标。

当前结果：**13 个 test 全部通过**（共 70 条断言）。

> 由于 `package.json` 没有 `"type": "module"`，Node 24 会对共享的 `.js` 模块打印
> `MODULE_TYPELESS_PACKAGE_JSON` 警告，然后按 ESM 语法自动识别；这是预期行为。
> 不要为了消除该警告去改 `package.json`（会影响 Electron 主进程的 CJS 语义）。

### 语法 / 转换校验

```powershell
# ESM（共享模块 + display-1 逻辑）
$env:F = 'displays/display-1/displayWindowLogic.js'
node -e "const e=require('esbuild');const fs=require('fs');e.transformSync(fs.readFileSync(process.env.F,'utf8'),{loader:'js',format:'esm'});console.log('OK')"
```

- `displays/shared/runtime/{text,color,keyboard,geometry}.js`：esbuild ESM transform 通过
- `displays/display-1/displayWindowLogic.js`：esbuild ESM transform 通过；
  另外用 esbuild `bundle` 验证了 4 个共享导入全部可解析
- `displays/display-3/DisplayWindow.vue`：提取 `<script setup>` 后按 ESM transform 通过
- `scripts/display-runtime.test.mjs`：`node --check` 通过

按约定**未运行** `electron-vite build`，构建由统一流程执行。

### 语义等价校验

- display-1：把 `git HEAD:displays/display-1/displayWindowLogic.js` 中 8 个函数体与新模块逐字对比，全部一致。
- display-3：eval `git HEAD:displays/display-3/DisplayWindow.vue` 中的原实现与新实现，
  18 组文本输入 + 10 组坐标输入，输出差异为 0。

---

## 7. 后续 display-3 / display-2 复用建议

### display-3（已接入 text / geometry）

- 已复用 `parseColorMarkup`、`polarToCartesian`。
- 若 display-3 后续出现颜色对比度需求（如状态栏前景色），直接
  `import { getContrastColor } from '../shared/runtime/color.js'`，不要再本地实现。
- 若需要按键规范化（如遥控/键盘调试），使用 `normalizeKeyNameGlobal`。

### display-2（尚未接入）

`displays/display-2/JinanDisplay.js` 内仍有一份本地 `parseColorMarkup`（组件内箭头函数，
约 81 行处）。语义与共享版一致，但实现结构不同。建议后续单独做一次小改动：

1. 先补行为对比（可参照 `scripts/display-runtime.test.mjs` 的用例集）；
2. 确认无差异后在 `JinanDisplay.js` 顶部改为
   `import { parseColorMarkup } from '../shared/runtime/text.js'`；
3. 删除组件内本地定义，并跑一次 display-2 冒烟验证。

display-2 目前没有 `polarToCartesian` / 对比度 / 键盘规范化的本地实现，不需要额外迁移。

### 新显示端的约定

- 新显示端应优先从 `displays/shared/runtime/` 导入这些纯函数，禁止再复制一份。
- 共享模块**只放纯函数**：不要在这里 import Vue、不要读 `window` / `document`、
  不要引入模块级缓存。需要 UI 部件时另建 `displays/shared/ui/` 并明确其 DOM 依赖。
