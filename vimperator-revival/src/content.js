// vimperator-revival 本体（段階1）
// キー入力は capture phase で一括して受け、モードごとのハンドラへ振り分ける。
// 段階1で横取りするのは「入力欄フォーカス時の Ctrl+h/j/k/l」だけ。
// それ以外のキーは一切触らないので、ページ側ショートカットや
// YouTubeのキー操作とは競合しない。
(function (global) {
  'use strict';

  var VR = global.VimperatorRevival;
  if (!VR || VR._started) return;
  VR._started = true;

  var config = VR.config;
  var caret = VR.caret;
  var modes = VR.modes;

  // 保存済み設定を読み込み、設定画面での変更を即時反映する
  if (VR.configStore) VR.configStore.loadAndWatch();

  function showToast(text) {
    if (!config.debugToast || !document.body) return;
    var el = document.getElementById('vimperator-revival-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'vimperator-revival-toast';
      el.style.cssText = [
        'position:fixed', 'right:12px', 'bottom:12px', 'z-index:2147483647',
        'background:#111', 'color:#fff', 'font:14px monospace',
        'padding:6px 10px', 'border-radius:4px', 'opacity:0.9',
        'pointer-events:none'
      ].join(';');
      document.body.appendChild(el);
    }
    el.textContent = text;
    clearTimeout(el._timer);
    el._timer = setTimeout(function () { el.remove(); }, 1500);
  }

  // イベントの実ターゲット（Shadow DOM内でも実要素を取る）
  function eventTarget(event) {
    if (typeof event.composedPath === 'function') {
      var path = event.composedPath();
      if (path && path.length > 0) return path[0];
    }
    return event.target;
  }

  // insertモード: Escでフォーカスを外してnormalへ / Ctrl+h/j/k/l でカーソル移動
  // Escの横取りは入力欄フォーカス時のみ。IME変換中は一括リスナ側で
  // 除外済み（変換キャンセルはIME/ページに任せる）。ヒント・コマンドライン
  // モードではこのハンドラは呼ばれないので、既存のEscキャンセルと競合しない。
  // 注意: 入力欄内でページ側がEscを自前処理している場合（モーダルを閉じる等）は、
  // capture phaseで先に受けるためこちらが優先され、ページ側には届かない。
  modes.registerHandler(modes.MODES.INSERT, function (event, ctx) {
    if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.metaKey) {
      if (!caret.isTextEntry(ctx.target)) return false;
      event.preventDefault();
      event.stopImmediatePropagation();
      var active = document.activeElement;
      if (active && typeof active.blur === 'function') active.blur();
      else if (ctx.target && typeof ctx.target.blur === 'function') ctx.target.blur();
      modes.setMode(modes.MODES.NORMAL);
      showToast('Esc -> blur (normal)');
      return true;
    }
    if (!event.ctrlKey || event.altKey || event.metaKey) return false;
    var dir = config.caretKeys[event.code];
    if (!dir) return false;
    if (!caret.isTextEntry(ctx.target)) return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    caret.moveCaret(ctx.target, dir);
    showToast('Ctrl+' + event.code.slice(3) + ' -> ' + dir);
    return true;
  });

  // normalモード: 段階1では何も横取りしない（段階2で基本キーを実装）
  // modes.registerHandler(modes.MODES.NORMAL, ...);

  global.addEventListener('keydown', function (event) {
    // IME変換中は一切触らない
    if (event.isComposing || event.keyCode === 229) return;

    var target = eventTarget(event);
    modes.syncModeFromFocus(target);

    var handled = modes.dispatch(event, { target: target });

    // カーソル移動以外のキーが入力欄で押されたら、上下移動の列保持をリセット
    if (!handled && caret.isTextEntry(target)) {
      caret.resetGoalColumn(target);
    }
  }, true); // capture phase: ページ側より先に受ける
})(window);
