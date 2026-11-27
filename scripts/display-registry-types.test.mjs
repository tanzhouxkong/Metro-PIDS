// 显示端框架 TS 重写的语法冒烟测试（可选，不参与构建）。
//
// 运行：node --test scripts/display-registry-types.test.mjs
//
// Node 24 能直接 `node --check` .ts（type stripping），但 vue-tsc 之外的 CI/本地环境
// 不一定有 Node 24。这里用 esbuild transform 再检查一遍 TS 与 .vue 的
// `<script setup lang="ts">` 块，只做语法/转译检查，不改任何构建配置。
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const TS_FILES = [
  'src/display/registry.ts',
  'src/display/displayEntry.ts',
  'src/stores/displayRegistry.ts',
  'src/utils/displayRegistryClient.ts'
]

const VUE_SCRIPT_FILES = [
  'src/display/DisplayHost.vue',
  'src/display/templates/PlaceholderDisplay.vue'
]

const REMOVED_JS_FILES = [
  'src/display/registry.js',
  'src/display/displayEntry.js',
  'src/utils/displayRegistryClient.js'
]

function read(relPath) {
  return readFileSync(path.join(repoRoot, relPath), 'utf8')
}

function transformTs(source, sourcefile) {
  return transformSync(source, {
    loader: 'ts',
    format: 'esm',
    target: 'es2022',
    sourcefile
  })
}

test('新增/改写的 TS 文件都能被 esbuild 解析', () => {
  for (const relPath of TS_FILES) {
    transformTs(read(relPath), relPath)
    console.log(`  ✓ ${relPath}`)
  }
})

test('.vue 的 <script setup lang="ts"> 块都能被 esbuild 解析', () => {
  for (const relPath of VUE_SCRIPT_FILES) {
    const content = read(relPath)
    const match = content.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)
    assert.ok(match, `${relPath} 缺少 <script setup lang="ts">`)
    transformTs(match[1], relPath)
    console.log(`  ✓ ${relPath} <script setup lang="ts">`)
  }
})

test('display.html 指向 TS 入口，旧 JS 文件已删除', () => {
  const html = read('display.html')
  assert.match(html, /src="\.\/src\/display\/displayEntry\.ts"/)
  for (const relPath of REMOVED_JS_FILES) {
    assert.equal(existsSync(path.join(repoRoot, relPath)), false, `${relPath} 应该已删除`)
  }
})
