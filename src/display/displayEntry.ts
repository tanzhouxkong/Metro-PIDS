// display.html 的入口：解析 displayId → 挂载 DisplayHost
//
// URL 形式：display.html?displayId=xxx
//   - 有 displayId 参数：使用它（无论类型，DisplayHost 会为 legacy/url 渲染诊断面板）
//   - 没有参数：取注册表里第一个 type === 'component' 的显示端
//   - 再没有：回退 'display-1'（DisplayHost 会给出“本页只承载 component”的诊断）
import { createApp } from 'vue'
import DisplayHost from './DisplayHost.vue'
import { listDefinitions } from './registry'
import { pinia } from '../stores/index'
import type { DisplayManifest } from '../types/domain'

function resolveDisplayId(): string {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('displayId')
    if (fromQuery && fromQuery.trim()) return fromQuery.trim()
  } catch (err) {
    console.warn('[display-host] 解析 URL 查询参数失败:', err)
  }

  const firstComponent: DisplayManifest | undefined = listDefinitions().find(
    (def) => def.type === 'component'
  )
  if (firstComponent && firstComponent.id) return firstComponent.id

  return 'display-1'
}

// 提取错误消息：与旧实现 `err && err.message ? err.message : String(err)` 等价，
// 只是把 message 统一转成 string 供 textContent/innerHTML 使用。
function formatError(err: unknown): string {
  const message = (err as { message?: unknown } | null | undefined)?.message
  return message ? String(message) : String(err)
}

// 挂载点缺失时在 body 里显示错误文本，避免出现纯白屏
function renderFatalError(message: string): void {
  console.error('[display-host] ' + message)
  const host = document.getElementById('display-root') || document.body
  if (!host) return
  host.innerHTML = ''
  const panel = document.createElement('div')
  panel.style.cssText = 'width:100%;height:100%;display:flex;align-items:center;justify-content:center;padding:40px;box-sizing:border-box;background:#090d12;color:#ff9c9c;font-family:Consolas,monospace;font-size:18px;line-height:1.6;white-space:pre-wrap;'
  panel.textContent = message
  host.appendChild(panel)
}

const displayId = resolveDisplayId()

try {
  const app = createApp(DisplayHost, { displayId })
  app.use(pinia)

  // 全局错误统一打印到 console：显示端窗口的日志会经主进程转发出来
  app.config.errorHandler = (err, _instance, info) => {
    console.error('[display-host] Vue 全局错误:', err, '来源:', info)
  }
  window.addEventListener('error', (event) => {
    if (event && event.error) {
      console.error('[display-host] 未捕获的运行时错误:', event.error)
    } else {
      // 资源加载失败时 target 是元素（如 <script>），历史代码会打印它的 src
      const target = event && (event.target as (EventTarget & { src?: string }) | null)
      console.error('[display-host] 脚本/资源加载错误:', event && event.message, target && target.src)
    }
  })
  window.addEventListener('unhandledrejection', (event) => {
    console.error('[display-host] 未处理的 Promise 拒绝:', event && event.reason)
  })

  const root = document.getElementById('display-root')
  if (!root) {
    throw new Error('display.html 缺少 #display-root 挂载点')
  }
  app.mount(root)
  console.log(`[display-host] 已挂载显示端宿主，displayId=${displayId}`)
} catch (err) {
  const message = formatError(err)
  renderFatalError('显示端宿主启动失败：' + message)
}
