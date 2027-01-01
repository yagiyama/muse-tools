// カーソル移動ロジック
// 純粋関数 computeCaretMove はDOMに依存しない（Nodeで単体テスト可能）。
// 上下移動は論理行（改行区切り）単位。折り返し表示行ではない。
// 列位置は goalColumn として保持し、短い行を通っても元の列に戻る。
(function (global) {
  'use strict';

  var VR = global.VimperatorRevival = global.VimperatorRevival || {};

  // value: 文字列, selStart/selEnd: 選択範囲（カーソルのみなら同値）
  // dir: 'left' | 'right' | 'up' | 'down'
  // goalColumn: 上下移動で保持したい列（nullなら現在の列）
  // 戻り値: { pos: 移動先位置, goalColumn: 次回に保持する列（左右移動でnull） }
  //
  // 選択範囲がある場合の挙動（矢印キーと同じ）:
  //   left  -> 選択開始位置へ畳む（それ以上は動かない）
  //   right -> 選択終了位置へ畳む
  //   up/down -> 選択開始位置を基準に上下移動し、選択は解除
  function computeCaretMove(value, selStart, selEnd, dir, goalColumn) {
    var len = value.length;
    selStart = Math.max(0, Math.min(selStart, len));
    selEnd = Math.max(selStart, Math.min(selEnd, len));

    if (dir === 'left') {
      var leftPos = selStart < selEnd ? selStart : Math.max(0, selStart - 1);
      return { pos: leftPos, goalColumn: null };
    }
    if (dir === 'right') {
      var rightPos = selStart < selEnd ? selEnd : Math.min(len, selEnd + 1);
      return { pos: rightPos, goalColumn: null };
    }

    // up / down: 現在行と列を求める
    var pos = selStart;
    var lineStart = value.lastIndexOf('\n', pos - 1) + 1;
    var col = (goalColumn === null || goalColumn === undefined)
      ? pos - lineStart
      : goalColumn;

    var targetStart, targetEnd;
    if (dir === 'up') {
      if (lineStart === 0) return { pos: pos, goalColumn: col }; // 最初の行
      targetEnd = lineStart - 1; // 前の行の改行位置＝前の行の末尾
      targetStart = value.lastIndexOf('\n', targetEnd - 1) + 1;
    } else {
      var lineEnd = value.indexOf('\n', pos);
      if (lineEnd === -1) return { pos: pos, goalColumn: col }; // 最後の行
      targetStart = lineEnd + 1;
      var nextEnd = value.indexOf('\n', targetStart);
      targetEnd = nextEnd === -1 ? len : nextEnd;
    }
    var targetLen = targetEnd - targetStart;
    return { pos: targetStart + Math.min(col, targetLen), goalColumn: col };
  }

  // 入力欄かどうか。Shadow DOM内の要素にも対応するため要素自体で判定する。
  function isTextEntry(el) {
    if (!el || !el.tagName) return false;
    if (el.tagName === 'TEXTAREA') return !el.disabled && !el.readOnly;
    if (el.tagName === 'INPUT') {
      if (el.disabled || el.readOnly) return false;
      var type = (el.type || 'text').toLowerCase();
      return ['text', 'search', 'url', 'tel', 'password', 'email', ''].indexOf(type) !== -1;
    }
    return el.isContentEditable === true;
  }

  // 上下移動の列保持状態。要素ごとに保持し、左右移動や他のキーでリセットする。
  var goalColumns = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

  function resetGoalColumn(el) {
    if (goalColumns && el) goalColumns.delete(el);
  }

  // DOM要素のカーソルを実際に動かす。動かしたらtrue。
  function moveCaret(el, dir) {
    if (typeof el.selectionStart === 'number' && typeof el.setSelectionRange === 'function') {
      var goal = goalColumns ? goalColumns.get(el) : null;
      var result = computeCaretMove(
        el.value, el.selectionStart, el.selectionEnd, dir,
        goal === undefined ? null : goal
      );
      el.setSelectionRange(result.pos, result.pos);
      if (goalColumns) {
        if (result.goalColumn === null) goalColumns.delete(el);
        else goalColumns.set(el, result.goalColumn);
      }
      return true;
    }
    // contenteditable: Selection API。上下は表示行単位になる。
    var sel = global.getSelection && global.getSelection();
    if (!sel || sel.rangeCount === 0 || typeof sel.modify !== 'function') return false;
    var modifyDir = (dir === 'left' || dir === 'up') ? 'backward' : 'forward';
    var granularity = (dir === 'left' || dir === 'right') ? 'character' : 'line';
    sel.modify('move', modifyDir, granularity);
    return true;
  }

  VR.caret = {
    computeCaretMove: computeCaretMove,
    isTextEntry: isTextEntry,
    moveCaret: moveCaret,
    resetGoalColumn: resetGoalColumn
  };

  // Node単体テスト用
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VR.caret;
  }
})(typeof window !== 'undefined' ? window : globalThis);
