// keys.js 単体テスト: node tests/keys.test.js
'use strict';
const assert = require('assert');
const keys = require('../src/keys.js');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

// キーシーケンス
check('tl がマッチ', () => {
  const m = keys.createSequenceMatcher({ tl: 'tab-next', th: 'tab-prev', j: 'down' }, 1000);
  assert.strictEqual(m.feed('t', 0).status, 'prefix');
  const r = m.feed('l', 100);
  assert.strictEqual(r.status, 'match'); assert.strictEqual(r.action, 'tab-next');
});
check('単キー j が即マッチ', () => {
  const m = keys.createSequenceMatcher({ j: 'down', gg: 'top' }, 1000);
  assert.strictEqual(m.feed('j', 0).action, 'down');
});
check('不一致キーは単体で再判定', () => {
  const m = keys.createSequenceMatcher({ tl: 'tab-next', j: 'down' }, 1000);
  m.feed('t', 0);
  assert.strictEqual(m.feed('j', 100).action, 'down');
});
check('タイムアウトでバッファ破棄', () => {
  const m = keys.createSequenceMatcher({ tl: 'tab-next', l: 'right' }, 1000);
  m.feed('t', 0);
  assert.strictEqual(m.feed('l', 2000).action, 'right');
});
check('g と gg の両立（flushで確定）', () => {
  const m = keys.createSequenceMatcher({ g: 'g-action', gg: 'top' }, 1000);
  assert.strictEqual(m.feed('g', 0).status, 'prefix');
  assert.strictEqual(m.flush(), 'g-action');
  m.feed('g', 0);
  assert.strictEqual(m.feed('g', 100).action, 'top');
});

// ヒントラベル
check('ラベル生成（13文字、20個）', () => {
  const labels = keys.generateHintLabels('fjdkslaruvmcei', 20);
  assert.strictEqual(labels.length, 20);
  assert.strictEqual(new Set(labels).size, 20);
  assert.ok(labels.every(l => l.length === 2));
});
check('ラベル生成（5個は1文字）', () => {
  assert.deepStrictEqual(keys.generateHintLabels('fjdks', 5), ['f', 'j', 'd', 'k', 's']);
});
check('ラベル生成（0個）', () => {
  assert.deepStrictEqual(keys.generateHintLabels('fj', 0), []);
});

// コマンド解析
check('parseCommand open', () => {
  assert.deepStrictEqual(keys.parseCommand('open example.com'), { name: 'open', args: 'example.com' });
  assert.deepStrictEqual(keys.parseCommand(':tabopen 検索 語'), { name: 'tabopen', args: '検索 語' });
  assert.deepStrictEqual(keys.parseCommand('restart'), { name: 'restart', args: '' });
  assert.deepStrictEqual(keys.parseCommand(''), { name: '', args: '' });
});

// URL判定
check('resolveOpenTarget', () => {
  assert.strictEqual(keys.resolveOpenTarget('example.com'), 'https://example.com');
  assert.strictEqual(keys.resolveOpenTarget('https://example.com/a'), 'https://example.com/a');
  assert.ok(keys.resolveOpenTarget('兵庫 百条委員会').startsWith('https://www.google.com/search?q='));
  assert.strictEqual(keys.resolveOpenTarget(''), null);
});

console.log(passed + ' tests passed');
