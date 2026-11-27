// 显示端注册表 store（Pinia setup store）。
//
// 职责边界：
// - registry 模块负责“构建期 JSON + 运行时 listSync 合并”、组件 glob 与懒加载；
// - store 只把 manifest 的读取/刷新包成响应式状态，供组件使用。
//   import.meta.glob 的组件映射刻意留在 registry 内，不进入 store。
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import {
  getDefinition as getRegistryDefinition,
  listDefinitions as listRegistryDefinitions,
  mergeUserDisplays
} from '../display/registry'
import type { DisplayManifest } from '../types/domain'

export const useDisplayRegistryStore = defineStore('displayRegistry', () => {
  // 注册表模块内部是普通对象（模块加载时已合并过一次用户显示端），
  // 用递增计数驱动 computed 失效：refresh() 后重新读取 listDefinitions()。
  const version = ref(0)

  const definitions = computed<DisplayManifest[]>(() => {
    // 显式订阅 version；mergeUserDisplays 修改的是模块级普通对象，不会自己触发响应式。
    void version.value
    return listRegistryDefinitions()
  })

  /** 再合并一次用户显示端并通知依赖 definitions 的视图更新（幂等）。 */
  function refresh(): void {
    mergeUserDisplays()
    version.value += 1
  }

  /** 与 registry.getDefinition 语义一致；读取 version 以在 refresh 后重新解析。 */
  function getDefinition(id?: string | null): DisplayManifest | null {
    void version.value
    return getRegistryDefinition(id)
  }

  /** 全部显示端 manifest（已按 order、id 排序）。 */
  function list(): DisplayManifest[] {
    return definitions.value
  }

  return {
    version,
    definitions,
    refresh,
    getDefinition,
    list
  }
})
