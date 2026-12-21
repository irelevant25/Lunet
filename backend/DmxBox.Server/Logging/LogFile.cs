using System.Globalization;
using System.Text;

namespace DmxBox.Server.Logging;

/// <summary>
/// The log of the desk program in files, one for each day, in the folder "logs" beside the autosave file: what
/// the console of run.cmd or the log window of Lunet.exe shows, kept after the program ended, so that after a
/// crash in a show there is something to go by. Every line is written through at once, and the files of the
/// last <see cref="DaysKept"/> days are kept.
/// </summary>
/// <remarks>
/// An error that nothing caught ends the program; <see cref="WatchCrashes"/> has it written into the file
/// first, with its trace.
/// </remarks>
internal sealed class LogFile : ILoggerProvider
{
    /// <summary>How many days of log files are kept; older ones are deleted.</summary>
    public const int DaysKept = 7;

    /// <summary>The name of the folder of the log files, beside the autosave file.</summary>
    public const string FolderName = "logs";

    // "lunet-2026-12-21.log": the files sort by their day.
    private const string Prefix = "lunet-";
    private const string Extension = ".log";

    // The desk program's own names are written without their namespaces: "BoxLink", not
    // "DmxBox.Server.Boxes.BoxLink", as in the log window.
    private const string OwnNamespace = "DmxBox.Server.";

    private readonly string _folder;
    private readonly Func<DateTime> _now;
    private readonly Lock _lock = new();
    private StreamWriter? _writer;
    private DateOnly _day;
    private DateOnly? _failedOn;   // the day the folder could not be written: tried again the next day
    private bool _watching;

    /// <summary>Prepares the log; its first line opens the file of the day.</summary>
    /// <param name="folder">The folder of the files, made when the first line comes.</param>
    /// <param name="now">The time of this PC; the tests pass their own.</param>
    public LogFile(string folder, Func<DateTime>? now = null)
    {
        _folder = folder;
        _now = now ?? (() => DateTime.Now);
    }

    /// <summary>The folder of the files.</summary>
    public string Folder => _folder;

    /// <summary>The log's files that are there now, the oldest first.</summary>
    public string[] Files()
    {
        try
        {
            return Directory.Exists(_folder)
                ? [.. Directory.GetFiles(_folder, Prefix + "*" + Extension).Order(StringComparer.Ordinal)]
                : [];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return [];
        }
    }

    /// <summary>
    /// Writes an error that nothing caught into the file, before it ends the program; and an error of work in the
    /// background that nothing waited for, which ends nothing. Once for the program: the tests build many servers.
    /// </summary>
    public void WatchCrashes()
    {
        lock (_lock)
        {
            if (_watching)
                return;

            _watching = true;
        }

        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            Write(LogLevel.Critical, "Lunet", "The desk program ends on an error that nothing caught.", e.ExceptionObject as Exception);
        TaskScheduler.UnobservedTaskException += (_, e) =>
            Write(LogLevel.Warning, "Lunet", "Work in the background failed, and nothing waited for it.", e.Exception);
    }

    /// <summary>Writes a line, with the error under it if one came with it. Any thread; never throws.</summary>
    /// <param name="level">How serious it is.</param>
    /// <param name="category">Who wrote it.</param>
    /// <param name="message">What it says.</param>
    /// <param name="error">The error, or null.</param>
    public void Write(LogLevel level, string category, string message, Exception? error = null)
    {
        DateTime now = _now();
        if (category.StartsWith(OwnNamespace, StringComparison.Ordinal))
            category = category[(category.LastIndexOf('.') + 1)..];

        var line = new StringBuilder();
        line.Append(now.ToString("yyyy-MM-dd HH:mm:ss.fff", CultureInfo.InvariantCulture))
            .Append(' ').Append(LevelName(level)).Append(' ').Append(category).Append(": ").Append(message);
        if (error is not null)
            line.AppendLine().Append(error);
        line.AppendLine();

        lock (_lock)
        {
            StreamWriter? writer = WriterFor(DateOnly.FromDateTime(now));
            if (writer is null)
                return;

            try
            {
                writer.Write(line.ToString());
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or ObjectDisposedException)
            {
                Close();
            }
        }
    }

    ILogger ILoggerProvider.CreateLogger(string categoryName)
    {
        return new Writer(this, categoryName);
    }

    /// <summary>Closes the file of the day; a line after this opens it again.</summary>
    public void Dispose()
    {
        lock (_lock)
            Close();
    }

    // Call with the lock held. The file of the day, opened (and the old files deleted) on the first line of a day;
    // null while the folder cannot be written.
    private StreamWriter? WriterFor(DateOnly day)
    {
        if (_writer is not null && day == _day)
            return _writer;
        if (_failedOn == day)
            return null;

        Close();
        try
        {
            Directory.CreateDirectory(_folder);
            string file = Path.Combine(_folder, Prefix + day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + Extension);
            var stream = new FileStream(file, FileMode.Append, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
            _writer = new StreamWriter(stream, new UTF8Encoding(encoderShouldEmitUTF8Identifier: false)) { AutoFlush = true };
            _day = day;
            _failedOn = null;
            DeleteOld(day);
            return _writer;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
        {
            _failedOn = day;
            return null;
        }
    }

    // Call with the lock held. The files of the days before the last DaysKept go.
    private void DeleteOld(DateOnly today)
    {
        string oldest = Prefix + today.AddDays(1 - DaysKept).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + Extension;
        foreach (string file in Files())
        {
            if (string.CompareOrdinal(Path.GetFileName(file), oldest) >= 0)
                continue;

            try
            {
                File.Delete(file);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                // open in an editor: the next day tries again
            }
        }
    }

    // Call with the lock held.
    private void Close()
    {
        try
        {
            _writer?.Dispose();
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException)
        {
            // the disk went away: nothing more to write
        }

        _writer = null;
    }

    private static string LevelName(LogLevel level) => level switch
    {
        LogLevel.Trace => "trace",
        LogLevel.Debug => "debug",
        LogLevel.Information => "info",
        LogLevel.Warning => "WARNING",
        LogLevel.Error => "ERROR",
        LogLevel.Critical => "CRITICAL",
        _ => level.ToString(),
    };

    private sealed class Writer(LogFile file, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull
        {
            return null;
        }

        public bool IsEnabled(LogLevel logLevel)
        {
            return logLevel != LogLevel.None;
        }

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (IsEnabled(logLevel))
                file.Write(logLevel, category, formatter(state, exception), exception);
        }
    }
}
