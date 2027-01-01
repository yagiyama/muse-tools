" autoload/md2xarticle.vim
let s:save_cpo = &cpo
set cpo&vim

" python/md2xarticle.py sits next to plugin/ and autoload/
let s:script = expand('<sfile>:p:h:h') . '\python\md2xarticle.py'
if !filereadable(s:script)
  let s:script = expand('<sfile>:p:h:h') . '/python/md2xarticle.py'
endif

function! s:error(msg) abort
  echohl ErrorMsg
  echomsg '[md2xarticle] ' . a:msg
  echohl None
endfunction

" --- VOoM outline detection ---------------------------------------------
" Primary check is the value measured on the user's machine:
" filetype=voomtree (buftype=nofile). The remaining checks mirror
" gvim-restart as fallbacks for other VOoM versions: filetype/syntax
" 'voom', or a special buffer whose name contains 'voom', or a special
" buffer with voom* buffer variables.
function! s:is_voom_outline(buf) abort
  if getbufvar(a:buf, '&filetype') ==# 'voomtree'
    return 1
  endif
  if getbufvar(a:buf, '&filetype') ==# 'voom'
        \ || getbufvar(a:buf, '&syntax') ==# 'voom'
    return 1
  endif
  if empty(getbufvar(a:buf, '&buftype'))
    return 0
  endif
  if bufname(a:buf) =~? 'voom'
    return 1
  endif
  for l:name in keys(getbufvar(a:buf, ''))
    if l:name =~? '^voom'
      return 1
    endif
  endfor
  return 0
endfunction

" Parse one VOoM outline line into [level, heading_text].
" Expected shape: optional indent, "|<level>.", then the heading text
" (e.g. " |2. Section"). Falls back to stripping leading markers.
function! s:parse_outline_line(line) abort
  let l:m = matchlist(a:line, '^\s*|\(\d\+\)\.\s*\(.*\)$')
  if !empty(l:m)
    return [str2nr(l:m[1]), substitute(l:m[2], '\s\+$', '', '')]
  endif
  let l:text = substitute(a:line, '^\s*[|#=\-+* ]\+', '', '')
  let l:text = substitute(l:text, '\s\+$', '', '')
  return [0, l:text]
endfunction

" Find the body buffer for an outline in the current tab: a normal buffer
" (empty buftype, not the outline). Prefer one whose headings contain the
" target heading; otherwise the first normal buffer.
function! s:find_body_buf(outline_buf, heading_text, level) abort
  let l:candidates = []
  for l:win in range(1, winnr('$'))
    let l:buf = winbufnr(l:win)
    if l:buf == a:outline_buf || s:is_voom_outline(l:buf)
      continue
    endif
    if !empty(getbufvar(l:buf, '&buftype'))
      continue
    endif
    if index(l:candidates, l:buf) < 0
      call add(l:candidates, l:buf)
    endif
  endfor
  if empty(l:candidates)
    return -1
  endif
  if len(l:candidates) == 1
    return l:candidates[0]
  endif
  for l:buf in l:candidates
    for l:line in getbufline(l:buf, 1, '$')
      let l:m = matchlist(l:line, '^\(#\{1,6}\)\s\+\(.\{-}\)\s*#*\s*$')
      if !empty(l:m) && l:m[2] ==# a:heading_text
            \ && (a:level == 0 || len(l:m[1]) == a:level)
        return l:buf
      endif
    endfor
  endfor
  return l:candidates[0]
endfunction

" --- conversion runner ----------------------------------------------------
" a:lines: Markdown lines to feed the converter.
" a:extra: extra CLI args (already shellescaped pieces are NOT expected;
"          pass raw values, they are escaped here).
" a:label: description for the success message ('' = plain).
function! s:run(lines, extra, bang, label) abort
  let l:python = get(g:, 'md2xarticle_python', 'python')
  if !executable(l:python)
    call s:error('Python が見つかりません: ' . l:python)
    call s:error('Python 3.10+ を入れるか、g:md2xarticle_python に python.exe のフルパスを設定してください')
    return
  endif
  if !filereadable(s:script)
    call s:error('変換スクリプトが見つかりません: ' . s:script)
    return
  endif

  let l:tmp_in = tempname() . '.md'
  call writefile(a:lines, l:tmp_in)

  let l:line_break = get(g:, 'md2xarticle_line_break', 'paragraph')
  if l:line_break !=# 'paragraph' && l:line_break !=# 'br'
    call s:error('g:md2xarticle_line_break は paragraph か br です: ' . l:line_break)
    call delete(l:tmp_in)
    return
  endif
  let l:cmd = shellescape(l:python) . ' ' . shellescape(s:script)
        \ . ' --input ' . shellescape(l:tmp_in)
        \ . ' --line-break ' . shellescape(l:line_break)
  if !get(g:, 'md2xarticle_link_preview', 1)
    let l:cmd .= ' --no-link-preview'
  endif
  for l:arg in a:extra
    let l:cmd .= ' ' . shellescape(l:arg)
  endfor
  let l:out = system(l:cmd)
  let l:err = v:shell_error

  call delete(l:tmp_in)

  if l:err != 0
    call s:error('変換に失敗しました: ' . substitute(l:out, '\n\+$', '', ''))
    return
  endif

  let l:prefix = empty(a:label) ? '' : a:label . 'を'
  echomsg '[md2xarticle] ' . l:prefix . 'コピーしました（タイトルは本文先頭。Xエディタでタイトル欄へ移してください）'

  if a:bang || get(g:, 'md2xarticle_open_browser', 0)
    call system('start "" "https://x.com/compose/articles"')
  endif
endfunction

" Section conversion from a VOoM outline buffer (cursor on a heading).
function! s:copy_voom_section(bang) abort
  let l:outline_buf = bufnr('%')
  let [l:level, l:text] = s:parse_outline_line(getline('.'))
  if empty(l:text)
    call s:error('アウトライン行から見出しを読み取れませんでした')
    return
  endif
  " Occurrence: how many outline lines up to the cursor carry the same
  " heading (same text, same level when known). Disambiguates duplicates.
  let l:occurrence = 0
  for l:lnum in range(1, line('.'))
    let [l:lv, l:tx] = s:parse_outline_line(getline(l:lnum))
    if l:tx ==# l:text && (l:level == 0 || l:lv == 0 || l:lv == l:level)
      let l:occurrence += 1
    endif
  endfor
  if l:occurrence < 1
    let l:occurrence = 1
  endif

  let l:body = s:find_body_buf(l:outline_buf, l:text, l:level)
  if l:body < 0
    call s:error('本体バッファが見つかりません（同じタブに原稿を開いてください）')
    return
  endif

  " Pass the heading via a temp file to avoid shell encoding issues.
  let l:tmp_heading = tempname() . '.txt'
  let l:heading = &encoding ==# 'utf-8' ? l:text
        \ : iconv(l:text, &encoding, 'utf-8')
  call writefile([l:heading], l:tmp_heading)
  let l:extra = ['--section-text-file', l:tmp_heading,
        \ '--section-level', string(l:level),
        \ '--section-occurrence', string(l:occurrence)]
  call s:run(getbufline(l:body, 1, '$'), l:extra, a:bang,
        \ '「' . l:text . '」の節（配下含む）')
  call delete(l:tmp_heading)
endfunction

" Whole body buffer from a VOoM outline (explicit 'all').
function! s:copy_voom_all(bang) abort
  let l:body = s:find_body_buf(bufnr('%'), '', 0)
  if l:body < 0
    call s:error('本体バッファが見つかりません（同じタブに原稿を開いてください）')
    return
  endif
  call s:run(getbufline(l:body, 1, '$'), [], a:bang, '本体全体')
endfunction

" md2xarticle#copy(line1, line2, bang [, arg])
"   arg ''        : VOoM outline -> section under cursor (if
"                   g:md2xarticle_voom_auto, default 1); otherwise the
"                   given range (whole buffer by default / selection).
"   arg 'section' : section containing the cursor (body buffer), or the
"                   section under the cursor (VOoM outline).
"   arg 'all'     : whole buffer (body buffer even from VOoM outline).
function! md2xarticle#copy(line1, line2, bang, ...) abort
  let l:arg = a:0 > 0 ? a:1 : ''
  if l:arg !~# '^\%(section\|all\)\?$'
    call s:error('引数は section / all のどちらかです: ' . l:arg)
    return
  endif

  if s:is_voom_outline(bufnr('%'))
    if l:arg ==# 'all'
      call s:copy_voom_all(a:bang)
    elseif l:arg ==# 'section' || get(g:, 'md2xarticle_voom_auto', 1)
      call s:copy_voom_section(a:bang)
    else
      call s:error('VOoMアウトライン上では節単位の変換になります（全体は all 引数）。'
            \ . '自動判定を切る場合は g:md2xarticle_voom_auto = 0')
    endif
    return
  endif

  if l:arg ==# 'section'
    call s:run(getline(1, '$'),
          \ ['--section-at-line', string(line('.'))], a:bang,
          \ 'カーソル位置の節（配下含む）')
  elseif l:arg ==# 'all'
    call s:run(getline(1, '$'), [], a:bang, '')
  else
    call s:run(getline(a:line1, a:line2), [], a:bang, '')
  endif
endfunction

function! md2xarticle#complete(arglead, cmdline, cursorpos) abort
  return filter(['section', 'all'], 'v:val =~# "^" . a:arglead')
endfunction

let &cpo = s:save_cpo
unlet s:save_cpo

" Dump the clipboard's HTML fragment into a scratch buffer.
" Use: copy a link preview in the X editor, then :Md2XArticleDump
" to see exactly what HTML the editor puts on the clipboard.
function! md2xarticle#dump() abort
  let l:python = get(g:, 'md2xarticle_python', 'python')
  if !executable(l:python) || !filereadable(s:script)
    call s:error('Python か変換スクリプトが見つかりません')
    return
  endif
  let l:out = system(shellescape(l:python) . ' ' . shellescape(s:script)
        \ . ' --dump-clipboard')
  if v:shell_error != 0
    call s:error('ダンプに失敗しました: ' . substitute(l:out, '\n\+$', '', ''))
    return
  endif
  new
  setlocal buftype=nofile bufhidden=wipe noswapfile filetype=html
  call setline(1, split(l:out, '\n'))
endfunction
