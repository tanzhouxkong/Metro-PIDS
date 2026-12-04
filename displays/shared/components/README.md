# 显示端共用 UI 组件

这里放「跨显示端复用」的 UI 组件与纯函数。新增显示端（`component` 类型）优先引用这里，
不要再从 display-1 / display-3 复制 DOM 或样式。

## 任务栏 / 标题栏（显示器1、3 原来各写一套）

无边框显示窗口（`frame: false`）需要顶部一条可拖动区域：

| 显示端 | 原来的实现 | 现在 |
|---|---|---|
| display-1 | `displayWindowLogic.js` 里 `createStatusBar()` 手拼 DOM + `#display-statusbar` 样式 | `createTitleBar.js`（原生 DOM 工厂，样式统一注入） |
| display-3 | `DisplayWindow.vue` 模板里写死 `#display-titlebar` + 独立 CSS | 未改动；需要时改用 `<DisplayTitleBar variant="glass">`（同款毛玻璃外观已内置） |
| display-4 / 新显示端 | — | `<DisplayTitleBar>`（Vue 组件） |

两种入口共用同一份样式 `titleBarStyles.js`，DOM 结构一致：

```html
<div class="mpids-titlebar mpids-titlebar--plain">
  <div class="mpids-titlebar-inner">
    <div class="mpids-titlebar-brand"><i class="fas fa-subway"></i><span>Metro PIDS</span></div>
    <div class="mpids-titlebar-actions"><!-- 右侧按钮，no-drag --></div>
  </div>
</div>
```

Vue：

```vue
<DisplayTitleBar title="Metro PIDS" subtitle="Display 4" variant="glass">
  <template #right><button>…</button></template>
</DisplayTitleBar>
```

原生 DOM（legacy 显示端）：

```js
import { createDisplayTitleBar } from '../shared/components/createTitleBar.js'
createDisplayTitleBar(root, { id: 'display-statusbar', title: 'Metro PIDS' })
```

注意：

- 整条 `.mpids-titlebar` 是拖动区（`-webkit-app-region: drag`），里面的按钮/文字必须落在
  `.mpids-titlebar-actions`、`.mpids-titlebar-center`（已设 `no-drag`）或 `.mpids-titlebar-brand`，
  否则点不动。原生工厂没有 center slot，需要时要自己往 `actions` 里放元素。
- `variant`：`plain`（显示器1 风格，透明）/ `glass`（显示器3 风格，毛玻璃）/ `dark`。
- 颜色使用 `--display-titlebar-text`（windowSettingsSync 会写），浅底显示端可在自己容器上覆盖它。
- Windows 显示窗口是 `titleBarOverlay`，原生按钮占右上角约 150px：显示端在容器上设置
  `--mpids-titlebar-inset-right: 150px` 即可让右侧按钮避开；不设置时为 0。
- Linux 窗口有系统标题栏，调用方应自行隐藏自定义任务栏（display-4 已按 platform 处理）。
- Vue 版与原生工厂的 DOM 基本一致，但 Vue 版多了可选的 `center` slot；工厂在 `actions` 为空时
  不渲染 `.mpids-titlebar-actions`。两者共用同一份 CSS。

## 其它组件

| 文件 | 作用 |
|---|---|
| `DisplayTitleBar.vue` | 任务栏（Vue） |
| `createTitleBar.js` | 任务栏（原生 DOM 工厂，与上面同款样式） |
| `NextStationPanel.vue` | 「下一站」面板：`hero` / `card` / `compact` 三种尺寸 |
| `StationTimeline.vue` | 横向线路图：圆点、站名（竖排）、英文、换乘标签、已过站/当前站/下一站状态 |
| `TransferChips.vue` | 换乘线路小标签（`1号线` → `1`），`sm`/`md` |
| `displayData.js` | 数据容错：站点规范化、当前/下一站、方向、换乘标签 |
| `titleBarStyles.js` | 任务栏样式与一次性注入（`ensureTitleBarStyles()`） |

## 新增显示端的最小写法

`npm run new:display -- display-5 --name "五号屏"` 生成骨架后，把组件里的占位 UI 换成：

```vue
<template>
  <div class="my-display">
    <DisplayTitleBar title="Metro PIDS" subtitle="Display 5" />
    <div class="my-body">
      <NextStationPanel variant="card" :cn="nextName" :en="nextEn" :theme-color="themeColor" />
      <StationTimeline :stations="stations" :current-index="currentIndex" :next-index="nextIndex" :theme-color="themeColor" />
    </div>
  </div>
</template>
```

数据来自 `DisplayHost` 注入的 `appData` / `rtState`，用 `displayData.js` 里的
`resolveStations` / `resolveCurrentNext` / `resolveThemeColor` 转换即可，不需要自己再处理 SYNC。
