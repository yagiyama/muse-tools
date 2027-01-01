// アクション定義の共有部分: 名前・説明・既定キー割り当て
// normal.js の ACTIONS（実装）と対応させること。アクションを増やすときは
// ここに1行足し、normal.js に実装を足す。設定検証（config-store.js）と
// 設定画面のアクション一覧はここから生成される。
(function (global) {
  'use strict';

  var VR = global.VimperatorRevival = global.VimperatorRevival || {};

  // [アクション名, 日本語説明]
  var ACTION_INFO = [
    ['scroll-down', '下へスクロール（scrollLines行）'],
    ['scroll-up', '上へスクロール（scrollLines行）'],
    ['scroll-left', '左へ横スクロール'],
    ['scroll-right', '右へ横スクロール'],
    ['scroll-half-down', '半ページ下へスクロール'],
    ['scroll-half-up', '半ページ上へスクロール'],
    ['scroll-top', 'ページ先頭へ'],
    ['scroll-bottom', 'ページ末尾へ'],
    ['scroll-line-down', '1行下へスクロール'],
    ['scroll-line-up', '1行上へスクロール'],
    ['history-back', '戻る'],
    ['history-forward', '進む'],
    ['reload', '再読み込み'],
    ['tab-next', '次のタブへ'],
    ['tab-prev', '前のタブへ'],
    ['tab-next-3', '3つ先のタブへ'],
    ['tab-prev-3', '3つ前のタブへ'],
    ['tab-prev-4', '4つ前のタブへ'],
    ['tabmove+3', 'タブ自体を右へ3つ移動'],
    ['tabmove+1', 'タブ自体を右へ1つ移動'],
    ['tabmove-1', 'タブ自体を左へ1つ移動'],
    ['D', 'タブを閉じて左のタブへ'],
    ['d', 'タブを閉じる'],
    ['tab-restore', '閉じたタブを復元'],
    ['yank-url', '現在のURLをコピー'],
    ['paste-open', 'クリップボードのURL/検索語を現在のタブで開く'],
    ['paste-open-newtab', 'クリップボードのURL/検索語を新規タブで開く'],
    ['hints', 'ヒントモード（現在のタブで開く）'],
    ['hints-newtab', 'ヒントモード（新規タブで開く）'],
    ['commandline', 'コマンドラインを開く'],
    ['blur', 'フォーカスを外す'],
    ['focus-input', '入力欄にフォーカス（gi）'],
    ['focus-frame', '最大のiframeにフォーカス（スペース等へ入る）'],
    ['yt-record', 'YouTube: タイムスタンプ＋メモを記録'],
    ['yt-record-in', 'YouTube: INを記録'],
    ['yt-record-out', 'YouTube: OUTを記録'],
    ['yt-seek-back', 'YouTube: ytSeekSeconds秒巻き戻し'],
    ['yt-seek-forward', 'YouTube: ytSeekSeconds秒早送り'],
    ['yt-panel-toggle', 'YouTube: メモパネル表示切替']
  ];

  // 通常モードの基本割り当て（config.normalMaps で上書きされる）
  var BASE_KEYMAP = {
    'j': 'scroll-down', 'k': 'scroll-up', 'h': 'scroll-left', 'l': 'scroll-right',
    'd': 'D', 'D': 'd', 'u': 'tab-restore',
    'H': 'history-back', 'L': 'history-forward', 'r': 'reload',
    'y': 'yank-url', 'p': 'paste-open', 'P': 'paste-open-newtab',
    'f': 'hints', 'F': 'hints-newtab', ':': 'commandline',
    'gg': 'scroll-top', 'G': 'scroll-bottom',
    'gt': 'tab-next', 'gT': 'tab-prev', 'gi': 'focus-input',
    'm': 'yt-record', 'I': 'yt-record-in', 'O': 'yt-record-out',
    ',': 'yt-seek-back', '.': 'yt-seek-forward', 'T': 'yt-panel-toggle'
  };

  // normalMaps では変更できない固定割り当て（表示用。実装は normal.js）
  var FIXED_KEYMAP = {
    'Ctrl+e': 'scroll-line-down', 'Ctrl+y': 'scroll-line-up',
    'Ctrl+d': 'scroll-half-down', 'Ctrl+u': 'scroll-half-up'
  };

  VR.actions = {
    ACTION_INFO: ACTION_INFO,
    KNOWN_ACTIONS: ACTION_INFO.map(function (pair) { return pair[0]; }),
    BASE_KEYMAP: BASE_KEYMAP,
    FIXED_KEYMAP: FIXED_KEYMAP
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = VR.actions;
  }
})(typeof window !== 'undefined' ? window : globalThis);
