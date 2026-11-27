#!/usr/bin/env node
/**
 * 显示端脚手架（Display Registry v1）
 *
 * 用法：
 *   node scripts/create-display.mjs <id> [--name <名称>] [--size 1900x600] [--root <目录>] [--dry-run]
 *
 * 只创建 component 类型显示端：
 *   displays/<id>/display.config.json  （manifest，唯一注册点）
 *   displays/<id>/DisplayWindow.vue    （Vue 3 组件，纯 JS）
 *
 * legacy 类型保留给系统内置显示端（display-1/2/3），脚手架会拒绝创建。
 * 不引入任何第三方依赖，仅使用 Node.js 内置模块。
 */

import { existsSync, mkdirSync, statSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,63}$/
const SIZE_PATTERN = /^(\d+)\s*[xX×]\s*(\d+)$/
const SIZE_MIN = 100
const SIZE_MAX = 16384
const DEFAULT_WIDTH = 1900
const DEFAULT_HEIGHT = 600
const SCHEMA_PATH = '../shared/registry/display-config.schema.json'

const USAGE = `用法:
  node scripts/create-display.mjs <id> [--name <名称>] [--size 1900x600] [--root <目录>] [--dry-run]

参数:
  <id>              显示端 ID，必须匹配 ^[a-z0-9][a-z0-9-]{1,63}$
                    小写字母/数字/连字符，2–64 位，且以字母或数字开头
  --name <名称>     显示名称，默认与 id 相同
  --size <宽x高>    默认窗口尺寸，默认 1900x600（宽高范围 100–16384）
  --root <目录>     输出根目录，默认仓库根目录；产物写入 <root>/displays/<id>/
                    主要用于测试（指向临时目录），不影响仓库
  --dry-run         只打印将创建的文件与内容摘要，不写入磁盘
  --help, -h        显示本帮助

说明:
  脚手架只创建 component 类型显示端；legacy 类型保留给系统内置显示端。
  目录已存在时拒绝执行，绝不覆盖。

示例:
  node scripts/create-display.mjs display-4 --name "四号屏"
  node scripts/create-display.mjs demo-display --size 1920x720 --dry-run`

function fail(message) {
  console.error(`❌ ${message}`)
  process.exit(1)
}

function parseArgs(argv) {
  const options = {
    id: null,
    name: null,
    size: null,
    root: null,
    type: 'component',
    dryRun: false
  }
  const positionals = []

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]

    if (arg === '--help' || arg === '-h') {
      console.log(USAGE)
      process.exit(0)
    }

    if (arg === '--dry-run') {
      options.dryRun = true
      continue
    }

    if (arg.startsWith('--')) {
      const eqIndex = arg.indexOf('=')
      const key = eqIndex === -1 ? arg : arg.slice(0, eqIndex)
      let value = eqIndex === -1 ? null : arg.slice(eqIndex + 1)

      if (!['--name', '--size', '--root', '--type'].includes(key)) {
        fail(`未知参数: ${arg}\n\n${USAGE}`)
      }

      if (value === null) {
        const next = argv[i + 1]
        if (next === undefined || next.startsWith('--')) {
          fail(`参数 ${key} 缺少值\n\n${USAGE}`)
        }
        value = next
        i += 1
      }

      if (key === '--name') options.name = value
      else if (key === '--size') options.size = value
      else if (key === '--root') options.root = value
      else options.type = value
      continue
    }

    positionals.push(arg)
  }

  if (positionals.length === 0) {
    fail(`缺少显示端 ID\n\n${USAGE}`)
  }
  if (positionals.length > 1) {
    fail(`只能指定一个显示端 ID，收到多余参数: ${positionals.slice(1).join(' ')}`)
  }

  options.id = positionals[0]
  return options
}

function validateId(id) {
  if (!ID_PATTERN.test(id)) {
    fail(
      `显示端 ID 无效: "${id}"\n` +
        '必须匹配 ^[a-z0-9][a-z0-9-]{1,63}$：小写字母/数字/连字符，2–64 位，且以字母或数字开头。'
    )
  }
}

function parseSize(raw) {
  if (raw === null) {
    return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT }
  }

  const match = SIZE_PATTERN.exec(raw.trim())
  if (!match) {
    fail(`尺寸无效: "${raw}"\n格式应为 <宽>x<高>，例如 1900x600。`)
  }

  const width = Number(match[1])
  const height = Number(match[2])
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < SIZE_MIN ||
    width > SIZE_MAX ||
    height < SIZE_MIN ||
    height > SIZE_MAX
  ) {
    fail(`尺寸超出范围: "${raw}"\n宽、高必须是 ${SIZE_MIN}–${SIZE_MAX} 之间的整数。`)
  }

  return { width, height }
}

function validateType(type) {
  if (type === 'component') return
  if (type === 'legacy') {
    fail(
      '脚手架不支持创建 legacy 类型显示端。\n' +
        'legacy 保留给系统内置显示端（display-1/2/3），请直接维护其现有 display_window.html；\n' +
        '新增显示端请使用 component 类型（默认，无需传 --type）。'
    )
  }
  fail(`不支持的显示端类型: "${type}"。脚手架只支持 component 类型。`)
}

function buildManifest({ id, name, size }) {
  const manifest = {
    $schema: SCHEMA_PATH,
    id,
    type: 'component',
    component: './DisplayWindow.vue',
    name,
    defaultSize: { width: size.width, height: size.height },
    fixedSize: false,
    system: false,
    order: 1000,
    capabilities: { sync: true, keyboard: true }
  }
  return `${JSON.stringify(manifest, null, 2)}\n`
}

function buildComponent(id) {
  return `<template>
  <div class="display-root">
    <header class="display-header">
      <h1 class="display-title">显示端 ${id}</h1>
      <span class="display-badge">component</span>
    </header>

    <main class="display-body">
      <div class="station-row">
        <section class="station-card">
          <div class="station-label">当前站</div>
          <div class="station-name">{{ currentStation }}</div>
        </section>
        <section class="station-card">
          <div class="station-label">下一站</div>
          <div class="station-name">{{ nextStation }}</div>
        </section>
      </div>
      <p class="display-hint">请在此实现显示端界面</p>
    </main>
  </div>
</template>

<script setup>
import { computed } from 'vue'

// 由 DisplayHost 注入：appData = 线路/站点数据，rtState = 实时状态（idx 为当前站序号）
const props = defineProps({
  appData: Object,
  rtState: Object
})

// 站点可能是字符串或 { name, stationName, cn } 对象，统一容错取值
function toStationName(station) {
  if (!station) return '--'
  if (typeof station === 'string') return station || '--'
  return station.name || station.stationName || station.cn || '--'
}

const stations = computed(() => (Array.isArray(props.appData?.stations) ? props.appData.stations : []))

const currentIndex = computed(() => {
  const idx = Number(props.rtState?.idx)
  return Number.isInteger(idx) ? idx : -1
})

const currentStation = computed(() => {
  const index = currentIndex.value
  return index >= 0 && index < stations.value.length ? toStationName(stations.value[index]) : '--'
})

const nextStation = computed(() => {
  const index = currentIndex.value + 1
  return index >= 0 && index < stations.value.length ? toStationName(stations.value[index]) : '--'
})
</script>

<style scoped>
/*
 * 内联样式，不依赖任何外部 CSS/字体/图片资源。
 * 深色背景 + 大字号，适合 1900x600 等横屏显示端。
 */
.display-root {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 32px 48px;
  overflow: hidden;
  color: #e8eefc;
  font-family: "Microsoft YaHei", "PingFang SC", system-ui, sans-serif;
  background: radial-gradient(circle at 15% 20%, #16304f 0%, #0b1523 45%, #070c14 100%);
}
.display-header {
  display: flex;
  align-items: baseline;
  gap: 16px;
  padding-bottom: 16px;
  border-bottom: 1px solid rgba(120, 170, 255, 0.25);
}
.display-title {
  margin: 0;
  font-size: 36px;
  font-weight: 600;
  letter-spacing: 2px;
}
.display-badge {
  padding: 4px 12px;
  font-size: 14px;
  color: #7fb4ff;
  border: 1px solid rgba(127, 180, 255, 0.45);
  border-radius: 999px;
}
.display-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 20px;
  justify-content: center;
}
.station-row {
  display: flex;
  gap: 24px;
}
.station-card {
  flex: 1;
  padding: 20px 28px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(127, 180, 255, 0.18);
  border-radius: 16px;
}
.station-label {
  font-size: 16px;
  color: #8ea9cc;
  letter-spacing: 4px;
}
.station-name {
  margin-top: 8px;
  font-size: 52px;
  font-weight: 700;
  color: #ffffff;
}
.display-hint {
  margin: 0;
  font-size: 18px;
  color: #9fb6d4;
  text-align: center;
  letter-spacing: 2px;
}
</style>
`
}

function toDisplayPath(filePath) {
  const relative = path.relative(REPO_ROOT, filePath)
  const isInsideRepo = relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
  // 仓库内路径用正斜杠统一展示；仓库外（--root 测试）保留平台原生分隔符
  return isInsideRepo ? relative.split(path.sep).join('/') : filePath
}

function summarizeComponent(content, id) {
  const lines = content.split('\n')
  const templateLines = lines.filter((line) => line.includes(`显示端 ${id}`) || line.includes('请在此实现显示端界面'))
  return {
    lineCount: lines.length,
    keyLines: templateLines
  }
}

function main() {
  const options = parseArgs(process.argv.slice(2))

  validateType(options.type)
  validateId(options.id)

  const size = parseSize(options.size)
  const name = options.name === null ? options.id : options.name.trim()
  if (name === '') {
    fail('显示名称不能为空。')
  }

  const rootDir = options.root === null ? REPO_ROOT : path.resolve(process.cwd(), options.root)
  if (existsSync(rootDir) && !statSync(rootDir).isDirectory()) {
    fail(`--root 指向的不是目录: ${rootDir}`)
  }

  const targetDir = path.join(rootDir, 'displays', options.id)
  if (existsSync(targetDir)) {
    fail(`目标目录已存在，拒绝覆盖: ${toDisplayPath(targetDir)}`)
  }

  const files = [
    {
      fileName: 'display.config.json',
      content: buildManifest({ id: options.id, name, size })
    },
    {
      fileName: 'DisplayWindow.vue',
      content: buildComponent(options.id)
    }
  ]

  if (options.dryRun) {
    console.log('[dry-run] 以下文件将被创建（未写入磁盘）：')
    console.log('')
    files.forEach((file, index) => {
      const filePath = path.join(targetDir, file.fileName)
      console.log(`${index + 1}) ${toDisplayPath(filePath)}`)
      if (file.fileName.endsWith('.json')) {
        console.log(file.content.trimEnd())
      } else {
        const summary = summarizeComponent(file.content, options.id)
        console.log(
          `   摘要: Vue 3 单文件组件（<script setup> 纯 JavaScript），` +
            'defineProps({ appData: Object, rtState: Object })，深色内联样式，无外部资源'
        )
        console.log(`   行数: ${summary.lineCount}`)
        console.log('   关键内容:')
        summary.keyLines.forEach((line) => console.log(`     ${line.trim()}`))
      }
      console.log('')
    })
    console.log('如需真正生成，请去掉 --dry-run 后重新执行。')
    return
  }

  let createdDir = false
  try {
    // 先建父目录，再以非递归方式创建目标目录：
    // 若目录在检查后被并发创建，mkdirSync 会抛 EEXIST，避免覆盖已有显示端。
    mkdirSync(path.join(rootDir, 'displays'), { recursive: true })
    mkdirSync(targetDir)
    createdDir = true
    for (const file of files) {
      writeFileSync(path.join(targetDir, file.fileName), file.content, 'utf8')
    }
  } catch (error) {
    if (createdDir) {
      try {
        rmSync(targetDir, { recursive: true, force: true })
      } catch {
        // 清理失败时保留原始错误信息，避免掩盖真正原因
      }
    }
    fail(`创建显示端失败: ${error.message}`)
  }

  console.log(`✅ 已创建显示端 "${options.id}"（component）`)
  console.log('')
  console.log(`  名称: ${name}`)
  console.log(`  尺寸: ${size.width}x${size.height}`)
  if (rootDir !== REPO_ROOT) {
    console.log(`  输出根目录: ${rootDir}（--root 测试输出）`)
  }
  console.log('')
  files.forEach((file) => {
    console.log(`  ${toDisplayPath(path.join(targetDir, file.fileName))}`)
  })
  console.log('')
  console.log('后续步骤:')
  console.log(`  1. 编辑 ${toDisplayPath(path.join(targetDir, 'display.config.json'))}（名称、尺寸、capabilities 等）`)
  console.log('  2. npm run registry:build')
  console.log('  3. 启动应用（npm run dev），在显示端列表中打开新显示端')
}

main()
