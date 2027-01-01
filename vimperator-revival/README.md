# vimperator-revival

Vimperatorの操作再現を目指すChrome/Edge拡張。仕様の元は2010年製vimperatorrc。
開発は段階制で、現在は**段階5まで実装済み**（土台＋基本キー＋ヒント＋コマンドライン＋設定編集＋IME制御＋YouTubeタイムスタンプメモ）。

## インストール（Chrome / Edge）

1. zipを展開する
2. Chromeで `chrome://extensions` を開く（Edgeは `edge://extensions`）
3. 右上の「デベロッパーモード」をON
4. 「パッケージ化されていない拡張機能を読み込む」で、展開した `vimperator-revival` フォルダを選ぶ
5. テスト拡張（hjkl caret test）が入っていたら、競合を避けるため無効化または削除する

更新時は、同じフォルダを上書き展開して拡張機能ページの再読み込みボタンを押す。
段階2以降は権限が増えるため、更新時に権限確認が出ることがある。

### 権限（段階2〜4で追加）

- `tabs`: タブ移動・タブ一覧（:buffers）
- `sessions`: 閉じたタブの復元（u）
- `bookmarks`: :bmarks
- `clipboardRead` / `clipboardWrite`: p/P（クリップボードのURLを開く）、y（URLコピー）
- `nativeMessaging`: :restart（ブラウザ再起動）、コマンドラインIME制御
- `storage`: 設定画面で編集した設定の保存（chrome.storage.local）
- `unlimitedStorage`: YouTubeメモ保存の容量上限回避（2,615件で約281KBと上限10MBには収まるが、将来の増加に備える）

## 段階1: 入力欄Ctrl+h/j/k/l

入力欄（input / textarea / contenteditable）にフォーカスがあるときだけ、
Ctrl+h/j/k/lでカーソルが左/下/上/右へ動く。上下は論理行単位で列位置を保持。
IME変換中は触らない。

入力欄フォーカス中に **Esc** を押すと、フォーカスを外して通常モードに戻る。
Escの横取りは入力欄フォーカス時のみで、IME変換中のEscは変換キャンセルとして
IME/ページに任せる（横取りしない）。ヒントモード・コマンドラインモードの
Escキャンセルとは競合しない。注意: 入力欄内でページ側がEscを自前処理している
場合（モーダルを閉じる等）は、こちらが先に受けるためページ側には届かない。

## 段階2: 通常モードの基本キー

入力欄にフォーカスがないとき（通常モード）のみ有効。

| キー | 動作 |
|---|---|
| j / k | 3行スクロール（vimperatorrc: map j 3<C-e>） |
| h / l | 横スクロール |
| Ctrl+d / Ctrl+u | 半ページスクロール ※下記注 |
| Ctrl+e / Ctrl+y | 1行スクロール |
| gg / G | 先頭 / 末尾 |
| H / L | 戻る / 進む |
| r | リロード |
| tl / th | 次 / 前のタブ |
| tm / tn | 3つ先 / 3つ前のタブ |
| sh | 4つ前のタブ |
| sl | タブ自体を右へ3つ移動 ※下記注 |
| t. / t, | タブ自体を右 / 左へ1つ移動 |
| gt / gT | 次 / 前のタブ |
| Alt+1〜9 / Alt+0 | 番号のタブへ / 最後のタブへ |
| d | タブを閉じて左のタブへ ※下記注 |
| D | タブを閉じる |
| u | 閉じたタブを復元 |
| y | 現在のURLをコピー |
| p / P | クリップボードのURLを開く（現在タブ / 新規タブ） |
| gi | 入力欄にフォーカス（下記注） |
| f / F | ヒントモード（現在タブ / 新規タブ） |
| : | コマンドライン |

注:
- vimperatorrcでは `sl` が2回定義され、後勝ちで `:tabmove! +3` が有効。こちらも後勝ちを採用。
- `d`/`D` はvimperatorrcの `noremap d D` / `noremap D d` の入れ替えを再現。
  元のVimperatorでは d=タブを閉じる、D=タブを閉じて左のタブへフォーカス。
  入れ替えの結果、d=閉じて左へ、D=閉じるだけ、になる。
- 半ページスクロールは元の d/u と衝突するため Ctrl+d / Ctrl+u に割り当てた
  （dはタブを閉じる、uは閉じたタブ復元を優先）。
- キーシーケンス（tl、gg等）の入力待ちは1秒（`src/config.js` の sequenceTimeoutMs）。
- `gi`（vimperatorrc: `noremap gi gi<C-e>`）はページ内の入力欄にフォーカスする。
  対象の優先順位は、(1) 画面内に見えているもの、(2) 検索ボックスらしいもの
  （type=search / role=searchbox / name・id・placeholder等に search・検索・q 等）、
  (3) DOM順。disabled / readOnly / hidden系は対象外。フォーカス時は既存テキストを
  全選択せずカーソルを末尾へ置き、画面外の欄なら見える位置へスクロールする。
  数字プレフィックス（2giで2番目）には未対応。アクション名は `focus-input` で、
  設定画面のアクション一覧・normalMapsから割り当て変更できる。

## 段階3: ヒントモード

f（現在タブ）/ F（新規タブ）で、画面内のリンク・ボタン・入力欄・セレクト等に
ラベルを表示する。hintchars=fjdkslaruvmcei、赤背景・白文字・大文字表示
（vimperatorrcの highlight Hint）。ラベルを打つと絞り込まれ、確定でクリック
（入力欄はフォーカス）。Escでキャンセル、Backspaceで1文字戻る。
画面外・非表示の要素は対象外。

## 段階4: コマンドライン

: で画面下部にコマンドラインが出る。Escで閉じる、Tabで補完候補の先頭を採用。
補完候補は最大10件（maxitems=10）。

| コマンド | 動作 |
|---|---|
| :open <URL/検索語> | 現在タブで開く。URLらしくなければGoogle検索 |
| :tabopen <URL/検索語> | 新規タブで開く |
| :buffers [番号/タイトル一部] | タブ一覧から選択して切り替え |
| :bmarks <検索語> | ブックマーク検索して先頭を開く |
| :restart | ブラウザ再起動（下記Native Messaging Hostが必要） |
| :q / :quit | タブを閉じる |
| :help | コマンド一覧表示 |
| :set / :map | **未対応**。設定は下記の設定画面で編集 |

コマンドライン入力中もCtrl+h/j/k/lでカーソル移動できる（cnoremap相当）。

### コマンドラインのIME制御（g:ex_ime_mode="inactive" 相当）

: でコマンドラインを開くとIMEをOFFにし、閉じる（実行・Escキャンセルとも）と
開く前の状態へ戻す。Web側JSからはIMEを切り替えられないため、
:restart と同じ Native Messaging Host 経由でWindows側から制御する。
ホスト未登録・接続失敗時は静かに無視され、コマンドライン自体は通常通り動く。

方式と制約（**実機検証前提・未確認**）:

- ホスト（`native/vr_restart_host.py`）が、フォアグラウンドウィンドウの
  フォーカスウィンドウから `ImmGetDefaultIMEWnd` でIMEウィンドウを取り、
  `WM_IME_CONTROL` の `IMC_GETOPENSTATUS` / `IMC_SETOPENSTATUS` で
  状態取得・設定する。OFFにする前に状態を保存し、復元は保存した状態へ戻す。
  状態取得に失敗した場合（previous不明）は復元時に何もしない
  （元々OFFだった場合にONへ逆転させないため）。
- Chrome/EdgeはTSF経由でIMEを扱うため、この方式で実際にIMEが
  OFFになるかは未確認。プロセス分離により、フォーカスウィンドウの
  取り方次第では効かない可能性がある。
- フォールバックとして、設定 `imeFallbackKey` を true にすると、
  WM_IME_CONTROLで状態が変わらなかった場合に無変換キー（IME OFF）/
  変換キー（IME ON）を SendInput で送信する。MS IMEの既定割り当て前提で、
  キー割り当てを変更していると意図しない動作になるため既定は false。
  半角/全角キーはトグルで現在状態が分からないと逆転するため使わない。
- 設定 `commandlineImeControl`（既定 true）で機能自体を無効化できる。
  どちらも設定画面のJSONで編集できる（真偽値として検証される）。
- ホストとは常駐ポート（connectNative）でつなぐため、開閉のたびに
  Pythonを起動しない。ホストを更新した直後は、古いホストプロセスが
  残ることがあるので、拡張機能の再読み込みかブラウザ再起動をすること。
- 既に :restart 用にホスト登録済みなら再登録は不要（同じホストファイルに
  IME制御を追加したため）。展開先フォルダを移した場合だけ install.ps1 を
  再実行する。
- `g:textarea_ime_mode="inactive"` 相当（入力欄フォーカス時にIME OFF）は
  今回の範囲外。ホスト側は source を分けて状態保存する形にしてあるので、
  将来そのまま足せる。

実機確認手順:

1. 拡張機能を再読み込みし、ページもリロードする
   （ホスト未登録なら先に下記 :restart のセットアップを行う）
2. IMEをON（日本語入力）にして、入力欄で日本語が打てることを確認する
3. 入力欄からフォーカスを外して : を押し、コマンドラインで英字が
   そのまま打てること（変換候補が出ないこと）を確認する
4. Escで閉じ、入力欄に戻って日本語入力が復活していることを確認する
5. もう一度 : を開き、:help 等を実行して閉じた後も日本語入力に
   戻っていることを確認する
6. IMEをOFFの状態で : を開閉し、OFFのまま変わらないことを確認する
7. 3で英字にならない場合は、設定画面で `imeFallbackKey` を true にして
   保存し、2〜6を再確認する

### :restart のセットアップ（Native Messaging Host）

拡張機能だけではブラウザ本体を再起動できないため、ローカルのホストプログラムを
1回だけ登録する。セッション復元（--restore-last-session）が前提で、
タブは復元される想定（ブラウザ設定で「前回開いていたページを開く」等が
有効でない場合は復元されないことがある）。

1. `chrome://extensions` で vimperator-revival の拡張機能IDを確認する
2. PowerShellで次を実行する（パスは展開先に合わせる）:
   ```
   powershell -ExecutionPolicy Bypass -File native\install.ps1 -ExtensionId <拡張機能ID>
   ```
3. ブラウザを再起動してから :restart を試す

ホストは `native/vr_restart_host.py`（Python 3.10で動作想定、:restart とIME制御の両方を担当）を
`native/vr_restart_host.bat` 経由で起動する。登録先は
HKCU\Software\Google\Chrome\NativeMessagingHosts と Edge側の両方。

## 段階5: YouTubeタイムスタンプメモ＋mop連携

YouTube動画ページ（youtube.com/watch）でのみ有効。通常モードのキーで操作する。
動画ページ以外では下記キーを横取りしない（他サイトの , / . 等を潰さない）。

| キー | 動作 |
|---|---|
| m | タイムスタンプ＋メモを記録（入力欄が開く。Enterで保存、Escでキャンセル） |
| I | INを記録（メモ任意） |
| O | OUTを記録（メモ任意） |
| , / . | ytSeekSeconds秒（既定10秒）巻き戻し / 早送り |
| T | メモパネルの表示切替 |

アクション名は yt-record / yt-record-in / yt-record-out / yt-seek-back /
yt-seek-forward / yt-panel-toggle で、normalMapsから割り当て変更できる。

記録の挙動（設定画面のJSONで変更可）:
- `ytPauseOnRecord`（既定 true）: 記録開始時に再生を止める。
  保存後は停止したまま。Escキャンセル時は元の再生状態へ戻す
- `ytRewindOnRecord`（既定 true）: 記録開始時に `ytRewindSeconds`（既定5秒）
  巻き戻す。記録されるタイムスタンプは巻き戻した後の位置
- `ytSeekSeconds`（既定10）: , / . の秒数
- `ytShowPanel` / `ytShowMarkers`（既定 true）: パネル/マーカー表示
- メモ入力欄でも Ctrl+h/j/k/l カーソル移動が効く。IME変換中のEnterは
  変換確定として扱い、保存しない

表示:
- 画面右に候補リストパネル（その動画のメモ一覧、時刻順）。
  行クリックでその位置へシーク、×で削除。
  パネル上部のボタンで、その動画分を mop登録形式 / md形式でコピーできる
- シークバー上にメモ位置のマーカー（通常=黄、IN=緑、OUT=赤）。
  クリックでシーク。**マーカーはYouTubeのDOM構造（.ytp-progress-bar等）に
  依存するため、YouTube側の変更で表示されなくなることがある。
  その場合もパネルは残る（パネルが主、マーカーは補助）**

データ:
- chrome.storage.local の `vrYoutubeNotes` に動画ID単位で保存
  （タイトル、チャンネル、URL、メモ配列[秒数、メモ、種別、作成日時]）
- mopが正本で、このデータは未採用候補。拡張からmopを直接書き換えない。
  mopへの登録は、mop形式コピーをメインチャットに貼って行う運用

取り込み/書き出し（設定画面下部）:
- TimestampNotesのmdエクスポートを取り込める（ファイル選択）。
  重複（同一動画ID＋同一秒数＋同一メモ＋同種別）は二重登録せず、
  秒数が同じでもメモが違えば両方残す。結果件数が表示される
- md形式（TimestampNotes互換）でダウンロード/コピー、
  mop登録形式（タイトル / URL / タイムスタンプ＋メモ、全動画）でコピー
- IN/OUTはmdではメモ末尾の [IN] / [OUT] として往復する

## 設定画面（オプションページ）

`chrome://extensions`（Edgeは `edge://extensions`）で vimperator-revival の
「詳細」→「拡張機能のオプション」を開く（新しいタブで開く）。

- 現在の有効設定（既定値＋保存済み変更分）がJSONで表示される
- 編集して「保存」を押すと、検証（JSON構文・型・未知キー・
  normalMapsのアクション名等）を通った場合だけ、既定値と異なる項目が
  chrome.storage.local に保存される。エラー時は保存されず、内容が表示される
- 保存した変更は、開いているページにも即時反映される（ページリロード不要。
  キー割り当て normalMaps や入力待ち時間 sequenceTimeoutMs も含む）。
  ただし拡張機能の更新直後など、コンテンツスクリプトが入っていない
  ページではページリロードが必要
- 「既定値に戻す」で保存済み変更分を消して既定値に戻る
- トップレベルの項目をJSONから消すと、その項目は既定値に戻る。
  normalMaps の中の項目を消せば、その割り当てだけ外れる
- 設定画面でも通常モードのキーバインド一式が効く（j/kスクロール、
  tl/thタブ移動、Alt+数字、f/Fヒント、:コマンドライン、gi等）。
  コンテンツスクリプトは拡張ページに注入されないため、オプションページが
  同じモジュール一式を直接読み込んでいる。タブ操作はbackgroundへの
  メッセージ送信で動く
- テキストエリア編集中はinsertモードになり通常キーは無効。
  Ctrl+h/j/k/l でカーソル移動、Escでフォーカスを外して通常モードに戻る
  （Tabキーで半角スペース2つ挿入）
- 欄外（横、狭い画面では下）に、normalMapsで使えるアクション名の一覧を
  説明と現在のキー割り当て付きで表示する。既定から変わった割り当ては赤字

保存先は chrome.storage.local（このPCのブラウザ内のみ。syncは容量制限を
避けるため使っていない）。

## 実機テスト手順

1. 通常のWebページで j/k（3行）、gg/G、H/L、r を確認
2. タブを複数開いて tl/th、tm/tn、t./t,、Alt+数字、d/D、u を確認
3. f でヒント表示→ラベル入力でリンクが開くこと、F で新規タブ、Escで消えること
4. :open example.com、:tabopen 検索語、:buffers、:q を確認
5. コマンドラインでCtrl+h/lのカーソル移動を確認
6. :restart はホスト登録後に確認（タブが復元されるか）
7. 入力欄にフォーカスしてEscで外れること（IME変換中のEscは変換キャンセルに
   なること）。通常モードで gi を押して入力欄（検索ボックス優先）に
   フォーカスが移ること。設定画面のアクション一覧に focus-input（gi）が
   表示されること
8. IMEをONにして : を開き、英字がそのまま打てること。Escで閉じたら
   日本語入力に戻ること。コマンド実行後も戻ること。IME OFFの状態で
   開閉してもOFFのままであること（詳細は「コマンドラインのIME制御」参照）
9. 設定画面自体で j/kスクロール、fヒント、:コマンドライン、giで
   テキストエリアへフォーカス、Escで外れて通常モードに戻ること。
   編集中に j/k 等が文字入力になること（通常キー無効）
10. YouTube動画ページで m を押し、再生が止まって5秒巻き戻り、
    巻き戻し後の時刻でメモ入力欄が開くこと。Enterで保存されパネルに
    出ること。Escでキャンセルすると再生に戻ること。I / O でIN/OUTが
    記録されること。, / . で10秒戻る/進むこと。パネルの行クリックと
    シークバーのマーカーでシークできること。Tでパネルが消える/出ること。
    別の動画へ遷移してパネルがその動画のメモに切り替わること
11. 設定画面でTimestampNotesのmdを取り込み、件数表示を確認。
    同じファイルをもう一度取り込んで重複スキップになること。
    取り込んだ動画を開くと既存メモがパネル/マーカーに出ること。
    mdダウンロードとmop形式コピーの中身を確認
12. 設定画面で scrollLines を変えて保存し、開いたままのページで
   j/k のスクロール量が変わること。normalMaps に割り当てを足して
   即時に効くこと。壊れたJSONで保存を押してエラー表示になり
   保存されないこと。「既定値に戻す」で元に戻ること

注意: chrome:// 等のブラウザ内部ページや、拡張機能が動かないページでは効かない。
YouTube等、ページ側がキーを使うサイトでは通常モードキーが横取りされる
（入力欄フォーカス時は通常モードキーは無効）。

## ファイル構成

```
vimperator-revival/
  manifest.json        Manifest V3
  src/config.js        設定の既定値（vimperatorrc由来の値を1か所に集約）
  src/actions.js       アクション定義（名前・説明・既定キー。一覧と検証の元）
  src/config-store.js  設定の保存・マージ・検証・即時反映
  options/             設定画面（オプションページ）
  src/caret.js         カーソル移動ロジック
  src/keys.js          キーシーケンス判定/ヒントラベル/コマンド解析（純粋ロジック）
  src/modes.js         モード管理（normal / insert / hints / commandline）
  src/focus-input.js   gi: 入力欄候補の選択とフォーカス
  src/normal.js        段階2: 通常モードの基本キー
  src/hints.js         段階3: ヒントモード
  src/commandline.js   段階4: コマンドライン
  src/youtube-notes.js 段階5: YouTubeメモ（記録/パネル/マーカー/md入出力）
  src/background.js    タブ操作等のservice worker
  src/content.js       キー入力の一括受付と振り分け
  native/              :restart・IME制御用Native Messaging Host＋インストールスクリプト
  tests/               単体テスト（node tests/*.test.js）
```

