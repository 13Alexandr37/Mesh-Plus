using System.Threading;
using System.Windows.Forms;

namespace MeshPlus.Windows;

internal static class Program
{
    private const string MutexName = "Local\\MESHPlusWindowsSingleInstance";

    [STAThread]
    private static void Main(string[] args)
    {
        using var mutex = new Mutex(true, MutexName, out bool createdNew);
        if (!createdNew)
        {
            SingleInstanceClient.Send(args);
            return;
        }

        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        using var form = new MainForm(args);
        SingleInstanceServer.Start(payload =>
        {
            if (form.IsHandleCreated) form.BeginInvoke(() => form.HandleExternalArgs(payload));
        });
        Application.Run(form);
    }
}
