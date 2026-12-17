using System.IO;
using System.IO.Pipes;
using System.Text;
using System.Threading;

namespace MeshPlus.Windows;

internal static class SingleInstanceClient
{
    private const string PipeName = "MESHPlusWindowsPipe";

    public static void Send(string[] args)
    {
        try
        {
            using var client = new NamedPipeClientStream(".", PipeName, PipeDirection.Out);
            client.Connect(2000);
            using var writer = new StreamWriter(client, new UTF8Encoding(false));
            writer.Write(string.Join("\n", args));
            writer.Flush();
        }
        catch
        {
            // The first instance may still be starting up; nothing else to do.
        }
    }
}

internal static class SingleInstanceServer
{
    private const string PipeName = "MESHPlusWindowsPipe";

    public static void Start(Action<string> onArgs)
    {
        var thread = new Thread(() =>
        {
            while (true)
            {
                try
                {
                    using var server = new NamedPipeServerStream(
                        PipeName, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.None);
                    server.WaitForConnection();
                    using var reader = new StreamReader(server, Encoding.UTF8);
                    var payload = reader.ReadToEnd();
                    onArgs(payload ?? string.Empty);
                }
                catch
                {
                    Thread.Sleep(250);
                }
            }
        })
        {
            IsBackground = true,
            Name = "MESH+ single instance pipe",
        };
        thread.Start();
    }
}
