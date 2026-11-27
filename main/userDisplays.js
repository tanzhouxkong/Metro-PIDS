'use strict';

/**
 * 用户显示端（userData 动态 manifest）
 *
 * 目录：<userData>/displays/<id>.json
 * - 打包后 displays/display-registry.json 位于只读 asar，无法在应用内新增显示端；
 *   用户显示端以单文件 manifest 的形式存放在可写的 userData 下。
 * - 本模块只做纯文件读写与校验，不依赖 Electron：
 *   所有路径（rootDir）都由调用方显式传入，便于在 Node 测试中直接使用临时目录。
 * - 目录定位由 main.js / main/displayRegistry.js 负责：
 *     app.getPath('userData') + displays
 *   测试可用 METRO_PIDS_USERDATA 覆盖 userData 根目录（本模块只接收最终 displays 目录）。
 *
 * 契约：
 * - id 只能匹配 ^user-[a-z0-9-]+$，且不能与内置 display-1/2/3 冲突
 * - component 模板只能引用 display-1 / display-3（内置、带 .vue 组件）
 * - 每个用户目录最多 50 个 manifest
 * - name 去控制字符、trim 后 1–60 个字符
 * - url 只允许 http/https
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const USER_DISPLAYS_DIRNAME = 'displays';
const USER_ID_PATTERN = /^user-[a-z0-9-]+$/;
const USER_MANIFEST_FILE_PATTERN = /^user-[a-z0-9-]+\.json$/i;
const MAX_USER_DISPLAYS = 50;
const USER_DISPLAY_ORDER = 5000;
const NAME_MIN_LENGTH = 1;
const NAME_MAX_LENGTH = 60;
const SIZE_MIN = 100;
const SIZE_MAX = 16384;

// 控制字符（C0 + DEL + C1），name 中一律移除
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;

// 允许被 componentRef 引用的内置显示端。
// display-2 的入口是 .js，本期不支持组件模板。
const BUILTIN_COMPONENT_TEMPLATES = Object.freeze({
  'display-1': Object.freeze({
    defaultSize: Object.freeze({ width: 1900, height: 600 }),
    selfManaged: true
  }),
  'display-3': Object.freeze({
    defaultSize: Object.freeze({ width: 1900, height: 600 }),
    // display-3/DisplayWindow.vue 自己创建 BroadcastChannel、安装键盘处理器并处理缩放，
    // 宿主不能再装一套 SDK/键盘或套 1900x600 舞台，否则会双发快捷键、双重缩放。
    selfManaged: true
  })
});

const TEMPLATE_IDS = new Set(['display-1', 'display-3', 'url']);

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function resolveRootDir(rootDir) {
  if (typeof rootDir !== 'string' || rootDir.trim() === '') {
    throw new Error('userDisplays: rootDir 必须是非空字符串');
  }
  return path.resolve(rootDir.trim());
}

function normalizeSize(raw) {
  if (!isPlainObject(raw)) return null;
  const width = Number(raw.width);
  const height = Number(raw.height);
  if (!Number.isFinite(width) || width < SIZE_MIN || width > SIZE_MAX) return null;
  if (!Number.isFinite(height) || height < SIZE_MIN || height > SIZE_MAX) return null;
  return { width: Math.floor(width), height: Math.floor(height) };
}

function normalizeName(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(CONTROL_CHARS, '').trim();
  const length = Array.from(cleaned).length;
  if (length < NAME_MIN_LENGTH || length > NAME_MAX_LENGTH) return '';
  return cleaned;
}

function normalizeHttpUrl(raw) {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return value;
  } catch (e) {
    return '';
  }
}

function normalizeOrder(raw) {
  const value = Number(raw);
  return Number.isFinite(value) ? Math.trunc(value) : USER_DISPLAY_ORDER;
}

/**
 * 把磁盘上的原始 manifest 归一化成运行时使用的用户显示端对象。
 * 非法时返回 null（list/create 的调用方负责 warn / 报错）。
 */
function normalizeUserManifest(raw, expectedFileNameId) {
  if (!isPlainObject(raw)) return null;

  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!USER_ID_PATTERN.test(id)) return null;
  if (expectedFileNameId && id !== expectedFileNameId) return null;

  const type = raw.type;
  if (type !== 'component' && type !== 'url') return null;

  const name = normalizeName(raw.name);
  if (!name) return null;

  const defaultSize = normalizeSize(raw.defaultSize);
  if (!defaultSize) return null;

  const order = normalizeOrder(raw.order);

  if (type === 'url') {
    const url = normalizeHttpUrl(raw.url);
    if (!url) return null;
    // 字段顺序与磁盘上的用户 manifest 保持一致，便于 list 结果与文件对照
    return {
      id,
      type,
      url,
      name,
      defaultSize,
      order,
      origin: 'user'
    };
  }

  const componentRef = typeof raw.componentRef === 'string' ? raw.componentRef.trim() : '';
  const template = BUILTIN_COMPONENT_TEMPLATES[componentRef];
  if (!template) return null;
  return {
    id,
    type,
    componentRef,
    selfManaged: typeof raw.selfManaged === 'boolean' ? raw.selfManaged : template.selfManaged,
    name,
    defaultSize,
    fixedSize: raw.fixedSize === true,
    system: false,
    order,
    origin: 'user'
  };
}

function listUserManifestEntries(rootDir) {
  let entries;
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true });
  } catch (e) {
    if (e && e.code === 'ENOENT') return [];
    console.warn(`[userDisplays] 读取用户显示端目录失败（${rootDir}）:`, e && e.message ? e.message : e);
    return [];
  }
  return entries
    .filter((entry) => entry && entry.isFile() && /\.json$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
}

function countUserManifestFiles(rootDir) {
  return listUserManifestEntries(rootDir).filter((name) => USER_MANIFEST_FILE_PATTERN.test(name)).length;
}

function readUserManifestFile(filePath, fileName) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (e) {
    console.warn(`[userDisplays] 跳过无法读取的 manifest ${fileName}:`, e && e.message ? e.message : e);
    return null;
  }
  try {
    return JSON.parse(stripBom(text));
  } catch (e) {
    console.warn(`[userDisplays] 跳过损坏的 manifest ${fileName}:`, e && e.message ? e.message : e);
    return null;
  }
}

/**
 * 列出用户目录下所有合法 manifest。
 * 损坏/非法的文件会被跳过并 warn；目录不存在时返回空数组。
 * @param {{ rootDir: string }} options rootDir 为 <userData>/displays
 * @returns {object[]}
 */
function listUserDisplays(options = {}) {
  const rootDir = resolveRootDir(options.rootDir);
  const names = listUserManifestEntries(rootDir);
  const displays = [];

  for (const fileName of names) {
    const baseName = fileName.slice(0, -'.json'.length);
    if (!USER_ID_PATTERN.test(baseName)) {
      console.warn(`[userDisplays] 跳过非法用户显示端文件名 ${fileName}（id 必须匹配 ${USER_ID_PATTERN.source}）`);
      continue;
    }
    const raw = readUserManifestFile(path.join(rootDir, fileName), fileName);
    if (!raw) continue;
    const display = normalizeUserManifest(raw, baseName);
    if (!display) {
      console.warn(`[userDisplays] 跳过非法用户显示端 manifest ${fileName}`);
      continue;
    }
    displays.push(display);
  }

  displays.sort((left, right) => (left.order - right.order) || left.id.localeCompare(right.id));
  return displays;
}

/**
 * 从内置注册表定义读取模板的 defaultSize / selfManaged。
 * 延迟 require，避免与 main/displayRegistry.js 形成加载期循环依赖。
 */
function getComponentTemplate(refId) {
  const fallback = BUILTIN_COMPONENT_TEMPLATES[refId];
  let definition = null;
  try {
    definition = require('./displayRegistry.js').getDisplayDefinition(refId);
  } catch (e) {
    // 纯 Node 测试或注册表不可用时使用内置兜底表
  }
  // selfManaged 采用“或”语义：内置定义或模板兜底任一声明 selfManaged，
  // 都不会让 DisplayHost 再装一套 SDK（display-1/display-3 的组件均自己管理）。
  const selfManaged = (typeof (definition && definition.selfManaged) === 'boolean'
    ? definition.selfManaged
    : false) || fallback.selfManaged;
  return {
    defaultSize: normalizeSize(definition && definition.defaultSize) || {
      width: fallback.defaultSize.width,
      height: fallback.defaultSize.height
    },
    selfManaged
  };
}

function generateUserId(rootDir) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const timestamp = Date.now().toString(36);
    const random = crypto.randomInt(0, 36 ** 4).toString(36).padStart(4, '0');
    const id = `user-${timestamp}-${random}`;
    if (!fs.existsSync(path.join(rootDir, `${id}.json`))) return id;
  }
  // 极端情况下随机数连续碰撞：追加额外随机字符，仍然满足 USER_ID_PATTERN
  return `user-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

function writeJsonAtomic(filePath, payload) {
  const dir = path.dirname(filePath);
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  );
  const content = `${JSON.stringify(payload, null, 2)}\n`;
  try {
    fs.writeFileSync(tmpPath, content, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(tmpPath, filePath);
  } catch (e) {
    try {
      fs.unlinkSync(tmpPath);
    } catch (cleanupError) {
      // 忽略清理失败
    }
    throw e;
  }
}

/**
 * 新建用户显示端并原子写入 <rootDir>/<id>.json。
 * @param {{ rootDir: string, name: string, templateId: 'display-1'|'display-3'|'url', url?: string }} options
 * @returns {{ ok: true, display: object } | { ok: false, error: string, message?: string }}
 */
function createUserDisplay(options = {}) {
  let rootDir;
  try {
    rootDir = resolveRootDir(options.rootDir);
  } catch (e) {
    return { ok: false, error: 'invalid-root-dir', message: '用户显示端目录无效' };
  }

  const name = normalizeName(options.name);
  if (!name) {
    return { ok: false, error: 'invalid-name', message: `显示端名称需为 ${NAME_MIN_LENGTH}–${NAME_MAX_LENGTH} 个字符` };
  }

  const templateId = typeof options.templateId === 'string' ? options.templateId.trim() : '';
  if (!TEMPLATE_IDS.has(templateId)) {
    return { ok: false, error: 'invalid-template', message: '模板必须是 display-1、display-3 或 url' };
  }

  if (countUserManifestFiles(rootDir) >= MAX_USER_DISPLAYS) {
    return { ok: false, error: 'limit-exceeded', message: `用户显示端最多 ${MAX_USER_DISPLAYS} 个` };
  }

  const id = generateUserId(rootDir);
  let display;

  if (templateId === 'url') {
    const url = normalizeHttpUrl(options.url);
    if (!url) {
      return { ok: false, error: 'invalid-url', message: 'URL 必须是 http/https 地址' };
    }
    display = {
      id,
      type: 'url',
      url,
      name,
      defaultSize: { width: 1900, height: 600 },
      order: USER_DISPLAY_ORDER,
      origin: 'user'
    };
  } else {
    const template = getComponentTemplate(templateId);
    display = {
      id,
      type: 'component',
      componentRef: templateId,
      selfManaged: template.selfManaged,
      name,
      defaultSize: template.defaultSize,
      fixedSize: false,
      system: false,
      order: USER_DISPLAY_ORDER,
      origin: 'user'
    };
  }

  const filePath = path.join(rootDir, `${id}.json`);
  try {
    fs.mkdirSync(rootDir, { recursive: true });
    writeJsonAtomic(filePath, display);
  } catch (e) {
    return {
      ok: false,
      error: 'write-failed',
      message: `写入用户显示端失败: ${e && e.message ? e.message : e}`
    };
  }

  return { ok: true, display };
}

/**
 * 删除用户显示端。只允许删除 user- 开头且文件名合法的 manifest。
 * @param {{ rootDir: string, id: string }} options
 * @returns {{ ok: true, id: string } | { ok: false, error: string }}
 */
function removeUserDisplay(options = {}) {
  let rootDir;
  try {
    rootDir = resolveRootDir(options.rootDir);
  } catch (e) {
    return { ok: false, error: 'invalid-root-dir' };
  }

  const id = typeof options.id === 'string' ? options.id.trim() : '';
  if (!USER_ID_PATTERN.test(id)) {
    return { ok: false, error: 'invalid-id' };
  }

  const resolvedRoot = path.resolve(rootDir);
  const filePath = path.resolve(resolvedRoot, `${id}.json`);
  if (path.dirname(filePath) !== resolvedRoot) {
    return { ok: false, error: 'invalid-id' };
  }

  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch (e) {
    return { ok: false, error: 'not-found' };
  }
  if (!stat.isFile()) {
    return { ok: false, error: 'not-found' };
  }

  try {
    fs.unlinkSync(filePath);
  } catch (e) {
    return {
      ok: false,
      error: 'remove-failed',
      message: `删除用户显示端失败: ${e && e.message ? e.message : e}`
    };
  }

  return { ok: true, id };
}

module.exports = {
  USER_DISPLAYS_DIRNAME,
  USER_ID_PATTERN,
  USER_MANIFEST_FILE_PATTERN,
  MAX_USER_DISPLAYS,
  USER_DISPLAY_ORDER,
  TEMPLATE_IDS,
  BUILTIN_COMPONENT_TEMPLATES,
  normalizeName,
  normalizeHttpUrl,
  listUserDisplays,
  createUserDisplay,
  removeUserDisplay
};
