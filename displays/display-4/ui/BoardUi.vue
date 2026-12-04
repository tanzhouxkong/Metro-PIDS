<template>
  <div class="d4-board">
    <header class="d4-board-top">
      <span class="d4-line-chip" :style="{ background: vm.themeColor, color: vm.themeTextColor }">{{ vm.lineName }}</span>
      <span class="d4-direction">开往 {{ terminalName }}</span>
      <span class="d4-clock">{{ vm.clock }}</span>
    </header>

    <main class="d4-board-main">
      <NextStationPanel
        class="d4-board-hero"
        variant="hero"
        :cn="nextName"
        :en="nextEn"
        label-cn="下一站"
        label-en="Next Station"
        :theme-color="vm.themeColor"
      />
      <div class="d4-board-side">
        <div class="d4-side-item">
          <span class="d4-side-label">当前站</span>
          <span class="d4-side-value">{{ currentName }}</span>
        </div>
        <div class="d4-side-item">
          <span class="d4-side-label">开门方向</span>
          <span class="d4-side-value" :style="{ color: vm.themeColor }">{{ doorText }}</span>
        </div>
        <div class="d4-side-item">
          <span class="d4-side-label">终点站</span>
          <span class="d4-side-value d4-side-value--small">{{ terminalName }}</span>
        </div>
      </div>
    </main>

    <footer class="d4-board-timeline">
      <StationTimeline
        :stations="vm.stations"
        :current-index="vm.currentIndex"
        :next-index="vm.nextIndex"
        :theme-color="vm.themeColor"
        :direction="vm.dirType"
        dense
        :show-en="false"
        :max-chips="2"
      />
    </footer>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import NextStationPanel from '../../shared/components/NextStationPanel.vue'
import StationTimeline from '../../shared/components/StationTimeline.vue'

const props = defineProps({
  vm: { type: Object, required: true }
})

const nextName = computed(() => (props.vm.next ? props.vm.next.name : '--'))
const nextEn = computed(() => (props.vm.next ? props.vm.next.en : ''))
const currentName = computed(() => (props.vm.current ? props.vm.current.name : '--'))
const terminalName = computed(() => (props.vm.terminal ? props.vm.terminal.name : '--'))
const doorText = computed(() => {
  const door = props.vm.current && props.vm.current.door
  if (door === 'left') return '左侧开门'
  if (door === 'right') return '右侧开门'
  if (door === 'both') return '双侧开门'
  return '本侧开门'
})
</script>

<style scoped>
.d4-board {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px 24px 12px;
  box-sizing: border-box;
}

.d4-board-top {
  display: flex;
  align-items: center;
  gap: 16px;
}

.d4-line-chip {
  padding: 4px 14px;
  border-radius: 8px;
  color: #fff;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: 1px;
}

.d4-direction {
  font-size: 18px;
  font-weight: 700;
  color: #4b5563;
}

.d4-clock {
  margin-left: auto;
  font-size: 26px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: #111827;
}

.d4-board-main {
  display: flex;
  gap: 18px;
  align-items: stretch;
}

.d4-board-hero {
  flex: 1;
}

.d4-board-side {
  width: 300px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 14px;
  padding: 16px 20px;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.08);
}

.d4-side-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.d4-side-label {
  font-size: 13px;
  color: #8a94a2;
  font-weight: 700;
  letter-spacing: 2px;
}

.d4-side-value {
  font-size: 22px;
  font-weight: 800;
  color: #111827;
}

.d4-side-value--small {
  font-size: 18px;
}

.d4-board-timeline {
  flex: 1;
  min-height: 0;
  padding: 8px 4px 0;
}
</style>
