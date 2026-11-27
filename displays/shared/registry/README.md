# 显示端注册表（Display Registry v1）

本目录定义“显示端 manifest 契约”。目标：新增一个显示端只需要一个目录 + 一个
`display.config.json`，不再修改 `electron.vite.config.js`、`main.js`、`useSettings.js` 或 i18n。

## 目录约定

```
displays/
  display-1/
    display.config.json      # manifest（唯一注册点）
    display_window.html      # legacy 入口
    ...
  display-4/
    display.config.json
    DisplayWindow.vue        # component 入口
  display-registry.json      # 构建产物：所有 manifest 的合并结果（自动生成，勿手改）
  shared/registry/           # 契约、校验、生成器（本目录）
```

## 合并产物 `displays/display-registry.json`

```json
{
  "version": 1,
  "generatedAt": "2026-11-27T08:00:00.000Z",
  "generatedFrom": ["displays/display-1/display.config.json"],
  "order": ["display-1", "display-2", "display-3"],
  "displays": {
    "display-1": { "...": "manifest 原样字段 + 派生字段" }
  }
}
```

派生字段：无。合并时按 `order`（缺省 1000）再按 `id` 排序，并写入 `order` 数组。

## 字段

完整定义见 [display-config.schema.json](./display-config.schema.json)。运行时强依赖的只有：

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 必须与目录名一致，`^[a-z0-9][a-z0-9-]{1,63}$` |
| `type` | 是 | `legacy` / `component` / `url` |
| `entry` | legacy 必填 | 相对仓库根目录的 HTML 路径 |
| `component` | component 必填 | 相对本目录的 Vue 组件路径 |
| `url` | url 必填 | 外部地址 |
| `name` / `nameKey` | 二选一 | 显示名称或其 i18n 键 |
| `defaultSize` | 是 | `{ width, height }`，正整数 |
| `fixedSize` | 否 | 为 `true` 时忽略调用方尺寸（display-2/3 现状） |
| `selfManaged` | 否 | `component` 专用；为 `true` 时组件自行处理 SYNC/快捷键/缩放，宿主只负责挂载 |
| `system` | 否 | 系统显示端，删除/编辑保护 |
| `order` | 否 | 列表排序，缺省 1000 |
| `capabilities` | 否 | 能力声明，仅供文档/未来 UI 使用 |

## 兼容原则（第一阶段）

- `display-2/3` 的 manifest 是 `type: "legacy"`，指向现有 HTML；
  `display-1` 在迁移 B1 中已切换为 `type: "component"` + `selfManaged: true`，
  由 `display.html?displayId=display-1` 挂载现有 `DisplayWindow.vue`，旧页面保留用于回滚。
  主进程解析不到 manifest 时回退到当前硬编码逻辑，行为零变化。
- `display-2` 运行时强制 1900×600（`fixedSize: true`），
  与 `displays/config.json` 里展示用的 1600×620 不同；以运行时为准，见 manifest 的 `notes`。
- ID、设置键、i18n 键、URL、BroadcastChannel/WS 协议都不变。
- 新增显示端不要在代码里写死 `display-4` 分支；按 manifest 驱动。

## 新增显示端

1. `npm run new:display -- display-4 --name "四号屏"`（脚手架）
2. 编辑 `displays/display-4/display.config.json`
3. `npm run registry:build`
4. 启动应用，显示端列表自动出现

## 生成与校验

- `npm run registry:build`：扫描 `displays/*/display.config.json`，写 `displays/display-registry.json`
- `npm run registry:check`：校验 manifest 且检查产物是否过期（CI 用）

生成器实现：`scripts/generate-display-registry.mjs`；校验实现：`displays/shared/registry/validate.mjs`。
