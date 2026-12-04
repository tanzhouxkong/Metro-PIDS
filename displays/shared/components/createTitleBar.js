// 显示端共用「任务栏 / 标题栏」原生 DOM 工厂
//
// 给不使用 Vue 的显示端（显示器1 的 displayWindowLogic.js）复用同一套标记与样式。
// 与 Vue 组件 DisplayTitleBar.vue 生成的 DOM 结构一致，样式同样来自 titleBarStyles.js。
//
// 用法：
//   import { createDisplayTitleBar } from '../shared/components/createTitleBar.js'
//   createDisplayTitleBar(root, { title: 'Metro PIDS', variant: 'plain' })

import { ensureTitleBarStyles } from './titleBarStyles.js'

/**
 * 创建（或复用）一个任务栏。
 *
 * @param {HTMLElement} root 挂载容器
 * @param {object} [options]
 * @param {string} [options.id='display-statusbar'] 元素 id
 * @param {string} [options.title='Metro PIDS'] 品牌文案
 * @param {string} [options.subtitle=''] 次级文案
 * @param {string} [options.icon='fas fa-subway'] 图标类名
 * @param {'plain'|'glass'|'dark'} [options.variant='plain'] 外观
 * @param {number} [options.height=35] 高度
 * @param {boolean} [options.replace=false] 已存在时是否先移除重建
 * @param {HTMLElement[]} [options.actions] 追加到右侧操作区的元素（no-drag）
 * @returns {HTMLElement|null} 任务栏元素
 */
export function createDisplayTitleBar(root, options = {}) {
  const {
    id = 'display-statusbar',
    title = 'Metro PIDS',
    subtitle = '',
    icon = 'fas fa-subway',
    variant = 'plain',
    height = 35,
    replace = false,
    actions = []
  } = options

  const container = root || document.body
  if (!container) return null

  const existing = id ? container.querySelector(`#${id}`) : null
  if (existing && !replace) return existing
  if (existing && replace) existing.remove()

  ensureTitleBarStyles()

  const bar = document.createElement('div')
  if (id) bar.id = id
  bar.className = `mpids-titlebar mpids-titlebar--${variant}`
  bar.style.height = `${height}px`

  const inner = document.createElement('div')
  inner.className = 'mpids-titlebar-inner'

  const brand = document.createElement('div')
  brand.className = 'mpids-titlebar-brand'
  const iconEl = document.createElement('i')
  iconEl.className = icon
  iconEl.setAttribute('aria-hidden', 'true')
  const titleEl = document.createElement('span')
  titleEl.textContent = title
  brand.appendChild(iconEl)
  brand.appendChild(titleEl)
  if (subtitle) {
    const subEl = document.createElement('span')
    subEl.className = 'mpids-titlebar-sub'
    subEl.textContent = subtitle
    brand.appendChild(subEl)
  }
  inner.appendChild(brand)

  if (Array.isArray(actions) && actions.length) {
    const actionsEl = document.createElement('div')
    actionsEl.className = 'mpids-titlebar-actions'
    actions.forEach((el) => {
      if (el) actionsEl.appendChild(el)
    })
    inner.appendChild(actionsEl)
  }

  bar.appendChild(inner)
  container.appendChild(bar)
  return bar
}
