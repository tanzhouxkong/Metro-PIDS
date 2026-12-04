<template>
  <component :is="screenComponent" :vm="vm" />
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import NextStationScreen from './NextStationScreen.vue'
import ArrivalScreen from './ArrivalScreen.vue'
import RouteOverviewScreen from './RouteOverviewScreen.vue'
import { resolveUi1Screen } from './ui1Data.js'

const props = defineProps({
  vm: { type: Object, required: true },
  /** 手动指定屏幕（next/arrival/overview，来自 URL ?screen= 或键盘 0）；空字符串时按 vm.state 自动切换 */
  screenOverride: { type: String, default: '' },
  /**
   * 主窗口下发的页面指令（放在 SYNC 的 r.page4 里）：
   *   'route' → 出站音频播完，立即切「线路全图」；'' → 无指令 / 指令已清除。
   */
  page: { type: String, default: '' },
  /** display4AudioSwitch：开启时忽略两个时长，页面只由音频结束指令驱动 */
  audioSwitch: { type: Boolean, default: false },
  /** state === 1（下一站页）显示时长，毫秒 */
  nextStationDuration: { type: Number, default: 10000 },
  /** state === 0（停靠站页）显示时长，毫秒 */
  arrivalDuration: { type: Number, default: 10000 }
})

const OVERVIEW = 'overview'

// 音频结束指令 override（'overview' 表示切线路全图）
const audioPage = ref('')
// 计时到期 override（'overview' 表示切线路全图）
const timerPage = ref('')
// 计时器句柄
let timerId = null

const rtState = computed(() => {
  const n = Number(props.vm && props.vm.state)
  return Number.isFinite(n) ? n : 0
})

const rtIdx = computed(() => {
  const n = Number(props.vm && props.vm.currentIndex)
  return Number.isFinite(n) ? n : -1
})

// 手动 override（URL ?screen= 或键盘 0）优先级最高
const manualScreen = computed(() => {
  const raw = String(props.screenOverride || '')
  return raw === 'next' || raw === 'arrival' || raw === 'overview' ? raw : ''
})

const screenComponent = computed(() => {
  const mode = resolveUi1Screen(
    { state: rtState.value },
    manualScreen.value || audioPage.value || timerPage.value
  )
  if (mode === 'arrival') return ArrivalScreen
  if (mode === 'overview') return RouteOverviewScreen
  return NextStationScreen
})

function clearTimer() {
  if (timerId !== null) {
    clearTimeout(timerId)
    timerId = null
  }
}

/**
 * 按当前 state 安排「到时切线路全图」的计时。
 * 与开关严格互斥：
 *   - audioSwitch 开启：完全不读时长、不启动计时（页面由音频结束指令驱动）；
 *   - audioSwitch 关闭：state=0 用 arrivalDuration，state=1 用 nextStationDuration。
 */
function scheduleTimer() {
  clearTimer()
  timerPage.value = ''
  if (props.audioSwitch) return
  if (manualScreen.value) return // 手动 override 期间不启动计时
  const state = rtState.value
  let duration = 0
  if (state === 0) duration = Number(props.arrivalDuration)
  else if (state === 1) duration = Number(props.nextStationDuration)
  else return // state=2（线路全图）等无需计时
  if (!Number.isFinite(duration) || duration <= 0) return
  timerId = setTimeout(() => {
    timerId = null
    timerPage.value = OVERVIEW
  }, duration)
}

// 状态变化（idx / state）：清除“音频 / 计时 override”，回到按状态的默认页，并重新计时
watch(
  [rtState, rtIdx],
  () => {
    audioPage.value = ''
    timerPage.value = ''
    clearTimer()
    scheduleTimer()
  },
  { immediate: true }
)

// 音频结束指令：'route' → 立即切线路全图（并取消尚未到期的计时）
// immediate：显示端窗口在“指令仍然有效”时重新打开，也要能直接落到线路全图
watch(
  () => props.page,
  (raw) => {
    const next = String(raw || '')
    // 主程序下发的指令值可能是 'route'（旧协议）或 'overview'，两者都表示线路全图
    if (next === OVERVIEW || next === 'route') {
      clearTimer()
      timerPage.value = ''
      audioPage.value = OVERVIEW
    } else {
      audioPage.value = ''
    }
  },
  { immediate: true }
)

// 开关切换：开启 → 忽略并清除计时；关闭 → 恢复按时长计时
watch(
  () => props.audioSwitch,
  (on) => {
    if (on) {
      clearTimer()
      timerPage.value = ''
    } else {
      audioPage.value = ''
      scheduleTimer()
    }
  }
)

// 时长变化（设置面板实时修改）：仅开关关闭时立即生效
watch(
  [() => props.nextStationDuration, () => props.arrivalDuration],
  () => scheduleTimer()
)

// 手动 override 变化：手动接管时停掉计时，退出手动后恢复计时
watch(manualScreen, (manual) => {
  if (manual) {
    clearTimer()
    timerPage.value = ''
  } else {
    scheduleTimer()
  }
})

onBeforeUnmount(clearTimer)
</script>
