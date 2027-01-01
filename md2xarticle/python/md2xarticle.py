#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Markdown -> HTML (for X Articles rich-text paste) + Windows CF_HTML clipboard.

Standard library only. Python 3.10+.
"""
import argparse
import html
import re
import sys

# ---------------------------------------------------------------- inline ----

def _inline(text):
    """Convert inline Markdown to HTML. Code spans are protected first."""
    codes = []

    def stash_code(m):
        codes.append("<code>%s</code>" % html.escape(m.group(1)))
        return "\x00%d\x00" % (len(codes) - 1)

    text = re.sub(r"`([^`]+)`", stash_code, text)
    text = html.escape(text, quote=False)
    # images inline -> placeholder (X paste drops images)
    text = re.sub(
        r"!\[([^\]]*)\]\(([^)]+)\)",
        lambda m: "［画像: %s］" % (m.group(2).strip().split("/")[-1].split("\\")[-1]),
        text,
    )
    # links
    text = re.sub(
        r"\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)",
        r'<a href="\2">\1</a>',
        text,
    )
    # bold / italic / strikethrough
    text = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"__([^_]+)__", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<!\*)\*([^*\n]+)\*(?!\*)", r"<em>\1</em>", text)
    text = re.sub(r"(?<![\w])_([^_\n]+)_(?![\w])", r"<em>\1</em>", text)
    text = re.sub(r"~~([^~]+)~~", r"<s>\1</s>", text)
    # autolinks
    text = re.sub(r"&lt;(https?://[^&\s]+)&gt;", r'<a href="\1">\1</a>', text)
    for i, c in enumerate(codes):
        text = text.replace("\x00%d\x00" % i, c)
    return text


# ----------------------------------------------------------------- block ----

_HEADING = re.compile(r"^(#{1,6})\s+(.*?)\s*#*\s*$")
_UL = re.compile(r"^(\s*)[-*+]\s+(.*)$")
_OL = re.compile(r"^(\s*)\d+[.)]\s+(.*)$")
_QUOTE = re.compile(r"^>\s?(.*)$")
_HR = re.compile(r"^\s*([-*_])(\s*\1){2,}\s*$")
_FENCE = re.compile(r"^\s*```(\S*)\s*$")
_TABLE_SEP = re.compile(r"^\s*\|?[\s:|-]+\|?\s*$")


def _split_row(line):
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    return [c.strip() for c in line.split("|")]


def _is_table_start(lines, i):
    return (
        i + 1 < len(lines)
        and "|" in lines[i]
        and _TABLE_SEP.match(lines[i + 1])
        and "-" in lines[i + 1]
    )


def _render_list(items):
    """items: list of (indent, ordered, text). Simple nesting by indent."""
    out = []
    stack = []  # (indent, tag)
    for indent, ordered, text in items:
        tag = "ol" if ordered else "ul"
        while stack and indent < stack[-1][0]:
            out.append("</li></%s>" % stack.pop()[1])
        if not stack or indent > stack[-1][0]:
            out.append("<%s>" % tag)
            stack.append((indent, tag))
        elif stack[-1][1] != tag:
            out.append("</li></%s><%s>" % (stack.pop()[1], tag))
            stack.append((indent, tag))
        else:
            out.append("</li>")
        out.append("<li>%s" % _inline(text))
    while stack:
        out.append("</li></%s>" % stack.pop()[1])
    return "".join(out)


_PREVIEW_CLASS = ("text-brand my-6 flex w-full items-center justify-center "
                  "rounded-sm border border-current/15 px-4 py-6 no-underline "
                  "hover:bg-current/5 hover:underline")
_STANDALONE_LINK = re.compile(
    r'^(?:<(https?://[^>\s]+)>|(https?://\S+)|\[([^\]]+)\]\((https?://[^)\s]+)(?:\s+"[^"]*")?\))$')


def _link_preview_html(url):
    """X Articles link-preview block (Lexical decorator), as measured in
    the editor DOM on 2027-01-01. Paste acceptance is unverified."""
    u = html.escape(url, quote=True)
    return ('<div data-lexical-decorator="true" contenteditable="false"><div>'
            '<a class="%s" href="%s" rel="noopener noreferrer" '
            'target="_blank" data-input-modality="pointer">%s</a>'
            '</div></div>' % (_PREVIEW_CLASS, u, html.escape(url)))


def _standalone_link_url(text):
    """URL when the whole line is just a link whose visible text is the
    URL itself (bare URL, <autolink>, or [url](url)); else None."""
    m = _STANDALONE_LINK.match(text.strip())
    if not m:
        return None
    if m.group(1) or m.group(2):
        return m.group(1) or m.group(2)
    return m.group(4) if m.group(3).strip() == m.group(4) else None


def markdown_to_html(md, line_break='paragraph', link_preview=True):
    """Return (title, body_html). Title is always empty: the first '#'
    heading stays at the top of the body as an <h2> (X Articles has
    only two heading levels), so the user can cut/paste it into the
    title field in the X editor."""
    lines = md.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    title = ""
    out = []
    i = 0
    n = len(lines)
    seen_content = False
    while i < n:
        line = lines[i]
        if not line.strip():
            i += 1
            continue
        # fenced code
        m = _FENCE.match(line)
        if m:
            buf = []
            i += 1
            while i < n and not _FENCE.match(lines[i]):
                buf.append(lines[i])
                i += 1
            i += 1  # closing fence
            out.append("<pre><code>%s</code></pre>" % html.escape("\n".join(buf)))
            seen_content = True
            continue
        # heading
        m = _HEADING.match(line)
        if m:
            level = len(m.group(1))
            text = m.group(2).strip()
            if level <= 2:
                out.append("<h2>%s</h2>" % _inline(text))
            else:
                # ### and deeper -> Subheading level (h3)
                out.append("<h3>%s</h3>" % _inline(text))
            seen_content = True
            i += 1
            continue
        # horizontal rule -> placeholder (X ignores <hr> on paste)
        if _HR.match(line):
            out.append("<p>［区切り線］</p>")
            seen_content = True
            i += 1
            continue
        # table
        if _is_table_start(lines, i):
            header = _split_row(lines[i])
            i += 2
            rows = []
            while i < n and lines[i].strip() and "|" in lines[i]:
                rows.append(_split_row(lines[i]))
                i += 1
            t = ["<table><thead><tr>"]
            t += ["<th>%s</th>" % _inline(c) for c in header]
            t.append("</tr></thead><tbody>")
            for row in rows:
                t.append("<tr>")
                t += ["<td>%s</td>" % _inline(c) for c in row]
                t.append("</tr>")
            t.append("</tbody></table>")
            out.append("".join(t))
            seen_content = True
            continue
        # blockquote
        if _QUOTE.match(line):
            buf = []
            while i < n and _QUOTE.match(lines[i]):
                buf.append(_QUOTE.match(lines[i]).group(1))
                i += 1
            inner_title, inner = markdown_to_html("\n".join(buf), line_break, link_preview)
            out.append("<blockquote>%s</blockquote>" % inner)
            seen_content = True
            continue
        # list
        if _UL.match(line) or _OL.match(line):
            items = []
            while i < n:
                mu, mo = _UL.match(lines[i]), _OL.match(lines[i])
                if mu:
                    items.append((len(mu.group(1).expandtabs(2)), False, mu.group(2)))
                elif mo:
                    items.append((len(mo.group(1).expandtabs(2)), True, mo.group(2)))
                elif lines[i].strip() and items and lines[i][:1] in " \t":
                    ind, ordered, text = items[-1]
                    items[-1] = (ind, ordered, text + " " + lines[i].strip())
                else:
                    break
                i += 1
            out.append(_render_list(items))
            seen_content = True
            continue
        # paragraph (collect until blank line or block start)
        buf = [line.strip()]
        i += 1
        while i < n and lines[i].strip():
            nxt = lines[i]
            if (
                _HEADING.match(nxt)
                or _FENCE.match(nxt)
                or _QUOTE.match(nxt)
                or _UL.match(nxt)
                or _OL.match(nxt)
                or _HR.match(nxt)
                or _is_table_start(lines, i)
            ):
                break
            buf.append(nxt.strip())
            i += 1
        if line_break == 'br' and not (
                link_preview and len(buf) == 1 and _standalone_link_url(buf[0])):
            # Single newlines stay <br> (Shift+Enter style, no spacing).
            out.append("<p>%s</p>" % "<br>".join(_inline(b) for b in buf))
        else:
            # Default 'paragraph': each line becomes its own <p>, matching
            # the X Articles editor where Enter creates a spaced paragraph.
            # A line that is only a URL becomes a link-preview block.
            for b in buf:
                url = _standalone_link_url(b) if link_preview else None
                if url:
                    out.append(_link_preview_html(url))
                else:
                    out.append("<p>%s</p>" % _inline(b))
        seen_content = True
    return title, "\n".join(out)


# -------------------------------------------------------------- CF_HTML -----

def build_cf_html(fragment_html):
    """Build a Windows CF_HTML payload (bytes) with correct byte offsets."""
    header_template = (
        "Version:0.9\r\n"
        "StartHTML:%010d\r\n"
        "EndHTML:%010d\r\n"
        "StartFragment:%010d\r\n"
        "EndFragment:%010d\r\n"
    )
    prefix = "<html><body>\r\n<!--StartFragment-->"
    suffix = "<!--EndFragment-->\r\n</body></html>"
    header_len = len((header_template % (0, 0, 0, 0)).encode("utf-8"))
    start_html = header_len
    start_fragment = start_html + len(prefix.encode("utf-8"))
    frag = fragment_html.encode("utf-8")
    end_fragment = start_fragment + len(frag)
    end_html = end_fragment + len(suffix.encode("utf-8"))
    header = header_template % (start_html, end_html, start_fragment, end_fragment)
    return header.encode("utf-8") + prefix.encode("utf-8") + frag + suffix.encode("utf-8")


def copy_to_clipboard_cf_html(fragment_html, plain_text):
    """Put CF_HTML + CF_UNICODETEXT on the Windows clipboard via ctypes."""
    import ctypes
    from ctypes import wintypes

    # use_last_error so ctypes.get_last_error() reflects the failing call.
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

    # Explicit prototypes are REQUIRED on 64-bit Python: without them ctypes
    # assumes int (32-bit) return values, truncating HGLOBAL/LPVOID pointers.
    # The truncated handle then makes GlobalLock fail (the reported bug).
    HGLOBAL = ctypes.c_void_p  # wintypes has no HGLOBAL alias
    user32.RegisterClipboardFormatW.argtypes = [wintypes.LPCWSTR]
    user32.RegisterClipboardFormatW.restype = wintypes.UINT
    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.EmptyClipboard.argtypes = []
    user32.EmptyClipboard.restype = wintypes.BOOL
    user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
    user32.SetClipboardData.restype = wintypes.HANDLE
    user32.CloseClipboard.argtypes = []
    user32.CloseClipboard.restype = wintypes.BOOL
    kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
    kernel32.GlobalAlloc.restype = HGLOBAL
    kernel32.GlobalLock.argtypes = [HGLOBAL]
    kernel32.GlobalLock.restype = wintypes.LPVOID
    kernel32.GlobalUnlock.argtypes = [HGLOBAL]
    kernel32.GlobalUnlock.restype = wintypes.BOOL
    kernel32.GlobalFree.argtypes = [HGLOBAL]
    kernel32.GlobalFree.restype = HGLOBAL

    CF_UNICODETEXT = 13
    GMEM_MOVEABLE = 0x0002  # required for clipboard memory

    def fail(what):
        code = ctypes.get_last_error()
        raise OSError("%s failed (GetLastError=%d: %s)"
                      % (what, code, ctypes.FormatError(code).strip()))

    cf_html_format = user32.RegisterClipboardFormatW("HTML Format")
    if not cf_html_format:
        fail("RegisterClipboardFormatW")

    def alloc(data_bytes):
        handle = kernel32.GlobalAlloc(GMEM_MOVEABLE, max(1, len(data_bytes)))
        if not handle:
            fail("GlobalAlloc")
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            code = ctypes.get_last_error()
            kernel32.GlobalFree(handle)
            raise OSError("GlobalLock failed (GetLastError=%d: %s)"
                          % (code, ctypes.FormatError(code).strip()))
        ctypes.memmove(ptr, data_bytes, len(data_bytes))
        kernel32.GlobalUnlock(handle)
        return handle

    html_handle = alloc(build_cf_html(fragment_html) + b"\x00")
    text_handle = alloc(plain_text.encode("utf-16-le") + b"\x00\x00")

    if not user32.OpenClipboard(None):
        code = ctypes.get_last_error()
        kernel32.GlobalFree(html_handle)
        kernel32.GlobalFree(text_handle)
        raise OSError("OpenClipboard failed (GetLastError=%d: %s; "
                      "another app may hold the clipboard)"
                      % (code, ctypes.FormatError(code).strip()))
    try:
        if not user32.EmptyClipboard():
            fail("EmptyClipboard")
        if not user32.SetClipboardData(cf_html_format, html_handle):
            fail("SetClipboardData(CF_HTML)")
        html_handle = None  # owned by the system now; do not GlobalFree
        if not user32.SetClipboardData(CF_UNICODETEXT, text_handle):
            fail("SetClipboardData(CF_UNICODETEXT)")
        text_handle = None  # owned by the system now; do not GlobalFree
    finally:
        user32.CloseClipboard()
        if html_handle:
            kernel32.GlobalFree(html_handle)
        if text_handle:
            kernel32.GlobalFree(text_handle)



def dump_clipboard_html():
    """Read CF_HTML from the Windows clipboard; return fragment HTML."""
    import ctypes
    from ctypes import wintypes
    user32 = ctypes.WinDLL("user32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    user32.RegisterClipboardFormatW.argtypes = [wintypes.LPCWSTR]
    user32.RegisterClipboardFormatW.restype = wintypes.UINT
    user32.OpenClipboard.argtypes = [wintypes.HWND]
    user32.OpenClipboard.restype = wintypes.BOOL
    user32.GetClipboardData.argtypes = [wintypes.UINT]
    user32.GetClipboardData.restype = wintypes.HANDLE
    user32.CloseClipboard.argtypes = []
    user32.CloseClipboard.restype = wintypes.BOOL
    kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalLock.restype = wintypes.LPVOID
    kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalUnlock.restype = wintypes.BOOL
    kernel32.GlobalSize.argtypes = [ctypes.c_void_p]
    kernel32.GlobalSize.restype = ctypes.c_size_t
    user32.EnumClipboardFormats.argtypes = [wintypes.UINT]
    user32.EnumClipboardFormats.restype = wintypes.UINT
    user32.GetClipboardFormatNameW.argtypes = [wintypes.UINT,
                                               wintypes.LPWSTR,
                                               ctypes.c_int]
    user32.GetClipboardFormatNameW.restype = ctypes.c_int
    fmt = user32.RegisterClipboardFormatW("HTML Format")
    if not user32.OpenClipboard(None):
        raise OSError("OpenClipboard failed (GetLastError=%d)"
                      % ctypes.get_last_error())
    try:
        handle = user32.GetClipboardData(fmt)
        if not handle:
            names = []
            f = 0
            while True:
                f = user32.EnumClipboardFormats(f)
                if not f:
                    break
                buf = ctypes.create_unicode_buffer(256)
                if user32.GetClipboardFormatNameW(f, buf, 256):
                    names.append(buf.value)
                else:
                    names.append("format-%d" % f)
            raise OSError("clipboard has no HTML Format data; "
                          "available formats: %s"
                          % (", ".join(names) or "(none)"))
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            raise OSError("GlobalLock failed (GetLastError=%d)"
                          % ctypes.get_last_error())
        try:
            raw = ctypes.string_at(ptr, kernel32.GlobalSize(handle))
        finally:
            kernel32.GlobalUnlock(handle)
    finally:
        user32.CloseClipboard()
    text = raw.split(b"\x00")[0].decode("utf-8", "replace")
    m = re.search(r"<!--StartFragment-->(.*)<!--EndFragment-->",
                  text, re.S)
    return m.group(1) if m else text


# ------------------------------------------------------------- section ----

def _headings(lines):
    """Return [(index0, level, text)] for ATX headings outside fenced code."""
    out = []
    in_fence = False
    for i, line in enumerate(lines):
        if _FENCE.match(line):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        m = _HEADING.match(line)
        if m:
            out.append((i, len(m.group(1)), m.group(2).strip()))
    return out


def section_range(lines, start_index):
    """(start, end_exclusive) of the section whose heading is at start_index.

    Includes sub-headings; ends just before the next heading whose level is
    <= the start heading's level (or at EOF).
    """
    level = None
    for idx, lv, _text in _headings(lines):
        if idx == start_index:
            level = lv
        elif idx > start_index and level is not None and lv <= level:
            return start_index, idx
    if level is None:
        raise ValueError("no heading at line %d" % (start_index + 1))
    return start_index, len(lines)


def extract_section(md, heading_text=None, heading_level=0, occurrence=1,
                    at_line=0):
    """Slice md to one heading section (sub-headings included).

    Either heading_text (+ optional level, 1-based occurrence among headings
    with the same text/level) or at_line (1-based line inside the section;
    the nearest heading at or above it starts the section) identifies it.
    Raises ValueError when not found.
    """
    lines = md.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    heads = _headings(lines)
    if at_line:
        start = None
        for idx, _lv, _text in heads:
            if idx + 1 <= at_line:
                start = idx
            else:
                break
        if start is None:
            raise ValueError("no heading at or above line %d" % at_line)
    else:
        want = (heading_text or "").strip()
        cands = [(idx, lv) for idx, lv, text in heads
                 if text == want and (not heading_level or lv == heading_level)]
        if not cands:
            # VOoM outline text may differ in inline markup; retry ignoring it
            plain = re.sub(r"[*_`]", "", want)
            cands = [(idx, lv) for idx, lv, text in heads
                     if re.sub(r"[*_`]", "", text) == plain
                     and (not heading_level or lv == heading_level)]
        if not cands:
            raise ValueError("heading not found: %s" % want)
        if occurrence < 1 or occurrence > len(cands):
            raise ValueError(
                "heading occurrence %d out of range (%d found): %s"
                % (occurrence, len(cands), want))
        start = cands[occurrence - 1][0]
    lo, hi = section_range(lines, start)
    return "\n".join(lines[lo:hi])


# ------------------------------------------------------------------- main ---

def main(argv=None):
    ap = argparse.ArgumentParser(description="Markdown -> X Articles rich text clipboard")
    ap.add_argument("--input", help="Markdown file (default: stdin)")
    ap.add_argument("--html-only", action="store_true",
                    help="print body HTML to stdout instead of copying")
    ap.add_argument("--title-out", help="write extracted title to this file (UTF-8)")
    ap.add_argument("--section-text",
                    help="convert only the section with this heading text "
                         "(sub-headings included)")
    ap.add_argument("--section-text-file",
                    help="read --section-text from this UTF-8 file "
                         "(avoids shell encoding issues)")
    ap.add_argument("--section-level", type=int, default=0,
                    help="heading level for --section-text (0 = any)")
    ap.add_argument("--section-occurrence", type=int, default=1,
                    help="which match of --section-text (1-based)")
    ap.add_argument("--dump-clipboard", action="store_true",
                    help="print the CF_HTML fragment currently on the "
                         "clipboard (for inspecting what X editor copy "
                         "produces)")
    ap.add_argument("--no-link-preview", action="store_true",
                    help="keep standalone URL lines as plain text links "
                         "instead of X link-preview blocks")
    ap.add_argument("--line-break", choices=["paragraph", "br"],
                    default="paragraph",
                    help="single newline handling: paragraph (default, "
                         "spaced like X editor Enter) or br (Shift+Enter)")
    ap.add_argument("--section-at-line", type=int, default=0,
                    help="convert the section containing this 1-based line")
    args = ap.parse_args(argv)

    if args.dump_clipboard:
        if sys.platform != "win32":
            sys.stderr.write("error: clipboard dump is Windows-only\n")
            return 2
        try:
            sys.stdout.write(dump_clipboard_html() + "\n")
        except OSError as e:
            sys.stderr.write("error: %s\n" % e)
            return 1
        return 0

    if args.input:
        with open(args.input, "r", encoding="utf-8") as f:
            md = f.read()
    else:
        md = sys.stdin.read()

    if args.section_text_file:
        with open(args.section_text_file, "r", encoding="utf-8") as f:
            args.section_text = f.read().strip()
    if args.section_text is not None or args.section_at_line:
        try:
            md = extract_section(md, heading_text=args.section_text,
                                 heading_level=args.section_level,
                                 occurrence=args.section_occurrence,
                                 at_line=args.section_at_line)
        except ValueError as e:
            sys.stderr.write("error: %s\n" % e)
            return 3
    title, body_html = markdown_to_html(md, args.line_break,
                                        not args.no_link_preview)

    if args.title_out:
        with open(args.title_out, "w", encoding="utf-8") as f:
            f.write(title)

    if args.html_only:
        sys.stdout.write(body_html + "\n")
        return 0

    if sys.platform != "win32":
        sys.stderr.write("error: clipboard copy is Windows-only; use --html-only here\n")
        return 2
    try:
        copy_to_clipboard_cf_html(body_html, md)
    except OSError as e:
        sys.stderr.write("error: %s\n" % e)
        return 1
    sys.stdout.write("OK\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
