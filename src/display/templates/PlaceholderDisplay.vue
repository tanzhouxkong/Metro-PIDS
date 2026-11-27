<template>
  <!-- 模板显示端：用于验证 display.html → DisplayHost → 子组件的加载与 SYNC 通信链路。
       正式显示端请复制本文件到 displays/<id>/DisplayWindow.vue 后重写界面。 -->
  <div
    style="width: 100%; height: 100%; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; padding: 48px 64px; background: radial-gradient(circle at 18% 0%, #16202c 0%, #090d12 62%); color: #e8eef7; font-family: 'Microsoft YaHei', 'SimHei', Arial, sans-serif; -webkit-user-select: none; user-select: none; overflow: hidden;"
  >
    <!-- 顶部：显示端名称 + 线路信息 -->
    <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 32px;">
      <div style="display: flex; flex-direction: column; gap: 10px;">
        <div style="font-size: 18px; letter-spacing: 6px; color: #6f8296;">METRO PIDS · COMPONENT DISPLAY</div>
        <div style="font-size: 44px; font-weight: 700; line-height: 1.2; color: #ffffff;">{{ displayName }}</div>
      </div>
      <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 8px;">
        <div style="font-size: 26px; font-weight: 600; color: #9fb3c8;">{{ lineName }}</div>
        <div style="font-size: 16px; color: #63788d;">{{ displayIdText }} · {{ runtimeStateText }}</div>
      </div>
    </div>

    <!-- 中部：当前站 / 下一站 -->
    <div style="display: flex; gap: 32px; align-items: stretch;">
      <section
        style="flex: 1; box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; padding: 28px 36px; border-radius: 18px; border: 1px solid rgba(143, 211, 255, 0.22); background: linear-gradient(180deg, rgba(30, 44, 58, 0.85) 0%, rgba(14, 21, 28, 0.9) 100%); box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);"
      >
        <div style="font-size: 18px; letter-spacing: 4px; color: #7f93a8;">当前站 · CURRENT</div>
        <div style="font-size: 56px; font-weight: 700; line-height: 1.15; color: #ffffff;">{{ currentStationName }}</div>
        <div style="font-size: 22px; color: #8ba0b6;">{{ currentStationEn }}</div>
      </section>

      <section
        style="flex: 1; box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; padding: 28px 36px; border-radius: 18px; border: 1px solid rgba(255, 204, 128, 0.28); background: linear-gradient(180deg, rgba(46, 39, 24, 0.85) 0%, rgba(18, 16, 12, 0.92) 100%); box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);"
      >
        <div style="font-size: 18px; letter-spacing: 4px; color: #b99b6b;">下一站 · NEXT</div>
        <div style="font-size: 56px; font-weight: 700; line-height: 1.15; color: #ffcc80;">{{ nextStationName }}</div>
        <div style="font-size: 22px; color: #a68d6b;">{{ nextStationEn }}</div>
      </section>
    </div>

    <!-- 底部：模板提示 + 数据状态 -->
    <div style="display: flex; align-items: center; justify-content: space-between; gap: 32px; font-size: 17px; color: #6f8296;">
      <div>
        这是模板，请替换
        <span style="padding: 2px 8px; border-radius: 4px; background: rgba(255, 255, 255, 0.08); color: #8fd3ff; font-family: Consolas, 'Courier New', monospace;">displays/{{ displayIdText }}/DisplayWindow.vue</span>
      </div>
      <div>{{ dataStatusText }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { getDefinition, listDefinitions } from '../registry'
import type { LineData, RtState } from '../../types/domain'

// 与 DisplayHost 的约定：只接收 appData 和 rtState
const props = withDefaults(
  defineProps<{
    appData?: LineData | null
    rtState?: RtState
  }>(),
  {
    appData: null,
    rtState: () => ({ idx: 0, state: 0 })
  }
)

// 模板自身从 URL 取 displayId（与 display.html?displayId=xxx 一致），
// 取不到时回退注册表里第一个 component 显示端
const resolvedId = (() => {
  try {
    // 浏览器 / Electron 渲染进程里读取 ?displayId=xxx；SSR 等无 window 场景直接跳过
    if (typeof window !== 'undefined' && window.location) {
      const fromQuery = new URLSearchParams(window.location.search).get('displayId')
      if (fromQuery && fromQuery.trim()) return fromQuery.trim()
    }
  } catch (err) {
    console.warn('[placeholder-display] 解析 displayId 失败:', err)
  }
  const first = listDefinitions().find((def) => def.type === 'component')
  return first ? first.id : ''
})()

const definition = computed(() => (resolvedId ? getDefinition(resolvedId) : null))
const displayIdText = computed(() => resolvedId || '<id>')
const displayName = computed(() => {
  const def = definition.value
  return (def && def.name) || resolvedId || '未命名显示端'
})

// appData 为 null 时全部走兜底文案
const stations = computed(() => {
  const data = props.appData
  if (!data || !Array.isArray(data.stations)) return []
  return data.stations
})

const lineName = computed(() => {
  const meta = props.appData && props.appData.meta
  return (meta && meta.lineName) || '未加载线路'
})

const rtIdx = computed(() => {
  const raw = props.rtState && props.rtState.idx
  return typeof raw === 'number' ? raw : -1
})

const runtimeStateText = computed(() => {
  const state = props.rtState && props.rtState.state
  if (state === 0) return '到站'
  if (state === 1) return '出站'
  if (state === 2) return '结束'
  return '未知状态'
})

const currentStation = computed(() => (rtIdx.value >= 0 ? stations.value[rtIdx.value] || null : null))

// 简化版“下一站”：仅按索引 +1 取站。
// 正式显示端应使用 displays/shared/displayStationCalculator.js 计算（含方向、越行、终点折返等）
const nextStation = computed(() => {
  if (rtIdx.value < 0) return null
  return stations.value[rtIdx.value + 1] || null
})

const currentStationName = computed(() => (currentStation.value && currentStation.value.name) || '等待数据…')
const currentStationEn = computed(() => {
  const station = currentStation.value
  if (!station) return ''
  return station.en || station.nameEn || ''
})
const nextStationName = computed(() => {
  if (!stations.value.length) return '等待数据…'
  const next = nextStation.value
  return (next && next.name) || '终点站'
})
const nextStationEn = computed(() => {
  const next = nextStation.value
  if (!next) return stations.value.length ? 'Terminus' : ''
  return next.en || next.nameEn || ''
})

const dataStatusText = computed(() => {
  if (!props.appData) return '等待主窗口 SYNC 数据…'
  return `已同步 ${stations.value.length} 站 · 索引 ${rtIdx.value}`
})
</script>
