using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace DmxBox.Server.Projects;

/// <summary>Windows' Open window for a project file, on the PC; behind an interface for the tests.</summary>
internal interface IProjectFileWindow
{
    /// <summary>False where there is none: on Linux.</summary>
    bool Works { get; }

    /// <summary>Shows Windows' Open window for a project file, in front of the other windows, and waits for the owner.</summary>
    /// <param name="folder">The folder it starts in.</param>
    /// <returns>The file chosen; null when the window was closed without one.</returns>
    /// <exception cref="DeskException">It is open already, or Windows could not show it.</exception>
    Task<string?> ChooseAsync(string folder);
}

/// <summary>Where Windows' Open window is not (Linux).</summary>
internal sealed class NoProjectFileWindow : IProjectFileWindow
{
    /// <inheritdoc />
    public bool Works => false;

    /// <inheritdoc />
    public Task<string?> ChooseAsync(string folder) => throw new DeskException("Only Windows has an Open window for files.");
}

/// <summary>
/// Windows' own Open window (GetOpenFileName), as other programs show it. The desk program opens it, not the browser,
/// and Windows does not let a program that is not in front take the front: so it is owned by a hidden window that
/// stays in front of all others, and as soon as it shows it goes to the middle of the screen of the window in front
/// (the browser with the desk's page) and takes the keys from it; when it closes, that window is in front again with
/// the keys. One at a time, on a thread of its own.
/// </summary>
[SupportedOSPlatform("windows")]
internal sealed class WindowsProjectFileWindow : IProjectFileWindow
{
    private const int OfnHideReadOnly = 0x4;
    private const int OfnNoChangeDir = 0x8;
    private const int OfnPathMustExist = 0x800;
    private const int OfnFileMustExist = 0x1000;
    private const int OfnExplorer = 0x80000;
    private const int OfnEnableSizing = 0x800000;
    private const uint WsPopup = 0x80000000;
    private const uint WsExTopmost = 0x8;
    private const uint WsExToolWindow = 0x80;
    private const uint MonitorDefaultToNearest = 2;
    private const uint OwnerOf = 4;   // GW_OWNER
    private const uint NoSizeNoOrderNoActivate = 0x1 | 0x4 | 0x10;   // SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE
    private const uint InputMouse = 0;   // INPUT_MOUSE
    private const int FileLength = 32768;

    // The timer that waits for the Open window to show, every 20 ms.
    private static readonly UIntPtr ShowTimer = new(1);

    // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2: the window is drawn sharp on a screen at 150 %.
    private static readonly IntPtr PerMonitorAwareV2 = new(-4);

    private int _open;

    /// <inheritdoc />
    public bool Works => true;

    /// <inheritdoc />
    public Task<string?> ChooseAsync(string folder)
    {
        if (Interlocked.Exchange(ref _open, 1) == 1)
            throw new DeskException("Windows' Open window is open already: choose the file there.");

        var chosen = new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            try
            {
                chosen.SetResult(Show(folder));
            }
            catch (Exception e)
            {
                chosen.SetException(new DeskException($"Windows' Open window could not be shown: {e.Message}"));
            }
            finally
            {
                Volatile.Write(ref _open, 0);
            }
        })
        {
            IsBackground = true,
            Name = "Open window",
        };
        thread.SetApartmentState(ApartmentState.STA);   // what Windows' file windows ask for
        thread.Start();
        return chosen.Task;
    }

    private static string? Show(string folder)
    {
        _ = SetThreadDpiAwarenessContext(PerMonitorAwareV2);   // where Windows is older than that, it stays as it was
        IntPtr inFront = GetForegroundWindow();   // the browser whose key asked for the window
        Rectangle screen = ScreenOf(inFront);
        IntPtr owner = CreateWindowExW(
            WsExTopmost | WsExToolWindow, "Static", "Lunet", WsPopup, screen.Left, screen.Top, 0, 0, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        IntPtr file = Marshal.AllocHGlobal(FileLength * sizeof(char));

        // Windows puts the window at its owner's corner, and leaves the keys with the browser: as soon as it shows, it
        // goes to the middle of the screen and takes them. A timer of the owner ticks on this thread, in the Open
        // window's own round of messages; whatever goes wrong there leaves the window as Windows put it.
        TimerTick tick = (timerWindow, _, id, _) =>
        {
            try
            {
                IntPtr shown = ShownBy(owner);
                if (shown == IntPtr.Zero)
                    return;   // not yet

                _ = KillTimer(timerWindow, id);
                Centre(shown, screen);
                TakeTheKeys(shown);
            }
            catch (Exception)
            {
                _ = KillTimer(timerWindow, id);
            }
        };
        if (owner != IntPtr.Zero)
            _ = SetTimer(owner, ShowTimer, 20, tick);
        try
        {
            Marshal.WriteInt16(file, 0);
            var window = new OpenFileName
            {
                StructSize = Marshal.SizeOf<OpenFileName>(),
                Owner = owner,
                Filter = "Lunet projects (*.zip, *.json)\0*.zip;*.json\0All files (*.*)\0*.*\0",
                FilterIndex = 1,
                File = file,
                MaxFile = FileLength,
                InitialDir = folder,
                Title = "Open a project",
                Flags = OfnExplorer | OfnFileMustExist | OfnPathMustExist | OfnHideReadOnly | OfnNoChangeDir | OfnEnableSizing,
            };
            return GetOpenFileNameW(ref window) ? Marshal.PtrToStringUni(file) : null;
        }
        finally
        {
            Marshal.FreeHGlobal(file);
            // The browser in front again with the keys, as before its key was pressed: the Open window closed at a key
            // or click of its own, so Windows lets the desk program give the front away.
            if (inFront != IntPtr.Zero && IsWindow(inFront) && GetForegroundWindow() != inFront)
                _ = SetForegroundWindow(inFront);
            if (owner != IntPtr.Zero)
                _ = DestroyWindow(owner);   // and its timer with it
            GC.KeepAlive(tick);   // Windows may call it until then
        }
    }

    // The work area of the screen of a window; the first screen's for none.
    private static Rectangle ScreenOf(IntPtr window)
    {
        IntPtr monitor = MonitorFromWindow(window, MonitorDefaultToNearest);
        var info = new MonitorInfo { Size = Marshal.SizeOf<MonitorInfo>() };
        return monitor != IntPtr.Zero && GetMonitorInfoW(monitor, ref info)
            ? info.Work
            : new Rectangle { Left = 0, Top = 0, Right = 1280, Bottom = 720 };
    }

    // The Open window once it shows: the window of this thread that the hidden one owns; none before.
    private static IntPtr ShownBy(IntPtr owner)
    {
        IntPtr shown = IntPtr.Zero;
        _ = EnumThreadWindows(
            GetCurrentThreadId(),
            (window, _) =>
            {
                if (!IsWindowVisible(window) || GetWindow(window, OwnerOf) != owner)
                    return true;

                shown = window;
                return false;
            },
            IntPtr.Zero);
        return shown;
    }

    // Puts the Open window in the middle of the screen, measured as the Open window's thread measures, in the screen's
    // own pixels.
    private static void Centre(IntPtr window, Rectangle screen)
    {
        IntPtr before = SetThreadDpiAwarenessContext(PerMonitorAwareV2);
        try
        {
            if (!GetWindowRect(window, out Rectangle at))
                return;

            int x = screen.Left + Math.Max(0, ((screen.Right - screen.Left) - (at.Right - at.Left)) / 2);
            int y = screen.Top + Math.Max(0, ((screen.Bottom - screen.Top) - (at.Bottom - at.Top)) / 2);
            _ = SetWindowPos(window, IntPtr.Zero, x, y, 0, 0, NoSizeNoOrderNoActivate);
        }
        finally
        {
            if (before != IntPtr.Zero)
                _ = SetThreadDpiAwarenessContext(before);
        }
    }

    // Gives the Open window the keys. Windows lets only the program in front, or the one whose input came last, take
    // the front; else the window shows without the keys. An input of nothing (a mouse that does not move) makes the
    // desk program the one whose input came last; where that is not enough, this thread shares the input of the window
    // in front for a moment, as if it were that window.
    private static void TakeTheKeys(IntPtr window)
    {
        IntPtr front = GetForegroundWindow();
        if (front == IntPtr.Zero || front == window)
            return;   // no window in front to take them from (not on the screen's desktop), or it has them already

        var nothing = new[] { new Input { Type = InputMouse } };
        _ = SendInput((uint)nothing.Length, nothing, Marshal.SizeOf<Input>());
        if (SetForegroundWindow(window))
            return;

        uint frontThread = GetWindowThreadProcessId(front, IntPtr.Zero);
        uint thread = GetCurrentThreadId();
        if (frontThread == 0 || frontThread == thread || !AttachThreadInput(thread, frontThread, true))
            return;
        try
        {
            _ = SetForegroundWindow(window);
        }
        finally
        {
            _ = AttachThreadInput(thread, frontThread, false);
        }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct OpenFileName
    {
        public int StructSize;
        public IntPtr Owner;
        public IntPtr Instance;
        public string? Filter;
        public IntPtr CustomFilter;
        public int MaxCustomFilter;
        public int FilterIndex;
        public IntPtr File;
        public int MaxFile;
        public IntPtr FileTitle;
        public int MaxFileTitle;
        public string? InitialDir;
        public string? Title;
        public int Flags;
        public short FileOffset;
        public short FileExtension;
        public string? DefaultExtension;
        public IntPtr CustomData;
        public IntPtr Hook;
        public string? TemplateName;
        public IntPtr Reserved;
        public int Reserved2;
        public int FlagsEx;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Rectangle
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo
    {
        public int Size;
        public Rectangle Monitor;
        public Rectangle Work;
        public int Flags;
    }

    // INPUT with its mouse part, the largest of the three it may hold, so it is as long as Windows' own.
    [StructLayout(LayoutKind.Sequential)]
    private struct Input
    {
        public uint Type;
        public MouseInput Mouse;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MouseInput
    {
        public int X;
        public int Y;
        public uint Data;
        public uint Flags;
        public uint Time;
        public IntPtr ExtraInfo;
    }

    [DllImport("comdlg32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetOpenFileNameW(ref OpenFileName window);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern IntPtr CreateWindowExW(
        uint extendedStyle, string className, string title, uint style, int x, int y, int width, int height, IntPtr parent, IntPtr menu, IntPtr instance, IntPtr parameter);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool DestroyWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetMonitorInfoW(IntPtr monitor, ref MonitorInfo info);

    [DllImport("user32.dll")]
    private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EnumThreadWindows(uint thread, EnumWindows callback, IntPtr parameter);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindowVisible(IntPtr window);

    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr window, uint command);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowRect(IntPtr window, out Rectangle rectangle);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern UIntPtr SetTimer(IntPtr window, UIntPtr id, uint milliseconds, TimerTick tick);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool KillTimer(IntPtr window, UIntPtr id);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetForegroundWindow(IntPtr window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindow(IntPtr window);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint SendInput(uint count, [In] Input[] inputs, int size);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr process);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool AttachThreadInput(uint attach, uint attachTo, [MarshalAs(UnmanagedType.Bool)] bool join);

    private delegate bool EnumWindows(IntPtr window, IntPtr parameter);

    private delegate void TimerTick(IntPtr window, uint message, UIntPtr id, uint time);
}
