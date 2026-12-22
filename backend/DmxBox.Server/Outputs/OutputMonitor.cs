using System.Collections.Concurrent;
using System.Diagnostics;

namespace DmxBox.Server.Outputs;

/// <summary>
/// What each output sent last, for the monitor of the Outputs tab: for each of its ports the universe, the 512 levels as
/// they went out, and how many times a second they went (the review's X3: the pages showed the desk's own levels, not
/// what the outputs sent, so a last frame that never went out was not seen). The senders note every frame here (an
/// Art-Net or sACN port, a USB interface, the levels sent to a box); <see cref="Watch"/> reads it. Thread-safe.
/// </summary>
internal sealed class OutputMonitor
{
    // The rate is counted over this long: steady, and a stop shows within it.
    private static readonly TimeSpan Window = TimeSpan.FromSeconds(2);

    private readonly ConcurrentDictionary<(string Output, int Port), PortRecord> _ports = new();
    private readonly ConcurrentDictionary<string, double> _answers = new(StringComparer.Ordinal);
    private readonly Func<TimeSpan> _now;

    /// <summary>A monitor on the clock of the PC.</summary>
    /// <param name="now">The time of now; null for a clock of its own (the tests pass theirs).</param>
    public OutputMonitor(Func<TimeSpan>? now = null)
    {
        var clock = Stopwatch.StartNew();
        _now = now ?? (() => clock.Elapsed);
    }

    /// <summary>The name of an output for the monitor: its kind and where it goes, "artnet 192.0.2.50", "box 198.51.100.7".</summary>
    /// <param name="kind">The kind of the output (<see cref="OutputPlan.Kind"/>), or "box".</param>
    /// <param name="target">Where it goes (<see cref="OutputPlan.Target"/>), or the box's address.</param>
    public static string KeyOf(string kind, string target) => $"{kind} {target}";

    /// <summary>A frame went out: what it held, by an output's port.</summary>
    /// <param name="output">The output, see <see cref="KeyOf"/>.</param>
    /// <param name="port">The port of the output, from 1.</param>
    /// <param name="universe">The universe of the project it played, 0 for none.</param>
    /// <param name="levels">The levels that went out.</param>
    public void Sent(string output, int port, int universe, ReadOnlySpan<byte> levels)
    {
        PortRecord record = _ports.GetOrAdd((output, port), _ => new PortRecord());
        TimeSpan now = _now();
        lock (record)
        {
            record.Universe = universe;
            record.Levels = levels.ToArray();
            record.At = now;
            record.Times.Enqueue(now);
            Trim(record, now);
        }
    }

    /// <summary>How long a box takes to answer, in milliseconds, smoothed: noted by its link at every ping.</summary>
    /// <param name="output">The box, see <see cref="KeyOf"/>.</param>
    /// <param name="milliseconds">The time.</param>
    public void Answered(string output, double milliseconds)
    {
        _answers[output] = milliseconds;
    }

    /// <summary>What an output sent, by its ports: nothing for one that sent nothing yet.</summary>
    /// <param name="output">The output, see <see cref="KeyOf"/>.</param>
    public OutputWatch Watch(string output)
    {
        TimeSpan now = _now();
        var ports = new List<OutputPortWatch>();
        foreach (KeyValuePair<(string Output, int Port), PortRecord> entry in _ports.Where(entry => entry.Key.Output == output).OrderBy(entry => entry.Key.Port))
        {
            PortRecord record = entry.Value;
            lock (record)
            {
                Trim(record, now);
                ports.Add(new OutputPortWatch(
                    entry.Key.Port,
                    record.Universe,
                    Math.Round(record.Times.Count / Window.TotalSeconds, 1),
                    Math.Round((now - record.At).TotalSeconds, 1),
                    ChannelLevels.Lit(Array.ConvertAll(record.Levels, level => (int)level))));
            }
        }

        return new OutputWatch([.. ports])
        {
            AnswerMs = _answers.TryGetValue(output, out double answer) ? Math.Round(answer, 1) : null,
        };
    }

    private static void Trim(PortRecord record, TimeSpan now)
    {
        while (record.Times.TryPeek(out TimeSpan oldest) && now - oldest > Window)
            record.Times.Dequeue();
    }

    private sealed class PortRecord
    {
        public int Universe { get; set; }

        public byte[] Levels { get; set; } = [];

        public TimeSpan At { get; set; }

        public Queue<TimeSpan> Times { get; } = new();
    }
}

/// <summary>What an output sent, for the monitor of the Outputs tab.</summary>
/// <param name="Ports">Each of its ports that sent something, by its number.</param>
/// <remarks>Public only because the hub's answers are.</remarks>
public sealed record OutputWatch(OutputPortWatch[] Ports)
{
    /// <summary>For a dmxbox: how long it takes to answer, in milliseconds; null for the other outputs.</summary>
    public double? AnswerMs { get; init; }
}

/// <summary>What one port of an output sent last.</summary>
/// <param name="Port">The port, from 1.</param>
/// <param name="Universe">The universe of the project it played, 0 for none.</param>
/// <param name="FramesPerSecond">How many times a second it sent, over the last two seconds.</param>
/// <param name="SecondsSince">How long ago it sent last.</param>
/// <param name="Lit">The levels it sent, only those above 0; null when all were 0.</param>
/// <remarks>Public only because the hub's answers are.</remarks>
public sealed record OutputPortWatch(int Port, int Universe, double FramesPerSecond, double SecondsSince, ChannelLevels? Lit);
