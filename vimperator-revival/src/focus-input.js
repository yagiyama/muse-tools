// gi: 入力欄フォーカスの候補選択
// 優先順位:
//   1. 画面内（ビューポート）に見えているもの
//   2. 検索ボックスらしいもの（type=search / role=searchbox /
//      name・id・placeholder・aria-label に search・検索・query 等）
//   3. DOM順で先のもの
// rankCandidates は純粋関数（Nodeで単体テスト可能）。
// 候補記述子: { index, inViewport, searchLike }
(function (global) {
  'use strict';

  var VR = global.VimperatorRevival = global.VimperatorRevival || {};

  function rankCandidates(candidates) {
    return candidates.slice().sort(function (a, b) {
      if (a.inViewport !== b.inViewport) return a.inViewport ? -1 : 1;
      if (a.searchLike !== b.searchLike) return a.searchLike ? -1 : 1;
      return a.index - b.index;
    });
  }

  var SEARCH_HINT = /(search|検索|query|keyword|キーワード)/i;

  function isSearchLike(el) {
    if (!el) return false;
    if ((el.type || '').toLowerCase() === 'search') return true;
    if (typeof el.getAttribute === 'function') {
      if (el.getAttribute('role') === 'searchbox') return true;
      var hints = [
        el.getAttribute('name'), el.getAttribute('id'),
        el.getAttribute('placeholder'), el.getAttribute('aria-label'),
        el.getAttribute('autocomplete')
      ].join(' ');
      if (SEARCH_HINT.test(hints)) return true;
      // name="q" は検索ボックスの慣習（Google等）
      if (el.getAttribute('name') === 'q') return true;
    }
    return false;
  }

  // gi の対象になる入力欄か（disabled / readOnly / hidden系は除外）
  function isFocusableField(el) {
    if (!el || !el.tagName) return false;
    if (el.disabled || el.readOnly) return false;
    if (el.tagName === 'TEXTAREA') return true;
    if (el.tagName === 'INPUT') {
      var type = (el.type || 'text').toLowerCase();
      return ['text', 'search', 'url', 'tel', 'password', 'email', 'number', '']
        .indexOf(type) !== -1;
    }
    return el.isContentEditable === true;
  }

  function isVisible(el, rect) {
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    if (typeof global.getComputedStyle === 'function') {
      var style = global.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
    }
    return true;
  }

  function inViewport(rect) {
    return rect.bottom > 0 && rect.right > 0 &&
      rect.top < global.innerHeight && rect.left < global.innerWidth;
  }

  // ページ内の候補を集めて優先順位順に返す（要素の配列）
  function collectCandidates(doc) {
    var nodes = doc.querySelectorAll(
      'input, textarea, [contenteditable=""], [contenteditable="true"]');
    var candidates = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!isFocusableField(el)) continue;
      var rect = el.getBoundingClientRect();
      if (!isVisible(el, rect)) continue;
      candidates.push({
        index: i,
        el: el,
        inViewport: inViewport(rect),
        searchLike: isSearchLike(el)
      });
    }
    return rankCandidates(candidates).map(function (c) { return c.el; });
  }

  // 最優先の入力欄にフォーカスする。成功したらtrue。
  function focusFirstInput(doc) {
    var list = collectCandidates(doc || global.document);
    if (list.length === 0) return false;
    var el = list[0];
    el.focus({ preventScroll: true });
    // 画面外だった場合は見える位置へスクロール（vimperatorrcの gi<C-e> 相当の配慮）
    var rect = el.getBoundingClientRect();
    if (!inViewport(rect) && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'center' });
    }
    // 既存テキストは全選択せず、カーソルを末尾へ（検索語の続きを打てるように）
    if (typeof el.setSelectionRange === 'function' &&
        typeof el.value === 'string') {
      try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) {}
    }
    return true;
  }

  VR.focusInput = {
    rankCandidates: rankCandidates,
    isSearchLike: isSearchLike,
    isFocusableField: isFocusableField,
    collectCandidates: collectCandidates,
    focusFirstInput: focusFirstInput
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VR.focusInput;
  }
})(typeof window !== 'undefined' ? window : globalThis);
