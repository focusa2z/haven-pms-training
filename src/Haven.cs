// ============================================================================
// Haven PMS Training Desktop Host (src/Haven.cs) — Version 1.0.0
// ============================================================================
// Lightweight .NET Framework 4.8 WinForms shell wrapping Microsoft Edge
// WebView2 to run the offline HTML/JS PMS simulator as a native Windows app.
//
// Key behaviors:
// - Maps local folder `<app>\ui` to virtual origin https://haven.example so
//   IndexedDB and localStorage persist consistently across app upgrades.
// - Hardens the browser container: disables DevTools, context menus, external
//   navigation, popups, and device permissions.
// - Data directory selection:
//     * `--smoke-test`  -> `<app>\QA` (isolated automated verification profile)
//     * `local.install` -> `<app>\StudentData` (workspace folder install)
//     * standard MSI    -> `%LOCALAPPDATA%\HavenPMS\Profiles`
// ============================================================================
using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly:System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly:System.Reflection.AssemblyProduct("Haven PMS Training")]

class Haven : Form {
    // Embedded WebView2 control filling the main application window.
    readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
    // When true, runs hidden, verifies the 4 dashboard tiles load, writes smoke.log, and exits.
    readonly bool smoke;
    // Directory containing Haven.exe, DLLs, and the `ui\` folder.
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    // Stable virtual origin so IndexedDB trainee slots survive version upgrades.
    const string home = "https://haven.example/index.html";

    [STAThread]
    static void Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Haven(args.Length == 1 && args[0] == "--smoke-test"));
    }

    Haven(bool testing) {
        smoke = testing;
        Text = "Haven PMS  •  Training Edition";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1360, 860);
        MinimumSize = new Size(930, 640);
        if (smoke) {
            ShowInTaskbar = false;
            Opacity = 0;
        } else {
            WindowState = FormWindowState.Maximized;
        }
        Controls.Add(web);
        Shown += Initialize;
    }

    // Reports fatal startup failures either to smoke.log or a native dialog.
    void Fail(Exception ex) {
        if (smoke) File.WriteAllText(Path.Combine(root, "smoke.log"), ex.ToString());
        else MessageBox.Show(
            "Haven could not start. Check that the Microsoft Edge WebView2 Runtime is installed.\n\n" + ex.Message,
            Text
        );
        Environment.ExitCode = 1;
        Close();
    }

    // Creates the WebView2 environment, applies security locks, maps the local
    // UI folder to https://haven.example, and navigates to index.html.
    async void Initialize(object sender, EventArgs e) {
        try {
            string data = smoke
                ? Path.Combine(root, "QA")
                : File.Exists(Path.Combine(root, "local.install"))
                    ? Path.Combine(root, "StudentData")
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HavenPMS", "Profiles");

            var env = await CoreWebView2Environment.CreateAsync(null, data);
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;

            // Lock down browser chrome and developer shortcuts for classroom use.
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;

            // Serve bundled static assets offline without starting a local HTTP server.
            core.SetVirtualHostNameToFolderMapping(
                "haven.example",
                Path.Combine(root, "ui"),
                CoreWebView2HostResourceAccessKind.Deny
            );

            // Prevent external browsing, popup windows, or hardware permission prompts.
            core.NavigationStarting += (o, a) => { if (a.Uri != home) a.Cancel = true; };
            core.NewWindowRequested += (o, a) => a.Handled = true;
            core.PermissionRequested += (o, a) => a.State = CoreWebView2PermissionState.Deny;

            if (smoke) core.NavigationCompleted += Check;
            core.Navigate(home);
        } catch (Exception ex) {
            Fail(ex);
        }
    }

    // Automated smoke-test probe: polls up to 9 seconds for the 4 dashboard KPI tiles.
    async void Check(object sender, CoreWebView2NavigationCompletedEventArgs e) {
        try {
            for (int i = 0; i < 60; i++) {
                await System.Threading.Tasks.Task.Delay(150);
                string result = await web.CoreWebView2.ExecuteScriptAsync("document.querySelectorAll('.stats .stat').length");
                if (result == "4") {
                    File.WriteAllText(Path.Combine(root, "smoke.log"), "PASS: Desktop UI loaded the four dashboard tiles.");
                    Close();
                    return;
                }
            }
            throw new Exception("No dashboard. " + await web.CoreWebView2.ExecuteScriptAsync("document.body.innerText"));
        } catch (Exception ex) {
            Fail(ex);
        }
    }
}
