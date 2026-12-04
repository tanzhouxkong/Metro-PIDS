/**
 * 云端音频对象存储回归测试（不需要 Cloudflare / 网络）
 *
 * 覆盖：
 *   - PUT /runtime/lines/:line/audio（原始二进制上传）
 *   - GET  /runtime/lines/:line/audio（单对象读取、边缘缓存、Range、404）
 *   - PUT  /runtime/lines（cloudAudioIndex 精简线路、旧对象清理）
 *   - 老格式兼容（内嵌 base64 / 分片）
 *   - POST /runtime/lines/:line/find-audio（仅用索引匹配）
 *   - DELETE /runtime/lines/:line（清理音频对象，且不误删被其他线路复用的对象）
 *
 * 运行：node --test cloudflare/scripts/audio-objects.test.mjs
 *
 * 做法：worker 的入口是 ESM 且相对导入 ../../shared，这里把它复制成同目录的 .mjs
 * 再动态 import，保证相对路径与 wrangler 打包时一致。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

// ---------------- KV / Cache / 测试辅助 ----------------

class MockKV {
  constructor() {
    this.map = new Map() // key -> { value, metadata }
  }

  _toStored(value) {
    if (value instanceof ArrayBuffer) return value
    if (ArrayBuffer.isView(value)) {
      return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)
    }
    if (typeof value === 'string' || value == null) return value
    throw new Error(`unsupported KV value type: ${typeof value}`)
  }

  async get(key, options = {}) {
    const entry = this.map.get(key)
    if (!entry) return null
    if (options.type === 'arrayBuffer') {
      if (entry.value instanceof ArrayBuffer) return entry.value
      if (typeof entry.value === 'string') return new TextEncoder().encode(entry.value).buffer
      return null
    }
    if (options.type === 'json') {
      const text = typeof entry.value === 'string'
        ? entry.value
        : new TextDecoder().decode(entry.value)
      return JSON.parse(text)
    }
    if (entry.value instanceof ArrayBuffer) return new TextDecoder().decode(entry.value)
    return entry.value
  }

  async put(key, value, options = {}) {
    this.map.set(key, { value: this._toStored(value), metadata: options.metadata || {} })
  }

  async delete(key) {
    this.map.delete(key)
  }

  async list({ prefix = '', cursor = null, limit = 1000 } = {}) {
    const all = [...this.map.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .sort(([a], [b]) => a.localeCompare(b))
    const start = cursor ? Number(Buffer.from(cursor, 'base64').toString()) || 0 : 0
    const page = all.slice(start, start + limit)
    const next = start + page.length < all.length
      ? Buffer.from(String(start + page.length)).toString('base64')
      : null
    return {
      keys: page.map(([name, entry]) => ({ name, metadata: entry.metadata })),
      list_complete: !next,
      cursor: next
    }
  }
}

const cacheStore = new Map()
const mockCaches = {
  default: {
    async match(req) {
      const key = typeof req === 'string' ? req : req.url
      const hit = cacheStore.get(key)
      return hit ? hit.clone() : undefined
    },
    async put(req, res) {
      const key = typeof req === 'string' ? req : req.url
      cacheStore.set(key, res.clone())
    },
    async delete(req) {
      const key = typeof req === 'string' ? req : req.url
      cacheStore.delete(key)
    }
  }
}
globalThis.caches = mockCaches

const BASE = 'https://worker.test'
const TOKEN = 'test-token'

const thisDir = path.dirname(fileURLToPath(import.meta.url))
const srcDir = path.join(thisDir, '..', 'src')
const workerEntry = path.join(srcDir, '__audio-objects-test-entry__.mjs')

let worker
let env

async function loadWorker() {
  // 动态 import 一个同目录副本，使 ../../shared/stationAudioMatcher.js 正确解析
  await fs.copyFile(path.join(srcDir, 'index.js'), workerEntry)
  worker = (await import(pathToFileURL(workerEntry).href + `?t=${Date.now()}`)).default
}

function call(method, pathname, { body = null, rawBody = null, headers = {}, token = TOKEN } = {}) {
  const h = { ...headers }
  if (token) h.Authorization = `Bearer ${token}`
  const init = { method, headers: h }
  if (rawBody != null) init.body = rawBody
  else if (body != null) {
    init.body = JSON.stringify(body)
    h['Content-Type'] = 'application/json'
  }
  return worker.fetch(new Request(BASE + pathname, init), env, {})
}

const bytesOf = (res) => res.arrayBuffer().then((buf) => [...new Uint8Array(buf)])

test.before(async () => {
  await loadWorker()
})

test.after(async () => {
  try { await fs.rm(workerEntry, { force: true }) } catch (_) {}
})

test.beforeEach(() => {
  env = { LINES: new MockKV(), CLOUD_TOKEN: TOKEN }
  cacheStore.clear()
})

// ---------------- 用例 ----------------

test('上传音频对象 → 精简线路 → 读取音频（含缓存 / Range / 404）', async () => {
  const lineName = '测试线'
  const linePath = `/runtime/lines/${encodeURIComponent(lineName)}`
  const audioPath = 'audio/cmn/天安门东_到站.mp3'
  const audioBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

  let res = await call('PUT', `${linePath}/audio?path=${encodeURIComponent(audioPath)}`, {
    headers: { 'Content-Type': 'audio/mpeg' },
    rawBody: audioBytes
  })
  assert.equal(res.status, 200)
  const uploaded = await res.json()
  assert.match(uploaded.key, /^runtime-audio-object:/)
  assert.equal(uploaded.size, audioBytes.byteLength)
  assert.equal(uploaded.contentType, 'audio/mpeg')
  assert.ok(env.LINES.map.has(uploaded.key))

  res = await call('PUT', '/runtime/lines', {
    body: {
      meta: {
        lineName,
        cloudAudioIndex: {
          [audioPath]: {
            key: uploaded.key,
            hash: uploaded.hash,
            size: uploaded.size,
            contentType: uploaded.contentType
          }
        }
      },
      stations: [{ name: '天安门东' }]
    }
  })
  assert.equal(res.status, 200)
  const saved = await res.json()
  assert.equal(saved.audioObjectCount, 1)

  // 线路本体必须很小（不含音频）
  const stored = env.LINES.map.get(`runtime:${lineName}`).value
  assert.equal(typeof stored, 'string')
  assert.ok(stored.length < 2000, `线路体积应保持很小，实际 ${stored.length}`)

  // 取线路时只返回索引与统计
  res = await call('GET', linePath)
  const line = await res.json()
  assert.equal(line.meta.cloudAudioAvailable, true)
  assert.equal(line.meta.cloudAudioCount, 1)
  assert.equal(line.meta.audioStorage, 'objects')
  assert.ok(line.meta.cloudAudioIndex)

  // 取音频
  res = await call('GET', `${linePath}/audio?path=${encodeURIComponent(audioPath)}`)
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('Content-Type'), 'audio/mpeg')
  assert.match(res.headers.get('Cache-Control') || '', /immutable/)
  assert.deepEqual(await bytesOf(res), [...audioBytes])
  assert.ok(cacheStore.size > 0, '应写入边缘缓存')

  // 删除 KV 后仍可命中边缘缓存
  env.LINES.map.delete(uploaded.key)
  res = await call('GET', `${linePath}/audio?path=${encodeURIComponent(audioPath)}`)
  assert.equal(res.status, 200)
  assert.deepEqual(await bytesOf(res), [...audioBytes])

  // Range
  await env.LINES.put(uploaded.key, audioBytes)
  res = await call('GET', `${linePath}/audio?path=${encodeURIComponent(audioPath)}`, {
    headers: { Range: 'bytes=2-4' }
  })
  assert.equal(res.status, 206)
  assert.equal(res.headers.get('Content-Range'), 'bytes 2-4/10')
  assert.deepEqual(await bytesOf(res), [3, 4, 5])

  // 不存在的音频
  res = await call('GET', `${linePath}/audio?path=${encodeURIComponent('audio/cmn/nope.mp3')}`)
  assert.equal(res.status, 404)
})

test('未授权不能上传音频', async () => {
  const res = await call('PUT', '/runtime/lines/x/audio?path=audio/a.mp3', {
    rawBody: new Uint8Array([1]),
    token: ''
  })
  assert.equal(res.status, 401)
})

test('更新线路时清理本线路旧音频对象', async () => {
  const lineName = '清理线'
  const linePath = `/runtime/lines/${encodeURIComponent(lineName)}`
  const audioPath = 'audio/a.mp3'

  let res = await call('PUT', `${linePath}/audio?path=${encodeURIComponent(audioPath)}`, {
    rawBody: new Uint8Array([1, 2, 3])
  })
  const first = await res.json()

  res = await call('PUT', '/runtime/lines', {
    body: {
      meta: { lineName, cloudAudioIndex: { [audioPath]: first } },
      stations: [{ name: 'A' }]
    }
  })
  assert.equal(res.status, 200)

  res = await call('PUT', `${linePath}/audio?path=${encodeURIComponent('audio/b.mp3')}`, {
    rawBody: new Uint8Array([9, 9, 9])
  })
  const second = await res.json()

  res = await call('PUT', '/runtime/lines', {
    body: {
      meta: { lineName, cloudAudioIndex: { 'audio/b.mp3': second } },
      stations: [{ name: 'A' }]
    }
  })
  assert.equal(res.status, 200)
  assert.equal(env.LINES.map.has(first.key), false, '旧对象应被清理')
  assert.equal(env.LINES.map.has(second.key), true)
})

test('删除线路不误删被其他线路复用的音频对象', async () => {
  const sourceName = '源线'
  const cloneName = '副本线'
  const sourcePath = `/runtime/lines/${encodeURIComponent(sourceName)}`

  let res = await call('PUT', `${sourcePath}/audio?path=${encodeURIComponent('audio/a.mp3')}`, {
    rawBody: new Uint8Array([7, 7, 7])
  })
  const audio = await res.json()
  const index = { 'audio/a.mp3': audio }

  await call('PUT', '/runtime/lines', { body: { meta: { lineName: sourceName, cloudAudioIndex: index }, stations: [] } })
  await call('PUT', '/runtime/lines', { body: { meta: { lineName: cloneName, cloudAudioIndex: index }, stations: [] } })

  res = await call('DELETE', sourcePath)
  assert.equal(res.status, 200)
  assert.equal(env.LINES.map.has(audio.key), true, '副本仍在引用，对象必须保留')

  res = await call('DELETE', `/runtime/lines/${encodeURIComponent(cloneName)}`)
  assert.equal(res.status, 200)
  assert.equal(env.LINES.map.has(audio.key), false, '最后一个引用删除后才清理对象')
})

test('兼容老的分片格式与内嵌 base64 格式', async () => {
  const shardName = '老线'
  const shardKey = `runtime-audio:${shardName}:1:0`
  const dataUrl = 'data:audio/mpeg;base64,' + Buffer.from([4, 5, 6]).toString('base64')

  await env.LINES.put(shardKey, JSON.stringify({ 'audio/legacy.mp3': dataUrl }))
  await env.LINES.put(`runtime:${shardName}`, JSON.stringify({
    meta: { lineName: shardName, cloudAudioSource: 'embedded', cloudAudioShardKeys: [shardKey], cloudAudioShardCount: 1 },
    stations: [{ name: '老站' }]
  }))

  let res = await call('GET', `/runtime/lines/${encodeURIComponent(shardName)}/audio?path=${encodeURIComponent('audio/legacy.mp3')}`)
  assert.equal(res.status, 200)
  assert.deepEqual(await bytesOf(res), [4, 5, 6])

  res = await call('GET', `/runtime/lines/${encodeURIComponent(shardName)}`)
  const line = await res.json()
  assert.equal(line.meta.cloudAudioAvailable, true)
  assert.equal(line.meta.audioStorage, 'shards')

  const inlineName = '内嵌线'
  await env.LINES.put(`runtime:${inlineName}`, JSON.stringify({
    meta: {
      lineName: inlineName,
      cloudAudioFiles: { 'audio/inline.wav': 'data:audio/wav;base64,' + Buffer.from([1, 2, 3]).toString('base64') }
    },
    stations: [{ name: '站' }]
  }))

  res = await call('GET', `/runtime/lines/${encodeURIComponent(inlineName)}/audio?path=${encodeURIComponent('audio/inline.wav')}`)
  assert.equal(res.status, 200)
  assert.deepEqual(await bytesOf(res), [1, 2, 3])
})

test('find-audio 只依赖索引匹配', async () => {
  const lineName = '匹配线'
  await call('PUT', '/runtime/lines', {
    body: {
      meta: {
        lineName,
        cloudAudioIndex: {
          'audio/cmn/新站_到站.mp3': { key: 'runtime-audio-object:匹配线:x:y', hash: 'y', size: 1, contentType: 'audio/mpeg' }
        }
      },
      stations: [{ name: '新站' }]
    }
  })

  const res = await call('POST', `/runtime/lines/${encodeURIComponent(lineName)}/find-audio`, {
    body: { stationName: '新站' }
  })
  assert.equal(res.status, 200)
  const found = await res.json()
  assert.equal(found.relativePath, 'audio/cmn/新站_到站.mp3')
})

test('列表接口不携带完整音频索引，但保留计数', async () => {
  await call('PUT', '/runtime/lines', {
    body: {
      meta: {
        lineName: '列表线',
        cloudAudioIndex: {
          'audio/cmn/a.mp3': { key: 'runtime-audio-object:列表线:x:y', hash: 'y', size: 1, contentType: 'audio/mpeg' }
        }
      },
      stations: [{ name: 'A' }]
    }
  })

  const res = await call('GET', '/runtime/lines')
  const data = await res.json()
  const line = (data.lines || []).find((item) => item?.meta?.lineName === '列表线')
  assert.ok(line)
  assert.equal(line.meta.cloudAudioCount, 1)
  assert.equal(line.meta.cloudAudioIndex, undefined)
})
