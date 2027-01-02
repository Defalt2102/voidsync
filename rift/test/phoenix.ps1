# A window that stands in for Discord Phoenix, as there's none on a build machine: the server list with what the plugin for Sunbird draws in it, a column and a chat.
param($out)
Add-Type -OutputType WindowsApplication -OutputAssembly $out -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Drawing.Drawing2D; using System.Windows.Forms;
class Fake : Form {
  int scroll = 0; string clicked = ""; System.Diagnostics.Stopwatch since = System.Diagnostics.Stopwatch.StartNew(); long worst = 0;
  [STAThread] static void Main() { Application.Run(new Fake()); }
  static Color C(int n) { return Color.FromArgb(255, n >> 16 & 255, n >> 8 & 255, n & 255); }
  void Box(Graphics g, int c, float x, float y, float w, float h, float r) { using (var b = new SolidBrush(C(c))) using (var p = new GraphicsPath()) { p.AddArc(x, y, r * 2, r * 2, 180, 90); p.AddArc(x + w - r * 2, y, r * 2, r * 2, 270, 90); p.AddArc(x + w - r * 2, y + h - r * 2, r * 2, r * 2, 0, 90); p.AddArc(x, y + h - r * 2, r * 2, r * 2, 90, 90); g.FillPath(b, p); } }
  Fake() {
    Text = "Friends - Discord"; StartPosition = FormStartPosition.Manual; Bounds = new Rectangle(40, 30, 1100, 720); BackColor = C(0x1a1a1e); DoubleBuffered = true; ResizeRedraw = true;
    Paint += delegate (object o, PaintEventArgs e) {
      Graphics g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; int h = ClientSize.Height, w = ClientSize.Width;
      using (var b = new SolidBrush(C(0x121214))) { g.FillRectangle(b, 0, 0, w, 32); g.FillRectangle(b, 0, 0, 312, h); }
      int y = 40 - scroll;
      Box(g, 0x5865f2, 16, y, 40, 40, 12); y += 48;
      // 50 high with three lines, and nine more for three blocks.
      Box(g, 0x202024, 12, y, 48, 50 + 11 * 14, 8);
      for (int i = 0; i < 3; i++) using (var b = new SolidBrush(C(0x94959c))) g.FillRectangle(b, 23.6f, y + 4 + i * 14 + 1.4f, i == 1 ? 24.8f : 12.4f, 7.2f);
      y += 50 + 11 * 14 + 8;
      int[] all = { 0xe0a030, 0x30a060, 0xa03050, 0x308fd0, 0xd0d0d0, 0x7040c0 }; foreach (int c in all) { Box(g, c, 16, y, 40, 40, 12); y += 48; }
      using (var b = new SolidBrush(C(0x94959c))) using (var f = new Font("Segoe UI", 10)) { g.DrawString("Discord Phoenix", f, b, 8, 6); for (int i = 0; i < 12; i++) g.DrawString("# channel " + i, f, b, 92, 60 + i * 30); for (int i = 0; i < 16; i++) g.DrawString("A message in the chat, number " + i, f, b, 340, 60 + i * 38); g.DrawString(clicked, f, b, 340, h - 30); }
      using (var b = new SolidBrush(C(0x121214))) g.FillRectangle(b, 0, 0, 72, 32);
    };
    MouseDown += delegate (object o, MouseEventArgs e) { clicked = "clicked " + e.X + " " + e.Y; System.IO.File.WriteAllText(Application.ExecutablePath + ".clicked", e.X + " " + e.Y); Invalidate(); };
    // The test moves it by writing what to do into a file beside it.
    string file = Application.ExecutablePath + ".txt"; Timer t = new Timer(); t.Interval = 60; t.Start();
    // How long the window is kept from answering at most: this comes every 15 thousandths of a second, or later if something holds it up.
    Timer beat = new Timer(); beat.Interval = 10; beat.Tick += delegate { long n = since.ElapsedMilliseconds; if (n > worst) worst = n; since.Restart(); }; beat.Start();
    t.Tick += delegate {
      if (!System.IO.File.Exists(file)) return;
      string s; try { s = System.IO.File.ReadAllText(file).Trim(); System.IO.File.Delete(file); } catch { return; }
      if (s == "small") WindowState = FormWindowState.Minimized; else if (s == "normal") WindowState = FormWindowState.Normal; else if (s == "big") WindowState = FormWindowState.Maximized; else if (s == "close") Close(); else if (s == "fresh") worst = 0; else if (s == "worst") System.IO.File.WriteAllText(Application.ExecutablePath + ".worst", worst.ToString());
      else if (s.StartsWith("scroll")) { scroll = int.Parse(s.Substring(7)); Invalidate(); }
      else { string[] n = s.Split(' '); Bounds = new Rectangle(int.Parse(n[0]), int.Parse(n[1]), int.Parse(n[2]), int.Parse(n[3])); }
    };
  }
}
'@
