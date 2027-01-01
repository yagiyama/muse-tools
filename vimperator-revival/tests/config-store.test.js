// config-store.js 単体テスト: node tests/config-store.test.js
'use strict';
const assert = require('assert');
require('../src/config.js'); // 既定値を globalThis.VimperatorRevival.config に置く
require('../src/actions.js'); // アクション定義（検証リスト）
const store = require('../src/config-store.js');
const VR = globalThis.VimperatorRevival;
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

check('既定値は検証を通る', () => {
  assert.strictEqual(store.validate(store.defaults()).ok, true);
});
check('未知キーはエラー', () => {
  const r = store.validate({ nosuchkey: 1 });
  assert.strictEqual(r.ok, false);
  assert.ok(r.errors[0].includes('nosuchkey'));
});
check('型違いはエラー', () => {
  assert.strictEqual(store.validate({ scrollLines: '3' }).ok, false);
  assert.strictEqual(store.validate({ debugToast: 'yes' }).ok, false);
  assert.strictEqual(store.validate({ normalMaps: 'tl' }).ok, false);
});
check('欠けたキーはエラーにしない', () => {
  assert.strictEqual(store.validate({ scrollLines: 5 }).ok, true);
});
check('オブジェクトでない設定はエラー', () => {
  assert.strictEqual(store.validate([1, 2]).ok, false);
  assert.strictEqual(store.validate(null).ok, false);
});
check('hintchars 空・重複はエラー', () => {
  assert.strictEqual(store.validate({ hintchars: '' }).ok, false);
  assert.strictEqual(store.validate({ hintchars: 'fjf' }).ok, false);
});
check('maxitems は1以上の整数', () => {
  assert.strictEqual(store.validate({ maxitems: 0 }).ok, false);
  assert.strictEqual(store.validate({ maxitems: 2.5 }).ok, false);
});
check('caretKeys の方向チェック', () => {
  assert.strictEqual(store.validate({ caretKeys: { KeyH: 'sideways' } }).ok, false);
  assert.strictEqual(store.validate({ caretKeys: { KeyH: 'left' } }).ok, true);
});
check('normalMaps のアクション名チェック', () => {
  assert.strictEqual(store.validate({ normalMaps: { zz: 'no-such-action' } }).ok, false);
  assert.strictEqual(store.validate({ normalMaps: { zz: 'scroll-down' } }).ok, true);
});
check('diff は変更分だけ抜き出す', () => {
  const edited = store.defaults();
  edited.scrollLines = 5;
  assert.deepStrictEqual(store.diff(edited), { scrollLines: 5 });
});
check('diff は既定値と同じなら空', () => {
  assert.deepStrictEqual(store.diff(store.defaults()), {});
});
check('effective は既定値に上書きマージ', () => {
  const eff = store.effective({ scrollLines: 5 });
  assert.strictEqual(eff.scrollLines, 5);
  assert.strictEqual(eff.hintchars, store.defaults().hintchars);
});
check('effective はネスト項目を丸ごと置換（削除が効く）', () => {
  const eff = store.effective({ normalMaps: { tl: 'tab-next' } });
  assert.deepStrictEqual(eff.normalMaps, { tl: 'tab-next' });
});
check('effective は未知キーを無視', () => {
  const eff = store.effective({ nosuchkey: 1 });
  assert.strictEqual('nosuchkey' in eff, false);
});
check('applyOverrides は VR.config をその場で更新し通知する', () => {
  const before = VR.config;
  let notified = 0;
  store.onApply(() => { notified++; });
  store.applyOverrides({ scrollLines: 7 });
  assert.strictEqual(VR.config, before); // オブジェクト自体は同じ
  assert.strictEqual(VR.config.scrollLines, 7);
  assert.strictEqual(notified, 1);
  store.applyOverrides({}); // 既定値に戻る
  assert.strictEqual(VR.config.scrollLines, store.defaults().scrollLines);
});

check('IME制御の設定は真偽値として検証される', () => {
  assert.strictEqual(store.defaults().commandlineImeControl, true);
  assert.strictEqual(store.defaults().imeFallbackKey, false);
  assert.strictEqual(store.validate({ commandlineImeControl: false, imeFallbackKey: true }).ok, true);
  assert.strictEqual(store.validate({ commandlineImeControl: 'yes' }).ok, false);
});
console.log(passed + ' tests passed');
