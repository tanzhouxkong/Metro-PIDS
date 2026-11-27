// Pinia 单例。
//
// 兼容层（useSettings/useUIState/usePidsState 等）显式传入这个 pinia，
// 这样它们不依赖“必须在 app.use(pinia) 之后调用”，旧入口也能继续工作。
import { createPinia } from 'pinia'

export const pinia = createPinia()

export default pinia
