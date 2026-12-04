<template>
  <Ui1Frame :line="frameLine">
    <div class="arrival">
      <!-- ================= 左栏：可换乘 / 停靠站 ================= -->
      <section class="arr-left">
        <div class="arr-transfer-slot">
          <div v-if="transfers.length" class="arr-transfer">
            <div class="arr-transfer-title">
              <span class="arr-transfer-cn">{{ ui1Cn('transferTo') }}</span>
              <span class="arr-transfer-en">{{ ui1En('transferTo') }}</span>
            </div>
            <div class="arr-transfer-list">
              <div
                v-for="item in transferBadges"
                :key="item.key"
                class="arr-xfer"
                :class="{ 'is-suspended': item.suspended }"
                :style="{ background: item.color }"
                :title="item.label"
              >
                <span class="arr-xfer-no" :class="{ 'is-text': !item.numeric }">{{ item.big }}</span>
                <span v-if="item.top" class="arr-xfer-lines">
                  <span class="arr-xfer-line-cn">{{ item.top }}</span>
                  <span class="arr-xfer-line-en">{{ item.bottom }}</span>
                </span>
              </div>
              <div v-if="transferExtra > 0" class="arr-xfer-more">+{{ transferExtra }}</div>
            </div>
          </div>
        </div>

        <div class="arr-station">
          <div class="arr-station-label">
            <div class="arr-station-label-cn">{{ ui1Cn('thisStation') }}</div>
            <div class="arr-station-label-en">{{ ui1En('thisStation') }}</div>
          </div>
          <div class="arr-station-value">
            <div class="arr-station-name" :class="nameSizeClass">{{ currentName }}</div>
            <div v-if="currentEn" class="arr-station-en">{{ currentEn }}</div>
          </div>
        </div>
      </section>

      <!-- ================= 右栏：出口 / 开门 / 扶梯 / 编组 ================= -->
      <section class="arr-right">
        <div class="arr-top">
          <div class="arr-exit-label">{{ ui1Cn('exit') }}</div>

          <div class="arr-exit-col arr-exit-col--left">
            <div v-for="(item, i) in leftExits" :key="`l${i}`" class="arr-exit" :class="{ 'is-empty': !item }">
              <template v-if="item">
                <span class="arr-exit-badge" :style="{ background: item.color || UI1_COLORS.orange }">
                  <span class="arr-exit-code">{{ item.code }}</span>
                  <span class="arr-exit-kou">{{ ui1Cn('exitSuffix') }}</span>
                </span>
                <span class="arr-exit-fac">
                  <span v-for="(fac, fi) in facilitiesOf(item)" :key="fi" class="arr-fac">
                    <!-- 扶梯 -->
                    <svg v-if="fac === 'escalator'" class="arr-fac-svg" viewBox="0 0 26 26" aria-hidden="true">
                      <path class="arr-fac-band" d="M4 21 L12.5 14 H21" />
                      <path class="arr-fac-core" d="M4 21 L12.5 14 H21" />
                      <path d="M7.5 18.9 L9.5 16.9 M10.4 15.9 L12.4 13.9" />
                      <circle class="is-fill" cx="18.8" cy="4.2" r="1.9" />
                      <path d="M18.8 6.1 V10.4" />
                    </svg>
                    <!-- 电梯 -->
                    <svg v-else-if="fac === 'elevator'" class="arr-fac-svg" viewBox="0 0 26 26" aria-hidden="true">
                      <path d="M8 2.5 V9 M18 2.5 V9" />
                      <rect x="4.5" y="9" width="17" height="14" rx="2" />
                      <path d="M13 11.5 V20.5" />
                      <path d="M8.5 13 V17 M6.6 15.1 L8.5 17 L10.4 15.1" />
                      <path d="M17.5 19 V15 M15.6 16.9 L17.5 15 L19.4 16.9" />
                    </svg>
                    <!-- 楼梯 -->
                    <svg v-else class="arr-fac-svg" viewBox="0 0 26 26" aria-hidden="true">
                      <path d="M3 22.5 H8 V17.5 H13 V12.5 H18 V7.5 H23" />
                      <circle class="is-fill" cx="20.2" cy="3.1" r="1.9" />
                      <path d="M20.2 5 V6.6" />
                    </svg>
                  </span>
                </span>
                <span class="arr-exit-text" :title="item.text">{{ item.text }}</span>
              </template>
            </div>
          </div>

          <div class="arr-doors">
            <div class="arr-door-panels">
              <div v-for="(dir, i) in doorDirs" :key="i" class="arr-door">
                <span class="arr-door-win"></span>
                <svg class="arr-door-arrow" :class="`is-${dir}`" viewBox="0 0 34 18" aria-hidden="true">
                  <path d="M2 9 L11 2 L11 6 H32 V12 H11 V16 Z" />
                </svg>
              </div>
            </div>
            <div class="arr-door-cn">{{ ui1Cn('doorsOpenSide') }}</div>
            <div class="arr-door-en">{{ ui1En('doorsOpenSide') }}</div>
          </div>

          <div class="arr-exit-col arr-exit-col--right">
            <div v-for="(item, i) in rightExits" :key="`r${i}`" class="arr-exit" :class="{ 'is-empty': !item }">
              <template v-if="item">
                <span class="arr-exit-badge" :style="{ background: item.color || UI1_COLORS.orange }">
                  <span class="arr-exit-code">{{ item.code }}</span>
                  <span class="arr-exit-kou">{{ ui1Cn('exitSuffix') }}</span>
                </span>
                <span class="arr-exit-fac">
                  <span v-for="(fac, fi) in facilitiesOf(item)" :key="fi" class="arr-fac">
                    <svg v-if="fac === 'escalator'" class="arr-fac-svg" viewBox="0 0 26 26" aria-hidden="true">
                      <path class="arr-fac-band" d="M4 21 L12.5 14 H21" />
                      <path class="arr-fac-core" d="M4 21 L12.5 14 H21" />
                      <path d="M7.5 18.9 L9.5 16.9 M10.4 15.9 L12.4 13.9" />
                      <circle class="is-fill" cx="18.8" cy="4.2" r="1.9" />
                      <path d="M18.8 6.1 V10.4" />
                    </svg>
                    <svg v-else-if="fac === 'elevator'" class="arr-fac-svg" viewBox="0 0 26 26" aria-hidden="true">
                      <path d="M8 2.5 V9 M18 2.5 V9" />
                      <rect x="4.5" y="9" width="17" height="14" rx="2" />
                      <path d="M13 11.5 V20.5" />
                      <path d="M8.5 13 V17 M6.6 15.1 L8.5 17 L10.4 15.1" />
                      <path d="M17.5 19 V15 M15.6 16.9 L17.5 15 L19.4 16.9" />
                    </svg>
                    <svg v-else class="arr-fac-svg" viewBox="0 0 26 26" aria-hidden="true">
                      <path d="M3 22.5 H8 V17.5 H13 V12.5 H18 V7.5 H23" />
                      <circle class="is-fill" cx="20.2" cy="3.1" r="1.9" />
                      <path d="M20.2 5 V6.6" />
                    </svg>
                  </span>
                </span>
                <span class="arr-exit-text" :title="item.text">{{ item.text }}</span>
              </template>
            </div>
          </div>
        </div>

        <!-- 站台：扶梯 / 电梯 + 站台警戒线 -->
        <div class="arr-platform">
          <div class="arr-platform-line" aria-hidden="true"></div>
          <div class="arr-esc-row">
            <div class="arr-esc-pair">
              <svg v-for="n in 2" :key="`el${n}`" class="arr-esc-svg" viewBox="0 0 64 46" aria-hidden="true">
                <path class="esc-band" d="M6 38 H16 L41 13 H58" />
                <path class="esc-band-inner" d="M6 38 H16 L41 13 H58" />
                <path class="esc-steps" d="M18 31 L24 37 M23 26 L29 32 M28 21 L34 27 M33 16 L39 22" />
                <circle class="esc-person" cx="52" cy="6" r="3" />
                <path class="esc-person" d="M52 9 V14 M49 19 L52 14 L55 19" />
              </svg>
            </div>

            <svg class="arr-elev-svg" viewBox="0 0 38 56" aria-hidden="true">
              <path d="M11 2 V12 M27 2 V12" />
              <rect x="5" y="12" width="28" height="41" rx="3" />
              <rect x="9" y="17" width="9" height="31" rx="1.5" />
              <rect x="20" y="17" width="9" height="31" rx="1.5" />
              <path d="M13.5 38 V45 M11.2 42.7 L13.5 45 L15.8 42.7" />
              <path d="M24.5 44.5 V37.5 M22.2 39.8 L24.5 37.5 L26.8 39.8" />
            </svg>

            <div class="arr-esc-pair">
              <svg v-for="n in 2" :key="`er${n}`" class="arr-esc-svg" viewBox="0 0 64 46" aria-hidden="true">
                <path class="esc-band" d="M6 38 H16 L41 13 H58" />
                <path class="esc-band-inner" d="M6 38 H16 L41 13 H58" />
                <path class="esc-steps" d="M18 31 L24 37 M23 26 L29 32 M28 21 L34 27 M33 16 L39 22" />
                <circle class="esc-person" cx="52" cy="6" r="3" />
                <path class="esc-person" d="M52 9 V14 M49 19 L52 14 L55 19" />
              </svg>
            </div>
          </div>
        </div>

        <!-- 列车编组 -->
        <div class="arr-train">
          <div class="arr-train-body">
            <div class="arr-head" :style="{ width: headPercent + '%' }" aria-hidden="true">
              <svg class="arr-head-svg" viewBox="0 0 120 96" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="ui1ArrHeadGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#ffffff" />
                    <stop offset="58%" stop-color="#f7f7f7" />
                    <stop offset="100%" stop-color="#dddddd" />
                  </linearGradient>
                </defs>
                <path
                  d="M118 3 H66 C40 3 17 20 9 47 C5 61 4 77 4 92 H118 Z"
                  fill="url(#ui1ArrHeadGrad)"
                  stroke="#3a3a3a"
                  stroke-width="3"
                />
                <path d="M40 8 C31 30 23 60 21 90" fill="none" stroke="#c9c9c9" stroke-width="2.4" />
                <path d="M8 81 H118" fill="none" stroke="#c9c9c9" stroke-width="1.6" />
              </svg>
            </div>
            <div
              v-for="car in carList"
              :key="car"
              class="arr-car"
              :class="{ 'is-current': car === currentCar }"
              :style="{ fontSize: carFont + 'px' }"
            >{{ car }}</div>
          </div>
          <svg class="arr-train-go" viewBox="0 0 76 40" aria-hidden="true">
            <path d="M6 5 L24 20 L6 35" />
            <path d="M36 5 L54 20 L36 35" />
          </svg>
        </div>
      </section>
    </div>
  </Ui1Frame>
</template>

<script setup>
import { computed } from 'vue'
import Ui1Frame from './Ui1Frame.vue'
import { UI1_COLORS } from './ui1Tokens.js'
import { resolveUi1Exits, resolveUi1Formation, resolveUi1Transfers } from './ui1Data.js'
import { ui1Cn, ui1En } from './ui1Text.js'

const props = defineProps({
  vm: { type: Object, required: true }
})

const current = computed(() => (props.vm && props.vm.current) || null)
const currentName = computed(() => (current.value && current.value.name) || '--')
const currentEn = computed(() => (current.value && current.value.en) || '')

const frameLine = computed(() => {
  const line = props.vm && props.vm.line
  if (!line || typeof line !== 'object') {
    return {
      no: '17',
      name: '17号线',
      nameEn: 'Line 17',
      color: UI1_COLORS.linePink,
      terminus: { cn: ui1Cn('terminus'), en: '' }
    }
  }
  const terminus = line.terminus && typeof line.terminus === 'object' ? line.terminus : {}
  return {
    ...line,
    terminus: { cn: terminus.cn || ui1Cn('terminus'), en: terminus.en || '' }
  }
})

/* ------------------------------ 换乘 ------------------------------ */
const allTransfers = computed(() => {
  if (!current.value) return []
  try {
    const list = resolveUi1Transfers(current.value, 99)
    return Array.isArray(list) ? list : []
  } catch (e) {
    return []
  }
})

const transfers = computed(() => allTransfers.value.slice(0, 3))

const transferExtra = computed(() => Math.max(0, allTransfers.value.length - 3))

const transferBadges = computed(() => transfers.value.map((item, index) => {
  const no = String((item && item.no) || '').trim()
  const numeric = /^\d+$/.test(no)
  return {
    key: `${no}-${index}`,
    numeric,
    big: no || '—',
    top: numeric ? ui1Cn('lineSuffix') : '',
    bottom: numeric ? `${ui1En('lineSuffix')} ${no}` : '',
    color: (item && item.color) || UI1_COLORS.grayLine,
    suspended: !!(item && item.suspended),
    label: (item && item.name) || no
  }
}))

/* ------------------------------ 站点名称 ------------------------------ */
const nameSizeClass = computed(() => {
  const len = Array.from(currentName.value).length
  if (len > 12) return 'is-xlong'
  if (len > 6) return 'is-long'
  return ''
})

/* ------------------------------ 出口 ------------------------------ */
const exits = computed(() => {
  if (!current.value) return []
  try {
    const list = resolveUi1Exits(current.value)
    return Array.isArray(list) ? list : []
  } catch (e) {
    return []
  }
})

/**
 * 两列排布：每 4 个出口一组，左列放第 2、3 个，右列放第 1、4 个（默认 B/C | A/D）。
 * 行数 = ceil(n / 2)，两列按行对齐。
 */
const exitRows = computed(() => {
  const list = exits.value
  const rows = []
  for (let i = 0; i < list.length; i += 4) {
    const chunk = list.slice(i, i + 4)
    if (i === 0) {
      rows.push({ left: chunk[1] || null, right: chunk[0] || null })
      if (chunk.length > 2) rows.push({ left: chunk[2] || null, right: chunk[3] || null })
    } else {
      for (let j = 0; j < chunk.length; j += 2) {
        rows.push({ left: chunk[j] || null, right: chunk[j + 1] || null })
      }
    }
  }
  return rows
})

const leftExits = computed(() => exitRows.value.map((row) => row.left))
const rightExits = computed(() => exitRows.value.map((row) => row.right))

function facilitiesOf(item) {
  if (!item || !Array.isArray(item.facilities)) return []
  return item.facilities
    .filter((fac) => fac === 'escalator' || fac === 'elevator' || fac === 'stairs')
    .slice(0, 4)
}

/* ------------------------------ 开门方向 ------------------------------ */
const formation = computed(() => {
  const station = current.value
  try {
    const result = resolveUi1Formation(null, station || {})
    if (result && Number.isInteger(result.cars) && Number.isInteger(result.current)) return result
  } catch (e) {
    // 兜底走下面的默认值
  }
  const raw = (station && station.formation) || {}
  const carsRaw = Number(raw.cars)
  const cars = Number.isInteger(carsRaw) ? Math.min(12, Math.max(1, carsRaw)) : 6
  const currentRaw = Number(raw.current)
  const cur = Number.isInteger(currentRaw) ? Math.min(cars, Math.max(1, currentRaw)) : Math.min(3, cars)
  return {
    cars,
    current: cur,
    doorSide: raw.doorSide || (station && station.door) || 'right'
  }
})

const doorSide = computed(() => {
  const side = formation.value.doorSide
  return side === 'left' || side === 'right' || side === 'both' ? side : 'right'
})

const doorDirs = computed(() => {
  if (doorSide.value === 'both') return ['left', 'right']
  return [doorSide.value, doorSide.value]
})

/* ------------------------------ 编组图 ------------------------------ */
const carList = computed(() => {
  const cars = formation.value.cars || 6
  return Array.from({ length: cars }, (_, i) => i + 1)
})

const currentCar = computed(() => formation.value.current || Math.min(3, formation.value.cars || 6))

const carFont = computed(() => {
  const cars = formation.value.cars || 6
  if (cars <= 6) return 48
  return Math.max(28, Math.round((48 * 6) / cars))
})

const headPercent = computed(() => {
  const cars = formation.value.cars || 6
  const base = 18.7
  const pct = base * Math.pow(6 / cars, 0.35)
  return Math.round(Math.min(24, Math.max(15, pct)) * 10) / 10
})
</script>

<style scoped>
.arrival {
  position: relative;
  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  box-sizing: border-box;
  overflow: hidden;
  background: #ffffff;
  border-top: 2px solid #e3e3e3;
  color: var(--ui1-text);
}

/* ============================ 左栏 ============================ */
.arr-left {
  flex: 0 0 50%;
  width: 50%;
  min-width: 0;
  box-sizing: border-box;
  padding: 20px 44px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 40px;
  overflow: hidden;
  border-right: 2px solid #e0e0e0;
}

.arr-transfer-slot {
  flex: 0 0 66px;
  height: 66px;
  display: flex;
  align-items: center;
  overflow: hidden;
}

.arr-transfer {
  display: flex;
  align-items: center;
  gap: 36px;
  width: 100%;
  min-width: 0;
}

.arr-transfer-title {
  flex: 0 0 auto;
  display: flex;
  align-items: baseline;
  gap: 16px;
}

.arr-transfer-cn {
  font-size: 46px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: 2px;
}

.arr-transfer-en {
  font-size: 22px;
  font-weight: 700;
  line-height: 1;
  color: #6e6e6e;
}

.arr-transfer-list {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  overflow: hidden;
}

.arr-xfer {
  flex: 0 0 auto;
  height: 66px;
  min-width: 112px;
  max-width: 196px;
  box-sizing: border-box;
  padding: 0 14px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: #ffffff;
  overflow: hidden;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45);
}

.arr-xfer.is-suspended {
  filter: grayscale(1);
  opacity: 0.55;
}

.arr-xfer-no {
  flex: 0 0 auto;
  font-size: 50px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -1px;
}

.arr-xfer-no.is-text {
  max-width: 92px;
  font-size: 30px;
  letter-spacing: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.arr-xfer-lines {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 1px;
  min-width: 0;
  line-height: 1;
}

.arr-xfer-line-cn,
.arr-xfer-line-en {
  font-size: 15px;
  font-weight: 700;
  white-space: nowrap;
}

.arr-xfer-more {
  flex: 0 0 auto;
  width: 64px;
  height: 66px;
  box-sizing: border-box;
  border: 2px solid #b9b9b9;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26px;
  font-weight: 800;
  color: var(--ui1-sub-text);
}

.arr-station {
  display: grid;
  grid-template-columns: minmax(0, 280px) minmax(0, 1fr);
  align-items: baseline;
  column-gap: 30px;
  min-width: 0;
}

.arr-station-label {
  min-width: 0;
}

.arr-station-label-cn {
  font-size: 60px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: 2px;
  white-space: nowrap;
}

.arr-station-label-en {
  margin-top: 10px;
  font-size: 28px;
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: 0.5px;
  white-space: nowrap;
}

.arr-station-value {
  min-width: 0;
  overflow: hidden;
}

.arr-station-name {
  font-size: 88px;
  font-weight: 900;
  line-height: 1.12;
  letter-spacing: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.arr-station-name.is-long,
.arr-station-name.is-xlong {
  white-space: normal;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  word-break: break-all;
  letter-spacing: 1px;
}

.arr-station-name.is-long {
  font-size: 64px;
}

.arr-station-name.is-xlong {
  font-size: 52px;
}

.arr-station-en {
  margin-top: 8px;
  font-size: 32px;
  font-weight: 800;
  line-height: 1.16;
  letter-spacing: 0.5px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ============================ 右栏 ============================ */
.arr-right {
  flex: 1 1 50%;
  min-width: 0;
  box-sizing: border-box;
  padding: 12px 30px 10px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
}

.arr-top {
  position: relative;
  flex: 0 0 168px;
  height: 168px;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.arr-exit-label {
  flex: 0 0 56px;
  font-size: 24px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 2px;
  white-space: nowrap;
}

.arr-exit-col {
  flex: 0 0 310px;
  width: 310px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.arr-exit-col--right {
  margin-left: auto;
}

.arr-exit {
  height: 46px;
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.arr-exit.is-empty {
  visibility: hidden;
}

.arr-exit-badge {
  flex: 0 0 auto;
  height: 30px;
  min-width: 52px;
  box-sizing: border-box;
  padding: 0 6px;
  border-radius: 6px;
  display: inline-flex;
  align-items: baseline;
  justify-content: center;
  gap: 1px;
  color: #ffffff;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5);
}

.arr-exit-code {
  font-size: 23px;
  font-weight: 900;
  line-height: 1;
}

.arr-exit-kou {
  font-size: 16px;
  font-weight: 700;
  line-height: 1;
  opacity: 0.95;
}

.arr-exit-fac {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 4px;
}

.arr-fac {
  width: 30px;
  height: 30px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid #d2d2d2;
  border-radius: 4px;
  background: #ffffff;
}

.arr-fac-svg {
  width: 26px;
  height: 26px;
  fill: none;
  stroke: var(--ui1-orange);
  stroke-width: 2.1;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.arr-fac-svg .is-fill {
  fill: var(--ui1-orange);
  stroke: none;
}

.arr-fac-svg .arr-fac-band {
  stroke-width: 5.2;
}

.arr-fac-svg .arr-fac-core {
  stroke: #ffffff;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.arr-exit-text {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 门面板：绝对定位，与下方电梯同轴（轴线相对栏中心右移 14px，给“出口”列让位） */
.arr-doors {
  position: absolute;
  left: calc(50% + 14px);
  top: 0;
  height: 100%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.arr-door-panels {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.arr-door {
  width: 64px;
  height: 64px;
  box-sizing: border-box;
  padding: 6px;
  border-radius: 5px;
  background: var(--ui1-blue);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
}

.arr-door-win {
  width: 100%;
  height: 24px;
  background: #ffffff;
  border-radius: 1px;
}

.arr-door-arrow {
  width: 40px;
  height: 22px;
  display: block;
}

.arr-door-arrow path {
  fill: #ffffff;
}

.arr-door-arrow.is-right {
  transform: scaleX(-1);
}

.arr-door-cn {
  margin-top: 6px;
  font-size: 30px;
  font-weight: 900;
  line-height: 1.05;
  letter-spacing: 1px;
  white-space: nowrap;
}

.arr-door-en {
  font-size: 15px;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: 0.3px;
  white-space: nowrap;
}

/* 站台（扶梯 / 电梯 / 警戒线） */
.arr-platform {
  position: relative;
  flex: 0 0 100px;
  height: 100px;
  display: flex;
  align-items: flex-start;
  justify-content: center;
}

.arr-platform-line {
  position: absolute;
  left: 0;
  right: 0;
  top: 94px;
  height: 2px;
  background: #d5d5d5;
}

.arr-esc-row {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  gap: 56px;
  transform: translateX(14px);
}

.arr-esc-pair {
  display: flex;
  align-items: flex-end;
  gap: 16px;
}

.arr-esc-svg {
  width: 78px;
  height: 56px;
  display: block;
}

.arr-elev-svg {
  width: 46px;
  height: 66px;
  display: block;
}

.esc-band {
  fill: none;
  stroke: var(--ui1-orange);
  stroke-width: 13;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.esc-band-inner {
  fill: none;
  stroke: #ffffff;
  stroke-width: 8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.esc-steps {
  fill: none;
  stroke: var(--ui1-orange);
  stroke-width: 2;
  stroke-linecap: round;
}

.esc-person {
  fill: none;
  stroke: var(--ui1-orange);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

circle.esc-person {
  fill: var(--ui1-orange);
  stroke: none;
}

.arr-elev-svg path {
  fill: none;
  stroke: var(--ui1-orange);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.arr-elev-svg rect {
  fill: #ffffff;
  stroke: var(--ui1-orange);
  stroke-width: 2.2;
}

/* 列车编组 */
.arr-train {
  flex: 0 0 138px;
  height: 138px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.arr-train-body {
  flex: 0 0 90%;
  height: 120px;
  display: flex;
  align-items: stretch;
  gap: 2px;
  min-width: 0;
}

.arr-head {
  position: relative;
  flex: 0 0 auto;
  height: 120px;
  min-width: 100px;
  max-width: 175px;
  filter: drop-shadow(0 4px 3px rgba(0, 0, 0, 0.2));
}

.arr-head-svg {
  display: block;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.arr-car {
  flex: 1 1 0;
  min-width: 0;
  height: 120px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid #3a3a3a;
  border-radius: 7px;
  background: linear-gradient(180deg, #ffffff 0%, #f4f4f4 50%, #e3e3e3 100%);
  color: #111111;
  font-weight: 900;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  box-shadow: 0 4px 3px -2px rgba(0, 0, 0, 0.18);
}

.arr-car.is-current {
  background: #1a1a1a;
  border-color: #1a1a1a;
  color: #ffffff;
}

.arr-train-go {
  flex: 0 0 auto;
  width: 78px;
  height: 44px;
}

.arr-train-go path {
  fill: none;
  stroke: var(--ui1-orange);
  stroke-width: 8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
