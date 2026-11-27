// PIDS Pinia store 单元测试
// 运行：node --test scripts/pids-store.test.mjs
//
// 说明：Node 24 默认开启 type stripping，可直接 import ../src/stores/pids.ts；
// 未使用 enum/namespace 等不可擦除语法，因此无需额外构建配置（不修改 tsconfig/package.json）。
// 测试环境没有 Electron 渲染进程的 localStorage，这里用内存实现替代，不引入新依赖。
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createPinia, setActivePinia } from 'pinia'
import { isReactive } from 'vue'

import { usePidsStore, normalizeLoadedLine } from '../src/stores/pids.ts'

const STORE_KEY = 'pids_global_store_v1'
const PATH_KEY = 'pids_line_path_map_v1'

// 最小 localStorage 替身；pids.ts 直接引用全局 localStorage。
const memory = new Map()
globalThis.localStorage = {
  getItem(key) {
    return memory.has(key) ? memory.get(key) : null
  },
  setItem(key, value) {
    memory.set(key, String(value))
  },
  removeItem(key) {
    memory.delete(key)
  },
  clear() {
    memory.clear()
  }
}

const createdStores = []

function freshStore() {
  // 每个用例用独立 pinia，避免 store 单例状态串扰。
  setActivePinia(createPinia())
  const store = usePidsStore()
  createdStores.push(store)
  return store
}

// store 会打开 BroadcastChannel；Node 测试进程需要主动关闭才能退出。
after(() => {
  for (const store of createdStores) {
    try {
      store.bcWrap.bc?.close?.()
    } catch (e) {
      // 忽略关闭失败
    }
  }
})

test('默认初始化：无持久化数据时加载内置线路', () => {
  memory.clear()
  const store = freshStore()
  const state = store.state

  assert.equal(state.store.cur, 0)
  assert.equal(state.store.list.length, 11)
  assert.equal(state.appData, state.store.list[0])
  assert.equal(state.appData.meta.lineName, '上海地铁2号线')
  assert.equal(state.appData.stations.length, 31)

  assert.deepEqual({ ...state.rt }, { idx: 0, state: 0 })
  assert.equal(state.isRec, false)
  assert.equal(state.recTimer, null)
  assert.equal(state.DEF.meta.lineName, '上海地铁2号线')
  assert.equal(state.currentFilePath, null)
  assert.deepEqual(state.lineNameToFilePath, {})
  assert.equal(state.currentFolderId, 'default')
  assert.deepEqual(state.folders, [])

  // 内置线路是深拷贝（旧版 JSON.parse(JSON.stringify(DEF)) 的引用语义）。
  assert.notEqual(state.store.list[0], state.DEF)

  // state 是普通响应式对象，调用点直接赋值仍然生效。
  assert.ok(isReactive(state))
  const firstLine = state.store.list[0]
  state.appData = state.store.list[2]
  state.rt.idx = 7
  assert.equal(state.appData, state.store.list[2])
  assert.equal(state.rt.idx, 7)
  state.appData = firstLine
  state.rt.idx = 0

  // 单例：重复调用返回同一个 store/state。
  assert.equal(usePidsStore(), store)
  assert.equal(usePidsStore().state, state)

  // 兼容包装依赖的 bcWrap/bcOn/bcPost 暴露方式。
  assert.equal(typeof store.bcWrap.post, 'function')
  assert.equal(typeof store.bcWrap.onMessage, 'function')
  assert.equal(typeof store.bcPost, 'function')
  assert.equal(typeof store.bcOn, 'function')
})

test('loadSafe 可重复调用：恢复持久化线路/rt/路径映射，坏数据回退默认', () => {
  memory.clear()
  const lineA = {
    meta: { lineName: '<lime> K</>101', startIdx: 1, termIdx: 2, shortTurnApplied: true },
    stations: [{}, {}, {}]
  }
  const lineB = { meta: { lineName: 'B线' }, stations: [{}] }
  memory.set(STORE_KEY, JSON.stringify({ cur: 1, list: [lineA, lineB], rt: { idx: 2, state: 1, extra: 'keep' } }))
  memory.set(PATH_KEY, JSON.stringify({ map: { 'B线': 'lines/B.json' }, currentFilePath: 'lines/B.json' }))

  const store = freshStore()
  const state = store.state

  assert.equal(state.store.list.length, 2)
  assert.equal(state.store.cur, 1)
  assert.equal(state.appData, state.store.list[1])
  assert.deepEqual({ ...state.rt }, { idx: 2, state: 1, extra: 'keep' })
  assert.equal(state.currentFilePath, 'lines/B.json')
  assert.deepEqual(state.lineNameToFilePath, { 'B线': 'lines/B.json' })

  // 加载时已经过 normalizeLoadedLine：非全程短交路保持有效区间。
  assert.equal(state.store.list[0].meta.startIdx, 1)
  assert.equal(state.store.list[0].meta.termIdx, 2)
  assert.equal(state.store.list[0].meta.shortTurnApplied, true)

  // 重复调用结果稳定（同一份持久化数据再次覆盖 state）。
  store.loadSafe()
  store.loadSafe()
  assert.equal(state.store.list.length, 2)
  assert.equal(state.store.cur, 1)
  assert.equal(state.appData, state.store.list[1])
  assert.deepEqual({ ...state.rt }, { idx: 2, state: 1, extra: 'keep' })
  assert.equal(state.currentFilePath, 'lines/B.json')

  // 坏 JSON 走旧版回退分支：重新加载内置 11 条线路。
  memory.set(STORE_KEY, '{bad json')
  store.loadSafe()
  assert.equal(state.store.list.length, 11)
  assert.equal(state.store.cur, 0)
  assert.equal(state.appData, state.store.list[0])
  assert.equal(state.appData.meta.lineName, '上海地铁2号线')

  // cur 越界时旧版会重置为 0。
  memory.clear()
  memory.set(STORE_KEY, JSON.stringify({ cur: 5, list: [{ meta: { lineName: 'X线' }, stations: [{}] }] }))
  const store2 = freshStore()
  assert.equal(store2.state.store.cur, 0)
  assert.equal(store2.state.store.list.length, 1)
  assert.equal(store2.state.appData, store2.state.store.list[0])
  assert.deepEqual({ ...store2.state.rt }, { idx: 0, state: 0 })
})

test('normalizeLoadedLine：短交路字段归一化', () => {
  // 全程区间（0 -> 末站）会被重置为未启用，pending 也回到 -1。
  const fullRange = normalizeLoadedLine({
    meta: { startIdx: 0, termIdx: 3, shortTurnApplied: true },
    stations: [{}, {}, {}, {}]
  })
  assert.equal(fullRange.meta.startIdx, -1)
  assert.equal(fullRange.meta.termIdx, -1)
  assert.equal(fullRange.meta.shortTurnApplied, false)
  assert.equal(fullRange.meta.pendingShortTurnStartIdx, -1)
  assert.equal(fullRange.meta.pendingShortTurnTermIdx, -1)

  // 非全程区间保持。
  const validRange = normalizeLoadedLine({
    meta: { startIdx: 1, termIdx: 2, shortTurnApplied: true },
    stations: [{}, {}, {}, {}]
  })
  assert.equal(validRange.meta.startIdx, 1)
  assert.equal(validRange.meta.termIdx, 2)
  assert.equal(validRange.meta.shortTurnApplied, true)
  assert.equal(validRange.meta.pendingShortTurnStartIdx, 1)
  assert.equal(validRange.meta.pendingShortTurnTermIdx, 2)

  // pending 字段单独存在时以 pending 为准。
  const pendingOnly = normalizeLoadedLine({
    meta: { startIdx: -1, termIdx: -1, pendingShortTurnStartIdx: 2, pendingShortTurnTermIdx: 3 },
    stations: [{}, {}, {}, {}]
  })
  assert.equal(pendingOnly.meta.pendingShortTurnStartIdx, 2)
  assert.equal(pendingOnly.meta.pendingShortTurnTermIdx, 3)
  assert.equal(pendingOnly.meta.startIdx, -1)
  assert.equal(pendingOnly.meta.termIdx, -1)
  assert.equal(pendingOnly.meta.shortTurnApplied, false)

  // 越界/负数索引归为 -1。
  const invalidRange = normalizeLoadedLine({
    meta: { startIdx: 9, termIdx: -2, shortTurnApplied: true },
    stations: [{}, {}, {}, {}]
  })
  assert.equal(invalidRange.meta.startIdx, -1)
  assert.equal(invalidRange.meta.termIdx, -1)
  assert.equal(invalidRange.meta.pendingShortTurnStartIdx, -1)
  assert.equal(invalidRange.meta.pendingShortTurnTermIdx, -1)
  assert.equal(invalidRange.meta.shortTurnApplied, false)

  // 缺失结构补齐。
  const missing = normalizeLoadedLine({})
  assert.deepEqual(missing.stations, [])
  assert.deepEqual(missing.meta, {
    pendingShortTurnStartIdx: -1,
    pendingShortTurnTermIdx: -1,
    shortTurnApplied: false,
    startIdx: -1,
    termIdx: -1
  })

  // 非对象原样返回。
  assert.equal(normalizeLoadedLine(null), null)
  assert.equal(normalizeLoadedLine('not-a-line'), 'not-a-line')
})
