using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace MeshPlus.Windows;

internal sealed class MainForm : Form
{
    private const string AppVersion = "2.0.0";
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string RunValue = "MESH+";

    private readonly string[] _startupArgs;
    private readonly bool _startHidden;
    private string? _pendingDeepLink;

    private MeshServer? _server;
    private WebView2? _webView;
    private Label? _splash;
    private NotifyIcon? _tray;
    private ToolStripMenuItem? _autoStartItem;
    private bool _webViewReady;
    private bool _exiting;
    private bool _trayHintShown;

    private Form? _printForm;
    private WebView2? _printView;
    private bool _printNavigating;
    private string _printTitle = "MESH+";

    public MainForm(string[] args)
    {
        _startupArgs = args ?? Array.Empty<string>();
        _startHidden = _startupArgs.Any(a =>
            a.Equals("--autostart", StringComparison.OrdinalIgnoreCase) ||
            a.Equals("--minimized", StringComparison.OrdinalIgnoreCase));
        foreach (var arg in _startupArgs)
        {
            if (arg.StartsWith("dnevnik-mes://", StringComparison.OrdinalIgnoreCase))
            {
                _pendingDeepLink = arg;
                break;
            }
        }

        Text = $"MESH+ {AppVersion}";
        Width = 1320;
        Height = 880;
        MinimumSize = new Size(900, 620);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(13, 15, 18);
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { /* default icon */ }
        if (Icon == null) Icon = SystemIcons.Application;

        _splash = new Label
        {
            Dock = DockStyle.Fill,
            Text = "MESH+",
            ForeColor = Color.White,
            BackColor = Color.FromArgb(13, 15, 18),
            Font = new Font("Segoe UI", 34, FontStyle.Bold),
            TextAlign = ContentAlignment.MiddleCenter,
        };
        Controls.Add(_splash);

        SetUpTray();
        EnsureProtocolRegistered();

        Load += async (_, _) => await InitializeAsync();
        FormClosing += OnFormClosing;
        Resize += (_, _) =>
        {
            if (WindowState == FormWindowState.Minimized)
            {
                Hide();
                ShowInTaskbar = false;
            }
        };
    }

    private void SetUpTray()
    {
        var menu = new ContextMenuStrip();
        menu.Items.Add("Открыть MESH+", null, (_, _) => ShowMainWindow());
        menu.Items.Add(new ToolStripSeparator());
        _autoStartItem = new ToolStripMenuItem("Запускать при входе в Windows")
        {
            Checked = IsAutoStartEnabled(),
        };
        _autoStartItem.Click += (_, _) => SetAutoStart(!IsAutoStartEnabled());
        menu.Items.Add(_autoStartItem);
        menu.Items.Add(new ToolStripMenuItem("Настройки напоминаний", null, (_, _) =>
        {
            ShowMainWindow();
            _ = OpenReminderSettingsAsync();
        }));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Выход", null, (_, _) => ExitApplication());

        _tray = new NotifyIcon
        {
            Icon = Icon ?? SystemIcons.Application,
            Text = "MESH+",
            Visible = true,
            ContextMenuStrip = menu,
        };
        _tray.DoubleClick += (_, _) => ShowMainWindow();
    }

    private async Task InitializeAsync()
    {
        try
        {
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(255, 13, 15, 18),
                Visible = false,
            };
            Controls.Add(_webView);
            _webView.BringToFront();

            var webViewData = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MESH+", "WebView2");
            Directory.CreateDirectory(webViewData);

            CoreWebView2Environment environment;
            try
            {
                environment = await CoreWebView2Environment.CreateAsync(null, webViewData);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Не удалось запустить компонент WebView2.\n\n" +
                    "Установи Microsoft Edge WebView2 Runtime (он уже есть в Windows 11 и обновлённом Windows 10):\n" +
                    "https://go.microsoft.com/fwlink/p/?LinkId=2124703\n\n" + ex.Message,
                    "MESH+", MessageBoxButtons.OK, MessageBoxIcon.Error);
                ExitApplication();
                return;
            }

            await _webView.EnsureCoreWebView2Async(environment);
            var core = _webView.CoreWebView2;

            core.Settings.AreDefaultContextMenusEnabled = true;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = true;
            core.Settings.AreBrowserAcceleratorKeysEnabled = true;
            core.Settings.IsPinchZoomEnabled = true;

            core.WebMessageReceived += OnWebMessageReceived;
            core.NewWindowRequested += OnNewWindowRequested;
            core.DownloadStarting += OnDownloadStarting;

            await core.AddScriptToExecuteOnDocumentCreatedAsync(@"
                window.__meshPrint = function (title, html) {
                  try {
                    window.chrome.webview.postMessage(JSON.stringify({
                      type: 'print',
                      title: String(title || 'MESH+'),
                      html: String(html || '')
                    }));
                  } catch (e) { /* ignore */ }
                };
            ");

            _server = new MeshServer();
            await _server.StartAsync();

            _webViewReady = true;
            core.Navigate(_server.BaseUrl + "/");

            if (_startHidden)
            {
                BeginInvoke(new Action(() =>
                {
                    Hide();
                    ShowInTaskbar = false;
                }));
            }

            if (!string.IsNullOrEmpty(_pendingDeepLink))
            {
                var link = _pendingDeepLink;
                _pendingDeepLink = null;
                _ = HandleDeepLinkAsync(link);
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                "Не удалось запустить MESH+.\n\n" + ex.Message,
                "MESH+", MessageBoxButtons.OK, MessageBoxIcon.Error);
            ExitApplication();
        }
    }

    private void OnFormClosing(object? sender, FormClosingEventArgs e)
    {
        if (!_exiting && e.CloseReason == CloseReason.UserClosing)
        {
            e.Cancel = true;
            Hide();
            ShowInTaskbar = false;
            if (!_trayHintShown && _tray != null)
            {
                _trayHintShown = true;
                try
                {
                    _tray.BalloonTipTitle = "MESH+ работает в фоне";
                    _tray.BalloonTipText = "Напоминания о контрольных продолжат приходить. Двойной клик по значку откроет приложение.";
                    _tray.ShowBalloonTip(5000);
                }
                catch { /* ignore */ }
            }
            return;
        }
        Cleanup();
    }

    private void Cleanup()
    {
        try { _tray?.Dispose(); } catch { /* ignore */ }
        _tray = null;
        try { _webView?.Dispose(); } catch { /* ignore */ }
        try { _printView?.Dispose(); } catch { /* ignore */ }
        try { _printForm?.Dispose(); } catch { /* ignore */ }
        _server?.Dispose();
        _server = null;
    }

    private void ExitApplication()
    {
        _exiting = true;
        Cleanup();
        Application.Exit();
    }

    private void ShowMainWindow()
    {
        if (!Visible) Show();
        ShowInTaskbar = true;
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
        BringToFront();
    }

    public void HandleExternalArgs(string payload)
    {
        var args = (payload ?? string.Empty)
            .Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries);
        var link = args.FirstOrDefault(a => a.StartsWith("dnevnik-mes://", StringComparison.OrdinalIgnoreCase));
        if (link == null)
        {
            ShowMainWindow();
            return;
        }
        _ = HandleDeepLinkAsync(link);
    }

    private async Task HandleDeepLinkAsync(string link)
    {
        ShowMainWindow();
        if (!_webViewReady || _server == null || _webView?.CoreWebView2 == null)
        {
            _pendingDeepLink = link;
            return;
        }
        try
        {
            using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(110) };
            var json = JsonSerializer.Serialize(new { url = link });
            using var content = new StringContent(json, Encoding.UTF8, "application/json");
            using var response = await http.PostAsync(_server.BaseUrl + "/api/auth/complete", content);
            _webView.CoreWebView2.Reload();
        }
        catch
        {
            // The user can still paste the callback link manually in the app.
        }
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string raw;
        try { raw = e.TryGetWebMessageAsString(); }
        catch { return; }
        if (string.IsNullOrWhiteSpace(raw)) return;

        try
        {
            using var doc = JsonDocument.Parse(raw);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return;
            var type = root.TryGetProperty("type", out var typeProp) ? typeProp.GetString() ?? string.Empty : string.Empty;

            switch (type)
            {
                case "copy":
                {
                    var text = root.TryGetProperty("text", out var textProp) ? textProp.GetString() ?? string.Empty : string.Empty;
                    BeginInvoke(new Action(() =>
                    {
                        try { Clipboard.SetText(text); } catch { /* clipboard busy */ }
                    }));
                    break;
                }
                case "notify":
                {
                    var title = root.TryGetProperty("title", out var titleProp) ? titleProp.GetString() ?? "MESH+" : "MESH+";
                    var body = root.TryGetProperty("body", out var bodyProp) ? bodyProp.GetString() ?? string.Empty : string.Empty;
                    BeginInvoke(new Action(() => ShowNotification(title, body)));
                    break;
                }
                case "print":
                {
                    var title = root.TryGetProperty("title", out var titleProp) ? titleProp.GetString() ?? "MESH+" : "MESH+";
                    var html = root.TryGetProperty("html", out var htmlProp) ? htmlProp.GetString() ?? string.Empty : string.Empty;
                    BeginInvoke(new Action(() => PrintHtml(title, html)));
                    break;
                }
                case "openExternal":
                {
                    var url = root.TryGetProperty("url", out var urlProp) ? urlProp.GetString() ?? string.Empty : string.Empty;
                    OpenExternal(url);
                    break;
                }
                case "activate":
                    BeginInvoke(new Action(ShowMainWindow));
                    break;
            }
        }
        catch
        {
            // Malformed bridge message — ignore.
        }
    }

    private void ShowNotification(string title, string body)
    {
        if (_tray == null) return;
        try
        {
            _tray.BalloonTipTitle = string.IsNullOrWhiteSpace(title) ? "MESH+" : title;
            _tray.BalloonTipText = body ?? string.Empty;
            _tray.BalloonTipIcon = ToolTipIcon.Info;
            _tray.ShowBalloonTip(8000);
        }
        catch { /* ignore */ }
    }

    private static void OpenExternal(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return;
        if (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) return;
        try { Process.Start(new ProcessStartInfo(uri.ToString()) { UseShellExecute = true }); } catch { /* ignore */ }
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri)) return;
        if (uri.IsLoopback && _webView?.CoreWebView2 != null)
        {
            _webView.CoreWebView2.Navigate(uri.ToString());
            return;
        }
        if (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
        {
            try { Process.Start(new ProcessStartInfo(uri.ToString()) { UseShellExecute = true }); } catch { /* ignore */ }
        }
    }

    private void OnDownloadStarting(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        // Let WebView2 show its standard download UI and save into the user's Downloads folder.
        try
        {
            var downloads = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
            if (Directory.Exists(downloads) && string.IsNullOrEmpty(e.ResultFilePath))
            {
                var name = Path.GetFileName(e.DownloadOperation.ResultFilePath);
                if (!string.IsNullOrWhiteSpace(name))
                    e.ResultFilePath = Path.Combine(downloads, name);
            }
        }
        catch { /* default path is fine */ }
    }

    private async Task OpenReminderSettingsAsync()
    {
        if (!_webViewReady || _webView?.CoreWebView2 == null) return;
        try
        {
            await _webView.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('[data-action=\"reminder-settings\"]')?.click();");
        }
        catch { /* ignore */ }
    }

    private async void PrintHtml(string title, string html)
    {
        try
        {
            await EnsurePrintHostAsync();
            if (_printForm == null || _printView?.CoreWebView2 == null) return;
            _printTitle = string.IsNullOrWhiteSpace(title) ? "MESH+" : title;
            _printForm.Text = _printTitle;
            _printNavigating = true;
            if (!_printForm.Visible) _printForm.Show();
            _printView.CoreWebView2.NavigateToString(html);
        }
        catch (Exception ex)
        {
            MessageBox.Show("Не удалось открыть печать: " + ex.Message, "MESH+", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private async Task EnsurePrintHostAsync()
    {
        if (_printForm != null && _printView?.CoreWebView2 != null) return;

        if (_printForm == null)
        {
            _printForm = new Form
            {
                Text = "MESH+ — печать",
                Width = 900,
                Height = 1100,
                StartPosition = FormStartPosition.Manual,
                Location = new Point(-32000, -32000),
                ShowInTaskbar = false,
                Opacity = 0.01,
                FormBorderStyle = FormBorderStyle.SizableToolWindow,
            };
            _printView = new WebView2 { Dock = DockStyle.Fill };
            _printForm.Controls.Add(_printView);
            _printForm.FormClosing += (_, e) =>
            {
                if (!_exiting)
                {
                    e.Cancel = true;
                    _printForm.Hide();
                }
            };
            _printForm.Show();
        }

        var envDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MESH+", "WebView2Print");
        Directory.CreateDirectory(envDir);
        var environment = await CoreWebView2Environment.CreateAsync(null, envDir);
        await _printView!.EnsureCoreWebView2Async(environment);
        var core = _printView.CoreWebView2;
        core.NavigationCompleted += async (_, args) =>
        {
            if (!args.IsSuccess || !_printNavigating || _printView?.CoreWebView2 == null) return;
            _printNavigating = false;
            try
            {
                await Task.Delay(400);
                _printView.CoreWebView2.ShowPrintUI(CoreWebView2PrintDialogKind.System);
            }
            catch
            {
                // ignore print errors
            }
        };
    }

    private void EnsureProtocolRegistered()
    {
        try
        {
            using var key = Registry.CurrentUser.CreateSubKey(@"Software\Classes\dnevnik-mes");
            key.SetValue(string.Empty, "URL:MESH+ OAuth callback");
            key.SetValue("URL Protocol", string.Empty);
            using var command = key.CreateSubKey(@"shell\open\command");
            command.SetValue(string.Empty, $"\"{Application.ExecutablePath}\" \"%1\"");
        }
        catch
        {
            // Protocol registration is best-effort; the installer also registers it.
        }
    }

    private static bool IsAutoStartEnabled()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKey, false);
            return key?.GetValue(RunValue) != null;
        }
        catch
        {
            return false;
        }
    }

    private void SetAutoStart(bool enabled)
    {
        try
        {
            using var key = Registry.CurrentUser.CreateSubKey(RunKey);
            if (enabled)
                key.SetValue(RunValue, $"\"{Application.ExecutablePath}\" --autostart");
            else
                key.DeleteValue(RunValue, false);
        }
        catch (Exception ex)
        {
            MessageBox.Show("Не удалось изменить автозапуск: " + ex.Message, "MESH+",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        if (_autoStartItem != null) _autoStartItem.Checked = IsAutoStartEnabled();
    }
}
