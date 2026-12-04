/**
 * Metro-PIDS 渲染进程领域类型（TypeScript 渐进迁移的共享契约）。
 *
 * 注意：仓库里仍有大量 JS，类型不追求一次覆盖所有历史字段；
 * 这里先覆盖显示端注册表、设置、实时状态等新代码真正依赖的结构。
 */

export type DisplayType = 'legacy' | 'component' | 'url'
export type DisplayOrigin = 'builtin' | 'user'

export interface DisplaySize {
  width: number
  height: number
}

/** displays/<id>/display.config.json 与用户 manifest 的公共结构。 */
export interface DisplayManifest {
  $schema?: string
  id: string
  type: DisplayType
  entry?: string
  component?: string
  componentRef?: string
  url?: string
  name?: string
  nameKey?: string
  description?: string
  descriptionKey?: string
  defaultSize: DisplaySize
  fixedSize?: boolean
  selfManaged?: boolean
  system?: boolean
  order?: number
  origin?: DisplayOrigin
  notes?: string
  capabilities?: Record<string, unknown>
}

/** 主进程返回给渲染进程的规范化显示端定义。 */
export interface DisplayDefinition extends DisplayManifest {
  entry: string
  component: string
  componentRef: string
  url: string
  name: string
  nameKey: string
  description: string
  descriptionKey: string
  fixedSize: boolean
  selfManaged: boolean
  system: boolean
  order: number
  origin: DisplayOrigin
  capabilities: Record<string, unknown>
}

export interface DisplayRegistryPayload {
  version: number
  generatedAt?: string
  generatedFrom?: string[]
  order?: string[]
  displays: Record<string, DisplayManifest>
}

/** 实时运行状态：idx 为原始站点数组下标，state 0=到站/停站，1=运行中。 */
export interface RtState {
  idx: number
  state: number
}

export interface StationTransfer {
  line?: string
  text?: string
  en?: string
  color?: string
  exitTransfer?: boolean
  suspended?: boolean
  [key: string]: unknown
}

export interface Station {
  name?: string
  nameEn?: string
  stationName?: string
  cn?: string
  en?: string
  dock?: 'up' | 'down' | 'both' | string
  skip?: boolean
  expressStop?: boolean
  turnback?: 'pre' | 'post' | 'none' | boolean
  door?: 'left' | 'right' | 'both' | string
  xfer?: StationTransfer[]
  transfers?: StationTransfer[]
  [key: string]: unknown
}

export interface LineMeta {
  lineName?: string
  lineNameEn?: string
  lineColor?: string
  dirType?: 'up' | 'down' | 'outer' | 'inner' | string
  direction?: string
  mode?: 'loop' | 'normal' | string
  serviceMode?: 'normal' | 'express' | 'direct' | string
  startIdx?: number
  termIdx?: number
  terminalIndex?: number
  [key: string]: unknown
}

export interface LineData {
  meta?: LineMeta
  stations?: Station[]
  [key: string]: unknown
}

/** 设置里的单个显示端条目（历史字段很多，先保留索引签名）。 */
export interface DisplaySettingEntry {
  id: string
  name?: string
  nameKey?: string
  source?: 'builtin' | 'online' | 'custom' | 'gitee' | string
  url?: string
  width?: number
  height?: number
  enabled?: boolean
  isSystem?: boolean
  description?: string
  descriptionKey?: string
  /** manifest 类型：legacy / component / url（用于浏览器预览时选择宿主页） */
  type?: string
  /** component 类型专用：组件自行处理 SYNC/快捷键/缩放 */
  selfManaged?: boolean
  [key: string]: unknown
}

export interface SettingsDisplay {
  currentDisplayId?: string
  displays: Record<string, DisplaySettingEntry>
  display2Mode?: string
  display2NextStationDuration?: number
  /** 显示器2「到站」白屏显示时长（毫秒） */
  display2ArrivalDuration?: number
  /** 显示器2：开启后忽略白屏时长，由站点音频播放完毕驱动切页 */
  display2AudioSwitch?: boolean
  /** 显示器4「下一站」白屏显示时长（毫秒） */
  display4NextStationDuration?: number
  /** 显示器4「到站」白屏显示时长（毫秒） */
  display4ArrivalDuration?: number
  /** 显示器4：开启后忽略白屏时长，出站音频结束即切到线路全图 */
  display4AudioSwitch?: boolean
  display2FooterLED?: string
  display2FooterWatermark?: boolean
  [key: string]: unknown
}

export interface AppSettings {
  display?: SettingsDisplay
  themeMode?: 'light' | 'dark' | 'system' | string
  blurEnabled?: boolean
  lineNameMerge?: boolean
  enableApiServer?: boolean
  enableWebSocketBridge?: boolean
  wsPort?: number
  [key: string]: unknown
}

export interface UserDisplayDraft {
  name: string
  templateId: 'display-1' | 'display-3' | 'url'
  url?: string
}

export interface UserDisplayResult {
  ok: boolean
  display?: DisplayManifest
  error?: string
  message?: string
}

export interface DisplaysApi {
  listSync?: () => { version: number; displays: DisplayManifest[] }
  create?: (payload: UserDisplayDraft) => Promise<UserDisplayResult>
  remove?: (id: string) => Promise<{ ok: boolean; error?: string }>
}
