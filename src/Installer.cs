// ============================================================================
// Haven PMS Training Standalone Installer (src/Installer.cs) — Version 1.0.0
// ============================================================================
// Self-contained per-user Windows x64 installer (no Windows Installer service
// or administrator privileges required). Embeds dist\HavenPMS-1.0.0-Portable.zip
// as the managed resource `HavenPayload.zip`.
//
// Supported command-line flags (case-insensitive):
//   (none)              Interactive GUI setup wizard with launch option
//   /quiet or /silent   Non-interactive silent install (exit 0 = OK, 1 = error)
//   /uninstall          Removes app, shortcuts, and registry keys while
//                       PRESERVING %LOCALAPPDATA%\HavenPMS\Profiles
//   /uninstall /quiet   Non-interactive silent uninstall
// ============================================================================
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Haven PMS Training Setup")]
[assembly: AssemblyProduct("Haven PMS Training Setup")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

static class InstallerApp {
    const string AppName = "Haven PMS Training";
    const string AppVersion = "1.0.0";
    const string Publisher = "Haven Training";
    const string AboutUrl = "https://github.com/focusa2z/haven-pms-training";
    const string PayloadResource = "HavenPayload.zip";
    const string AppRegKey = @"Software\HavenPMS";
    const string UninstallRegKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\HavenPMS";

    static readonly string InstallDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "Programs",
        "HavenPMS"
    );
    static readonly string DataDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "HavenPMS",
        "Profiles"
    );
    static readonly string DesktopShortcut = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
        AppName + ".lnk"
    );
    static readonly string StartMenuShortcut = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.Programs),
        AppName + ".lnk"
    );
    static readonly string LogPath = Path.Combine(Path.GetTempPath(), "HavenPMS-Setup.log");

    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        bool quiet = args.Any(a =>
            string.Equals(a, "/quiet", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(a, "/silent", StringComparison.OrdinalIgnoreCase));
        bool uninstall = args.Any(a =>
            string.Equals(a, "/uninstall", StringComparison.OrdinalIgnoreCase));

        try {
            if (uninstall) {
                return RunUninstall(quiet);
            }
            if (quiet) {
                InstallCore(null);
                return 0;
            }
            Application.Run(new SetupForm());
            return Environment.ExitCode;
        } catch (Exception ex) {
            WriteLog(ex.ToString());
            if (!quiet) {
                MessageBox.Show(
                    "Operation failed:\n\n" + ex.Message + "\n\nLog: " + LogPath,
                    AppName + " Setup",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }
            return 1;
        }
    }

    static void WriteLog(string text) {
        try {
            File.AppendAllText(LogPath, DateTime.Now.ToString("s") + " " + text + Environment.NewLine);
        } catch { }
    }

    // Abort cleanly if this installed copy of Haven.exe is currently running.
    static void EnsureNotRunning() {
        string targetExe = Path.Combine(InstallDir, "Haven.exe");
        foreach (Process proc in Process.GetProcessesByName("Haven")) {
            try {
                if (proc.MainModule != null &&
                    string.Equals(proc.MainModule.FileName, targetExe, StringComparison.OrdinalIgnoreCase)) {
                    throw new InvalidOperationException(
                        "Please close Haven PMS Training before installing or uninstalling."
                    );
                }
            } catch (System.ComponentModel.Win32Exception) {
                // Ignore inaccessible processes owned by other sessions.
            } finally {
                proc.Dispose();
            }
        }
    }

    // Creates a Windows .lnk shortcut using late-bound WScript.Shell COM automation.
    static void CreateShortcut(string linkPath, string targetExe, string workDir) {
        string parent = Path.GetDirectoryName(linkPath);
        if (!string.IsNullOrEmpty(parent) && !Directory.Exists(parent)) {
            Directory.CreateDirectory(parent);
        }
        Type shellType = Type.GetTypeFromProgID("WScript.Shell");
        if (shellType == null) throw new InvalidOperationException("WScript.Shell is unavailable.");
        dynamic shell = Activator.CreateInstance(shellType);
        dynamic link = shell.CreateShortcut(linkPath);
        link.TargetPath = targetExe;
        link.WorkingDirectory = workDir;
        link.Description = "Haven PMS Training · Front desk practice";
        link.IconLocation = targetExe + ",0";
        link.Save();
    }

    // Extracts embedded payload, copies self as Uninstall.exe, creates shortcuts,
    // and registers HKCU uninstall metadata for Windows Settings → Installed apps.
    internal static void InstallCore(Action<string> report) {
        EnsureNotRunning();
        if (report != null) report("Preparing installation folder...");
        Directory.CreateDirectory(InstallDir);

        if (report != null) report("Extracting application files...");
        long totalBytes = 0;
        using (Stream res = Assembly.GetExecutingAssembly().GetManifestResourceStream(PayloadResource)) {
            if (res == null) {
                throw new InvalidOperationException("Embedded application payload is missing.");
            }
            using (ZipArchive zip = new ZipArchive(res, ZipArchiveMode.Read)) {
                string fullInstall = Path.GetFullPath(InstallDir) + Path.DirectorySeparatorChar;
                foreach (ZipArchiveEntry entry in zip.Entries) {
                    if (string.IsNullOrEmpty(entry.Name)) continue;
                    string destPath = Path.GetFullPath(Path.Combine(InstallDir, entry.FullName));
                    // Guard against zip-slip path traversal.
                    if (!destPath.StartsWith(fullInstall, StringComparison.OrdinalIgnoreCase)) {
                        throw new InvalidOperationException("Unsafe archive entry: " + entry.FullName);
                    }
                    string dir = Path.GetDirectoryName(destPath);
                    if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                    entry.ExtractToFile(destPath, true);
                    totalBytes += entry.Length;
                }
            }
        }

        string exePath = Path.Combine(InstallDir, "Haven.exe");
        string uninstallerPath = Path.Combine(InstallDir, "Uninstall.exe");
        string selfPath = Application.ExecutablePath;
        if (!string.Equals(Path.GetFullPath(selfPath), Path.GetFullPath(uninstallerPath), StringComparison.OrdinalIgnoreCase)) {
            File.Copy(selfPath, uninstallerPath, true);
            totalBytes += new FileInfo(uninstallerPath).Length;
        }

        if (report != null) report("Creating Desktop and Start Menu shortcuts...");
        CreateShortcut(DesktopShortcut, exePath, InstallDir);
        CreateShortcut(StartMenuShortcut, exePath, InstallDir);

        if (report != null) report("Registering application in Windows...");
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(AppRegKey)) {
            key.SetValue("Installed", 1, RegistryValueKind.DWord);
            key.SetValue("Interface", 1, RegistryValueKind.DWord);
            key.SetValue("Version", AppVersion, RegistryValueKind.String);
            key.SetValue("InstallLocation", InstallDir, RegistryValueKind.String);
        }

        int estimatedKb = (int)Math.Max(1, (totalBytes + 1023) / 1024);
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(UninstallRegKey)) {
            key.SetValue("DisplayName", AppName, RegistryValueKind.String);
            key.SetValue("DisplayVersion", AppVersion, RegistryValueKind.String);
            key.SetValue("Publisher", Publisher, RegistryValueKind.String);
            key.SetValue("InstallLocation", InstallDir, RegistryValueKind.String);
            key.SetValue("DisplayIcon", exePath + ",0", RegistryValueKind.String);
            key.SetValue("UninstallString", "\"" + uninstallerPath + "\" /uninstall", RegistryValueKind.String);
            key.SetValue("QuietUninstallString", "\"" + uninstallerPath + "\" /uninstall /quiet", RegistryValueKind.String);
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            key.SetValue("EstimatedSize", estimatedKb, RegistryValueKind.DWord);
            key.SetValue("URLInfoAbout", AboutUrl, RegistryValueKind.String);
        }
    }

    // Removes shortcuts, registry keys, and application files while keeping trainee profiles.
    static int RunUninstall(bool quiet) {
        if (!quiet) {
            DialogResult confirm = MessageBox.Show(
                "Remove " + AppName + " " + AppVersion + " from this Windows account?\n\n" +
                "Saved training profiles in:\n" + DataDir + "\nwill be kept.",
                "Uninstall " + AppName,
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question
            );
            if (confirm != DialogResult.Yes) return 0;
        }

        EnsureNotRunning();

        try { if (File.Exists(DesktopShortcut)) File.Delete(DesktopShortcut); } catch { }
        try { if (File.Exists(StartMenuShortcut)) File.Delete(StartMenuShortcut); } catch { }
        try { Registry.CurrentUser.DeleteSubKeyTree(AppRegKey, false); } catch { }
        try { Registry.CurrentUser.DeleteSubKeyTree(UninstallRegKey, false); } catch { }

        // Remove all files except the currently executing Uninstall.exe.
        string selfPath = Path.GetFullPath(Application.ExecutablePath);
        if (Directory.Exists(InstallDir)) {
            foreach (string file in Directory.GetFiles(InstallDir, "*", SearchOption.AllDirectories)) {
                if (string.Equals(Path.GetFullPath(file), selfPath, StringComparison.OrdinalIgnoreCase)) continue;
                try { File.Delete(file); } catch { }
            }
            // Schedule delayed cleanup of Uninstall.exe and InstallDir after process exits.
            var psi = new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 > nul & rd /s /q \"" + InstallDir + "\"") {
                WindowStyle = ProcessWindowStyle.Hidden,
                CreateNoWindow = true,
                UseShellExecute = false
            };
            Process.Start(psi);
        }

        if (!quiet) {
            MessageBox.Show(
                AppName + " has been uninstalled.\n\nYour training profiles were preserved at:\n" + DataDir,
                AppName,
                MessageBoxButtons.OK,
                MessageBoxIcon.Information
            );
        }
        return 0;
    }

    // Minimal branded WinForms installation wizard.
    sealed class SetupForm : Form {
        readonly Label status = new Label();
        readonly Button installBtn = new Button();
        readonly Button cancelBtn = new Button();

        public SetupForm() {
            Text = AppName + " " + AppVersion + " Setup";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(500, 300);
            BackColor = Color.White;

            var header = new Panel { Dock = DockStyle.Top, Height = 74, BackColor = Color.FromArgb(16, 56, 71) };
            header.Controls.Add(new Label {
                Text = AppName,
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 16, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(22, 14)
            });
            header.Controls.Add(new Label {
                Text = "Version " + AppVersion + "  •  Offline Windows x64 Training Edition",
                ForeColor = Color.FromArgb(148, 235, 216),
                Font = new Font("Segoe UI", 9.5f),
                AutoSize = true,
                Location = new Point(24, 45)
            });
            Controls.Add(header);

            Controls.Add(new Label {
                Text =
                    "This setup installs Haven PMS Training for your current Windows account\n" +
                    "(no administrator rights required):\n\n" +
                    "  •  App folder:   " + InstallDir + "\n" +
                    "  •  Shortcuts:    Desktop and Start Menu\n" +
                    "  •  Uninstall:    Windows Settings → Apps → Installed apps\n" +
                    "  •  Profiles:     " + DataDir + " (preserved on updates)",
                Font = new Font("Segoe UI", 9.5f),
                ForeColor = Color.FromArgb(25, 54, 72),
                Location = new Point(22, 92),
                Size = new Size(456, 130)
            });

            status.Text = "Ready to install. Fictional training data only.";
            status.Font = new Font("Segoe UI", 9f);
            status.ForeColor = Color.FromArgb(88, 111, 125);
            status.Location = new Point(22, 224);
            status.Size = new Size(456, 22);
            Controls.Add(status);

            installBtn.Text = "Install";
            installBtn.BackColor = Color.FromArgb(0, 110, 113);
            installBtn.ForeColor = Color.White;
            installBtn.FlatStyle = FlatStyle.Flat;
            installBtn.FlatAppearance.BorderSize = 0;
            installBtn.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            installBtn.Size = new Size(106, 32);
            installBtn.Location = new Point(264, 254);
            installBtn.Click += OnInstall;
            Controls.Add(installBtn);

            cancelBtn.Text = "Cancel";
            cancelBtn.Size = new Size(92, 32);
            cancelBtn.Location = new Point(382, 254);
            cancelBtn.Click += (s, e) => Close();
            Controls.Add(cancelBtn);

            AcceptButton = installBtn;
            CancelButton = cancelBtn;
        }

        void OnInstall(object sender, EventArgs e) {
            installBtn.Enabled = false;
            cancelBtn.Enabled = false;
            try {
                InstallCore(msg => {
                    status.Text = msg;
                    Application.DoEvents();
                });
                status.Text = "Installation complete.";
                DialogResult launch = MessageBox.Show(
                    AppName + " " + AppVersion + " is installed!\n\nLaunch Haven PMS Training now?",
                    AppName + " Setup",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Information
                );
                if (launch == DialogResult.Yes) {
                    Process.Start(new ProcessStartInfo(Path.Combine(InstallDir, "Haven.exe")) {
                        WorkingDirectory = InstallDir
                    });
                }
                Environment.ExitCode = 0;
                Close();
            } catch (Exception ex) {
                WriteLog(ex.ToString());
                status.Text = "Installation failed.";
                MessageBox.Show(
                    "Installation failed:\n\n" + ex.Message + "\n\nLog: " + LogPath,
                    AppName + " Setup",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
                Environment.ExitCode = 1;
                installBtn.Enabled = true;
                cancelBtn.Enabled = true;
            }
        }
    }
}
