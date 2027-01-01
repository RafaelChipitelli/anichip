// The window of the app: the page of the local server in WebView2 (the engine of Edge, part of
// Windows), with no title bar. The page draws its own buttons and says here what they do.
// anichip.exe <address of the server> <folder for the browser's data>, started by open.mjs.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class Window : Form {
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] static extern int GetSystemMetricsForDpi(int index, uint dpi);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr window);
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window, int message, IntPtr w, IntPtr l);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterWindowMessage(string name);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, int message, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int process);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int how);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  const int WM_SIZE = 5, WM_WINDOWPOSCHANGED = 0x47, WM_NCCALCSIZE = 0x83, WM_NCLBUTTONDOWN = 0xA1, HTCAPTION = 2, HTTOP = 12;

  readonly WebView2 web = new WebView2();
  readonly string address, data;
  static int show; // the message that brings the open window to the front

  Window(string address, string data) {
    this.address = address;
    this.data = data;
    Text = "anichip";
    Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    BackColor = Color.FromArgb(11, 11, 12);
    AutoScaleMode = AutoScaleMode.Dpi;
    MinimumSize = new Size(520, 480);
    StartPosition = FormStartPosition.Manual;
    Place();
    web.DefaultBackgroundColor = BackColor;
    web.Dock = DockStyle.Fill;
    Controls.Add(web);
    Load += Open;
    Resize += delegate { TellSize(); };
    FormClosing += delegate { Remember(); };
  }

  async void Open(object sender, EventArgs e) {
    try {
      // The scroll bar floats over the page, so the buttons reach the corner.
      var options = new CoreWebView2EnvironmentOptions { ScrollBarStyle = CoreWebView2ScrollbarStyle.FluentOverlay };
      await web.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, data, options));
      var settings = web.CoreWebView2.Settings;
      settings.AreDevToolsEnabled = false;
      settings.IsStatusBarEnabled = false;
      settings.IsGeneralAutofillEnabled = false;
      web.CoreWebView2.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs m) { Do(m.TryGetWebMessageAsString()); };
      // For Paste in the page's own menu. Nothing but the app's page opens here.
      web.CoreWebView2.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs p) {
        if (p.PermissionKind == CoreWebView2PermissionKind.ClipboardRead && p.Uri.StartsWith(address)) p.State = CoreWebView2PermissionState.Allow;
      };
      // Links to other sites open in the person's browser.
      web.CoreWebView2.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs n) {
        n.Handled = true;
        if (n.Uri.StartsWith("https://")) Process.Start(n.Uri).Dispose();
      };
      web.CoreWebView2.NavigationCompleted += Arrived;
      web.CoreWebView2.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs f) {
        if (f.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) web.CoreWebView2.Reload();
      };
      // open.mjs starts the server and this window at once, so the server may not be up yet.
      var port = new Uri(address).Port;
      for (int i = 0; i < 400 && !Array.Exists(IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners(), l => l.Port == port); i++) await Task.Delay(30);
      if (IsDisposed) return;
      web.CoreWebView2.Navigate(address);
    } catch (Exception) { // no WebView2 on this computer: open.mjs uses the browser
      Launcher("--browser").Dispose();
      Close();
    }
  }

  static Process Launcher(string option) {
    var folder = Path.GetDirectoryName(Application.ExecutablePath);
    return Process.Start(new ProcessStartInfo(Path.Combine(folder, "node.exe"), "open.mjs " + option) { WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true });
  }

  // When the page does not open, its buttons are not there either: the window gets a normal title
  // bar, the server is started again and the page loads once more.
  bool retried;
  async void Arrived(object sender, CoreWebView2NavigationCompletedEventArgs e) {
    if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return; // another one took its place
    TitleBar(!e.IsSuccess);
    web.Visible = e.IsSuccess || retried;
    if (e.IsSuccess) TellSize();
    if (e.IsSuccess || retried) { retried = false; return; }
    retried = true;
    try { await Task.Run(() => { using (var start = Launcher("--no-window")) start.WaitForExit(20000); }); } catch (Exception) { }
    if (!IsDisposed) web.CoreWebView2.Reload();
  }
  bool titled;
  void TitleBar(bool on) {
    if (titled == on) return;
    titled = on;
    SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x37); // same place and size, new frame
  }

  void Do(string what) {
    if (what == "minimize") WindowState = FormWindowState.Minimized;
    else if (what == "maximize") WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
    else if (what == "close") Close();
    else if (what == "move" || what == "resize") { // from here the window follows the mouse until it is let go
      ReleaseCapture();
      SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)(what == "move" ? HTCAPTION : HTTOP), IntPtr.Zero);
    }
  }
  void TellSize() {
    if (web.CoreWebView2 != null) web.CoreWebView2.PostWebMessageAsString(WindowState == FormWindowState.Maximized ? "maximized" : "normal");
  }

  // Where the window was left, unless that screen is gone.
  string Saved { get { return Path.Combine(data, "window.txt"); } }
  void Place() {
    var area = Screen.PrimaryScreen.WorkingArea;
    var size = new Size(Math.Min(1360, area.Width * 9 / 10), Math.Min(900, area.Height * 9 / 10));
    Bounds = new Rectangle(area.X + (area.Width - size.Width) / 2, area.Y + (area.Height - size.Height) / 2, size.Width, size.Height);
    try {
      var n = Array.ConvertAll(File.ReadAllText(Saved).Split(' '), int.Parse);
      var last = new Rectangle(n[0], n[1], n[2], n[3]);
      foreach (var screen in Screen.AllScreens) {
        var seen = Rectangle.Intersect(screen.WorkingArea, last);
        if (seen.Width > 200 && seen.Height > 100) Bounds = last;
      }
      if (n[4] == 1) WindowState = FormWindowState.Maximized;
    } catch (Exception) { }
  }
  void Remember() {
    var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
    try { File.WriteAllText(Saved, string.Join(" ", b.X, b.Y, b.Width, b.Height, WindowState == FormWindowState.Maximized ? 1 : 0)); } catch (Exception) { }
  }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    int on = 1;
    DwmSetWindowAttribute(Handle, 20, ref on, 4); // dark border
  }

  // Keeps the borders, the shadow and snapping of a normal window, and gives the title bar to the page.
  protected override void WndProc(ref Message m) {
    if (m.Msg == show) {
      if (IsIconic(Handle)) ShowWindow(Handle, 9);
      SetForegroundWindow(Handle);
      return;
    }
    if (titled || m.Msg != WM_NCCALCSIZE || m.WParam == IntPtr.Zero) {
      bool outer = restoring; // these messages come one inside the other
      restoring = outer || m.Msg == WM_SIZE || m.Msg == WM_WINDOWPOSCHANGED;
      base.WndProc(ref m);
      restoring = outer;
      return;
    }
    int top = ((Rect)Marshal.PtrToStructure(m.LParam, typeof(Rect))).Top;
    base.WndProc(ref m);
    var r = (Rect)Marshal.PtrToStructure(m.LParam, typeof(Rect));
    uint dpi = GetDpiForWindow(Handle);
    // A maximized window goes past the edges of the screen by the size of its border.
    r.Top = top + (WindowState == FormWindowState.Maximized || IsZoomed(Handle) ? GetSystemMetricsForDpi(33, dpi) + GetSystemMetricsForDpi(92, dpi) : 0);
    Marshal.StructureToPtr(r, m.LParam, false);
  }
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr window);
  // Windows Forms sets the size again after each restore, and adds the title bar that is not there.
  bool restoring;
  protected override void SetBoundsCore(int x, int y, int width, int height, BoundsSpecified which) {
    if (!restoring) base.SetBoundsCore(x, y, width, height, which);
  }

  [STAThread] static void Main(string[] args) {
    var name = "anichip " + args[1].Replace('\\', '/');
    show = RegisterWindowMessage(name);
    bool first;
    var only = new Mutex(true, name, out first);
    if (!first) { // already open
      AllowSetForegroundWindow(-1);
      PostMessage((IntPtr)0xFFFF, show, IntPtr.Zero, IntPtr.Zero);
      return;
    }
    Directory.CreateDirectory(args[1]);
    Application.EnableVisualStyles();
    Application.Run(new Window(args[0], args[1]));
    GC.KeepAlive(only);
  }
}
