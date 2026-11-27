// 用户显示端（userData 动态 manifest）测试
// node --test scripts/user-displays.test.mjs
//
// 全部使用 os.tmpdir() 下的临时目录，不写仓库；通过 METRO_PIDS_APP_ROOT /
// METRO_PIDS_USERDATA 隔离主进程注册表，避免读到真实 userData / 仓库注册表。

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

import { normalizeManifest, validateManifest } from '../displays/shared/registry/validate.mjs';

const require = createRequire(import.meta.url);
const userDisplays = require('../main/userDisplays.js');
const registry = require('../main/displayRegistry.js');

const ORIGINAL_APP_ROOT = process.env.METRO_PIDS_APP_ROOT;
const ORIGINAL_USERDATA = process.env.METRO_PIDS_USERDATA;

function makeRoot(t, prefix = 'metro-user-displays-') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function makeDisplaysDir(t) {
  return path.join(makeRoot(t), 'displays');
}

function writeJson(filePath, payload) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

function validUserManifest(id, overrides = {}) {
  return {
    id,
    type: 'component',
    componentRef: 'display-1',
    selfManaged: true,
    name: '用户屏',
    defaultSize: { width: 1900, height: 600 },
    fixedSize: false,
    system: false,
    order: 5000,
    origin: 'user',
    ...overrides
  };
}

test.afterEach(() => {
  if (ORIGINAL_APP_ROOT === undefined) delete process.env.METRO_PIDS_APP_ROOT;
  else process.env.METRO_PIDS_APP_ROOT = ORIGINAL_APP_ROOT;
  if (ORIGINAL_USERDATA === undefined) delete process.env.METRO_PIDS_USERDATA;
  else process.env.METRO_PIDS_USERDATA = ORIGINAL_USERDATA;
  registry.clearCache();
});

test('create: display-1 / display-3 component 模板与文件落盘', (t) => {
  const rootDir = makeDisplaysDir(t);

  const one = userDisplays.createUserDisplay({
    rootDir,
    name: '  我的主屏  ',
    templateId: 'display-1'
  });
  assert.equal(one.ok, true, one.error);
  const d1 = one.display;
  assert.match(d1.id, /^user-[a-z0-9]+-[a-z0-9]{4}$/);
  assert.equal(d1.type, 'component');
  assert.equal(d1.componentRef, 'display-1');
  assert.equal(d1.selfManaged, true);
  assert.equal(d1.name, '我的主屏');
  assert.deepEqual(d1.defaultSize, { width: 1900, height: 600 });
  assert.equal(d1.fixedSize, false);
  assert.equal(d1.system, false);
  assert.equal(d1.order, 5000);
  assert.equal(d1.origin, 'user');

  // 原子写入：目标文件内容与返回值一致，且不残留 tmp 文件
  const onDisk = JSON.parse(fs.readFileSync(path.join(rootDir, `${d1.id}.json`), 'utf8'));
  assert.deepEqual(onDisk, d1);
  assert.deepEqual(fs.readdirSync(rootDir).filter((name) => name.endsWith('.tmp')), []);

  const three = userDisplays.createUserDisplay({
    rootDir,
    name: 'LCD 弧形屏',
    templateId: 'display-3'
  });
  assert.equal(three.ok, true, three.error);
  assert.equal(three.display.componentRef, 'display-3');
  // display-3/DisplayWindow.vue 自己管理 SYNC/键盘/缩放，必须 selfManaged=true
  assert.equal(three.display.selfManaged, true);
  assert.equal(three.display.type, 'component');

  const listed = userDisplays.listUserDisplays({ rootDir });
  assert.deepEqual(listed.map((item) => item.id).sort(), [d1.id, three.display.id].sort());
  // list 归一化结果应与 create 返回值/磁盘文件一致
  assert.deepEqual(listed.find((item) => item.id === d1.id), d1);
  assert.deepEqual(listed.find((item) => item.id === three.display.id), three.display);
});

test('create: url 模板接受 http/https，拒绝其它协议', (t) => {
  const rootDir = makeDisplaysDir(t);

  const https = userDisplays.createUserDisplay({
    rootDir,
    name: '在线屏',
    templateId: 'url',
    url: '  https://example.com/display.html?x=1  '
  });
  assert.equal(https.ok, true, https.error);
  assert.equal(https.display.type, 'url');
  assert.equal(https.display.url, 'https://example.com/display.html?x=1');
  assert.equal(https.display.origin, 'user');
  assert.equal(https.display.order, 5000);
  assert.equal(Object.hasOwn(https.display, 'componentRef'), false);

  const http = userDisplays.createUserDisplay({
    rootDir,
    name: 'HTTP 屏',
    templateId: 'url',
    url: 'http://example.com/display.html'
  });
  assert.equal(http.ok, true, http.error);

  const listed = userDisplays.listUserDisplays({ rootDir });
  assert.deepEqual(listed.find((item) => item.id === https.display.id), https.display);
  assert.deepEqual(listed.find((item) => item.id === http.display.id), http.display);

  for (const badUrl of ['ftp://example.com/x', 'javascript:alert(1)', 'not a url', '']) {
    const result = userDisplays.createUserDisplay({
      rootDir,
      name: '坏 URL',
      templateId: 'url',
      url: badUrl
    });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'invalid-url', `badUrl=${JSON.stringify(badUrl)}`);
  }
});

test('create: 非法模板 / 名称 / 控制字符', (t) => {
  const rootDir = makeDisplaysDir(t);

  for (const templateId of ['display-2', 'legacy', 'display-4', '']) {
    const result = userDisplays.createUserDisplay({ rootDir, name: '测试', templateId });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'invalid-template', `templateId=${JSON.stringify(templateId)}`);
  }

  const tooLong = '名'.repeat(61);
  for (const name of ['', '   ', tooLong, '\u0000\u0001']) {
    const result = userDisplays.createUserDisplay({ rootDir, name, templateId: 'display-1' });
    assert.equal(result.ok, false);
    assert.equal(result.error, 'invalid-name', `name=${JSON.stringify(name)}`);
  }

  const cleaned = userDisplays.createUserDisplay({
    rootDir,
    name: '  主\u0000屏\n  ',
    templateId: 'display-1'
  });
  assert.equal(cleaned.ok, true, cleaned.error);
  assert.equal(cleaned.display.name, '主屏');
});

test('list: 跳过损坏 JSON / 非法 id / 非法字段，目录缺失返回空数组', (t) => {
  const rootDir = makeDisplaysDir(t);
  const created = userDisplays.createUserDisplay({ rootDir, name: '合法屏', templateId: 'display-1' });
  assert.equal(created.ok, true, created.error);

  fs.writeFileSync(path.join(rootDir, 'user-broken.json'), '{ not valid json', 'utf8');
  writeJson(path.join(rootDir, 'user-mismatch.json'), validUserManifest('user-other'));
  writeJson(path.join(rootDir, 'user-badtype.json'), validUserManifest('user-badtype', { type: 'legacy' }));
  writeJson(path.join(rootDir, 'user-badref.json'), validUserManifest('user-badref', { componentRef: 'display-2' }));
  writeJson(path.join(rootDir, 'user-badurl.json'), validUserManifest('user-badurl', {
    type: 'url',
    url: 'file:///etc/passwd'
  }));
  writeJson(path.join(rootDir, 'not-user.json'), validUserManifest('not-user'));
  fs.writeFileSync(path.join(rootDir, 'user-ignore.tmp'), '{}', 'utf8');

  const listed = userDisplays.listUserDisplays({ rootDir });
  assert.deepEqual(listed.map((item) => item.id), [created.display.id]);

  const missing = userDisplays.listUserDisplays({ rootDir: path.join(rootDir, 'does-not-exist') });
  assert.deepEqual(missing, []);
});

test('remove: 只删除合法 user- manifest，非法 id / 不存在时拒绝', (t) => {
  const rootDir = makeDisplaysDir(t);
  const created = userDisplays.createUserDisplay({ rootDir, name: '待删除', templateId: 'display-1' });
  assert.equal(created.ok, true, created.error);

  const removed = userDisplays.removeUserDisplay({ rootDir, id: created.display.id });
  assert.deepEqual(removed, { ok: true, id: created.display.id });
  assert.equal(fs.existsSync(path.join(rootDir, `${created.display.id}.json`)), false);

  const again = userDisplays.removeUserDisplay({ rootDir, id: created.display.id });
  assert.equal(again.ok, false);
  assert.equal(again.error, 'not-found');

  for (const id of ['display-1', 'display-2', 'not-user', '../escape', 'user-../x', '']) {
    const result = userDisplays.removeUserDisplay({ rootDir, id });
    assert.equal(result.ok, false, `id=${JSON.stringify(id)}`);
    assert.equal(result.error, 'invalid-id', `id=${JSON.stringify(id)}`);
  }
});

test('create: 每个用户目录最多 50 个，超限拒绝', (t) => {
  const rootDir = makeDisplaysDir(t);
  for (let index = 0; index < 50; index += 1) {
    const id = `user-limit-${String(index).padStart(2, '0')}`;
    writeJson(path.join(rootDir, `${id}.json`), validUserManifest(id));
  }

  const result = userDisplays.createUserDisplay({ rootDir, name: '第 51 个', templateId: 'display-1' });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'limit-exceeded');
  assert.equal(
    fs.readdirSync(rootDir).filter((name) => /^user-[a-z0-9-]+\.json$/.test(name)).length,
    50
  );
});

test('registry: 合并 userData manifest，缓存随文件列表变化', (t) => {
  const appRoot = makeRoot(t, 'metro-app-root-');
  const userDataRoot = makeRoot(t, 'metro-userdata-');
  const rootDir = path.join(userDataRoot, 'displays');
  process.env.METRO_PIDS_APP_ROOT = appRoot;
  process.env.METRO_PIDS_USERDATA = userDataRoot;
  registry.clearCache();

  // 内置兜底三个显示端
  assert.deepEqual(
    registry.listDisplayDefinitions().map((item) => item.id),
    ['display-1', 'display-2', 'display-3']
  );

  const created = userDisplays.createUserDisplay({ rootDir, name: '用户主屏', templateId: 'display-1' });
  assert.equal(created.ok, true, created.error);
  const userId = created.display.id;

  // 不调用 clearCache 也应检测到用户目录变化（缓存 key 含文件列表/mtime）
  const afterCreate = registry.listDisplayDefinitions();
  const merged = afterCreate.find((item) => item.id === userId);
  assert.ok(merged, '用户显示端应被合并进注册表');
  assert.equal(merged.origin, 'user');
  assert.equal(merged.order, 5000);
  assert.equal(merged.type, 'component');
  assert.equal(merged.componentRef, 'display-1');
  assert.equal(merged.selfManaged, true);
  assert.equal(merged.system, false);
  assert.deepEqual(afterCreate.slice(0, 3).map((item) => item.id), ['display-1', 'display-2', 'display-3']);

  const second = userDisplays.createUserDisplay({ rootDir, name: '在线屏', templateId: 'url', url: 'https://example.com/x' });
  assert.equal(second.ok, true, second.error);
  assert.ok(registry.getDisplayDefinition(second.display.id));
  assert.equal(registry.getDisplayDefinition(second.display.id).origin, 'user');

  // 删除后下一次查询应消失
  assert.equal(userDisplays.removeUserDisplay({ rootDir, id: second.display.id }).ok, true);
  assert.equal(registry.getDisplayDefinition(second.display.id), null);
  assert.ok(registry.getDisplayDefinition(userId));
});

test('registry: 同名 manifest 重写（mtime 变化）也会让缓存失效', (t) => {
  const appRoot = makeRoot(t, 'metro-app-root-');
  const userDataRoot = makeRoot(t, 'metro-userdata-');
  const rootDir = path.join(userDataRoot, 'displays');
  process.env.METRO_PIDS_APP_ROOT = appRoot;
  process.env.METRO_PIDS_USERDATA = userDataRoot;
  registry.clearCache();

  const created = userDisplays.createUserDisplay({ rootDir, name: '旧名称', templateId: 'display-1' });
  assert.equal(created.ok, true, created.error);
  assert.equal(registry.getDisplayDefinition(created.display.id).name, '旧名称');

  const filePath = path.join(rootDir, `${created.display.id}.json`);
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  raw.name = '新名称';
  writeJson(filePath, raw);
  // 强制更新 mtime：文件名与大小都不变，只能靠 mtime 让缓存 key 变化
  const future = new Date(Date.now() + 5000);
  fs.utimesSync(filePath, future, future);

  assert.equal(registry.getDisplayDefinition(created.display.id).name, '新名称');
});

test('registry: 用户 id 与内置注册表冲突时忽略用户项并 warn', (t) => {
  const appRoot = makeRoot(t, 'metro-app-root-');
  writeJson(path.join(appRoot, 'displays', 'display-registry.json'), {
    version: 1,
    displays: {
      'user-shared': {
        id: 'user-shared',
        type: 'component',
        component: './DisplayWindow.vue',
        name: '内置同名屏',
        defaultSize: { width: 1900, height: 600 }
      }
    }
  });

  const userDataRoot = makeRoot(t, 'metro-userdata-');
  writeJson(
    path.join(userDataRoot, 'displays', 'user-shared.json'),
    validUserManifest('user-shared', { name: '用户同名屏', type: 'url', url: 'https://user.example/x' })
  );

  process.env.METRO_PIDS_APP_ROOT = appRoot;
  process.env.METRO_PIDS_USERDATA = userDataRoot;
  registry.clearCache();

  const originalWarn = console.warn;
  const warnings = [];
  console.warn = (...args) => {
    warnings.push(args.map((arg) => String(arg)).join(' '));
  };
  t.after(() => {
    console.warn = originalWarn;
  });

  const definition = registry.getDisplayDefinition('user-shared');
  assert.equal(definition.name, '内置同名屏');
  assert.equal(definition.origin, 'builtin');
  assert.equal(definition.type, 'component');
  assert.equal(definition.url, '');
  assert.equal(
    registry.listDisplayDefinitions().filter((item) => item.id === 'user-shared').length,
    1
  );
  assert.ok(
    warnings.some((message) => message.includes('忽略与内置显示端冲突')),
    `expected conflict warning, got: ${warnings.join(' | ')}`
  );
});

test('validate: componentRef / origin 字段与 component 二选一', () => {
  const base = {
    id: 'user-validate-01',
    type: 'component',
    name: '用户屏',
    defaultSize: { width: 1900, height: 600 }
  };

  // componentRef 单独即可通过 component 类型要求
  assert.deepEqual(validateManifest({ ...base, componentRef: 'display-1' }), { ok: true, errors: [] });

  // 两者都没有时报错
  const missing = validateManifest(base);
  assert.equal(missing.ok, false);
  assert.match(missing.errors.join('\n'), /component 或 componentRef/);

  // componentRef 必须是字符串
  const badRef = validateManifest({ ...base, componentRef: 123 });
  assert.equal(badRef.ok, false);
  assert.match(badRef.errors.join('\n'), /componentRef/);

  // origin 取值校验
  assert.deepEqual(
    validateManifest({ ...base, componentRef: 'display-1', origin: 'user' }),
    { ok: true, errors: [] }
  );
  const badOrigin = validateManifest({ ...base, componentRef: 'display-1', origin: 'cloud' });
  assert.equal(badOrigin.ok, false);
  assert.match(badOrigin.errors.join('\n'), /origin 必须是 builtin \/ user/);

  // normalize 默认 origin=builtin，且不覆盖显式 user
  const normalized = normalizeManifest(base);
  assert.equal(normalized.origin, 'builtin');
  assert.equal(normalizeManifest({ ...base, origin: 'user' }).origin, 'user');
});
