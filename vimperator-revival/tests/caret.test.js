// computeCaretMove の単体テスト（node tests/caret.test.js）
'use strict';
const assert = require('assert');
const { computeCaretMove } = require('../src/caret.js');

let n = 0;
function check(desc, value, start, end, dir, goal, expectPos, expectGoal) {
  const r = computeCaretMove(value, start, end, dir, goal);
  assert.strictEqual(r.pos, expectPos, `${desc}: pos ${r.pos} != ${expectPos}`);
  assert.strictEqual(r.goalColumn, expectGoal, `${desc}: goal ${r.goalColumn} != ${expectGoal}`);
  n++;
  console.log('ok -', desc);
}

const V = 'abcde\nxy\nfghij'; // 行: 0-4 / 6-7 / 9-13

// 左右・端
check('left', V, 3, 3, 'left', null, 2, null);
check('left at start', V, 0, 0, 'left', null, 0, null);
check('right', V, 3, 3, 'right', null, 4, null);
check('right at end', V, 14, 14, 'right', null, 14, null);
check('right over newline', V, 5, 5, 'right', null, 6, null);

// 選択範囲
check('left collapses to selStart', V, 2, 5, 'left', null, 2, null);
check('right collapses to selEnd', V, 2, 5, 'right', null, 5, null);
check('down from selection uses selStart', V, 1, 4, 'down', null, 7, 1);

// 上下・列保持
check('down same column', V, 2, 2, 'down', null, 8, 2);       // 列2 -> 'xy'の末尾(列2)
check('down clamps to short line', V, 4, 4, 'down', null, 8, 4); // 列4 -> 行末、列4を保持
check('down restores column', V, 8, 8, 'down', 4, 13, 4);       // 短い行の次で列4に戻る
check('up same column', V, 11, 11, 'up', null, 8, 2);
check('up clamps + keeps goal', V, 13, 13, 'up', null, 8, 4);
check('up restores column', V, 8, 8, 'up', 4, 4, 4);
check('down on last line stays', V, 11, 11, 'down', null, 11, 2);
check('up on first line stays', V, 2, 2, 'up', null, 2, 2);
check('down from line end', V, 5, 5, 'down', null, 8, 5);
check('up to line start col0', V, 9, 9, 'up', null, 6, 0);

// 空行・末尾改行
const W = 'ab\n\ncd';
check('down into empty line', W, 2, 2, 'down', null, 3, 2);
check('down out of empty line restores col', W, 3, 3, 'down', 2, 6, 2);
check('down to trailing empty line', 'ab\n', 1, 1, 'down', null, 3, 1);
check('single line down stays', 'abc', 1, 1, 'down', null, 1, 1);
check('single line up stays', 'abc', 1, 1, 'up', null, 1, 1);
check('empty value down', '', 0, 0, 'down', null, 0, 0);

console.log(`\n${n} tests passed`);
