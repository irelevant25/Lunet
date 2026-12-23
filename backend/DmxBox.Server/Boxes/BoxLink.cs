using System.Diagnostics;
using System.Globalization;
using System.Net.Sockets;

namespace DmxBox.Server.Boxes;

/// <summary>
/// Keeps one box showing what the desk says, for as long as the server runs. It looks for the
/// box until it answers, sends it every change of the desk's output, and watches for the two
/// things the box does by itself: its blackout button, and a restart. <see cref="BoxNetwork"/>
/// has a link for every box it looks for.
/// </summary>
/// <remarks>
/// A box has an output for each universe it sends: its channels, as its answer says them, divided
/// by 512. Each output gets the levels of the universe the wiring gives it (<see cref="BoxWiring"/>),
/// and nothing (zeros) where it plays none.
/// </remarks>
/// <remarks>
/// The desk's blackout is part of its output: it darkens the light and leaves the attributes of
/// the lights, such as the pan of a moving head, where they are, on every kind of output alike.
/// The box has a blackout of its own, which its button switches: that one makes everything dark,
/// the attributes too, and it is what the button does while no desk program runs. While the box
/// is connected its own blackout stays off: a press of the button, which the link sees at the
/// next ping (10 a second), switches the desk's blackout over, and once the box has the desk's
/// output with it, the link takes the box's own blackout off again.
/// </remarks>
/// <remarks>
/// A box with a DMX input (dmxbox 5, and the archived 4) is also asked what came in there, in every round, while
/// someone listens (<see cref="ListenToInput"/>): the MIDI of the desk, for which its DMX IN is a
/// device among the controllers.
/// </remarks>
/// <remarks>
/// The link has a thread of its own, because a request to a box that does not answer blocks
/// for most of a second. All requests come from that thread, one after the other.
/// </remarks>
internal sealed class BoxLink : IDisposable
{
    // 40 rounds a second. The box sends about 43 DMX frames a second, so more would be wasted.
    private static readonly TimeSpan RoundInterval = TimeSpan.FromMilliseconds(25);

    // How often a connected box is asked for its state: 10 times a second, so that its blackout
    // button works at once, and a box that restarted gets its look back within a moment.
    private static readonly TimeSpan PingInterval = TimeSpan.FromMilliseconds(100);

    // How often a missing box is looked for.
    private static readonly TimeSpan RetryInterval = TimeSpan.FromSeconds(1);

    private readonly Desk _desk;
    private readonly OutputMonitor? _monitor;
    private readonly IBox _box;
    private readonly IDeskClient _clients;
    private readonly ILogger<BoxLink> _logger;
    private readonly Func<int[]> _universesOf;
    private readonly Action? _changed;

    // Read by the network and the hub, replaced by the link's thread.
    private volatile BoxStatus _status;

    // 1 when the wiring changed: the next round sends the output again.
    private int _resend;

    // Who listens to the box's DMX IN; null while nobody does. Replaced by any thread.
    private volatile InputListener? _listener;

    // The name of the box's DMX IN among the MIDI devices while the box answers and has one.
    private volatile string? _inputName;

    // Everything below belongs to the link's thread alone.
    private bool _connected;
    private bool _pushHeld;         // the box was found or restarted while the desk held its output: it gets everything once it lets go
    private TimeSpan _nextPing;     // when to ping next: to find the box, or to check on it
    private BoxSettings? _settingsToSend;   // settings the Outputs tab gave, for the next round (any thread sets it)
    private int _storeLook;                 // 1: the look the box sends now goes into its preset 1 in the next round
    private double _answerMs;               // how long a ping takes, smoothed
    private TimeSpan _lastUptime;   // the box's uptime at the last ping
    private long _sentOutput;       // the desk's OutputChanges that belong to the last frame sent
    private TimeSpan _now;          // the time of the round that runs
    private TimeSpan _sentAt;       // when the last frame was read from the desk and sent
    private string? _lastFailure;   // why the box was not reached the last time

    /// <summary>Prepares the link. Nothing is sent until it is run.</summary>
    /// <param name="desk">The desk whose output the box has to show.</param>
    /// <param name="box">The box. The link closes it when it is disposed.</param>
    /// <param name="clients">All connected UIs. They are told when the box's blackout button switched the desk's blackout.</param>
    /// <param name="host">The address of the box, as in <see cref="BoxPlan.Address"/>, for the UI and the log.</param>
    /// <param name="logger">Gets a line when the box comes or goes.</param>
    /// <param name="universesOf">
    /// The universe each output of the box plays now, output 1 first, 0 for none. Null for a box
    /// alone: output 1 plays U1, output 2 U2, as far as the desk has universes.
    /// </param>
    /// <param name="changed">Called on the link's thread when the box comes or goes.</param>
    public BoxLink(
        Desk desk,
        IBox box,
        IDeskClient clients,
        string host,
        ILogger<BoxLink> logger,
        Func<int[]>? universesOf = null,
        Action? changed = null,
        OutputMonitor? monitor = null)
    {
        _desk = desk;
        _monitor = monitor;
        _box = box;
        _clients = clients;
        _logger = logger;
        _universesOf = universesOf ?? AloneOf;
        _changed = changed;
        _status = new BoxStatus(Connected: false, host, Firmware: null);
    }

    /// <summary>Whether the box is connected right now, with its outputs.</summary>
    public BoxStatus Status => _status;

    /// <summary>
    /// The name of the box's DMX IN among the MIDI devices, "DMX IN (switch 3)" for the number set on its
    /// switch, while the box answers and has one (dmxbox 5, and the archived 4); null otherwise.
    /// </summary>
    public string? InputName => _inputName;

    /// <summary>How long the box has had power, as it said at the last ping; null while it does not answer.</summary>
    public TimeSpan? Uptime => _connected ? _lastUptime : null;

    /// <summary>
    /// Hands over what comes in at the box's DMX IN from now on: every channel whose level changed,
    /// with its new level, on the link's thread. The listener before stops. Any thread.
    /// </summary>
    /// <param name="changed">Called with the channel (1-512) and its level.</param>
    public InputListener ListenToInput(Action<int, byte> changed)
    {
        var listener = new InputListener(this, changed);
        _listener?.Lose();
        _listener = listener;
        if (_inputName is null)
            listener.Lose();   // the box is not there (any more): its name will be listed again when it is
        return listener;
    }

    /// <summary>The listener stops; the box is asked no more. Any thread.</summary>
    /// <param name="listener">The listener, if it is still the one.</param>
    internal void StopListening(InputListener listener)
    {
        if (_listener == listener)
            _listener = null;
    }

    /// <summary>
    /// Settings of the box's own, from the Outputs tab: they go to the box in the next round, and its next ping says
    /// them back. Any thread may call this.
    /// </summary>
    /// <param name="settings">The settings.</param>
    public void SendSettings(BoxSettings settings)
    {
        Interlocked.Exchange(ref _settingsToSend, settings);
    }

    /// <summary>
    /// The look the box sends now goes into its preset 1, in the next round: the look its settings can fall back on
    /// when the desk is quiet. Any thread may call this.
    /// </summary>
    public void StoreLook()
    {
        Interlocked.Exchange(ref _storeLook, 1);
    }

    /// <summary>The wiring changed: the box gets its output again in the next round. Any thread may call this.</summary>
    public void ResendSoon()
    {
        Interlocked.Exchange(ref _resend, 1);
    }

    // A box alone plays the first universes, one per output.
    private int[] AloneOf()
    {
        int universes = _desk.Universes;
        return [.. Enumerable.Range(1, _status.Outputs).Select(universe => universe <= universes ? universe : 0)];
    }

    /// <summary>
    /// One round of the link's work: look for the box, or serve the box that is connected.
    /// The link's thread does 40 rounds a second. The tests call this themselves instead of
    /// starting the thread; never do both.
    /// </summary>
    /// <param name="now">
    /// The time on a clock that only runs forward, for example the time since the server started.
    /// </param>
    public void Step(TimeSpan now)
    {
        _now = now;
        try
        {
            if (_connected)
                Serve(now);
            else if (now >= _nextPing)
                Connect(now);
        }
        catch (Exception e)
        {
            // Whatever went wrong, the server has to carry on. The box counts as not connected
            // until a ping gets through again.
            Disconnect(now, e);
        }
    }

    /// <summary>Closes the connection to the box. Stop the link's thread first.</summary>
    public void Dispose()
    {
        _box.Dispose();
    }

    /// <summary>
    /// The link's thread: 40 rounds a second until it is told to stop. <see cref="BoxNetwork"/>
    /// runs it on a thread of its own for every box.
    /// </summary>
    /// <param name="stopping">Signals that the link is to stop.</param>
    public void Run(CancellationToken stopping)
    {
        var clock = Stopwatch.StartNew();
        TimeSpan nextRound = TimeSpan.Zero;
        while (!stopping.IsCancellationRequested)
        {
            try
            {
                Step(clock.Elapsed);
            }
            catch (Exception)
            {
                // Step handles every failure of the box itself. What gets here failed while it was
                // being handled: writing the log line, most likely, because the server is shutting
                // down and its log is closed. An exception that left this thread would end the
                // whole program, so it ends here.
                if (stopping.IsCancellationRequested)
                    return;
            }

            // Wait until the next round is due, not for a fixed 25 ms: Windows wakes a thread
            // in steps of about 16 ms, and this way the error does not add up.
            nextRound += RoundInterval;
            TimeSpan wait = nextRound - clock.Elapsed;
            if (wait > TimeSpan.Zero)
                stopping.WaitHandle.WaitOne(wait);
            else
                nextRound = clock.Elapsed;   // a request took long: carry on from here, do not catch up
        }
    }

    private void Connect(TimeSpan now)
    {
        var took = Stopwatch.StartNew();
        PingInfo info = _box.Ping();
        _answerMs = took.Elapsed.TotalMilliseconds;
        int outputs = OutputsOf(info);

        // Connected before the first frame goes out: the wiring gives a box its universes while
        // it is connected, and the first frame has to carry them. Should the frame fail, the box
        // is reported gone again at once.
        _connected = true;
        _lastUptime = info.Uptime;
        _nextPing = now + PingInterval;
        _lastFailure = null;
        _inputName = info.Abilities.HasFlag(BoxAbilities.DmxIn) && info.BoxNumber is { } number
            ? string.Create(CultureInfo.InvariantCulture, $"DMX IN (switch {number})")
            : null;
        _logger.LogInformation(
            "The box at {Host} is connected, firmware {Firmware}, outputs: {Outputs}.", _status.Host, info.Firmware, outputs);
        Report(new BoxStatus(Connected: true, _status.Host, info.Firmware)
        {
            Outputs = outputs,
            Model = info.Model,
            Settings = info.Settings is { } settings ? BoxSettingsView.Of(settings) : null,
        });
        _monitor?.Answered(OutputMonitor.KeyOf("box", _status.Host), _answerMs);

        // The desk holds its output (it stopped in a show and waits for the owner): the box keeps the
        // look it holds, and gets everything once the desk lets go.
        if (_desk.OutputHeld)
            _pushHeld = true;
        else
            PushEverything();
    }

    // 512 channels for each output; a box that says fewer has one.
    private static int OutputsOf(PingInfo info)
    {
        return Math.Clamp(info.Channels / Desk.UniverseSize, 1, BoxPlan.MaxOutputs);
    }

    private void Serve(TimeSpan now)
    {
        if (_desk.OutputHeld)
        {
            // nothing goes out: only the pings below
        }
        else if (_pushHeld)
        {
            _pushHeld = false;
            PushEverything();
        }
        else
        {
            SendOutputIfChanged();
        }

        if (_inputName is not null && _listener is { Gone: false } listener)
            ReadInput(listener);

        if (Interlocked.Exchange(ref _settingsToSend, null) is { } wanted)
            SetSettings(wanted);
        if (Interlocked.Exchange(ref _storeLook, 0) == 1)
        {
            _box.SavePreset(0);
            _logger.LogInformation("The box at {Host} keeps the look it sends now as its preset 1.", _status.Host);
        }

        if (now >= _nextPing)
        {
            _nextPing = now + PingInterval;
            CheckBox();
        }
    }

    // Settings the box refuses (one of before 3.3) are said in the log; the box stays connected.
    private void SetSettings(BoxSettings settings)
    {
        try
        {
            _box.SetSettings(settings);
            _logger.LogInformation("The box at {Host} has new settings: {Settings}.", _status.Host, settings);
        }
        catch (DmxBoxException e) when (e is not DmxBoxTimeoutException)
        {
            _logger.LogWarning("The box at {Host} keeps its settings: {Reason}", _status.Host, e.Message);
        }
    }

    private void CheckBox()
    {
        var took = Stopwatch.StartNew();
        PingInfo info = _box.Ping();
        _answerMs = 0.8 * _answerMs + 0.2 * took.Elapsed.TotalMilliseconds;

        // An uptime that went backwards: the box started anew and forgot what it was told.
        bool restarted = info.Uptime < _lastUptime;
        _lastUptime = info.Uptime;
        if (restarted)
        {
            _logger.LogInformation("The box at {Host} restarted; it gets the desk's state again.", _status.Host);
            if (_desk.OutputHeld)
                _pushHeld = true;
            else
                PushEverything();
            return;
        }

        // The link keeps the box's own blackout off. If it is on, the button was pressed.
        if (info.Blackout)
            TakeButtonPress();

        // The box went quiet (the desk was silent for its settings' time) and went dark or to a preset: the desk's
        // levels go to it again at once, not only at the next change.
        if (info.WentQuiet && !_desk.OutputHeld)
            SendOutput();

        // how long it takes to answer, for the monitor of the Outputs tab
        _monitor?.Answered(OutputMonitor.KeyOf("box", _status.Host), _answerMs);

        // Its settings, as it says them: the UIs hear of a change (from this desk or another program).
        BoxSettingsView? said = info.Settings is { } settings ? BoxSettingsView.Of(settings) : null;
        if (said != _status.Settings)
            Report(_status with { Settings = said });
    }

    // What a box needs after it was found, or after it restarted: it may hold anything, or nothing.
    private void PushEverything()
    {
        // The desk's master and blackout are already part of the output. The box's own master
        // must not dim it once more.
        _box.Master(Desk.MaxLevel);
        SendOutput();

        // First the right look, then the light: the box's own blackout goes off after the output.
        _box.Blackout(false);
    }

    // The box's button was pressed: it made the box dark by itself, the attributes too. The desk's
    // blackout switches over and the UIs hear of it. The box gets the output with the desk's
    // blackout in it, or without, and only then lets go of its own: dark lights stay dark, and a
    // moving head gets its pan and tilt back.
    private void TakeButtonPress()
    {
        bool on = _desk.ToggleBlackout();
        _ = _clients.BlackoutChanged(on);   // not awaited, see Report
        SendOutput();
        _box.Blackout(false);
    }

    // What a console sent to DMX IN since the last round: the frame, if it is a new one.
    private void ReadInput(InputListener listener)
    {
        DmxInput input = _box.GetInput(listener.Frame);
        if (input.Levels is { } levels)
            listener.Take(input.Frame, levels);
    }

    // Sends when the desk's output changed, when the wiring did, and after a second without either:
    // a net in case a change was not counted.
    private void SendOutputIfChanged()
    {
        if (_desk.OutputChanges != _sentOutput || _now - _sentAt >= Desk.OutputReadAgain || Interlocked.Exchange(ref _resend, 0) == 1)
            SendOutput();
    }

    private void SendOutput()
    {
        // The count first, then the output: a change in between is sent once more than
        // needed, but never missed.
        long changes = _desk.OutputChanges;
        byte[] frame = FrameOf(_desk.OutputFrame());
        _box.SetLevels(frame);
        _sentOutput = changes;
        _sentAt = _now;

        // for the monitor of the Outputs tab: what each output of the box was sent
        if (_monitor is not null)
        {
            int[] universes = _universesOf();
            for (int index = 0; index * Desk.UniverseSize < frame.Length; index++)
            {
                _monitor.Sent(
                    OutputMonitor.KeyOf("box", _status.Host),
                    index + 1,
                    index < universes.Length ? universes[index] : 0,
                    frame.AsSpan(index * Desk.UniverseSize, Desk.UniverseSize));
            }
        }
    }

    // The box's levels: for each of its outputs, the 512 levels of the universe it plays; zeros
    // where it plays none, or a universe the project does not have.
    private byte[] FrameOf(byte[] output)
    {
        int outputs = _status.Outputs;
        int[] universes = _universesOf();
        byte[] frame = new byte[outputs * Desk.UniverseSize];
        for (int index = 0; index < outputs && index < universes.Length; index++)
        {
            int universe = universes[index];
            if (universe >= 1 && universe * Desk.UniverseSize <= output.Length)
                Array.Copy(output, (universe - 1) * Desk.UniverseSize, frame, index * Desk.UniverseSize, Desk.UniverseSize);
        }

        return frame;
    }

    private void Disconnect(TimeSpan now, Exception reason)
    {
        _nextPing = now + RetryInterval;
        LogFailure(reason);
        _inputName = null;
        _listener?.Lose();
        if (!_connected)
            return;

        _connected = false;
        Report(new BoxStatus(Connected: false, _status.Host, Firmware: null)
        {
            Outputs = _status.Outputs,
            Model = _status.Model,
            Failure = reason.Message,
        });
    }

    // A missing box fails every second, each time for the same reason. The log gets a reason
    // only when it is a new one.
    private void LogFailure(Exception reason)
    {
        if (reason.Message == _lastFailure)
            return;

        _lastFailure = reason.Message;

        // No answer, or no network to the box: everyday events that need no stack trace.
        // Anything else is a fault in this program, and there the trace helps.
        Exception? fault = reason is DmxBoxException or SocketException ? null : reason;
        _logger.LogWarning(fault, "The box at {Host} is not connected: {Reason}", _status.Host, reason.Message);
    }

    // The network tells the UIs, with all boxes at once.
    private void Report(BoxStatus status)
    {
        _status = status;
        _changed?.Invoke();
    }
}
