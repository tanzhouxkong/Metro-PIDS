/**
 * 站点音频播放结束 → 显示端切页（显示器 4 / 显示器 2）。
 *
 * 设计目标：把「音频结束驱动切页」的核心逻辑从 UI / 组件里彻底解耦出来。
 *   - 不 import 任何 Pinia store、不 import 任何组件；
 *   - settings 通过 getSettings() 注入，运行状态通过 getRt() 注入，避免模块单例绑死；
 *   - 只做四件事：
 *       1) 监听 onStationAudioEnd（出站音频播完）；
 *       2) 若 display4AudioSwitch / display2AudioSwitch 开启，写入对应显示端的 page 覆盖（'route'）；
 *       3) 设置（开关 / 时长）变化时立刻通知一次广播；
 *       4) 对外暴露 page override 的查询 / 变更 / 清理 + 变更通知，供传输层拼进 SYNC 消息。
 *
 * 开关与时长互斥：
 *   - 开关开启：只由音频结束事件产生 page 指令，时长完全不参与决策（也不读）；
 *   - 开关关闭：不产生任何 page 指令，页面时序完全由显示端按各自时长控制。
 *
 * page override 的生命周期：
 *   - 写入时记录当时的 run token（`idx:state`）；
 *   - 读取时若 token 已经变化（站点/状态变了），说明该指令已过期，自动清除并返回空串；
 *   - 因此不需要额外的定时器或 watch，状态一变旧指令自然失效。
 */

import { watch } from 'vue'
import { onStationAudioEnd } from './stationAudioEvents.js'

/** 出站音频结束 → 显示“线路全图”页 */
export const DISPLAY_PAGE_ROUTE = 'route'

/** 参与音频切页的显示端 id */
export const AUDIO_SWITCH_DISPLAY_IDS = ['display-4', 'display-2']

const DEFAULT_DURATION_MS = 10000

/** @type {Map<string, { page: string, token: string, at: number }>} */
const pageOverrides = new Map()

/** 页面指令变更的全局订阅者（传输层用） */
const pageChangeListeners = new Set()

/** 当前已挂载的运行时实例（防止重复挂载导致重复处理） */
let activeInstance = null

/**
 * 把运行态归一化成 run token：状态（idx/state）一变，token 就变。
 * @param {unknown} idx
 * @param {unknown} state
 * @returns {string}
 */
export function toStationToken(idx, state) {
  const i = Number(idx)
  const s = Number(state)
  return `${Number.isFinite(i) ? i : -1}:${Number.isFinite(s) ? s : 0}`
}

function normalizeDisplayId(displayId) {
  return String(displayId || '').trim()
}

function notifyPageChange() {
  const snapshot = Array.from(pageChangeListeners)
  for (const fn of snapshot) {
    try {
      fn()
    } catch (err) {
      console.warn('[useDisplayAudioSwitch] pageChange 监听器执行失败:', err)
    }
  }
}

/**
 * 读取某显示端当前的 page 指令（传输层在拼 SYNC 时调用）。
 * @param {string} displayId 例如 'display-4'
 * @param {string} [token] 当前运行态 token（toStationToken(idx, state)）；传入后过期指令会被自动清除
 * @returns {string} 'route' 或 ''（无指令）
 */
export function getStationPage(displayId, token) {
  const id = normalizeDisplayId(displayId)
  if (!id) return ''
  const entry = pageOverrides.get(id)
  if (!entry) return ''
  const normalizedToken = token === undefined || token === null ? '' : String(token)
  if (normalizedToken && entry.token && entry.token !== normalizedToken) {
    pageOverrides.delete(id)
    return ''
  }
  return entry.page || ''
}

/**
 * 直接写入 / 清除某显示端的 page 指令（手动或测试用）。
 * @param {string} displayId
 * @param {string} page 'route' 或 '' 表示清除
 * @param {{ token?: string, silent?: boolean }} [options]
 */
export function setStationPage(displayId, page, options = {}) {
  const id = normalizeDisplayId(displayId)
  if (!id) return
  const nextPage = String(page || '')
  const token = options && options.token !== undefined && options.token !== null ? String(options.token) : ''
  if (!nextPage) {
    if (!pageOverrides.has(id)) return
    pageOverrides.delete(id)
  } else {
    pageOverrides.set(id, { page: nextPage, token, at: Date.now() })
  }
  if (!options || options.silent !== true) notifyPageChange()
}

/**
 * 清除某显示端的 page 指令。
 * @param {string} displayId
 * @param {{ silent?: boolean }} [options]
 */
export function clearStationPage(displayId, options = {}) {
  setStationPage(displayId, '', options)
}

/**
 * 清除全部显示端的 page 指令。
 * @param {{ silent?: boolean }} [options]
 */
export function clearAllStationPages(options = {}) {
  if (!pageOverrides.size) return
  pageOverrides.clear()
  if (!options || options.silent !== true) notifyPageChange()
}

/**
 * 订阅 page 指令变更（写入 / 清除都算）。
 * @param {() => void} cb
 * @returns {() => void} 取消订阅
 */
export function onStationPageChange(cb) {
  if (typeof cb !== 'function') return () => {}
  pageChangeListeners.add(cb)
  let active = true
  return () => {
    if (!active) return
    active = false
    pageChangeListeners.delete(cb)
  }
}

/** 当前有效的 page 指令快照（调试用） */
export function getStationPageSnapshot() {
  const out = {}
  for (const [id, entry] of pageOverrides) {
    out[id] = { page: entry.page, token: entry.token }
  }
  return out
}

function toDuration(value) {
  const num = Number(value)
  if (!Number.isFinite(num) || num < 0) return DEFAULT_DURATION_MS
  return num
}

/**
 * 归一化 settings.display 里的四个开关 + 四个时长（只读，不做任何副作用）。
 * 开关开启时调用方必须忽略时长（本函数仍原样返回，方便 UI 展示）。
 * @param {any} settings
 */
export function resolveDisplayAudioSwitchConfig(settings) {
  const display = settings && typeof settings === 'object' && settings.display && typeof settings.display === 'object'
    ? settings.display
    : {}
  return {
    display4AudioSwitch: display.display4AudioSwitch === true,
    display2AudioSwitch: display.display2AudioSwitch === true,
    display4NextStationDuration: toDuration(display.display4NextStationDuration),
    display4ArrivalDuration: toDuration(display.display4ArrivalDuration),
    display2NextStationDuration: toDuration(display.display2NextStationDuration),
    display2ArrivalDuration: toDuration(display.display2ArrivalDuration)
  }
}

/**
 * 挂载“音频结束驱动切页”的运行时逻辑（每个应用只应挂载一次）。
 *
 * @param {{
 *   getSettings?: () => any,
 *   getRt?: () => ({ idx?: number, state?: number } | null),
 *   onChange?: (info: { displayIds: string[], page: string, token: string }) => void,
 * }} [options]
 * @returns {{
 *   getConfig: () => ReturnType<typeof resolveDisplayAudioSwitchConfig>,
 *   getPage: (displayId: string) => string,
 *   setPage: (displayId: string, page: string) => void,
 *   clearPage: (displayId: string) => void,
 *   clearAll: () => void,
 *   onPageChange: (cb: () => void) => () => void,
 *   refresh: () => void,
 *   dispose: () => void,
 *   attached: boolean,
 * }}
 */
export function useDisplayAudioSwitch(options = {}) {
  const getSettings = typeof options.getSettings === 'function' ? options.getSettings : () => null
  const getRt = typeof options.getRt === 'function' ? options.getRt : () => null
  const onChange = typeof options.onChange === 'function' ? options.onChange : null

  const readConfig = () => resolveDisplayAudioSwitchConfig(getSettings())

  const getToken = () => {
    const rt = (() => {
      try {
        return getRt() || {}
      } catch (err) {
        return {}
      }
    })()
    return toStationToken(rt && rt.idx, rt && rt.state)
  }

  const emitPageChange = (info) => {
    notifyPageChange()
    if (!onChange) return
    try {
      onChange(info)
    } catch (err) {
      console.warn('[useDisplayAudioSwitch] onChange 执行失败:', err)
    }
  }

  const handleStationAudioEnd = (evt) => {
    // 只要“出站音频播完”：进站结束不切页（进站页本身由 state/timer 控制）
    if (!evt || evt.type !== 'depart') return
    const config = readConfig()
    const token = getToken()
    const displayIds = []
    if (config.display4AudioSwitch) displayIds.push('display-4')
    if (config.display2AudioSwitch) displayIds.push('display-2')
    // 开关全关：不产生任何指令（页面时序交给显示端自己的时长控制）
    if (!displayIds.length) return
    for (const displayId of displayIds) {
      pageOverrides.set(displayId, {
        page: DISPLAY_PAGE_ROUTE,
        token,
        at: Date.now()
      })
    }
    emitPageChange({ displayIds, page: DISPLAY_PAGE_ROUTE, token })
  }

  const offAudioEnd = onStationAudioEnd(handleStationAudioEnd)

  /**
   * 设置（开关 / 时长）变化时立即广播一次 SYNC，保证显示端拿到新配置：
   *   - 开关关闭：顺手清掉可能残留的 page 指令（严格互斥）；
   *   - 时长变化：显示端收到新时长（仅在开关关闭时生效）。
   * 这里用 Vue 的 watch 跟踪注入了 getSettings() 的那几个字段，
   * 不依赖任何 store，也不会因为挂载而额外广播（非 immediate）。
   */
  let offSettingsWatch = null
  try {
    offSettingsWatch = watch(
      () => resolveDisplayAudioSwitchConfig(getSettings()),
      (next, prev) => {
        if (!prev) return
        if (!next.display4AudioSwitch) pageOverrides.delete('display-4')
        if (!next.display2AudioSwitch) pageOverrides.delete('display-2')
        emitPageChange({ displayIds: [], page: '', token: getToken() })
      }
    )
  } catch (err) {
    // 非 setup 上下文（例如单元测试）下 watch 可能不可用，忽略即可
  }

  const api = {
    attached: true,
    getConfig: readConfig,
    getPage: (displayId) => getStationPage(displayId, getToken()),
    setPage: (displayId, page) => setStationPage(displayId, page, { token: getToken() }),
    clearPage: (displayId) => clearStationPage(displayId),
    clearAll: () => clearAllStationPages(),
    onPageChange: (cb) => onStationPageChange(cb),
    /**
     * 运行态变化时调用：把与当前 token 不匹配的过期指令清掉。
     * （getPage 已自带过期校验，这里提供显式入口，便于状态变化后立即广播）
     * @returns {boolean} 是否发生了清理
     */
    refresh: () => {
      const token = getToken()
      let changed = false
      for (const [id, entry] of pageOverrides) {
        if (entry.token !== token) {
          pageOverrides.delete(id)
          changed = true
        }
      }
      if (changed) notifyPageChange()
      return changed
    },
    dispose: () => {
      try {
        offAudioEnd()
      } catch (err) {
        // ignore
      }
      try {
        if (typeof offSettingsWatch === 'function') offSettingsWatch()
      } catch (err) {
        // ignore
      }
      offSettingsWatch = null
      api.attached = false
      if (activeInstance === api) activeInstance = null
    }
  }

  if (activeInstance && activeInstance.attached) {
    // 防止重复挂载导致同一次音频结束被处理两次
    try {
      offAudioEnd()
    } catch (err) {
      // ignore
    }
    try {
      if (typeof offSettingsWatch === 'function') offSettingsWatch()
    } catch (err) {
      // ignore
    }
    return activeInstance
  }
  activeInstance = api
  return api
}

/** 当前是否有实例在监听（调试用） */
export function isDisplayAudioSwitchAttached() {
  return !!(activeInstance && activeInstance.attached)
}
