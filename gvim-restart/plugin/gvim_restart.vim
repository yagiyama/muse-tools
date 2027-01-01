" gvim-restart: 開いているファイル・タブ・ウィンドウ構成を保持して GVim を再起動する
" Vim 8 互換（従来の Vimscript）。Windows 前提だが非 Windows でも壊れない。

if exists('g:loaded_gvim_restart')
  finish
endif
let g:loaded_gvim_restart = 1

let s:save_cpo = &cpoptions
set cpoptions&vim

" コマンド名は g:gvim_restart_command で変更可能（プラグイン読み込み前に設定）
let s:command = get(g:, 'gvim_restart_command', 'Restart')
execute 'command! -bar -nargs=0' s:command 'call gvim_restart#restart()'

nnoremap <silent> <Plug>(gvim-restart) :<C-u>call gvim_restart#restart()<CR>

let &cpoptions = s:save_cpo
unlet s:save_cpo
