// 线路音频可用性检测
//
// 音频联动（出站音频播完 → 切线路全图）只有在“线路确实有站点音频”时才有意义：
// 没有音频的线路不会产生播放结束事件，白屏页会一直停住。这里用结构化扫描判断
// `station.stationAudio` / `meta.commonAudio` 里是否存在任何可播放配置（URL/数组）。
//
// 注意：只做“有没有”的粗粒度判断，具体的方言/进站/出站筛选仍由 useStationAudio 负责。

function hasAudioEntries(value, depth = 0) {
  if (value == null || depth > 8) return false
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'string') return value.trim().length > 0
  if (typeof value === 'object') {
    return Object.keys(value).some((key) => hasAudioEntries(value[key], depth + 1))
  }
  return false
}

/**
 * 当前线路是否有站点音频（任一站点或公共音频）。
 * @param {object|null|undefined} appData 线路数据（{ meta, stations }）
 * @returns {boolean}
 */
export function lineHasStationAudio(appData) {
  if (!appData || typeof appData !== 'object') return false
  const stations = Array.isArray(appData.stations) ? appData.stations : []
  if (stations.some((station) => station && hasAudioEntries(station.stationAudio))) return true
  const meta = appData.meta && typeof appData.meta === 'object' ? appData.meta : {}
  return hasAudioEntries(meta.commonAudio) || hasAudioEntries(meta.dynamicAudio)
}
