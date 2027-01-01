// 設定画面（オプションページ）
// 有効設定をJSONで表示し、検証してから変更分だけ chrome.storage.local へ保存する。
(function () {
  'use strict';

  var VR = window.VimperatorRevival;
  var store = VR.configStore;
  var textarea = document.getElementById('config');
  var statusEl = document.getElementById('status');
  var dirty = false; // 未保存の編集があるか（外部変更での上書き防止）

  function showStatus(text, isError) {
    statusEl.textContent = text;
    statusEl.className = isError ? 'error' : 'ok';
  }

  // アクション一覧を生成する（定義は src/actions.js）。
  // キー欄は現在の有効設定での割り当て。既定と違うものは赤字にする。
  function keysForAction(keymap, action) {
    return Object.keys(keymap).filter(function (k) { return keymap[k] === action; });
  }
  function renderActionList(effectiveConfig) {
    var tbody = document.getElementById('action-list');
    if (!tbody || !VR.actions) return;
    var defaults = store.defaults();
    var current = {}, fallback = {};
    [VR.actions.BASE_KEYMAP, effectiveConfig.normalMaps || {}].forEach(function (m) {
      Object.keys(m).forEach(function (k) { current[k] = m[k]; });
    });
    [VR.actions.BASE_KEYMAP, defaults.normalMaps || {}].forEach(function (m) {
      Object.keys(m).forEach(function (k) { fallback[k] = m[k]; });
    });
    tbody.textContent = '';
    VR.actions.ACTION_INFO.forEach(function (pair) {
      var name = pair[0];
      var keys = keysForAction(current, name)
        .concat(keysForAction(VR.actions.FIXED_KEYMAP, name));
      var defaultKeys = keysForAction(fallback, name)
        .concat(keysForAction(VR.actions.FIXED_KEYMAP, name));
      var tr = document.createElement('tr');
      var tdName = document.createElement('td');
      tdName.className = 'name'; tdName.textContent = name;
      var tdDesc = document.createElement('td');
      tdDesc.textContent = pair[1];
      var tdKeys = document.createElement('td');
      tdKeys.className = 'keys' +
        (keys.join(',') === defaultKeys.join(',') ? '' : ' changed');
      tdKeys.textContent = keys.length ? keys.join(', ') : '—';
      tr.appendChild(tdName); tr.appendChild(tdDesc); tr.appendChild(tdKeys);
      tbody.appendChild(tr);
    });
  }

  function render(overrides) {
    var effectiveConfig = store.effective(overrides);
    textarea.value = JSON.stringify(effectiveConfig, null, 2) + '\n';
    renderActionList(effectiveConfig);
    dirty = false;
  }

  function load() {
    store.loadOverrides(function (err, overrides) {
      if (err) { showStatus('読み込みに失敗しました: ' + err.message, true); return; }
      render(overrides);
    });
  }

  textarea.addEventListener('input', function () { dirty = true; });

  document.getElementById('save').addEventListener('click', function () {
    var edited;
    try {
      edited = JSON.parse(textarea.value);
    } catch (e) {
      showStatus('JSONの構文エラーです。保存していません。\n' + e.message, true);
      return;
    }
    var result = store.validate(edited);
    if (!result.ok) {
      showStatus('検証エラーです。保存していません。\n' + result.errors.join('\n'), true);
      return;
    }
    var overrides = store.diff(edited);
    store.saveOverrides(overrides, function (err) {
      if (err) { showStatus('保存に失敗しました: ' + err.message, true); return; }
      render(overrides);
      var n = Object.keys(overrides).length;
      showStatus(n === 0
        ? '保存しました（既定値と同じため、変更分はありません）。'
        : '保存しました（変更分 ' + n + ' 項目）。開いているページにも反映されます。', false);
    });
  });

  document.getElementById('reset').addEventListener('click', function () {
    store.clearOverrides(function (err) {
      if (err) { showStatus('リセットに失敗しました: ' + err.message, true); return; }
      render({});
      showStatus('既定値に戻しました。開いているページにも反映されます。', false);
    });
  });

  // 他のタブ等で設定が変わったら、未保存の編集がない場合だけ表示を更新する
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes[store.STORAGE_KEY] || dirty) return;
      render(changes[store.STORAGE_KEY].newValue || {});
    });
  }

  // キーバインド（通常モード一式・insertモードのCtrl+h/j/k/l・Esc）は
  // options.html が読み込むコンテンツスクリプト一式（content.js等）が
  // 担当する。ここではテキストエリア固有のTab挿入だけを足す。
  // content.js の一括リスナ（capture phase）が先に処理しなかった
  // キーだけがここへ届くので、二重処理にはならない。
  textarea.addEventListener('keydown', function (event) {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault();
      var start = textarea.selectionStart;
      textarea.setRangeText('  ', start, textarea.selectionEnd, 'end');
      dirty = true;
    }
  });

  // 設定の読み込みと即時反映（storage.onChanged）は content.js が
  // loadAndWatch() で行う。ここでは表示用の初期読み込みだけ。
  load();
})();

// YouTubeタイムスタンプメモ: 取り込み/書き出し（本体は src/youtube-notes.js）
(function () {
  'use strict';
  var core = window.VimperatorRevival.youtubeNotesCore;
  var statsEl = document.getElementById('yt-stats');
  var statusEl = document.getElementById('yt-status');
  if (!core || !statsEl) return;

  function showStats() {
    core.loadAll(function (err, data) {
      if (err) { statsEl.textContent = '読み込み失敗: ' + err.message; return; }
      var t = core.totals(data);
      var text = '保存済み: 動画 ' + t.videos + '本 / メモ ' + t.notes + '件';
      if (chrome.storage && chrome.storage.local.getBytesInUse) {
        chrome.storage.local.getBytesInUse(core.STORAGE_KEY, function (bytes) {
          statsEl.textContent = text + '（約' + Math.round(bytes / 1024) + 'KB）';
        });
      } else {
        statsEl.textContent = text;
      }
    });
  }
  showStats();

  document.getElementById('yt-import').addEventListener('change', function (event) {
    var file = event.target.files && event.target.files[0];
    if (!file) return;
    file.text().then(function (text) {
      core.importMd(text, function (err, result) {
        if (err) { statusEl.textContent = '取り込み失敗: ' + err.message; return; }
        statusEl.textContent =
          '取り込み完了: ファイル内 動画' + result.parsedVideos + '本 / メモ' +
          result.parsedNotes + '件 → 新規動画' + result.addedVideos +
          '本、新規メモ' + result.addedNotes + '件、重複スキップ' +
          result.skipped + '件';
        showStats();
      });
    }).catch(function (e) {
      statusEl.textContent = 'ファイル読み込み失敗: ' + e.message;
    });
    event.target.value = '';
  });

  function withData(fn) {
    core.loadAll(function (err, data) {
      if (err) { statusEl.textContent = '読み込み失敗: ' + err.message; return; }
      fn(data);
    });
  }
  document.getElementById('yt-export-md').addEventListener('click', function () {
    withData(function (data) {
      var blob = new Blob([core.formatMd(data)], { type: 'text/markdown' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'youtube-notes.md';
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      statusEl.textContent = 'mdをダウンロードしました。';
    });
  });
  document.getElementById('yt-copy-md').addEventListener('click', function () {
    withData(function (data) {
      navigator.clipboard.writeText(core.formatMd(data)).then(function () {
        statusEl.textContent = 'md形式をコピーしました。';
      });
    });
  });
  document.getElementById('yt-copy-mop').addEventListener('click', function () {
    withData(function (data) {
      navigator.clipboard.writeText(core.formatMop(data)).then(function () {
        statusEl.textContent = 'mop登録形式をコピーしました。';
      });
    });
  });
})();
