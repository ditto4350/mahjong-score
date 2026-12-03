import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankByValue } from '../src/logic/ranking.js';

test('RANK と同じ：同じ値は同じ順位、次は飛ばす', () => {
  const r = rankByValue([
    { name: 'A', value: 10 },
    { name: 'B', value: 30 },
    { name: 'C', value: 10 },
    { name: 'D', value: -5 },
  ]);
  assert.deepEqual(r.map((e) => [e.name, e.rank]), [['B', 1], ['A', 2], ['C', 2], ['D', 4]]);
});
