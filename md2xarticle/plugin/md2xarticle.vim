" md2xarticle.vim - Markdown buffer -> X Articles rich text (CF_HTML) clipboard
" Requires: Windows GVim (Vim 8+), Python 3.10+ (standard library only)
if exists('g:loaded_md2xarticle')
  finish
endif
let g:loaded_md2xarticle = 1

" Command name is configurable (set before the plugin loads, e.g. in vimrc):
"   let g:md2xarticle_command = 'XArticle'
" Default: Md2XArticle
"   :Md2XArticle        copy whole buffer (or range) as rich text.
"                       On a VOoM outline, copies the section under the
"                       cursor (sub-headings included) instead.
"   :Md2XArticle section
"                       copy the section containing the cursor
"                       (sub-headings included)
"   :Md2XArticle all    copy the whole buffer (body buffer from VOoM too)
"   :Md2XArticle!       same, and open the X Articles editor afterwards
let s:command = get(g:, 'md2xarticle_command', 'Md2XArticle')
if s:command !~# '^[A-Z][A-Za-z0-9]*$'
  echohl ErrorMsg
  echomsg '[md2xarticle] g:md2xarticle_command が不正です（英大文字で始まる英数字のみ）: ' . s:command
  echomsg '[md2xarticle] 既定の Md2XArticle を使います'
  echohl None
  let s:command = 'Md2XArticle'
endif
execute 'command! -range=% -bang -nargs=?'
      \ . ' -complete=customlist,md2xarticle#complete ' . s:command
      \ . ' call md2xarticle#copy(<line1>, <line2>, <bang>0, <q-args>)'

execute 'command! ' . s:command . 'Dump call md2xarticle#dump()'

nnoremap <silent> <Plug>(md2xarticle-copy) :call md2xarticle#copy(1, line('$'), 0)<CR>
xnoremap <silent> <Plug>(md2xarticle-copy) :call md2xarticle#copy(line("'<"), line("'>"), 0)<CR>
nnoremap <silent> <Plug>(md2xarticle-section) :call md2xarticle#copy(1, line('$'), 0, 'section')<CR>
