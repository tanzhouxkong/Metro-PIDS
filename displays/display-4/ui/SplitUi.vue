<template>
  <div class="d4-split">
    <section class="d4-split-left">
      <NextStationPanel
        variant="hero"
        :cn="nextName"
        :en="nextEn"
        label-cn="下一站"
        label-en="Next Station"
        :theme-color="vm.themeColor"
      />
      <div class="d4-split-meta">
        <div class="d4-meta-row"><span>当前站</span><b>{{ currentName }}</b></div>
        <div class="d4-meta-row"><span>终点站</span><b>{{ terminalName }}</b></div>
        <div class="d4-meta-row">
          <span>开门方向</span>
          <b :style="{ color: vm.themeColor }">{{ doorText }}</b>
        </div>
        <div class="d4-meta-clock">{{ vm.clock }}</div>
      </div>
    </section>

    <section class="d4-split-right">
      <header class="d4-split-head">
        <span class="d4-line-chip" :style="{ background: vm.themeColor, color: vm.themeTextColor }">{{ vm.lineName }}</span>
        <span class="d4-split-head-title">后续到站</span>
        <span class="d4-split-head-sub">Upcoming</span>
      </header>
      <ol class="d4-upcoming">
        <li
          v-for="station in upcoming"
          :key="station.key"
          class="d4-upcoming-item"
          :class="{
            'is-current': station.index === vm.currentIndex,
            'is-next': station.index === vm.nextIndex
          }"
        >
          <span class="d4-upcoming-no">{{ station.index + 1 }}</span>
          <div class="d4-upcoming-main">
            <div class="d4-upcoming-name">{{ station.name }}</div>
            <div v-if="station.en" class="d4-upcoming-en">{{ station.en }}</div>
          </div>
          <TransferChips :station="station" :max="2" size="sm" />
          <span v-if="station.index === vm.currentIndex" class="d4-upcoming-state">当前</span>
          <span v-else-if="station.index === vm.nextIndex" class="d4-upcoming-state d4-upcoming-state--next">下一站</span>
        </li>
      </ol>
      <div v-if="!upcoming.length" class="d4-upcoming-empty">等待线路数据…</div>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import NextStationPanel from '../../shared/components/NextStationPanel.vue'
import TransferChips from '../../shared/components/TransferChips.vue'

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

const upcoming = computed(() => {
  const stations = props.vm.stations || []
  const currentIndex = Number(props.vm.currentIndex)
  if (!stations.length || !Number.isFinite(currentIndex) || currentIndex < 0) return []
  const down = /down|inner/i.test(String(props.vm.dirType || 'up'))
  const limit = 10
  const list = []
  if (down) {
    for (let i = currentIndex; i >= 0 && list.length < limit; i -= 1) list.push(stations[i])
  } else {
    for (let i = currentIndex; i < stations.length && list.length < limit; i += 1) list.push(stations[i])
  }
  return list
})
</script>

<style scoped>
.d4-split {
  height: 100%;
  display: flex;
  gap: 18px;
  padding: 14px 24px 18px;
  box-sizing: border-box;
}

.d4-split-left {
  flex: 0 0 42%;
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.d4-split-meta {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
  padding: 18px 24px;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.08);
}

.d4-meta-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}

.d4-meta-row span {
  color: #8a94a2;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 2px;
}

.d4-meta-row b {
  font-size: 22px;
  color: #111827;
  font-weight: 800;
}

.d4-meta-clock {
  margin-top: 4px;
  font-size: 40px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  color: #111827;
  letter-spacing: 1px;
}

.d4-split-right {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  padding: 16px 20px;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.d4-split-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 10px;
  border-bottom: 1px solid #eef1f5;
}

.d4-line-chip {
  padding: 3px 12px;
  border-radius: 8px;
  color: #fff;
  font-size: 16px;
  font-weight: 800;
  letter-spacing: 1px;
}

.d4-split-head-title {
  font-size: 18px;
  font-weight: 800;
  color: #111827;
}

.d4-split-head-sub {
  font-size: 12px;
  font-weight: 700;
  color: #a3acb9;
  letter-spacing: 2px;
}

.d4-upcoming {
  list-style: none;
  margin: 6px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}

.d4-upcoming-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 7px 8px;
  border-radius: 10px;
  border-left: 4px solid transparent;
}

.d4-upcoming-item.is-current {
  background: #f1f5f9;
  border-left-color: #9aa3af;
}

.d4-upcoming-item.is-next {
  background: color-mix(in srgb, var(--d4-accent, #00b894) 10%, transparent);
}

.d4-upcoming-no {
  width: 30px;
  text-align: right;
  font-size: 14px;
  font-weight: 800;
  color: #b0b8c4;
  font-variant-numeric: tabular-nums;
}

.d4-upcoming-main {
  min-width: 0;
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.d4-upcoming-name {
  font-size: 20px;
  font-weight: 800;
  color: #111827;
  white-space: nowrap;
}

.d4-upcoming-en {
  font-size: 12px;
  font-weight: 600;
  color: #98a1ae;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.d4-upcoming-state {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 6px;
  background: #e5e9ef;
  color: #5b6470;
  font-size: 12px;
  font-weight: 800;
}

.d4-upcoming-state--next {
  background: var(--d4-accent, #00b894);
  color: #fff;
}

.d4-upcoming-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #98a1ae;
  font-size: 16px;
}
</style>
