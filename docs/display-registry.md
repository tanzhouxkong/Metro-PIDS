# 显示端注册表（Display Registry）

> 状态：契约 v1。A（注册表接管解析）、B1（display-1 组件化兼容壳）、
> B2（纯函数共享 + 15k 行死代码清理）与 userData 用户显示端（应用内新建）已落地；
> C/D（display-3/2 组件化、彻底删除硬编码）待进行。本文档同时作为迁移说明与验收依据。

## 背景与目标

迁移前，新增一个显示端需要同时改动约 6 处，并复制大段显示逻辑：

1. `electron.vite.config.js` 的多页面入口
2. `main.js` 的显示端 ID、尺寸、URL 解析与窗口创建分支
3. 设置默认值（`useSettings.js` / `displays/config.json`）
4. i18n 文案（`src/locales`）
5. 第三方 SDK 消息与显示端数量判断
6. 每个显示端自己的一份 `display_window.html` + 显示逻辑

现有 display-1/3 的逻辑文件各有 30 万字节量级，display-3 的 Vue 组件也超过 16 万字节，
整体接近“改 6 处 + 复制 7 千行”的成本。由此带来的问题是：入口分散、容易漏改、
回滚困难，新增显示端还会把同一份逻辑再复制一遍。

注册表的目标是把“注册”收敛为两个动作：

- 一个目录：`displays/<id>/`
- 一个 manifest：`displays/<id>/display.config.json`

主进程解析、默认尺寸与设置初始化从 manifest 读取；构建入口由 `display.html` + 组件
glob 统一承载，不再为每个显示端添加多页面入口。新增显示端使用 `type: "component"`，
由 `display.html?displayId=<id>` 动态挂载 Vue 组件；现有 display-1/2/3 暂时保持
`type: "legacy"`，指向各自现有的 `display_window.html`，行为与回退路径不变。

## 目录结构与契约摘要

```
displays/
  display-1/
    display.config.json      # manifest（唯一注册点）
    display_window.html      # legacy 入口（现状保留）
  display-2/
    display.config.json
    display_window.html
  display-3/
    display.config.json
    display_window.html
  demo-display/
    display.config.json
    DisplayWindow.vue        # component 入口
  display-registry.json      # 构建产物：所有 manifest 的合并结果（自动生成，勿手改）
  shared/registry/
    README.md                # 契约说明
    display-config.schema.json
    validate.mjs             # manifest 校验实现
```

宿主入口为 [display.html](../display.html) + [src/display/DisplayHost.vue](../src/display/DisplayHost.vue)；
主进程侧解析在 [main/displayRegistry.js](../main/displayRegistry.js)，渲染进程侧在
[src/display/registry.ts](../src/display/registry.ts)。

字段的完整定义、合并规则与生成/校验命令见
[displays/shared/registry/README.md](../displays/shared/registry/README.md) 与
[display-config.schema.json](../displays/shared/registry/display-config.schema.json)。
运行时真正依赖的字段可概括为：

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 与目录名一致，`^[a-z0-9][a-z0-9-]{1,63}$` |
| `type` | 是 | `legacy` / `component` / `url`；本期只用前两种 |
| `entry` | legacy 必填 | 相对仓库根目录的 HTML 路径 |
| `component` | component 必填 | 相对本目录的 Vue 组件路径 |
| `name` / `nameKey` | 二选一 | 显示名称，或 i18n 键（优先级更高） |
| `defaultSize` | 是 | `{ width, height }`，100–16384 的整数 |
| `fixedSize` | 否 | 为 `true` 时忽略调用方尺寸（display-2/3 现状） |
| `system` | 否 | 系统显示端，UI 中受删除/编辑保护 |
| `order` | 否 | 列表排序，缺省 1000 |
| `capabilities` | 否 | 能力声明，仅供文档/未来 UI 使用 |

合并产物 `displays/display-registry.json` 的形态：

```json
{
  "version": 1,
  "generatedAt": "2026-11-27T08:00:00.000Z",
  "generatedFrom": ["displays/display-1/display.config.json"],
  "order": ["display-1", "display-2", "display-3"],
  "displays": {
    "display-1": { "...": "manifest 原样字段" }
  }
}
```

排序规则：先按 `order`，再按 `id`。`order` 数组与对象键顺序一致。
`display-registry.json` 是产物，只允许由生成器写入，不要手改。

## 如何新增 component 显示端

前置条件：第一期 A 已落地（manifest 解析、注册表生成、`display.html?displayId=<id>`
与 DisplayHost 挂载链路可用）。新增一个目录后，运行注册表生成命令即可被主进程和列表识别。

### 1. 脚手架

```bash
# 默认 1900x600，名称与 id 相同
npm run new:display -- display-4

# 自定义名称与尺寸
npm run new:display -- display-4 --name "四号屏" --size 1920x720

# 只预览将创建的文件与内容摘要，不写盘
npm run new:display -- display-4 --dry-run
```

`new:display` 是 [scripts/create-display.mjs](../scripts/create-display.mjs) 的 npm 别名，
也可以直接调用 `node scripts/create-display.mjs <id> [参数]`（参数完全相同）。

脚手架只支持 `component` 类型。以下情况会以退出码 1 失败，且不会留下半成品：

- `--type legacy`（legacy 保留给系统内置显示端，新增显示端不应使用）
- ID 不匹配 `^[a-z0-9][a-z0-9-]{1,63}$`（小写、2–64 位、以字母或数字开头）
- 尺寸不是 `宽x高`，或宽高不在 100–16384 之间
- `displays/<id>/` 已存在（拒绝覆盖）

`--root <目录>` 用于测试：产物写入 `<目录>/displays/<id>/`，默认根目录是仓库根目录。
测试指向系统临时目录时不会在仓库留下任何文件。

生成的 manifest 形如：

```json
{
  "$schema": "../shared/registry/display-config.schema.json",
  "id": "display-4",
  "type": "component",
  "component": "./DisplayWindow.vue",
  "name": "四号屏",
  "defaultSize": { "width": 1920, "height": 720 },
  "fixedSize": false,
  "system": false,
  "order": 1000,
  "capabilities": { "sync": true, "keyboard": true }
}
```

生成的 `DisplayWindow.vue` 是一个可直接运行的占位组件：

- `<script setup>` 纯 JavaScript，`defineProps({ appData: Object, rtState: Object })`
- 标题显示“显示端 &lt;id&gt;”，并从 `appData.stations[rtState.idx]` 容错取当前站，
  `idx + 1` 取下一站；越界或数据缺失时显示 `--`
- 提供“请在此实现显示端界面”的提示
- 深色背景、内联样式，不依赖任何外部 CSS/字体/图片资源

### 2. 编辑 manifest

- `name` 或 `nameKey`：列表与标题中显示的名称
- `defaultSize`：默认窗口尺寸；需要锁定尺寸时设 `fixedSize: true`
- `order`：列表排序，越小越靠前
- `capabilities`：按需声明 `sync` / `keyboard` 等能力
- `component`：保持 `./DisplayWindow.vue`，除非确实要换入口文件

不要修改 `id`，也不要重命名目录；两者必须一致。新显示端不要设 `system: true`，
也不要设 `fixedSize: true`，除非你明确需要忽略调用方尺寸（如 display-2/3 的现状）。

### 3. 生成注册表

```bash
npm run registry:build
```

该命令实际执行 [scripts/generate-display-registry.mjs](../scripts/generate-display-registry.mjs)，
扫描 `displays/*/display.config.json` 并重建 `displays/display-registry.json`。
CI 使用 `npm run registry:check` 校验 manifest 并检查产物是否过期；本地可运行
`npm run test:registry` 执行注册表相关单元测试。

生成后检查：

- `displays` 对象中出现新 id
- `order` 数组中新 id 的位置符合 `order` 权重
- `generatedFrom` 包含新 manifest 的路径

### 4. 启动应用

```bash
npm run dev
```

启动后在显示端列表中选择新显示端；component 类型由
`display.html?displayId=<id>` 挂载。组件接收 DisplayHost 注入的 `appData`（线路/站点数据）
与 `rtState`（实时状态，`idx` 为当前站序号）。DisplayHost 以 manifest 的 `defaultSize`
（缺省 1900×600）为设计舞台并按窗口等比缩放，组件内部按该尺寸布局即可。需要确认：

- 首次打开时按 manifest 的 `defaultSize` 取默认尺寸（设置里已有尺寸时以设置为准）
- 站名随实时状态更新，数据缺失时不报错
- `npm run registry:check` 通过后再提交

## 现有 display-1/2/3 的兼容策略

第一阶段不改变任何现有显示端的视觉与行为，只把它们登记进注册表：

| 显示端 | manifest 类型 | 入口 | 运行时尺寸 | 备注 |
|---|---|---|---|---|
| display-1 | `component`（`selfManaged`） | `display.html` → `displays/display-1/DisplayWindow.vue` | 默认 1900×600 | 已切换；组件自带 SYNC/键盘/缩放，旧 `display_window.html` 保留用于回滚 |
| display-2 | `legacy` | `displays/display-2/display_window.html` | 强制 1900×600 | `fixedSize: true`；配置里的 1600×620 仅用于展示 |
| display-3 | `legacy` | `displays/display-3/display_window.html` | 强制 1900×600 | `fixedSize: true`；LCD 弧形布局 |

必须保持不变：

- **ID**：`display-1` / `display-2` / `display-3`
- **设置键**：`display.displays["display-N"]` 及其中的 `width` / `height` / `enabled` 等字段
- **i18n**：`displayBuiltin.displayN.name` / `.description` 等既有键
- **URL**：`displays/display-N/display_window.html` 及 `switchDisplay` 传入的查询参数
- **尺寸**：display-2/3 由运行时强制 1900×600，manifest 的 `fixedSize: true` 与之一致；
  display-2 在 `displays/config.json` 里的 1600×620 是展示配置，不是运行时尺寸
- **系统保护**：manifest `system: true` 与现有设置保护规则同时生效，UI 不可删除/改名

回退与保留：

- **manifest 缺失回退**：主进程解析不到 manifest 或 manifest 解析失败时，
  回退到现在的硬编码分支，行为零变化；回退应打日志，便于发现未迁移项。
- **旧页面保留一个版本**：`display_window.html`、`display-entry.js`、`displayWindowLogic.js`、
  `JinanDisplay.js` 等旧入口至少保留一个发布版本；组件化迁移完成且验收通过后再统一清理。
- **按显示端回滚**：某个显示端组件化出问题时，只需把该 manifest 的 `type` 改回 `legacy`
  并恢复 `entry`，重新 `npm run registry:build` 即可单独回滚，不影响其它显示端。
  临时移走 manifest 也会走“manifest 缺失回退”的旧逻辑。
- **不要写死新 ID**：禁止在 `main.js`、设置或 i18n 中增加 `display-4` 分支，一律按 manifest 驱动。

## 迁移分期

### A. 注册表接管解析（零视觉变化）——已落地

- 为 display-1/2/3 增加 `type: "legacy"` 的 manifest，内容与现状逐项对齐
  （display-1 已在 B1 中切换为 component/selfManaged）
- 落地生成器与产物 `displays/display-registry.json`，提供 `registry:build` / `registry:check`
- 主进程优先读注册表；任何缺失/异常回退旧逻辑（`main/displayRegistry.js` 的 `FALLBACK_DISPLAYS`）
- 引入 `display.html?displayId=<id>` 与 DisplayHost 基础挂载链路；现有显示端仍走 legacy，暂不切换
- 退出条件：display-1/2/3 的 URL、尺寸、设置键、i18n、第三方 SDK 行为与迁移前一致
- 验证入口：`npm run registry:check`、`npm run test:registry`

### B. display-1 组件化（兼容壳已落地）+ B2 共享运行时（部分完成）

- display-1 的 manifest 已改为 `type: "component"` + `selfManaged: true`，
  由 `display.html?displayId=display-1` 挂载 `displays/display-1/DisplayWindow.vue`
- `selfManaged` 的含义：组件自带 BroadcastChannel/键盘/缩放，DisplayHost 只负责挂载，
  不注入 SDK、不装键盘处理器、不套 1900×600 舞台，避免快捷键被转发两次
- 组件内部暂时仍是现有的 `displayWindowLogic.js`，所以这是“可回滚的兼容壳”，
  不是最终形态；旧 `display_window.html` / `display-entry.js` 保留
- 已做的验证：构建通过；DOM 中 `#display-app.display-1`、标题、下一站/终点站结构一致；
  1900×600 无数据初始状态截图与旧页面**逐字节一致**
- 回滚：把 manifest 改回 `type: "legacy"` 并补回
  `entry: "displays/display-1/display_window.html"`，重新 `npm run registry:build`
- **B2 已落地（纯函数部分）**：删除 3 份共 15,184 行死拷贝；新增
  `displays/shared/runtime/{text,color,keyboard,geometry}.js`，display-1 逻辑与
  display-3 SFC 复用同一套实现（详见 `docs/display-runtime.md`）。
  `createStatusBar` / `createWatermark` 等 DOM 部件仍留在 display-1 内，后续单独迁移。

### C. display-3 / display-2 组件化（待进行）

- 一次只迁移一个，先 display-3 再 display-2
- display-2 继续强制 1900×600；display-3 保持弧形布局与既有线路数据语义
- 每个显示端单独验收、单独回滚，第三方 SDK 协议不变

### D. 删除重复逻辑（部分完成）

- 已删除 3 份死拷贝（`displays/display-3/displayWindowLogic.js`、
  `src/components/displayWindowLogic.js`、根目录 `displayWindowLogic.js`，共 15,184 行）
- 主进程仍保留 display-2/3 的少量按 ID 硬编码分支与旧兜底逻辑，等 C 阶段组件化后再删
- 继续删除各显示端重复的挂载/尺寸/同步逻辑，只保留组件与共享模块
- 清理已稳定一个版本的 legacy 页面；保留“manifest 缺失回退”至少一个版本再评估移除
- 更新本文件、契约 README 与脚手架说明

## 验收清单

- [ ] display-1/2/3 都能从菜单、`switchDisplay`、启动恢复三条路径正常打开
- [ ] 尺寸正确：display-1 默认 1900×600；display-2/3 强制 1900×600（忽略调用方尺寸）
- [ ] `switchDisplay` 生成的 URL 与迁移前一致（legacy 仍为 `displays/display-N/display_window.html`）
- [ ] 设置数据与线路数据不变：既有设置键、默认值、preset-lines 读取结果一致
- [ ] 第三方 SDK 不受影响：BroadcastChannel `metro_pids_v3`、WebSocket 9400 的消息类型与
      时序不变，外部接入方无需改动
- [ ] 新建的**仓库内** component 显示端出现在 `display-registry.json` 的 `displays` 与 `order` 中，
      并能通过 `display.html?displayId=<id>` 打开
- [ ] 应用内新建的**用户**显示端出现在 `<userData>/displays/`，重启后仍能从列表打开
- [ ] 删除用户显示端时同时删除其 userData manifest，重启后不会“复活”
- [ ] `npm run registry:check` 在 CI 通过，产物过期或 manifest 非法时能明确报错
- [ ] 回滚演练通过：临时移除/改回某个 manifest 后，该显示端回到旧逻辑且其它显示端不受影响

## 已知限制

- **`dev_window.html` 等内联脚本不走 Vite**：这些页面里的 `<script>` 是浏览器直接执行的，
  没有 HMR、路径别名、依赖预构建与构建期转译。修改后需要刷新/重启，且不能依赖新的构建特性。
- **legacy 页面不在 DisplayHost 内**：legacy 显示端各自创建窗口、加载 HTML、管理生命周期，
  DisplayHost 无法给它们注入 props 或统一卸载；组件能力（如 props 驱动、统一清理）只对
  component 类型生效。迁移期间两套路径并存，日志与回退要能区分。
- **仓库内 manifest 依赖构建**：`displays/display-registry.json` 是构建产物，打包后位于只读
  asar；仓库内新增/修改 `displays/*/display.config.json` 仍必须重新执行
  `npm run registry:build` 并重新构建发布。应用内新建显示端请使用下一节的 userData 动态
  manifest（无需重新构建）。
- **用户 manifest 不会热更新已打开的窗口**：新建/删除后需要重新列出（设置页重新加载）
  或重启应用；已打开的显示窗口不会自动刷新。

此外：manifest 热重载、注册表 UI 管理、跨版本 schema 迁移均未实现。
manifest 改动必须重新执行 `npm run registry:build`；只改组件源码时由 Vite 构建处理，
不需要重建注册表。

## 用户显示端（userData 动态 manifest）

仓库内的 `displays/display-registry.json` 打包后会进入只读 asar，无法在已安装的应用里
修改。为此新增一条“用户显示端”通道：应用把新显示端写成 userData 下的单文件 manifest，
主进程在读取内置注册表后再合并这些文件。**打包后也能在界面里新建显示端，无需重新构建。**

### 目录

```
<userData>/displays/
  user-<base36 时间戳>-<4 位随机>.json
  ...
```

`<userData>` 即 `app.getPath('userData')`（Windows 通常是
`%APPDATA%/Metro-PIDS`，以应用实际名称为准）。目录由主进程按需创建。
测试可用环境变量 `METRO_PIDS_USERDATA` 覆盖 userData 根目录；userData 下再拼
`displays/`。用户 manifest 与内置 `display.config.json` 是两种文件：

- `displays/<id>/display.config.json`：仓库内 manifest，需构建
- `<userData>/displays/<id>.json`：用户 manifest，运行时读取，可写

### 字段

component 模板（引用内置显示端的 `.vue`，不复制组件文件）：

```json
{
  "id": "user-xxxxxxxx-xxxx",
  "type": "component",
  "componentRef": "display-1",
  "selfManaged": true,
  "name": "我的主屏",
  "defaultSize": { "width": 1900, "height": 600 },
  "fixedSize": false,
  "system": false,
  "order": 5000,
  "origin": "user"
}
```

url 模板：

```json
{
  "id": "user-xxxxxxxx-xxxx",
  "type": "url",
  "url": "https://example.com/display.html",
  "name": "在线屏",
  "defaultSize": { "width": 1900, "height": 600 },
  "order": 5000,
  "origin": "user"
}
```

约束：

- `id` 只能匹配 `^user-[a-z0-9-]+$`，文件名必须是 `<id>.json`；不得与
  `display-1/2/3` 或注册表中已有 id 冲突（冲突时用户项被忽略并打 warn）
- `type` 只支持 `component` / `url`
- `componentRef` 只能是 `display-1` 或 `display-3`；`display-2` 的入口是
  `.js`，本期不支持组件模板
- `component` 模板的 `selfManaged` 取自内置模板（display-1/display-3 均为 `true`，
  组件自己处理 SYNC/键盘/缩放，避免双发）
- `name` 去控制字符、`trim` 后 1–60 个字符
- `url` 只允许 `http:` / `https:`
- `origin` 固定为 `user`；`system` 强制 `false`；`order` 缺省 5000
- 每个用户目录最多 **50** 个 manifest，超限拒绝新建

### 新建 / 删除流程

界面入口：显示端面板 → “新建显示端”。依次输入名称、选择模板
（1=主显示器 / 2=LCD弧形 / 3=在线 URL；选 3 再输入 URL），随后调用 IPC：

| IPC | 方向 | 说明 |
|---|---|---|
| `displays/list-sync` | `sendSync` | 返回 `{ version: 1, displays: [...] }`，渲染端据此合并用户项 |
| `displays/create` | `invoke` | payload `{ name, templateId, url }`，`templateId` 为 `display-1` / `display-3` / `url` |
| `displays/remove` | `invoke` | 参数为显示端 id，只删除 `user-` 开头的合法 manifest |

preload 暴露为 `window.electronAPI.displays.listSync/create/remove`，全部有 try/catch
兜底。主进程在新建/删除成功后调用 `displayRegistry.clearCache()`，下一次查询会重新
扫描用户目录。

新建成功后会同时写入 settings 条目（`source`：url → `online`，component → `builtin`），
设为当前显示端，并尝试打开窗口。用户 component 显示端通过
`display.html?displayId=user-...` 打开，由 `loadComponent` 按 `componentRef` 解析到
内置 `.vue`。

删除：

- 面板删除 `user-` 开头的显示端时会先调用 `window.electronAPI.displays.remove(id)`
  删除对应 manifest，再移除 settings 条目；manifest 删除失败时仍会移除 settings，
  并提示“重启后可能重新出现”
- 也可以直接删除 `<userData>/displays/<id>.json`，或调用
  `window.electronAPI.displays.remove(id)`
- 删除后重新列出/重启应用生效
- 回滚：直接删除对应的 `<userData>/displays/<id>.json` 即可；不会影响内置
  `displays/*/display.config.json`

### 已知限制

- 用户显示端只支持 component（引用 display-1/display-3）和 url 两种模板
- `display-2` 暂不支持组件模板（入口是 `.js`，没有可复用的 `.vue`）
- 新建/删除后需要重新列出或重启应用，已打开的显示窗口不会自动刷新
- 用户 manifest 不参与 `npm run registry:build`；`registry:check` 也看不到它们
- 最多 50 条，超过后拒绝新建；损坏/非法的用户 manifest 会被跳过并打 warn，不会
  影响内置显示端
