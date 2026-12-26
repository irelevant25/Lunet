namespace DmxBox.Server.Logging;

/// <summary>
/// The log of the requests the server refuses before it knows who sends them (a name that is not this PC's, a stranger's
/// web page): the first <see cref="MostInARound"/> of a minute, and then how many more there were. Each was a line of its
/// own, and any device of the network could fill the disk with them while LAN was lit: 6 MB a second from one loop (the
/// second review's S17).
/// </summary>
/// <remarks>Thread-safe.</remarks>
internal sealed class RefusalLog
{
    /// <summary>How many refusals of a minute are written.</summary>
    public const int MostInARound = 10;

    private const int MostLetters = 120;
    private static readonly TimeSpan Round = TimeSpan.FromMinutes(1);

    private readonly Lock _lock = new();
    private readonly ILogger _log;
    private readonly Func<long> _milliseconds;
    private long _began = long.MinValue;
    private int _said;
    private long _more;

    /// <summary>Makes it.</summary>
    /// <param name="log">Where the lines go.</param>
    /// <param name="milliseconds">A clock in milliseconds that only runs forward; the tests pass their own.</param>
    public RefusalLog(ILogger log, Func<long>? milliseconds = null)
    {
        _log = log;
        _milliseconds = milliseconds ?? (() => Environment.TickCount64);
    }

    /// <summary>A refusal: written, or only counted.</summary>
    /// <param name="line">What was refused, and why.</param>
    public void Say(string line)
    {
        long more = 0;
        bool last;
        lock (_lock)
        {
            long now = _milliseconds();
            if (_began == long.MinValue || now - _began >= Round.TotalMilliseconds)
            {
                (more, _more, _said, _began) = (_more, 0, 0, now);
            }
            else if (_said >= MostInARound)
            {
                _more++;
                return;
            }

            last = ++_said == MostInARound;
        }

        if (more > 0)
            _log.LogWarning("{Count} more requests were refused since.", more);
        _log.LogWarning("{Line}{End}", line, last ? " Further ones are only counted for a minute." : "");
    }

    /// <summary>What a request says of itself, short enough for a line: a path may have 8,000 letters.</summary>
    /// <param name="text">The text, or null.</param>
    public static string Short(string? text)
    {
        return text is null ? "" : text.Length <= MostLetters ? text : text[..MostLetters] + "...";
    }
}
