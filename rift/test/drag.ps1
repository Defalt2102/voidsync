# Moves the real mouse. With four numbers, it holds the button from the first place to the second.
param([int]$x, [int]$y, [int]$x2 = -1, [int]$y2 = -1)
Add-Type -Namespace U -Name M -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, System.IntPtr e);'
function To($a, $b) { [void][U.M]::SetCursorPos($a, $b); [U.M]::mouse_event(1, 1, 0, 0, [IntPtr]::Zero); [U.M]::mouse_event(1, -1, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 40 }
To $x $y; Start-Sleep -Milliseconds 200
if ($x2 -ge 0) {
  [U.M]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 150
  for ($i = 1; $i -le 25; $i++) { To ($x + ($x2 - $x) * $i / 25) ($y + ($y2 - $y) * $i / 25) }
  if ($env:HOLD) { & "$PSScriptRoot\screen.ps1" $env:HOLD }
  Start-Sleep -Milliseconds 400; [U.M]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)
}
