namespace DmxBox.Server.Logging;

/// <summary>
/// Tells every page when the desk program logs a fault in itself: an error of its own work in the background (the
/// autosave, the outputs, the sound, MIDI), which before only the console or the log window showed. The page
/// shows it in the top bar; the work goes on. The same text goes out once a minute at most.
/// </summary>
/// <remarks>
/// Refusals are no faults (they are logged as information), and a hub call that failed is told to the page that
/// made it: neither goes to every page.
/// </remarks>
internal sealed class PageFaults : ILoggerProvider
{
    private static readonly TimeSpan Again = TimeSpan.FromMinutes(1);

    // The host's own line when a background service failed and ended: it counts too.
    private const string HostCategory = "Microsoft.Extensions.Hosting.Internal.Host";
    private const string OwnNamespace = "DmxBox.";
    private const string HubCategory = "DmxBox.Server.Api.DeskHub";

    // True on a thread while it tells the pages: finding them can log in turn, and that line is not told again.
    [ThreadStatic]
    private static bool t_telling;

    private readonly Func<IDeskClient?> _pages;
    private readonly Func<long> _milliseconds;
    private readonly Lock _lock = new();
    private readonly Dictionary<string, long> _told = new(StringComparer.Ordinal);

    /// <summary>Makes the provider.</summary>
    /// <param name="pages">Every page, once the hub is there; null before.</param>
    /// <param name="milliseconds">A clock in milliseconds that only runs forward; the tests pass their own.</param>
    public PageFaults(Func<IDeskClient?> pages, Func<long>? milliseconds = null)
    {
        _pages = pages;
        _milliseconds = milliseconds ?? (() => Environment.TickCount64);
    }

    /// <summary>A line of the log: a fault goes to the pages. Any thread; never throws.</summary>
    /// <param name="level">How serious it is.</param>
    /// <param name="category">Who wrote it.</param>
    /// <param name="message">What it says, in plain words.</param>
    /// <param name="error">The error, whose message is added; or null.</param>
    public void Take(LogLevel level, string category, string message, Exception? error)
    {
        if (level < LogLevel.Error || !Counts(category) || t_telling)
            return;

        string text = error is null || message.Contains(error.Message, StringComparison.Ordinal)
            ? message
            : $"{message.TrimEnd('.')}: {error.Message}";
        long now = _milliseconds();
        lock (_lock)
        {
            if (_told.TryGetValue(text, out long at) && now - at < Again.TotalMilliseconds)
                return;

            _told[text] = now;
        }

        t_telling = true;
        try
        {
            _ = _pages()?.Fault(text);
        }
        catch (Exception e) when (e is ObjectDisposedException or InvalidOperationException)
        {
            // the server stops: no page to tell
        }
        finally
        {
            t_telling = false;
        }
    }

    ILogger ILoggerProvider.CreateLogger(string categoryName)
    {
        return new Writer(this, categoryName);
    }

    void IDisposable.Dispose()
    {
    }

    private static bool Counts(string category)
    {
        return category == HostCategory
            || (category.StartsWith(OwnNamespace, StringComparison.Ordinal) && category != HubCategory);
    }

    private sealed class Writer(PageFaults faults, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state)
            where TState : notnull
        {
            return null;
        }

        public bool IsEnabled(LogLevel logLevel)
        {
            return logLevel >= LogLevel.Error && logLevel != LogLevel.None;
        }

        public void Log<TState>(
            LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (IsEnabled(logLevel))
                faults.Take(logLevel, category, formatter(state, exception), exception);
        }
    }
}
