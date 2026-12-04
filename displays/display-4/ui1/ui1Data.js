// UI 1.0（深圳地铁 17 号线风格）数据适配层
//
// 输入仍是 DisplayHost 注入的 appData / rtState（经 DisplayWindow 组装成 vm），
// 这里把「线路徽标 / 终点站 / 换乘 / 出口 / 编组 / 局部线路窗口 / 支线」整理成三屏可直接使用的结构。

import { UI1_COLORS } from './ui1Tokens.js'
import { shortenLineNameForTag } from '../../shared/runtime/text.js'

/**
 * 线路信息：{ no, name, nameEn, color, terminus: { cn, en } }
 * meta 可覆盖：lineName / lineNameEn / lineNo / themeColor / terminus
 */
export function resolveUi1Line(appData, stations) {
  const meta = appData && typeof appData.meta === 'object' && appData.meta ? appData.meta : {}
  const lineName = String(meta.lineName || '17号线')
  const match = lineName.match(/(\d+)\s*号?线?/)
  const no = String(meta.lineNo || (match ? match[1] : lineName))
  const nameEn = String(meta.lineNameEn || (match ? `Line ${match[1]}` : ''))
  const color = typeof meta.themeColor === 'string' && meta.themeColor.trim()
    ? meta.themeColor.trim()
    : UI1_COLORS.linePink
  const terminus = meta.terminus && typeof meta.terminus === 'object' ? meta.terminus : {}
  const last = Array.isArray(stations) && stations.length ? stations[stations.length - 1] : null
  return {
    no,
    badgeCn: match ? `${no}号线` : lineName,
    name: lineName,
    nameEn,
    color,
    terminus: {
      cn: String(terminus.cn || (last ? last.name : '终点站')),
      en: String(terminus.en || (last ? last.en : ''))
    }
  }
}

/**
 * 换乘线路：最多 max 条，返回 [{ no, name, color, suspended }]
 * 例如 { line: '5号线', color: '#7B4FA0' } -> { no: '5', name: '5号线', color, suspended:false }
 */
export function resolveUi1Transfers(station, max = 3) {
  const list = station && Array.isArray(station.xfer) ? station.xfer : []
  return list.slice(0, Math.max(0, max)).map((item) => {
    if (typeof item === 'string') {
      const label = shortenLineNameForTag(item) || item
      return { no: label, name: item, color: UI1_COLORS.grayLine, suspended: false }
    }
    const rawName = String((item && (item.line || item.name)) || '')
    const label = shortenLineNameForTag(rawName) || rawName || '换乘'
    return {
      no: label,
      name: rawName || label,
      color: (item && item.color) || UI1_COLORS.grayLine,
      suspended: !!(item && (item.suspended === true || item.status === 'suspended'))
    }
  })
}

/** 屏幕类型：arrival（停靠站）/ next（下一站）/ overview（线路全图） */
export function resolveUi1Screen(rtState, forced) {
  const raw = String(forced || '')
  if (raw === 'arrival' || raw === 'next' || raw === 'overview') return raw
  const state = Number(rtState && rtState.state)
  if (state === 0) return 'arrival'
  if (state === 2) return 'overview'
  return 'next'
}

/**
 * 编组信息：{ cars: 6, current: 3, doorSide: 'right' }
 * meta.formation / station.formation 可覆盖（cars 1–12，current 1-based）。
 */
export function resolveUi1Formation(appData, station) {
  const meta = appData && typeof appData.meta === 'object' && appData.meta ? appData.meta : {}
  const raw = (station && station.formation) || meta.formation || {}
  const carsRaw = Number(raw.cars)
  const cars = Number.isInteger(carsRaw) ? Math.min(12, Math.max(1, carsRaw)) : 6
  const currentRaw = Number(raw.current)
  const current = Number.isInteger(currentRaw) ? Math.min(cars, Math.max(1, currentRaw)) : Math.min(3, cars)
  const doorSide = raw.doorSide || (station && station.door) || 'right'
  return { cars, current, doorSide }
}

/**
 * 出口信息：默认 A/B/C/D 四个口，station.exits 可覆盖。
 * 每项：{ code:'A', color:'#F5A623', facilities:['escalator','elevator','stairs'], text:'XXXXXXX (X)' }
 */
export function resolveUi1Exits(station) {
  const raw = station && Array.isArray(station.exits) ? station.exits : null
  if (raw && raw.length) {
    return raw.map((item, index) => ({
      code: String((item && item.code) || String.fromCharCode(65 + index)),
      color: (item && item.color) || UI1_COLORS.orange,
      facilities: (item && Array.isArray(item.facilities)) ? item.facilities : ['escalator'],
      text: String((item && item.text) || 'XXXXXXX')
    }))
  }
  return [
    { code: 'A', color: UI1_COLORS.orange, facilities: ['escalator', 'escalator'], text: 'XXXXXXX (X)' },
    { code: 'B', color: UI1_COLORS.orange, facilities: ['escalator', 'escalator'], text: 'XXXXXXX' },
    { code: 'C', color: UI1_COLORS.orange, facilities: ['elevator', 'stairs', 'escalator', 'escalator'], text: 'XXXXXXX (X)' },
    { code: 'D', color: UI1_COLORS.orange, facilities: ['escalator', 'escalator'], text: 'XXXXXXX' }
  ]
}

/**
 * 局部线路窗口：以 focusIndex 为中心，前后各取若干站。
 * 返回 { start, items: [{ station, index, state: 'passed'|'focus'|'upcoming' }] }
 */
export function resolveLocalWindow(stations, focusIndex, before = 2, after = 2) {
  const list = Array.isArray(stations) ? stations : []
  if (!list.length || !Number.isInteger(focusIndex) || focusIndex < 0) {
    return { start: 0, items: [] }
  }
  const start = Math.max(0, Math.min(focusIndex - before, list.length - (before + after + 1)))
  const end = Math.min(list.length - 1, start + before + after)
  const items = []
  for (let i = Math.max(0, start); i <= end; i += 1) {
    items.push({
      station: list[i],
      index: i,
      state: i < focusIndex ? 'passed' : (i === focusIndex ? 'focus' : 'upcoming')
    })
  }
  return { start, items }
}

/** 线路全图的支线/环线（可选）：meta.branch / meta.loop 原样返回 */
export function resolveUi1Extras(appData) {
  const meta = appData && typeof appData.meta === 'object' && appData.meta ? appData.meta : {}
  return {
    branch: meta.branch && typeof meta.branch === 'object' ? meta.branch : null,
    loop: meta.loop && typeof meta.loop === 'object' ? meta.loop : null
  }
}
