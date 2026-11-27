import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const registry = require('../main/displayRegistry.js');

const ORIGINAL_ROOT = process.env.METRO_PIDS_APP_ROOT;

function makeRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'metro-registry-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function writeRegistry(root, payload) {
  const dir = path.join(root, 'displays');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'display-registry.json'), JSON.stringify(payload, null, 2), 'utf8');
}

test.afterEach(() => {
  if (ORIGINAL_ROOT === undefined) delete process.env.METRO_PIDS_APP_ROOT;
  else process.env.METRO_PIDS_APP_ROOT = ORIGINAL_ROOT;
  registry.clearCache();
});

test('注册表缺失时回退到内置的三个显示端', (t) => {
  const root = makeRoot(t);
  process.env.METRO_PIDS_APP_ROOT = root;
  registry.clearCache();

  const ids = registry.listDisplayDefinitions().map((d) => d.id);
  assert.deepEqual(ids, ['display-1', 'display-2', 'display-3']);
  assert.equal(registry.getDisplayEntry('display-1'), 'displays/display-1/display_window.html');
  assert.equal(registry.isFixedSizeDisplay('display-2'), true);
  assert.equal(registry.isFixedSizeDisplay('display-1'), false);
});

test('注册表可以覆盖 manifest 并追加新显示端', (t) => {
  const root = makeRoot(t);
  writeRegistry(root, {
    version: 1,
    displays: {
      'display-1': {
        id: 'display-1',
        type: 'legacy',
        entry: 'custom/one.html',
        name: '自定义一号',
        defaultSize: { width: 1280, height: 720 },
        fixedSize: true,
        system: true
      },
      'display-x': {
        id: 'display-x',
        type: 'component',
        component: './DisplayWindow.vue',
        name: '组件屏',
        defaultSize: { width: 800, height: 480 }
      }
    }
  });
  process.env.METRO_PIDS_APP_ROOT = root;
  registry.clearCache();

  assert.equal(registry.getDisplayEntry('display-1'), 'custom/one.html');
  assert.equal(registry.isFixedSizeDisplay('display-1'), true);
  assert.equal(registry.getDisplaySize('display-1').width, 1280);
  assert.equal(registry.getDisplayEntry('display-x'), null);
  assert.equal(registry.getDisplayDefinition('display-x').type, 'component');
  // 未在注册表声明的系统显示端仍然由兜底表提供
  assert.equal(registry.getDisplayEntry('display-3'), 'displays/display-3/display_window.html');
});

test('注册表损坏时安全回退', (t) => {
  const root = makeRoot(t);
  const dir = path.join(root, 'displays');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'display-registry.json'), '{ not valid json', 'utf8');
  process.env.METRO_PIDS_APP_ROOT = root;
  registry.clearCache();

  assert.equal(registry.getDisplayEntry('display-1'), 'displays/display-1/display_window.html');
  assert.equal(registry.listDisplayDefinitions().length, 3);
});

test('未知字段不会影响解析结果', (t) => {
  const root = makeRoot(t);
  writeRegistry(root, {
    version: 1,
    displays: {
      'display-1': {
        id: 'display-1',
        type: 'legacy',
        entry: 'displays/display-1/display_window.html',
        name: '主显示器',
        defaultSize: { width: 1900, height: 600 },
        unknownField: 'ignored'
      }
    }
  });
  process.env.METRO_PIDS_APP_ROOT = root;
  registry.clearCache();

  assert.equal(registry.getDisplayDefinition('display-1').name, '主显示器');
  assert.equal(registry.getDisplayDefinition('display-1').entry, 'displays/display-1/display_window.html');
});
