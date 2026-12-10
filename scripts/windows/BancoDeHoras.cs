using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

internal static class BancoDeHoras
{
    private const string Title = "Banco de Horas";
    private const string DefaultHost = "127.0.0.1";
    private const int DefaultPort = 3000;
    private const int StartupTimeoutMs = 20000;
    private const int ProbeTimeoutMs = 500;
    private const int ProbeIntervalMs = 250;
    private const string LogDirectory = @"data\logs";
    private const string ServerLog = @"data\logs\servidor.log";
    private const string ErrorLog = @"data\logs\servidor-erros.log";

    [STAThread]
    private static int Main(string[] args)
    {
        string root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, @"..\.."));
        try
        {
            Uri url = ReadUrl(root);
            EnsureServer(root, url);
            if (Array.IndexOf(args, "--sem-navegador") < 0)
                OpenBrowser(url);
            return 0;
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static Uri ReadUrl(string root)
    {
        var settings = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        string file = Path.Combine(root, ".env");
        if (File.Exists(file))
        {
            foreach (string line in File.ReadLines(file))
            {
                int equals = line.IndexOf('=');
                if (equals < 0) continue;
                string key = line.Substring(0, equals).Trim();
                if (key.StartsWith("export ", StringComparison.Ordinal)) key = key.Substring(7).Trim();
                if (!key.Equals("HOST", StringComparison.OrdinalIgnoreCase) &&
                    !key.Equals("PORT", StringComparison.OrdinalIgnoreCase)) continue;

                string value = line.Substring(equals + 1).Trim();
                if (value.Length > 0 && "'\"`".IndexOf(value[0]) >= 0)
                {
                    int end = value.IndexOf(value[0], 1);
                    if (end >= 0) value = value.Substring(1, end - 1);
                }
                else
                {
                    int comment = value.IndexOf('#');
                    if (comment >= 0) value = value.Substring(0, comment).TrimEnd();
                }
                settings[key] = value;
            }
        }

        string host = ReadSetting(settings, "HOST", DefaultHost);
        if (host == "0.0.0.0") host = DefaultHost;
        if (host == "::") host = "::1";
        int port;
        if (!int.TryParse(ReadSetting(settings, "PORT", DefaultPort.ToString(CultureInfo.InvariantCulture)), out port) ||
            port < 1 || port > 65535)
            throw new InvalidOperationException("Configure PORT entre 1 e 65535 para abrir pelo atalho.");
        return new UriBuilder(Uri.UriSchemeHttp, host, port).Uri;
    }

    private static string ReadSetting(Dictionary<string, string> settings, string key, string fallback)
    {
        string value = Environment.GetEnvironmentVariable(key);
        if (value == null) settings.TryGetValue(key, out value);
        return String.IsNullOrEmpty(value) ? fallback : value;
    }

    private static void EnsureServer(string root, Uri url)
    {
        var elapsed = Stopwatch.StartNew();
        using (var startup = new Mutex(false, @"Local\BancoDeHoras-" + url.Port))
        {
            // Dois cliques durante a partida devem compartilhar o mesmo servidor.
            try
            {
                if (!startup.WaitOne(StartupTimeoutMs)) throw StartupError(root);
            }
            catch (AbandonedMutexException)
            {
                // O dono anterior terminou e este processo adquiriu o mutex.
            }

            try
            {
                if (Responding(url, elapsed)) return;
                if (elapsed.ElapsedMilliseconds >= StartupTimeoutMs) throw StartupError(root);

                Directory.CreateDirectory(Path.Combine(root, LogDirectory));
                var start = new ProcessStartInfo
                {
                    FileName = Path.Combine(Environment.SystemDirectory, "cmd.exe"),
                    Arguments = "/d /s /c \"\"%BANCO_DE_HORAS_NODE%\" --env-file-if-exists=.env src/server/server.js --encerrar-ocioso >>" +
                        ServerLog + " 2>>" + ErrorLog + "\"",
                    WorkingDirectory = root,
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                // O cmd fica sem console e mantém os redirecionamentos mesmo após o lançador sair.
                start.EnvironmentVariables["BANCO_DE_HORAS_NODE"] = FindNode();
                using (Process child = Process.Start(start))
                {
                    while (elapsed.ElapsedMilliseconds < StartupTimeoutMs)
                    {
                        if (Responding(url, elapsed)) return;
                        if (child.WaitForExit(ProbeIntervalMs)) break;
                    }
                }
                throw StartupError(root);
            }
            finally
            {
                startup.ReleaseMutex();
            }
        }
    }

    private static InvalidOperationException StartupError(string root)
    {
        return new InvalidOperationException("O Banco de Horas não iniciou. Veja:\n" + Path.Combine(root, ErrorLog));
    }

    private static bool Responding(Uri url, Stopwatch elapsed)
    {
        int remaining = StartupTimeoutMs - (int)elapsed.ElapsedMilliseconds;
        if (remaining <= 0) return false;

        var request = (HttpWebRequest)WebRequest.Create(new Uri(url, "/api/setup"));
        request.Proxy = null;
        request.AllowAutoRedirect = false;
        request.Timeout = Math.Min(ProbeTimeoutMs, remaining);
        try
        {
            using (var response = (HttpWebResponse)request.GetResponse())
                return response.StatusCode == HttpStatusCode.OK;
        }
        catch (WebException error)
        {
            if (error.Response != null) error.Response.Dispose();
            return false;
        }
    }

    private static string FindNode()
    {
        string path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string directory in path.Split(Path.PathSeparator))
        {
            string entry = directory.Trim().Trim('"');
            if (entry.Length == 0 || entry.IndexOfAny(Path.GetInvalidPathChars()) >= 0 || !Path.IsPathRooted(entry))
                continue;
            string node = Path.Combine(entry, "node.exe");
            if (File.Exists(node)) return node;
        }

        string fallback = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"nodejs\node.exe");
        if (File.Exists(fallback)) return fallback;
        throw new FileNotFoundException("node.exe não encontrado. Instale o Node.js e confira o PATH.");
    }

    private static void OpenBrowser(Uri url)
    {
        var start = new ProcessStartInfo { FileName = url.AbsoluteUri, UseShellExecute = true };
        foreach (var folder in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles })
        {
            string edge = Path.Combine(Environment.GetFolderPath(folder), @"Microsoft\Edge\Application\msedge.exe");
            if (!File.Exists(edge)) continue;
            start.FileName = edge;
            start.Arguments = "--app=\"" + url.AbsoluteUri + "\"";
            break;
        }
        using (Process.Start(start)) { }
    }
}
