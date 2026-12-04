<template>
  <div class="d4-shell" :class="{ 'd4-no-titlebar': isLinux }" :style="shellStyle">
    <DisplayTitleBar v-if="!isLinux" title="Metro PIDS" :subtitle="titleSub" />

    <div class="d4-accent-line" :style="{ background: themeColor }" aria-hidden="true"></div>

    <main class="d4-body">
      <component
        :is="currentUi"
        v-if="stations.length"
        :vm="vm"
        v-bind="ui === 'ui1' ? ui1Props : {}"
      />
      <div v-else class="d4-empty">
        <div class="d4-empty-title">等待线路数据…</div>
        <div class="d4-empty-sub">请先在主程序选择线路并打开该显示端</div>
      </div>
    </main>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import DisplayTitleBar from '../shared/components/DisplayTitleBar.vue'
import Ui1Root from './ui1/Ui1Root.vue'
import BoardUi from './ui/BoardUi.vue'
import RouteUi from './ui/RouteUi.vue'
import SplitUi from './ui/SplitUi.vue'
import {
  resolveCurrentNext,
  resolveLineName,
  resolveStations,
  resolveThemeColor
} from '../shared/components/displayData.js'
import { resolveUi1Extras, resolveUi1Formation, resolveUi1Line, resolveUi1Screen } from './ui1/ui1Data.js'
import { getContrastColor } from '../shared/runtime/color.js'

const UI_STORAGE_KEY = 'mpids_display4_ui'

const VARIANTS = [
  { id: 'ui1', key: '1', label: 'UI 1.0 · 深圳风格' },
  { id: 'board', key: '2', label: 'UI 2.0 · 到站看板' },
  { id: 'route', key: '3', label: 'UI 3.0 · 线路总览' },
  { id: 'split', key: '4', label: 'UI 4.0 · 左右分屏' }
]

const UI_COMPONENTS = {
  ui1: Ui1Root,
  board: BoardUi,
  route: RouteUi,
  split: SplitUi
}

// UI 1.0 内部有三屏（下一站/停靠站/线路全图）；空字符串表示按 rt.state 自动切换
const UI1_SCREENS = ['next', 'arrival', 'overview']

const props = defineProps({
  /** DisplayHost 注入的线路数据 */
  appData: { type: Object, default: null },
  /** DisplayHost 注入的实时状态 { idx, state, page } */
  rtState: { type: Object, default: null },
  /** DisplayHost 注入的显示端设置（SYNC 消息里的 settings，形如 { display: {...} }） */
  displaySettings: { type: Object, default: null }
})

const stations = computed(() => resolveStations(props.appData))
const themeColor = computed(() => resolveThemeColor(props.appData))
const themeTextColor = computed(() => getContrastColor(themeColor.value))
const lineName = computed(() => resolveLineName(props.appData))

// 显示窗口是「无边框 + titleBarOverlay」：Windows 原生按钮压在右上角，需要预留宽度。
// Linux 走系统边框（frame:true），不再渲染自定义任务栏，避免双层标题栏。
const platform = (typeof window !== 'undefined' && window.electronAPI && window.electronAPI.platform)
  ? String(window.electronAPI.platform)
  : ''
const isLinux = platform === 'linux'
const wcoInset = platform === 'win32' ? 150 : 0

const shellStyle = computed(() => ({
  '--d4-accent': themeColor.value,
  // 本显示端外壳固定浅色，任务栏文字固定深色，避免系统深色主题下浅字压浅底
  '--display-titlebar-text': '#2F3542',
  '--mpids-titlebar-inset-right': `${wcoInset}px`
}))

const clock = ref('--:--')
let clockTimer = null
function updateClock() {
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  clock.value = `${hh}:${mm}`
}

const ui = ref(resolveInitialUi())
const currentUi = shallowRef(UI_COMPONENTS[ui.value] || Ui1Root)
const ui1Screen = ref(resolveInitialUi1Screen())

// ===== 显示器4：音频结束驱动切页 + 时长（与 display4AudioSwitch 严格互斥）=====
const D4_DEFAULT_DURATION = 10000

// 兜底：直接读主程序写入的 settings（display.html 与主程序同源，localStorage 共享）
function readLocalDisplaySettings() {
  try {
    const raw = window.localStorage.getItem('pids_settings_v1')
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && parsed.display && typeof parsed.display === 'object'
      ? parsed.display
      : {}
  } catch (e) {
    return {}
  }
}

const d4DisplaySettings = computed(() => {
  const fromSync = props.displaySettings
  if (fromSync && typeof fromSync === 'object' && fromSync.display && typeof fromSync.display === 'object') {
    return fromSync.display
  }
  return readLocalDisplaySettings()
})

function normalizeDurationMs(value) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? n : D4_DEFAULT_DURATION
}

const d4Config = computed(() => {
  const src = d4DisplaySettings.value || {}
  return {
    // 线路没有音频时，音频联动不生效：自动回退到白屏时长
    audioSwitch: src.display4AudioSwitch === true && src.audioAvailable !== false,
    nextStationDuration: normalizeDurationMs(src.display4NextStationDuration),
    arrivalDuration: normalizeDurationMs(src.display4ArrivalDuration)
  }
})

// SYNC 的 r.page4（兼容 r.page）→ Ui1Root 的 page prop
const ui1Page = computed(() => {
  const raw = props.rtState && props.rtState.page
  return typeof raw === 'string' ? raw : ''
})

const ui1Props = computed(() => ({
  screenOverride: ui1Screen.value,
  page: ui1Page.value,
  audioSwitch: d4Config.value.audioSwitch,
  nextStationDuration: d4Config.value.nextStationDuration,
  arrivalDuration: d4Config.value.arrivalDuration
}))

const titleSub = computed(() => {
  const item = VARIANTS.find((v) => v.id === ui.value)
  return `Display 4 · ${item ? item.label : 'UI 1.0 · 深圳风格'}`
})

const vm = computed(() => {
  const list = stations.value
  const { currentIndex, nextIndex, down, dirType } = resolveCurrentNext(props.rtState, list, props.appData)
  const meta = props.appData && typeof props.appData.meta === 'object' && props.appData.meta ? props.appData.meta : {}
  // 终点站：短线/贯通时 startIdx/termIdx 都有效，按行车方向取对应端；缺省时按方向取首/尾
  const toIdx = (value) => {
    if (value === null || value === undefined || value === '') return NaN
    const num = Number(value)
    return Number.isInteger(num) ? num : NaN
  }
  const startIdx = toIdx(meta.startIdx)
  const termIdx = toIdx(meta.termIdx)
  const inRange = (idx) => Number.isInteger(idx) && idx >= 0 && idx < list.length
  let terminalIndex
  if (inRange(startIdx) && inRange(termIdx)) {
    terminalIndex = down ? startIdx : termIdx
  } else if (inRange(termIdx)) {
    terminalIndex = termIdx
  } else {
    terminalIndex = down ? 0 : list.length - 1
  }
  return {
    stations: list,
    currentIndex,
    nextIndex,
    down,
    dirType,
    current: list[currentIndex] || null,
    next: list[nextIndex] || null,
    terminal: list[terminalIndex] || null,
    themeColor: themeColor.value,
    themeTextColor: themeTextColor.value,
    lineName: lineName.value,
    line: resolveUi1Line(props.appData, list),
    extras: resolveUi1Extras(props.appData),
    formation: resolveUi1Formation(props.appData, list[currentIndex] || null),
    state: Number(props.rtState && props.rtState.state),
    clock: clock.value
  }
})

function isKnownVariant(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(UI_COMPONENTS, id)
}

function resolveInitialUi() {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('ui')
    if (isKnownVariant(fromQuery)) return fromQuery
  } catch (e) {
    // ignore
  }
  try {
    const saved = window.localStorage.getItem(UI_STORAGE_KEY)
    if (isKnownVariant(saved)) return saved
  } catch (e) {
    // ignore
  }
  return 'ui1'
}

function resolveInitialUi1Screen() {
  try {
    const fromQuery = new URLSearchParams(window.location.search).get('screen')
    if (UI1_SCREENS.includes(fromQuery)) return fromQuery
  } catch (e) {
    // ignore
  }
  return ''
}

function cycleUi1Screen() {
  // 从「当前实际屏幕」开始轮换：自动模式下第一次按 0 也会切到下一屏
  const current = resolveUi1Screen({ state: Number(props.rtState && props.rtState.state) }, ui1Screen.value)
  const index = UI1_SCREENS.indexOf(current)
  ui1Screen.value = UI1_SCREENS[(index + 1) % UI1_SCREENS.length]
}

function setUi(id) {
  if (!isKnownVariant(id) || id === ui.value) return
  ui.value = id
  currentUi.value = UI_COMPONENTS[id]
  try {
    window.localStorage.setItem(UI_STORAGE_KEY, id)
  } catch (e) {
    // ignore
  }
}

function isTypingTarget(target) {
  if (!target || typeof target !== 'object') return false
  const tag = String(target.tagName || '').toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable === true
}

function onKeydown(event) {
  if (!event || event.ctrlKey || event.metaKey || event.altKey) return
  if (isTypingTarget(event.target)) return
  // UI 1.0 三屏预览：0 依次切换下一站 / 停靠站 / 线路全图（不影响其它 UI）
  if (event.key === '0' && ui.value === 'ui1') {
    event.preventDefault()
    event.stopPropagation()
    cycleUi1Screen()
    return
  }
  const item = VARIANTS.find((v) => v.key === event.key)
  if (item) {
    event.preventDefault()
    // 捕获阶段拦截，避免 displaySdk 再把 1-4 转发给主程序触发其它快捷键
    event.stopPropagation()
    setUi(item.id)
  }
}

onMounted(() => {
  updateClock()
  clockTimer = window.setInterval(updateClock, 1000)
  window.addEventListener('keydown', onKeydown, true)
})

onBeforeUnmount(() => {
  if (clockTimer) {
    window.clearInterval(clockTimer)
    clockTimer = null
  }
  window.removeEventListener('keydown', onKeydown, true)
})
</script>

<style scoped>
.d4-shell {
  position: relative;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding-top: 35px;
  overflow: hidden;
  background: linear-gradient(180deg, #f7f9fc 0%, #e9eef5 100%);
  color: #111827;
  font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}

.d4-accent-line {
  position: absolute;
  top: 35px;
  left: 0;
  right: 0;
  height: 5px;
  z-index: 5;
}

/* Linux：窗口自带系统标题栏，隐藏自定义任务栏并让内容顶到窗口顶部 */
.d4-shell.d4-no-titlebar {
  padding-top: 0;
}
.d4-no-titlebar .d4-accent-line {
  top: 0;
}
.d4-no-titlebar .d4-body {
  top: 5px;
}

.d4-body {
  position: absolute;
  top: 40px;
  left: 0;
  right: 0;
  bottom: 0;
}

.d4-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: #6b7280;
}

.d4-empty-title {
  font-size: 30px;
  font-weight: 800;
}

.d4-empty-sub {
  font-size: 15px;
  color: #9aa3af;
}
</style>
