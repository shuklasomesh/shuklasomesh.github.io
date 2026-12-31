// The aicoworkerr browser: a normal browser on the right, the coworker's panel on the left.
// The person signs in to their accounts here once. The sign-ins stay in this program's own folder on this computer, kept by Microsoft's WebView2.
// The panel (aicoworkerr.si/orbit/browser.html) can ask for four things only: look at the page, make one move, open a page for the person, start with Windows.
// It cannot run code in a page, and no other website can ask for anything.
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.IO; using System.Reflection; using System.Threading; using System.Threading.Tasks; using System.Web.Script.Serialization; using System.Windows.Forms;
using Microsoft.Web.WebView2.Core; using Microsoft.Web.WebView2.WinForms; using Microsoft.Win32;
[assembly: AssemblyTitle("aicoworkerr browser")] [assembly: AssemblyProduct("aicoworkerr browser")] [assembly: AssemblyCompany("aicoworkerr")] [assembly: AssemblyVersion("1.0.0.0")]

static class Program {
  [STAThread] static void Main(string[] args) {
    bool first; using (var one = new Mutex(true, "aicoworkerr-browser", out first)) {
      if (!first) { try { EventWaitHandle.OpenExisting("aicoworkerr-browser-show").Set(); } catch { } return; }
      try { SetProcessDPIAware(); } catch { }
      Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new Browser(Array.IndexOf(args, "--quiet") >= 0));
    }
  }
  [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SetProcessDPIAware();
}

class Browser : Form {
#if TEST
  const string APP = "http://localhost:4179/orbit/", DATA = "aicoworkerr-browser-test"; // only for trying it out against a server on this computer
#else
  const string APP = "https://aicoworkerr.si/orbit/", DATA = "aicoworkerr-browser";
#endif
  const string PANEL = APP + "browser.html", HOME = APP + "start.html", RUN = @"Software\Microsoft\Windows\CurrentVersion\Run";
  readonly WebView2 panel = new WebView2(), page = new WebView2(); readonly TextBox where = new TextBox(); readonly NotifyIcon tray = new NotifyIcon(); readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 8000000 };
  readonly EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, "aicoworkerr-browser-show"); readonly string script; readonly Label busyMark = new Label();
  int world; bool loading, working, quit, quiet, hidden; DateTime moved = DateTime.MinValue; Rectangle place;

  public Browser(bool startQuiet) {
    quiet = startQuiet; Text = "aicoworkerr"; try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { } Font = new Font("Segoe UI", 10f); BackColor = Color.FromArgb(250, 250, 250);
    using (var s = new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("page.js"))) script = s.ReadToEnd();
    var area = Screen.PrimaryScreen.WorkingArea; Size = new Size(Math.Min(1440, area.Width - 40), Math.Min(900, area.Height - 40)); StartPosition = FormStartPosition.CenterScreen; MinimumSize = new Size(900, 560);
    var bar = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 48, Padding = new Padding(8, 8, 8, 0), WrapContents = false, BackColor = Color.White };
    bar.Controls.Add(Press("\u2190", "Back", delegate { if (page.CoreWebView2 != null && page.CoreWebView2.CanGoBack) page.CoreWebView2.GoBack(); })); bar.Controls.Add(Press("\u2192", "Forward", delegate { if (page.CoreWebView2 != null && page.CoreWebView2.CanGoForward) page.CoreWebView2.GoForward(); })); bar.Controls.Add(Press("\u21BB", "Load again", delegate { if (page.CoreWebView2 != null) page.CoreWebView2.Reload(); }));
    where.Width = 620; where.Margin = new Padding(6, 3, 6, 0); where.AccessibleName = "Address"; where.KeyDown += delegate(object o, KeyEventArgs e) { if (e.KeyCode != Keys.Enter) return; e.SuppressKeyPress = true; Open(where.Text); }; bar.Controls.Add(where);
    busyMark.AutoSize = true; busyMark.Margin = new Padding(6, 7, 0, 0); busyMark.ForeColor = Color.FromArgb(47, 91, 234); bar.Controls.Add(busyMark);
    var split = new SplitContainer { Dock = DockStyle.Fill, FixedPanel = FixedPanel.Panel1, SplitterWidth = 5 }; panel.Dock = page.Dock = DockStyle.Fill; split.Panel1.Controls.Add(panel); split.Panel2.Controls.Add(page); split.Panel2.Controls.Add(bar); Controls.Add(split);
    var menu = new ContextMenuStrip(); menu.Items.Add("Open", null, delegate { Bring(); }); menu.Items.Add("Close the browser. Nothing runs then", null, delegate { quit = true; Close(); }); tray.Icon = Icon; tray.Text = "aicoworkerr"; tray.ContextMenuStrip = menu; tray.Visible = true; tray.DoubleClick += delegate { Bring(); };
    Load += async delegate { split.Panel1MinSize = 300; split.SplitterDistance = Math.Min(420, Width / 3); bar.Resize += delegate { where.Width = Math.Max(200, bar.Width - 330); }; where.Width = Math.Max(200, bar.Width - 330); try { await Begin(); } catch (Exception e) { Trouble(e); } };
    FormClosing += delegate(object o, FormClosingEventArgs e) { if (quit || e.CloseReason != CloseReason.UserClosing) { tray.Visible = false; return; } e.Cancel = true; Away(); };
    new Thread(delegate() { while (true) { show.WaitOne(); try { BeginInvoke((Action)Bring); } catch { return; } } }) { IsBackground = true }.Start();
  }
  Button Press(string sign, string name, EventHandler go) { var b = new Button { Text = sign, Width = 40, Height = 32, FlatStyle = FlatStyle.Flat, AccessibleName = name, Margin = new Padding(0, 0, 4, 0) }; b.FlatAppearance.BorderSize = 0; b.Click += go; new ToolTip().SetToolTip(b, name); return b; }
  void Trouble(Exception e) { if (e is WebView2RuntimeNotFoundException) { MessageBox.Show("This needs Microsoft's WebView2, which most Windows computers have. The page to get it opens now.", "aicoworkerr"); Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/consumer/"); } else MessageBox.Show(e.Message, "aicoworkerr"); quit = true; Close(); }

  /* closed with the cross it goes on working: the window moves off the screen, because a hidden page stops drawing and then nothing can be pressed */
  void Away() { if (hidden) return; hidden = true; if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal; place = Bounds; ShowInTaskbar = false; Location = new Point(-20000, -20000); if (!quiet) tray.ShowBalloonTip(4000, "aicoworkerr goes on working", "You find it next to the clock. Close it there when you want it to stop.", ToolTipIcon.Info); quiet = false; }
  void Bring() { if (hidden) { hidden = false; ShowInTaskbar = true; Bounds = place; } if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); }

  async Task Begin() {
    var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), DATA);
    var env = await CoreWebView2Environment.CreateAsync(null, folder, new CoreWebView2EnvironmentOptions("--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"));
    await panel.EnsureCoreWebView2Async(env); await page.EnsureCoreWebView2Async(env); var p = panel.CoreWebView2; var w = page.CoreWebView2;
    p.WebMessageReceived += OnPanel; p.NewWindowRequested += delegate(object o, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; Open(e.Uri); };
    p.NavigationStarting += delegate(object o, CoreWebView2NavigationStartingEventArgs e) { if (!e.Uri.StartsWith(APP)) { e.Cancel = true; Open(e.Uri); } }; // only our own app lives in the panel
    p.Settings.AreDevToolsEnabled = false; w.Settings.IsWebMessageEnabled = false; w.Settings.AreDefaultScriptDialogsEnabled = false;
    w.NavigationStarting += delegate { loading = true; world = 0; }; w.NavigationCompleted += delegate { loading = false; }; w.SourceChanged += delegate { if (!where.Focused) where.Text = w.Source; };
    w.NewWindowRequested += delegate(object o, CoreWebView2NewWindowRequestedEventArgs e) { if (e.WindowFeatures.HasSize && !working) return; e.Handled = true; Open(e.Uri); }; // a small window for signing in stays a window
    w.ScriptDialogOpening += delegate(object o, CoreWebView2ScriptDialogOpeningEventArgs e) { if (e.Kind == CoreWebView2ScriptDialogKind.Beforeunload) { e.Accept(); return; } if (working) return; if (e.Kind == CoreWebView2ScriptDialogKind.Alert) MessageBox.Show(this, e.Message, w.DocumentTitle); else if (e.Kind == CoreWebView2ScriptDialogKind.Confirm && MessageBox.Show(this, e.Message, w.DocumentTitle, MessageBoxButtons.OKCancel) == DialogResult.OK) e.Accept(); };
    w.DownloadStarting += delegate(object o, CoreWebView2DownloadStartingEventArgs e) { if (working) e.Cancel = true; }; w.PermissionRequested += delegate(object o, CoreWebView2PermissionRequestedEventArgs e) { if (working) e.State = CoreWebView2PermissionState.Deny; };
    w.ProcessFailed += delegate { world = 0; loading = false; };
    w.Navigate(HOME); p.Navigate(PANEL); if (quiet) Away();
  }
  void Open(string to) { to = (to ?? "").Trim(); if (to.Length == 0 || page.CoreWebView2 == null) return; Uri u; if (!to.Contains("://")) to = to.Contains(".") && !to.Contains(" ") ? "https://" + to : "https://www.google.com/search?q=" + Uri.EscapeDataString(to); if (Uri.TryCreate(to, UriKind.Absolute, out u) && (u.Scheme == "https" || u.Scheme == "http")) page.CoreWebView2.Navigate(u.AbsoluteUri); }

  /* ---------- what the panel may ask for ---------- */
  async void OnPanel(object o, CoreWebView2WebMessageReceivedEventArgs e) {
    if (e.Source.Split('?', '#')[0] != PANEL) return; Dictionary<string, object> m; try { m = json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson); } catch { return; }
    object answer = null; var cmd = S(m, "cmd"); try {
      if (cmd == "look") answer = await Look();
      else if (cmd == "do") { Working(true); answer = await Do(m["move"] as Dictionary<string, object>); }
      else if (cmd == "rest") { Working(false); answer = Ok(); }
      else if (cmd == "open") { Working(false); Open(S(m, "url")); answer = Ok(); }
      else if (cmd == "start") { using (var k = Registry.CurrentUser.CreateSubKey(RUN)) { if (m.ContainsKey("on")) { if (true.Equals(m["on"])) k.SetValue("aicoworkerr", "\"" + Application.ExecutablePath + "\" --quiet"); else k.DeleteValue("aicoworkerr", false); } answer = new Dictionary<string, object> { { "ok", true }, { "on", k.GetValue("aicoworkerr") != null } }; } }
    } catch (Exception x) { world = 0; answer = No(x.Message); }
    try { panel.CoreWebView2.PostWebMessageAsJson(json.Serialize(new Dictionary<string, object> { { "id", m.ContainsKey("id") ? m["id"] : 0 }, { "answer", answer } })); } catch { }
  }
  async void Working(bool on) { if (working == on) return; working = on; busyMark.Text = on ? "\u25CF working" : ""; try { await Cdp("Page.setInterceptFileChooserDialog", new { enabled = on }); } catch { } }
  static string S(Dictionary<string, object> m, string k) { object v; return m != null && m.TryGetValue(k, out v) && v != null ? v.ToString() : ""; }
  static Dictionary<string, object> Ok() { return new Dictionary<string, object> { { "ok", true } }; } static Dictionary<string, object> No(string why) { return new Dictionary<string, object> { { "ok", false }, { "why", why } }; }
  static bool Good(object r) { var d = r as Dictionary<string, object>; return d != null && true.Equals(d["ok"]); }

  async Task<Dictionary<string, object>> Cdp(string what, object with) { var t = page.CoreWebView2.CallDevToolsProtocolMethodAsync(what, json.Serialize(with ?? new { })); if (await Task.WhenAny(t, Task.Delay(20000)) != t) throw new Exception("the page does not answer"); return json.Deserialize<Dictionary<string, object>>(await t); }
  async Task Settled() { var end = DateTime.Now.AddSeconds(20); await Task.Delay(250); while (loading && DateTime.Now < end) await Task.Delay(150); var rest = moved.AddMilliseconds(1400) - DateTime.Now; if (rest.TotalMilliseconds > 0) await Task.Delay(rest); }
  /* our own functions, in a world beside the page's: the page can neither see nor change them */
  async Task<object> Ask(string call) {
    if (world == 0) { var tree = (Dictionary<string, object>)(await Cdp("Page.getFrameTree", null))["frameTree"]; var id = S((Dictionary<string, object>)tree["frame"], "id"); var made = Convert.ToInt32((await Cdp("Page.createIsolatedWorld", new { frameId = id, worldName = "acw" }))["executionContextId"]); await Cdp("Runtime.evaluate", new { expression = script, contextId = made }); world = made; }
    Dictionary<string, object> r; try { r = await Cdp("Runtime.evaluate", new { expression = call, contextId = world, returnByValue = true, awaitPromise = true }); } catch (Exception) { world = 0; return No("the page has changed"); }
    if (r.ContainsKey("exceptionDetails")) return No("the page could not be read"); object v; return ((Dictionary<string, object>)r["result"]).TryGetValue("value", out v) ? v : null;
  }
  async Task<object> Look() {
    await Settled(); if (!page.CoreWebView2.Source.StartsWith("http")) return new { url = "", title = "An empty tab", text = "Nothing is open yet.", els = new object[0] };
    for (var n = 0; n < 6; n++) { var p = await Ask("acw.look()") as Dictionary<string, object>; if (p != null && p.ContainsKey("els") && (S(p, "text").Length > 60 || n == 5)) return p; world = 0; await Task.Delay(700); } return No("the page could not be read");
  }
  async Task<object> Do(Dictionary<string, object> m) {
    var act = S(m, "act"); var refer = 0; int.TryParse(S(m, "ref"), out refer); moved = DateTime.Now; object r;
    switch (act) {
      case "wait": await Task.Delay(1200); return Ok();
      case "open": if (!S(m, "url").StartsWith("https://") && !S(m, "url").StartsWith(APP)) return No("only https addresses are opened"); loading = true; page.CoreWebView2.Navigate(S(m, "url")); return Ok();
      case "back": if (!page.CoreWebView2.CanGoBack) return No("there is nothing to go back to"); page.CoreWebView2.GoBack(); return Ok();
      case "scroll": return await Ask("acw.scroll(" + json.Serialize(S(m, "dir")) + ")");
    }
    if (!Good(r = await Ask("acw.check(" + json.Serialize(m) + ")"))) return r;
    if (m.ContainsKey("before") && m["before"] != null) { var b = (Dictionary<string, object>)m["before"]; if (!Good(r = await Type(Convert.ToInt32(b["ref"]), S(b, "text")))) return r; }
    if (act == "type") r = await Type(refer, S(m, "text")); else if (act == "choose") r = await Ask("acw.pick(" + refer + "," + json.Serialize(S(m, "text")) + ")"); else if (act == "press") { if (!Good(r = await Ask("acw.check(" + json.Serialize(new { @ref = refer }) + ")"))) return r; await Key(S(m, "key") == "Escape" ? "Escape" : "Enter"); r = Ok(); } else if (act == "click") r = await Tap(refer); else r = No("that is not possible");
    moved = DateTime.Now; return r;
  }
  async Task<object> Tap(int refer) {
    var s = await Ask("acw.spot(" + refer + ")"); if (!Good(s)) return s; var d = (Dictionary<string, object>)s; if (!true.Equals(d["free"])) return await Ask("acw.push(" + refer + ")"); // something lies over it: pressed from inside the page
    var x = Convert.ToDouble(d["x"]); var y = Convert.ToDouble(d["y"]); await Cdp("Input.dispatchMouseEvent", new { type = "mouseMoved", x, y }); await Cdp("Input.dispatchMouseEvent", new { type = "mousePressed", x, y, button = "left", clickCount = 1 }); await Cdp("Input.dispatchMouseEvent", new { type = "mouseReleased", x, y, button = "left", clickCount = 1 }); return Ok();
  }
  async Task<object> Type(int refer, string words) {
    var s = await Tap(refer); if (!Good(s)) return s; await Task.Delay(250); s = await Ask("acw.ready(" + refer + ")"); if (!Good(s)) return s; await Task.Delay(120);
    if (!true.Equals(((Dictionary<string, object>)s)["empty"])) { await Key("Backspace"); await Task.Delay(80); } if (words.Length > 0) await Cdp("Input.insertText", new { text = words }); await Task.Delay(350); return await Ask("acw.has(" + refer + "," + json.Serialize(words) + ")");
  }
  async Task Key(string key) { var code = key == "Enter" ? 13 : key == "Escape" ? 27 : 8; var text = key == "Enter" ? "\r" : ""; await Cdp("Input.dispatchKeyEvent", new { type = text == "" ? "rawKeyDown" : "keyDown", key, code = key, windowsVirtualKeyCode = code, text }); await Cdp("Input.dispatchKeyEvent", new { type = "keyUp", key, code = key, windowsVirtualKeyCode = code }); }
}
