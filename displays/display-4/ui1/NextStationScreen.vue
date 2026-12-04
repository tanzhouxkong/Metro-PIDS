<template>
  <Ui1Frame :line="frameLine">
    <div class="ns-root">
      <span class="ns-rule" aria-hidden="true"></span>

      <div v-if="!hasStations" class="ns-empty">
        <div class="ns-empty-cn">{{ ui1Cn('noData') }}</div>
        <div class="ns-empty-en">{{ ui1En('noData') }}</div>
      </div>

      <div v-else class="ns-body">
        <!-- 左栏：可换乘 + 下一站 -->
        <section class="ns-left">
          <!-- 换乘行：0 个换乘时整行隐藏但保留固定高度（避免高度突变） -->
          <div class="ns-xfer" :class="{ 'is-tight': transferLayout.tight }">
            <template v-if="transferLayout.shown.length">
              <div class="ns-xfer-label">
                <span class="ns-xfer-cn">{{ ui1Cn('transferTo') }}</span>
                <span class="ns-xfer-en">{{ ui1En('transferTo') }}</span>
              </div>
              <div class="ns-xfer-list">
                <span
                  v-for="badge in transferLayout.shown"
                  :key="badge.id"
                  class="ns-xfer-badge"
                  :style="{ background: badge.bg, color: badge.ink }"
                >
                  <span class="ns-xfer-no">{{ badge.no }}</span>
                  <span v-if="badge.suffix || badge.en" class="ns-xfer-meta">
                    <span v-if="badge.suffix" class="ns-xfer-meta-cn">{{ badge.suffix }}</span>
                    <span v-if="badge.en" class="ns-xfer-meta-en">{{ badge.en }}</span>
                  </span>
                </span>
                <span v-if="transferLayout.extra > 0" class="ns-xfer-more">+{{ transferLayout.extra }}</span>
              </div>
            </template>
          </div>

          <div class="ns-main">
            <div class="ns-main-label">
              <div class="ns-label-cn">{{ ui1Cn('nextStation') }}</div>
              <div class="ns-label-en">{{ ui1En('nextStation') }}</div>
            </div>
            <div class="ns-main-name">
              <div class="ns-name-cn" :style="{ fontSize: heroSize + 'px' }">{{ targetName }}</div>
              <div v-if="targetEn" class="ns-name-en">{{ targetEn }}</div>
            </div>
          </div>
        </section>

        <!-- 右栏：局部线路条 -->
        <section class="ns-right" aria-label="局部线路">
          <div class="ns-rail">
            <div class="ns-track" aria-hidden="true">
              <span class="ns-track-pink"></span>
              <span class="ns-track-passed" :style="passedStyle"></span>
            </div>

            <svg
              v-if="showArrows"
              class="ns-arrows"
              :style="arrowStyle"
              width="58"
              height="26"
              viewBox="0 0 58 26"
              aria-hidden="true"
            >
              <path d="M3 4.5 L12 13 L3 21.5" />
              <path d="M21.5 4.5 L30.5 13 L21.5 21.5" />
              <path d="M40 4.5 L49 13 L40 21.5" />
            </svg>

            <ol class="ns-cells">
              <li
                v-for="cell in cells"
                :key="cell.id"
                class="ns-cell"
                :class="{ 'is-focus': cell.focus }"
              >
                <div class="ns-cell-head">
                  <span class="ns-cell-cn" :style="{ fontSize: cell.cnSize + 'px' }">{{ cell.name }}</span>
                  <span v-if="cell.en" class="ns-cell-en">{{ cell.en }}</span>
                </div>

                <div class="ns-cell-mark">
                  <span v-if="cell.focus" class="ns-pill" aria-hidden="true">
                    <span class="ns-pill-h"></span>
                    <span class="ns-pill-v"></span>
                  </span>
                  <span v-else class="ns-dot" :class="cell.state" aria-hidden="true"></span>
                </div>

                <div class="ns-cell-foot">
                  <div
                    v-if="cell.focus"
                    class="ns-tag"
                    :class="{ 'is-first': cell.isFirst, 'is-last': cell.isLast }"
                  >
                    <span class="ns-tag-cn">{{ ui1Cn('nextStation') }}</span>
                    <span class="ns-tag-en">{{ ui1En('nextStation') }}</span>
                  </div>
                </div>
              </li>
            </ol>
          </div>
        </section>
      </div>
    </div>
  </Ui1Frame>
</template>

<script setup>
import { computed } from 'vue'
import Ui1Frame from './Ui1Frame.vue'
import { resolveLocalWindow, resolveUi1Transfers } from './ui1Data.js'
import { ui1Cn, ui1En } from './ui1Text.js'

const props = defineProps({
  /** DisplayWindow 组装好的 vm */
  vm: { type: Object, required: true }
})

/** vm.line 缺失时的兜底（Ui1Frame 需要 line.terminus） */
const FALLBACK_LINE = {
  no: '--',
  name: '--',
  nameEn: '',
  color: '#EFC9D9',
  terminus: { cn: '--', en: '' }
}

const vm = computed(() => (props.vm && typeof props.vm === 'object' ? props.vm : {}))
const frameLine = computed(() => {
  const line = vm.value.line
  if (!line || typeof line !== 'object') return FALLBACK_LINE
  // Ui1Frame 直接读 line.terminus，缺字段时补一份，避免外壳报错
  if (line.terminus && typeof line.terminus === 'object') return line
  return { ...line, terminus: { cn: line.name || '--', en: line.nameEn || '' } }
})
const stations = computed(() => (Array.isArray(vm.value.stations) ? vm.value.stations : []))
const hasStations = computed(() => stations.value.length > 0)

/** 局部线路焦点：下一站优先，终点站退化为当前站，数据缺失时退化为首站 */
const focusIndex = computed(() => {
  const total = stations.value.length
  const next = Number(vm.value.nextIndex)
  if (Number.isInteger(next) && next >= 0 && next < total) return next
  const current = Number(vm.value.currentIndex)
  if (Number.isInteger(current) && current >= 0 && current < total) return current
  return total > 0 ? 0 : -1
})

/** 标题站：下一站 > 当前站 > 焦点站 */
const targetStation = computed(() => {
  const v = vm.value
  if (v.next && typeof v.next === 'object') return v.next
  if (v.current && typeof v.current === 'object') return v.current
  const index = focusIndex.value
  return index >= 0 ? stations.value[index] : null
})

const targetName = computed(() => {
  const station = targetStation.value
  const name = station && station.name ? String(station.name) : ''
  return name || '--'
})
const targetEn = computed(() => {
  const station = targetStation.value
  return station && station.en ? String(station.en) : ''
})

/** 大号站名字号：短名 88，长名逐级缩到 60（最多 2 行，宽度约 384px） */
const heroSize = computed(() => {
  const len = Array.from(targetName.value.replace(/\s+/g, '')).length
  if (len >= 9) return 60
  if (len >= 7) return 68
  if (len >= 5) return 76
  return 88
})

/** 徽标文字色：浅色线路底用深字，深色底用白字 */
function inkOn(color) {
  const text = String(color || '').trim()
  const hex = /^#([0-9a-f]{6})$/i.exec(text)
  if (!hex) return '#FFFFFF'
  const value = parseInt(hex[1], 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luma > 0.62 ? '#1A1A1A' : '#FFFFFF'
}

/** 换乘徽标：量取线路名，拆成「5 / 号线 / Line 5」三段 */
function buildBadge(transfer, index) {
  const no = String(transfer.no || '').trim()
  const name = String(transfer.name || '').trim()
  let suffix = ''
  if (name.endsWith('号线')) suffix = '号线'
  else if (name.endsWith('线') && name !== no) suffix = '线'
  const en = /^\d+$/.test(no) ? `${ui1En('lineSuffix')} ${no}` : ''
  const color = transfer.color || '#9E9E9E'
  return {
    id: `${no || name}-${index}`,
    no: no || name || ui1Cn('transfer'),
    suffix,
    en,
    bg: transfer.suspended ? '#B9B9B9' : color,
    ink: inkOn(color)
  }
}

const targetXferCount = computed(() => {
  const station = targetStation.value
  return station && Array.isArray(station.xfer) ? station.xfer.length : 0
})

const transferBadges = computed(() => {
  const station = targetStation.value
  const list = resolveUi1Transfers(station, 3)
  return list.map((transfer, index) => buildBadge(transfer, index))
})

/** 左栏内容宽（760 - 40*2） */
const XFER_INNER_WIDTH = 680

/** 估算文字宽度（CJK 按 1em、拉丁按 0.58em），用于决定能放几个换乘徽标 */
function textWidth(text, size) {
  let total = 0
  for (const ch of String(text)) {
    if (/[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u303f]/.test(ch)) total += size
    else if (ch === ' ') total += size * 0.3
    else total += size * 0.58
  }
  return total
}

function badgeWidth(badge, tight) {
  const noSize = tight ? 36 : 52
  const metaSize = tight ? 10 : 15
  const meta = Math.max(
    badge.suffix ? textWidth(badge.suffix, metaSize) : 0,
    badge.en ? textWidth(badge.en, metaSize) : 0
  )
  const chrome = (tight ? 20 : 28) + 4 // 左右内边距 + 边框
  return chrome + textWidth(badge.no, noSize) + (meta > 0 ? (tight ? 5 : 9) + meta : 0)
}

/**
 * 多换乘排布：优先排 3 个，放不下依次降到 2 / 1 个，其余收进「+N」。
 * 3 个徽标时整行切紧凑态（标签字号、徽标尺寸一起缩），保证不越出左栏。
 */
const transferLayout = computed(() => {
  const list = transferBadges.value
  const total = Math.max(targetXferCount.value, list.length)
  if (!list.length) return { shown: [], extra: 0, tight: false }

  for (const want of [3, 2, 1]) {
    const shown = list.slice(0, Math.min(want, list.length))
    const tight = shown.length >= 3
    const gap = tight ? 8 : 10
    const rowGap = tight ? 20 : 28
    const labelWidth = textWidth(ui1Cn('transferTo'), tight ? 42 : 48) + 14 + textWidth(ui1En('transferTo'), tight ? 21 : 24)
    const available = XFER_INNER_WIDTH - labelWidth - rowGap
    const extra = total - shown.length
    const width = shown.reduce((sum, badge) => sum + badgeWidth(badge, tight), 0)
      + Math.max(0, shown.length - 1) * gap
      + (extra > 0 ? (tight ? 42 : 52) + gap : 0)
    if (width <= available) return { shown, extra, tight }
  }

  const shown = list.slice(0, 1)
  return { shown, extra: total - shown.length, tight: false }
})

/** 局部窗口：焦点前后各 2 站 */
const localWindow = computed(() => resolveLocalWindow(stations.value, focusIndex.value, 2, 2))

/** 站名字号系数：>6 字 / >9 字 / 站数多 时逐级缩小 */
function nameScale(name, count) {
  const len = Array.from(String(name).replace(/\s+/g, '')).length
  let scale = 1
  if (len > 6) scale *= 0.86
  if (len > 9) scale *= 0.86
  if (count >= 9) scale *= 0.84
  else if (count >= 7) scale *= 0.9
  return Math.max(0.6, scale)
}

const cells = computed(() => {
  const list = localWindow.value.items || []
  const count = list.length
  return list.map((item, slot) => {
    const station = item.station || {}
    const name = station.name ? String(station.name) : '--'
    const focus = item.state === 'focus'
    const len = Array.from(name.replace(/\s+/g, '')).length
    // 焦点站名加大加粗（30 → 34），呼应参考稿里「百鸽笼」的强调；长名不再放大，避免多折一行
    const scale = nameScale(name, count) * (focus && len <= 6 ? 1.14 : 1)
    return {
      id: `${item.index}-${slot}`,
      slot,
      name,
      en: station.en ? String(station.en) : '',
      state: item.state,
      focus,
      cnSize: Math.round(30 * scale),
      isFirst: slot === 0 && count > 1,
      isLast: slot === count - 1 && count > 1
    }
  })
})

const focusSlot = computed(() => cells.value.findIndex((cell) => cell.focus))

/** 已过站区间：灰线画到最后一个 passed 圆点右缘（参考稿灰线止于圆点外沿） */
const passedStyle = computed(() => {
  const passed = cells.value.filter((cell) => cell.state === 'passed')
  const count = cells.value.length
  if (!passed.length || !count) return { display: 'none' }
  const last = passed[passed.length - 1].slot
  const percent = (((last + 0.5) / count) * 100).toFixed(3)
  return { width: `calc(${percent}% + 20px)` }
})

/** 橙色 >>> 只在「已过站 → 焦点」之间出现 */
const showArrows = computed(() => focusSlot.value > 0)
const arrowStyle = computed(() => {
  const count = cells.value.length
  const slot = focusSlot.value
  if (!count || slot < 0) return { display: 'none' }
  const percent = (((slot + 0.5) / count) * 100).toFixed(3)
  return { left: `${percent}%` }
})
</script>

<style scoped>
/* ---------- 页面骨架（1900 x 488 内容区） ---------- */
.ns-root {
  position: relative;
  width: 100%;
  height: 100%;
  background: var(--ui1-panel-bg);
  color: var(--ui1-text);
  overflow: hidden;
}

/* 内容区顶部 2px 浅灰分割线（只覆盖左栏，与参考稿一致） */
.ns-rule {
  position: absolute;
  top: 0;
  left: 0;
  width: 760px;
  height: 2px;
  background: var(--ui1-divider);
}

/* 两栏都改为顶部对齐并留出固定上边距（约 12/36），内容整体上移、密度贴近参考稿；
   左栏上边距取到「块中心 == 线路中心」，让「下一站」与线路条同一视觉中线 */
.ns-body {
  box-sizing: border-box;
  height: 100%;
  display: flex;
}

/* ---------- 左栏 ---------- */
.ns-left {
  flex: 0 0 760px;
  width: 760px;
  box-sizing: border-box;
  padding: 0 40px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 24px;
  border-right: 2px solid #e0e0e0;
  min-width: 0;
}

.ns-xfer {
  flex: 0 0 auto;
  height: 68px;
  display: flex;
  align-items: center;
  gap: 28px;
  min-width: 0;
}

.ns-xfer-label {
  flex: 0 0 auto;
  display: flex;
  align-items: baseline;
  gap: 14px;
}

.ns-xfer-cn {
  font-size: 48px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: 1px;
}

.ns-xfer-en {
  font-size: 24px;
  font-weight: 600;
  line-height: 1;
  color: var(--ui1-sub-text);
}

.ns-xfer-list {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  overflow: hidden;
}

.ns-xfer-badge {
  flex: 0 0 auto;
  height: 68px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  padding: 0 15px 0 13px;
  border-radius: 10px;
  border: 2px solid rgba(0, 0, 0, 0.18);
}

.ns-xfer-no {
  font-size: 52px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -1px;
}

.ns-xfer-meta {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 3px;
}

.ns-xfer-meta-cn {
  font-size: 15px;
  font-weight: 800;
  line-height: 1;
}

.ns-xfer-meta-en {
  font-size: 15px;
  font-weight: 700;
  line-height: 1;
  opacity: 0.95;
}

.ns-xfer-more {
  flex: 0 0 auto;
  height: 52px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  padding: 0 12px;
  border-radius: 10px;
  background: #bdbdbd;
  color: #fff;
  font-size: 24px;
  font-weight: 900;
  line-height: 1;
}

/* 3 个换乘徽标时整行切紧凑态，保证整行不越出左栏 */
.ns-xfer.is-tight {
  gap: 20px;
}

.ns-xfer.is-tight .ns-xfer-cn {
  font-size: 42px;
}

.ns-xfer.is-tight .ns-xfer-en {
  font-size: 21px;
}

.ns-xfer.is-tight .ns-xfer-list {
  gap: 8px;
}

.ns-xfer.is-tight .ns-xfer-badge {
  height: 56px;
  padding: 0 8px;
  gap: 5px;
  border-radius: 8px;
}

.ns-xfer.is-tight .ns-xfer-no {
  font-size: 36px;
}

.ns-xfer.is-tight .ns-xfer-meta {
  gap: 2px;
}

.ns-xfer.is-tight .ns-xfer-meta-cn,
.ns-xfer.is-tight .ns-xfer-meta-en {
  font-size: 10px;
}

.ns-xfer.is-tight .ns-xfer-more {
  height: 40px;
  padding: 0 8px;
  font-size: 16px;
}

/* 下一站 / 站名 */
.ns-main {
  display: grid;
  grid-template-columns: 236px minmax(0, 1fr);
  column-gap: 60px;
  align-items: baseline;
}

.ns-main-label {
  min-width: 0;
}

.ns-label-cn {
  font-size: 76px;
  font-weight: 900;
  line-height: 1.02;
  letter-spacing: 1px;
}

.ns-label-en {
  margin-top: 6px;
  font-size: 32px;
  font-weight: 800;
  line-height: 1.1;
}

.ns-main-name {
  min-width: 0;
}

.ns-name-cn {
  font-weight: 900;
  line-height: 1.02;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}

.ns-name-en {
  margin-top: 6px;
  font-size: 32px;
  font-weight: 800;
  line-height: 1.12;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}

/* ---------- 右栏 ---------- */
.ns-right {
  flex: 1 1 auto;
  min-width: 0;
  box-sizing: border-box;
  /* 左侧 30 / 右侧 40：线路条不顶到右边缘，与参考稿右侧留白一致 */
  padding: 0 40px 0 30px;
  display: flex;
  align-items: center;
}

/* 112(站名) + 48(圆点) + 82(标签) = 242；16px 线路落在 136，即整组站名+标签的中线
   （参考稿里线路也是这组内容的中线） */
.ns-rail {
  position: relative;
  width: 100%;
  height: 242px;
}

/* 线路：16px 粗，焦点前灰、焦点后浅粉 */
.ns-track {
  position: absolute;
  left: 0;
  right: 0;
  top: 136px;
  height: 16px;
  transform: translateY(-50%);
  z-index: 0;
}

.ns-track-pink {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  background: var(--ui1-line);
}

.ns-track-passed {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  background: var(--ui1-gray-line);
}

/* 3 个橙色 >>> 紧贴焦点胶囊左侧 */
.ns-arrows {
  position: absolute;
  top: 136px;
  z-index: 1;
  transform: translate(-100%, -50%);
  margin-left: -34px;
  color: var(--ui1-orange);
}

.ns-arrows path {
  fill: none;
  stroke: currentColor;
  stroke-width: 5.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.ns-cells {
  position: relative;
  z-index: 2;
  display: flex;
  height: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ns-cell {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
}

/* 站名区：固定高度、底边对齐，长名向上生长 */
.ns-cell-head {
  width: 100%;
  height: 112px;
  box-sizing: border-box;
  padding: 0 2px 10px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
}

.ns-cell-cn {
  font-weight: 700;
  line-height: 1.12;
  text-align: center;
  color: var(--ui1-text);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}

.ns-cell.is-focus .ns-cell-cn {
  font-weight: 900;
}

.ns-cell-en {
  font-size: 13px;
  font-weight: 600;
  line-height: 1.2;
  text-align: center;
  color: var(--ui1-sub-text);
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  word-break: break-word;
}

.ns-cell.is-focus .ns-cell-en {
  font-size: 14px;
  font-weight: 700;
}

.ns-cell-mark {
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 圆点：32px（含 4px 灰环），passed 灰、upcoming 绿 */
.ns-dot {
  width: 32px;
  height: 32px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 4px solid var(--ui1-green-ring);
  background: var(--ui1-green);
}

.ns-dot.passed {
  border-color: var(--ui1-gray-line);
  background: var(--ui1-gray-dot);
}

/* 焦点：黄色胶囊 + 黑色「十」字 */
.ns-pill {
  position: relative;
  width: 58px;
  height: 38px;
  box-sizing: border-box;
  border-radius: 19px;
  background: var(--ui1-yellow);
  border: 4px solid rgba(158, 158, 158, 0.6);
}

.ns-pill-h {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 34px;
  height: 4px;
  margin: -2px 0 0 -17px;
  border-radius: 2px;
  background: #1a1a1a;
}

.ns-pill-v {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 4px;
  height: 26px;
  margin: -13px 0 0 -2px;
  border-radius: 2px;
  background: #1a1a1a;
}

.ns-cell-foot {
  position: relative;
  width: 100%;
  height: 82px;
}

/* 焦点下方的黑色「下一站」标签：250 x 78 */
.ns-tag {
  position: absolute;
  top: -4px;
  left: 50%;
  transform: translateX(-50%);
  width: 250px;
  height: 78px;
  box-sizing: border-box;
  border-radius: 7px;
  background: var(--ui1-terminus-bar);
  color: #fff;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  z-index: 3;
}

/* 首/末站时贴边，避免标签越出内容区 */
.ns-tag.is-first {
  left: 0;
  transform: none;
}

.ns-tag.is-last {
  left: auto;
  right: 0;
  transform: none;
}

.ns-tag-cn {
  font-size: 32px;
  font-weight: 800;
  line-height: 1.05;
  letter-spacing: 2px;
}

.ns-tag-en {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.1;
}

/* ---------- 空数据 ---------- */
.ns-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--ui1-faint-text);
}

.ns-empty-cn {
  font-size: 36px;
  font-weight: 800;
}

.ns-empty-en {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 1px;
}
</style>
