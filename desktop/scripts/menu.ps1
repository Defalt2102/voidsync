# What the Explorer shows on a right-click on a file, with what's in its submenus. For tests: the simpler list of verbs leaves submenus out.
param($file)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
[ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IShellItem { void BindToHandler(IntPtr ctx, ref Guid handler, ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object it); }
[ComImport, Guid("000214f4-0000-0000-c000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IContextMenu2 {
  [PreserveSig] int QueryContextMenu(IntPtr menu, uint index, uint first, uint last, uint flags);
  [PreserveSig] int InvokeCommand(IntPtr info);
  [PreserveSig] int GetCommandString(UIntPtr id, uint type, IntPtr r, IntPtr name, uint max);
  [PreserveSig] int HandleMenuMsg(uint msg, IntPtr w, IntPtr l);
}
public static class ShellMenu {
  [DllImport("shell32", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string path, IntPtr ctx, ref Guid iid, out IShellItem item);
  [DllImport("user32")] static extern IntPtr CreatePopupMenu();
  [DllImport("user32")] static extern int GetMenuItemCount(IntPtr m);
  [DllImport("user32")] static extern IntPtr GetSubMenu(IntPtr m, int i);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetMenuString(IntPtr m, uint i, StringBuilder s, int max, uint flags);
  static void Write(IContextMenu2 c, IntPtr m, string before, StringBuilder o) {
    for (int i = 0; i < GetMenuItemCount(m); i++) {
      var s = new StringBuilder(300); GetMenuString(m, (uint)i, s, 300, 0x400);
      o.AppendLine(before + (s.Length > 0 ? s.ToString() : "-"));
      var sub = GetSubMenu(m, i);
      if (sub != IntPtr.Zero && s.ToString().Contains("VoidSync")) { c.HandleMenuMsg(0x117, sub, (IntPtr)i); Write(c, sub, before + "  > ", o); }
    }
  }
  public static string Of(string path) {
    Guid item = typeof(IShellItem).GUID, menu = new Guid("000214e4-0000-0000-c000-000000000046"), ui = new Guid("3981e225-f559-11d3-8e3a-00c04f6837d5"); IShellItem it; object c;
    SHCreateItemFromParsingName(path, IntPtr.Zero, ref item, out it); it.BindToHandler(IntPtr.Zero, ref ui, ref menu, out c);
    var m = CreatePopupMenu(); var o = new StringBuilder(); ((IContextMenu2)c).QueryContextMenu(m, 0, 1, 0x7fff, 0); Write((IContextMenu2)c, m, "", o); return o.ToString();
  }
}
'@
[ShellMenu]::Of($file)
