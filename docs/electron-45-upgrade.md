# Electron 45 升级记录

> 2026-11-27：Electron 32.3.3（EOL）→ **45.5.0**。

## 版本

| 组件 | 升级前 | 升级后 |
|---|---|---|
| Electron | 32.3.3（Chromium 128 / Node 20） | **45.5.0** |
| mica-electron | 1.5.17 | **1.5.18**（N-API，兼容新 Electron） |
| electron-builder | 24.13.3 | **26.18.0** |
| electron-log | 5.4.3 | **5.4.4** |

## 伴随修复

### 1. mica 圆角/阴影（Electron 45 + mica 1.5.18）

`mica-electron` 1.5.18 在 Windows 11 上优先使用 Electron 原生
`setBackgroundMaterial`，会跳过旧版通过 DWM 设置的 MARGIN/FRAME，因此无边框窗口
丢失 Win11 圆角和阴影；Electron 45 又把透明窗口的圆角偏好默认成 `DONOTROUND`。

修复（`main.js`）：

- 主窗口 / 线路管理窗口选项增加 `thickFrame: true`、`roundedCorners: true`
- 新增 `ensureMicaFrameChrome(win)`：在每次应用 Mica 后调用
  `setRoundedCorner()`、`executeDwm(10, 0)`，以及
  `interceptMessage()` / `applyStyle()` / `removeCaption()`
- 在创建、页面加载后、Mica IPC、焦点重应用、行管理窗口等路径调用

验证（Win32 API）：

- 窗口样式从 `0x14030000` → `0x14070000`（含 `WS_THICKFRAME`）
- `DWMWA_WINDOW_CORNER_PREFERENCE`：`1`（DONOTROUND）→ `2`（ROUND）
- `DWMWA_SYSTEMBACKDROP_TYPE`：`3`（Acrylic）保持不变

### 2. console-message 签名

Electron 45 的 `console-message` 使用**单参数事件对象**（`level` 为字符串，
字段 `message` / `lineNumber` / `sourceId`）。旧的多参数监听器会打印
“arguments are deprecated”。`main.js` 已按 Electron 主版本切换：

- Electron >= 30：单参数 `(details) => {}`
- 旧版本：保留旧的五参数分支

### 3. electron-builder 26 配置

builder 26 的 schema 已移除 `win.sign` 与 `win.signingHashAlgorithms`，已从
`package.json` 的 `build.win` 删除；未配置证书时默认跳过签名。

## 验证

- `npm run typecheck`：通过
- `npm run test:registry` / `test:stores` / `test:types`：全部通过
- `npx electron-vite build`：通过
- `npx electron-builder --win --dir`：通过，`dist/win-unpacked/Metro-PIDS.exe` 使用 Electron 45.5.0
- `npm run dev`：主窗口、BrowserView 顶栏/侧栏、mica、更新检查均正常启动

## 已知警告（不影响功能）

- `BrowserView` 自 Electron 30 起弃用，45 仍可用；后续应迁移到 `WebContentsView`
- `protocol.registerFileProtocol` 的 callback 参数弃用警告
- 开发模式 CSP 安全警告（仅 dev）
- Windows Aura 层 `StackChildLayerRelativeTo called with unmanaged layer(s)`（与 BrowserView/WebContentsView 过渡有关）

## 回滚

1. 恢复 `package.json` / `package-lock.json` 到升级前
2. `npm install`（如 Electron 二进制缺失，执行 `npm run fix:electron`）
3. 重新 `npx electron-vite build`
4. `main.js` 中与 Electron 45 相关的 `ensureMicaFrameChrome`、console-message
   分支可保留（对旧版本无害）
