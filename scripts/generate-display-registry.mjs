// 生成 displays/display-registry.json：扫描 displays/*/display.config.json，
// 校验每个 manifest，按 (order, id) 升序合并。
//
// 用法：
//   node scripts/generate-display-registry.mjs [--root <dir>] [--out <file>] [--check]
//
// --check 只比较内容（忽略 generatedAt），过期或非法时退出码为 1。
// 同时导出 generateDisplayRegistry({ root, out, check }) 供测试使用。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { normalizeManifest, validateManifest } from '../displays/shared/registry/validate.mjs';

const SCRIPT_FILE = fileURLToPath(import.meta.url);
const SCRIPT_DIR = path.dirname(SCRIPT_FILE);
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, '..');
const REGISTRY_VERSION = 1;
const MANIFEST_FILE = 'display.config.json';
const REGISTRY_FILE = 'display-registry.json';
const SKIP_DIRECTORIES = new Set(['shared']);
const REGISTRY_KEYS = ['version', 'generatedAt', 'generatedFrom', 'order', 'displays'];

const USAGE = [
  '用法: node scripts/generate-display-registry.mjs [--root <dir>] [--out <file>] [--check]',
  '',
  '  --root <dir>   仓库根目录（默认：脚本所在仓库），扫描 <root>/displays/*/display.config.json',
  '  --out <file>   产物路径（默认：<root>/displays/display-registry.json）',
  '  --check        只校验产物是否为最新（忽略 generatedAt），不写文件',
  '  --help, -h     显示帮助'
].join('\n');

function toPosix(filePath) {
  return filePath.split(path.sep).join('/');
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOwn(target, key) {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/** 相对仓库根的展示路径；不在仓库内时返回绝对路径。 */
function displayPath(repoRoot, target) {
  const relative = path.relative(repoRoot, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return toPosix(target);
  }
  return toPosix(relative);
}

/**
 * 解析 root：默认把 root 当仓库根目录（含 displays/）。
 * 若 root 下没有 displays/ 目录，则把 root 本身当作 displays 目录，
 * 这样 `--root displays` 也能工作。
 */
function resolveLocations(root) {
  const absRoot = path.resolve(root);
  const candidate = path.join(absRoot, 'displays');
  if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
    return { repoRoot: absRoot, displaysDir: candidate };
  }
  return { repoRoot: path.dirname(absRoot), displaysDir: absRoot };
}

function collectEntries(repoRoot, displaysDir) {
  const entries = [];
  if (!fs.existsSync(displaysDir) || !fs.statSync(displaysDir).isDirectory()) {
    return entries;
  }
  const dirents = fs.readdirSync(displaysDir, { withFileTypes: true });
  for (const dirent of dirents) {
    if (!dirent.isDirectory() || SKIP_DIRECTORIES.has(dirent.name)) {
      continue;
    }
    const filePath = path.join(displaysDir, dirent.name, MANIFEST_FILE);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      continue;
    }
    entries.push({
      folderName: dirent.name,
      filePath,
      relPath: displayPath(repoRoot, filePath)
    });
  }
  // 目录名排序，保证错误输出与 generatedFrom 稳定
  entries.sort((left, right) =>
    left.folderName < right.folderName ? -1 : left.folderName > right.folderName ? 1 : 0
  );
  return entries;
}

function readManifests(entries) {
  const loaded = [];
  const errors = [];
  for (const entry of entries) {
    let text;
    try {
      text = fs.readFileSync(entry.filePath, 'utf8');
    } catch (error) {
      errors.push(`${entry.relPath}: 读取失败: ${error.message}`);
      continue;
    }
    let raw;
    try {
      raw = JSON.parse(stripBom(text));
    } catch (error) {
      errors.push(`${entry.relPath}: JSON 解析失败: ${error.message}`);
      continue;
    }
    loaded.push({
      ...entry,
      raw,
      normalized: normalizeManifest(raw, { folderName: entry.folderName })
    });
  }
  return { loaded, errors };
}

function findDuplicateIdErrors(loaded) {
  const byId = new Map();
  for (const item of loaded) {
    if (!isPlainObject(item.raw) || typeof item.raw.id !== 'string') {
      continue;
    }
    if (!byId.has(item.raw.id)) {
      byId.set(item.raw.id, []);
    }
    byId.get(item.raw.id).push(item);
  }
  const errors = [];
  for (const [id, items] of byId) {
    if (items.length > 1) {
      errors.push(
        `重复的 display id "${id}": ${items.map((item) => item.relPath).join(', ')}`
      );
    }
  }
  return errors;
}

function validateLoaded(loaded) {
  const errors = [];
  for (const item of loaded) {
    const result = validateManifest(item.raw, { folderName: item.folderName });
    for (const message of result.errors) {
      errors.push(`${item.relPath}: ${message}`);
    }
  }
  return errors;
}

/** 按 (order, id) 升序合并，返回注册表对象。 */
function buildRegistry(loaded, { now = new Date() } = {}) {
  const sorted = loaded.slice().sort((left, right) => {
    const orderDelta = left.normalized.order - right.normalized.order;
    if (orderDelta !== 0) {
      return orderDelta;
    }
    if (left.normalized.id === right.normalized.id) {
      return 0;
    }
    return left.normalized.id < right.normalized.id ? -1 : 1;
  });

  const displays = {};
  for (const item of sorted) {
    displays[item.normalized.id] = item.normalized;
  }

  return {
    version: REGISTRY_VERSION,
    generatedAt: now.toISOString(),
    generatedFrom: sorted.map((item) => item.relPath),
    order: sorted.map((item) => item.normalized.id),
    displays
  };
}

function deepEqual(left, right) {
  if (left === right) {
    return true;
  }
  if (typeof left !== typeof right) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((value, index) => deepEqual(value, right[index]));
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) {
      return false;
    }
    return leftKeys.every(
      (key) => hasOwn(right, key) && deepEqual(left[key], right[key])
    );
  }
  return false;
}

/** 收集 --check 差异文件列表（忽略 generatedAt）。 */
function collectDiffs(expected, actual, outRel) {
  const diffs = [];
  const add = (filePath) => {
    if (!diffs.includes(filePath)) {
      diffs.push(filePath);
    }
  };

  if (!isPlainObject(actual)) {
    add(outRel);
    return diffs;
  }

  for (const key of Object.keys(actual)) {
    if (!REGISTRY_KEYS.includes(key)) {
      add(outRel);
    }
  }

  if (
    actual.version !== expected.version ||
    !deepEqual(actual.order, expected.order) ||
    !deepEqual(actual.generatedFrom, expected.generatedFrom)
  ) {
    add(outRel);
  }

  const actualDisplays = isPlainObject(actual.displays) ? actual.displays : {};
  const manifestPathById = new Map();
  expected.order.forEach((id, index) => {
    manifestPathById.set(id, expected.generatedFrom[index]);
  });

  const ids = new Set([...expected.order, ...Object.keys(actualDisplays)]);
  for (const id of ids) {
    const pathForId = manifestPathById.get(id) || `displays/${id}/${MANIFEST_FILE}`;
    if (!hasOwn(expected.displays, id) || !deepEqual(expected.displays[id], actualDisplays[id])) {
      add(pathForId);
    }
  }

  return diffs;
}

/**
 * 生成或检查显示端注册表。
 * @param {{ root?: string, out?: string, check?: boolean }} [options]
 * @returns {{
 *   ok: boolean,
 *   errors: string[],
 *   diffs: string[],
 *   changed: boolean,
 *   out?: string,
 *   outRel?: string,
 *   registry?: object
 * }}
 */
export function generateDisplayRegistry(options = {}) {
  const root = options.root === undefined || options.root === null || options.root === ''
    ? DEFAULT_ROOT
    : options.root;
  const check = Boolean(options.check);
  const absRoot = path.resolve(root);

  if (!fs.existsSync(absRoot) || !fs.statSync(absRoot).isDirectory()) {
    return {
      ok: false,
      errors: [`root 不存在或不是目录: ${absRoot}`],
      diffs: [],
      changed: false
    };
  }

  const { repoRoot, displaysDir } = resolveLocations(absRoot);
  const out = options.out === undefined || options.out === null || options.out === ''
    ? path.join(repoRoot, 'displays', REGISTRY_FILE)
    : path.resolve(repoRoot, options.out);
  const outRel = displayPath(repoRoot, out);

  const entries = collectEntries(repoRoot, displaysDir);
  if (entries.length === 0) {
    return {
      ok: false,
      errors: [`在 ${displayPath(repoRoot, displaysDir)} 下未找到任何 ${MANIFEST_FILE}`],
      diffs: [],
      changed: false,
      out,
      outRel
    };
  }

  const { loaded, errors: readErrors } = readManifests(entries);
  const errors = [...readErrors, ...findDuplicateIdErrors(loaded), ...validateLoaded(loaded)];

  if (errors.length > 0) {
    return { ok: false, errors, diffs: [], changed: false, out, outRel };
  }

  const registry = buildRegistry(loaded);

  if (check) {
    if (!fs.existsSync(out)) {
      return {
        ok: false,
        errors: [`${outRel}: 产物不存在`],
        diffs: [outRel],
        changed: true,
        out,
        outRel,
        registry
      };
    }

    let actualText;
    try {
      actualText = fs.readFileSync(out, 'utf8');
    } catch (error) {
      return {
        ok: false,
        errors: [`${outRel}: 读取失败: ${error.message}`],
        diffs: [outRel],
        changed: true,
        out,
        outRel,
        registry
      };
    }

    let actual;
    try {
      actual = JSON.parse(stripBom(actualText));
    } catch (error) {
      return {
        ok: false,
        errors: [`${outRel}: JSON 解析失败: ${error.message}`],
        diffs: [outRel],
        changed: true,
        out,
        outRel,
        registry
      };
    }

    const diffs = collectDiffs(registry, actual, outRel);
    return {
      ok: diffs.length === 0,
      errors: [],
      diffs,
      changed: diffs.length > 0,
      out,
      outRel,
      registry
    };
  }

  const content = `${JSON.stringify(registry, null, 2)}\n`;
  let previous = null;
  if (fs.existsSync(out)) {
    try {
      previous = fs.readFileSync(out, 'utf8');
    } catch {
      previous = null;
    }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, content, 'utf8');

  return {
    ok: true,
    errors: [],
    diffs: [],
    changed: previous !== content,
    out,
    outRel,
    registry
  };
}

function parseCliArgs(argv) {
  const options = { root: DEFAULT_ROOT, out: undefined, check: false, help: false };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const readValue = (name) => {
      if (arg.includes('=')) {
        const value = arg.slice(arg.indexOf('=') + 1);
        if (value === '') {
          throw new Error(`参数 ${name} 缺少值`);
        }
        return value;
      }
      index += 1;
      if (index >= argv.length) {
        throw new Error(`参数 ${name} 缺少值`);
      }
      return argv[index];
    };

    if (arg === '--check') {
      options.check = true;
    } else if (arg === '--root' || arg.startsWith('--root=')) {
      options.root = path.resolve(process.cwd(), readValue('--root'));
    } else if (arg === '--out' || arg.startsWith('--out=')) {
      options.out = path.resolve(process.cwd(), readValue('--out'));
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`未知参数: ${arg}`);
    }
  }

  return options;
}

function main(argv) {
  let options;
  try {
    options = parseCliArgs(argv);
  } catch (error) {
    console.error(`✗ ${error.message}`);
    console.error(USAGE);
    return 1;
  }

  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  const result = generateDisplayRegistry(options);

  if (!result.ok) {
    if (result.errors.length > 0) {
      console.error('✗ 显示端 manifest 校验失败：');
      for (const message of result.errors) {
        console.error(`  - ${message}`);
      }
    }
    if (result.diffs.length > 0) {
      console.error(options.check ? '✗ 注册表已过期，差异文件：' : '✗ 产物与 manifest 不一致：');
      for (const filePath of result.diffs) {
        console.error(`  - ${filePath}`);
      }
    }
    if (!options.check) {
      console.error('未写入产物。');
    } else {
      console.error('注册表未更新。');
    }
    return 1;
  }

  if (options.check) {
    console.log(`✓ 注册表与 manifest 一致：${result.outRel}`);
  } else {
    const count = Object.keys(result.registry.displays).length;
    console.log(
      `✓ 已生成 ${result.outRel}（${count} 个显示端：${result.registry.order.join(', ')}）`
    );
  }
  return 0;
}

const isDirectRun =
  typeof process.argv[1] === 'string' &&
  process.argv[1] !== '' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
