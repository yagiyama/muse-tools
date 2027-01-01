# muse-tools

個人用ツール集。

## プロジェクト

- **vimperator-revival/** — Vimperatorの操作感を再現するChrome/Edge拡張機能。通常モードのキーバインド、ヒントモード、コマンドライン、入力欄でのCtrl+h/j/k/lカーソル移動、YouTubeタイムスタンプメモ機能を含む。
- **md2xarticle/** — Markdown原稿をX Articlesへ貼り付け可能な形式に変換するGVimプラグイン。VOoMアウトラインの節単位変換に対応。
- **gvim-restart/** — 開いているファイル・タブ・分割を保持したままGVimを再起動するプラグイン。VOoMの復元に対応。

## 更新方法

```
git pull
```

## 配置方法の要点

- vimperator-revival: Chrome/Edgeの拡張機能管理画面で「パッケージ化されていない拡張機能を読み込む」から `vimperator-revival/` フォルダを指定。:restartとIME制御を使う場合は `vimperator-revival/native/install.ps1` でNative Messaging Hostを登録。
- md2xarticle / gvim-restart: それぞれのフォルダを `vimfiles/pack/<名前>/start/<名前>/` として配置（シンボリックリンクでも可）。詳細は各README参照。
