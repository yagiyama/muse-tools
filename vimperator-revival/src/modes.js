// モード管理の骨格
// normal / insert を区別する。今後の段階で hints / commandline 等を足せる構造。
// キーハンドラはモードごとに登録し、content.js の一括リスナから dispatch される。
(function (global) {
  'use strict';

  var VR = global.VimperatorRevival = global.VimperatorRevival || {};

  var MODES = {
    NORMAL: 'normal',
    INSERT: 'insert',
    HINTS: 'hints',
    COMMANDLINE: 'commandline'
  };

  var currentMode = MODES.NORMAL;
  var handlers = {}; // mode -> [function(event, ctx) -> trueなら処理済み]

  function registerHandler(mode, fn) {
    if (!handlers[mode]) handlers[mode] = [];
    handlers[mode].push(fn);
  }

  // 登録順にハンドラを呼び、trueを返した時点で処理済みとする。
  function dispatch(event, ctx) {
    var list = handlers[currentMode] || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i](event, ctx)) return true;
    }
    return false;
  }

  function setMode(mode) {
    currentMode = mode;
  }

  function getMode() {
    return currentMode;
  }

  // フォーカス状態からモードを自動判定する。
  // 入力欄にフォーカスがあれば insert、なければ normal。
  function syncModeFromFocus(el) {
    // hints / commandline は明示的に抜けるまでフォーカス判定で上書きしない
    if (currentMode === MODES.HINTS || currentMode === MODES.COMMANDLINE) return currentMode;
    var inField = VR.caret && VR.caret.isTextEntry(el);
    currentMode = inField ? MODES.INSERT : MODES.NORMAL;
    return currentMode;
  }

  VR.modes = {
    MODES: MODES,
    registerHandler: registerHandler,
    dispatch: dispatch,
    setMode: setMode,
    getMode: getMode,
    syncModeFromFocus: syncModeFromFocus
  };
})(typeof window !== 'undefined' ? window : globalThis);
