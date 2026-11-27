/**
 * 全局类型声明：preload 暴露的 window.electronAPI。
 *
 * 目前只为新 TS 代码提供最小可用契约；历史 JS 用到的字段通过索引签名兜底，
 * 后续可以按 IPC 模块逐步收紧。
 */
import type { AppSettings, DisplaysApi, DisplayManifest } from './domain'

export {}

declare global {
  interface ElectronApiEffects {
    setMainBlur?: (enabled: boolean) => void
    setDialogBlur?: (enabled: boolean) => void
    [key: string]: unknown
  }

  interface ElectronApiNetwork {
    getLanIPs?: () => Promise<unknown>
    getWsClients?: () => Promise<unknown>
    [key: string]: unknown
  }

  interface ElectronAPI {
    platform?: string
    isPackaged?: (() => Promise<boolean>) | boolean
    effects?: ElectronApiEffects
    displays?: DisplaysApi
    syncSettings?: (settings: AppSettings) => Promise<unknown> | boolean
    openDisplay?: (width?: number, height?: number, displayId?: string) => Promise<unknown>
    switchDisplay?: (displayId: string, width?: number, height?: number) => Promise<unknown>
    getLanIPs?: () => Promise<unknown>
    getWsClients?: () => Promise<unknown>
    getMultiScreenPort?: () => Promise<unknown>
    displaysList?: () => DisplayManifest[]
    [key: string]: unknown
  }

  interface Window {
    electronAPI?: ElectronAPI
    [key: string]: unknown
  }
}
