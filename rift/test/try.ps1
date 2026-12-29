Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$all = New-Object System.Drawing.Bitmap $b.Width, $b.Height; $g = [System.Drawing.Graphics]::FromImage($all)
while ($true) {
  $g.CopyFromScreen(0, 0, 0, 0, $all.Size); $w = 0; $of = 0
  for ($y = 60; $y -lt $b.Height - 80; $y += 90) { for ($x = 20; $x -lt $b.Width; $x += 90) { $p = $all.GetPixel($x, $y); $of++; if ($p.R -gt 200) { $w++ } } }
  $q = $all.GetPixel(300, 300)
  [Console]::Out.WriteLine("$([math]::Round(100 * $w / $of))%$($q.R),$($q.G),$($q.B)")
}
