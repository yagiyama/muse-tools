// vimperator-revival 設定
// 元: 2010年製 vimperatorrc（Vimperator 2.3.1）
// 設定値はここ1か所に集約する。後の段階で使う値も先に置いてある。
(function (global) {
  'use strict';

  var VR = global.VimperatorRevival = global.VimperatorRevival || {};

  VR.config = {
    // --- 段階1で使う設定 ---
    // 入力欄Ctrl+h/j/k/lカーソル移動（inoremap <C-h> <LEFT> 等）
    caretKeys: {
      KeyH: 'left',
      KeyJ: 'down',
      KeyK: 'up',
      KeyL: 'right'
    },
    // 段階2: 1行スクロールのピクセル数、キーシーケンス入力待ち（ms）
    scrollLinePx: 20,
    sequenceTimeoutMs: 1000,
    // 段階4: :open の検索エンジン（keys.js の SEARCH_ENGINES）
    searchEngine: 'google',
    // デバッグ用トースト表示（テスト拡張の右下表示）。既定OFF
    debugToast: false,

    // --- 後の段階で使う設定（vimperatorrc由来） ---
    // set hintchars=fjdkslaruvmcei
    hintchars: 'fjdkslaruvmcei',
    // set maxitems=10
    maxitems: 10,
    // highlight Hint ...（赤背景・白文字・大文字表示）
    hintStyle: 'font-family: monospace; font-size: 11px; font-weight: normal; ' +
      'color: #FFF; background-color: red; padding: 0px 2px; ' +
      'border: 3px outset #DDD; opacity: 0.80; text-transform: uppercase;',
    // map j 3<C-e> / map k 3<C-y>（3行スクロール）
    scrollLines: 3,
    // set focuscontent / set noautocomplete
    focuscontent: true,
    autocomplete: false,
    // let g:ex_ime_mode / g:textarea_ime_mode = "inactive"
    imeMode: 'inactive',
    // コマンドラインモードでIMEをOFFにし、抜けたら元の状態へ戻す
    // （Native Messaging Host経由。ホスト未登録なら静かに無視される）
    commandlineImeControl: true,
    // WM_IME_CONTROLで効かない場合に無変換/変換キーを送信する
    // フォールバック。キー割り当てを変更していると誤動作しうるため既定OFF
    imeFallbackKey: false,
    // --- 段階5: YouTubeタイムスタンプメモ ---
    // 記録開始時に再生を止める（既定: 停止）
    ytPauseOnRecord: true,
    // 記録開始時に巻き戻す。タイムスタンプは巻き戻した後の位置
    ytRewindOnRecord: true,
    ytRewindSeconds: 5,
    // , / . の巻き戻し・早送り秒数
    ytSeekSeconds: 10,
    // 候補リストパネル / シークバーマーカー表示
    ytShowPanel: true,
    ytShowMarkers: true,
    // qmark h https://translate.google.co.jp/?hl=ja
    qmarks: {
      h: 'https://translate.google.co.jp/?hl=ja'
    },
    // 通常モードのキー割り当て（段階2以降で実装）
    normalMaps: {
      'tl': 'tab-next',        // map tl <C-n>
      'th': 'tab-prev',        // map th <C-p>
      'tm': 'tab-next-3',      // map tm 3<C-n>
      'tn': 'tab-prev-3',      // map tn 3<C-p>
      'sh': 'tab-prev-4',      // map sh 4<C-p>
      'sl': 'tabmove+3',       // map sl :tabmove! +3<CR>（後の定義が有効）
      't.': 'tabmove+1',       // map t. :tabmove! +1<CR>
      't,': 'tabmove-1',       // map t, :tabmove! -1<CR>
      'd': 'D',                // noremap d D（入れ替え）
      'D': 'd'                 // noremap D d
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
