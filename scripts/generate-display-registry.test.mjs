// 显示端注册表生成器测试：node --test scripts/generate-display-registry.test.mjs
// 全部使用 os.tmpdir() 下的临时目录，不写仓库。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  generateDisplayRegistry
} from './generate-display-registry.mjs';
import {
  normalizeManifest,
  validateManifest
} from '../displays/shared/registry/validate.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const GENERATOR = path.join(SCRIPT_DIR, 'generate-display-registry.mjs');

function makeManifest(overrides = {}) {
  return {
    id: 'display-1',
    type: 'legacy',
    entry: 'displays/display-1/display_window.html',
    name: '测试显示端',
    defaultSize: { width: 1900, height: 600 },
    ...overrides
  };
}

function createFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'metro-pids-registry-'));
  const displaysDir = path.join(root, 'displays');
  fs.mkdirSync(displaysDir, { recursive: true });
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  const writeManifest = (folderName, manifest) => {
    const folder = path.join(displaysDir, folderName);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      path.join(folder, 'display.config.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8'
    );
  };

  return {
    root,
    displaysDir,
    out: path.join(displaysDir, 'display-registry.json'),
    writeManifest
  };
}

function stripGeneratedAt(registry) {
  const { generatedAt, ...rest } = registry;
  assert.equal(typeof generatedAt, 'string');
  return rest;
}

test('a) 三个合法 manifest 合并成功并按 order 排序', (t) => {
  const fixture = createFixture(t);
  fixture.writeManifest('display-1', makeManifest({
    id: 'display-1',
    name: '一号屏',
    order: 30,
    entry: 'displays/display-1/display_window.html'
  }));
  fixture.writeManifest('display-2', makeManifest({
    id: 'display-2',
    name: '二号屏',
    order: 10,
    entry: 'displays/display-2/display_window.html'
  }));
  fixture.writeManifest('display-3', makeManifest({
    id: 'display-3',
    name: '三号屏',
    order: 20,
    entry: 'displays/display-3/display_window.html'
  }));

  const result = generateDisplayRegistry({ root: fixture.root });

  assert.equal(result.ok, true, result.errors.join('\n'));
  assert.equal(result.changed, true);
  assert.equal(result.out, fixture.out);

  const onDisk = JSON.parse(fs.readFileSync(fixture.out, 'utf8'));
  assert.equal(onDisk.version, 1);
  assert.deepEqual(onDisk.order, ['display-2', 'display-3', 'display-1']);
  assert.deepEqual(onDisk.generatedFrom, [
    'displays/display-2/display.config.json',
    'displays/display-3/display.config.json',
    'displays/display-1/display.config.json'
  ]);
  assert.deepEqual(Object.keys(onDisk.displays), ['display-2', 'display-3', 'display-1']);
  assert.equal(onDisk.displays['display-2'].name, '二号屏');
  assert.equal(onDisk.displays['display-3'].order, 20);
  // 未声明的可选字段补默认值
  assert.equal(onDisk.displays['display-2'].fixedSize, false);
  assert.equal(onDisk.displays['display-2'].system, false);
  assert.deepEqual(onDisk.displays['display-2'].capabilities, {});
  // generatedAt 仅用于调试，但必须是合法时间
  assert.equal(Number.isNaN(Date.parse(onDisk.generatedAt)), false);
});

test('b) 未知字段被拒且不写产物', (t) => {
  const fixture = createFixture(t);
  fixture.writeManifest('display-1', makeManifest({ color: 'red' }));

  const result = generateDisplayRegistry({ root: fixture.root });

  assert.equal(result.ok, false);
  const message = result.errors.join('\n');
  assert.match(message, /未知字段/);
  assert.match(message, /"color"/);
  assert.equal(fs.existsSync(fixture.out), false);
});

test('c) 重复 id 被拒且不写产物', (t) => {
  const fixture = createFixture(t);
  fixture.writeManifest('display-1', makeManifest({ id: 'display-1' }));
  // 目录名不同但 id 重复：同时触发“与目录名不一致”，重复 id 必须被单独报告
  fixture.writeManifest('display-4', makeManifest({
    id: 'display-1',
    name: '复制品',
    entry: 'displays/display-4/display_window.html'
  }));

  const result = generateDisplayRegistry({ root: fixture.root });

  assert.equal(result.ok, false);
  const message = result.errors.join('\n');
  assert.match(message, /重复的 display id "display-1"/);
  assert.match(message, /displays\/display-1\/display\.config\.json/);
  assert.match(message, /displays\/display-4\/display\.config\.json/);
  assert.equal(fs.existsSync(fixture.out), false);
});

test('d) id 与目录名不一致被拒', (t) => {
  const fixture = createFixture(t);
  fixture.writeManifest('display-4', makeManifest({
    id: 'display-5',
    entry: 'displays/display-5/display_window.html'
  }));

  const result = generateDisplayRegistry({ root: fixture.root });

  assert.equal(result.ok, false);
  const message = result.errors.join('\n');
  assert.match(message, /必须与目录名 "display-4" 一致/);
  assert.equal(fs.existsSync(fixture.out), false);
});

test('e) --check 能发现内容漂移，且忽略 generatedAt', (t) => {
  const fixture = createFixture(t);
  fixture.writeManifest('display-1', makeManifest({ order: 10 }));
  fixture.writeManifest('display-2', makeManifest({
    id: 'display-2',
    name: '二号屏',
    entry: 'displays/display-2/display_window.html'
  }));

  const first = generateDisplayRegistry({ root: fixture.root });
  assert.equal(first.ok, true, first.errors.join('\n'));

  // generatedAt 不同不应算漂移
  const onDisk = JSON.parse(fs.readFileSync(fixture.out, 'utf8'));
  onDisk.generatedAt = '2000-01-01T00:00:00.000Z';
  fs.writeFileSync(fixture.out, `${JSON.stringify(onDisk, null, 2)}\n`, 'utf8');

  const freshCheck = generateDisplayRegistry({ root: fixture.root, check: true });
  assert.equal(freshCheck.ok, true);
  assert.deepEqual(freshCheck.diffs, []);
  assert.equal(freshCheck.changed, false);

  // 修改 manifest 制造内容漂移
  fixture.writeManifest('display-2', makeManifest({
    id: 'display-2',
    name: '改名后的二号屏',
    entry: 'displays/display-2/display_window.html'
  }));

  const drifted = generateDisplayRegistry({ root: fixture.root, check: true });
  assert.equal(drifted.ok, false);
  assert.deepEqual(drifted.diffs, ['displays/display-2/display.config.json']);

  // check 模式不得改写产物
  const afterCheck = JSON.parse(fs.readFileSync(fixture.out, 'utf8'));
  assert.equal(afterCheck.generatedAt, '2000-01-01T00:00:00.000Z');
  assert.equal(afterCheck.displays['display-2'].name, '二号屏');

  // CLI --check 同样以退出码 1 报告差异文件
  const cli = spawnSync(
    process.execPath,
    [GENERATOR, '--root', fixture.root, '--check'],
    { encoding: 'utf8' }
  );
  assert.equal(cli.status, 1);
  assert.match(`${cli.stdout}${cli.stderr}`, /displays\/display-2\/display\.config\.json/);

  // 产物缺失也算过期
  fs.rmSync(fixture.out, { force: true });
  const missing = generateDisplayRegistry({ root: fixture.root, check: true });
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.diffs, ['displays/display-registry.json']);

  // 重新生成后 CLI 退出码恢复 0
  const regenerated = generateDisplayRegistry({ root: fixture.root });
  assert.equal(regenerated.ok, true);
  const cliOk = spawnSync(
    process.execPath,
    [GENERATOR, '--root', fixture.root, '--check'],
    { encoding: 'utf8' }
  );
  assert.equal(cliOk.status, 0, `${cliOk.stdout}${cliOk.stderr}`);
});

test('f) 连续生成两次（忽略 generatedAt）结果一致', (t) => {
  const fixture = createFixture(t);
  fixture.writeManifest('display-1', makeManifest({ order: 10 }));
  fixture.writeManifest('display-2', makeManifest({
    id: 'display-2',
    name: '二号屏',
    entry: 'displays/display-2/display_window.html',
    fixedSize: true,
    capabilities: { sync: true, footerLed: true }
  }));

  const first = generateDisplayRegistry({ root: fixture.root });
  assert.equal(first.ok, true, first.errors.join('\n'));
  const firstRegistry = stripGeneratedAt(first.registry);

  const second = generateDisplayRegistry({ root: fixture.root });
  assert.equal(second.ok, true, second.errors.join('\n'));
  const secondRegistry = stripGeneratedAt(second.registry);

  assert.deepEqual(secondRegistry, firstRegistry);
  // 磁盘内容除 generatedAt 外也一致
  const onDisk = stripGeneratedAt(JSON.parse(fs.readFileSync(fixture.out, 'utf8')));
  assert.deepEqual(onDisk, firstRegistry);
});

test('g) normalize 补默认值，validate 与 normalize 对非法值保持报错', () => {
  const raw = {
    id: 'display-9',
    type: 'legacy',
    entry: 'displays/display-9/display_window.html',
    nameKey: 'displayBuiltin.display9.name',
    defaultSize: { width: 1900, height: 600 }
  };

  const normalized = normalizeManifest(raw, { folderName: 'display-9' });
  assert.equal(normalized.fixedSize, false);
  assert.equal(normalized.system, false);
  assert.equal(normalized.order, 1000);
  assert.deepEqual(normalized.capabilities, {});
  // 不修改入参
  assert.equal(Object.hasOwn(raw, 'fixedSize'), false);

  const valid = validateManifest(normalized, { folderName: 'display-9' });
  assert.deepEqual(valid, { ok: true, errors: [] });

  const invalidSize = validateManifest(
    { ...normalized, defaultSize: { width: 99, height: 600 } },
    { folderName: 'display-9' }
  );
  assert.equal(invalidSize.ok, false);
  assert.match(invalidSize.errors.join('\n'), /100\.\.16384/);

  const invalidId = validateManifest(normalized, { folderName: 'display-10' });
  assert.equal(invalidId.ok, false);
  assert.match(invalidId.errors.join('\n'), /必须与目录名 "display-10" 一致/);
});
