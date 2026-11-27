// UI 状态（Pinia setup store）。
//
// 迁移自 composables/useUIState.js 的单例 reactive 实现。
// 这里刻意继续用单个 reactive 对象承载状态：
// 消费端 const { uiState } = useUIState() 后对 uiState.xxx 的直接赋值、
// 以及把 ref 赋给 autoplayIsPausedRef 时的 Vue 解包行为都与旧实现完全一致。
import { reactive, type Ref } from 'vue'
import { defineStore } from 'pinia'

export interface UIState {
  /** 当前激活面板标识（如 'panel-1', 'panel-2'） */
  activePanel: string | null
  sidebarCollapsed: boolean
  showDisplay: boolean
  autoLocked: boolean
  /** 是否显示开发者按钮 */
  showDevButton: boolean
  /** 自动播放弹窗用：暂停/继续回调与状态（由主页面/SlidePanel 的 startWithLock 注册） */
  autoplayTogglePause: (() => void) | null
  autoplayIsPausedRef: Ref<boolean> | null
  /** 云控显示端相关：是否在界面中展示“系统显示器”选项（由云端配置控制） */
  showSystemDisplayOption: boolean
  /** 云控显示端配置完整对象（包含 displays、时间范围、地理位置等），供其他组件使用 */
  displayFlags: Record<string, unknown> | null
}

export const useUIStateStore = defineStore('uiState', () => {
  // 用 reactive 保持旧的对象语义：深层响应式、引用稳定、ref 字段自动解包。
  const uiState = reactive({
    activePanel: null,
    sidebarCollapsed: false,
    showDisplay: false,
    autoLocked: false,
    showDevButton: false,
    autoplayTogglePause: null,
    autoplayIsPausedRef: null,
    showSystemDisplayOption: true,
    displayFlags: null
  }) as unknown as UIState

  function togglePanel(panelId: string | null): void {
    if (uiState.activePanel === panelId) {
      uiState.activePanel = null
    } else {
      uiState.activePanel = panelId
    }
  }

  function closePanel(): void {
    uiState.activePanel = null
  }

  function toggleDisplay(): void {
    uiState.showDisplay = !uiState.showDisplay
  }

  return {
    uiState,
    togglePanel,
    closePanel,
    toggleDisplay
  }
})
