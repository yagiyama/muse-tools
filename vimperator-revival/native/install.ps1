# Native Messaging Host インストール（:restart・IME制御用）
# 使い方: powershell -ExecutionPolicy Bypass -File install.ps1 -ExtensionId <拡張機能ID>
# 拡張機能IDは chrome://extensions（Edgeは edge://extensions）の
# vimperator-revival のカードに表示されるID。
param([Parameter(Mandatory = $true)][string]$ExtensionId)

$hostName = 'com.vimperator_revival.restart'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifestPath = Join-Path $dir 'host-manifest.json'
$batPath = Join-Path $dir 'vr_restart_host.bat'

$manifest = @{
    name = $hostName
    description = 'vimperator-revival browser restart and IME control host'
    path = $batPath
    type = 'stdio'
    allowed_origins = @("chrome-extension://$ExtensionId/")
} | ConvertTo-Json
Set-Content -Path $manifestPath -Value $manifest -Encoding UTF8

foreach ($browser in @('Google\Chrome', 'Microsoft\Edge')) {
    $key = "HKCU:\Software\$browser\NativeMessagingHosts\$hostName"
    New-Item -Path $key -Force | Out-Null
    Set-ItemProperty -Path $key -Name '(Default)' -Value $manifestPath
}
Write-Host "登録完了: $manifestPath"
Write-Host "ブラウザを再起動してから :restart を試してください。"
