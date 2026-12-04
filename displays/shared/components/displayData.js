// 显示端共用的数据取值工具（纯函数，容错字符串/对象两种站点结构）
//
// SYNC 消息里的站点历史上出现过 `{ name, en }`、`{ stationName }`、纯字符串等写法，
// display-1/2/3 各自做了一套容错。新显示端直接用这里，避免再抄一遍。

import { shortenLineNameForTag } from '../runtime/text.js'

export const DEFAULT_THEME_COLOR = '#00b894'

/**
 * 规范化单个站点。
 * @param {*} station 原始站点（字符串或对象）
 * @param {number} index 序号
 * @returns {{key:string|number,index:number,name:string,en:string,xfer:Array,skip:boolean,expressStop:boolean}}
 */
export function normalizeStation(station, index) {
  const source = station && typeof station === 'object' ? station : {}
  const name = typeof station === 'string'
    ? station
    : (source.name || source.stationName || source.cn || '--')
  const en = typeof station === 'string' ? '' : (source.en || source.enName || source.nameEn || '')
  return {
    key: source.id ?? source.originalIndex ?? index,
    index,
    name: name || '--',
    en: en || '',
    xfer: Array.isArray(source.xfer) ? source.xfer : [],
    door: source.door || '',
    skip: source.skip === true,
    expressStop: source.expressStop === true
  }
}

/**
 * 取 appData 里的站点数组并规范化。
 * @param {object|null|undefined} appData
 * @returns {Array} 规范化后的站点列表
 */
export function resolveStations(appData) {
  const list = appData && Array.isArray(appData.stations) ? appData.stations : []
  return list.map((station, index) => normalizeStation(station, index))
}

/** 线路主题色（meta.themeColor，非字符串/空值回退为绿色）。 */
export function resolveThemeColor(appData) {
  const meta = appData && typeof appData.meta === 'object' && appData.meta ? appData.meta : {}
  const raw = meta.themeColor
  return typeof raw === 'string' && raw.trim() ? raw.trim() : DEFAULT_THEME_COLOR
}

/** 线路名称（meta.lineName / meta.line）。 */
export function resolveLineName(appData) {
  const meta = appData && typeof appData.meta === 'object' && appData.meta ? appData.meta : {}
  return meta.lineName || meta.line || '--'
}

/**
 * 换乘标签：把 { line: '1号线', color } 转成 { label: '1', color }。
 * @param {object} station 规范化站点
 * @param {number} [max=2] 最多取几个
 */
export function resolveTransferChips(station, max = 2) {
  const list = station && Array.isArray(station.xfer) ? station.xfer : []
  return list.slice(0, Math.max(0, max)).map((item) => {
    if (typeof item === 'string') {
      return { label: shortenLineNameForTag(item) || item, color: '#8a8a8a', suspended: false }
    }
    const line = item && (item.line || item.name || item.shortName) ? String(item.line || item.name || item.shortName) : ''
    return {
      label: shortenLineNameForTag(line) || line || '换乘',
      color: (item && item.color) || '#8a8a8a',
      suspended: !!(item && (item.suspended === true || item.status === 'suspended'))
    }
  })
}

/**
 * 根据实时状态推导「当前站 / 下一站」序号。
 * @param {{idx?:number,state?:number}|null} rtState
 * @param {Array} stations 规范化站点列表
 * @param {object} appData 用于读取方向
 */
export function resolveCurrentNext(rtState, stations, appData) {
  const count = stations.length
  const meta = appData && typeof appData.meta === 'object' && appData.meta ? appData.meta : {}
  const dirType = String(meta.dirType || meta.direction || 'up')
  const down = /down|inner/i.test(dirType)
  const rawIdx = rtState && typeof rtState.idx === 'number' ? rtState.idx : NaN
  // idx 无效（缺省 / -1 / 越界）时保持 -1，不要静默夹到首站，否则会误显示"当前站"
  const currentIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < count ? rawIdx : -1
  let nextIndex = -1
  if (currentIndex >= 0) {
    const step = down ? -1 : 1
    for (let i = currentIndex + step; i >= 0 && i < count; i += step) {
      const station = stations[i]
      // 跳停站不作为"下一站"（与 display-1 的 getNextValidSt 行为一致）
      if (!station || station.skip === true) continue
      nextIndex = i
      break
    }
  }
  return { currentIndex, nextIndex, down, dirType }
}
