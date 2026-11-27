// 渲染进程读取“显示端注册表”的轻量客户端。
// 产物 displays/display-registry.json 由 scripts/generate-display-registry.mjs 生成；
// 打包后用户显示端存放在 <userData>/displays/*.json，由主进程合并后通过
// window.electronAPI.displays.listSync() 同步取回。这里只做只读访问 + 用户项合并，
// 确保 useSettings 等模块不必了解文件格式细节。
import registryJson from '../../displays/display-registry.json'
import type { DisplayManifest, DisplayRegistryPayload } from '../types/domain'

const registry = registryJson as unknown as DisplayRegistryPayload | null

const builtinDisplays: Record<string, DisplayManifest> =
  registry && registry.displays && typeof registry.displays === 'object'
    ? registry.displays
    : {}

// 用户显示端只补齐、不覆盖内置 id（主进程侧也做了同样的冲突保护）
const displays: Record<string, DisplayManifest> = { ...builtinDisplays }

function mergeUserDisplays(): void {
  if (typeof window === 'undefined') return
  try {
    const api = window.electronAPI && window.electronAPI.displays
    if (!api || typeof api.listSync !== 'function') return
    const result = api.listSync()
    const list = result && Array.isArray(result.displays) ? result.displays : []
    for (const manifest of list) {
      if (!manifest || typeof manifest !== 'object') continue
      const id = typeof manifest.id === 'string' ? manifest.id : ''
      if (!id || displays[id]) continue
      displays[id] = {
        ...manifest,
        id,
        origin: manifest.origin === 'user' ? 'user' : 'builtin'
      }
    }
  } catch (err) {
    console.warn('[display-registry-client] 合并用户显示端失败:', err)
  }
}

mergeUserDisplays()

export function listRegistryDisplays(): DisplayManifest[] {
  return Object.values(displays)
}

export function getRegistryDisplay(displayId?: string | null): DisplayManifest | null {
  if (!displayId) return null
  return displays[String(displayId)] || null
}
