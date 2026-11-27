// 兼容包装层：真实状态已迁移到 Pinia store（src/stores/settings.ts）。
// 保留原有导出签名，100+ 调用点无需修改；显式传入 pinia，旧入口也不会报 no active Pinia。
import { useSettingsStore } from '../stores/settings'
import { pinia } from '../stores/index'

export function useSettings() {
    const store = useSettingsStore(pinia)
    return {
        settings: store.settings,
        loadSettings: store.loadSettings,
        saveSettings: store.saveSettings,
        applyThemeMode: store.applyThemeMode,
        applyBlurSetting: store.applyBlurSetting
    }
}
