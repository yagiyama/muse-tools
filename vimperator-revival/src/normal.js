// 段階2: 通常モードの基本キー
(function (global) {
  'use strict';
  var VR = global.VimperatorRevival;
  var config = VR.config, modes = VR.modes;

  function send(action, args) {
    try { chrome.runtime.sendMessage({ type: 'vr', action: action, args: args || {} }); } catch (e) {}
  }
  VR.send = send;

  function linePx() { return config.scrollLinePx || 20; }

  var ACTIONS = {
    'scroll-down': function () { global.scrollBy(0, linePx() * config.scrollLines); },
    'scroll-up': function () { global.scrollBy(0, -linePx() * config.scrollLines); },
    'scroll-left': function () { global.scrollBy(-40, 0); },
    'scroll-right': function () { global.scrollBy(40, 0); },
    'scroll-half-down': function () { global.scrollBy(0, global.innerHeight / 2); },
    'scroll-half-up': function () { global.scrollBy(0, -global.innerHeight / 2); },
    'scroll-top': function () { global.scrollTo(global.scrollX, 0); },
    'scroll-bottom': function () { global.scrollTo(global.scrollX, document.body.scrollHeight); },
    'scroll-line-down': function () { global.scrollBy(0, linePx()); },
    'scroll-line-up': function () { global.scrollBy(0, -linePx()); },
    'history-back': function () { global.history.back(); },
    'history-forward': function () { global.history.forward(); },
    'reload': function () { global.location.reload(); },
    'tab-next': function () { send('tab-next'); },
    'tab-prev': function () { send('tab-prev'); },
    'tab-next-3': function () { send('tab-next-3'); },
    'tab-prev-3': function () { send('tab-prev-3'); },
    'tab-prev-4': function () { send('tab-prev-4'); },
    'tabmove+3': function () { send('tabmove+3'); },
    'tabmove+1': function () { send('tabmove+1'); },
    'tabmove-1': function () { send('tabmove-1'); },
    // d/D入れ替え（noremap d D / noremap D d）
    // 元: d=タブを閉じる、D=タブを閉じて左のタブへフォーカス
    'D': function () { send('tab-close-focus-left'); },
    'd': function () { send('tab-close'); },
    'tab-restore': function () { send('tab-restore'); },
    'yank-url': function () {
      if (navigator.clipboard && navigator.clipboard.writeText)
        navigator.clipboard.writeText(global.location.href).catch(function () {});
    },
    'paste-open': function () { pasteOpen(false); },
    'paste-open-newtab': function () { pasteOpen(true); },
    'hints': function () { if (VR.hints) VR.hints.start(false); },
    'hints-newtab': function () { if (VR.hints) VR.hints.start(true); },
    'commandline': function () { if (VR.commandline) VR.commandline.open(); },
    'blur': function () { if (document.activeElement) document.activeElement.blur(); },
    // gi: 入力欄にフォーカス（vimperatorrc: noremap gi gi<C-e>）
    'focus-input': function () {
      if (VR.focusInput) VR.focusInput.focusFirstInput(document);
    },
    // focus-frame: 画面内で最大のiframe（Museスペース等）にフォーカスを移す
    'focus-frame': function () {
      var frames = document.querySelectorAll('iframe');
      var best = null, bestArea = 0;
      frames.forEach(function (f) {
        var r = f.getBoundingClientRect();
        var area = r.width * r.height;
        // srcなしの同サイズiframe（プレースホルダ等）よりsrcありを優先
        var score = area * (f.src ? 2 : 1);
        if (score > bestArea && r.width > 0 && r.height > 0) { best = f; bestArea = score; }
      });
      if (best) { try { best.focus(); } catch (e) {} }
    },
    // 段階5: YouTubeメモ（動画ページ以外では下のガードで横取りしない）
    'yt-record': function () { if (VR.youtubeNotes) VR.youtubeNotes.record(); },
    'yt-record-in': function () { if (VR.youtubeNotes) VR.youtubeNotes.recordIn(); },
    'yt-record-out': function () { if (VR.youtubeNotes) VR.youtubeNotes.recordOut(); },
    'yt-seek-back': function () {
      if (VR.youtubeNotes) VR.youtubeNotes.seekBy(-(Number(config.ytSeekSeconds) || 10));
    },
    'yt-seek-forward': function () {
      if (VR.youtubeNotes) VR.youtubeNotes.seekBy(Number(config.ytSeekSeconds) || 10);
    },
    'yt-panel-toggle': function () { if (VR.youtubeNotes) VR.youtubeNotes.togglePanel(); }
  };

  function pasteOpen(newTab) {
    if (!navigator.clipboard || !navigator.clipboard.readText) return;
    navigator.clipboard.readText().then(function (text) {
      var url = VR.keys.resolveOpenTarget(text);
      if (url) send('open-url', { url: url, newTab: newTab });
    }).catch(function () {});
  }

  // d/u は半ページスクロールと衝突する: vimperatorrcのd/D入れ替えを優先し、
  // 半ページは Ctrl+d / Ctrl+u に割り当てる（README明記）
  function buildKeymap() {
    var keymap = {};
    Object.keys(VR.actions.BASE_KEYMAP).forEach(function (k) {
      keymap[k] = VR.actions.BASE_KEYMAP[k];
    });
    // vimperatorrc由来の割り当て（設定画面で変更可）を上書き適用
    Object.keys(config.normalMaps || {}).forEach(function (k) { keymap[k] = config.normalMaps[k]; });
    return keymap;
  }

  var matcher = null;
  var flushTimer = null;
  function rebuildMatcher() {
    clearTimeout(flushTimer);
    matcher = VR.keys.createSequenceMatcher(buildKeymap(), config.sequenceTimeoutMs || 1000);
  }
  rebuildMatcher();
  // 設定画面での変更を即時反映（キー割り当て・入力待ち時間）
  if (VR.configStore) VR.configStore.onApply(rebuildMatcher);

  function run(action) { if (ACTIONS[action]) ACTIONS[action](); }

  modes.registerHandler(modes.MODES.NORMAL, function (event) {
    if (global.top !== global) return false; // トップフレームのみ
    if (event.metaKey) return false;

    // Alt+1〜9 / Alt+0: タブ番号ジャンプ（vimperatorrc）
    if (event.altKey && !event.ctrlKey && /^Digit[0-9]$/.test(event.code)) {
      event.preventDefault(); event.stopImmediatePropagation();
      var n = Number(event.code.slice(5));
      send('tab-goto', { index: n === 0 ? -1 : n - 1 });
      return true;
    }
    if (event.altKey) return false;

    // Ctrl+e / Ctrl+y: 1行スクロール、Ctrl+d / Ctrl+u: 半ページ
    if (event.ctrlKey) {
      var ctrlMap = { KeyE: 'scroll-line-down', KeyY: 'scroll-line-up',
                      KeyD: 'scroll-half-down', KeyU: 'scroll-half-up' };
      if (ctrlMap[event.code]) {
        event.preventDefault(); event.stopImmediatePropagation();
        run(ctrlMap[event.code]);
        return true;
      }
      return false;
    }

    if (event.key === 'Escape') { matcher.reset(); return false; }
    if (event.key.length !== 1) return false;

    var result = matcher.feed(event.key);
    // YouTube用アクションは動画ページ以外では横取りしない（,/. 等を他サイトで潰さない）
    if (result.status === 'match' && result.action.indexOf('yt-') === 0 &&
        !(VR.youtubeNotes && VR.youtubeNotes.isWatchPage())) {
      matcher.reset();
      return false;
    }
    if (result.status === 'match') {
      clearTimeout(flushTimer);
      event.preventDefault(); event.stopImmediatePropagation();
      run(result.action);
      return true;
    }
    if (result.status === 'prefix') {
      event.preventDefault(); event.stopImmediatePropagation();
      clearTimeout(flushTimer);
      flushTimer = setTimeout(function () {
        var action = matcher.flush();
        if (action) run(action);
      }, config.sequenceTimeoutMs || 1000);
      return true;
    }
    return false;
  });
})(window);
