using System.Runtime.InteropServices;

namespace DmxBox.Server.Core;

/// <summary>
/// Windows' timer of 1 ms for the desk's clock while something moves (the review's T5): at its usual 15.6 ms, Windows
/// woke the clock's rounds of 33 ms after 31 or 47 ms, so one move in eight came half a round late, which fast moves of
/// heads and fades of LEDs showed as a slight unevenness. It is asked for only while something moves, and let go when all
/// stands still, as it costs the PC some power. Elsewhere than on Windows nothing happens.
/// </summary>
/// <remarks>
/// Windows 11 gives a process without a window in sight (Lunet lives in the tray) the usual timer only, whatever it asks
/// for, unless the process says that its timer counts: <see cref="Ask"/> says so first. Windows 10 does not know that
/// question, which is no fault. Thread-safe.
/// </remarks>
internal class FineTimer : IDisposable
{
    // timeBeginPeriod's and timeEndPeriod's period, in milliseconds
    private const uint Period = 1;

    // SetProcessInformation: the class ProcessPowerThrottling, and its flag that the process's timer counts when hidden
    private const int ProcessPowerThrottling = 4;
    private const uint PowerThrottlingVersion = 1;
    private const uint IgnoreTimerResolution = 0x4;

    private readonly Lock _lock = new();
    private bool _on;
    private bool _toldWhileHidden;

    /// <summary>True while the 1 ms timer is asked for.</summary>
    public bool On
    {
        get
        {
            lock (_lock)
            {
                return _on;
            }
        }
    }

    /// <summary>Asks for the 1 ms timer, or lets it go. Any thread; asking twice is asking once.</summary>
    /// <param name="on">True while something moves on the desk.</param>
    public void Set(bool on)
    {
        lock (_lock)
        {
            if (on == _on)
                return;

            _on = on;
            Ask(on);
        }
    }

    /// <summary>Lets the timer go.</summary>
    public void Dispose()
    {
        Set(false);
        GC.SuppressFinalize(this);
    }

    /// <summary>Asks Windows for its 1 ms timer, or lets it go; a test puts in its own. Called with the lock held.</summary>
    /// <param name="on">True to ask for it, false to let it go.</param>
    protected virtual void Ask(bool on)
    {
        if (!OperatingSystem.IsWindows())
            return;

        if (on && !_toldWhileHidden)
        {
            _toldWhileHidden = true;
            var state = new PowerThrottlingState { Version = PowerThrottlingVersion, ControlMask = IgnoreTimerResolution, StateMask = 0 };
            _ = SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, ref state, Marshal.SizeOf<PowerThrottlingState>());
        }

        _ = on ? timeBeginPeriod(Period) : timeEndPeriod(Period);
    }

    [DllImport("winmm.dll")]
    private static extern uint timeBeginPeriod(uint period);

    [DllImport("winmm.dll")]
    private static extern uint timeEndPeriod(uint period);

    [DllImport("kernel32.dll")]
    private static extern IntPtr GetCurrentProcess();

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetProcessInformation(IntPtr process, int informationClass, ref PowerThrottlingState information, int size);

    // PROCESS_POWER_THROTTLING_STATE
    [StructLayout(LayoutKind.Sequential)]
    private struct PowerThrottlingState
    {
        public uint Version;
        public uint ControlMask;
        public uint StateMask;
    }
}
