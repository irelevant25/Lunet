using System.Runtime.InteropServices;

namespace DmxBox.Server.Sounds;

/// <summary>
/// The thread that fills the sound device's buffer: on Windows it joins the "Pro Audio" class of the system's
/// multimedia scheduler (MMCSS), as recording programs do, so that it runs before the clock, the hub, saving and a
/// browser on the same PC. It reads and decodes the files, changes rates, shifts pitch and adds echo and reverb; as an
/// ordinary thread, a busy moment of the PC was a hole in the sound. Elsewhere the thread keeps its priority (the ALSA
/// output's is above normal).
/// </summary>
internal static class AudioThread
{
    [ThreadStatic]
    private static bool t_raised;

    /// <summary>On the thread that fills the device's buffer: raises it, once. Never throws.</summary>
    public static void Raise()
    {
        if (t_raised)
            return;

        t_raised = true;
        if (!OperatingSystem.IsWindows())
            return;

        try
        {
            int task = 0;
            _ = AvSetMmThreadCharacteristics("Pro Audio", ref task);
        }
        catch (Exception e) when (e is DllNotFoundException or EntryPointNotFoundException)
        {
            // a Windows without the scheduler: the thread keeps its priority
        }
    }

    [DllImport("avrt.dll", EntryPoint = "AvSetMmThreadCharacteristicsW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr AvSetMmThreadCharacteristics(string taskName, ref int taskIndex);
}
