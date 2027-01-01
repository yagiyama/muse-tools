" gvim-restart autoload
" 仕組み: 現在のセッションを一時ファイルに保存し、新しい GVim を
" そのセッションで起動して、今の GVim を終了する。

let s:save_cpo = &cpoptions
set cpoptions&vim

function! gvim_restart#restart() abort
  if !has('gui_running')
    echohl ErrorMsg
    echomsg 'gvim-restart: GUI (GVim) でのみ使えます'
    echohl None
    return
  endif

  " --- 未保存バッファの確認 ---
  let l:modified = s:modified_buffers()
  if !empty(l:modified)
    let l:mode = get(g:, 'gvim_restart_unsaved', 'confirm')
    if l:mode ==# 'abort'
      echohl WarningMsg
      echomsg 'gvim-restart: 未保存のバッファがあるため中止しました: '
            \ . join(l:modified, ', ')
      echohl None
      return
    elseif l:mode ==# 'save'
      if !s:save_all()
        return
      endif
    else
      " confirm（既定）
      let l:choice = confirm(
            \ "未保存のバッファがあります:\n" . join(l:modified, "\n")
            \ . "\n保存して再起動しますか？",
            \ "&保存して再起動\n&中止", 2, 'Question')
      if l:choice != 1
        echomsg 'gvim-restart: 中止しました'
        return
      endif
      if !s:save_all()
        return
      endif
    endif
  endif

  " --- 起動する実行ファイルの確認 ---
  " VOoM のアウトラインウィンドウを閉じる前に確認し、失敗時に
  " 現在の画面構成をなるべく壊さないようにする。
  let l:prog = get(g:, 'gvim_restart_prog', v:progpath)
  if empty(l:prog) || !executable(l:prog)
    echohl ErrorMsg
    echomsg 'gvim-restart: 実行ファイルが見つかりません: ' . l:prog
    echohl None
    return
  endif

  " --- VOoM の検出 ---
  " アウトラインウィンドウ自体はセッションで正しく復元できないため、
  " どのタブ・どの本体ファイルで開いていたかだけ記録し、保存前に
  " アウトラインウィンドウを閉じる。復元後にそのファイルの
  " ウィンドウへ移動して :Voom を実行し直す。
  let l:voom = []
  let l:layouts = {}
  let l:orig_tab = tabpagenr()
  if get(g:, 'gvim_restart_voom', 1)
    let l:voom = s:detect_voom()
    if !empty(l:voom)
      " アウトラインを閉じる前に、VOoM のあるタブのウィンドウ構成
      " （各ウィンドウの幅・高さ）を記録する。セッション復元後に
      " :Voom を実行すると分割の横幅バランスが崩れるため、復元後に
      " この記録を再適用して元に戻す。セッション復元前に :Voom を
      " 開いても、セッション復元がウィンドウ構成を上書きするので
      " 意味がない。
      let l:layouts = s:capture_layouts(l:voom)
      call s:close_voom_outlines(l:voom)
      " 閉じたことでタブが減っている場合に備え、範囲内に収める
      execute 'tabnext' min([l:orig_tab, tabpagenr('$')])
    endif
  endif

  " --- セッションファイル作成 ---
  let l:session = tempname() . '_gvim_restart.vim'
  let l:save_sessionoptions = &sessionoptions
  try
    " ユーザーの sessionoptions を壊さないよう、保存・復元する。
    " blank（無名ウィンドウ）と options（全オプション）は含めない。
    " options を含めると vimrc の変更が再起動に反映されなくなるため。
    set sessionoptions=buffers,curdir,folds,help,tabpages,winsize,winpos,resize,slash,unix
    execute 'mksession!' fnameescape(l:session)
  finally
    let &sessionoptions = l:save_sessionoptions
  endtry

  " ウィンドウ位置・サイズをセッション末尾に追記する。
  " mksession の winpos は環境により効かないことがあるため明示する。
  let l:extra = []
  if has('win32') || has('win64')
    let l:pos = getwinpos()
    if l:pos[0] >= 0 && l:pos[1] >= 0
      call add(l:extra, printf('winpos %d %d', l:pos[0], l:pos[1]))
    endif
  endif
  call add(l:extra, printf('set lines=%d columns=%d', &lines, &columns))
  " VOoM 復元コード（:Voom が無ければ静かにスキップ）
  if !empty(l:voom)
    call extend(l:extra, s:voom_restore_lines(l:voom, l:orig_tab, l:layouts))
  endif
  " 復元後にセッションファイル自身を削除する
  call add(l:extra, 'call delete(expand("<sfile>:p"))')
  call writefile(l:extra, l:session, 'a')

  " --- 新しい GVim を起動 ---

  if has('win32') || has('win64')
    " start /b で切り離して起動する。パスはダブルクォートで囲む。
    let l:cmd = printf('start /b "" "%s" -S "%s"', l:prog, l:session)
    call system(l:cmd)
  else
    call system(printf('%s -S %s &', shellescape(l:prog), shellescape(l:session)))
  endif

  if v:shell_error != 0
    echohl ErrorMsg
    echomsg 'gvim-restart: 新しい GVim の起動に失敗しました'
    echohl None
    call delete(l:session)
    return
  endif

  " --- 今の GVim を終了 ---
  " 未保存は処理済みなので qall! でよい。
  " 起動直後の新プロセスと競合しないよう少し待つ。
  sleep 300m
  qall!
endfunction

" --- VOoM 復元 ---

" バッファが VOoM のアウトラインかどうか。
" 主判定は実機で確認済みの filetype=voomtree（buftype=nofile）。
" 以下はバージョン差等に備えた保険の推測条件（OR）。
" 本体バッファにも voom 系のバッファ変数が付くことがあるので、
" 変数・名前での判定は特殊バッファ（buftype が空でない）に限る。
function! s:is_voom_outline(bufnr) abort
  let l:buftype = getbufvar(a:bufnr, '&buftype')
  let l:filetype = getbufvar(a:bufnr, '&filetype')
  let l:syntax = getbufvar(a:bufnr, '&syntax')
  if l:filetype ==# 'voomtree'
    return 1
  endif
  if l:filetype =~? '^voom$' || l:syntax =~? '^voom$'
    return 1
  endif
  if l:buftype ==# ''
    return 0
  endif
  let l:tail = fnamemodify(bufname(a:bufnr), ':t')
  if l:tail =~? '^voom\d*$' || l:tail =~? '^__voom.*__$'
        \ || l:tail =~? 'voom'
    return 1
  endif
  for l:key in keys(s:buf_variables(a:bufnr))
    if l:key =~? '^voom'
      return 1
    endif
  endfor
  return 0
endfunction

function! s:buf_variables(bufnr) abort
  let l:info = getbufinfo(a:bufnr)
  if empty(l:info)
    return {}
  endif
  return get(l:info[0], 'variables', {})
endfunction

" VOoM が開いているタブを検出し、[ {tab, file, winid}, ... ] を返す。
" file は本体バッファの絶対パス。アウトラインウィンドウは
" 閉じ漏れが無いよう全て返す（復元対象の重複除去は復元側で行う）。
function! s:detect_voom() abort
  let l:found = []
  for l:tab in range(1, tabpagenr('$'))
    let l:buflist = tabpagebuflist(l:tab)
    for l:winnr in range(1, len(l:buflist))
      let l:bufnr = l:buflist[l:winnr - 1]
      if !s:is_voom_outline(l:bufnr)
        continue
      endif
      let l:body = s:voom_body_file(l:tab, l:bufnr)
      let l:winid = win_getid(l:winnr, l:tab)
      let l:info = getwininfo(l:winid)
      call add(l:found, {
            \ 'tab': l:tab,
            \ 'file': l:body,
            \ 'winid': l:winid,
            \ 'winnr': l:winnr,
            \ 'width': empty(l:info) ? 0 : l:info[0].width,
            \ })
    endfor
  endfor
  return l:found
endfunction

" アウトラインに対応する本体ファイルを、同じタブのウィンドウから推定する。
" バッファ変数が互いのバッファ番号を指していればそれを優先し、
" 次にそのタブのカレントウィンドウ、最後に最初の通常ファイルを使う。
function! s:voom_body_file(tab, outline_bufnr) abort
  let l:outline_vars = values(s:buf_variables(a:outline_bufnr))
  let l:best_file = ''
  let l:best_score = -1
  let l:buflist = tabpagebuflist(a:tab)
  for l:winnr in range(1, len(l:buflist))
    let l:bufnr = l:buflist[l:winnr - 1]
    if l:bufnr == a:outline_bufnr || s:is_voom_outline(l:bufnr)
      continue
    endif
    if getbufvar(l:bufnr, '&buftype') !=# '' || empty(bufname(l:bufnr))
      continue
    endif
    let l:score = 0
    if index(l:outline_vars, l:bufnr) >= 0
      let l:score += 10
    endif
    if index(values(s:buf_variables(l:bufnr)), a:outline_bufnr) >= 0
      let l:score += 10
    endif
    if l:winnr == tabpagewinnr(a:tab)
      let l:score += 5
    endif
    if l:score > l:best_score
      let l:best_score = l:score
      let l:best_file = fnamemodify(bufname(l:bufnr), ':p')
    endif
  endfor
  return l:best_file
endfunction

" VOoM のあるタブごとに、ウィンドウ構成の復元コマンドと
" ウィンドウ数を記録する。winrestcmd() はカレントタブ専用のため
" タブを切り替えて取得する。VOoM の無いタブは記録しないので、
" そのタブのレイアウトには一切触れない。
function! s:capture_layouts(voom) abort
  let l:layouts = {}
  for l:item in a:voom
    if has_key(l:layouts, l:item.tab)
      continue
    endif
    execute 'tabnext' l:item.tab
    let l:layouts[l:item.tab] = {
          \ 'cmd': winrestcmd(),
          \ 'count': winnr('$'),
          \ }
  endfor
  return l:layouts
endfunction

" セッション保存前にアウトラインウィンドウを閉じる。
" そのまま保存すると、名前付き特殊バッファとして変な形で復元されるため。
" タブ内にそのウィンドウしか無い場合はタブを消さないよう、
" 本体ファイル（無ければ無名バッファ）に差し替える。
function! s:close_voom_outlines(voom) abort
  " 後ろのタブ・ウィンドウから処理して番号のずれを避ける
  for l:item in reverse(copy(a:voom))
    let l:pos = win_id2tabwin(l:item.winid)
    if l:pos[0] == 0
      continue
    endif
    execute 'tabnext' l:pos[0]
    execute l:pos[1] . 'wincmd w'
    if winnr('$') > 1
      close!
    elseif !empty(l:item.file)
      execute 'edit!' fnameescape(l:item.file)
    else
      enew!
    endif
  endfor
endfunction

" セッションファイル末尾に追記する VOoM 復元コード。
" 本体ファイルのウィンドウを探して移動し :Voom を実行する。
" 記録したタブを優先し、見つからなければ全タブを探す
" （アウトラインを閉じた影響でタブ番号がずれている場合の保険）。
"
" 横幅バランスの復元: :Voom は本体ウィンドウを分割して開くため、
" そのままだと :vsp している場合に幅の配分が崩れる。そこで
" 再起動前に記録した winrestcmd() を :Voom 実行後に再適用する。
" ただし winrestcmd() はウィンドウ番号でサイズを指定するので、
" ウィンドウ数が記録時と一致し、新しく開いたアウトラインの位置も
" 記録時と同じ場合にだけ適用する（:Voom が失敗した場合や、
" アウトラインの開く位置が違う場合に誤った配分にしないため）。
" 位置が違う場合は、アウトラインの幅だけ記録値に合わせる。
" 同じタブに複数のアウトラインがある場合、ウィンドウ数が揃うのは
" 最後の :Voom の後なので、その時点で適用される。
function! s:voom_restore_lines(voom, orig_tab, layouts) abort
  let l:targets = []
  let l:seen = {}
  for l:item in a:voom
    if empty(l:item.file)
      continue
    endif
    " 同じタブ・同じ本体で :Voom を二重実行しない
    let l:key = l:item.tab . ':' . l:item.file
    if has_key(l:seen, l:key)
      continue
    endif
    let l:seen[l:key] = 1
    let l:layout = get(a:layouts, l:item.tab, {'cmd': '', 'count': 0})
    " [タブ, 本体ファイル, winrestcmd, ウィンドウ数,
    "  アウトラインのウィンドウ番号, アウトラインの幅]
    call add(l:targets, [l:item.tab, l:item.file, l:layout.cmd,
          \ l:layout.count, l:item.winnr, l:item.width])
  endfor
  if empty(l:targets)
    return []
  endif
  return [
        \ 'if exists(":Voom") == 2',
        \ '  for s:vr_target in ' . string(l:targets),
        \ '    let s:vr_winid = 0',
        \ '    for s:vr_tab in [s:vr_target[0]] + range(1, tabpagenr("$"))',
        \ '      if s:vr_tab < 1 || s:vr_tab > tabpagenr("$") | continue | endif',
        \ '      let s:vr_buflist = tabpagebuflist(s:vr_tab)',
        \ '      for s:vr_winnr in range(1, len(s:vr_buflist))',
        \ '        if fnamemodify(bufname(s:vr_buflist[s:vr_winnr - 1]), ":p") ==# s:vr_target[1]',
        \ '          let s:vr_winid = win_getid(s:vr_winnr, s:vr_tab)',
        \ '          break',
        \ '        endif',
        \ '      endfor',
        \ '      if s:vr_winid != 0 | break | endif',
        \ '    endfor',
        \ '    if s:vr_winid != 0 && win_gotoid(s:vr_winid)',
        \ '      let s:vr_before = map(range(1, winnr("$")), "win_getid(v:val)")',
        \ '      silent! Voom',
        \ '      let s:vr_new = filter(map(range(1, winnr("$")), "win_getid(v:val)"), "index(s:vr_before, v:val) < 0")',
        \ '      if !empty(s:vr_target[2]) && winnr("$") == s:vr_target[3]',
        \ '        if empty(s:vr_new) || win_id2tabwin(s:vr_new[0])[1] == s:vr_target[4]',
        \ '          silent! execute s:vr_target[2]',
        \ '        elseif s:vr_target[5] > 0',
        \ '          if win_gotoid(s:vr_new[0])',
        \ '            silent! execute "vertical resize" s:vr_target[5]',
        \ '          endif',
        \ '        endif',
        \ '      endif',
        \ '    endif',
        \ '  endfor',
        \ '  execute "tabnext" min([' . a:orig_tab . ', tabpagenr("$")])',
        \ 'endif',
        \ ]
endfunction

" 変更のあるバッファ名の一覧（無名は [無名バッファ] と表示）
function! s:modified_buffers() abort
  let l:names = []
  for l:buf in getbufinfo({'bufmodified': 1})
    if getbufvar(l:buf.bufnr, '&buftype') !=# ''
      continue
    endif
    let l:name = bufname(l:buf.bufnr)
    call add(l:names, empty(l:name) ? '[無名バッファ]' : l:name)
  endfor
  return l:names
endfunction

" 全バッファを保存する。無名バッファ（変更あり）があると保存できないため
" その場合は中止して 0 を返す。
function! s:save_all() abort
  for l:buf in getbufinfo({'bufmodified': 1})
    if getbufvar(l:buf.bufnr, '&buftype') !=# ''
      continue
    endif
    if empty(bufname(l:buf.bufnr))
      echohl ErrorMsg
      echomsg 'gvim-restart: 無名バッファは保存先が決められないため中止しました。'
            \ . '名前を付けて保存してから再実行してください'
      echohl None
      return 0
    endif
  endfor
  try
    wall
  catch
    echohl ErrorMsg
    echomsg 'gvim-restart: 保存に失敗しました: ' . v:exception
    echohl None
    return 0
  endtry
  return 1
endfunction

let &cpoptions = s:save_cpo
unlet s:save_cpo
