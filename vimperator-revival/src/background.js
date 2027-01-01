// background service worker: タブ操作 / セッション復元 / ブックマーク / :restart / IME制御
'use strict';

var NATIVE_HOST = 'com.vimperator_revival.restart';

// --- Native Messaging（常駐ポート） ---
// IME制御はコマンドライン開閉のたびに呼ぶため、毎回ホストを起動する
// sendNativeMessage ではなく connectNative の常駐ポートを使う。
// ホストは応答を順番に返す前提で、コールバックをキューで対応付ける。
// ホスト未登録・接続失敗時は reject するが、呼び出し側で静かに無視する。
var nativePort = null;
var nativeQueue = [];

function nativeSend(message) {
  return new Promise(function (resolve, reject) {
    if (!nativePort) {
      try {
        nativePort = chrome.runtime.connectNative(NATIVE_HOST);
      } catch (e) {
        reject(e);
        return;
      }
      nativePort.onMessage.addListener(function (resp) {
        var cb = nativeQueue.shift();
        if (cb) cb.resolve(resp);
      });
      nativePort.onDisconnect.addListener(function () {
        var err = chrome.runtime.lastError;
        nativePort = null;
        var queue = nativeQueue;
        nativeQueue = [];
        queue.forEach(function (cb) {
          cb.reject(new Error(err ? err.message : 'native host disconnected'));
        });
      });
    }
    nativeQueue.push({ resolve: resolve, reject: reject });
    try {
      nativePort.postMessage(message);
    } catch (e) {
      nativeQueue.pop();
      reject(e);
    }
  });
}

// --- IME制御 ---
// source ごとに「OFFにする前の状態」を保存する。将来 textarea 用
// （g:textarea_ime_mode 相当）を足すときは source を分けて呼ぶ。
// previous が取得できなかった場合（null）は、復元時に何もしない
// （状態が分からないままONに戻すと、元々OFFだった場合に逆転するため）。
var imeSaved = {}; // source -> { previous: true/false/null }

async function imeOff(args) {
  var source = (args && args.source) || 'commandline';
  if (imeSaved[source]) return { ok: true, skipped: true }; // 二重に保存しない
  var resp = await nativeSend({
    action: 'ime-off',
    fallbackKey: !!(args && args.fallbackKey)
  });
  imeSaved[source] = { previous: resp ? resp.previous : null };
  return resp;
}

async function imeRestore(args) {
  var source = (args && args.source) || 'commandline';
  var saved = imeSaved[source];
  if (!saved) return { ok: true, skipped: true };
  delete imeSaved[source];
  if (saved.previous !== true) return { ok: true, skipped: true };
  return nativeSend({
    action: 'ime-on',
    fallbackKey: !!(args && args.fallbackKey)
  });
}

function currentTab(sender) {
  return sender && sender.tab ? sender.tab : null;
}

async function tabsInWindow(windowId) {
  return chrome.tabs.query({ windowId: windowId });
}

async function switchTab(tab, offset) {
  var tabs = await tabsInWindow(tab.windowId);
  if (!tabs.length) return;
  var idx = tabs.findIndex(function (t) { return t.id === tab.id; });
  var next = tabs[(idx + offset % tabs.length + tabs.length) % tabs.length];
  await chrome.tabs.update(next.id, { active: true });
}

async function gotoTab(tab, index) { // index: 0始まり、-1で最後
  var tabs = await tabsInWindow(tab.windowId);
  var target = index === -1 ? tabs[tabs.length - 1] : tabs[index];
  if (target) await chrome.tabs.update(target.id, { active: true });
}

async function moveTab(tab, delta) {
  var tabs = await tabsInWindow(tab.windowId);
  var idx = tabs.findIndex(function (t) { return t.id === tab.id; });
  var to = Math.max(0, Math.min(tabs.length - 1, idx + delta));
  if (to !== idx) await chrome.tabs.move(tab.id, { index: to });
}

async function closeTab(tab, focusLeft) {
  if (focusLeft) {
    var tabs = await tabsInWindow(tab.windowId);
    var idx = tabs.findIndex(function (t) { return t.id === tab.id; });
    var left = tabs[idx - 1] || tabs[idx + 1];
    await chrome.tabs.remove(tab.id);
    if (left) await chrome.tabs.update(left.id, { active: true });
  } else {
    await chrome.tabs.remove(tab.id);
  }
}

var ACTIONS = {
  'tab-next': function (tab) { return switchTab(tab, 1); },
  'tab-prev': function (tab) { return switchTab(tab, -1); },
  'tab-next-3': function (tab) { return switchTab(tab, 3); },
  'tab-prev-3': function (tab) { return switchTab(tab, -3); },
  'tab-prev-4': function (tab) { return switchTab(tab, -4); },
  'tabmove+3': function (tab) { return moveTab(tab, 3); },
  'tabmove+1': function (tab) { return moveTab(tab, 1); },
  'tabmove-1': function (tab) { return moveTab(tab, -1); },
  'tab-goto': function (tab, args) { return gotoTab(tab, args.index); },
  // d/D入れ替え: d = D相当（閉じて左のタブへ）、D = d相当（閉じるだけ）
  'tab-close-focus-left': function (tab) { return closeTab(tab, true); },
  'tab-close': function (tab) { return closeTab(tab, false); },
  'tab-restore': async function () {
    var sessions = await chrome.sessions.getRecentlyClosed({ maxResults: 1 });
    if (sessions.length) {
      var s = sessions[0];
      var id = (s.tab && s.tab.sessionId) || (s.window && s.window.sessionId);
      if (id) await chrome.sessions.restore(id);
    }
  },
  'open-url': async function (tab, args) {
    if (args.newTab) await chrome.tabs.create({ url: args.url, windowId: tab.windowId });
    else await chrome.tabs.update(tab.id, { url: args.url });
  },
  'buffers': async function (tab) {
    var tabs = await tabsInWindow(tab.windowId);
    return tabs.map(function (t, i) {
      return { index: i + 1, id: t.id, title: t.title || '', url: t.url || '', active: !!t.active };
    });
  },
  'buffer-switch': async function (tab, args) {
    await chrome.tabs.update(args.id, { active: true });
  },
  'bmarks': async function (tab, args) {
    var results = await chrome.bookmarks.search(args.query || '');
    return results.filter(function (b) { return b.url; })
      .slice(0, 50)
      .map(function (b) { return { title: b.title || '', url: b.url }; });
  },
  // IME制御: 失敗してもコマンドライン自体は止めないよう、
  // ここでエラーを握りつぶして ok:false を返すだけにする
  'ime-off': function (tab, args) {
    return imeOff(args).catch(function (err) {
      return { ok: false, error: String(err && err.message || err) };
    });
  },
  'ime-restore': function (tab, args) {
    return imeRestore(args).catch(function (err) {
      return { ok: false, error: String(err && err.message || err) };
    });
  },
  'restart': function () {
    return new Promise(function (resolve) {
      chrome.runtime.sendNativeMessage(NATIVE_HOST, { action: 'restart' }, function (resp) {
        if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
        else resolve(resp || { ok: true });
      });
    });
  }
};

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.type !== 'vr' || !ACTIONS[msg.action]) return false;
  var tab = currentTab(sender);
  Promise.resolve(ACTIONS[msg.action](tab, msg.args || {}))
    .then(function (result) { sendResponse({ ok: true, result: result }); })
    .catch(function (err) { sendResponse({ ok: false, error: String(err && err.message || err) }); });
  return true; // 非同期応答
});
