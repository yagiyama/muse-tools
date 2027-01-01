// 純粋ロジック: キーシーケンス判定 / ヒントラベル生成 / コマンド解析 / URL判定
// DOMに依存しない（Nodeで単体テスト可能）
(function (global) {
  'use strict';
  var VR = global.VimperatorRevival = global.VimperatorRevival || {};

  // map: { 'tl': 'tab-next', 'g': ..., 'gg': ... }
  // feed(key, nowMs) -> {status:'match'|'prefix'|'none', action, buffer}
  function createSequenceMatcher(map, timeoutMs) {
    var buffer = '', lastTime = 0;
    timeoutMs = timeoutMs || 1000;
    function isPrefix(s) {
      for (var k in map) if (k.length > s.length && k.indexOf(s) === 0) return true;
      return false;
    }
    return {
      feed: function (key, now) {
        now = (now === undefined || now === null) ? Date.now() : now;
        if (buffer && now - lastTime > timeoutMs) buffer = '';
        lastTime = now;
        var candidate = buffer + key;
        if (Object.prototype.hasOwnProperty.call(map, candidate) && !isPrefix(candidate)) {
          buffer = '';
          return { status: 'match', action: map[candidate], buffer: '' };
        }
        if (isPrefix(candidate)) {
          buffer = candidate;
          // 完全一致でもある場合（例: g と gg）は待ち、タイムアウト側で確定させる
          return { status: 'prefix', action: map[candidate] || null, buffer: buffer };
        }
        // 不一致: バッファを捨て、このキー単体で再判定
        buffer = '';
        if (key.length === 1 && candidate.length > 1) return this.feed(key, now);
        return { status: 'none', action: null, buffer: '' };
      },
      flush: function () { // タイムアウト時に完全一致があれば確定
        var action = map[buffer] || null;
        buffer = '';
        return action;
      },
      reset: function () { buffer = ''; },
      getBuffer: function () { return buffer; }
    };
  }

  // hintchars から count 個のラベルを生成（短いラベル優先、接頭辞で衝突しない）
  function generateHintLabels(chars, count) {
    if (count <= 0) return [];
    var labels = [''];
    while (labels.length < count) {
      var next = [];
      for (var i = 0; i < labels.length; i++)
        for (var j = 0; j < chars.length; j++) next.push(labels[i] + chars[j]);
      labels = next;
    }
    return labels.slice(0, count);
  }

  // ":open example.com" -> {name:'open', args:'example.com'}
  function parseCommand(str) {
    var s = String(str || '').trim().replace(/^:/, '');
    if (!s) return { name: '', args: '' };
    var m = s.match(/^(\S+)(?:\s+([\s\S]*))?$/);
    return { name: m[1].toLowerCase(), args: (m[2] || '').trim() };
  }

  var SEARCH_ENGINES = {
    google: 'https://www.google.com/search?q=%s'
  };

  // 入力がURLらしくなければ検索URLにする
  function resolveOpenTarget(input, engine) {
    var s = String(input || '').trim();
    if (!s) return null;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s;
    if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?$/.test(s) && s.indexOf(' ') === -1)
      return 'https://' + s;
    var tpl = SEARCH_ENGINES[engine || 'google'] || SEARCH_ENGINES.google;
    return tpl.replace('%s', encodeURIComponent(s));
  }

  VR.keys = {
    createSequenceMatcher: createSequenceMatcher,
    generateHintLabels: generateHintLabels,
    parseCommand: parseCommand,
    resolveOpenTarget: resolveOpenTarget,
    SEARCH_ENGINES: SEARCH_ENGINES
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = VR.keys;
})(typeof window !== 'undefined' ? window : globalThis);
