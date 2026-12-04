/**
 * 站点音频播放结束事件总线（模块级单例，零 UI / Pinia 依赖）。
 *
 * 生产者：src/composables/useStationAudio.js
 *   —— 只有当一次 arrive / depart 的串行播放队列“真正播完”时才 emit；
 *      被手动停止（stopCurrentPlayback / 新会话打断 / 会话被 abort）时不会 emit。
 *
 * 消费者：src/composables/useDisplayAudioSwitch.js（显示器 2 / 显示器 4 切页）
 *   以及任何需要感知“出站音频播完”的运行时代码。
 *
 * 事件负载：
 *   { type: 'arrive' | 'depart', idx: number, sessionId?: number }
 *
 * 用法：
 *   const off = onStationAudioEnd((evt) => { ... })
 *   off() // 取消订阅
 */

/** 事件名常量，避免各调用点硬编码字符串 */
export const STATION_AUDIO_END_EVENT = 'station-audio-end'

/** @type {Set<(payload: { type: 'arrive'|'depart', idx: number, sessionId?: number }) => void>} */
const listeners = new Set()

/**
 * 广播“一次进/出站音频播放结束”。
 * 监听方抛错不会影响其它监听方，也不会冒泡到音频播放队列。
 * @param {{ type?: string, idx?: number, sessionId?: number }} payload
 */
export function emitStationAudioEnd(payload) {
  const type = payload && payload.type === 'depart' ? 'depart' : 'arrive'
  const rawIdx = payload ? Number(payload.idx) : NaN
  const evt = {
    type,
    idx: Number.isFinite(rawIdx) ? rawIdx : -1,
    sessionId: payload && Number.isFinite(Number(payload.sessionId)) ? Number(payload.sessionId) : 0
  }
  // 复制一份，避免监听器在回调里增删订阅导致遍历异常
  const snapshot = Array.from(listeners)
  for (const fn of snapshot) {
    try {
      fn(evt)
    } catch (err) {
      console.warn('[stationAudioEvents] 监听器执行失败:', err)
    }
  }
}

/**
 * 订阅“进/出站音频播放结束”事件。
 * @param {(payload: { type: 'arrive'|'depart', idx: number, sessionId?: number }) => void} cb
 * @returns {() => void} 取消订阅函数
 */
export function onStationAudioEnd(cb) {
  if (typeof cb !== 'function') return () => {}
  listeners.add(cb)
  let active = true
  return () => {
    if (!active) return
    active = false
    listeners.delete(cb)
  }
}

/** 当前订阅数（调试用） */
export function getStationAudioEndListenerCount() {
  return listeners.size
}

/** 清空全部订阅（仅用于测试 / 热更新兜底） */
export function clearStationAudioEndListeners() {
  listeners.clear()
}
