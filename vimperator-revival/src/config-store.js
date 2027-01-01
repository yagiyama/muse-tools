// 設定の保存・読み込み・マージ・検証
// 既定値は config.js の VR.config。ユーザーの変更分（overrides）だけを
// chrome.storage.local に保存し、有効設定 = 既定値に overrides を
// トップレベル単位で上書きしたもの、として VR.config へその場で反映する。
// VR.config のオブジェクト自体は差し替えない（他モジュールが参照を保持しているため）。
//
// storage.local を使う理由: 設定はこのPCのブラウザ内だけで使う想定で、
// sync の容量制限（1項目8KB等）や書き込み回数制限を避けるため。
(function (global) {
  'use strict';

  var VR = global.VimperatorRevival = global.VimperatorRevival || {};

  var STORAGE_KEY = 'vrConfigOverrides';

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }
  function deepEqual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // config.js 読み込み直後の値を既定値として固定する
  var DEFAULTS = clone(VR.config || {});

  // normalMaps の値として有効なアクション名（定義は actions.js）
  var KNOWN_ACTIONS = (VR.actions && VR.actions.KNOWN_ACTIONS) || [];
  var CARET_DIRS = ['left', 'down', 'up', 'right'];

  // 編集された設定オブジェクトを検証する。戻り値: { ok, errors: [文字列] }
  // トップレベルのキーが欠けている場合は既定値で補うのでエラーにしない。
  // 未知のキー、型違い、明らかにおかしい値はエラー。
  function validate(edited) {
    var errors = [];
    if (!isPlainObject(edited)) {
      return { ok: false, errors: ['設定全体がJSONオブジェクトではありません'] };
    }
    Object.keys(edited).forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) {
        errors.push('未知の設定キー: ' + key);
        return;
      }
      var value = edited[key];
      var def = DEFAULTS[key];
      if (typeof def === 'number') {
        if (typeof value !== 'number' || !isFinite(value)) {
          errors.push(key + ' は数値で指定してください');
        }
      } else if (typeof def === 'boolean') {
        if (typeof value !== 'boolean') errors.push(key + ' は true / false で指定してください');
      } else if (typeof def === 'string') {
        if (typeof value !== 'string') errors.push(key + ' は文字列で指定してください');
      } else if (isPlainObject(def)) {
        if (!isPlainObject(value)) {
          errors.push(key + ' はオブジェクトで指定してください');
          return;
        }
        Object.keys(value).forEach(function (sub) {
          if (typeof value[sub] !== 'string') {
            errors.push(key + '.' + sub + ' は文字列で指定してください');
          }
        });
      }
    });
    // 個別チェック
    if (typeof edited.hintchars === 'string') {
      if (edited.hintchars.length === 0) errors.push('hintchars が空です');
      var seen = {};
      for (var i = 0; i < edited.hintchars.length; i++) {
        var c = edited.hintchars[i];
        if (seen[c]) { errors.push('hintchars に重複があります: ' + c); break; }
        seen[c] = true;
      }
    }
    if (typeof edited.maxitems === 'number' &&
        (edited.maxitems < 1 || edited.maxitems % 1 !== 0)) {
      errors.push('maxitems は1以上の整数で指定してください');
    }
    if (typeof edited.scrollLinePx === 'number' && edited.scrollLinePx <= 0) {
      errors.push('scrollLinePx は正の数で指定してください');
    }
    if (typeof edited.scrollLines === 'number' && edited.scrollLines <= 0) {
      errors.push('scrollLines は正の数で指定してください');
    }
    if (typeof edited.sequenceTimeoutMs === 'number' && edited.sequenceTimeoutMs < 0) {
      errors.push('sequenceTimeoutMs は0以上で指定してください');
    }
    if (typeof edited.ytRewindSeconds === 'number' && edited.ytRewindSeconds < 0) {
      errors.push('ytRewindSeconds は0以上で指定してください');
    }
    if (typeof edited.ytSeekSeconds === 'number' && edited.ytSeekSeconds <= 0) {
      errors.push('ytSeekSeconds は正の数で指定してください');
    }
    if (isPlainObject(edited.caretKeys)) {
      Object.keys(edited.caretKeys).forEach(function (k) {
        if (CARET_DIRS.indexOf(edited.caretKeys[k]) === -1) {
          errors.push('caretKeys.' + k + ' は left / down / up / right のいずれかです');
        }
      });
    }
    if (isPlainObject(edited.normalMaps)) {
      Object.keys(edited.normalMaps).forEach(function (k) {
        if (KNOWN_ACTIONS.indexOf(edited.normalMaps[k]) === -1) {
          errors.push('normalMaps["' + k + '"] のアクション名が不明です: ' + edited.normalMaps[k]);
        }
      });
    }
    return { ok: errors.length === 0, errors: errors };
  }

  // 編集結果から、既定値と異なるトップレベルキーだけを overrides として抜き出す。
  // ネストしたオブジェクト（normalMaps等）は丸ごと1項目として扱うので、
  // 中の項目を消せばその削除も反映される。
  function diff(edited) {
    var overrides = {};
    Object.keys(edited).forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) return;
      if (!deepEqual(edited[key], DEFAULTS[key])) overrides[key] = clone(edited[key]);
    });
    return overrides;
  }

  // overrides を既定値にマージした有効設定を返す
  function effective(overrides) {
    var result = clone(DEFAULTS);
    if (isPlainObject(overrides)) {
      Object.keys(overrides).forEach(function (key) {
        if (Object.prototype.hasOwnProperty.call(DEFAULTS, key)) {
          result[key] = clone(overrides[key]);
        }
      });
    }
    return result;
  }

  var listeners = [];
  function onApply(fn) { listeners.push(fn); }

  // 有効設定を VR.config へその場で反映し、リスナーへ通知する
  function applyOverrides(overrides) {
    var eff = effective(overrides);
    Object.keys(VR.config).forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(eff, key)) delete VR.config[key];
    });
    Object.keys(eff).forEach(function (key) { VR.config[key] = eff[key]; });
    listeners.forEach(function (fn) { try { fn(VR.config); } catch (e) {} });
    return VR.config;
  }

  function storageAvailable() {
    return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
  }

  // 保存済み overrides を読み込んで反映し、以後の変更も即時反映する。
  // 読み込みは非同期なので、完了までは既定値で動く。
  var watching = false;
  function loadAndWatch() {
    if (watching || !storageAvailable()) return;
    watching = true;
    chrome.storage.local.get(STORAGE_KEY, function (items) {
      if (chrome.runtime && chrome.runtime.lastError) return;
      applyOverrides(items && items[STORAGE_KEY]);
    });
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== 'local' || !changes[STORAGE_KEY]) return;
      applyOverrides(changes[STORAGE_KEY].newValue);
    });
  }

  // オプションページ用: overrides の取得・保存・削除（callback(err, overrides)）
  function loadOverrides(callback) {
    if (!storageAvailable()) { callback(new Error('storageが使えません')); return; }
    chrome.storage.local.get(STORAGE_KEY, function (items) {
      var err = chrome.runtime && chrome.runtime.lastError;
      if (err) { callback(new Error(err.message)); return; }
      callback(null, (items && items[STORAGE_KEY]) || {});
    });
  }
  function saveOverrides(overrides, callback) {
    if (!storageAvailable()) { callback(new Error('storageが使えません')); return; }
    var items = {};
    items[STORAGE_KEY] = overrides;
    chrome.storage.local.set(items, function () {
      var err = chrome.runtime && chrome.runtime.lastError;
      callback(err ? new Error(err.message) : null);
    });
  }
  function clearOverrides(callback) {
    if (!storageAvailable()) { callback(new Error('storageが使えません')); return; }
    chrome.storage.local.remove(STORAGE_KEY, function () {
      var err = chrome.runtime && chrome.runtime.lastError;
      callback(err ? new Error(err.message) : null);
    });
  }

  VR.configStore = {
    STORAGE_KEY: STORAGE_KEY,
    KNOWN_ACTIONS: KNOWN_ACTIONS,
    defaults: function () { return clone(DEFAULTS); },
    validate: validate,
    diff: diff,
    effective: effective,
    applyOverrides: applyOverrides,
    onApply: onApply,
    loadAndWatch: loadAndWatch,
    loadOverrides: loadOverrides,
    saveOverrides: saveOverrides,
    clearOverrides: clearOverrides
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VR.configStore;
  }
})(typeof window !== 'undefined' ? window : globalThis);
