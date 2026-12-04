<template>
  <div
    class="mpids-timeline"
    :class="{ 'mpids-timeline--dense': dense }"
    :style="{ '--tl-theme': themeColor }"
  >
    <div
      v-for="(station, index) in stations"
      :key="station.key"
      class="mpids-timeline-station"
      :class="stationClass(index)"
    >
      <div v-if="showTransfers" class="mpids-timeline-chips">
        <TransferChips :station="station" :max="maxChips" :size="dense ? 'sm' : 'md'" />
      </div>
      <div class="mpids-timeline-dotrow">
        <span class="mpids-timeline-line" :class="{ active: isSegmentActive(index) }" aria-hidden="true"></span>
        <span class="mpids-timeline-dot" aria-hidden="true"></span>
      </div>
      <div class="mpids-timeline-labels">
        <span v-if="showEn && station.en" class="mpids-timeline-en">{{ station.en }}</span>
        <span class="mpids-timeline-cn">{{ station.name }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import TransferChips from './TransferChips.vue'

const props = defineProps({
  /** 规范化站点列表（resolveStations 的返回值） */
  stations: { type: Array, default: () => [] },
  currentIndex: { type: Number, default: -1 },
  nextIndex: { type: Number, default: -1 },
  themeColor: { type: String, default: '#00b894' },
  /** up（正向）/ down（反向）：决定已过站高亮方向 */
  direction: { type: String, default: 'up' },
  showEn: { type: Boolean, default: true },
  showTransfers: { type: Boolean, default: true },
  dense: { type: Boolean, default: false },
  maxChips: { type: Number, default: 1 }
})

const down = computed(() => /down|inner/i.test(String(props.direction || 'up')))

function stationClass(index) {
  return {
    'is-passed': down.value ? index > props.currentIndex : index < props.currentIndex,
    'is-current': index === props.currentIndex,
    'is-next': index === props.nextIndex,
    'has-transfer': Array.isArray(props.stations[index]?.xfer) && props.stations[index].xfer.length > 0
  }
}

function isSegmentActive(index) {
  if (props.currentIndex < 0) return false
  return down.value ? index >= props.currentIndex : index <= props.currentIndex
}
</script>

<style scoped>
.mpids-timeline {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: stretch;
  container-type: inline-size;
  user-select: none;
}

.mpids-timeline-station {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  position: relative;
}

.mpids-timeline-chips {
  height: clamp(26px, 3.3cqw, 46px);
  width: 100%;
  max-width: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  position: relative;
  z-index: 3;
  overflow: visible;
}

/* TransferChips 在时间线里要占满一格（chip 内部用 max-width 省略），
   在其它布局（如分屏列表）里则按内容宽度排列 */
.mpids-timeline-chips :deep(.mpids-chips) {
  width: 100%;
  max-width: 100%;
}

.mpids-timeline-dotrow {
  position: relative;
  width: 100%;
  height: clamp(18px, 1.9cqw, 30px);
  display: flex;
  align-items: center;
  justify-content: center;
}

.mpids-timeline-line {
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  height: clamp(4px, 0.55cqw, 9px);
  transform: translateY(-50%);
  background: #d5d9df;
  z-index: 0;
}

.mpids-timeline-line.active {
  background: var(--tl-theme);
}

.mpids-timeline-dot {
  position: relative;
  z-index: 2;
  width: clamp(10px, 0.98cqw, 20px);
  height: clamp(10px, 0.98cqw, 20px);
  border-radius: 50%;
  background: #fff;
  border: clamp(2px, 0.22cqw, 5px) solid var(--tl-theme);
  box-shadow: 0 0 0 clamp(1px, 0.12cqw, 3px) #fff;
}

.mpids-timeline-labels {
  flex: 1;
  display: flex;
  align-items: flex-start;
  gap: clamp(1px, 0.18cqw, 3px);
  padding-top: clamp(4px, 0.5cqw, 10px);
  min-height: 0;
}

.mpids-timeline-cn,
.mpids-timeline-en {
  writing-mode: vertical-rl;
  white-space: nowrap;
  line-height: 1.05;
}

.mpids-timeline-cn {
  font-size: clamp(9px, 1.02cqw, 21px);
  font-weight: 700;
  color: #2f3542;
  letter-spacing: clamp(0px, 0.1cqw, 2px);
}

.mpids-timeline-en {
  font-size: clamp(7px, 0.55cqw, 11px);
  font-weight: 600;
  color: #8a94a2;
  text-orientation: sideways;
}

/* 已过站：灰度 */
.mpids-timeline-station.is-passed .mpids-timeline-dot {
  border-color: #c9ced6;
  background: #fff;
}
.mpids-timeline-station.is-passed .mpids-timeline-cn {
  color: #9aa3af;
  font-weight: 600;
}
.mpids-timeline-station.is-passed .mpids-timeline-en {
  color: #c3c9d1;
}

/* 换乘站：站名红色（显示器1 的规则）；当前站/下一站优先用自身高亮色 */
.mpids-timeline-station.has-transfer:not(.is-passed):not(.is-current):not(.is-next) .mpids-timeline-cn {
  color: #c4001a;
}

/* 当前站 */
.mpids-timeline-station.is-current .mpids-timeline-dot {
  background: var(--tl-theme);
  border-color: #fff;
  box-shadow: 0 0 0 clamp(1px, 0.16cqw, 3px) var(--tl-theme);
}
.mpids-timeline-station.is-current .mpids-timeline-cn {
  color: #111;
  font-weight: 900;
}

/* 下一站：呼吸圈 + 主题色 */
.mpids-timeline-station.is-next .mpids-timeline-dot {
  background: #fff;
  border-color: var(--tl-theme);
  animation: mpids-timeline-pulse 1.15s ease-in-out infinite;
}
.mpids-timeline-station.is-next .mpids-timeline-cn {
  color: var(--tl-theme);
  font-weight: 900;
}
.mpids-timeline-station.is-next .mpids-timeline-en {
  color: var(--tl-theme);
}

@keyframes mpids-timeline-pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.28); }
}

/* 紧凑模式 */
.mpids-timeline--dense .mpids-timeline-chips {
  height: clamp(20px, 2.4cqw, 34px);
}
.mpids-timeline--dense .mpids-timeline-cn {
  font-size: clamp(8px, 0.72cqw, 14px);
  letter-spacing: 0;
}
.mpids-timeline--dense .mpids-timeline-en {
  display: none;
}
</style>
