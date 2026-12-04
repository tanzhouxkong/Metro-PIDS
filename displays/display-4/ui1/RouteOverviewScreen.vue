<template>
  <Ui1Frame :line="lineView">
    <div ref="rootRef" class="ro" :aria-label="ariaLabel" role="img">
      <!-- 无数据：占位，不抛错、不产生滚动条 -->
      <div v-if="layout.empty" class="ro-empty">
        <div class="ro-empty-mark" :style="{ background: lineView.color }"></div>
        <div class="ro-empty-title">{{ ui1Cn('noData') }}</div>
        <div class="ro-empty-sub">{{ ui1En('noDataWaiting') }}</div>
      </div>

      <template v-else>
        <!-- 支线 / 环线：先画在底层，避免压住主线与圆点 -->
        <svg
          class="ro-svg"
          :viewBox="'0 0 ' + layout.W + ' ' + layout.H"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            v-for="(path, i) in layout.paths"
            :key="'path-' + i"
            :d="path.d"
            fill="none"
            :stroke="path.color"
            :stroke-width="path.width"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>

        <!-- 主线：按段着色（station.segmentColor 支持跨线贯通） -->
        <div
          v-for="(seg, i) in layout.segments"
          :key="'seg-' + i"
          class="ro-line"
          :style="seg.style"
        ></div>

        <!-- 橙色 >>>：参考稿位于第 1、2 站之间，纯装饰 -->
        <div v-if="layout.arrow" class="ro-arrow" :style="layout.arrow.style" aria-hidden="true">
          <svg :width="layout.arrow.w" :height="layout.arrow.h" viewBox="0 0 38 20" preserveAspectRatio="none">
            <polyline points="3,3 11,10 3,17" :stroke="layout.arrow.color" :stroke-width="layout.arrow.stroke" fill="none" stroke-linecap="round" stroke-linejoin="round" />
            <polyline points="14,3 22,10 14,17" :stroke="layout.arrow.color" :stroke-width="layout.arrow.stroke" fill="none" stroke-linecap="round" stroke-linejoin="round" />
            <polyline points="25,3 33,10 25,17" :stroke="layout.arrow.color" :stroke-width="layout.arrow.stroke" fill="none" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </div>

        <!-- 站点：主线（站名在上、徽标在下）+ 支线/环线（徽标在上、站名在下） -->
        <div
          v-for="stop in layout.stops"
          :key="stop.id"
          class="ro-stop"
          :style="{ left: stop.x + 'px', top: stop.y + 'px' }"
        >
          <!-- 终点站 / 始发站胶囊：直接压在线上，替换圆点 -->
          <div
            v-if="stop.pill"
            class="ro-pill-node"
            :style="stop.pill.style"
          >{{ stop.pill.label }}</div>

          <!-- 普通圆点：绿/灰填充 + 白色内缝 + 灰色外环 -->
          <div v-else class="ro-node" :style="stop.node.style">
            <span
              v-for="(bar, bi) in stop.bars"
              :key="'bar-' + bi"
              class="ro-bar"
              :style="bar"
            ></span>
          </div>

          <!-- 站名 -->
          <div
            class="ro-name"
            :class="{ 'is-rotated': stop.name.rotated, 'is-below': stop.name.below }"
            :style="stop.name.style"
          >
            <span class="ro-name-cn" :style="stop.name.cnStyle">{{ stop.name.text }}</span>
            <span v-if="stop.name.en" class="ro-name-en" :style="stop.name.enStyle">{{ stop.name.en }}</span>
          </div>

          <!-- 换乘徽标 / 终点站胶囊 / 支线标记 -->
          <div
            v-if="stop.tags.length"
            class="ro-tags"
            :class="'is-' + stop.tagSide"
            :style="stop.tagsStyle"
          >
            <span
              v-for="(tag, ti) in stop.tags"
              :key="'tag-' + ti"
              class="ro-tag"
              :class="['ro-tag--' + tag.kind, tag.muted ? 'is-muted' : '']"
              :style="tag.style"
              :title="tag.title || tag.label"
            >{{ tag.label }}</span>
          </div>
        </div>
      </template>
    </div>
  </Ui1Frame>
</template>

<script setup>
// UI 1.0（深圳地铁 17 号线风格）· 线路全图 / Route overview
//
// 设计基准：1900 × 600 显示窗，Ui1Frame 头部 112px，内容区 1900 × 488。
// 本组件用「测量 + 计算」的方式在 1900×488 设计坐标下排版，窗口被缩放/拉伸时
// 自动重算，不会出现横向滚动，也不会溢出内容区。
//
// 绘制分层（z-index 从低到高）：
//   1. SVG 支线 / 环线（圆角折线）
//   2. 主线分段色块
//   3. 橙色 >>> 装饰
//   4. 站点圆点 / 终点站胶囊
//   5. 站名 / 换乘徽标
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import Ui1Frame from './Ui1Frame.vue'
import { UI1_COLORS } from './ui1Tokens.js'
import { resolveUi1Transfers } from './ui1Data.js'
import { ui1Cn, ui1En } from './ui1Text.js'

const props = defineProps({
  /** DisplayWindow 组装的视图模型（见组件契约） */
  vm: { type: Object, required: true }
})

/** 设计基准尺寸（内容区） */
const DESIGN = { w: 1900, h: 488 }

const rootRef = ref(null)
/** 当前内容区实际尺寸，首帧按设计尺寸渲染 */
const box = reactive({ w: DESIGN.w, h: DESIGN.h })
let resizeObserver = null

function measure() {
  const el = rootRef.value
  if (!el || typeof el.getBoundingClientRect !== 'function') return
  const rect = el.getBoundingClientRect()
  if (rect.width > 1 && rect.height > 1) {
    box.w = rect.width
    box.h = rect.height
  }
}

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(rootRef.value)
  } else if (typeof window !== 'undefined') {
    window.addEventListener('resize', measure)
  }
})

onBeforeUnmount(() => {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  } else if (typeof window !== 'undefined') {
    window.removeEventListener('resize', measure)
  }
})

const vm = computed(() => (props.vm && typeof props.vm === 'object' ? props.vm : {}))

/* ------------------------------------------------------------------ *
 * 基础工具
 * ------------------------------------------------------------------ */

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function textLen(value) {
  return Array.from(String(value == null ? '' : value)).length || 1
}

function safeColor(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback
}

/** 站名字号：>7 字 ×0.82，>10 字 ×0.7；再按可用宽度保证最多 2 行，且不小于 12px */
function fitNameFont(name, base, maxWidth) {
  const len = textLen(name)
  let fs = base
  if (len > 7) fs *= 0.82
  if (len > 10) fs *= 0.7
  if (maxWidth > 0) {
    const perLine = Math.max(1, Math.ceil(len / 2))
    fs = Math.min(fs, maxWidth / perLine)
  }
  return Math.max(12, fs)
}

/** 支线/环线站名：优先单行放下（3 字站名在密排时也更清楚），放不下才折 2 行 */
function fitAuxFont(name, base, maxWidth) {
  const len = textLen(name)
  const oneLine = maxWidth / len
  if (oneLine >= 12) return Math.min(base, oneLine)
  const perLine = Math.max(1, Math.ceil(len / 2))
  return Math.max(12, Math.min(base, maxWidth / perLine))
}

/** 让一个以 center 为中心、宽 width 的盒子尽量落在 [pad, W-pad] 内 */
function edgeShift(center, width, W, pad = 6) {
  let shift = 0
  const left = center - width / 2
  const right = center + width / 2
  if (left < pad) shift = pad - left
  if (right + shift > W - pad) shift = W - pad - right
  return shift
}

/* ------------------------------------------------------------------ *
 * 线路 / 站点 / 支线 / 环线 数据归一化
 * ------------------------------------------------------------------ */

const lineView = computed(() => {
  const data = vm.value
  const raw = data.line && typeof data.line === 'object' ? data.line : {}
  const rawTerm = raw.terminus && typeof raw.terminus === 'object' ? raw.terminus : {}
  const terminal = data.terminal && typeof data.terminal === 'object' ? data.terminal : {}
  const fallbackColor = safeColor(data.themeColor, UI1_COLORS.linePink)
  return {
    no: String(raw.no || '17'),
    badgeCn: String(raw.badgeCn || (raw.no ? `${raw.no}号线` : '')),
    name: String(raw.name || data.lineName || '线路'),
    nameEn: String(raw.nameEn || ''),
    color: safeColor(raw.color, fallbackColor),
    terminus: {
      cn: String(rawTerm.cn || terminal.name || ui1Cn('terminus')),
      en: String(rawTerm.en || terminal.en || '')
    }
  }
})

const stationList = computed(() => {
  const list = Array.isArray(vm.value.stations) ? vm.value.stations : []
  return list.map((raw, index) => {
    const source = raw && typeof raw === 'object' ? raw : { name: raw == null ? '' : String(raw) }
    return {
      key: source.key != null ? source.key : (source.id != null ? source.id : index),
      index,
      name: String(source.name || source.stationName || source.cn || '--'),
      en: String(source.en || source.enName || source.nameEn || ''),
      xfer: Array.isArray(source.xfer) ? source.xfer : [],
      skip: source.skip === true,
      segmentColor: safeColor(source.segmentColor, ''),
      raw: source
    }
  })
})

/** 终点站序号：优先 vm.terminal（对象），其次 terminalIndex / termIdx / meta.termIdx */
const terminalIndex = computed(() => {
  const list = stationList.value
  if (!list.length) return -1
  const data = vm.value
  const terminal = data.terminal
  if (terminal && typeof terminal === 'object') {
    const byIndex = Number(terminal.index)
    if (Number.isInteger(byIndex) && byIndex >= 0 && byIndex < list.length) return byIndex
    if (terminal.key != null) {
      const byKey = list.findIndex((item) => String(item.key) === String(terminal.key))
      if (byKey >= 0) return byKey
    }
    if (terminal.name) {
      const byName = list.findIndex((item) => item.name === String(terminal.name))
      if (byName >= 0) return byName
    }
  }
  const meta = data.meta && typeof data.meta === 'object' ? data.meta : {}
  const candidates = [data.terminalIndex, data.termIdx, meta.termIdx]
  for (const value of candidates) {
    const num = Number(value)
    if (Number.isInteger(num) && num >= 0 && num < list.length) return num
  }
  return -1
})

/** 环线原始数据（vm.extras.loop） */
const loopRaw = computed(() => {
  const extras = vm.value.extras
  const raw = extras && typeof extras === 'object' ? extras.loop : null
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.stations) || !raw.stations.length) return null
  return raw
})

/** 环线里已经画了终点站时，主线上不再重复画「终点站」胶囊 */
const terminalOnMain = computed(() => {
  const idx = terminalIndex.value
  if (idx < 0) return -1
  const st = stationList.value[idx]
  const loop = loopRaw.value
  if (st && loop) {
    const stations = loop.stations.filter((item) => item && typeof item === 'object')
    const hasLoopTerminus = stations.some((item) => item.terminus === true)
    const sameName = stations.some((item) => String(item.name || '') === st.name)
    // 终点站位于环线上：由环线那一站显示胶囊（参考稿的「火车站」），主线不再重复
    if (hasLoopTerminus || sameName) return -1
  }
  return idx
})

function resolveFrom(rawFrom, list, fallback) {
  if (rawFrom && typeof rawFrom === 'object') {
    if (Number.isInteger(rawFrom.index)) return clamp(rawFrom.index, 0, list.length - 1)
    if (rawFrom.name) {
      const byName = list.findIndex((item) => item.name === String(rawFrom.name))
      if (byName >= 0) return byName
    }
    return fallback
  }
  if (typeof rawFrom === 'number' && Number.isFinite(rawFrom)) {
    return clamp(Math.round(rawFrom), 0, list.length - 1)
  }
  if (typeof rawFrom === 'string' && rawFrom.trim()) {
    const value = rawFrom.trim()
    if (/^-?\d+$/.test(value)) return clamp(Number(value), 0, list.length - 1)
    const byName = list.findIndex((item) => item.name === value)
    if (byName >= 0) return byName
  }
  return fallback
}

function normalizeAuxStation(raw, index) {
  const source = raw && typeof raw === 'object' ? raw : { name: raw == null ? '' : String(raw) }
  let badge = null
  const rawBadge = source.badge
  if (typeof rawBadge === 'string' && rawBadge.trim()) {
    badge = { label: rawBadge.trim(), color: UI1_COLORS.grayLine }
  } else if (rawBadge && typeof rawBadge === 'object') {
    const label = String(rawBadge.label != null ? rawBadge.label : (rawBadge.no != null ? rawBadge.no : (rawBadge.name || '')))
    if (label.trim()) badge = { label: label.trim(), color: safeColor(rawBadge.color, UI1_COLORS.grayLine) }
  }
  return {
    key: source.key != null ? source.key : (source.id != null ? source.id : 'aux-' + index),
    name: String(source.name || source.stationName || '--'),
    en: String(source.en || source.enName || ''),
    xfer: Array.isArray(source.xfer) ? source.xfer : [],
    terminus: source.terminus === true,
    note: typeof source.note === 'string' ? source.note.trim() : '',
    badge,
    raw: source
  }
}

const branchData = computed(() => {
  const extras = vm.value.extras
  const raw = extras && typeof extras === 'object' ? extras.branch : null
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.stations) || !raw.stations.length) return null
  const list = stationList.value
  if (!list.length) return null
  return {
    fromIndex: resolveFrom(raw.from, list, 0),
    color: safeColor(raw.color, UI1_COLORS.grayLine),
    stations: raw.stations.map(normalizeAuxStation)
  }
})

const loopData = computed(() => {
  const raw = loopRaw.value
  if (!raw) return null
  const list = stationList.value
  if (!list.length) return null
  return {
    fromIndex: resolveFrom(raw.from, list, list.length - 1),
    color: safeColor(raw.color, lineView.value.color),
    stations: raw.stations.map(normalizeAuxStation)
  }
})

/* ------------------------------------------------------------------ *
 * 排版计算
 * ------------------------------------------------------------------ */

const layout = computed(() => {
  const W = Math.max(320, box.w || DESIGN.w)
  const H = Math.max(200, box.h || DESIGN.h)
  const list = stationList.value
  const n = list.length
  if (!n) return { empty: true, W, H }

  const lineColor = lineView.value.color
  const branch = branchData.value
  const loop = loopData.value
  const extras = !!(branch || loop)

  // 尺寸缩放：横向按 1900 设计宽度（集成环境内容区实际为 448px 高，不能再按高度缩），
  // 只有内容区过矮时才整体收一点，避免纵向溢出。
  const xScale = clamp(W / DESIGN.w, 0.35, 2.4)
  const s = clamp(W / DESIGN.w, 0.5, 1.6) * clamp(H / 440, 0.72, 1)
  const dense = n <= 12 ? 1 : Math.max(0.46, 12 / n)
  const rotated = n > 24

  // 主线 / 圆点 / 文字的基准尺寸（比参考稿的 28/34/14 再放大约 15%）
  const lineScale = n <= 12 ? 1 : clamp(1 - (n - 12) * 0.012, 0.72, 1)
  const lineH = Math.max(8, 18 * s * lineScale)
  const nodeD = Math.max(14, 34 * s * (n <= 12 ? 1 : Math.max(0.5, 14 / n)))
  const whiteRing = Math.max(1.5, 2 * s)
  const grayRing = Math.max(2, 4 * s)
  const nodeOuter = nodeD + whiteRing * 2 + grayRing * 2
  const barW = Math.max(3, nodeD * 0.17)
  const barH = nodeD * 0.84
  const barGap = Math.max(2, barW * 0.85)
  const cnBase = Math.max(12, 32 * s * dense)
  const enFs = Math.max(8, 14 * s * Math.max(dense, 0.62))
  const nameGap = Math.max(3, 5 * s)
  const auxNodeD = Math.max(12, nodeD * 0.88)
  const auxNodeOuter = auxNodeD + whiteRing * 2 + grayRing * 2
  const auxBarW = Math.max(2.5, auxNodeD * 0.17)
  const auxBarH = auxNodeD * 0.84
  const auxBarGap = Math.max(2, auxBarW * 0.85)
  const auxCnBase = Math.max(12, 26 * s * Math.max(dense, 0.7))
  const auxEnFs = Math.max(8, 13 * s * Math.max(dense, 0.65))
  const auxNameGap = Math.max(3, 5 * s)
  const tagBase = clamp(34 * s * (n <= 12 ? 1 : Math.max(0.55, 14 / n)), 13, 34 * s)
  const tagGap = Math.max(2, 4 * s * (n > 24 ? 0.5 : 1))
  const tagRadius = Math.max(3, 4 * s)

  // 横向留白：左右各 40px；支线从首站引出时给左侧弯头让位，环线在右侧留转弯空间
  let marginL = 40 * xScale
  let marginR = 40 * xScale
  const branchElbow = Math.max(26, 48 * s)
  const loopGutter = loop ? Math.max(46, 78 * s) : 0
  marginR += loopGutter
  if (branch && branch.fromIndex === 0) marginL += branchElbow

  if (rotated) {
    // 斜排站名向右上方伸出；站数 > 24 时只显示中文，按中文投影留右侧空间
    let projection = 0
    for (const st of list) {
      const fs = fitNameFont(st.name, cnBase, 0)
      projection = Math.max(projection, textLen(st.name) * fs * 0.71)
    }
    marginR = Math.max(marginR, 40 * xScale + projection + 10 * s)
  }

  marginL = Math.min(marginL, W * 0.42)
  marginR = Math.min(marginR, W * 0.42)

  // 端部站名要能完整居中：按首/末站名的自然行宽补足左右留白，
  // 否则 12 站时首末站的 3~4 字站名会被迫折成两行。
  if (!rotated && n > 1) {
    const tentative = Math.max(24, (W - marginL - marginR) / (n - 1))
    const firstWidth = Math.min(
      textLen(list[0].name) * fitNameFont(list[0].name, cnBase, tentative - 8),
      tentative - 8
    )
    const lastWidth = Math.min(
      textLen(list[n - 1].name) * fitNameFont(list[n - 1].name, cnBase, tentative - 8),
      tentative - 8
    )
    marginL = Math.max(marginL, firstWidth / 2 + 10)
    marginR = Math.max(marginR, lastWidth / 2 + 10)
  }

  const span = Math.max(24, W - marginL - marginR)
  const spacing = n > 1 ? span / (n - 1) : 0
  const cell = n > 1 ? spacing : Math.min(260, W * 0.16)
  // 格子太窄时，支线/环线的英文会让站名块变高、明显拥挤，直接隐藏英文
  const auxEnVisible = !rotated && spacing >= 72 * s

  const xs = []
  for (let i = 0; i < n; i += 1) xs.push(n > 1 ? marginL + i * spacing : W / 2)

  // 纵向：主线在内容区约 42%，副线放下半部；整体略上移，给放大的文字留出底部空间。
  // 站数 > 24 时站名斜排、向上占位更多，无副线时整体下移一点保持视觉居中。
  const mainY = Math.round((extras ? 0.41 : (rotated ? 0.54 : 0.50)) * H * 10) / 10
  // 主线徽标行 → 留白 → 副线徽标行，盒子高度互不重叠
  const auxGapMin = nodeOuter + 2 * (8 * s) + 2 * tagBase + 12 * s
  const auxNameBlock = auxCnBase * 1.12 * 2 + 2 * s + auxEnFs * 1.2
  const auxMaxY = H - (auxNodeOuter / 2 + auxNameGap + auxNameBlock + 12 * s)
  const auxY = extras
    ? Math.round(clamp(mainY + Math.max(0.30 * H, auxGapMin), mainY + 80 * s, auxMaxY) * 10) / 10
    : null

  // ---- 主线线段 ----
  // station.segmentColor 表示「从该站出发的下一段」的贯通色（跨线运行）；
  // 未提供时沿用线路主色，不存在贯穿段时整条线同色。
  const segments = []
  if (n > 1) {
    for (let i = 0; i < n - 1; i += 1) {
      segments.push({
        style: {
          left: xs[i] + 'px',
          top: mainY - lineH / 2 + 'px',
          width: Math.max(0.5, xs[i + 1] - xs[i]) + 'px',
          height: lineH + 'px',
          background: list[i].segmentColor || lineColor
        }
      })
    }
  } else {
    segments.push({
      style: {
        left: W / 2 - 70 * s + 'px',
        top: mainY - lineH / 2 + 'px',
        width: 140 * s + 'px',
        height: lineH + 'px',
        background: lineColor
      }
    })
  }

  // ---- 环线几何：末站向右 → 向下 → 向左，站名排布在下方一行 ----
  let loopGeo = null
  if (loop) {
    const count = loop.stations.length
    const rightX = xs[n - 1]
    const minLeft = 40 * xScale + 40
    // 环线站数很多时按可用宽度压缩间距，宁可变密也不越出画布
    const gap = count > 1
      ? Math.max(0, Math.min(spacing, (rightX - minLeft) / (count - 1)))
      : 0
    const lx = []
    for (let i = 0; i < count; i += 1) lx.push(rightX - (count - 1 - i) * gap)
    const turnX = Math.min(W - lineH / 2 - 6, rightX + Math.max(42, 62 * s))
    loopGeo = {
      fromX: xs[loop.fromIndex],
      xs: lx,
      gap,
      leftX: lx[0],
      rightX,
      turnX
    }
  }

  // ---- 支线几何：默认先向下、再向右，并给环线让出左侧空间 ----
  let branchGeo = null
  if (branch) {
    const count = branch.stations.length
    const fromX = xs[branch.fromIndex]
    // 有环线时，支线不能越过环线最左端；没有环线时留出右侧留白
    const rightLimit = loopGeo
      ? loopGeo.leftX - Math.max(34 * s, spacing * 0.5)
      : W - 34 * xScale
    const leftLimit = 40 * xScale + 24
    const minStep = Math.max(26, 30 * s)
    const canGoRight = count <= 1 || (rightLimit - fromX) >= minStep * (count - 1)
    const dir = canGoRight ? 1 : -1
    let gap = spacing
    if (count > 1) {
      const available = dir > 0 ? (rightLimit - fromX) : (fromX - leftLimit)
      gap = Math.min(spacing, Math.max(minStep, available / (count - 1)))
    }
    const bx = []
    for (let i = 0; i < count; i += 1) {
      bx.push(dir > 0 ? fromX + i * gap : fromX - i * gap)
    }
    const elbowX = fromX - dir * Math.min(branchElbow, 70 * s)
    branchGeo = {
      dir,
      fromX,
      xs: bx,
      gap,
      elbowX,
      endX: bx[count - 1],
      right: Math.max(...bx),
      left: Math.min(...bx)
    }
  }

  // ---- 终点站胶囊：12 站时约 76×32，高密度时按格子宽度收缩 ----
  const pillScale = clamp(cell / 150, 0.58, 1)
  const pillW = 76 * s * pillScale
  const pillH = 32 * s * pillScale
  const pillFs = clamp(pillH * 0.46, 8, 15 * s)

  function makeBadge(tagWidth, tagHeight, radius, color, label, muted) {
    return {
      kind: 'badge',
      label,
      muted: !!muted,
      style: {
        width: tagWidth + 'px',
        height: tagHeight + 'px',
        borderRadius: radius + 'px',
        background: color,
        fontSize: Math.max(9, tagWidth * (textLen(label) > 1 ? 0.5 : 0.56)) + 'px'
      }
    }
  }

  function makePillTag(label, background, color) {
    return {
      kind: 'pill',
      label,
      style: {
        width: pillW + 'px',
        height: pillH + 'px',
        borderRadius: pillH / 2 + 'px',
        background,
        color,
        fontSize: pillFs + 'px'
      }
    }
  }

  /** 一组换乘徽标：最多 3 个横排，放不下时末尾用 +N 收敛；只剩 1 格时优先显示第一条线路 */
  function buildTransferTags(station, maxWidth) {
    const all = resolveUi1Transfers(station.raw || station, 99)
    if (!all.length) return []
    const fit = clamp(Math.floor((maxWidth + tagGap) / (tagBase + tagGap)), 1, 3)
    const shown = []
    let extra = 0
    if (all.length > fit) {
      if (fit >= 2) {
        for (let i = 0; i < fit - 1; i += 1) shown.push(all[i])
        extra = all.length - shown.length
      } else {
        // 格子只够放 1 个徽标时，显示第一条换乘线，不显示 +N（否则会挤出格子）
        shown.push(all[0])
      }
    } else {
      for (const item of all) shown.push(item)
    }
    const tags = shown.map((item) => makeBadge(tagBase, tagBase, tagRadius, item.color, item.no, item.suspended))
    if (extra > 0) {
      tags.push(makeBadge(tagBase, tagBase, tagRadius, UI1_COLORS.faintText, '+' + extra, false))
    }
    return tags
  }

  function rowWidth(tags) {
    return tags.reduce((sum, tag) => sum + (tag.kind === 'pill' ? pillW : tagBase), 0) + tagGap * Math.max(0, tags.length - 1)
  }

  // ---- 站点对象 ----
  const stops = []

  function makeNodeStyle(diameter, fill, gap) {
    return {
      width: diameter + whiteRing * 2 + 'px',
      height: diameter + whiteRing * 2 + 'px',
      border: whiteRing + 'px solid #FFFFFF',
      background: fill,
      boxShadow: '0 0 0 ' + grayRing + 'px ' + UI1_COLORS.greenRing,
      gap: (gap == null ? barGap : gap) + 'px'
    }
  }

  function makeStopName(text, en, options) {
    const { fs, enSize, maxWidth, isRotated, shift, outer, below } = options
    const style = {}
    if (isRotated) {
      style.left = '2px'
      style.bottom = outer / 2 + nameGap + 'px'
      style.transformOrigin = 'left bottom'
      style.transform = 'rotate(-45deg)'
      style.whiteSpace = 'nowrap'
    } else if (below) {
      style.left = shift + 'px'
      style.top = outer / 2 + auxNameGap + 'px'
      style.width = maxWidth + 'px'
      style.transform = 'translateX(-50%)'
    } else {
      style.left = shift + 'px'
      style.bottom = outer / 2 + nameGap + 'px'
      style.width = maxWidth + 'px'
      style.transform = 'translateX(-50%)'
    }
    return {
      text,
      en,
      rotated: !!isRotated,
      below: !!below,
      style,
      cnStyle: { fontSize: fs + 'px' },
      enStyle: { fontSize: enSize + 'px' }
    }
  }

  function makeTagsStyle(tags, x, side, outer) {
    const width = rowWidth(tags)
    const shift = edgeShift(x, width, W, 6)
    const offset = outer / 2 + Math.max(6, 8 * s) + 'px'
    return {
      left: shift + 'px',
      transform: 'translateX(-50%)',
      gap: tagGap + 'px',
      [side === 'above' ? 'bottom' : 'top']: offset
    }
  }

  // 主线站点
  for (let i = 0; i < n; i += 1) {
    const st = list[i]
    const x = xs[i]
    const labelWidth = rotated
      ? 0
      : Math.max(34, Math.min(cell - 6, 2 * (x - 8), 2 * (W - x - 8)))
    const fs = fitNameFont(st.name, cnBase, labelWidth)
    const shift = rotated ? 0 : edgeShift(x, labelWidth, W, 6)
    const isTerminal = i === terminalOnMain.value

    const tags = isTerminal
      ? [makePillTag(ui1Cn('terminus'), UI1_COLORS.green, '#FFFFFF')]
      : buildTransferTags(st, labelWidth || cell)

    // 石芽岭这类「支线引出处」画一根支线色竖条，视觉上形成十字
    const bars = []
    if (branch && branch.fromIndex === i) {
      bars.push({
        width: barW + 'px',
        height: barH + 'px',
        borderRadius: barW / 2 + 'px',
        background: branch.color
      })
    } else {
      const transfers = resolveUi1Transfers(st.raw || st, 2)
      for (const item of transfers) {
        bars.push({
          width: barW + 'px',
          height: barH + 'px',
          borderRadius: barW / 2 + 'px',
          background: item.color
        })
      }
    }

    stops.push({
      id: 'main-' + st.key + '-' + i,
      x,
      y: mainY,
      node: { style: makeNodeStyle(nodeD, UI1_COLORS.green) },
      pill: null,
      bars,
      name: makeStopName(st.name, rotated ? '' : st.en, {
        fs,
        enSize: enFs,
        maxWidth: labelWidth,
        isRotated: rotated,
        shift,
        outer: nodeOuter,
        below: false
      }),
      tags,
      tagSide: 'below',
      tagsStyle: tags.length ? makeTagsStyle(tags, x, 'below', nodeOuter) : null
    })
  }

  // 支线站点
  if (branchGeo) {
    branch.stations.forEach((st, i) => {
      const x = branchGeo.xs[i]
      const labelWidth = Math.max(30, Math.min(branchGeo.gap - 2, 2 * (x - 8), 2 * (W - x - 8)))
      const fs = fitAuxFont(st.name, auxCnBase, labelWidth)
      const shift = edgeShift(x, labelWidth, W, 6)
      const noteText = st.note || ''
      const tags = st.badge
        ? [makeBadge(tagBase, tagBase, tagRadius, st.badge.color, st.badge.label, false)]
        : []
      const pill = noteText
        ? {
            label: noteText,
            style: {
              height: pillH + 'px',
              minWidth: Math.max(40, textLen(noteText) * pillFs + 16 * s) + 'px',
              borderRadius: '999px',
              padding: '0 ' + Math.max(5, 8 * s) + 'px',
              background: UI1_COLORS.grayDot,
              color: '#2B2B2B',
              border: Math.max(1.5, 2.5 * s) + 'px solid ' + UI1_COLORS.greenRing,
              fontSize: pillFs + 'px'
            }
          }
        : null
      stops.push({
        id: 'branch-' + (st.key != null ? st.key : i) + '-' + i,
        x,
        y: auxY,
        node: pill ? null : { style: makeNodeStyle(auxNodeD, UI1_COLORS.grayDot, auxBarGap) },
        pill,
        bars: [],
        name: makeStopName(st.name, auxEnVisible ? st.en : '', {
          fs,
          enSize: auxEnFs,
          maxWidth: labelWidth,
          isRotated: false,
          shift,
          outer: auxNodeOuter,
          below: true
        }),
        tags,
        tagSide: 'above',
        tagsStyle: tags.length ? makeTagsStyle(tags, x, 'above', auxNodeOuter) : null
      })
    })
  }

  // 环线站点
  if (loopGeo) {
    loop.stations.forEach((st, i) => {
      const x = loopGeo.xs[i]
      const labelWidth = Math.max(30, Math.min(loopGeo.gap - 2, 2 * (x - 8), 2 * (W - x - 8)))
      const fs = fitAuxFont(st.name, auxCnBase, labelWidth)
      const shift = edgeShift(x, labelWidth, W, 6)
      const tags = buildTransferTags(st, Math.max(labelWidth, loopGeo.gap - 1))
      const bars = st.terminus
        ? []
        : resolveUi1Transfers(st.raw || st, 2).map((item) => ({
            width: auxBarW + 'px',
            height: auxBarH + 'px',
            borderRadius: auxBarW / 2 + 'px',
            background: item.color
          }))
      const pill = st.terminus
        ? {
            label: ui1Cn('terminus'),
            style: {
              width: pillW + 'px',
              height: pillH + 'px',
              borderRadius: pillH / 2 + 'px',
              background: UI1_COLORS.green,
              color: '#FFFFFF',
              fontSize: pillFs + 'px'
            }
          }
        : null
      stops.push({
        id: 'loop-' + (st.key != null ? st.key : i) + '-' + i,
        x,
        y: auxY,
        node: pill ? null : { style: makeNodeStyle(auxNodeD, UI1_COLORS.green, auxBarGap) },
        pill,
        bars,
        name: makeStopName(st.name, auxEnVisible ? st.en : '', {
          fs,
          enSize: auxEnFs,
          maxWidth: labelWidth,
          isRotated: false,
          shift,
          outer: auxNodeOuter,
          below: true
        }),
        tags,
        tagSide: 'above',
        tagsStyle: tags.length ? makeTagsStyle(tags, x, 'above', auxNodeOuter) : null
      })
    })
  }

  // ---- 支线 / 环线折线 ----
  const paths = []
  function elbowPath(fromX, y0, y1, cornerX, endX) {
    const signX = Math.sign(fromX - cornerX) || 1
    const signEnd = Math.sign(endX - cornerX) || 1
    const radius = Math.max(4, Math.min(28 * s, Math.abs(fromX - cornerX) - 2, (y1 - y0) / 2 - 2))
    return [
      'M ' + fromX.toFixed(1) + ' ' + y0.toFixed(1),
      'L ' + (cornerX + signX * radius).toFixed(1) + ' ' + y0.toFixed(1),
      'Q ' + cornerX.toFixed(1) + ' ' + y0.toFixed(1) + ' ' + cornerX.toFixed(1) + ' ' + (y0 + radius).toFixed(1),
      'L ' + cornerX.toFixed(1) + ' ' + (y1 - radius).toFixed(1),
      'Q ' + cornerX.toFixed(1) + ' ' + y1.toFixed(1) + ' ' + (cornerX + signEnd * radius).toFixed(1) + ' ' + y1.toFixed(1),
      'L ' + endX.toFixed(1) + ' ' + y1.toFixed(1)
    ].join(' ')
  }

  if (branchGeo) {
    paths.push({
      d: elbowPath(branchGeo.fromX, mainY, auxY, branchGeo.elbowX, branchGeo.endX),
      color: branch.color,
      width: lineH
    })
  }
  if (loopGeo) {
    const y0 = mainY
    const y1 = auxY
    const turnX = loopGeo.turnX
    const radius = Math.max(4, Math.min(28 * s, (y1 - y0) / 2 - 2, turnX - loopGeo.rightX - 2))
    const d = [
      'M ' + loopGeo.fromX.toFixed(1) + ' ' + y0.toFixed(1),
      'L ' + (turnX - radius).toFixed(1) + ' ' + y0.toFixed(1),
      'Q ' + turnX.toFixed(1) + ' ' + y0.toFixed(1) + ' ' + turnX.toFixed(1) + ' ' + (y0 + radius).toFixed(1),
      'L ' + turnX.toFixed(1) + ' ' + (y1 - radius).toFixed(1),
      'Q ' + turnX.toFixed(1) + ' ' + y1.toFixed(1) + ' ' + (turnX - radius).toFixed(1) + ' ' + y1.toFixed(1),
      'L ' + loopGeo.leftX.toFixed(1) + ' ' + y1.toFixed(1)
    ].join(' ')
    paths.push({ d, color: loop.color, width: lineH })
  }

  // ---- 装饰箭头 ----
  let arrow = null
  if (n >= 2) {
    const arrowW = Math.min(58 * s, Math.max(26, spacing * 0.34))
    const arrowH = arrowW * 0.44
    arrow = {
      w: arrowW,
      h: arrowH,
      color: UI1_COLORS.orange,
      stroke: Math.max(2.2, 3 * s),
      style: {
        left: (xs[0] + xs[1]) / 2 - arrowW / 2 + 'px',
        top: mainY - arrowH / 2 + 'px'
      }
    }
  }

  const title = lineView.value.name || '线路'
  return {
    empty: false,
    W,
    H,
    rotated,
    lineH,
    mainY,
    auxY,
    segments,
    paths,
    stops,
    arrow,
    ariaLabel: title + '线路全图，共 ' + n + ' 站'
  }
})

const ariaLabel = computed(() => (layout.value.empty ? ui1Cn('noData') : layout.value.ariaLabel))
</script>

<style scoped>
.ro {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: var(--ui1-page-bg, #efefef);
  color: var(--ui1-text, #1a1a1a);
  font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  user-select: none;
}

.ro-svg {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.ro-line {
  position: absolute;
  border-radius: 0;
  pointer-events: none;
}

.ro-arrow {
  position: absolute;
  z-index: 3;
  pointer-events: none;
}

.ro-stop {
  position: absolute;
  width: 0;
  height: 0;
  z-index: 4;
}

/* 圆点：绿/灰填充 + 白色内缝 + 灰色外环（外环用 box-shadow 画） */
.ro-node {
  position: absolute;
  left: 0;
  top: 0;
  box-sizing: border-box;
  border-radius: 50%;
  background-clip: padding-box;
  display: flex;
  align-items: center;
  justify-content: center;
  transform: translate(-50%, -50%);
  z-index: 4;
}

.ro-bar {
  display: block;
  flex: 0 0 auto;
}

/* 终点站 / 始发站胶囊（替换圆点，压在线上） */
.ro-pill-node {
  position: absolute;
  left: 0;
  top: 0;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  font-weight: 800;
  letter-spacing: 0.5px;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.9);
  transform: translate(-50%, -50%);
  z-index: 5;
}

/* 站名：默认在圆点上方、水平居中；宽度由 JS 计算 */
.ro-name {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 1px;
  text-align: center;
  line-height: 1;
  z-index: 3;
  pointer-events: none;
}

.ro-name.is-below {
  justify-content: flex-start;
}

.ro-name.is-rotated {
  align-items: flex-start;
  justify-content: flex-start;
  text-align: left;
  transform-origin: left bottom;
}

.ro-name-cn {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  max-width: 100%;
  color: #1a1a1a;
  font-weight: 800;
  line-height: 1.12;
  word-break: break-word;
}

.ro-name.is-rotated .ro-name-cn {
  display: block;
  max-width: none;
  -webkit-line-clamp: unset;
  white-space: nowrap;
}

.ro-name-en {
  display: block;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: #5a5a5a;
  font-weight: 700;
  line-height: 1.18;
  letter-spacing: 0.2px;
}

.ro-name.is-rotated .ro-name-en {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 徽标行 */
.ro-tags {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 4px;
  z-index: 5;
  pointer-events: none;
}

.ro-tag {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  box-sizing: border-box;
  color: #ffffff;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16);
  white-space: nowrap;
}

.ro-tag.is-muted {
  opacity: 0.5;
}

.ro-tag--pill {
  color: #ffffff;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.18);
}

/* 空数据占位 */
.ro-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.ro-empty-mark {
  width: 96px;
  height: 10px;
  border-radius: 5px;
  opacity: 0.85;
  margin-bottom: 6px;
}

.ro-empty-title {
  font-size: 34px;
  font-weight: 900;
  letter-spacing: 2px;
  color: #3a3a3a;
}

.ro-empty-sub {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #8c8c8c;
}
</style>
