<template>
  <div class="display-host" :class="{ 'display-host-self': isSelfManaged }">
    <!-- 诊断面板：manifest 缺失或类型不是 component 时给出明确说明，而不是白屏 -->
    <div v-if="!isComponentDisplay" class="host-panel">
      <div class="host-panel-title">显示端宿主诊断</div>
      <p class="host-panel-line">
        display.html 只承载 <code>type: "component"</code> 的显示端。当前 displayId：
        <code>{{ displayId || '(空)' }}</code>
        <template v-if="manifest">（{{ displayName }}），注册表中的 type 为 <code>{{ manifest.type }}</code></template>
        <template v-else>，注册表里没有找到该显示端的 manifest</template>。
      </p>
      <p class="host-panel-hint">{{ typeHint }}</p>
      <p class="host-panel-hint">
        可用 component 显示端：{{ componentIds.length ? componentIds.join('、') : '（无）' }}
      </p>
    </div>

    <!-- 错误边界：组件加载失败或运行报错时给出错误文本 + 重试 -->
    <div v-else-if="errorText" class="host-panel host-panel-error">
      <div class="host-panel-title">显示端组件出错</div>
      <p class="host-panel-line">显示端 <code>{{ displayId }}</code>（{{ displayName }}）无法正常渲染。</p>
      <pre class="host-panel-error-text">{{ errorText }}</pre>
      <button type="button" class="host-retry" @click="retry">重试</button>
    </div>

    <!-- selfManaged：组件自行处理 SYNC/快捷键/缩放，宿主只负责全屏挂载 -->
    <div v-else-if="isSelfManaged" class="host-self">
      <component :is="asyncComponent" :key="renderKey" :app-data="appData" :rt-state="rtState" />
    </div>

    <!-- 舞台：内容固定尺寸，按窗口等比缩放并居中 -->
    <div v-else class="host-viewport">
      <div class="host-stage" :style="stageStyle">
        <!-- 约定：只向显示端组件传 appData / rtState / displaySettings（类型见 registry README） -->
        <component :is="asyncComponent" :key="renderKey" :app-data="appData" :rt-state="rtState" :display-settings="syncSettings" />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onBeforeUnmount,
  onErrorCaptured,
  onMounted,
  ref,
  shallowRef,
  watch,
  type Component
} from 'vue'
import { createDisplaySdk } from '../utils/displaySdk.js'
import { setupWindowThemeSync } from '../../displays/shared/windowSettingsSync.js'
import { pinia } from '../stores/index'
import { useDisplayRegistryStore } from '../stores/displayRegistry'
import { loadComponent } from './registry'
import type { DisplayManifest, LineData, RtState } from '../types/domain'

// 显示端内容的设计尺寸（与 display-1/2/3 的舞台一致）
const STAGE_WIDTH = 1900
const STAGE_HEIGHT = 600

const props = withDefaults(
  defineProps<{
    displayId?: string
  }>(),
  {
    displayId: ''
  }
)

// 注册表 store：definitions 基于 registry 模块加载期已合并好的内置 + 用户项。
// 这里不调用 refresh()，保持初始化时序不变（用户 listSync 已在 registry 模块加载时合并过一次）。
const registryStore = useDisplayRegistryStore(pinia)

const manifest = computed<DisplayManifest | null>(() =>
  props.displayId ? registryStore.getDefinition(props.displayId) : null
)
const isComponentDisplay = computed(() => !!manifest.value && manifest.value.type === 'component')
// selfManaged：组件自己处理 SYNC/快捷键/缩放（display-1 迁移期使用）
const isSelfManaged = computed(() => !!(manifest.value && manifest.value.selfManaged === true))
// 舞台尺寸以 manifest 的 defaultSize 为准，缺省时用 1900×600
const stageWidth = computed(() => {
  const width = Number(manifest.value && manifest.value.defaultSize && manifest.value.defaultSize.width)
  return Number.isFinite(width) && width >= 100 ? width : STAGE_WIDTH
})
const stageHeight = computed(() => {
  const height = Number(manifest.value && manifest.value.defaultSize && manifest.value.defaultSize.height)
  return Number.isFinite(height) && height >= 100 ? height : STAGE_HEIGHT
})
const displayName = computed(() => {
  if (!manifest.value) return props.displayId || '未知显示端'
  return manifest.value.name || manifest.value.nameKey || props.displayId
})
const componentIds = computed(() =>
  registryStore
    .list()
    .filter((def) => def.type === 'component')
    .map((def) => def.id)
)

const typeHint = computed(() => {
  const def = manifest.value
  if (!def) {
    return '请检查 URL 中的 displayId 是否正确，以及 displays/display-registry.json 是否已生成。'
  }
  if (def.type === 'legacy') {
    return `这是 legacy 显示端，由独立 HTML 页面承载：${def.entry || '(未配置 entry)'}。请直接打开该页面，不要使用 display.html。`
  }
  if (def.type === 'url') {
    return `这是 url 显示端，请直接打开外部地址：${def.url || '(未配置 url)'}。`
  }
  return `当前 type 为 "${def.type || '(空)'}"，不会被 display.html 承载。`
})

// 显示数据：由主窗口通过 SYNC 消息推送
const appData = ref<LineData | null>(null)
// rtState 在 RtState 基础上扩展 page：
//   page = 主窗口下发的“页面指令”（如 'route' 表示出站音频结束 → 切线路全图），
//   空字符串表示无指令 / 指令已清除。
type DisplayRtState = RtState & { page?: string }
const rtState = ref<DisplayRtState>({ idx: 0, state: 0, page: '' })
// 主窗口 SYNC 里携带的显示端设置（用于显示器4 的音频开关 + 时长等）
const syncSettings = ref<Record<string, unknown> | null>(null)

const scale = ref(1)

// 固定尺寸舞台 + 居中缩放：等价于 transform: scale(min(innerWidth/宽, innerHeight/高))
const stageStyle = computed(() => ({
  width: `${stageWidth.value}px`,
  height: `${stageHeight.value}px`,
  transform: `scale(${scale.value})`
}))

function updateScale(): void {
  const width = window.innerWidth || document.documentElement.clientWidth || stageWidth.value
  const height = window.innerHeight || document.documentElement.clientHeight || stageHeight.value
  const next = Math.min(width / stageWidth.value, height / stageHeight.value)
  scale.value = Number.isFinite(next) && next > 0 ? next : 1
}

// 组件加载失败时的占位组件：让 async 包装组件自身不抛错，错误统一由 errorText 面板呈现
const FailedComponent: Component = { name: 'DisplayComponentLoadFailed', render: () => null }

const asyncComponent = shallowRef<Component | null>(null)
const errorText = ref('')
const renderKey = ref(0)

function formatError(err: unknown): string {
  if (!err) return '未知错误'
  if (typeof err === 'string') return err
  const message = (err as { message?: string }).message
  return message || String(err)
}

function buildAsyncComponent(def: DisplayManifest): Component {
  return defineAsyncComponent({
    // delay: 0 —— 加载期间保持舞台深色背景即可，不额外闪 loading
    delay: 0,
    timeout: 20000,
    loader: async () => {
      try {
        const mod = await loadComponent(def)
        const component = mod && (mod.default || (mod as unknown as Component))
        if (!component) {
          throw new Error(`显示端 "${def.id}" 的组件模块没有默认导出`)
        }
        return component
      } catch (err) {
        console.error(`[display-host] 显示端 ${def.id} 组件加载失败:`, err)
        errorText.value = formatError(err)
        return FailedComponent
      }
    },
    onError: (err) => {
      console.error(`[display-host] 显示端 ${def.id} 异步组件加载异常:`, err)
      errorText.value = formatError(err)
    }
  })
}

function prepareComponent(): void {
  const def = manifest.value
  if (!def || def.type !== 'component') {
    asyncComponent.value = null
    return
  }
  asyncComponent.value = buildAsyncComponent(def)
}

function retry(): void {
  errorText.value = ''
  renderKey.value += 1
  prepareComponent()
}

// 首帧前就创建 async 组件，挂载后立即开始加载
prepareComponent()

watch(
  () => props.displayId,
  () => {
    errorText.value = ''
    renderKey.value += 1
    prepareComponent()
  }
)

// 显示端尺寸来自 manifest，切换后重新计算缩放
watch([stageWidth, stageHeight], () => {
  updateScale()
})

// 捕获子组件（显示端）的渲染/生命周期错误
onErrorCaptured((err, _instance, info) => {
  console.error('[display-host] 显示端组件运行错误:', err, '来源:', info)
  errorText.value = formatError(err)
  return false
})

// 主窗口通过 SYNC 消息推送的数据；字段类型与 displays/shared/registry/README.md 一致
interface DisplaySyncMessage {
  t?: string
  d?: unknown
  r?: { idx?: unknown; state?: unknown; page?: unknown; page2?: unknown; page4?: unknown }
  settings?: unknown
}

// createDisplaySdk 是 JS 模块，这里只声明宿主实际用到的能力（close/dispose 二选一）
interface DisplaySdkLike {
  post: (msg: Record<string, unknown>) => boolean
  request?: () => boolean
  onMessage: (fn: (msg: DisplaySyncMessage | null | undefined) => void) => () => void
  installKeyboardHandler?: () => () => void
  close?: () => void
  dispose?: () => void
}

let sdk: DisplaySdkLike | null = null
let offMessage: (() => void) | null = null
let offKeyboard: (() => void) | null = null
let offTheme: (() => void) | null = null

// 只处理 SYNC；REC_START / REC_STOP 由主窗口管理，显示端不响应
function handleMessage(msg: DisplaySyncMessage | null | undefined): void {
  if (!msg || msg.t !== 'SYNC') return
  appData.value = msg.d && typeof msg.d === 'object' ? (msg.d as LineData) : null
  if (msg.settings && typeof msg.settings === 'object') {
    syncSettings.value = msg.settings as Record<string, unknown>
  }
  if (msg.r && typeof msg.r === 'object') {
    // page 指令：优先取显示器4 专属字段 r.page4，其次兼容通用 r.page。
    // 主窗口每次 SYNC 都会带上这两个字段（无指令时为空串），因此空串表示“清除指令”，
    // 组件据此回到按 state/时长 的默认页；缺失则保留上一次的指令（兼容旧版主程序）。
    const rawPage = msg.r.page4 !== undefined ? msg.r.page4 : msg.r.page
    const nextPage = typeof rawPage === 'string' ? rawPage : ''
    rtState.value = {
      idx: typeof msg.r.idx === 'number' ? msg.r.idx : -1,
      state: typeof msg.r.state === 'number' ? msg.r.state : 0,
      page: nextPage
    }
  }
}

onMounted(() => {
  updateScale()
  window.addEventListener('resize', updateScale)

  // 主题跟随主窗口设置（localStorage + 系统主题），失败不影响显示端
  try {
    offTheme = setupWindowThemeSync()
  } catch (err) {
    console.warn('[display-host] 主题同步初始化失败:', err)
  }

  // 复用现有显示端 SDK：BroadcastChannel / WebSocket / postMessage
  // selfManaged 组件（如 display-1）自带 BroadcastChannel 与键盘处理，宿主不能再装一套，
  // 否则快捷键会被转发两次。
  if (isSelfManaged.value) {
    console.log('[display-host] selfManaged 显示端：SYNC/快捷键/缩放由组件自行处理')
  } else {
    try {
      sdk = createDisplaySdk()
      offMessage = sdk.onMessage(handleMessage)
      if (typeof sdk.request === 'function') {
        sdk.request()
      } else {
        sdk.post({ t: 'REQ' })
      }
      if (typeof sdk.installKeyboardHandler === 'function') {
        offKeyboard = sdk.installKeyboardHandler()
      }
    } catch (err) {
      console.error('[display-host] 显示端 SDK 初始化失败:', err)
    }
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateScale)

  if (typeof offTheme === 'function') {
    try {
      offTheme()
    } catch (err) {
      console.warn('[display-host] 移除主题同步失败:', err)
    }
    offTheme = null
  }

  if (typeof offKeyboard === 'function') {
    try {
      offKeyboard()
    } catch (err) {
      console.warn('[display-host] 移除键盘处理器失败:', err)
    }
    offKeyboard = null
  }

  if (typeof offMessage === 'function') {
    try {
      offMessage()
    } catch (err) {
      console.warn('[display-host] 移除消息监听失败:', err)
    }
    offMessage = null
  }

  if (sdk) {
    try {
      if (typeof sdk.close === 'function') sdk.close()
      else if (typeof sdk.dispose === 'function') sdk.dispose()
    } catch (err) {
      console.warn('[display-host] 关闭显示端 SDK 失败:', err)
    }
    sdk = null
  }
})
</script>

<style scoped>
.display-host {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #090d12;
  color: #e8eef7;
  font-family: "Microsoft YaHei", "SimHei", Arial, sans-serif;
}

/* selfManaged 显示端自己控制背景，宿主保持透明（Mica/桌面透出） */
.display-host-self {
  background: transparent;
}

.host-viewport {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

/* selfManaged：组件铺满整个窗口，自己负责缩放 */
.host-self {
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.host-stage {
  position: relative;
  flex: 0 0 auto;
  transform-origin: center center;
  overflow: hidden;
}

/* 诊断 / 错误面板 */
.host-panel {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 64px 72px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 18px;
  background: #090d12;
}

.host-panel-title {
  font-size: 34px;
  font-weight: 700;
  color: #ffcc80;
}

.host-panel-line {
  font-size: 22px;
  line-height: 1.7;
  color: #d7e3f1;
}

.host-panel-line code {
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.08);
  color: #8fd3ff;
  font-family: Consolas, "Courier New", monospace;
  font-size: 0.92em;
}

.host-panel-hint {
  font-size: 18px;
  line-height: 1.7;
  color: #8ba0b6;
}

.host-panel-error .host-panel-title {
  color: #ff9c9c;
}

.host-panel-error-text {
  max-height: 320px;
  margin: 0;
  padding: 18px 20px;
  overflow: auto;
  border-radius: 8px;
  border: 1px solid rgba(255, 156, 156, 0.35);
  background: rgba(255, 60, 60, 0.08);
  color: #ffd7d7;
  font-family: Consolas, "Courier New", monospace;
  font-size: 16px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}

.host-retry {
  align-self: flex-start;
  padding: 10px 28px;
  border: 1px solid rgba(143, 211, 255, 0.6);
  border-radius: 6px;
  background: rgba(143, 211, 255, 0.12);
  color: #8fd3ff;
  font-size: 18px;
  cursor: pointer;
}

.host-retry:hover {
  background: rgba(143, 211, 255, 0.22);
}
</style>
