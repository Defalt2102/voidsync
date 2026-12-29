# Holds the left button of the real mouse at a place for some milliseconds, and takes a picture on the way.
param($x, $y, $ms, $shot, $at)
Add-Type -Namespace U -Name M -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, System.IntPtr e);'
[void][U.M]::SetProcessDPIAware(); [void][U.M]::SetCursorPos([int]$x, [int]$y); Start-Sleep -Milliseconds 300
$clock = [Diagnostics.Stopwatch]::StartNew(); [U.M]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero)
if ($shot) { Start-Sleep -Milliseconds ([int]$at); & (Join-Path $PSScriptRoot 'screen.ps1') $shot }
Start-Sleep -Milliseconds ([math]::Max(0, [int]$ms - $clock.ElapsedMilliseconds)); [U.M]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)
Start-Sleep -Milliseconds 200; [void][U.M]::SetCursorPos([int]$x + 600, [int]$y + 500)
