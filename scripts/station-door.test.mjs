import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveEffectiveDoorForStation } from '../src/utils/displayStationCalculator.js';

test('dock=both 但没有 door 时不能误判为双侧开门', () => {
  const door = resolveEffectiveDoorForStation(
    { name: '测试站', dock: 'both' },
    { meta: { dirType: 'up' } }
  );
  assert.equal(door, 'left');
});

test('door 优先于 dock', () => {
  assert.equal(
    resolveEffectiveDoorForStation({ door: 'right', dock: 'both' }, { meta: { dirType: 'up' } }),
    'right'
  );
});

test('显式 door=both 仍然保留双侧', () => {
  assert.equal(
    resolveEffectiveDoorForStation({ door: 'both', dock: 'both' }, { meta: { dirType: 'up' } }),
    'both'
  );
});

test('站前折返 + 下行仍然翻转开门侧', () => {
  assert.equal(
    resolveEffectiveDoorForStation(
      { door: 'right', turnback: 'pre', dock: 'both' },
      { meta: { dirType: 'down' } }
    ),
    'left'
  );
});

test('站后折返不翻转', () => {
  assert.equal(
    resolveEffectiveDoorForStation(
      { door: 'right', turnback: 'post', dock: 'both' },
      { meta: { dirType: 'down' } }
    ),
    'right'
  );
});
