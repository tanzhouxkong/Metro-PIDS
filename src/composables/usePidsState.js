// 兼容包装：旧调用点继续使用 usePidsState()，内部委托给 Pinia store。
// state 仍是同一个 reactive 对象，`state.appData = ...` / `state.rt.idx = ...` 照旧生效。
import { usePidsStore } from '../stores/pids'
import { pinia } from '../stores/index'

export function usePidsState() {
  const store = usePidsStore(pinia)
  return { state: store.state, bcWrap: store.bcWrap, bcOn: store.bcOn, bcPost: store.bcPost, loadSafe: store.loadSafe }
}
