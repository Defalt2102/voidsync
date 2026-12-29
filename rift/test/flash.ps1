# How much of the screen is white, again and again for some seconds. The first line says that it began.
param($seconds)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$all = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($all)
[Console]::Out.WriteLine('go'); $t = [Diagnostics.Stopwatch]::StartNew(); $kept = $false
while ($t.Elapsed.TotalSeconds -lt $seconds) {
  $at = $t.ElapsedMilliseconds; $g.CopyFromScreen(0, 0, 0, 0, $all.Size); $n = 0; $of = 0
  for ($y = 60; $y -lt $b.Height - 80; $y += 60) { for ($x = 20; $x -lt $b.Width; $x += 60) { $p = $all.GetPixel($x, $y); $of++; if ($p.R -gt 235 -and $p.G -gt 235 -and $p.B -gt 235) { $n++ } } }
  # The moment itself, for whoever looks into it.
  if (-not $kept -and $env:SHOTS -and $n -gt $of / 5) { $kept = $true; $all.Save("$env:SHOTS/white-$PID.png") }
  [Console]::Out.WriteLine("$at $([math]::Round(100 * $n / $of))")
}
