// The aicoworkerr browser: a normal browser with tabs, the coworker's panel on its left. The coworker works in tabs of its own, one for each job, so the person can go on using the others.
// The person signs in to their accounts here once. The sign-ins stay in this program's own folder on this computer, kept by Microsoft's WebView2.
// The panel (aicoworkerr.si/orbit/browser.html) can ask for a few things only: look at the page in a tab of the coworker, make one move there, take a small picture of it, open or show a page for the person,
// say which well-known sites are signed in (yes or no, never the cookie), watch the person do a job once when they press "Show me", and start with Windows.
// It cannot run code in a page, and no other website can ask for anything. The strip with the tabs is bar.html, packed into this program.
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.IO; using System.Reflection; using System.Runtime.InteropServices; using System.Threading; using System.Text.RegularExpressions;
using System.Threading.Tasks; using System.Web.Script.Serialization; using System.Windows.Forms;
using Microsoft.Web.WebView2.Core; using Microsoft.Web.WebView2.WinForms; using Microsoft.Win32;
[assembly: AssemblyTitle("aicoworkerr browser")] [assembly: AssemblyProduct("aicoworkerr browser")] [assembly: AssemblyCompany("aicoworkerr")] [assembly: AssemblyVersion("2.0.0.0")]

static class Program {
  [STAThread] static void Main(string[] args) {
    bool first; using (var one = new Mutex(true, Browser.DATA, out first)) {
      if (!first) { try { EventWaitHandle.OpenExisting(Browser.DATA + "-show").Set(); } catch { } return; }
      try { SetProcessDPIAware(); } catch { }
      Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException); Application.ThreadException += delegate { }; // one page that fails never takes the window down
      Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new Browser(Array.IndexOf(args, "--quiet") >= 0));
    }
  }
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
}

class Tab { public WebView2 View; public int Id, World; public bool Loading = true, Busy; public string Title = "", Icon = "", Site = "", Lane = "", Profile = ""; public bool Quick; public string Url { get { return View.CoreWebView2 == null ? "" : View.CoreWebView2.Source; } } }

class Browser : Form {
#if TEST
  public const string APP = "http://localhost:4179/orbit/", DATA = "aicoworkerr-browser-test"; // only for trying it out against a server on this computer
#else
  public const string APP = "https://aicoworkerr.si/orbit/", DATA = "aicoworkerr-browser";
#endif
  const string PANEL = APP + "browser.html", HOME = APP + "start.html", RUN = @"Software\Microsoft\Windows\CurrentVersion\Run"; const int BAR = 92, SIDE = 384;
  readonly WebView2 bar = new WebView2(), panel = new WebView2(); readonly Panel side = new Panel(), stage = new Panel(), edge = new Panel(); readonly NotifyIcon tray = new NotifyIcon(); readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 8000000 };
  readonly EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, DATA + "-show"); readonly string script, strip; readonly List<Tab> tabs = new List<Tab>(); readonly float zoom;
  Tab here, shown; CoreWebView2Environment env; string watchId; int count; bool quit, quiet, hidden, sideOn = true; Rectangle place;

  public Browser(bool startQuiet) {
    quiet = startQuiet; Text = "aicoworkerr"; try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { } Font = new Font("Segoe UI", 10f); script = Packed("page.js"); strip = Packed("bar.html"); using (var g = CreateGraphics()) zoom = g.DpiX / 96f;
    var dark = false; try { dark = 0.Equals(Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1)); } catch { } var back = dark ? Color.FromArgb(13, 14, 17) : Color.FromArgb(239, 240, 243); BackColor = side.BackColor = back; edge.BackColor = dark ? Color.FromArgb(42, 44, 52) : Color.FromArgb(223, 225, 231); stage.BackColor = dark ? Color.FromArgb(23, 24, 28) : Color.FromArgb(255, 255, 255);
    bar.DefaultBackgroundColor = panel.DefaultBackgroundColor = back; var area = Screen.PrimaryScreen.WorkingArea; Size = new Size(Math.Min(S(1500), area.Width - S(30)), Math.Min(S(940), area.Height - S(24))); StartPosition = FormStartPosition.CenterScreen; MinimumSize = new Size(S(820), S(540)); Padding = new Padding(0, 3, 0, 0);
    bar.Dock = DockStyle.Top; bar.Height = S(BAR); side.Dock = DockStyle.Left; side.Width = S(SIDE); edge.Dock = DockStyle.Right; edge.Width = 1; panel.Dock = DockStyle.Fill; stage.Dock = DockStyle.Fill; side.Controls.Add(panel); side.Controls.Add(edge); Controls.Add(stage); Controls.Add(side); Controls.Add(bar);
    var menu = new ContextMenuStrip(); menu.Items.Add("Open", null, delegate { Bring(); }); menu.Items.Add("Close the browser. Nothing runs then", null, delegate { quit = true; Close(); }); tray.Icon = Icon; tray.Text = "aicoworkerr"; tray.ContextMenuStrip = menu; tray.Visible = true; tray.DoubleClick += delegate { Bring(); };
    Load += async delegate { try { await Begin(); } catch (Exception e) { Trouble(e); } }; Resize += delegate { Padding = new Padding(0, WindowState == FormWindowState.Maximized ? 0 : 3, 0, 0); Tell(); };
    FormClosing += delegate(object o, FormClosingEventArgs e) { if (quit || e.CloseReason != CloseReason.UserClosing) { tray.Visible = false; return; } e.Cancel = true; Away(); };
    new Thread(delegate() { while (true) { show.WaitOne(); try { BeginInvoke((Action)Bring); } catch { return; } } }) { IsBackground = true }.Start();
  }
  int S(int px) { return (int)Math.Round(px * zoom); }
  static string Packed(string name) { using (var s = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream(name))) return s.ReadToEnd(); }
  void Trouble(Exception e) { if (e is WebView2RuntimeNotFoundException) { MessageBox.Show("This needs Microsoft's WebView2, which most Windows computers have. The page to get it opens now.", "aicoworkerr"); Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/consumer/"); } else MessageBox.Show(e.Message, "aicoworkerr"); quit = true; Close(); }

  /* ---------- the window: our own strip on top, Windows' frame, shadow and snapping kept ---------- */
  [StructLayout(LayoutKind.Sequential)] struct Box { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x37); } // the frame is measured again
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x83 && m.WParam != IntPtr.Zero) { var top = ((Box)Marshal.PtrToStructure(m.LParam, typeof(Box))).T; base.WndProc(ref m); var b = (Box)Marshal.PtrToStructure(m.LParam, typeof(Box)); b.T = top + (Zoomed() ? GetSystemMetrics(33) + GetSystemMetrics(92) : 0); Marshal.StructureToPtr(b, m.LParam, false); m.Result = IntPtr.Zero; return; }
    base.WndProc(ref m); if (m.Msg == 0x84 && m.Result == (IntPtr)1 && !Zoomed()) { var y = PointToClient(new Point((short)((long)m.LParam & 0xffff), (short)(((long)m.LParam >> 16) & 0xffff))).Y; if (y < 4) m.Result = (IntPtr)12; }
  }
  [DllImport("user32.dll")] static extern bool ReleaseCapture();
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h); bool Zoomed() { return IsZoomed(Handle); }

  /* closed with the cross it goes on working: the window moves off the screen, because a hidden page stops drawing and then nothing can be pressed */
  void Away() { if (hidden) return; hidden = true; if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal; place = Bounds; ShowInTaskbar = false; Location = new Point(-20000, -20000); if (!quiet) tray.ShowBalloonTip(4000, "aicoworkerr goes on working", "You find it next to the clock. Close it there when you want it to stop.", ToolTipIcon.Info); quiet = false; }
  void Bring() { if (hidden) { hidden = false; ShowInTaskbar = true; Bounds = place; } if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); }

  async Task Begin() {
    var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), DATA);
    env = await CoreWebView2Environment.CreateAsync(null, folder, new CoreWebView2EnvironmentOptions("--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"));
    await bar.EnsureCoreWebView2Async(env); var b = bar.CoreWebView2; b.Settings.AreDevToolsEnabled = b.Settings.AreDefaultContextMenusEnabled = b.Settings.IsZoomControlEnabled = b.Settings.AreBrowserAcceleratorKeysEnabled = false; b.WebMessageReceived += OnBar; bar.KeyDown += Keys_; b.NewWindowRequested += delegate(object o, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
    var set = false; b.NavigationStarting += delegate(object o, CoreWebView2NavigationStartingEventArgs e) { if (set) e.Cancel = true; }; b.NavigationCompleted += delegate { set = true; Tell(); }; b.NavigateToString(strip);
    await panel.EnsureCoreWebView2Async(env); var p = panel.CoreWebView2; p.WebMessageReceived += OnPanel; panel.KeyDown += Keys_; p.NewWindowRequested += delegate(object o, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; Visit(e.Uri); };
    p.NavigationStarting += delegate(object o, CoreWebView2NavigationStartingEventArgs e) { if (!e.Uri.StartsWith(PANEL)) { e.Cancel = true; Visit(e.Uri); } }; // only the panel lives in the panel
    p.Settings.AreDevToolsEnabled = false; p.Navigate(PANEL); await Make(HOME, true); if (quiet) Away();
  }

  /* ---------- tabs ---------- */
  async Task<Tab> Make(string url, bool front, string lane = "", string profile = null) {
    if (profile == null) profile = me; var t = new Tab { Profile = profile, View = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = stage.BackColor }, Id = ++count, Lane = lane }; stage.Controls.Add(t.View); if (!front) t.View.SendToBack(); tabs.Add(t); if (front) Front(t);
    for (var go = 1; ; go++) { // right after other tabs were closed Windows now and then refuses a new one: a fresh try gets it
      Exception bad; try { await t.View.EnsureCoreWebView2Async(env, As(profile)); break; } catch (Exception x) { bad = x; } if (!tabs.Contains(t)) throw bad; if (go == 4) { Shut(t); throw bad; }
      var old = t.View; t.View = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = stage.BackColor }; stage.Controls.Add(t.View); if (t != here) t.View.SendToBack(); stage.Controls.Remove(old); old.Dispose(); await Task.Delay(150 * go);
    }
    var w = t.View.CoreWebView2; w.DOMContentLoaded += delegate { t.Loading = false; }; w.Settings.IsWebMessageEnabled = false; w.Settings.IsPasswordAutosaveEnabled = w.Settings.IsGeneralAutofillEnabled = keeps;  w.Settings.AreDefaultScriptDialogsEnabled = false; t.View.KeyDown += Keys_;
    w.NavigationStarting += delegate { t.Loading = true; t.World = 0; Tell(); }; w.NavigationCompleted += delegate { t.Loading = false; Tell(); }; w.HistoryChanged += delegate { Tell(); }; w.DocumentTitleChanged += delegate { t.Title = w.DocumentTitle; Tell(); };
    w.SourceChanged += delegate { var site = Host(w.Source); if (site != t.Site) { t.Site = site; t.Icon = ""; } Tell(); if (t == here) Say("here", site); }; w.FaviconChanged += async delegate { try { using (var s = await w.GetFaviconAsync(CoreWebView2FaviconImageFormat.Png)) using (var m = new MemoryStream()) { if (s == null) return; s.CopyTo(m); t.Icon = m.Length > 0 && m.Length < 90000 ? "data:image/png;base64," + Convert.ToBase64String(m.ToArray()) : ""; Tell(); } } catch { } };
    w.NewWindowRequested += async delegate(object o, CoreWebView2NewWindowRequestedEventArgs e) {
      if (t.Busy || t == shown) { e.Handled = true; Go(t, e.Uri); return; } if (e.WindowFeatures.HasSize) return; // a small window for signing in stays a window
      e.Handled = true; var wait = e.GetDeferral(); try { var n = await Make(null, e.IsUserInitiated, "", t.Profile); e.NewWindow = n.View.CoreWebView2; } catch { } finally { wait.Complete(); }
    };
    w.WindowCloseRequested += delegate { Shut(t); };
    w.ScriptDialogOpening += delegate(object o, CoreWebView2ScriptDialogOpeningEventArgs e) { if (e.Kind == CoreWebView2ScriptDialogKind.Beforeunload) { e.Accept(); return; } if (t.Busy) return; if (e.Kind == CoreWebView2ScriptDialogKind.Alert) MessageBox.Show(this, e.Message, w.DocumentTitle); else if (e.Kind == CoreWebView2ScriptDialogKind.Confirm && MessageBox.Show(this, e.Message, w.DocumentTitle, MessageBoxButtons.OKCancel) == DialogResult.OK) e.Accept(); };
    w.DownloadStarting += delegate(object o, CoreWebView2DownloadStartingEventArgs e) { if (t.Busy) e.Cancel = true; }; w.PermissionRequested += delegate(object o, CoreWebView2PermissionRequestedEventArgs e) { if (t.Busy) e.State = CoreWebView2PermissionState.Deny; };
    w.ProcessFailed += delegate { t.World = 0; t.Loading = false; };
    w.GetDevToolsProtocolEventReceiver("Runtime.bindingCalled").DevToolsProtocolEventReceived += delegate(object o, CoreWebView2DevToolsProtocolEventReceivedEventArgs e) { if (t != shown) return; try { var d = json.Deserialize<Dictionary<string, object>>(e.ParameterObjectAsJson); if (S(d, "name") == "acwTell") { var step = json.Deserialize<Dictionary<string, object>>(S(d, "payload")); step["site"] = t.Site; Say("step", step); } } catch { } };
    if (url != null) w.Navigate(url); Order(); return t;
  }
  /* profiles: each one has sign-ins of its own, so two accounts of one site live side by side. "" is the first one */
  string me = ""; static readonly Regex NAME = new Regex("^[a-z0-9]{1,20}$"); readonly Dictionary<string, WebView2> keepers = new Dictionary<string, WebView2>();
  CoreWebView2ControllerOptions As(string profile) { var o = env.CreateCoreWebView2ControllerOptions(); if (profile != "") o.ProfileName = "p-" + profile; return o; }
  async Task<CoreWebView2> Of(string profile) { if (profile == "") return panel.CoreWebView2; var t = tabs.Find(delegate(Tab x) { return x.Profile == profile && x.View.CoreWebView2 != null; }); if (t != null) return t.View.CoreWebView2; WebView2 k; if (!keepers.TryGetValue(profile, out k)) { keepers[profile] = k = new WebView2 { Visible = false, Size = new Size(10, 10) }; stage.Controls.Add(k); k.SendToBack(); } await k.EnsureCoreWebView2Async(env, As(profile)); return k.CoreWebView2; }
  void Front(Tab t) { here = t; Order(); t.View.BringToFront(); if (!hidden) t.View.Focus(); Tell(); Say("here", t.Site); }
  void Order() { foreach (var t in tabs) { var on = t == here || t.Lane != "" || t == shown; if (t.View.CoreWebView2 != null && t.View.Visible != on) t.View.Visible = on; } } // the coworker's tab goes on drawing under yours; the others rest
  async void Shut(Tab t) { var n = tabs.IndexOf(t); if (n < 0) return; if (t == shown) await Watch(false); tabs.Remove(t); if (tabs.Count == 0) await Make(HOME, true); else if (t == here) Front(tabs[Math.Min(n, tabs.Count - 1)]); stage.Controls.Remove(t.View); t.View.Dispose(); Tell(); }
  static string Host(string u) { Uri x; return Uri.TryCreate(u, UriKind.Absolute, out x) && x.Scheme.StartsWith("http") ? (x.Host.StartsWith("www.") ? x.Host.Substring(4) : x.Host) : ""; }
  static bool Empty(Tab t) { return t.Url == HOME || t.Url == "" || t.Url == "about:blank"; }
  static string Address(string to) { to = (to ?? "").Trim(); if (to.Length == 0) return null; Uri u; if (!to.Contains("://")) to = to.Contains(".") && !to.Contains(" ") ? "https://" + to : "https://www.google.com/search?q=" + Uri.EscapeDataString(to); return Uri.TryCreate(to, UriKind.Absolute, out u) && (u.Scheme == "https" || u.Scheme == "http") ? u.AbsoluteUri : null; }
  void Go(Tab t, string to) { var u = Address(to); if (u != null && t != null && t.View.CoreWebView2 != null) { t.Loading = true; t.View.CoreWebView2.Navigate(u); } }
  async void Visit(string to) { if (here != null && here.Profile == me && Empty(here)) Go(here, to); else { var u = Address(to); if (u != null) try { await Make(u, true); } catch { } } } // for the person: never over a page they have open
  void Tell() {
    if (bar.CoreWebView2 == null) return; var list = new List<object>(); foreach (var t in tabs) list.Add(new { id = t.Id, who = t.Profile, title = Empty(t) ? "New tab" : t.Title.Length > 0 ? t.Title : t.Site, icon = t.Icon, on = t == here, work = t.Busy, loading = t.Loading, show = t == shown }); var w = here == null ? null : here.View.CoreWebView2;
    try { bar.CoreWebView2.PostWebMessageAsJson(json.Serialize(new { tabs = list, url = here == null || Empty(here) ? "" : here.Url, back = w != null && w.CanGoBack, fwd = w != null && w.CanGoForward, loading = here != null && here.Loading, working = tabs.FindAll(delegate(Tab x) { return x.Busy; }).Count, max = WindowState == FormWindowState.Maximized, side = sideOn })); } catch { }
  }
  void Say(string what, object data) { if (panel.CoreWebView2 == null || !panel.CoreWebView2.Source.StartsWith(PANEL)) return; try { panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new Dictionary<string, object> { { "event", what }, { "data", data } })); } catch { } }
  async void OnBar(object o, CoreWebView2WebMessageReceivedEventArgs e) {
    Dictionary<string, object> m; try { m = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson); } catch { return; } int id; int.TryParse(S(m, "id"), out id); var t = tabs.Find(delegate(Tab x) { return x.Id == id; }); var w = here == null ? null : here.View.CoreWebView2;
    switch (S(m, "cmd")) {
      case "tab": if (t != null) Front(t); break; case "shut": if (t != null) Shut(t); break; case "new": await New(); break; case "go": Go(here, S(m, "url")); if (here != null) here.View.Focus(); break;
      case "back": if (w != null && w.CanGoBack) w.GoBack(); break; case "fwd": if (w != null && w.CanGoForward) w.GoForward(); break; case "load": if (w != null) { if (here.Loading) w.Stop(); else w.Reload(); } break;
      case "side": sideOn = !sideOn; side.Width = sideOn ? S(SIDE) : 0; Tell(); break; // narrow, not hidden: the panel does the thinking and has to stay awake
      case "drag": BeginInvoke((Action)delegate { ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); }); break; // the strip is pulled: Windows moves the window, snapping included
      case "min": WindowState = FormWindowState.Minimized; break; case "max": WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; break; case "x": Close(); break;
    }
  }
  async Task New() { await Make(HOME, true); try { bar.Focus(); bar.CoreWebView2.PostWebMessageAsJson("{\"type\":true}"); } catch { } }
  async void Keys_(object o, KeyEventArgs e) {
    if (!e.Control || e.Alt) return; var n = tabs.IndexOf(here); if (e.KeyCode == Keys.T) { e.Handled = true; await New(); } else if (e.KeyCode == Keys.W) { e.Handled = true; if (here != null) Shut(here); } else if (e.KeyCode == Keys.L) { e.Handled = true; bar.Focus(); bar.CoreWebView2.PostWebMessageAsJson("{\"type\":true}"); }
    else if (e.KeyCode == Keys.Tab && tabs.Count > 1) { e.Handled = true; Front(tabs[(n + (e.Shift ? tabs.Count - 1 : 1)) % tabs.Count]); } else if (e.KeyCode >= Keys.D1 && e.KeyCode <= Keys.D9 && e.KeyCode - Keys.D1 < tabs.Count) { e.Handled = true; Front(tabs[e.KeyCode - Keys.D1]); }
  }

  /* ---------- what the panel may ask for ---------- */
  static readonly string KEEPS = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), DATA, "passwords.txt"); bool keeps = File.Exists(KEEPS) ? File.ReadAllText(KEEPS) == "1" : true;
  static readonly string[][] SIGNED = { new[] { "linkedin.com", "li_at" }, new[] { "github.com", "user_session" }, new[] { "instagram.com", "sessionid" }, new[] { "x.com", "auth_token" }, new[] { "facebook.com", "c_user" }, new[] { "reddit.com", "reddit_session" }, new[] { "google.com", "SID" }, new[] { "dev.to", "remember_user_token" }, new[] { "naukri.com", "nauk_at" }, new[] { "threads.com", "sessionid" }, new[] { "medium.com", "uid" }, new[] { "quora.com", "m-login" }, new[] { "freelancer.com", "GETAFREE_AUTH_HASH_V2" } };
  async void OnPanel(object o, CoreWebView2WebMessageReceivedEventArgs e) {
    if (e.Source.Split('?', '#')[0] != PANEL) return; Dictionary<string, object> m; try { m = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson); } catch { return; }
    object answer = null; var cmd = S(m, "cmd"); var lane = S(m, "lane"); var who = S(m, "profile"); if (!NAME.IsMatch(who)) who = ""; Tab mine = null; try {
      if (cmd == "look") answer = await Look(mine = await Hands(lane, who));
      else if (cmd == "do") { mine = await Hands(lane, who); await Working(mine, true); answer = await Do(mine, m["move"] as Dictionary<string, object>); }
      else if (cmd == "shot") answer = await Shot(await Hands(lane, who));
      else if (cmd == "rest") { foreach (var t in tabs.FindAll(delegate(Tab x) { return x.Lane != "" && (lane == "" || x.Lane == lane); })) { await Working(t, false); if (true.Equals(m.ContainsKey("over") ? m["over"] : null)) { t.Lane = ""; if (t != here) Shut(t); } } answer = Ok(); } // a finished job leaves its page only when the person is looking at it
      else if (cmd == "open") { if (m.ContainsKey("profile")) me = who; Visit(S(m, "url")); if (true.Equals(m.ContainsKey("bring") ? m["bring"] : null)) Bring(); answer = Ok(); }
      else if (cmd == "profile") { me = who; if (here != null && here.Lane == "" && here.Profile != me && Empty(here)) { var was = here; await Make(HOME, true); Shut(was); } answer = Ok(); }
      else if (cmd == "show") { var t = await Hands(lane, who); if (t.Url == "about:blank" && S(m, "url") != "") Go(t, S(m, "url")); Front(t); Bring(); answer = Ok(); }
      else if (cmd == "watch") { await Watch(true.Equals(m["on"])); answer = Ok(); }
      else if (cmd == "signed") { var yes = new List<string>(); foreach (var x in SIGNED) foreach (var c in await (await Of(who)).CookieManager.GetCookiesAsync("https://www." + x[0] + "/")) if (c.Name == x[1] && c.Value.Length > 0 && !c.Value.StartsWith("lo_") && c.Value != "0") { yes.Add(x[0]); break; } answer = new Dictionary<string, object> { { "ok", true }, { "sites", yes } }; }
      else if (cmd == "keep") { if (m.ContainsKey("on")) { keeps = true.Equals(m["on"]); File.WriteAllText(KEEPS, keeps ? "1" : "0"); foreach (var t in tabs) if (t.View.CoreWebView2 != null) t.View.CoreWebView2.Settings.IsPasswordAutosaveEnabled = keeps; } answer = new Dictionary<string, object> { { "ok", true }, { "on", keeps } }; } // passwords: kept by WebView2, locked with the Windows account; this program and the server never see them
      else if (cmd == "start") { using (var k = Registry.CurrentUser.CreateSubKey(RUN)) { if (m.ContainsKey("on")) { if (true.Equals(m["on"])) k.SetValue("aicoworkerr", "\"" + Application.ExecutablePath + "\" --quiet"); else k.DeleteValue("aicoworkerr", false); } answer = new Dictionary<string, object> { { "ok", true }, { "on", k.GetValue("aicoworkerr") != null } }; } }
    } catch (Exception x) { if (mine != null) mine.World = 0; answer = No(x.Message); }
    try { panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new Dictionary<string, object> { { "id", m.ContainsKey("id") ? m["id"] : 0 }, { "answer", answer } })); } catch { }
  }
  /* every job has a tab of its own: an empty one when there is one, else a new one behind the person's */
  readonly Dictionary<string, Task<Tab>> making = new Dictionary<string, Task<Tab>>();
  async Task<Tab> Hands(string lane, string who) {
    if (lane == "") lane = "job"; var t = tabs.Find(delegate(Tab x) { return x.Lane == lane; }); if (t != null && t.View.CoreWebView2 != null) return t; Task<Tab> m; if (making.TryGetValue(lane, out m)) return await m; if (tabs.FindAll(delegate(Tab x) { return x.Lane != ""; }).Count >= 5) throw new Exception("too many jobs at once");
    if (here != null && here != shown && here.Lane == "" && here.Profile == who && Empty(here) && here.View.CoreWebView2 != null) { here.Lane = lane; Order(); return here; }
    making[lane] = m = Make("about:blank", false, lane, who); try { return await m; } finally { making.Remove(lane); }
  }
  async Task Working(Tab t, bool on) { if (t.Busy == on || t.View.CoreWebView2 == null) return; t.Busy = on; Tell(); try { await Cdp(t, "Page.setInterceptFileChooserDialog", new { enabled = on }); await Cdp(t, "Emulation.setFocusEmulationEnabled", new { enabled = on }); if (on) { await Cdp(t, "DOM.enable", null); await Cdp(t, "Overlay.enable", null); } else await Cdp(t, "Overlay.disable", null); } catch { } }
  /* a small picture of the page, for the AI to see what words do not tell. The panel asks only when no private box is on it */
  async Task<object> Shot(Tab t) { var v = t.View; var w = Math.Max(1, v.Width / zoom); var r = await Cdp(t, "Page.captureScreenshot", new { format = "jpeg", quality = 45, clip = new { x = 0, y = 0, width = w, height = Math.Max(1, v.Height / zoom), scale = Math.Min(1, 860 / w) / zoom } }); return new Dictionary<string, object> { { "ok", true }, { "shot", S(r, "data") } }; }
  /* "Show me": the person does the job once in the tab in front. page.js names each press and each filled box; private boxes are left out */
  async Task Watch(bool on) {
    var t = on ? here : shown; if (t == null || on == (shown != null)) return; if (on) {
      shown = t; await Cdp(t, "Page.enable", null); await Cdp(t, "Runtime.enable", null); await Cdp(t, "Runtime.addBinding", new { name = "acwTell", executionContextName = "acw" });
      watchId = S(await Cdp(t, "Page.addScriptToEvaluateOnNewDocument", new { source = script + "\nacw.watch(true);", worldName = "acw" }), "identifier"); if (!Empty(t)) { t.World = 0; await Ask(t, "acw.watch(true)"); }
    } else { shown = null; try { await Cdp(t, "Page.removeScriptToEvaluateOnNewDocument", new { identifier = watchId }); if (!Empty(t)) await Ask(t, "acw.watch(false)"); await Cdp(t, "Runtime.removeBinding", new { name = "acwTell" }); await Cdp(t, "Runtime.disable", null); } catch { } }
    Order(); Tell();
  }
  static string S(Dictionary<string, object> m, string k) { object v; return m != null && m.TryGetValue(k, out v) && v != null ? v.ToString() : ""; }
  static Dictionary<string, object> Ok() { return new Dictionary<string, object> { { "ok", true } }; } static Dictionary<string, object> No(string why) { return new Dictionary<string, object> { { "ok", false }, { "why", why } }; }
  static bool Good(object r) { var d = r as Dictionary<string, object>; return d != null && true.Equals(d["ok"]); }

  async Task<Dictionary<string, object>> Cdp(Tab tab, string what, object with) { var t = tab.View.CoreWebView2.CallDevToolsProtocolMethodAsync(what, json.Serialize(with ?? new { })); if (await Task.WhenAny(t, Task.Delay(20000)) != t) throw new Exception("the page does not answer"); return json.Deserialize<Dictionary<string, object>>(await t); }
  async Task Settled(Tab t) {
    var end = DateTime.Now.AddSeconds(20); await Task.Delay(t.Quick ? 30 : 160);
    for (var n = 0; n < 4; n++) { while (t.Loading && DateTime.Now < end) await Task.Delay(60); if (!t.View.CoreWebView2.Source.StartsWith("http") || Good(await Ask(t, "acw.calm(" + (t.Quick ? "120,500)" : "320,2200)"))) && !t.Loading) return; } // a press may open another page a moment later: then that one is waited for
  }
  /* our own functions, in a world beside the page's: the page can neither see nor change them */
  async Task<object> Ask(Tab t, string call) {
    if (t.World == 0) { var tree = (Dictionary<string, object>)(await Cdp(t, "Page.getFrameTree", null))["frameTree"]; var id = S((Dictionary<string, object>)tree["frame"], "id"); var made = Convert.ToInt32((await Cdp(t, "Page.createIsolatedWorld", new { frameId = id, worldName = "acw" }))["executionContextId"]); await Cdp(t, "Runtime.evaluate", new { expression = script, contextId = made }); t.World = made; }
    Dictionary<string, object> r; try { r = await Cdp(t, "Runtime.evaluate", new { expression = call, contextId = t.World, returnByValue = true, awaitPromise = true }); } catch (Exception) { t.World = 0; return No("the page has changed"); }
    if (r.ContainsKey("exceptionDetails")) return No("the page could not be read"); object v; return ((Dictionary<string, object>)r["result"]).TryGetValue("value", out v) ? v : null;
  }
  async Task<object> Look(Tab t) {
    await Settled(t); if (!t.View.CoreWebView2.Source.StartsWith("http")) return new { url = "", title = "An empty tab", text = "Nothing is open yet.", els = new object[0] };
    for (var n = 0; n < 6; n++) { var p = await Ask(t, "acw.look()") as Dictionary<string, object>; if (p != null && p.ContainsKey("els") && (S(p, "text").Length > 60 || n == 5)) return p; t.World = 0; await Task.Delay(700); } return No("the page could not be read");
  }
  async Task<object> Do(Tab t, Dictionary<string, object> m) {
    var act = S(m, "act"); var refer = 0; int.TryParse(S(m, "ref"), out refer); t.Quick = false; object r;
    switch (act) {
      case "wait": await Task.Delay(1200); return Ok();
      case "open": if (!S(m, "url").StartsWith("https://") && !S(m, "url").StartsWith(APP)) return No("only https addresses are opened"); t.Loading = true; t.View.CoreWebView2.Navigate(S(m, "url")); return Ok();
      case "back": if (!t.View.CoreWebView2.CanGoBack) return No("there is nothing to go back to"); t.View.CoreWebView2.GoBack(); return Ok();
      case "scroll": return await Ask(t, "acw.scroll(" + json.Serialize(S(m, "dir")) + ")");
    }
    if (!Good(r = await Ask(t, "acw.check(" + json.Serialize(m) + ")"))) return r;
    if (m.ContainsKey("before") && m["before"] != null) { var b = (Dictionary<string, object>)m["before"]; if (!Good(r = await Type(t, Convert.ToInt32(b["ref"]), S(b, "text")))) return r; }
    if (act == "type") r = await Type(t, refer, S(m, "text")); else if (act == "choose") r = await Ask(t, "acw.pick(" + refer + "," + json.Serialize(S(m, "text")) + ")"); else if (act == "press") { if (!Good(r = await Ask(t, "acw.check(" + json.Serialize(new { @ref = refer }) + ")"))) return r; await Key(t, S(m, "key") == "Escape" ? "Escape" : "Enter"); r = Ok(); } else if (act == "click") r = await Tap(t, refer); else r = No("that is not possible");
    t.Quick = act == "type" || act == "choose"; return r; // filling a box changes little: no need to wait for the page
  }
  async Task<object> Tap(Tab t, int refer) {
    var s = await Ask(t, "acw.spot(" + refer + ")"); if (!Good(s)) return s; var d = (Dictionary<string, object>)s; if (!true.Equals(d["free"])) return await Ask(t, "acw.push(" + refer + ")"); // something lies over it: pressed from inside the page
    var x = Convert.ToDouble(d["x"]); var y = Convert.ToDouble(d["y"]); await Point_(t, d); await Cdp(t, "Input.dispatchMouseEvent", new { type = "mouseMoved", x, y }); await Cdp(t, "Input.dispatchMouseEvent", new { type = "mousePressed", x, y, button = "left", clickCount = 1 }); await Cdp(t, "Input.dispatchMouseEvent", new { type = "mouseReleased", x, y, button = "left", clickCount = 1 }); return Ok();
  }
  /* the person sees where it presses: drawn over the page by the browser, not in it */
  async Task Point_(Tab t, Dictionary<string, object> d) { try { await Cdp(t, "Overlay.highlightRect", new { x = Convert.ToInt32(d["l"]) - 4, y = Convert.ToInt32(d["t"]) - 4, width = Convert.ToInt32(d["w"]) + 8, height = Convert.ToInt32(d["h"]) + 8, color = new { r = 47, g = 104, b = 255, a = 0.22 }, outlineColor = new { r = 47, g = 104, b = 255, a = 1 } }); await Task.Delay(140); await Cdp(t, "Overlay.hideHighlight", null); } catch { } }
  async Task<object> Type(Tab t, int refer, string words) {
    var s = await Tap(t, refer); if (!Good(s)) return s; await Task.Delay(90); s = await Ask(t, "acw.ready(" + refer + ")"); if (!Good(s)) return s; await Task.Delay(30);
    if (!true.Equals(((Dictionary<string, object>)s)["empty"])) { await Key(t, "Backspace"); await Task.Delay(30); } if (words.Length > 0) await Cdp(t, "Input.insertText", new { text = words }); await Task.Delay(140); return await Ask(t, "acw.has(" + refer + "," + json.Serialize(words) + ")");
  }
  async Task Key(Tab t, string key) { var code = key == "Enter" ? 13 : key == "Escape" ? 27 : 8; var text = key == "Enter" ? "\r" : ""; await Cdp(t, "Input.dispatchKeyEvent", new { type = text == "" ? "rawKeyDown" : "keyDown", key, code = key, windowsVirtualKeyCode = code, text }); await Cdp(t, "Input.dispatchKeyEvent", new { type = "keyUp", key, code = key, windowsVirtualKeyCode = code }); }
}
