# TypeScript + Pinia 渐进迁移

本文档说明当前渲染进程的 TS/Pinia 状态层，以及后续组件迁移的约定。

## 工具链

- `typescript` / `vue-tsc` / `pinia` 已加入 devDependencies / dependencies
- `tsconfig.json`：
  - `strict: true`，只检查 `.ts` 与 `src/display/**/*.vue`
  - `allowJs: true`、`checkJs: false`：历史 `.js` 原样编译，不参与类型检查
  - `paths`：`@/* -> src/*`
- 命令：`npm run typecheck`（`vue-tsc --noEmit`）
- Vite 直接转译 TS；类型检查必须单独跑，构建不会报类型错误

## Pinia 入口

- 单例：`src/stores/index.ts` 导出 `pinia`
- 应用入口 `src/main.js` / `src/display/displayEntry.ts` 都 `app.use(pinia)`
- 兼容层显式 `useXStore(pinia)`，因此**旧入口即使没安装 Pinia 也不会报错**

## 已迁移的 store

| store | 文件 | 兼容层 | 说明 |
|---|---|---|---|
| `useSettingsStore` | `src/stores/settings.ts` | `src/composables/useSettings.js` | 设置、主题、模糊、显示端结构、localStorage 持久化 |
| `useUIStateStore` | `src/stores/ui.ts` | `src/composables/useUIState.js` | 面板、自动播放锁、云控显示端标志 |
| `usePidsStore` | `src/stores/pids.ts` | `src/composables/usePidsState.js` | 线路列表、appData、rt、路径映射、BroadcastChannel |
| `useDisplayRegistryStore` | `src/stores/displayRegistry.ts` | — | 显示端 manifest 列表 + 用户显示端刷新 |

兼容层返回的 `settings` / `uiState` / `state` 仍是**同一个深层响应式对象**，
`settings.display.displays = ...`、`state.rt.idx = ...` 这类旧写法继续生效。

## 行为等价性

- 设置初始化从“每次 `useSettings()`”变为“首次取用 store 时一次”，显式 `loadSettings()` 仍可重读
- PIDS 初始化从“模块 import 时”变为“首次 `usePidsState()` 时”，所有调用点都在组件 setup/函数内
- `loadSafe`、`saveSettings`、主题监听、系统显示器保护、`pids_*` localStorage 键均保留
- 显示端注册表：内置 JSON + `electronAPI.displays.listSync()` 用户项合并；`selfManaged`、`componentRef`、`import.meta.glob` 组件映射保持不变

## 显示端框架的 TS 文件

- `src/display/registry.ts`（原 `registry.js`）
- `src/display/displayEntry.ts`（原 `displayEntry.js`）
- `src/display/DisplayHost.vue`（`<script setup lang="ts">`）
- `src/utils/displayRegistryClient.ts`（原 `.js`）
- 领域类型：`src/types/domain.ts`；`window.electronAPI`：`src/types/global.d.ts`

**注意**：`import` 已迁移的模块时不要再写 `.js` 扩展名。TypeScript 能把 `.js` 映射到 `.ts`，但 Vite 构建不会；统一用无扩展名。

## 如何迁移下一个模块

1. 新建 `src/stores/<name>.ts`（setup store），把单例 `reactive` 搬进去
2. 把原 composable 改成 5 行包装，显式传 `pinia`
3. 在 `tsconfig.json` 的 `include` 里加入需要类型检查的 `.vue`（目前只加了 `src/display/**/*.vue`）
4. `npm run typecheck` + `npx electron-vite build` + 截图回归

## 测试

- `npm run typecheck`
- `npm run test:registry`（注册表/运行时/用户显示端，34 项）
- `npm run test:stores`（PIDS store）
- `npm run test:types`（显示端 TS 语法冒烟）

## 剩余 JS

`src/components/**`、`src/composables/useController.js`、`src/utils/displayStationCalculator.js` 等仍是 JS，
后续按“先核心纯函数、再 store、最后 SFC”的顺序迁移；组件模板类型检查要逐个加入 `tsconfig.include`。
