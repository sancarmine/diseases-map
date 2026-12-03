// DiseaseMap.exe — a small launcher that carries the whole app inside (DiseaseMap.html, embedded
// resource) and opens it in an app window (no address bar or tabs) of Microsoft Edge, which every
// Windows 10/11 PC already has. Falls back to Chrome, then to the default browser.
// Nothing is unpacked except the 3 MB page, so it opens in a second or two.
// Built by scripts/build-exe.js with the C# compiler that ships with Windows (.NET Framework 4.x).
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text;
using System.Windows.Forms;
using Microsoft.Win32;

static class Launcher
{
    const string Folder = "DiseaseMap";        // %LOCALAPPDATA%\DiseaseMap : the page + the app's own browser profile
    const string PageName = "DiseaseMap.html";
    const string Title = "WOAH 질병 발생 지도";

    [STAThread]
    static int Main(string[] args)
    {
        string page = null;
        try
        {
            string home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Folder);
            Directory.CreateDirectory(home);
            page = Path.Combine(home, PageName);
            WritePage(page);

            string browser = FindBrowser();
            if (browser != null)
            {
                // Own profile folder: the app gets its own window/process, its saved settings and dot
                // positions are not touched when the user clears their browser data, and the user's
                // normal Edge session (tabs, sign-in) is left alone.
                // Edge signs a new profile in to the Windows account and turns on sync by itself
                // (copying bookmarks, passwords, extensions into it); the last two switches stop that.
                var cmd = new StringBuilder();
                cmd.Append("--app=").Append(Quote(new Uri(page).AbsoluteUri));
                cmd.Append(" --user-data-dir=").Append(Quote(Path.Combine(home, "Browser")));
                cmd.Append(" --no-first-run --no-default-browser-check --window-size=1440,920");
                cmd.Append(" --disable-sync --disable-features=msImplicitSignin");
                foreach (string a in args)
                    if (a.StartsWith("--")) cmd.Append(' ').Append(Quote(a));   // extra browser switches (testing)
                Process.Start(new ProcessStartInfo(browser, cmd.ToString()) { UseShellExecute = false });
                return 0;
            }
            Process.Start(new ProcessStartInfo(page) { UseShellExecute = true });   // default browser
            return 0;
        }
        catch (Exception e)
        {
            MessageBox.Show("프로그램을 열지 못했습니다.\n\n" + e.Message + (page != null ? "\n\n" + page : ""),
                Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    // Writes the embedded page to disk, skipping the write when the copy there is already identical.
    static void WritePage(string path)
    {
        byte[] data;
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(PageName))
        {
            if (s == null) throw new InvalidOperationException("프로그램 파일이 손상되었습니다 (" + PageName + " 없음).");
            using (var ms = new MemoryStream())
            {
                s.CopyTo(ms);
                data = ms.ToArray();
            }
        }
        if (File.Exists(path) && SameBytes(File.ReadAllBytes(path), data)) return;
        try { File.WriteAllBytes(path, data); }
        catch (IOException) { if (!File.Exists(path)) throw; }   // another copy starting at the same moment wrote it
    }

    static bool SameBytes(byte[] a, byte[] b)
    {
        if (a.Length != b.Length) return false;
        for (int i = 0; i < a.Length; i++) if (a[i] != b[i]) return false;
        return true;
    }

    static string FindBrowser()
    {
        string[] dirs = {
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetEnvironmentVariable("ProgramW6432"),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        };
        string[][] browsers = {
            new[] { "msedge.exe", @"Microsoft\Edge\Application\msedge.exe" },
            new[] { "chrome.exe", @"Google\Chrome\Application\chrome.exe" },
        };
        foreach (string[] b in browsers)
        {
            foreach (RegistryKey root in new[] { Registry.CurrentUser, Registry.LocalMachine })
            {
                using (RegistryKey k = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + b[0]))
                {
                    string v = k == null ? null : k.GetValue(null) as string;
                    if (!string.IsNullOrEmpty(v))
                    {
                        v = v.Trim().Trim('"');
                        if (File.Exists(v)) return v;
                    }
                }
            }
            foreach (string dir in dirs)
            {
                if (string.IsNullOrEmpty(dir)) continue;
                string p = Path.Combine(dir, b[1]);
                if (File.Exists(p)) return p;
            }
        }
        return null;
    }

    static string Quote(string s)
    {
        if (s.Length > 0 && s.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return s;
        return "\"" + s.Replace("\"", "\\\"") + "\"";
    }
}
