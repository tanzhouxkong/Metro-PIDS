// 显示端共用「任务栏 / 标题栏」样式
//
// 背景：显示器1 在 displayWindowLogic.js 里用 createStatusBar() 拼 DOM，显示器3 在
// DisplayWindow.vue 里写死了一段等价标记。两者都是「无边框窗口的 35px 拖动条」，
// 只是外观略有差异（显示器1 接近透明，显示器3 是毛玻璃）。
// 这里把样式收敛成一份，Vue 组件（DisplayTitleBar.vue）和原生 DOM 工厂
// （createTitleBar.js）都注入同一段 CSS，避免继续复制。
//
// 约定：
// - 外层 .mpids-titlebar 是拖动区（-webkit-app-region: drag）
// - 内层品牌文字/图标、右侧按钮必须是 no-drag，否则点不动
// - 颜色跟随 windowSettingsSync 写入的 --display-titlebar-text / --text

export const TITLE_BAR_STYLE_ID = 'mpids-titlebar-styles'

export const TITLE_BAR_CSS = `
.mpids-titlebar,
#display-statusbar.mpids-titlebar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 35px;
  display: flex;
  align-items: center;
  z-index: 9998;
  background: rgba(0, 0, 0, 0.02);
  color: var(--display-titlebar-text, var(--text, #333));
  user-select: none;
  -webkit-app-region: drag;
  cursor: move;
}

.mpids-titlebar-inner {
  width: 100%;
  max-width: 1900px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 20px;
  /* Windows 的 titleBarOverlay 会把原生最小化/关闭按钮压在右上角，
     显示端通过 --mpids-titlebar-inset-right 预留这部分宽度，避免按钮被盖住。 */
  padding-right: calc(20px + var(--mpids-titlebar-inset-right, 0px));
  min-width: 0;
}

.mpids-titlebar-center {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  -webkit-app-region: no-drag;
}

.mpids-titlebar-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 12px;
  font-size: 13px;
  font-weight: 700;
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mpids-titlebar-brand i,
.mpids-titlebar-brand span {
  -webkit-app-region: no-drag;
  pointer-events: none;
}

/* display-1 有 #display-app * { margin:0; padding:0 }（id 权重），
   会压掉上面 .mpids-titlebar-brand 的 padding-left。这里用更高权重还原，
   保证 display-1 任务栏文字位置与旧实现完全一致。 */
#display-app .mpids-titlebar-brand {
  padding-left: 12px;
}

.mpids-titlebar-sub {
  font-size: 12px;
  font-weight: 600;
  opacity: 0.7;
}

.mpids-titlebar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  -webkit-app-region: no-drag;
}

/* 毛玻璃（显示器3 风格） */
.mpids-titlebar--glass {
  background: rgba(255, 255, 255, 0.38);
  backdrop-filter: blur(20px) saturate(1.2);
  -webkit-backdrop-filter: blur(20px) saturate(1.2);
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  box-shadow: 0 1px 10px rgba(0, 0, 0, 0.05);
  color: var(--display-titlebar-text, #2F3542);
  padding-left: 12px;
}

.mpids-titlebar--glass .mpids-titlebar-inner {
  max-width: none;
  padding: 0 8px;
}

/* 深色（深底显示端可用） */
.mpids-titlebar--dark {
  background: rgba(10, 14, 20, 0.55);
  color: #eaf2ff;
}
`

/**
 * 确保共用任务栏样式已注入（幂等）。
 * @param {Document} [doc] 目标文档，默认取全局 document
 * @returns {boolean} 是否可用
 */
export function ensureTitleBarStyles(doc) {
  const targetDoc = doc || (typeof document !== 'undefined' ? document : null)
  if (!targetDoc || !targetDoc.head) return false
  const existing = targetDoc.getElementById(TITLE_BAR_STYLE_ID)
  if (existing) {
    // HMR/重复挂载：样式内容变化时同步更新，避免旧页面一直用缓存的旧 CSS
    if (existing.textContent !== TITLE_BAR_CSS) {
      existing.textContent = TITLE_BAR_CSS
    }
    return true
  }
  const style = targetDoc.createElement('style')
  style.id = TITLE_BAR_STYLE_ID
  style.textContent = TITLE_BAR_CSS
  targetDoc.head.appendChild(style)
  return true
}
