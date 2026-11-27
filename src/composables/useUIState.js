// 兼容包装层：真实状态已迁移到 Pinia store（src/stores/ui.ts）。
// 保留原有导出签名；uiState 仍是同一个深层响应式对象，直接赋值继续生效。
import { useUIStateStore } from '../stores/ui'
import { pinia } from '../stores/index'

export function useUIState() {
    const store = useUIStateStore(pinia)
    return {
        uiState: store.uiState,
        togglePanel: store.togglePanel,
        closePanel: store.closePanel,
        toggleDisplay: store.toggleDisplay
    }
}
