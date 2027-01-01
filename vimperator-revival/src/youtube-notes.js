// 段階5: YouTubeタイムスタンプメモ＋mop連携
// - 記録（m）/ IN（I）/ OUT（O）: タイムスタンプ＋メモを保存
// - 候補リストパネル＋シークバーマーカー表示
// - TimestampNotes互換mdの取り込み/書き出し、mop登録形式コピー
// データは chrome.storage.local の 'vrYoutubeNotes' に動画ID単位で保存。
// mopが正本で、こちらは未採用候補の置き場。mopを直接書き換えない。
// 純粋ロジック（parse/format/merge）はNodeで単体テスト可能。
(function (global) {
  'use strict';

  var VR = global.VimperatorRevival = global.VimperatorRevival || {};
  var STORAGE_KEY = 'vrYoutubeNotes';

  // ---------- 純粋ロジック ----------
  function videoIdFromUrl(url) {
    if (!url) return null;
    var m = String(url).match(/[?&]v=([A-Za-z0-9_-]{6,})/) ||
            String(url).match(/youtu\.be\/([A-Za-z0-9_-]{6,})/) ||
            String(url).match(/\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{6,})/);
    return m ? m[1] : null;
  }
  function videoUrl(id) { return 'https://www.youtube.com/watch?v=' + id; }

  function formatTime(sec) {
    sec = Math.max(0, Math.floor(sec));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    var mm = h > 0 && m < 10 ? '0' + m : String(m);
    var ss = s < 10 ? '0' + s : String(s);
    return (h > 0 ? h + ':' : '') + mm + ':' + ss;
  }

  // TimestampNotes md形式をパースする。
  // ## タイトル / **Channel:** x / **Video:** [URL](URL) /
  // - **[時刻](URL&t=秒数)** - メモ
  // メモ末尾の [IN] / [OUT] は種別として取り出す（自前エクスポートとの往復用）。
  function parseMd(text) {
    var videos = [], byId = {}, current = null, noteCount = 0;
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var m;
      if ((m = line.match(/^##\s+(.+?)\s*$/))) {
        current = { videoId: null, title: m[1], channel: '', url: '', notes: [] };
        videos.push(current);
      } else if (current && (m = line.match(/^\*\*Channel:\*\*\s*(.*?)\s*$/))) {
        current.channel = m[1];
      } else if (current && (m = line.match(/^\*\*Video:\*\*\s*\[[^\]]*\]\(([^)]+)\)/))) {
        current.url = m[1];
        current.videoId = videoIdFromUrl(m[1]);
      } else if ((m = line.match(/^-\s+\*\*\[[^\]]*\]\(([^)]+)\)\*\*\s*-\s?(.*)$/))) {
        var id = videoIdFromUrl(m[1]);
        var t = m[1].match(/[?&]t=(\d+)/);
        if (!id || !t) return;
        if (!current || current.videoId !== id) {
          current = byId[id] || { videoId: id, title: '', channel: '', url: videoUrl(id), notes: [] };
          if (!byId[id]) videos.push(current);
        }
        var memo = m[2] || '', kind = 'note', km;
        if ((km = memo.match(/\s*\[(IN|OUT)\]\s*$/))) {
          kind = km[1].toLowerCase();
          memo = memo.slice(0, km.index);
        }
        current.notes.push({ seconds: Number(t[1]), memo: memo, kind: kind, createdAt: null });
        noteCount++;
      }
      if (current && current.videoId) byId[current.videoId] = current;
    });
    // 同一動画が複数ブロックに分かれていたら統合する
    var merged = {}, order = [];
    videos.forEach(function (v) {
      if (!v.videoId) return;
      if (!merged[v.videoId]) { merged[v.videoId] = v; order.push(v.videoId); return; }
      var dst = merged[v.videoId];
      if (!dst.title && v.title) dst.title = v.title;
      if (!dst.channel && v.channel) dst.channel = v.channel;
      dst.notes = dst.notes.concat(v.notes);
    });
    var list = order.map(function (id) { return merged[id]; });
    return { videos: list, videoCount: list.length, noteCount: noteCount };
  }

  function sortedNotes(video) {
    return (video.notes || []).slice().sort(function (a, b) {
      return a.seconds - b.seconds;
    });
  }

  // TimestampNotes互換md。メモは新しい順（元形式と同じ降順）。
  function formatMd(data) {
    var out = ['# YouTube Timestamp Notes', ''];
    var videos = Object.keys(data.videos || {}).map(function (id) { return data.videos[id]; });
    videos.forEach(function (v) {
      out.push('## ' + (v.title || v.videoId), '');
      if (v.channel) out.push('**Channel:** ' + v.channel, '');
      out.push('**Video:** [' + videoUrl(v.videoId) + '](' + videoUrl(v.videoId) + ')', '');
      sortedNotes(v).reverse().forEach(function (n) {
        var memo = n.memo || '';
        if (n.kind === 'in' || n.kind === 'out') memo += (memo ? ' ' : '') + '[' + n.kind.toUpperCase() + ']';
        out.push('- **[' + formatTime(n.seconds) + '](' + videoUrl(v.videoId) +
                 '&t=' + n.seconds + ')** - ' + memo);
      });
      out.push('', '---', '');
    });
    return out.join('\n');
  }

  // mop登録形式: タイトル / URL / タイムスタンプ＋メモ（昇順）
  function formatMopVideo(v) {
    var lines = [v.title || v.videoId, videoUrl(v.videoId)];
    sortedNotes(v).forEach(function (n) {
      var label = n.kind === 'in' ? 'IN ' : n.kind === 'out' ? 'OUT ' : '';
      lines.push(formatTime(n.seconds) + ' ' + label + (n.memo || ''));
    });
    return lines.join('\n');
  }
  function formatMop(data) {
    return Object.keys(data.videos || {}).map(function (id) {
      return formatMopVideo(data.videos[id]);
    }).join('\n\n');
  }

  function emptyData() { return { version: 1, videos: {} }; }

  // incoming（parseMd結果）を data に統合。同一動画ID＋同一秒数＋同一メモ＋
  // 同一種別は重複としてスキップ。秒数が同じでもメモが違えば両方残す。
  function mergeData(data, incoming) {
    var addedVideos = 0, addedNotes = 0, skipped = 0;
    (incoming.videos || []).forEach(function (v) {
      if (!v.videoId) return;
      var dst = data.videos[v.videoId];
      if (!dst) {
        dst = data.videos[v.videoId] = {
          videoId: v.videoId, title: v.title || '', channel: v.channel || '',
          url: videoUrl(v.videoId), notes: []
        };
        addedVideos++;
      } else {
        if (!dst.title && v.title) dst.title = v.title;
        if (!dst.channel && v.channel) dst.channel = v.channel;
      }
      var seen = {};
      dst.notes.forEach(function (n) {
        seen[n.seconds + '|' + (n.kind || 'note') + '|' + (n.memo || '')] = true;
      });
      (v.notes || []).forEach(function (n) {
        var key = n.seconds + '|' + (n.kind || 'note') + '|' + (n.memo || '');
        if (seen[key]) { skipped++; return; }
        seen[key] = true;
        dst.notes.push({ seconds: n.seconds, memo: n.memo || '',
                         kind: n.kind || 'note', createdAt: n.createdAt || null });
        addedNotes++;
      });
    });
    return { addedVideos: addedVideos, addedNotes: addedNotes, skipped: skipped };
  }

  function totals(data) {
    var v = 0, n = 0;
    Object.keys(data.videos || {}).forEach(function (id) {
      v++; n += (data.videos[id].notes || []).length;
    });
    return { videos: v, notes: n };
  }

  // ---------- storage ----------
  function storageAvailable() {
    return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  }
  function loadAll(callback) {
    if (!storageAvailable()) { callback(new Error('storageが使えません'), emptyData()); return; }
    chrome.storage.local.get(STORAGE_KEY, function (items) {
      var err = chrome.runtime && chrome.runtime.lastError;
      if (err) { callback(new Error(err.message), emptyData()); return; }
      var data = (items && items[STORAGE_KEY]) || emptyData();
      if (!data.videos) data = emptyData();
      callback(null, data);
    });
  }
  function saveAll(data, callback) {
    if (!storageAvailable()) { if (callback) callback(new Error('storageが使えません')); return; }
    var items = {}; items[STORAGE_KEY] = data;
    chrome.storage.local.set(items, function () {
      var err = chrome.runtime && chrome.runtime.lastError;
      if (callback) callback(err ? new Error(err.message) : null);
    });
  }
  function importMd(text, callback) {
    var parsed = parseMd(text);
    loadAll(function (err, data) {
      if (err) { callback(err); return; }
      var result = mergeData(data, parsed);
      result.parsedVideos = parsed.videoCount;
      result.parsedNotes = parsed.noteCount;
      saveAll(data, function (err2) { callback(err2, result, data); });
    });
  }

  VR.youtubeNotesCore = {
    STORAGE_KEY: STORAGE_KEY,
    videoIdFromUrl: videoIdFromUrl, videoUrl: videoUrl, formatTime: formatTime,
    parseMd: parseMd, formatMd: formatMd, formatMop: formatMop,
    formatMopVideo: formatMopVideo, mergeData: mergeData, totals: totals,
    emptyData: emptyData, loadAll: loadAll, saveAll: saveAll, importMd: importMd
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VR.youtubeNotesCore;
  }

  // ---------- YouTubeページUI（ブラウザのみ） ----------
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  var config = VR.config || {};
  var cache = emptyData();
  var currentId = null;
  var panelEl = null, overlayEl = null, markerLayer = null;
  var panelHidden = false;

  function isWatchPage() {
    return /(^|\.)youtube\.com$/.test(location.hostname) &&
           location.pathname === '/watch' && !!videoIdFromUrl(location.href);
  }
  function videoEl() {
    return document.querySelector('video.html5-main-video') ||
           document.querySelector('#movie_player video') ||
           document.querySelector('video');
  }
  function pageTitle() {
    var el = document.querySelector('h1.ytd-watch-metadata yt-formatted-string') ||
             document.querySelector('h1.title yt-formatted-string');
    var t = el && el.textContent.trim();
    return t || document.title.replace(/\s*-\s*YouTube\s*$/, '');
  }
  function pageChannel() {
    var el = document.querySelector('#owner #channel-name a') ||
             document.querySelector('ytd-channel-name a');
    return el ? el.textContent.trim() : '';
  }
  function currentVideo() {
    if (!currentId) return null;
    return cache.videos[currentId] || null;
  }
  function ensureVideo() {
    if (!cache.videos[currentId]) {
      cache.videos[currentId] = {
        videoId: currentId, title: pageTitle(), channel: pageChannel(),
        url: videoUrl(currentId), notes: []
      };
    } else {
      var v = cache.videos[currentId];
      if (!v.title) v.title = pageTitle();
      if (!v.channel) v.channel = pageChannel();
    }
    return cache.videos[currentId];
  }

  function seekTo(sec) {
    var v = videoEl();
    if (v) v.currentTime = Math.max(0, sec);
  }

  // --- パネル ---
  function buildPanel() {
    if (panelEl) return panelEl;
    panelEl = document.createElement('div');
    panelEl.id = 'vr-yt-panel';
    panelEl.style.cssText = 'position:fixed;right:12px;top:72px;width:330px;' +
      'max-height:72vh;overflow:auto;z-index:2147483000;background:rgba(17,17,17,.94);' +
      'color:#eee;font:13px sans-serif;border:1px solid #444;border-radius:8px;padding:10px;';
    document.body.appendChild(panelEl);
    return panelEl;
  }
  function renderPanel() {
    if (!isWatchPage() || !document.body) return;
    if (config.ytShowPanel === false || panelHidden) {
      if (panelEl) panelEl.style.display = 'none';
      return;
    }
    var panel = buildPanel();
    panel.style.display = '';
    var video = currentVideo();
    var notes = video ? sortedNotes(video) : [];
    panel.textContent = '';

    var head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:6px;';
    var title = document.createElement('b');
    title.textContent = 'メモ ' + notes.length + '件';
    head.appendChild(title);
    var btns = document.createElement('span');
    [['mopコピー', function () {
        var v = ensureVideo();
        if (navigator.clipboard) navigator.clipboard.writeText(formatMopVideo(v));
        flash(head, 'コピーしました');
      }],
     ['mdコピー', function () {
        var d = emptyData(); d.videos[currentId] = ensureVideo();
        if (navigator.clipboard) navigator.clipboard.writeText(formatMd(d));
        flash(head, 'コピーしました');
      }],
     ['×', function () { panelHidden = true; renderPanel(); }]
    ].forEach(function (pair) {
      var b = document.createElement('button');
      b.textContent = pair[0];
      b.style.cssText = 'margin-left:4px;cursor:pointer;';
      b.addEventListener('click', pair[1]);
      btns.appendChild(b);
    });
    head.appendChild(btns);
    panel.appendChild(head);

    if (!notes.length) {
      var p = document.createElement('div');
      p.style.cssText = 'color:#aaa;margin-top:8px;';
      p.textContent = 'mで記録、IでIN、OでOUT';
      panel.appendChild(p);
    }
    notes.forEach(function (n) {
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:6px;align-items:baseline;padding:4px 2px;' +
        'border-bottom:1px solid #333;cursor:pointer;';
      var time = document.createElement('span');
      time.textContent = formatTime(n.seconds);
      time.style.cssText = 'font-family:monospace;color:#8cf;flex:none;';
      row.appendChild(time);
      if (n.kind === 'in' || n.kind === 'out') {
        var badge = document.createElement('span');
        badge.textContent = n.kind.toUpperCase();
        badge.style.cssText = 'flex:none;font-size:11px;padding:0 4px;border-radius:3px;' +
          'background:' + (n.kind === 'in' ? '#157347' : '#b02a37') + ';color:#fff;';
        row.appendChild(badge);
      }
      var memo = document.createElement('span');
      memo.textContent = n.memo || '';
      memo.style.cssText = 'flex:1;word-break:break-all;';
      row.appendChild(memo);
      var del = document.createElement('span');
      del.textContent = '×';
      del.title = 'このメモを削除';
      del.style.cssText = 'flex:none;color:#888;cursor:pointer;padding:0 2px;';
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var v = currentVideo();
        if (!v) return;
        var idx = v.notes.indexOf(n);
        if (idx >= 0) v.notes.splice(idx, 1);
        saveAll(cache, function () { renderAll(); });
      });
      row.appendChild(del);
      row.addEventListener('click', function () { seekTo(n.seconds); });
      panel.appendChild(row);
    });
  }
  function flash(el, text) {
    var s = document.createElement('span');
    s.textContent = text;
    s.style.cssText = 'color:#8f8;margin-left:6px;';
    el.appendChild(s);
    setTimeout(function () { s.remove(); }, 1500);
  }

  // --- シークバーマーカー（YouTubeのDOM構造依存。壊れてもパネルは残る） ---
  function renderMarkers() {
    if (config.ytShowMarkers === false || !isWatchPage()) return;
    var bar = document.querySelector('.ytp-progress-bar-container') ||
              document.querySelector('.ytp-progress-bar');
    var v = videoEl();
    if (!bar || !v || !isFinite(v.duration) || v.duration <= 0) return;
    if (!markerLayer || markerLayer.parentNode !== bar) {
      // 旧レイヤーがDOMに残っていると前動画のマーカーが残るため除去する
      bar.querySelectorAll('#vr-yt-markers').forEach(function (el) { el.remove(); });
      markerLayer = document.createElement('div');
      markerLayer.id = 'vr-yt-markers';
      markerLayer.style.cssText = 'position:absolute;left:0;right:0;top:0;bottom:0;' +
        'pointer-events:none;z-index:60;';
      if (getComputedStyle(bar).position === 'static') bar.style.position = 'relative';
      bar.appendChild(markerLayer);
    }
    markerLayer.textContent = '';
    var video = currentVideo();
    if (!video) return;
    video.notes.forEach(function (n) {
      var dot = document.createElement('div');
      var color = n.kind === 'in' ? '#2ecc71' : n.kind === 'out' ? '#e74c3c' : '#f1c40f';
      dot.style.cssText = 'position:absolute;top:50%;width:9px;height:9px;border-radius:50%;' +
        'transform:translate(-50%,-50%);background:' + color + ';border:1px solid #000;' +
        'pointer-events:auto;cursor:pointer;left:' +
        Math.min(100, n.seconds / v.duration * 100) + '%;';
      dot.title = formatTime(n.seconds) + ' ' + (n.memo || '');
      dot.addEventListener('click', function (ev) {
        ev.stopPropagation();
        seekTo(n.seconds);
      });
      markerLayer.appendChild(dot);
    });
  }
  function renderAll() { renderPanel(); renderMarkers(); }

  // --- 記録オーバーレイ ---
  var recording = null; // { seconds, kind, wasPlaying }
  function openRecord(kind) {
    if (!isWatchPage()) return;
    var v = videoEl();
    if (!v) return;
    closeRecord(false);
    var wasPlaying = !v.paused;
    if (config.ytRewindOnRecord) {
      v.currentTime = Math.max(0, v.currentTime - (Number(config.ytRewindSeconds) || 0));
    }
    // タイムスタンプは巻き戻した後の位置
    var seconds = Math.floor(v.currentTime);
    if (config.ytPauseOnRecord !== false) v.pause();
    recording = { seconds: seconds, kind: kind, wasPlaying: wasPlaying };

    overlayEl = document.createElement('div');
    overlayEl.id = 'vr-yt-record';
    overlayEl.style.cssText = 'position:fixed;left:50%;bottom:48px;transform:translateX(-50%);' +
      'z-index:2147483001;background:rgba(17,17,17,.96);color:#eee;font:14px sans-serif;' +
      'border:1px solid #555;border-radius:8px;padding:10px 12px;display:flex;gap:8px;align-items:center;';
    var label = document.createElement('span');
    label.textContent = formatTime(seconds) +
      (kind === 'in' ? ' IN' : kind === 'out' ? ' OUT' : '');
    label.style.cssText = 'font-family:monospace;color:#8cf;';
    var input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'メモ（Enterで保存、Escでキャンセル）';
    input.style.cssText = 'width:420px;font-size:14px;padding:6px;';
    overlayEl.appendChild(label);
    overlayEl.appendChild(input);
    document.body.appendChild(overlayEl);
    input.focus();
  }
  function closeRecord(resume) {
    if (overlayEl) { overlayEl.remove(); overlayEl = null; }
    if (resume && recording && recording.wasPlaying) {
      var v = videoEl();
      if (v) v.play();
    }
    recording = null;
  }
  function saveRecord(memo) {
    if (!recording) return;
    var video = ensureVideo();
    video.notes.push({
      seconds: recording.seconds, memo: memo, kind: recording.kind,
      createdAt: new Date().toISOString()
    });
    closeRecord(false); // 保存後は停止したまま（続けて刻める）
    saveAll(cache, function () { renderAll(); });
  }
  // content.js の一括リスナより先に登録される（manifestの読み込み順）ので、
  // 記録中のEnter/Escはここで確定・キャンセルとして処理する。
  // Ctrl+h/j/k/l は横取りせず insertモード処理に任せる。
  window.addEventListener('keydown', function (event) {
    if (!recording || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault(); event.stopImmediatePropagation();
      var input = overlayEl && overlayEl.querySelector('input');
      saveRecord(input ? input.value.trim() : '');
    } else if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      event.preventDefault(); event.stopImmediatePropagation();
      closeRecord(true); // キャンセル時は元の再生状態へ戻す
      if (document.activeElement) document.activeElement.blur();
    }
  }, true);

  // --- ページ遷移追随（YouTubeはSPA） ---
  function syncPage() {
    if (!isWatchPage()) {
      if (panelEl) panelEl.style.display = 'none';
      currentId = null;
      return;
    }
    var id = videoIdFromUrl(location.href);
    if (id !== currentId) {
      currentId = id;
      panelHidden = false;
      if (markerLayer) { markerLayer.remove(); markerLayer = null; }
      closeRecord(false);
    }
    renderAll();
  }
  if (/(^|\.)youtube\.com$/.test(location.hostname)) {
    loadAll(function (err, data) { if (!err) cache = data; syncPage(); });
    if (storageAvailable()) {
      chrome.storage.onChanged.addListener(function (changes, area) {
        if (area === 'local' && changes[STORAGE_KEY]) {
          cache = changes[STORAGE_KEY].newValue || emptyData();
          renderAll();
        }
      });
    }
    document.addEventListener('yt-navigate-finish', function () {
      setTimeout(syncPage, 300);
    });
    setInterval(syncPage, 1500); // SPA遷移とシークバー再生成への追随
  }

  VR.youtubeNotes = {
    isWatchPage: isWatchPage,
    record: function () { openRecord('note'); },
    recordIn: function () { openRecord('in'); },
    recordOut: function () { openRecord('out'); },
    seekBy: function (delta) {
      var v = videoEl();
      if (v) v.currentTime = Math.max(0, v.currentTime + delta);
    },
    togglePanel: function () { panelHidden = !panelHidden; renderPanel(); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
