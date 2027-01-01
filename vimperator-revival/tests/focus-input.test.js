// focus-input.js 単体テスト: node tests/focus-input.test.js
'use strict';
const assert = require('assert');
const fi = require('../src/focus-input.js');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }
function cand(index, inViewport, searchLike) {
  return { index, inViewport, searchLike };
}
function order(list) { return list.map(c => c.index); }

// 候補選択の優先順位: 画面内 > 検索らしい > DOM順
check('画面内が画面外より優先', () => {
  assert.deepStrictEqual(
    order(fi.rankCandidates([cand(0, false, true), cand(1, true, false)])),
    [1, 0]);
});
check('画面内同士では検索ボックスらしいものが優先', () => {
  assert.deepStrictEqual(
    order(fi.rankCandidates([cand(0, true, false), cand(1, true, true)])),
    [1, 0]);
});
check('同条件ならDOM順', () => {
  assert.deepStrictEqual(
    order(fi.rankCandidates([cand(2, true, false), cand(0, true, false), cand(1, true, false)])),
    [0, 1, 2]);
});
check('画面外同士でも検索らしいものが優先、次にDOM順', () => {
  assert.deepStrictEqual(
    order(fi.rankCandidates([cand(0, false, false), cand(2, false, true), cand(1, false, false)])),
    [2, 0, 1]);
});
check('元の配列を変更しない', () => {
  const list = [cand(1, true, false), cand(0, true, true)];
  fi.rankCandidates(list);
  assert.deepStrictEqual(order(list), [1, 0]);
});
check('空配列は空', () => {
  assert.deepStrictEqual(fi.rankCandidates([]), []);
});

// 検索ボックスらしさ判定
function fakeEl(type, attrs) {
  return {
    type,
    getAttribute(name) { return attrs[name] || null; }
  };
}
check('type=search は検索らしい', () => {
  assert.strictEqual(fi.isSearchLike(fakeEl('search', {})), true);
});
check('role=searchbox は検索らしい', () => {
  assert.strictEqual(fi.isSearchLike(fakeEl('text', { role: 'searchbox' })), true);
});
check('name=q は検索らしい', () => {
  assert.strictEqual(fi.isSearchLike(fakeEl('text', { name: 'q' })), true);
});
check('placeholderに「検索」を含む', () => {
  assert.strictEqual(fi.isSearchLike(fakeEl('text', { placeholder: 'キーワードで検索' })), true);
});
check('通常の入力欄は検索らしくない', () => {
  assert.strictEqual(fi.isSearchLike(fakeEl('text', { name: 'username', placeholder: 'ユーザー名' })), false);
});

// 対象判定
check('text入力は対象', () => {
  assert.strictEqual(fi.isFocusableField({ tagName: 'INPUT', type: 'text' }), true);
});
check('hidden/checkboxは対象外', () => {
  assert.strictEqual(fi.isFocusableField({ tagName: 'INPUT', type: 'hidden' }), false);
  assert.strictEqual(fi.isFocusableField({ tagName: 'INPUT', type: 'checkbox' }), false);
});
check('disabled/readOnlyは対象外', () => {
  assert.strictEqual(fi.isFocusableField({ tagName: 'INPUT', type: 'text', disabled: true }), false);
  assert.strictEqual(fi.isFocusableField({ tagName: 'TEXTAREA', readOnly: true }), false);
});
check('textarea/contenteditableは対象', () => {
  assert.strictEqual(fi.isFocusableField({ tagName: 'TEXTAREA' }), true);
  assert.strictEqual(fi.isFocusableField({ tagName: 'DIV', isContentEditable: true }), true);
});

console.log(passed + ' tests passed');
