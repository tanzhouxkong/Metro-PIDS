<template>
  <div class="d4-route">
    <header class="d4-route-top">
      <span class="d4-line-chip" :style="{ background: vm.themeColor, color: vm.themeTextColor }">{{ vm.lineName }}</span>
      <div class="d4-route-next">
        <span class="d4-route-next-label">下一站</span>
        <span class="d4-route-next-cn">{{ nextName }}</span>
        <span class="d4-route-next-en">{{ nextEn }}</span>
      </div>
      <span class="d4-clock">{{ vm.clock }}</span>
    </header>

    <div class="d4-route-map">
      <StationTimeline
        :stations="vm.stations"
        :current-index="vm.currentIndex"
        :next-index="vm.nextIndex"
        :theme-color="vm.themeColor"
        :direction="vm.dirType"
        :show-en="true"
        :max-chips="2"
      />
    </div>

    <footer class="d4-route-foot">
      <span class="d4-foot-item">当前站 <b>{{ currentName }}</b></span>
      <span class="d4-foot-item">开往 <b>{{ terminalName }}</b></span>
      <span class="d4-foot-item d4-foot-item--accent" :style="{ color: vm.themeColor }">{{ doorText }}</span>
      <span class="d4-foot-item d4-foot-progress">{{ progressText }}</span>
    </footer>
  </div>
</template>

<script setup>
import { computed } from 'vue'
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
const progressText = computed(() => {
  const total = props.vm.stations.length
  if (!total || props.vm.currentIndex < 0) return ''
  return `第 ${props.vm.currentIndex + 1} / ${total} 站`
})
</script>

<style scoped>
.d4-route {
  height: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 24px 16px;
  box-sizing: border-box;
}

.d4-route-top {
  display: flex;
  align-items: center;
  gap: 18px;
}

.d4-line-chip {
  padding: 4px 14px;
  border-radius: 8px;
  color: #fff;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: 1px;
}

.d4-route-next {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
  flex: 1;
  overflow: hidden;
}

.d4-route-next-label {
  font-size: 15px;
  font-weight: 700;
  color: #6b7280;
  letter-spacing: 2px;
}

.d4-route-next-cn {
  font-size: 30px;
  font-weight: 900;
  color: #111827;
  white-space: nowrap;
}

.d4-route-next-en {
  font-size: 14px;
  font-weight: 700;
  color: #8a94a2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.d4-clock {
  margin-left: auto;
  font-size: 26px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: #111827;
}

.d4-route-map {
  flex: 1;
  min-height: 0;
  padding: 10px 10px 2px;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.d4-route-foot {
  display: flex;
  align-items: center;
  gap: 26px;
  font-size: 15px;
  color: #4b5563;
  font-weight: 600;
}

.d4-foot-item b {
  color: #111827;
  font-size: 17px;
}

.d4-foot-progress {
  margin-left: auto;
  color: #8a94a2;
  font-variant-numeric: tabular-nums;
}
</style>
