using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;

namespace MeshPlus.Windows;

/// <summary>
/// Runs the bundled Node.js backend on 127.0.0.1 with a free port.
/// The server code is the same web core that powers the macOS, Linux and Android builds.
/// </summary>
internal sealed class MeshServer : IDisposable
{
    private Process? _process;

    public int Port { get; private set; }
    public string BaseUrl => $"http://127.0.0.1:{Port}";
    public string DataDir { get; }
    public string LogFile { get; }

    private readonly string _serverDir;

    public MeshServer()
    {
        var exeDir = AppContext.BaseDirectory;
        _serverDir = Path.Combine(exeDir, "server");
        DataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MESH+", "data");
        Directory.CreateDirectory(DataDir);
        LogFile = Path.Combine(DataDir, "server.log");
    }

    public async Task StartAsync()
    {
        var nodeExe = Path.Combine(_serverDir, "runtime", "node.exe");
        if (!File.Exists(nodeExe)) nodeExe = Path.Combine(_serverDir, "node.exe");
        var serverJs = Path.Combine(_serverDir, "server.js");

        if (!File.Exists(nodeExe))
            throw new FileNotFoundException("Не найден встроенный Node.js (server\\runtime\\node.exe).", nodeExe);
        if (!File.Exists(serverJs))
            throw new FileNotFoundException("Не найден сервер MESH+ (server\\server.js).", serverJs);

        Port = FindFreePort();

        var info = new ProcessStartInfo
        {
            FileName = nodeExe,
            Arguments = $"\"{serverJs}\"",
            WorkingDirectory = _serverDir,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        info.Environment["PORT"] = Port.ToString();
        info.Environment["MESH_DATA_DIR"] = DataDir;
        info.Environment["NODE_ENV"] = "production";
        var caFile = Path.Combine(_serverDir, "cacert.pem");
        if (File.Exists(caFile)) info.Environment["NODE_EXTRA_CA_CERTS"] = caFile;

        var logLock = new object();
        void Log(string line)
        {
            try
            {
                lock (logLock)
                    File.AppendAllText(LogFile, $"[{DateTime.Now:HH:mm:ss}] {line}{Environment.NewLine}");
            }
            catch
            {
                // logging must never crash the host
            }
        }

        try { File.WriteAllText(LogFile, string.Empty); } catch { /* ignore */ }

        _process = new Process { StartInfo = info };
        _process.OutputDataReceived += (_, e) => { if (e.Data != null) Log(e.Data); };
        _process.ErrorDataReceived += (_, e) => { if (e.Data != null) Log("ERR " + e.Data); };
        _process.Start();
        _process.BeginOutputReadLine();
        _process.BeginErrorReadLine();

        using var http = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };
        var deadline = DateTime.UtcNow.AddSeconds(45);
        while (DateTime.UtcNow < deadline)
        {
            if (_process.HasExited)
            {
                throw new InvalidOperationException(
                    $"Сервер MESH+ завершился с кодом {_process.ExitCode}. Подробности в файле:\n{LogFile}");
            }
            try
            {
                using var response = await http.GetAsync(BaseUrl + "/api/version");
                if (response.IsSuccessStatusCode) return;
            }
            catch
            {
                // server not ready yet
            }
            await Task.Delay(250);
        }

        throw new TimeoutException("Сервер MESH+ не запустился за отведённое время.");
    }

    private static int FindFreePort()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();
        return port;
    }

    public void Dispose()
    {
        try
        {
            if (_process is { HasExited: false })
            {
                _process.Kill(entireProcessTree: true);
                _process.WaitForExit(3000);
            }
        }
        catch
        {
            // ignore
        }
        _process?.Dispose();
        _process = null;
    }
}
