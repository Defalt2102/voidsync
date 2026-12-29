# A window whose program is called Discord.exe, to attach to. There's no real Phoenix on a build machine.
param($out)
Add-Type -OutputType WindowsApplication -OutputAssembly $out -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Windows.Forms;
class Fake : Form {
  [STAThread] static void Main() { Application.Run(new Fake()); }
  Fake() {
    Text = "Friends - Discord"; StartPosition = FormStartPosition.Manual; Bounds = new Rectangle(20, 20, 900, 620); BackColor = Color.FromArgb(49, 51, 56);
    // The test moves it by writing what to do into a file beside it.
    string file = Application.ExecutablePath + ".txt"; Timer t = new Timer(); t.Interval = 100; t.Start();
    t.Tick += delegate {
      if (!System.IO.File.Exists(file)) return;
      string s; try { s = System.IO.File.ReadAllText(file).Trim(); System.IO.File.Delete(file); } catch { return; }
      if (s == "small") WindowState = FormWindowState.Minimized; else if (s == "normal") WindowState = FormWindowState.Normal; else if (s == "close") Close();
      else { string[] n = s.Split(' '); Bounds = new Rectangle(int.Parse(n[0]), int.Parse(n[1]), int.Parse(n[2]), int.Parse(n[3])); }
    };
  }
}
'@
