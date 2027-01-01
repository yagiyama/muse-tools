# Native Messaging Host: ブラウザ再起動（:restart）＋ IME制御
# Chrome/Edgeから呼ばれ、ブラウザプロセスを終了して
# --restore-last-session 付きで再起動する。セッション復元が前提。
# IME制御: コマンドラインモードでIMEをOFFにし、抜けたら元の状態へ戻す
# （vimperatorrc の g:ex_ime_mode="inactive" 相当）。
# 方式: フォアグラウンドウィンドウ（のフォーカスウィンドウ）から
# ImmGetDefaultIMEWnd でIMEウィンドウを取り、WM_IME_CONTROL の
# IMC_GETOPENSTATUS / IMC_SETOPENSTATUS で状態取得・設定する。
# ChromeはTSF経由でIMEを扱うため、この方式が効くかは実機検証前提。
# 効かない場合の任意フォールバックとして、無変換キー（IME OFF）/
# 変換キー（IME ON）の SendInput 送信も用意する（既定OFF、設定で有効化）。
# 半角/全角キーはトグルで現在状態が分からないと逆転するため使わない。
import json
import os
import struct
import subprocess
import sys
import time


def read_message():
    raw = sys.stdin.buffer.read(4)
    if len(raw) < 4:
        return None
    length = struct.unpack('<I', raw)[0]
    data = sys.stdin.buffer.read(length)
    return json.loads(data.decode('utf-8'))


def send_message(obj):
    data = json.dumps(obj).encode('utf-8')
    sys.stdout.buffer.write(struct.pack('<I', len(data)))
    sys.stdout.buffer.write(data)
    sys.stdout.buffer.flush()


def browser_exe():
    # ホストを起動したブラウザ（親プロセス）の実行ファイルを取得する。
    # chrome.exe / msedge.exe の両方が動いている環境で、実行中プロセスの
    # 先頭を取ると別のブラウザを再起動してしまうため、親を辿る。
    ps = (
        f"$p = Get-CimInstance Win32_Process -Filter 'ProcessId={os.getpid()}'; "
        "for ($i = 0; $i -lt 6 -and $p; $i++) { "
        "$p = Get-CimInstance Win32_Process -Filter \"ProcessId=$($p.ParentProcessId)\"; "
        "if ($p -and ($p.Name -eq 'chrome.exe' -or $p.Name -eq 'msedge.exe')) "
        "{ $p.ExecutablePath; break } }"
    )
    out = subprocess.run(['powershell', '-NoProfile', '-Command', ps],
                         capture_output=True, text=True, timeout=15)
    path = out.stdout.strip()
    if path:
        return path
    # 親を辿れなければ従来方式（実行中プロセスの先頭）に落とす
    ps = ("Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" "
          "| Select-Object -First 1 -ExpandProperty ExecutablePath")
    out = subprocess.run(['powershell', '-NoProfile', '-Command', ps],
                         capture_output=True, text=True, timeout=15)
    path = out.stdout.strip()
    return path or None


def restart():
    exe = browser_exe()
    if not exe:
        return {'ok': False, 'error': 'browser exe not found'}
    name = 'msedge.exe' if 'msedge' in exe.lower() else 'chrome.exe'
    proc = name[:-4]
    # 応答を返してから終了させるため、別プロセスで遅延実行する。
    # 強制終了 (Stop-Process -Force) だと「正常に終了しなかった」と
    # 復元確認が出るため、まず全ウィンドウに閉じる要求 (CloseMainWindow)
    # を送って正常終了を待つ。一定時間で終わらなければ強制終了に落とす。
    script = (
        "Start-Sleep -Milliseconds 800; "
        f"Get-Process {proc} -ErrorAction SilentlyContinue | "
        "Where-Object { $_.MainWindowHandle -ne 0 } | "
        "ForEach-Object { [void]$_.CloseMainWindow() }; "
        "$deadline = (Get-Date).AddSeconds(10); "
        f"while ((Get-Process {proc} -ErrorAction SilentlyContinue) -and "
        "(Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 300 }; "
        f"if (Get-Process {proc} -ErrorAction SilentlyContinue) {{ "
        f"Stop-Process -Name {proc} -Force -ErrorAction SilentlyContinue; "
        "Start-Sleep -Milliseconds 800 }; "
        f"Start-Process '{exe}' -ArgumentList '--restore-last-session'"
    )
    subprocess.Popen(['powershell', '-NoProfile', '-WindowStyle', 'Hidden', '-Command', script],
                     creationflags=0x08000000)  # CREATE_NO_WINDOW
    return {'ok': True}


# --- IME制御（Windows専用。非Windowsでは ok:False を返す） ---
WM_IME_CONTROL = 0x0283
IMC_GETOPENSTATUS = 0x0005
IMC_SETOPENSTATUS = 0x0006
VK_CONVERT = 0x1C     # 変換キー: MS IME等でIME ON
VK_NONCONVERT = 0x1D  # 無変換キー: MS IME等でIME OFF
KEYEVENTF_KEYUP = 0x0002


def _ime_wnd():
    """フォーカス中ウィンドウの既定IMEウィンドウを返す。取れなければ None。"""
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.windll.user32
    imm32 = ctypes.windll.imm32
    fg = user32.GetForegroundWindow()
    if not fg:
        return None

    class GUITHREADINFO(ctypes.Structure):
        _fields_ = [
            ('cbSize', wintypes.DWORD),
            ('flags', wintypes.DWORD),
            ('hwndActive', wintypes.HWND),
            ('hwndFocus', wintypes.HWND),
            ('hwndCapture', wintypes.HWND),
            ('hwndMenuOwner', wintypes.HWND),
            ('hwndMoveSize', wintypes.HWND),
            ('hwndCaret', wintypes.HWND),
            ('rcCaret', wintypes.RECT),
        ]

    target = fg
    tid = user32.GetWindowThreadProcessId(fg, None)
    info = GUITHREADINFO()
    info.cbSize = ctypes.sizeof(GUITHREADINFO)
    if tid and user32.GetGUIThreadInfo(tid, ctypes.byref(info)) and info.hwndFocus:
        target = info.hwndFocus
    ime_wnd = imm32.ImmGetDefaultIMEWnd(target)
    if not ime_wnd and target != fg:
        ime_wnd = imm32.ImmGetDefaultIMEWnd(fg)
    return ime_wnd or None


def _ime_get_open():
    """IMEの開閉状態 True/False。取得できなければ None。"""
    import ctypes

    ime_wnd = _ime_wnd()
    if not ime_wnd:
        return None
    # SendMessageTimeout で固まらないようにする（SMTO_ABORTIFHUNG=0x0002）
    result = ctypes.c_size_t(0)
    ok = ctypes.windll.user32.SendMessageTimeoutW(
        ime_wnd, WM_IME_CONTROL, IMC_GETOPENSTATUS, 0,
        0x0002, 500, ctypes.byref(result))
    if not ok:
        return None
    return bool(result.value)


def _ime_set_open(on):
    import ctypes

    ime_wnd = _ime_wnd()
    if not ime_wnd:
        return False
    result = ctypes.c_size_t(0)
    ok = ctypes.windll.user32.SendMessageTimeoutW(
        ime_wnd, WM_IME_CONTROL, IMC_SETOPENSTATUS, 1 if on else 0,
        0x0002, 500, ctypes.byref(result))
    return bool(ok)


def _send_vk(vk):
    """仮想キーを押して離す（フォールバック用）。"""
    import ctypes
    from ctypes import wintypes

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [
            ('wVk', wintypes.WORD),
            ('wScan', wintypes.WORD),
            ('dwFlags', wintypes.DWORD),
            ('time', wintypes.DWORD),
            ('dwExtraInfo', ctypes.c_size_t),
        ]

    class INPUT(ctypes.Structure):
        class _U(ctypes.Union):
            _fields_ = [('ki', KEYBDINPUT)]
        _anonymous_ = ('u',)
        _fields_ = [('type', wintypes.DWORD), ('u', _U)]

    user32 = ctypes.windll.user32
    for flags in (0, KEYEVENTF_KEYUP):
        inp = INPUT()
        inp.type = 1  # INPUT_KEYBOARD
        inp.ki = KEYBDINPUT(vk, 0, flags, 0, 0)
        if user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT)) != 1:
            return False
    return True


def ime_set(on, fallback_key=False):
    """IMEを指定状態にする。戻り値に変更前/後の状態と方式を含める。

    previous が None の場合は状態取得に失敗している（復元判断に使えない）。
    verified は設定後に状態取得で一致を確認できたかどうか。
    """
    if sys.platform != 'win32':
        return {'ok': False, 'error': 'IME control is Windows only'}
    previous = _ime_get_open()
    method = 'ime-control'
    sent = _ime_set_open(on)
    current = _ime_get_open()
    verified = current is not None and current == on
    if not verified and fallback_key:
        # 無変換/変換キーはトグルではない（MS IMEの既定割り当て前提）。
        # ただしユーザーがキー割り当てを変更していると意図しない動作になる。
        if _send_vk(VK_CONVERT if on else VK_NONCONVERT):
            method = 'sendinput-key'
            time.sleep(0.05)
            current = _ime_get_open()
            verified = current is not None and current == on
    return {
        'ok': bool(sent or method == 'sendinput-key'),
        'previous': previous,
        'current': current,
        'method': method,
        'verified': verified,
    }


def handle(msg):
    action = msg.get('action') if isinstance(msg, dict) else None
    if action == 'restart':
        return restart()
    if action == 'ime-off':
        return ime_set(False, bool(msg.get('fallbackKey')))
    if action == 'ime-on':
        return ime_set(True, bool(msg.get('fallbackKey')))
    if action == 'ime-set':
        return ime_set(bool(msg.get('on')), bool(msg.get('fallbackKey')))
    if action == 'ime-get':
        if sys.platform != 'win32':
            return {'ok': False, 'error': 'IME control is Windows only'}
        current = _ime_get_open()
        return {'ok': current is not None, 'current': current}
    return {'ok': False, 'error': 'unknown action'}


def main():
    # sendNativeMessage（1回きり）でも connectNative（常駐ポート）でも
    # 動くよう、EOFまでメッセージを読み続ける。
    while True:
        msg = read_message()
        if msg is None:
            break
        try:
            send_message(handle(msg))
        except Exception as e:  # noqa: BLE001
            send_message({'ok': False, 'error': str(e)})


if __name__ == '__main__':
    main()
