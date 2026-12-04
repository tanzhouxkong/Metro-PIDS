// 设置状态（Pinia setup store）。
//
// 这里迁移自 composables/useSettings.js 的单例 reactive 实现：
// 状态字段、localStorage 键、electronAPI/displayRegistryClient 调用、
// 主题与模糊副作用、系统显示器保护逻辑都保持一致。
// 兼容层 src/composables/useSettings.js 仍然返回同一个 settings 对象引用。
import { ref } from 'vue'
import { defineStore } from 'pinia'
import { DEFAULT_SETTINGS } from '../utils/defaults.js'
import { listRegistryDisplays } from '../utils/displayRegistryClient'
import type { AppSettings, DisplaySettingEntry, SettingsDisplay } from '../types/domain'

const SETTINGS_STORAGE_KEY = 'pids_settings_v1'

type SystemThemeCleanup = (() => void) | null

/** preload 可能暴露的 mica-electron 主题桥，仅用于类型收窄。 */
interface ElectronMicaApi {
  setAutoTheme?: () => void
  setDarkTheme?: () => void
  setLightTheme?: () => void
}

const DEFAULT_DISPLAYS = DEFAULT_SETTINGS.display.displays as Record<string, DisplaySettingEntry>

export const useSettingsStore = defineStore('settings', () => {
  // 用 ref 持有普通对象：Pinia 返回 store 时会解包，store.settings 仍是同一个
  // 深层响应式对象；消费端 const { settings } = useSettings() 后可直接改字段。
  const settings = ref<AppSettings>({ ...DEFAULT_SETTINGS })
  // 存储系统主题监听的清理函数（行为等价于旧模块级 let）
  const systemThemeCleanup = ref<SystemThemeCleanup>(null)

  function applyBlurSetting(): void {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    const enabled = settings.value.blurEnabled !== false
    root.classList.toggle('blur-disabled', !enabled)
    // 尝试同步到原生窗口效果（如有暴露的 API）
    try {
      const effects = typeof window !== 'undefined' && window.electronAPI && window.electronAPI.effects
      if (effects) {
        if (typeof effects.setMainBlur === 'function') {
          effects.setMainBlur(enabled)
        }
        if (typeof effects.setDialogBlur === 'function') {
          effects.setDialogBlur(enabled)
        }
      }
    } catch {
      // 忽略同步失败
    }
  }

  /** 无论新安装还是升级，都确保 display 结构存在且至少包含显示器1、2（及3），避免卡片不显示 */
  function ensureDisplayStructure(): void {
    if (!settings.value.display) {
      settings.value.display = { ...DEFAULT_SETTINGS.display } as SettingsDisplay
    }
    const display = settings.value.display as SettingsDisplay
    // 兼容：displays 为 null/undefined 或非对象时，用默认完整列表
    const rawDisplays: unknown = display.displays
    if (!rawDisplays || typeof rawDisplays !== 'object') {
      display.displays = { ...DEFAULT_DISPLAYS }
    } else if (Array.isArray(rawDisplays)) {
      // 旧版可能存成数组，转为以 id 为 key 的对象，并合并默认系统显示器
      const byId: Record<string, DisplaySettingEntry> = {}
      for (const d of rawDisplays as Array<DisplaySettingEntry | null | undefined>) {
        if (d && d.id) byId[d.id] = d
      }
      display.displays = { ...DEFAULT_DISPLAYS, ...byId }
    }
    const defDisplays = DEFAULT_DISPLAYS
    if (!display.displays['display-1']) {
      display.displays['display-1'] = { ...defDisplays['display-1'] }
    }
    if (!display.displays['display-2']) {
      display.displays['display-2'] = { ...defDisplays['display-2'] }
    }
    if (!display.displays['display-3']) {
      display.displays['display-3'] = { ...defDisplays['display-3'] }
    }
    // 同步系统显示器的关键字段到最新配置（名称、尺寸、描述等），避免老版本遗留值
    ;['display-1', 'display-2', 'display-3'].forEach((id) => {
      const def = defDisplays[id]
      const cur = display.displays[id]
      if (!def || !cur) return
      cur.id = id
      if (def.nameKey) cur.nameKey = def.nameKey
      if (def.descriptionKey) cur.descriptionKey = def.descriptionKey
      cur.name = def.name
      cur.source = def.source
      if (!cur.url) cur.url = def.url
      cur.width = def.width
      cur.height = def.height
      cur.description = def.description
    })
    if (!display.currentDisplayId) {
      display.currentDisplayId = Object.keys(display.displays)[0] || 'display-1'
    }
    display.displays['display-1'].isSystem = true
    display.displays['display-2'].isSystem = true
    display.displays['display-3'].isSystem = true
    // 合并注册表中的显示端：新增 manifest 后无需改代码即可出现在显示管理里。
    // 只补齐缺失项，不覆盖用户已经修改过的名称/尺寸/启用状态。
    try {
      for (const def of listRegistryDisplays()) {
        if (!def || !def.id || display.displays[def.id]) continue
        const isUrl = def.type === 'url'
        display.displays[def.id] = {
          id: def.id,
          name: def.name || def.id,
          nameKey: def.nameKey || '',
          source: isUrl ? 'online' : 'builtin',
          url: isUrl ? (def.url || '') : '',
          width: (def.defaultSize && def.defaultSize.width) || 1900,
          height: (def.defaultSize && def.defaultSize.height) || 600,
          enabled: true,
          isSystem: def.system === true,
          description: def.description || '',
          descriptionKey: def.descriptionKey || '',
          // 记录 manifest 类型：浏览器预览（window.open）时 component 显示端要走
          // display.html?displayId=xxx，而不是不存在的 displays/<id>/display_window.html
          type: def.type || 'legacy',
          selfManaged: def.selfManaged === true
        }
      }
    } catch (e) {
      console.warn('[settings] 合并显示端注册表失败:', e)
    }
    if (display.display2Mode === undefined) {
      display.display2Mode = DEFAULT_SETTINGS.display.display2Mode ?? 'dev-only'
    }
    if (display.display2NextStationDuration === undefined) {
      display.display2NextStationDuration = DEFAULT_SETTINGS.display.display2NextStationDuration ?? 10000
    }
    if (display.display2ArrivalDuration === undefined) {
      display.display2ArrivalDuration = DEFAULT_SETTINGS.display.display2ArrivalDuration ?? 10000
    }
    if (display.display2AudioSwitch === undefined) {
      display.display2AudioSwitch = DEFAULT_SETTINGS.display.display2AudioSwitch === true
    }
    if (display.display4NextStationDuration === undefined) {
      display.display4NextStationDuration = DEFAULT_SETTINGS.display.display4NextStationDuration ?? 10000
    }
    if (display.display4ArrivalDuration === undefined) {
      display.display4ArrivalDuration = DEFAULT_SETTINGS.display.display4ArrivalDuration ?? 10000
    }
    if (display.display4AudioSwitch === undefined) {
      display.display4AudioSwitch = DEFAULT_SETTINGS.display.display4AudioSwitch === true
    }
    // 白屏/音频联动在控制台只有一个开关：显示器2、显示器4 始终使用同一组开关与时长
    const audioLinkOn = display.display2AudioSwitch === true || display.display4AudioSwitch === true
    display.display2AudioSwitch = audioLinkOn
    display.display4AudioSwitch = audioLinkOn
    const pickDuration = (primary: unknown, secondary: unknown, fallback: number): number => {
      const a = Number(primary)
      if (Number.isFinite(a) && a > 0) return a
      const b = Number(secondary)
      if (Number.isFinite(b) && b > 0) return b
      return fallback
    }
    const sharedNextDuration = pickDuration(
      display.display2NextStationDuration,
      display.display4NextStationDuration,
      DEFAULT_SETTINGS.display.display2NextStationDuration ?? 10000
    )
    const sharedArrivalDuration = pickDuration(
      display.display2ArrivalDuration,
      display.display4ArrivalDuration,
      DEFAULT_SETTINGS.display.display2ArrivalDuration ?? 10000
    )
    display.display2NextStationDuration = sharedNextDuration
    display.display4NextStationDuration = sharedNextDuration
    display.display2ArrivalDuration = sharedArrivalDuration
    display.display4ArrivalDuration = sharedArrivalDuration
    // 显示器4 是内置系统显示端：始终标记为系统项，避免被当作可删除的普通显示端
    if (display.displays['display-4']) {
      display.displays['display-4'].isSystem = true
    }
  }

  function loadSettings(): void {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
      // 容错：历史版本可能误把 undefined 写入 localStorage（JSON.parse('undefined') 会抛错）
      if (raw === 'undefined' || raw === 'null') {
        try { localStorage.removeItem(SETTINGS_STORAGE_KEY); } catch { /* noop */ }
      }
      const s = JSON.parse((raw && raw !== 'undefined' && raw !== 'null') ? raw : 'null')
      if (s) {
        Object.assign(settings.value, s)
        // 确保嵌套对象在缺失时正确合并
        if (!settings.value.keys) settings.value.keys = { ...DEFAULT_SETTINGS.keys }
        if (!settings.value.autoplay) settings.value.autoplay = { ...DEFAULT_SETTINGS.autoplay }
        if (!settings.value.display) settings.value.display = { ...DEFAULT_SETTINGS.display }

        // 兼容旧的显示端配置格式（无 displays 或旧单显示器格式）
        const loadedDisplay = settings.value.display as SettingsDisplay | undefined
        if (loadedDisplay && !loadedDisplay.displays) {
          const oldDisplay = { ...loadedDisplay }
          settings.value.display = {
            currentDisplayId: 'display-1',
            display2Mode: oldDisplay.display2Mode ?? DEFAULT_SETTINGS.display.display2Mode,
            display2NextStationDuration: oldDisplay.display2NextStationDuration ?? DEFAULT_SETTINGS.display.display2NextStationDuration,
            display2FooterLED: oldDisplay.display2FooterLED,
            display2FooterWatermark: oldDisplay.display2FooterWatermark,
            displays: {
              'display-1': {
                id: 'display-1',
                name: '主显示器',
                nameKey: 'displayBuiltin.display1.name',
                source: (oldDisplay.source as string | undefined) || 'builtin',
                url: (oldDisplay.url as string | undefined) || '',
                width: (oldDisplay.width as number | undefined) || 1900,
                height: (oldDisplay.height as number | undefined) || 600,
                enabled: true,
                isSystem: true,
                description: '主要显示端，用于主要信息展示',
                descriptionKey: 'displayBuiltin.display1.description'
              },
              'display-2': {
                id: 'display-2',
                name: '副显示器',
                nameKey: 'displayBuiltin.display2.name',
                source: 'builtin',
                url: '',
                width: 1600,
                height: 620,
                enabled: true,
                isSystem: true,
                description: '辅助显示端，用于补充信息展示',
                descriptionKey: 'displayBuiltin.display2.description'
              }
            }
          }
        }

        // 兼容旧数据，补 serviceMode 等
        const meta = settings.value.meta as Record<string, unknown> | undefined
        if (meta && meta.serviceMode === undefined) meta.serviceMode = 'normal'
        if (settings.value.blurEnabled === undefined) settings.value.blurEnabled = DEFAULT_SETTINGS.blurEnabled
        if (settings.value.lineNameMerge === undefined) settings.value.lineNameMerge = DEFAULT_SETTINGS.lineNameMerge
        if (settings.value.enableApiServer === undefined) settings.value.enableApiServer = DEFAULT_SETTINGS.enableApiServer
        if (settings.value.enableWebSocketBridge === undefined) settings.value.enableWebSocketBridge = DEFAULT_SETTINGS.enableWebSocketBridge
        if (settings.value.wsPort === undefined) settings.value.wsPort = DEFAULT_SETTINGS.wsPort
        if (settings.value.vehicleAudioEnabled === undefined) settings.value.vehicleAudioEnabled = DEFAULT_SETTINGS.vehicleAudioEnabled !== false
        const cloudMode = String(settings.value.dynamicAudioCloudMode || '').trim()
        const cloudModeAllow = new Set(['local-first', 'cloud-first', 'local-only', 'cloud-only'])
        if (!cloudModeAllow.has(cloudMode)) {
          settings.value.dynamicAudioCloudMode = DEFAULT_SETTINGS.dynamicAudioCloudMode || 'local-first'
        } else {
          settings.value.dynamicAudioCloudMode = cloudMode
        }
      }
      // 新安装（无 s）或升级后都统一确保显示器1、2、3存在，避免卡片不显示
      ensureDisplayStructure()
    } catch (e) {
      console.warn('Failed to load settings', e)
      ensureDisplayStructure()
    }
    applyThemeMode()
    applyBlurSetting()
  }

  function saveSettings(): void {
    // 在保存前，强制确保系统显示器的 isSystem 属性为 true（防止被覆盖）
    // display-1、display-2、display-3 是系统显示器，不允许删除
    const display = settings.value.display
    if (display && display.displays) {
      if (display.displays['display-1']) {
        display.displays['display-1'].isSystem = true
      }
      if (display.displays['display-2']) {
        display.displays['display-2'].isSystem = true
      }
      if (display.displays['display-3']) {
        display.displays['display-3'].isSystem = true
      }
    }

    // JSON.stringify(undefined) 会返回 undefined，localStorage.setItem 会把它写成字符串 "undefined"
    // 这里兜底保证写入的一定是 JSON 字符串
    let serialized: unknown = null
    try { serialized = JSON.stringify(settings.value) } catch { serialized = null }
    const serializedText = (typeof serialized === 'string' && serialized) ? serialized : '{}'
    localStorage.setItem(SETTINGS_STORAGE_KEY, serializedText)
    applyThemeMode()
    applyBlurSetting()

    // 同步设置到主进程的 electron-store（如果可用）
    if (typeof window !== 'undefined' && window.electronAPI && window.electronAPI.syncSettings) {
      try {
        // 创建一个可序列化的副本，移除不可序列化的内容
        const serializableSettings = JSON.parse(JSON.stringify(settings.value)) as AppSettings
        // 再次确保系统显示器的保护（在序列化后也检查一次）
        const serializedDisplay = serializableSettings.display
        if (serializedDisplay && serializedDisplay.displays) {
          if (serializedDisplay.displays['display-1']) {
            serializedDisplay.displays['display-1'].isSystem = true
          }
          if (serializedDisplay.displays['display-2']) {
            serializedDisplay.displays['display-2'].isSystem = true
          }
          if (serializedDisplay.displays['display-3']) {
            serializedDisplay.displays['display-3'].isSystem = true
          }
        }
        window.electronAPI.syncSettings(serializableSettings)
      } catch (e) {
        console.warn('[useSettings] 同步设置到主进程失败:', e)
      }
    }
  }

  function applyThemeMode(): void {
    const mode = (settings.value.themeMode as string | undefined) || 'system'
    const darkVariant = (settings.value.darkVariant as string | undefined) || 'soft'

    function setDark(on: boolean): void {
      if (on) document.documentElement.classList.add('dark')
      else document.documentElement.classList.remove('dark')
      document.documentElement.setAttribute('data-theme', on ? 'dark' : 'light')
    }
    function setDarkVariant(v: string): void {
      document.documentElement.setAttribute('data-dark-variant', v || 'soft')
    }

    // 同步主题到 mica-electron（主窗口）
    function syncMicaTheme(isDark: boolean): void {
      if (typeof window !== 'undefined' && window.electronAPI && window.electronAPI.mica) {
        try {
          const mica = window.electronAPI.mica as ElectronMicaApi
          if (mode === 'system') {
            // 系统模式：使用自动主题
            if (typeof mica.setAutoTheme === 'function') {
              mica.setAutoTheme()
            }
          } else if (isDark) {
            // 深色模式
            if (typeof mica.setDarkTheme === 'function') {
              mica.setDarkTheme()
            }
          } else {
            // 浅色模式
            if (typeof mica.setLightTheme === 'function') {
              mica.setLightTheme()
            }
          }
        } catch (e) {
          console.warn('[useSettings] 同步主题到 mica-electron 失败:', e)
        }
      }
    }

    // 清理旧的系统主题监听
    if (systemThemeCleanup.value) {
      systemThemeCleanup.value()
      systemThemeCleanup.value = null
    }

    if (mode === 'system') {
      if (window.matchMedia) {
        const mql = window.matchMedia('(prefers-color-scheme: dark)')
        const isDark = mql.matches
        setDark(isDark)
        setDarkVariant(darkVariant)
        syncMicaTheme(isDark)

        // 监听系统主题变化
        const systemThemeListener = (e: MediaQueryListEvent): void => {
          const isDarkNow = e.matches
          setDark(isDarkNow)
          syncMicaTheme(isDarkNow)
        }

        if (mql.addEventListener) {
          mql.addEventListener('change', systemThemeListener)
          systemThemeCleanup.value = () => {
            mql.removeEventListener('change', systemThemeListener)
          }
        } else if (mql.addListener) {
          // 兼容旧版 API
          mql.addListener(systemThemeListener)
          systemThemeCleanup.value = () => {
            mql.removeListener(systemThemeListener)
          }
        }
      } else {
        setDark(false)
        syncMicaTheme(false)
      }
    } else if (mode === 'dark') {
      setDark(true)
      setDarkVariant(darkVariant)
      syncMicaTheme(true)
    } else {
      setDark(false)
      syncMicaTheme(false)
    }
  }

  // 初始化加载（与旧 useSettings() 一样，首次取用时读取 localStorage 并应用副作用）
  loadSettings()

  return {
    settings,
    systemThemeCleanup,
    applyThemeMode,
    applyBlurSetting,
    ensureDisplayStructure,
    loadSettings,
    saveSettings
  }
})
