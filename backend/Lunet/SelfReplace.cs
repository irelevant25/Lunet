using System.ComponentModel;
using System.Diagnostics;
using System.Windows.Forms;

namespace Lunet;

/// <summary>
/// How Lunet.exe updates itself (see AppUpdate): the running exe is renamed to "Lunet.exe.old"
/// (Windows lets the file of a running program be renamed, not deleted), the new one takes its name and
/// is started with the same command line and "--Update:WaitFor=" this process; this one ends a moment
/// later. The new one waits for it to end before it takes the port and the icon
/// (<see cref="WaitForTheOneBefore"/>), says that it runs once its desk has the port (<see cref="SayReady"/>),
/// and deletes the old file (<see cref="CleanUp"/>). A watcher started from the old file meanwhile
/// (<see cref="Watch"/>, UpdateWatch) puts the one before back, and starts it, when the new one does not say so.
/// </summary>
internal sealed class SelfReplace : ISelfReplace
{
    private const string WaitForArgument = "--Update:WaitFor=";
    private const string OpenPageArgument = "--Tray:OpenPage=";
    private const string WatchArgument = "--Update:Watch=";
    private const string VersionArgument = "--Update:Version=";
    private const string FellBackArgument = "--Update:FellBack=";

    // The word of a new Lunet that it runs: held for as long as it runs, so that a watcher that opens it late finds it.
    private static EventWaitHandle? s_ready;

    // How long a new Lunet waits for the one before it to end.
    private static readonly TimeSpan WaitLimit = TimeSpan.FromSeconds(30);

    // How long the one before still runs once the new one is started: its answer goes out meanwhile.
    private static readonly TimeSpan ExitDelay = TimeSpan.FromSeconds(1);

    private readonly string[] _args;
    private readonly string _exe;
    private Action? _exit;

    /// <param name="args">The command line Lunet was started with: the new one gets it too.</param>
    public SelfReplace(string[] args)
    {
        _args = args;

        // Taken now: once renamed, the running file has another name.
        _exe = Environment.ProcessPath ?? Path.Combine(AppContext.BaseDirectory, "Lunet.exe");
    }

    /// <inheritdoc/>
    public string ExePath => _exe;

    /// <inheritdoc/>
    public string? CannotReplace
    {
        get
        {
            if (_exit is null)
                return "Lunet is still starting.";

            string folder = Path.GetDirectoryName(_exe) ?? "";
            try
            {
                // a file that is gone when it is closed: whether the folder may be written
                using (File.Create(Path.Combine(folder, $"{Path.GetFileName(_exe)}.{Environment.ProcessId}.probe"), 1, FileOptions.DeleteOnClose))
                {
                }

                return null;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                return $"Lunet may not write in its folder ({folder}): download the new Lunet.exe from the releases on GitHub and put it there in place of this one.";
            }
        }
    }

    /// <summary>
    /// Started by an update: waits until the Lunet before has ended, so that the port, the icon and the
    /// signal of the first Lunet are free. Does nothing for a start of the usual kind.
    /// </summary>
    /// <param name="args">The command line.</param>
    public static void WaitForTheOneBefore(string[] args)
    {
        string? given = args.LastOrDefault(argument => argument.StartsWith(WaitForArgument, StringComparison.OrdinalIgnoreCase));
        if (given is null || !int.TryParse(given.AsSpan(WaitForArgument.Length), out int id))
            return;

        try
        {
            using Process before = Process.GetProcessById(id);
            before.WaitForExit(WaitLimit);
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or Win32Exception)
        {
            // it has ended already
        }
    }

    /// <summary>True when Lunet was started as the watcher of an update.</summary>
    /// <param name="args">The command line.</param>
    public static bool IsWatch(string[] args)
    {
        return args.Any(argument => argument.StartsWith(WatchArgument, StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>
    /// The watcher of an update, run from the file of the Lunet before ("Lunet.exe.old"): waits for the new one to say
    /// that it runs. Without that word in two minutes, or when it ends before, the new one goes, and the one before
    /// takes its place again and is started, saying so (UpdateWatch).
    /// </summary>
    /// <param name="args">The command line: the one Lunet was started with, and the new one's process and version.</param>
    /// <returns>The exit code.</returns>
    public static int Watch(string[] args)
    {
        if (Value(args, WatchArgument) is not { } given || !int.TryParse(given, out int id))
            return 1;

        string self = Environment.ProcessPath ?? "";
        if (!self.EndsWith(".old", StringComparison.OrdinalIgnoreCase))
            return 1;   // only the file of the Lunet before watches

        string exe = self[..^".old".Length];
        Process? next;
        try
        {
            next = Process.GetProcessById(id);
        }
        catch (ArgumentException)
        {
            next = null;   // it has ended already
        }

        var clock = Stopwatch.StartNew();
        using (next)
        using (var ready = new EventWaitHandle(false, EventResetMode.ManualReset, UpdateWatch.ReadyName(id)))
        {
            bool said = UpdateWatch.WaitForWord(
                () => ready.WaitOne(0),
                () => next is null || next.HasExited,
                UpdateWatch.ReadyLimit,
                () => clock.Elapsed,
                Thread.Sleep);
            if (said)
                return 0;   // it runs; it deletes this file once this one has ended

            try
            {
                if (next is { HasExited: false })
                {
                    next.Kill(entireProcessTree: true);
                    next.WaitForExit(10_000);
                }
            }
            catch (Exception e) when (e is InvalidOperationException or Win32Exception)
            {
                // it ended meanwhile
            }
        }

        try
        {
            UpdateWatch.PutBack(self, exe, Thread.Sleep);
            var start = new ProcessStartInfo(exe) { UseShellExecute = false, WorkingDirectory = Environment.CurrentDirectory };
            foreach (string argument in args.Where(argument => !IsUpdateArgument(argument)))
                start.ArgumentList.Add(argument);
            start.ArgumentList.Add(FellBackArgument + (Value(args, VersionArgument) ?? ""));

            // The Lunet the update came from may still be ending (its lights fade out for up to 5 s): the one put back
            // waits for it, or it finds that one's signal, takes itself for a second start and ends: no desk ran then.
            if (Value(args, WaitForArgument) is { } before)
                start.ArgumentList.Add(WaitForArgument + before);
            using Process? back = Process.Start(start);
            return 0;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or Win32Exception)
        {
            MessageBox.Show(
                $"The new Lunet did not start after the update, and the one before could not be put back: {e.Message}\n\n"
                + $"Rename {Path.GetFileName(self)} to {Path.GetFileName(exe)} by hand.",
                "Lunet",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            return 1;
        }
    }

    /// <summary>
    /// Lunet runs (its desk has the port): it says so to the watcher of the update that started it, if any. Harmless
    /// when there is none.
    /// </summary>
    public static void SayReady()
    {
        s_ready = new EventWaitHandle(true, EventResetMode.ManualReset, UpdateWatch.ReadyName(Environment.ProcessId));
        s_ready.Set();
    }

    /// <summary>The version a watcher put this Lunet back from (the new one did not start); null for a start of the usual kind.</summary>
    /// <param name="args">The command line.</param>
    public static string? FellBackFrom(string[] args)
    {
        return Value(args, FellBackArgument);
    }

    /// <summary>How Lunet ends: the tray's Exit, once it is there.</summary>
    /// <param name="exit">Ends Lunet from any thread.</param>
    public void UseExit(Action exit)
    {
        _exit = exit;
    }

    /// <summary>
    /// Lunet runs: the file of the Lunet before an update, and a download that did not end, go. A file
    /// that is still held is tried again a few times, then left for the next start.
    /// </summary>
    public void CleanUp()
    {
        _ = Task.Run(async () =>
        {
            foreach (string leftOver in new[] { _exe + ".old", _exe + ".new" })
            {
                // the old one may still be held for a moment by the watcher of the update
                for (int attempt = 0; attempt < 40 && File.Exists(leftOver); attempt++)
                {
                    try
                    {
                        File.Delete(leftOver);
                    }
                    catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                    {
                        await Task.Delay(500);
                    }
                }
            }
        });
    }

    /// <inheritdoc/>
    public void ReplaceAndRestart(string newExe, string version)
    {
        Action exit = _exit ?? throw new DeskException("Lunet is still starting.");
        string old = _exe + ".old";
        if (File.Exists(old))
            File.Delete(old);

        File.Move(_exe, old);
        try
        {
            File.Move(newExe, _exe);
        }
        catch
        {
            File.Move(old, _exe);
            throw;
        }

        try
        {
            var start = new ProcessStartInfo(_exe)
            {
                UseShellExecute = false,
                WorkingDirectory = Environment.CurrentDirectory,
            };
            foreach (string argument in _args.Where(argument => !IsUpdateArgument(argument)))
                start.ArgumentList.Add(argument);

            // the pages are open already: they connect to the new one by themselves
            start.ArgumentList.Add(WaitForArgument + Environment.ProcessId);
            start.ArgumentList.Add(OpenPageArgument + "false");
            using Process? started = Process.Start(start);

            // the watcher, from the file of this one: it puts this one back when the new one does not say it runs
            if (started is not null)
            {
                try
                {
                    var watch = new ProcessStartInfo(old) { UseShellExecute = false, WorkingDirectory = Environment.CurrentDirectory };
                    foreach (string argument in _args.Where(argument => !IsUpdateArgument(argument)))
                        watch.ArgumentList.Add(argument);
                    watch.ArgumentList.Add(OpenPageArgument + "false");
                    watch.ArgumentList.Add(WatchArgument + started.Id);
                    watch.ArgumentList.Add(WaitForArgument + Environment.ProcessId);   // for the one it may put back
                    watch.ArgumentList.Add(VersionArgument + version);
                    using Process? watcher = Process.Start(watch);
                }
                catch (Exception e) when (e is Win32Exception or InvalidOperationException or IOException)
                {
                    // the update goes on without one: as before, a new one that does not start is put back by hand
                }
            }
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException or IOException)
        {
            // this one back in its place: Lunet stays as it was
            File.Delete(_exe);
            File.Move(old, _exe);
            throw new DeskException($"The new Lunet could not be started: {e.Message}");
        }

        _ = Task.Delay(ExitDelay).ContinueWith(_ => exit(), TaskScheduler.Default);
    }

    // The arguments an update adds, which a start of the usual kind does not get again.
    private static bool IsUpdateArgument(string argument)
    {
        return argument.StartsWith("--Update:", StringComparison.OrdinalIgnoreCase)
            || argument.StartsWith(OpenPageArgument, StringComparison.OrdinalIgnoreCase);
    }

    private static string? Value(string[] args, string name)
    {
        string? given = args.LastOrDefault(argument => argument.StartsWith(name, StringComparison.OrdinalIgnoreCase));
        return given?[name.Length..];
    }
}
