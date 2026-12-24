# A picture of the whole Windows desktop with the installed program on it, printed as text. For looking at a build from afar.
param($exe)
$ErrorActionPreference = 'Stop'
$prof = "$env:RUNNER_TEMP\look"; New-Item -ItemType Directory -Force $prof | Out-Null
'{"home":"http://localhost:3399"}' | Set-Content "$prof\voidsync.json" -Encoding ascii
$env:PORT = '3399'; $env:DATA_DIR = "$env:RUNNER_TEMP\look-server"; $env:DEMO = '1'
$server = Start-Process node 'server/index.ts' -PassThru -WindowStyle Hidden
Start-Sleep 4
$app = Start-Process $exe "--user-data-dir=$prof" -PassThru
Start-Sleep 9
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
# Ctrl+Alt+C, from outside: the mini window.
[System.Windows.Forms.SendKeys]::SendWait('^%c'); Start-Sleep 5
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$all = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($all).CopyFromScreen(0, 0, 0, 0, $all.Size)
$out = New-Object System.IO.MemoryStream
$all.Save($out, [System.Drawing.Imaging.ImageFormat]::Jpeg)
"PICTURE $($b.Width)x$($b.Height)"
[Convert]::ToBase64String($out.ToArray()) -replace '(.{2000})', "PIC:`$1`n"
"PICTURE END"
"Icon: $(Get-Item $exe | ForEach-Object { $_.VersionInfo.ProductName + ' ' + $_.VersionInfo.ProductVersion })"
Get-Process VoidSync -ErrorAction SilentlyContinue | Stop-Process -Force
Stop-Process $server -Force
