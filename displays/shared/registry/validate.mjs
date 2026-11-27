// 显示端 manifest 校验与归一化（零依赖，Node ESM）。
// 契约见同目录 README.md 与 display-config.schema.json。
//
// 导出：
//   normalizeManifest(raw, { folderName }) -> 补全默认值后的 manifest 副本
//   validateManifest(manifest, { folderName }) -> { ok, errors: string[] }
//
// 注意：schema 的 required 里写了 name，但本契约要求 name / nameKey 至少一个，
// 因此这里按 README/任务规则校验（nameKey-only 亦可），见 README 的“name / nameKey 二选一”。

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,63}$/;
const DISPLAY_TYPES = ['legacy', 'component', 'url'];
const DISPLAY_ORIGINS = ['builtin', 'user'];
const TYPE_REQUIRED_FIELD = {
  legacy: 'entry',
  url: 'url'
};
const KNOWN_FIELDS = new Set([
  '$schema',
  'id',
  'type',
  'entry',
  'component',
  'componentRef',
  'url',
  'name',
  'nameKey',
  'description',
  'descriptionKey',
  'defaultSize',
  'fixedSize',
  'selfManaged',
  'system',
  'order',
  'origin',
  'notes',
  'capabilities'
]);
const STRING_FIELDS = [
  '$schema',
  'entry',
  'component',
  'componentRef',
  'url',
  'name',
  'nameKey',
  'description',
  'descriptionKey',
  'origin',
  'notes'
];
const SIZE_MIN = 100;
const SIZE_MAX = 16384;

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInteger(value) {
  return typeof value === 'number' && Number.isInteger(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function hasOwn(target, key) {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/**
 * 补全 manifest 的默认值，返回新对象（不修改入参）。
 * 默认值：fixedSize=false、system=false、order=1000、origin=builtin、capabilities={}。
 * 未知字段与非法值会原样保留，交给 validateManifest 报告，
 * 避免 normalize 悄悄“修好”一个非法 manifest。
 */
export function normalizeManifest(raw, options = {}) {
  void options; // folderName 仅用于保持调用签名一致，归一化本身不依赖目录名
  if (!isPlainObject(raw)) {
    return raw;
  }
  const manifest = { ...raw };
  if (manifest.fixedSize === undefined) {
    manifest.fixedSize = false;
  }
  if (manifest.selfManaged === undefined) {
    manifest.selfManaged = false;
  }
  if (manifest.system === undefined) {
    manifest.system = false;
  }
  if (manifest.order === undefined) {
    manifest.order = 1000;
  }
  if (manifest.origin === undefined) {
    manifest.origin = 'builtin';
  }
  if (manifest.capabilities === undefined) {
    manifest.capabilities = {};
  }
  return manifest;
}

/**
 * 校验 manifest。folderName 存在时额外要求 id 与目录名一致。
 * 永不抛异常，所有问题都以字符串数组返回。
 */
export function validateManifest(manifest, options = {}) {
  const folderName = typeof options.folderName === 'string' ? options.folderName : undefined;
  const errors = [];

  if (!isPlainObject(manifest)) {
    return { ok: false, errors: ['manifest 必须是 JSON 对象'] };
  }

  for (const key of Object.keys(manifest)) {
    if (!KNOWN_FIELDS.has(key)) {
      errors.push(`未知字段 "${key}"`);
    }
  }

  // id
  if (!hasOwn(manifest, 'id')) {
    errors.push('缺少必填字段 id');
  } else if (typeof manifest.id !== 'string' || !ID_PATTERN.test(manifest.id)) {
    errors.push(
      `id 必须匹配 ${ID_PATTERN.source}，实际为 ${JSON.stringify(manifest.id)}`
    );
  } else if (folderName !== undefined && manifest.id !== folderName) {
    errors.push(`id "${manifest.id}" 必须与目录名 "${folderName}" 一致`);
  }

  // type 及类型必填字段
  if (!hasOwn(manifest, 'type')) {
    errors.push('缺少必填字段 type');
  } else if (!DISPLAY_TYPES.includes(manifest.type)) {
    errors.push(
      `type 必须是 ${DISPLAY_TYPES.join(' / ')} 之一，实际为 ${JSON.stringify(manifest.type)}`
    );
  } else if (manifest.type === 'component') {
    // component / componentRef 二选一：componentRef 引用内置显示端的 .vue，不复制组件
    const hasComponent = isNonEmptyString(manifest.component);
    const hasComponentRef = isNonEmptyString(manifest.componentRef);
    if (!hasComponent && !hasComponentRef) {
      errors.push('type 为 component 时必须提供非空字符串 component 或 componentRef');
    }
  } else {
    const required = TYPE_REQUIRED_FIELD[manifest.type];
    if (!isNonEmptyString(manifest[required])) {
      errors.push(`type 为 ${manifest.type} 时必须提供非空字符串 ${required}`);
    }
  }

  // componentRef（可选）：出现时必须是非空字符串
  if (manifest.componentRef !== undefined && !isNonEmptyString(manifest.componentRef)) {
    errors.push('componentRef 必须是非空字符串');
  }

  // origin（可选）：builtin / user，缺省按 builtin 处理
  if (manifest.origin !== undefined && !DISPLAY_ORIGINS.includes(manifest.origin)) {
    errors.push(
      `origin 必须是 ${DISPLAY_ORIGINS.join(' / ')} 之一，实际为 ${JSON.stringify(manifest.origin)}`
    );
  }

  // name / nameKey 二选一
  if (!isNonEmptyString(manifest.name) && !isNonEmptyString(manifest.nameKey)) {
    errors.push('name 或 nameKey 至少提供一个非空字符串');
  }

  // 其余字符串字段类型
  for (const field of STRING_FIELDS) {
    if (manifest[field] !== undefined && typeof manifest[field] !== 'string') {
      errors.push(`${field} 必须是字符串`);
    }
  }

  // defaultSize
  if (!hasOwn(manifest, 'defaultSize')) {
    errors.push('缺少必填字段 defaultSize');
  } else if (!isPlainObject(manifest.defaultSize)) {
    errors.push('defaultSize 必须是对象');
  } else {
    const size = manifest.defaultSize;
    for (const key of Object.keys(size)) {
      if (key !== 'width' && key !== 'height') {
        errors.push(`defaultSize 存在未知字段 "${key}"`);
      }
    }
    for (const dimension of ['width', 'height']) {
      const value = size[dimension];
      if (value === undefined) {
        errors.push(`defaultSize.${dimension} 缺失`);
      } else if (!isInteger(value) || value < SIZE_MIN || value > SIZE_MAX) {
        errors.push(
          `defaultSize.${dimension} 必须是 ${SIZE_MIN}..${SIZE_MAX} 的整数，实际为 ${JSON.stringify(value)}`
        );
      }
    }
  }

  // 布尔字段
  for (const field of ['fixedSize', 'selfManaged', 'system']) {
    if (manifest[field] !== undefined && typeof manifest[field] !== 'boolean') {
      errors.push(`${field} 必须是布尔值`);
    }
  }

  // order
  if (manifest.order !== undefined && !isInteger(manifest.order)) {
    errors.push(`order 必须是整数，实际为 ${JSON.stringify(manifest.order)}`);
  }

  // capabilities
  if (manifest.capabilities !== undefined && !isPlainObject(manifest.capabilities)) {
    errors.push('capabilities 必须是对象');
  }

  return { ok: errors.length === 0, errors };
}
