# Presses the right button of the real mouse at a place.
param($x, $y)
Add-Type -Namespace U -Name M -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, System.IntPtr e);'
[void][U.M]::SetProcessDPIAware(); [void][U.M]::SetCursorPos([int]$x, [int]$y); Start-Sleep -Milliseconds 300
[U.M]::mouse_event(8, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 60; [U.M]::mouse_event(16, 0, 0, 0, [IntPtr]::Zero)
# Off the button again: resting on it gets VoidSync ready, also in the test after this one.
Start-Sleep -Milliseconds 200; [void][U.M]::SetCursorPos([int]$x + 600, [int]$y + 400)
