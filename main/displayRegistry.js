'use strict';

/**
 * 显示端注册表（主进程侧）
 *
 * 职责：
 * - 读取构建产物 displays/display-registry.json
 * - 与内置兜底表合并，保证注册表缺失/损坏时行为与旧版本一致
 * - 合并 <userData>/displays/*.json 用户 manifest（打包后动态新增的显示端）
 * - 提供显示端 entry / 尺寸 / 系统属性 的只读查询
 *
 * 设计约束：
 * - 不在这里做任何窗口/设置逻辑，只做解析
 * - 读取失败永不抛异常，最坏情况退回 FALLBACK_DISPLAYS
 * - 允许通过 METRO_PIDS_APP_ROOT 覆盖根目录（测试用）；
 *   METRO_PIDS_USERDATA 覆盖 userData 根目录（其下拼 displays/）
 * - 设置了 METRO_PIDS_APP_ROOT 且未设置 METRO_PIDS_USERDATA 时视为测试隔离，
 *   不读取真实 userData
 */

const fs = require('fs');
const path = require('path');
const userDisplays = require('./userDisplays.js');

const REGISTRY_SCHEMA_VERSION = 1;
const REGISTRY_REL_PATH = path.join('displays', 'display-registry.json');

// 与迁移前 main.js 的硬编码行为保持一致。
// 注意：display-2/3 的 fixedSize 是运行时行为（main.js 会强制 1900x600），
// 与 displays/config.json 中展示用的 1600x620 无关。
const FALLBACK_DISPLAYS = Object.freeze({
  'display-1': {
    id: 'display-1',
    type: 'legacy',
    entry: 'displays/display-1/display_window.html',
    name: '主显示器',
    nameKey: 'displayBuiltin.display1.name',
    description: '主要显示端，用于主要信息展示',
    descriptionKey: 'displayBuiltin.display1.description',
    defaultSize: { width: 1900, height: 600 },
    fixedSize: false,
    system: true,
    order: 10,
    capabilities: {}
  },
  'display-2': {
    id: 'display-2',
    type: 'legacy',
    entry: 'displays/display-2/display_window.html',
    name: '副显示器',
    nameKey: 'displayBuiltin.display2.name',
    description: '辅助显示端，用于补充信息展示',
    descriptionKey: 'displayBuiltin.display2.description',
    defaultSize: { width: 1900, height: 600 },
    fixedSize: true,
    system: true,
    order: 20,
    capabilities: {}
  },
  'display-3': {
    id: 'display-3',
    type: 'legacy',
    entry: 'displays/display-3/display_window.html',
    name: 'LCD弧形布局',
    nameKey: 'displayBuiltin.display3.name',
    description: '通用 LCD 弧形线路图显示端',
    descriptionKey: 'displayBuiltin.display3.description',
    defaultSize: { width: 1900, height: 600 },
    fixedSize: true,
    system: true,
    order: 30,
    capabilities: {}
  }
});

let cachedRegistry = null;
let cachedKey = '';

function getAppRoot() {
  const override = process.env.METRO_PIDS_APP_ROOT;
  if (override && String(override).trim()) return path.resolve(String(override).trim());
  try {
    // 延迟 require electron，保证本模块可以在纯 Node 测试中使用
    const electron = require('electron');
    if (electron && electron.app && typeof electron.app.getAppPath === 'function') {
      return electron.app.getAppPath();
    }
  } catch (e) {
    // 非 Electron 环境（测试/脚本）
  }
  // out/main -> 仓库根目录
  return path.resolve(__dirname, '..', '..');
}

function getRegistryCandidates() {
  const override = process.env.METRO_PIDS_APP_ROOT;
  // 测试/隔离模式：只读指定根目录，避免回退到仓库里的注册表
  if (override && String(override).trim()) {
    return [path.join(path.resolve(String(override).trim()), REGISTRY_REL_PATH)];
  }
  const root = getAppRoot();
  return [
    path.join(root, REGISTRY_REL_PATH),
    path.join(__dirname, '..', '..', REGISTRY_REL_PATH),
    path.join(process.cwd(), REGISTRY_REL_PATH)
  ];
}

function readJsonFile(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function normalizeSize(raw, fallback) {
  const width = Number(raw && raw.width);
  const height = Number(raw && raw.height);
  if (Number.isFinite(width) && width >= 100 && Number.isFinite(height) && height >= 100) {
    return { width: Math.floor(width), height: Math.floor(height) };
  }
  return fallback;
}

function normalizeDefinition(id, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = raw.type === 'component' || raw.type === 'url' ? raw.type : 'legacy';
  const fallback = FALLBACK_DISPLAYS[id];
  const origin = raw.origin === 'user' ? 'user' : 'builtin';
  const entry = typeof raw.entry === 'string' && raw.entry.trim() ? raw.entry.trim() : '';
  const component = typeof raw.component === 'string' && raw.component.trim() ? raw.component.trim() : '';
  const componentRef = typeof raw.componentRef === 'string' && raw.componentRef.trim() ? raw.componentRef.trim() : '';
  const url = typeof raw.url === 'string' && raw.url.trim() ? raw.url.trim() : '';
  return {
    id,
    type,
    entry,
    component,
    componentRef,
    url,
    name: typeof raw.name === 'string' ? raw.name : (fallback ? fallback.name : id),
    nameKey: typeof raw.nameKey === 'string' ? raw.nameKey : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    descriptionKey: typeof raw.descriptionKey === 'string' ? raw.descriptionKey : '',
    defaultSize: normalizeSize(raw.defaultSize, fallback ? fallback.defaultSize : { width: 1900, height: 600 }),
    fixedSize: raw.fixedSize === true,
    selfManaged: raw.selfManaged === true,
    // 用户目录里的 manifest 永远不是系统显示端，避免绕过 UI 的删除保护
    system: origin === 'user' ? false : raw.system === true,
    order: Number.isFinite(Number(raw.order))
      ? Number(raw.order)
      : (origin === 'user' ? userDisplays.USER_DISPLAY_ORDER : 1000),
    origin,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    capabilities: raw.capabilities && typeof raw.capabilities === 'object' ? raw.capabilities : {}
  };
}

/**
 * 解析用户显示端目录：<userData>/displays。
 *
 * 隔离规则：
 * - METRO_PIDS_USERDATA 优先级最高（值作为 userData 根，下面拼 displays/）
 * - 设置了 METRO_PIDS_APP_ROOT 且没有 METRO_PIDS_USERDATA 时，视为测试隔离，
 *   不读取真实 userData
 * - 其余情况延迟 require electron，取 app.getPath('userData')
 */
function getUserDisplaysRootDir() {
  const userDataOverride = process.env.METRO_PIDS_USERDATA;
  if (userDataOverride && String(userDataOverride).trim()) {
    return path.join(path.resolve(String(userDataOverride).trim()), userDisplays.USER_DISPLAYS_DIRNAME);
  }
  const appRootOverride = process.env.METRO_PIDS_APP_ROOT;
  if (appRootOverride && String(appRootOverride).trim()) return '';
  try {
    const electron = require('electron');
    if (electron && electron.app && typeof electron.app.getPath === 'function') {
      return path.join(electron.app.getPath('userData'), userDisplays.USER_DISPLAYS_DIRNAME);
    }
  } catch (e) {
    // 非 Electron 环境（测试/脚本）
  }
  return '';
}

/**
 * 用户目录缓存签名：文件名 + mtime + size。
 * 新增/删除/重写 manifest 都会改变签名，从而让 getRegistry 重新合并。
 */
function getUserDisplaysSignature(rootDir) {
  if (!rootDir) return 'no-user-dir';
  let names;
  try {
    names = fs.readdirSync(rootDir);
  } catch (e) {
    return 'missing';
  }
  const parts = names
    .filter((name) => userDisplays.USER_MANIFEST_FILE_PATTERN.test(name))
    .sort((left, right) => left.localeCompare(right))
    .map((name) => {
      try {
        const stat = fs.statSync(path.join(rootDir, name));
        return `${name}:${stat.mtimeMs}:${stat.size}`;
      } catch (e) {
        return `${name}:stat-failed`;
      }
    });
  return parts.length ? parts.join('|') : 'empty';
}

function buildMergedRegistry(rawRegistry, userList = []) {
  const merged = {};
  for (const [id, def] of Object.entries(FALLBACK_DISPLAYS)) {
    merged[id] = { ...def, origin: 'builtin', componentRef: '' };
  }

  const source = rawRegistry && rawRegistry.displays && typeof rawRegistry.displays === 'object'
    ? rawRegistry.displays
    : {};

  for (const [id, raw] of Object.entries(source)) {
    const normalized = normalizeDefinition(id, raw);
    if (normalized) merged[id] = normalized;
  }

  // 用户 manifest 在内置注册表之后合并；id 冲突时忽略用户项（内置优先）
  for (const raw of userList) {
    if (!raw || typeof raw !== 'object' || !raw.id) continue;
    const id = String(raw.id);
    if (merged[id]) {
      console.warn(`[displayRegistry] 忽略与内置显示端冲突的用户显示端 id "${id}"`);
      continue;
    }
    const normalized = normalizeDefinition(id, { ...raw, origin: 'user' });
    if (normalized) merged[id] = normalized;
  }

  return merged;
}

function loadRegistryFromDisk() {
  const candidates = getRegistryCandidates();
  for (const candidate of candidates) {
    if (!candidate) continue;
    const parsed = readJsonFile(candidate);
    if (!parsed || typeof parsed !== 'object') continue;
    if (parsed.version !== undefined && Number(parsed.version) !== REGISTRY_SCHEMA_VERSION) {
      console.warn(`[displayRegistry] 忽略不支持的注册表版本 ${parsed.version}: ${candidate}`);
      continue;
    }
    return { parsed, sourcePath: candidate };
  }
  return null;
}

function getRegistry() {
  const loaded = loadRegistryFromDisk();
  let mtime = 0;
  if (loaded) {
    try {
      mtime = fs.statSync(loaded.sourcePath).mtimeMs;
    } catch (e) {
      mtime = 0;
    }
  }
  const userDir = getUserDisplaysRootDir();
  const userSignature = getUserDisplaysSignature(userDir);
  const key = `${loaded ? `${loaded.sourcePath}:${mtime}` : 'fallback'}|user:${userSignature}`;
  if (cachedRegistry && cachedKey === key) return cachedRegistry;

  let userList = [];
  if (userDir) {
    try {
      userList = userDisplays.listUserDisplays({ rootDir: userDir });
    } catch (e) {
      console.warn('[displayRegistry] 读取用户显示端失败:', e && e.message ? e.message : e);
      userList = [];
    }
  }

  const displays = buildMergedRegistry(loaded ? loaded.parsed : null, userList);
  cachedRegistry = {
    version: REGISTRY_SCHEMA_VERSION,
    sourcePath: loaded ? loaded.sourcePath : '',
    userDisplaysPath: userDir || '',
    displays
  };
  cachedKey = key;
  return cachedRegistry;
}

function listDisplayDefinitions() {
  return Object.values(getRegistry().displays)
    .slice()
    .sort((a, b) => (a.order - b.order) || String(a.id).localeCompare(String(b.id)));
}

function getDisplayDefinition(displayId) {
  if (!displayId) return null;
  return getRegistry().displays[String(displayId)] || null;
}

/**
 * 返回 legacy 显示端的 HTML 相对路径；非 legacy 或缺失时返回 null。
 * 调用方（main.js）必须在返回 null 时保留旧的兜底逻辑。
 */
function getDisplayEntry(displayId) {
  const def = getDisplayDefinition(displayId);
  if (!def || def.type !== 'legacy') return null;
  return def.entry || null;
}

function getDisplaySize(displayId) {
  const def = getDisplayDefinition(displayId);
  return def ? def.defaultSize : null;
}

function isFixedSizeDisplay(displayId) {
  const def = getDisplayDefinition(displayId);
  return !!(def && def.fixedSize);
}

function getSystemDisplayIds() {
  return listDisplayDefinitions().filter((def) => def.system).map((def) => def.id);
}

function clearCache() {
  cachedRegistry = null;
  cachedKey = '';
}

// 语义化别名：新增/删除用户 manifest 后调用，强制下一次查询重新合并
function reload() {
  clearCache();
}

module.exports = {
  REGISTRY_SCHEMA_VERSION,
  REGISTRY_REL_PATH,
  FALLBACK_DISPLAYS,
  getUserDisplaysRootDir,
  getRegistry,
  listDisplayDefinitions,
  getDisplayDefinition,
  getDisplayEntry,
  getDisplaySize,
  isFixedSizeDisplay,
  getSystemDisplayIds,
  clearCache,
  reload
};
