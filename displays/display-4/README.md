# display-4（四号屏 · 多 UI 显示端）

一个 `component` 类型显示端，内置 **4 套 UI**。首选 **UI 1.0** 是深圳地铁 17 号线 PIDS 风格
（下一站 / 停靠站 / 线路全图三屏）；另外三套是通用看板/线路/分屏，复用
`displays/shared/components` 的共用组件。

## UI 一览

| 键 | UI | 说明 |
|---|---|---|
| `1` | **UI 1.0 · 深圳风格** | 1:1 还原深圳地铁 17 号线 PIDS：下一站页 / 停靠站页（出口+编组）/ 线路全图；按实时状态自动切屏 |
| `2` | UI 2.0 · 到站看板 | 大号下一站 + 当前站/开门方向/终点站 + 底部紧凑线路条 |
| `3` | UI 3.0 · 线路总览 | 整条线路横向铺开（站名竖排 + 换乘标签） |
| `4` | UI 4.0 · 左右分屏 | 左侧大号下一站，右侧后续 10 站列表 |

### UI 1.0 的三屏

| 屏幕 | 触发 | 内容 |
|---|---|---|
| 下一站 | `rt.state === 1` | 可换乘徽标、下一站大字、右侧 5 站局部线路条（已过灰 / 下一站黄色十字 / 后续绿） |
| 停靠站 | `rt.state === 0` | 可换乘、停靠站大字、出口 A–D（含扶梯/电梯/楼梯图标）、本侧开门、6 节编组图 |
| 线路全图 | `rt.state === 2` | 全线路站名/圆点/换乘徽标，可选支线（`meta.branch`）与环线（`meta.loop`） |

UI 1.0 激活时按 `0` 可依次预览三屏（不影响其它 UI）；也可用 URL 强制：
`display.html?displayId=display-4&ui=ui1&screen=overview`。

## 切换方式

1. 键盘 `1`–`4` 切换 UI，`0` 在 UI 1.0 内切换屏幕；
2. URL：`?ui=ui1|board|route|split`、`?screen=next|arrival|overview`；
3. 选择会写入 `localStorage['mpids_display4_ui']`，下次打开保持。

> 顶部任务栏只保留「Metro PIDS」标题（不再有 1-4 UI 切换按钮）。

## 白屏与音频联动（控制台设置，显示器2 / 显示器4 共用）

控制台 → 设置里只有一个开关和两个时长（**不再按显示器区分**）：

- 开关：**音频播放完毕自动切回线路图**（写入 `display2AudioSwitch` 与 `display4AudioSwitch`，两者始终同步）；
- 时长：**「下一站」白屏显示时长**、**「到站」白屏显示时长**（秒，写入 `display2*` 与 `display4*`，两者始终同步）。

规则：

- 开关**开启**：忽略两个时长。出站音频播放完毕 → 显示器4 从停靠站页切到「线路全图」，显示器2 从白屏页回到线路图；状态变化后自动回到默认页。
- 开关**关闭**：按两个时长自动从白屏页切回线路图（显示器2 原有行为；显示器4 的下一站/停靠站页也会按时长切线路全图）。

运行时逻辑在独立文件里：`src/composables/stationAudioEvents.js`（音频结束事件总线）、
`src/composables/useDisplayAudioSwitch.js`（开关/指令状态），显示端通过 SYNC 的
`r.page4` / `r.page2` 收到「切线路图」指令。

没有音频的线路不会产生播放结束事件，所以：

- 当前线路没有站点音频时，开启开关会提示并保持关闭；
- 如果已在有音频的线路开启、随后切换到没有音频的线路，运行时会自动回退到白屏时长
  （SYNC 里带 `settings.display.audioAvailable = false`），不会卡在白屏页；
- 音频可用性检测在 `src/utils/stationAudioAvailability.js`。

## 数据与动态适配

- 数据由 `DisplayHost` 通过 `appData` / `rtState` 注入（主窗口 SYNC 推送）。
- UI 1.0 的线路徽标、终点站、换乘、出口、编组、局部窗口、支线/环线全部由
  `displays/display-4/ui1/ui1Data.js` 从数据推导，不写死站名/线路号：
  - 长站名自动缩字号、最多 2 行；
  - 换乘最多显示 3 个徽标，超出 `+N`；
  - 编组节数支持 4/6/8；出口数量可变；
  - 可选 `meta.branch` / `meta.loop` 描述支线与环线。
- 演示线路：`default/深圳地铁17号线.json`（12 站 + 石芽岭支线 + 火车站环线，含 14/3/5/21/7/11 换乘）。

`meta` 里 UI 1.0 会读取的字段：

```jsonc
{
  "lineName": "17号线", "lineNameEn": "Line 17",
  "themeColor": "#EFC9D9",            // 线路色（徽标/线路/局部线路条）
  "terminus": { "cn": "火车站", "en": "Railway Station" },
  "formation": { "cars": 6, "current": 3, "doorSide": "right" },
  "branch": { "from": 0, "stations": [ { "name": "下李朗", "en": "Xialilang" } ] },
  "loop": { "from": 11, "stations": [ { "name": "火车站", "en": "Railway Station", "terminus": true } ] }
}
```

站点可选字段：`formation`、`exits: [{ code, color, facilities, text }]`（不写则默认 A–D）。

## 再加一套 UI

1. 在 `ui/` 下新建 `XxxUi.vue`，接收 `vm`（结构见 `DisplayWindow.vue` 的 `vm` computed）；
2. 在 `DisplayWindow.vue` 的 `VARIANTS` 与 `UI_COMPONENTS` 各加一项（`key` 用下一个数字键）；
3. `display.config.json` 的 `capabilities.uiVariants` 补上 id（**仅能力声明/文档用途，运行时不会自动注册**）；
4. `npm run registry:build`。

## 平台与窗口

- Windows：显示窗口是 `frame:false + titleBarOverlay`，右上角有原生最小化/关闭按钮；
  `DisplayWindow.vue` 通过 `--mpids-titlebar-inset-right: 150px` 给任务栏右侧预留宽度。
- Linux：主进程保留系统标题栏，本组件检测到 `platform === 'linux'` 时不再渲染自定义任务栏。
- 主题：外壳固定浅色，任务栏文字固定深色，不跟随系统深色主题。

## 相关文件

- `display.config.json`：manifest（注册点）
- `DisplayWindow.vue`：外壳、任务栏、UI 切换、时钟、vm 组装
- `ui1/`：UI 1.0（`ShenzhenHeader`、`Ui1Frame`、`Ui1Root`、三屏、`ui1Data`、`ui1Tokens`）
- `ui/`：UI 2.0–4.0
- 共用组件说明：`displays/shared/components/README.md`
