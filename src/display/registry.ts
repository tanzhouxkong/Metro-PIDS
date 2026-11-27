// 显示端注册表（渲染进程侧）
//
// 数据来源：displays/display-registry.json
//   —— 由 displays/*/display.config.json 合并生成（scripts/generate-display-registry.mjs），
//      结构为 { version, generatedAt, order, displays: { [id]: manifest } }，
//      契约见 displays/shared/registry/README.md。
//   构建期该文件一定存在；这里仍做空对象兜底，产物为空/损坏时不至于抛异常。
import type { Component } from 'vue'
import registryJson from '../../displays/display-registry.json'
import type {
  DisplayDefinition,
  DisplayManifest,
  DisplayRegistryPayload
} from '../types/domain'

/**
 * import() 的模块命名空间。
 *
 * SFC 编译产物一般是 `{ default: Component }`；运行时保留“取不到 default 就用模块本身”
 * 的旧行为，因此类型上允许任意额外字段。
 */
export type DisplayComponentModule = {
  default?: Component
  [key: string]: unknown
}

/** componentRef 的解析结果：被引用显示端 id + 相对该显示端目录的组件路径。 */
export interface ResolvedComponentRef {
  refId: string
  rel: string
}

// JSON 导入得到的是字面量结构（type 会被放宽为 string 等），按契约收窄一次；
// 运行时的空对象兜底仍然保留，产物缺失/损坏时不抛异常。
const registry = registryJson as unknown as DisplayRegistryPayload | null

const safeRegistry: Partial<DisplayRegistryPayload> =
  registry && typeof registry === 'object' ? registry : {}

// 以 id 为键整理构建期 manifest，id 缺失时用键名兜底
const builtinDefinitions: Record<string, DisplayManifest> = (() => {
  const source = safeRegistry.displays
  if (!source || typeof source !== 'object') return {}
  const out: Record<string, DisplayManifest> = {}
  for (const [id, manifest] of Object.entries(source)) {
    if (!manifest || typeof manifest !== 'object') continue
    out[id] = { ...manifest, id: manifest.id || id }
  }
  return out
})()

// 运行时合并用户显示端（<userData>/displays/<id>.json）。
// 主进程已经完成内置 + 用户的合并；这里通过 preload 的同步 IPC 取结果，
// 用户项只补齐、不覆盖内置 id。浏览器/测试环境没有 electronAPI 时只用内置。
const definitions: Record<string, DisplayManifest> = { ...builtinDefinitions }

/**
 * 把主进程合并后的用户显示端补进内存注册表。
 *
 * 幂等：已存在的 id 一律跳过；可由 store 的 refresh() 反复调用。
 * 无 window / 无 electronAPI 时安全地什么都不做。
 */
export function mergeUserDisplays(): void {
  if (typeof window === 'undefined') return
  try {
    const api = window.electronAPI && window.electronAPI.displays
    if (!api || typeof api.listSync !== 'function') return
    const result = api.listSync()
    const list = result && Array.isArray(result.displays) ? result.displays : []
    for (const manifest of list) {
      if (!manifest || typeof manifest !== 'object') continue
      const id = typeof manifest.id === 'string' ? manifest.id : ''
      if (!id || definitions[id]) continue
      definitions[id] = {
        ...manifest,
        id,
        origin: manifest.origin === 'user' ? 'user' : 'builtin'
      }
    }
  } catch (err) {
    console.warn('[display-registry] 合并用户显示端失败:', err)
  }
}

mergeUserDisplays()

const DEFAULT_ORDER = 1000

function resolveOrder(def: DisplayManifest): number {
  const order = Number(def && def.order)
  return Number.isFinite(order) ? order : DEFAULT_ORDER
}

/**
 * 取单个显示端 manifest。
 * @param id 显示端 id
 * @returns manifest，找不到时为 null
 */
export function getDefinition(id?: string | null): DisplayManifest | null {
  if (!id) return null
  return definitions[String(id)] || null
}

/**
 * 列出全部显示端 manifest，按 order 再按 id 排序（与主进程 displayRegistry 一致）。
 */
export function listDefinitions(): DisplayManifest[] {
  return Object.values(definitions).sort((a, b) => {
    return resolveOrder(a) - resolveOrder(b) || String(a.id).localeCompare(String(b.id))
  })
}

// 所有显示端目录下的 .vue 组件，构建期静态展开为
// { '../../displays/<id>/<相对路径>': () => import('...') }
const componentModules = import.meta.glob<DisplayComponentModule>('../../displays/**/*.vue')

const COMPONENT_BASE = '../../displays/'

// 把 manifest 的 component 字段（相对显示端目录，如 './DisplayWindow.vue'）
// 规范成相对该显示端目录的路径
function toDisplayRelative(displayId: string, componentPath?: string | null): string {
  let rel = String(componentPath || '').trim().replace(/\\/g, '/')
  if (!rel) return ''
  rel = rel.replace(/^\.\//, '')
  // 容忍 manifest 误写成仓库根相对路径（displays/<id>/xxx.vue）
  const rootPrefix = `displays/${displayId}/`
  if (rel.startsWith(rootPrefix)) rel = rel.slice(rootPrefix.length)
  return rel.replace(/\/{2,}/g, '/')
}

function listComponentKeysForDisplay(displayId: string): string[] {
  const prefix = `${COMPONENT_BASE}${displayId}/`
  return Object.keys(componentModules)
    .filter((item) => item.startsWith(prefix))
    .map((item) => item.slice(prefix.length))
}

/**
 * 解析用户 manifest 的 componentRef：引用内置显示端的 .vue，不复制组件文件。
 * 优先使用被引用定义的 component 字段；未声明时（如 display-3 目前仍是 legacy）
 * 从构建期 glob 中找该显示端目录下的 .vue，优先 DisplayWindow.vue。
 */
function resolveComponentRef(componentRef?: string | null): ResolvedComponentRef {
  const refId = String(componentRef || '').trim()
  if (!refId) {
    throw new Error('[display-registry] manifest 的 componentRef 不能为空')
  }

  const refDefinition = getDefinition(refId)
  if (!refDefinition) {
    throw new Error(`[display-registry] componentRef "${refId}" 指向的显示端不在注册表中`)
  }

  const declaredRel = toDisplayRelative(refId, refDefinition.component)
  if (declaredRel) return { refId, rel: declaredRel }

  const available = listComponentKeysForDisplay(refId)
  if (!available.length) {
    throw new Error(
      `[display-registry] componentRef "${refId}" 指向的显示端 type 为 "${refDefinition.type || '(空)'}"，且目录下没有 .vue 组件，无法作为 component 模板`
    )
  }
  const preferred = available.find((rel) => rel.endsWith('/DisplayWindow.vue')) || available[0]
  return { refId, rel: preferred }
}

/**
 * 懒加载显示端的 Vue 组件。
 *
 * 用法：const mod = await loadComponent(def); const Comp = mod.default || mod
 *
 * 支持两种声明方式：
 * - component: './DisplayWindow.vue'（内置显示端）
 * - componentRef: 'display-1' / 'display-3'（用户 manifest 复用内置 .vue）
 *
 * @param def 显示端 manifest（也接受显示端 id 字符串）
 * @returns import() 的模块命名空间
 * @throws manifest 不是 component 类型、缺 component/componentRef 或组件文件不存在时抛出清晰错误
 */
export function loadComponent(
  def: DisplayManifest | DisplayDefinition | string
): Promise<DisplayComponentModule> {
  const definition = typeof def === 'string' ? getDefinition(def) : def
  if (!definition || typeof definition !== 'object') {
    throw new Error('[display-registry] loadComponent 需要显示端 manifest 或有效的显示端 id')
  }

  const displayId = definition.id || ''
  if (!displayId) {
    throw new Error('[display-registry] 显示端 manifest 缺少 id，无法解析 component 路径')
  }
  if (definition.type !== 'component') {
    throw new Error(`[display-registry] 显示端 "${displayId}" 的 type 是 "${definition.type || '(空)'}"，不是 component，无法加载 Vue 组件`)
  }

  const componentRef = typeof definition.componentRef === 'string' ? definition.componentRef.trim() : ''
  let targetId = displayId
  let rel = ''

  if (componentRef) {
    const resolved = resolveComponentRef(componentRef)
    targetId = resolved.refId
    rel = resolved.rel
  } else {
    rel = toDisplayRelative(displayId, definition.component)
    if (!rel) {
      throw new Error(`[display-registry] 显示端 "${displayId}" 的 manifest 缺少 component 或 componentRef 字段`)
    }
  }

  if (rel.split('/').includes('..')) {
    throw new Error(`[display-registry] 显示端 "${displayId}" 的组件路径不能包含 ".."：${componentRef || definition.component}`)
  }

  const key = `${COMPONENT_BASE}${targetId}/${rel}`
  const loader = componentModules[key]
  if (!loader) {
    const available = listComponentKeysForDisplay(targetId)
    const detail = available.length
      ? `该显示端目录下已发现的 .vue 组件：${available.join(', ')}`
      : '该显示端目录下没有找到任何 .vue 文件'
    const sourceDesc = componentRef
      ? `componentRef "${componentRef}"`
      : `组件 "${definition.component}"`
    throw new Error(`[display-registry] 未找到显示端 "${displayId}" 的 ${sourceDesc}（解析为 ${key}）。${detail}`)
  }

  // 返回 Promise<module>，交给调用方（DisplayHost）决定如何取默认导出
  return loader()
}
