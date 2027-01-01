// 段階4: コマンドライン（:open / :tabopen / :buffers / :bmarks / :restart / :q）
(function (global) {
  'use strict';
  var VR = global.VimperatorRevival;
  var config = VR.config, modes = VR.modes, caret = VR.caret;

  var COMMANDS = ['open', 'tabopen', 'buffers', 'bmarks', 'restart', 'q', 'quit', 'set', 'map', 'help'];
  var ui = null; // {root, input, list, status}
  var candidates = []; // 補完候補 {label, value, run}

  function sendAsync(action, args) {
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage({ type: 'vr', action: action, args: args || {} }, function (resp) {
          resolve(resp || { ok: false, error: 'no response' });
        });
      } catch (e) { resolve({ ok: false, error: String(e) }); }
    });
  }

  function build() {
    var root = document.createElement('div');
    root.id = 'vimperator-revival-commandline';
    root.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;' +
      'background:#111;color:#fff;font:14px monospace;';
    var list = document.createElement('div');
    var status = document.createElement('div');
    status.style.cssText = 'padding:2px 8px;color:#9cf;white-space:pre-wrap;';
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;padding:4px 8px;';
    var prompt = document.createElement('span');
    prompt.textContent = ':';
    var input = document.createElement('input');
    input.type = 'text';
    input.style.cssText = 'flex:1;background:#111;color:#fff;border:none;outline:none;' +
      'font:14px monospace;margin-left:4px;';
    input.setAttribute('autocomplete', 'off');
    row.appendChild(prompt); row.appendChild(input);
    root.appendChild(list); root.appendChild(status); root.appendChild(row);
    document.body.appendChild(root);
    input.addEventListener('input', refreshCandidates);
    return { root: root, input: input, list: list, status: status };
  }

  // IME制御（g:ex_ime_mode="inactive" 相当）: 開くときにOFF、
  // 閉じるときに元の状態へ復元。ホスト未登録等で失敗しても
  // コマンドライン自体は通常通り動く（background側で握りつぶす）。
  function imeOff() {
    if (!config.commandlineImeControl) return;
    VR.send('ime-off', { source: 'commandline', fallbackKey: !!config.imeFallbackKey });
  }
  function imeRestore() {
    // 設定が途中で無効化されても、OFFにした分は戻すため常時送る
    // （background側で保存がなければ何もしない）
    VR.send('ime-restore', { source: 'commandline', fallbackKey: !!config.imeFallbackKey });
  }

  function open() {
    if (!ui) ui = build();
    ui.root.style.display = '';
    ui.input.value = '';
    ui.status.textContent = '';
    candidates = [];
    renderCandidates();
    modes.setMode(modes.MODES.COMMANDLINE);
    ui.input.focus();
    imeOff();
  }

  function close() {
    if (ui) { ui.root.style.display = 'none'; ui.input.blur(); }
    modes.setMode(modes.MODES.NORMAL);
    imeRestore();
  }

  function echo(text) {
    if (!ui) ui = build();
    ui.root.style.display = '';
    ui.status.textContent = text;
  }

  function renderCandidates() {
    if (!ui) return;
    ui.list.innerHTML = '';
    candidates.slice(0, config.maxitems).forEach(function (c) {
      var div = document.createElement('div');
      div.textContent = c.label;
      div.style.cssText = 'padding:2px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      ui.list.appendChild(div);
    });
  }

  async function refreshCandidates() {
    var parsed = VR.keys.parseCommand(ui.input.value);
    candidates = [];
    if (!parsed.args && ui.input.value.indexOf(' ') === -1) {
      candidates = COMMANDS.filter(function (c) { return c.indexOf(parsed.name) === 0; })
        .map(function (c) { return { label: c, value: c + ' ' }; });
    } else if (parsed.name === 'buffers') {
      var resp = await sendAsync('buffers');
      if (resp.ok) candidates = resp.result
        .filter(function (t) { return !parsed.args || t.title.indexOf(parsed.args) !== -1 || String(t.index) === parsed.args; })
        .map(function (t) { return { label: t.index + ': ' + t.title, value: 'buffers ' + t.index, tabId: t.id }; });
    } else if (parsed.name === 'bmarks' && parsed.args) {
      var r2 = await sendAsync('bmarks', { query: parsed.args });
      if (r2.ok) candidates = r2.result.map(function (b) {
        return { label: b.title + '  ' + b.url, value: 'bmarks ' + b.url, url: b.url };
      });
    }
    renderCandidates();
  }

  async function execute() {
    var parsed = VR.keys.parseCommand(ui.input.value);
    var name = parsed.name, args = parsed.args;
    if (name === 'open' || name === 'tabopen') {
      var url = VR.keys.resolveOpenTarget(args, config.searchEngine);
      close();
      if (url) VR.send('open-url', { url: url, newTab: name === 'tabopen' });
    } else if (name === 'buffers') {
      var resp = await sendAsync('buffers');
      var target = null;
      if (resp.ok) target = resp.result.filter(function (t) {
        return String(t.index) === args || t.title.indexOf(args) !== -1;
      })[0];
      close();
      if (target) VR.send('buffer-switch', { id: target.id });
    } else if (name === 'bmarks') {
      var r2 = await sendAsync('bmarks', { query: args });
      var first = r2.ok && r2.result[0];
      close();
      if (first) VR.send('open-url', { url: first.url, newTab: false });
    } else if (name === 'restart') {
      echo('ブラウザを再起動しています…（Native Messaging Host経由）');
      var r3 = await sendAsync('restart');
      if (!r3.ok) echo(':restart 失敗: ' + (r3.error || '不明') +
        '\nNative Messaging Hostのインストール（README参照）と拡張機能IDの登録を確認してください。');
    } else if (name === 'q' || name === 'quit') {
      close();
      VR.send('tab-close');
    } else if (name === 'set' || name === 'map') {
      echo(':' + name + ' は未対応。設定は src/config.js を直接編集してください。');
      ui.input.value = '';
    } else if (name === 'help') {
      echo('対応コマンド: ' + COMMANDS.join(', '));
      ui.input.value = '';
    } else if (name === '') {
      close();
    } else {
      echo('不明なコマンド: ' + name + '（:help で一覧）');
      ui.input.value = '';
    }
  }

  modes.registerHandler(modes.MODES.COMMANDLINE, function (event) {
    if (!ui) return false;
    // cnoremap相当: コマンドライン入力中もCtrl+h/j/k/lカーソル移動
    if (event.ctrlKey && !event.altKey && !event.metaKey && config.caretKeys[event.code]) {
      event.preventDefault(); event.stopImmediatePropagation();
      caret.moveCaret(ui.input, config.caretKeys[event.code]);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation();
      close();
      return true;
    }
    if (event.key === 'Enter') {
      event.preventDefault(); event.stopImmediatePropagation();
      execute();
      return true;
    }
    if (event.key === 'Tab') {
      event.preventDefault(); event.stopImmediatePropagation();
      if (candidates.length) {
        ui.input.value = candidates[0].value;
        refreshCandidates();
      }
      return true;
    }
    return false; // 通常の文字入力はinputに任せる
  });

  VR.commandline = { open: open, close: close };
})(window);
