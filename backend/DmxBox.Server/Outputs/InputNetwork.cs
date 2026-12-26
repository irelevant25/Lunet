using System.Diagnostics;
using System.Net;
using System.Net.Sockets;

namespace DmxBox.Server.Outputs;

/// <summary>
/// Hears the project's inputs (see <see cref="InputPlan"/>): ArtDmx on the desk's one Art-Net socket
/// (<see cref="ArtNetShared"/>), and sACN on a socket of its own at UDP port 5568, which joins the multicast group of
/// each universe it listens to on every network of this PC (a sender may also send to this PC's own address). It hands
/// the levels to the desk (<see cref="Desk.SetInputLevels"/>), which mixes them into what goes out, highest wins.
/// </summary>
/// <remarks>
/// <para>
/// Several senders of one input: for sACN those of the highest priority count, as E1.31 says, and of them the highest
/// level wins; for Art-Net the highest level wins, as a node that merges two sources does. A sender that has been quiet
/// for <see cref="SacnLoss"/> (sACN) or <see cref="ArtNetLoss"/> (Art-Net), or that says it stops (sACN), drops out,
/// and its light with it. Any sender counts, as at a node (the owner's word, 2026-12-22); the Outputs tab shows who.
/// </para>
/// <para>
/// The desk's own light heard again would hold itself up: sACN from the desk's own CID is passed over, and so is
/// Art-Net from this PC to a Port-Address that an Art-Net output of the project sends.
/// </para>
/// <para>Nothing is opened while the project has no input. Thread-safe.</para>
/// </remarks>
internal sealed class InputNetwork : BackgroundService
{
    /// <summary>How long an sACN sender may be quiet before it counts as gone (E1.31's network data loss).</summary>
    public static readonly TimeSpan SacnLoss = TimeSpan.FromSeconds(2.5);

    /// <summary>
    /// How long an Art-Net sender may be quiet before it counts as gone: 10 s, as long as a node keeps one of two senders
    /// it merges. A console may repeat a look that stands still every 4 s only, "approximately" as Art-Net 4 says: with
    /// 4 s here its light went out whenever such a frame came a little late.
    /// </summary>
    public static readonly TimeSpan ArtNetLoss = TimeSpan.FromSeconds(10);

    // How often the list of inputs is read again and quiet senders are let go.
    private static readonly TimeSpan CheckEvery = TimeSpan.FromMilliseconds(250);

    // How often the multicast groups are joined again: a network that came up since, or one that dropped them.
    private static readonly TimeSpan JoinAgainEvery = TimeSpan.FromSeconds(5);

    private readonly Lock _lock = new();
    private readonly Desk _desk;
    private readonly ThisPc _pc;
    private readonly ArtNetShared _artNet;
    private readonly int _artNetPort;
    private readonly IPAddress _bind;
    private readonly int _sacnPort;
    private readonly Func<Guid?> _ownCid;
    private readonly ILogger _log;

    // Under the lock: the inputs listened to, and the senders of each, by the input's identity and then the sender.
    private InputPlan[] _plans = [];
    private readonly Dictionary<string, Dictionary<string, Source>> _senders = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> _lastFrom = new(StringComparer.Ordinal);
    private HashSet<int> _ownArtNet = [];
    private ArtNetSocket? _heard;
    private string? _artNetProblem;
    private SacnSocket? _sacn;
    private string? _sacnProblem;
    private TimeSpan _joinedAt = TimeSpan.MinValue;
    private InputView[] _views = [];
    private bool _closed;
    private volatile bool _networkChanged;

    /// <summary>Puts the inputs together; nothing listens until the project lists an input.</summary>
    /// <param name="desk">The desk: its inputs, and where the levels go.</param>
    /// <param name="pc">This PC: its networks, and its own addresses.</param>
    /// <param name="artNet">The desk program's one Art-Net socket, which the outputs send through.</param>
    /// <param name="artNetPort">
    /// The port that socket is to listen at, 6454, where consoles send; 0 for any (a test desk), which is then no fault.
    /// </param>
    /// <param name="bind">The address of this PC to listen at for sACN: any (0.0.0.0), or 127.0.0.1 for a test desk.</param>
    /// <param name="sacnPort">The port of sACN: 5568, or another for a test desk.</param>
    /// <param name="ownCid">The desk's own CID as an sACN source once it sent sACN, null before.</param>
    /// <param name="log">The log.</param>
    public InputNetwork(Desk desk, ThisPc pc, ArtNetShared artNet, int artNetPort, IPAddress bind, int sacnPort, Func<Guid?> ownCid, ILogger log)
    {
        _desk = desk;
        _pc = pc;
        _artNet = artNet;
        _artNetPort = artNetPort;
        _bind = bind;
        _sacnPort = sacnPort;
        _ownCid = ownCid;
        _log = log;
        Stopwatch clock = Stopwatch.StartNew();
        Clock = () => clock.Elapsed;
        _pc.Changed += OnNetworkChanged;
    }

    /// <summary>Time on a clock that only runs forward; a test sets its own.</summary>
    internal Func<TimeSpan> Clock { get; set; }

    /// <summary>The project's inputs as the Outputs tab shows them, in the project's order.</summary>
    public InputView[] Inputs
    {
        get
        {
            lock (_lock)
            {
                return _views;
            }
        }
    }

    /// <summary>The port sACN is heard at while an sACN input is listed; 0 otherwise (a test that asked for port 0 learns the real one).</summary>
    public int SacnPort
    {
        get
        {
            lock (_lock)
            {
                return _sacn?.Port ?? 0;
            }
        }
    }

    /// <summary>
    /// Reads the project's inputs and outputs again: starts or stops listening, and lets go at once of what turns out to
    /// be the desk's own Art-Net (an output now sends to an input's Port-Address). Any thread.
    /// </summary>
    public void Refresh()
    {
        SacnSocket? retired = null;
        lock (_lock)
        {
            if (_closed)
                return;

            InputPlan[] plans = _desk.Inputs;
            if (!plans.SequenceEqual(_plans))
                retired = Listen(plans);

            // the Port-Addresses the desk sends itself, which this PC's own Art-Net is no input for
            HashSet<int> own = [.. _desk.Outputs
                .Where(output => output.Kind == OutputPlan.ArtNet)
                .SelectMany(output => output.Ports.Where(port => port.Universe > 0).Select(port => port.Address))];
            if (!own.SetEquals(_ownArtNet))
            {
                _ownArtNet = own;
                LetOwnArtNetGo();
            }

            if (_sacn is not null && (_networkChanged || Clock() - _joinedAt >= JoinAgainEvery))
                Join();
        }

        // after the lock: its thread may wait for the lock with a packet in hand, and a close waits for its thread
        retired?.Dispose();
    }

    /// <summary>Listens until the desk program stops.</summary>
    /// <param name="stoppingToken">Signals that the desk program is stopping.</param>
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        string? lastFault = null;
        try
        {
            using var timer = new PeriodicTimer(CheckEvery);
            do
            {
                try
                {
                    Round();
                    lastFault = null;
                }
                catch (Exception e) when (e is not OutOfMemoryException)
                {
                    // A fault in this program: the inputs go on, the next round tries again, and the log hears of it once.
                    if (e.Message != lastFault)
                        _log.LogError(e, "Inputs: a round failed; the next one tries again.");

                    lastFault = e.Message;
                }
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException)
        {
            // the desk program stops
        }
        finally
        {
            Close();
        }
    }

    /// <summary>One round of the listening: the lists read again, and the senders that went quiet let go.</summary>
    internal void Round()
    {
        Refresh();
        LetQuietGo();
    }

    /// <summary>Stops listening.</summary>
    public override void Dispose()
    {
        Close();
        base.Dispose();
    }

    // The PC's networks changed (a cable, a Wi-Fi that came back): the next round joins the sACN groups again.
    private void OnNetworkChanged()
    {
        _networkChanged = true;
    }

    // A datagram on the Art-Net socket, on its thread.
    private void FromArtNet(byte[] datagram, IPAddress from)
    {
        if (!InputPackets.TryArtDmx(datagram, out int address, out byte[] levels))
            return;

        lock (_lock)
        {
            string identity = $"{InputPlan.ArtNet} {address}";
            if (_closed || !_senders.TryGetValue(identity, out Dictionary<string, Source>? senders))
                return;   // no input of that Port-Address
            if (_ownArtNet.Contains(address) && _pc.Owns(from))
                return;   // the desk's own frame, heard again

            string key = from.ToString();
            bool fresh = !senders.TryGetValue(key, out Source? source);
            source ??= senders[key] = new Source(key);
            source.Levels = levels;
            source.At = Clock();
            Give(identity);
            if (fresh)
                Show();
        }
    }

    // A datagram on the sACN socket, on its thread.
    private void FromSacn(byte[] datagram, IPAddress from)
    {
        if (!InputPackets.TrySacn(datagram, out SacnData packet))
            return;

        lock (_lock)
        {
            string identity = $"{InputPlan.Sacn} {packet.Universe}";
            if (_closed || !_senders.TryGetValue(identity, out Dictionary<string, Source>? senders) || packet.Cid == _ownCid())
                return;   // no input of that universe, or the desk's own sACN heard again

            string key = packet.Cid.ToString("N");
            if (senders.TryGetValue(key, out Source? source) && (sbyte)(packet.Sequence - source.Sequence) is <= 0 and > -20)
                return;   // an old packet that came late: E1.31 says a receiver drops it

            if (packet.Terminated)
            {
                if (source is not null && senders.Remove(key))
                {
                    Give(identity);
                    Show();
                }

                return;
            }

            bool fresh = source is null;
            source ??= senders[key] = new Source("");
            source.From = packet.Name.Length > 0 ? $"{packet.Name} ({from})" : from.ToString();
            source.Levels = packet.Levels;
            source.Priority = packet.Priority;
            source.Sequence = packet.Sequence;
            source.At = Clock();
            Give(identity);
            if (fresh)
                Show();
        }
    }

    // Lets go of the senders that have been quiet too long, and their light.
    private void LetQuietGo()
    {
        lock (_lock)
        {
            TimeSpan now = Clock();
            bool any = false;
            foreach (InputPlan plan in _plans)
            {
                Dictionary<string, Source> senders = _senders[plan.Identity];
                TimeSpan loss = plan.Kind == InputPlan.Sacn ? SacnLoss : ArtNetLoss;
                List<string> gone = [.. senders.Where(sender => now - sender.Value.At > loss).Select(sender => sender.Key)];
                if (gone.Count == 0)
                    continue;

                foreach (string key in gone)
                    senders.Remove(key);
                Give(plan.Identity);
                any = true;
            }

            if (any)
                Show();
        }
    }

    // Lets go of the senders from this PC's own addresses at the Port-Addresses the desk sends now: they are the desk's own
    // frames, which would otherwise hold their light until they went quiet. Call with the lock held.
    private void LetOwnArtNetGo()
    {
        bool any = false;
        foreach (InputPlan plan in _plans.Where(plan => plan.Kind == InputPlan.ArtNet && _ownArtNet.Contains(plan.Address)))
        {
            Dictionary<string, Source> senders = _senders[plan.Identity];
            List<string> own = [.. senders.Keys.Where(key => IPAddress.TryParse(key, out IPAddress? address) && _pc.Owns(address))];
            if (own.Count == 0)
                continue;

            foreach (string key in own)
                senders.Remove(key);
            Give(plan.Identity);
            any = true;
        }

        if (any)
            Show();
    }

    // Listens to a new list of inputs. Call with the lock held; returns the sACN socket to close once it is released.
    private SacnSocket? Listen(InputPlan[] plans)
    {
        SacnSocket? retired = null;
        _plans = plans;
        HashSet<string> listed = [.. plans.Select(plan => plan.Identity)];
        foreach (string gone in _senders.Keys.Where(identity => !listed.Contains(identity)).ToList())
        {
            _senders.Remove(gone);
            _lastFrom.Remove(gone);
        }

        foreach (InputPlan plan in plans)
            _senders.TryAdd(plan.Identity, []);

        // Art-Net: through the desk's one socket, opened now if no output opened it yet
        if (plans.Any(plan => plan.Kind == InputPlan.ArtNet))
        {
            if (_heard is null)
            {
                try
                {
                    _heard = _artNet.Open();
                    _heard.Heard += FromArtNet;
                    _artNetProblem = _artNetPort != 0 && _heard.Port != _artNetPort
                        ? $"UDP port {_artNetPort} of Art-Net is held by another program alone: nothing from other consoles comes in."
                        : null;
                    _log.LogInformation("Inputs: listening for Art-Net on UDP port {Port}.", _heard.Port);
                }
                catch (SocketException e)
                {
                    _artNetProblem = $"The Art-Net port cannot be used: {e.Message}";
                    _log.LogWarning("Inputs: {Problem}", _artNetProblem);
                }
            }
        }
        else if (_heard is not null)
        {
            _heard.Heard -= FromArtNet;
            _heard = null;
            _artNetProblem = null;
        }

        // sACN: a socket of its own, which joins the group of each universe
        if (plans.Any(plan => plan.Kind == InputPlan.Sacn))
        {
            if (_sacn is null)
            {
                try
                {
                    _sacn = new SacnSocket(_bind, _sacnPort, FromSacn, _log);
                    _sacnProblem = null;
                    _log.LogInformation("Inputs: listening for sACN on UDP port {Port}.", _sacn.Port);
                }
                catch (SocketException e)
                {
                    _sacnProblem = $"UDP port {_sacnPort} of sACN cannot be used: {e.Message}";
                    _log.LogWarning("Inputs: {Problem}", _sacnProblem);
                }
            }

            Join();
        }
        else
        {
            retired = _sacn;
            _sacn = null;
            _sacnProblem = null;
        }

        for (int universe = 1; universe <= Desk.MaxUniverses; universe++)
            GiveUniverse(universe);
        Show();
        return retired;
    }

    // Joins the multicast groups of the sACN inputs on the networks of this PC as they are now. Call with the lock held.
    private void Join()
    {
        if (_sacn is null)
            return;

        IPAddress[] locals = _bind.Equals(IPAddress.Any)
            ? [.. _pc.Networks.Select(network => network.Address), IPAddress.Loopback]
            : [_bind];
        _sacn.Join([.. _plans.Where(plan => plan.Kind == InputPlan.Sacn).Select(plan => plan.Address)], locals);
        _joinedAt = Clock();
        _networkChanged = false;
    }

    // Hands the desk what the inputs into the universe of an input give now. Call with the lock held.
    private void Give(string identity)
    {
        foreach (InputPlan plan in _plans.Where(plan => plan.Identity == identity))
            GiveUniverse(plan.Universe);
    }

    // What every input into a universe of the project gives, highest wins; null when none gives anything. Call with the lock held.
    private void GiveUniverse(int universe)
    {
        byte[]? levels = null;
        foreach (InputPlan plan in _plans.Where(plan => plan.Universe == universe))
        {
            Dictionary<string, Source> senders = _senders[plan.Identity];
            if (senders.Count == 0)
                continue;

            // of several sACN senders, only those of the highest priority count; Art-Net has none, all are 100
            int top = senders.Values.Max(sender => sender.Priority);
            foreach (Source sender in senders.Values.Where(sender => sender.Priority == top))
            {
                levels ??= new byte[Desk.UniverseSize];
                for (int channel = 0; channel < levels.Length && channel < sender.Levels.Length; channel++)
                    levels[channel] = Math.Max(levels[channel], sender.Levels[channel]);
            }
        }

        _desk.SetInputLevels(universe, levels);
    }

    // The views of the inputs as they are now: who sends, or who sent last. Call with the lock held.
    private void Show()
    {
        var views = new InputView[_plans.Length];
        for (int index = 0; index < views.Length; index++)
        {
            InputPlan plan = _plans[index];
            Dictionary<string, Source> senders = _senders[plan.Identity];
            if (senders.Count > 0)
                _lastFrom[plan.Identity] = string.Join(" and ", senders.Values.Select(sender => sender.From).Order(StringComparer.Ordinal));

            string? problem = plan.Kind == InputPlan.ArtNet ? _artNetProblem : _sacnProblem;
            views[index] = new InputView(plan, senders.Count > 0, _lastFrom.GetValueOrDefault(plan.Identity), problem);
        }

        _views = views;
    }

    // Stops listening for good.
    private void Close()
    {
        SacnSocket? retired;
        lock (_lock)
        {
            if (_closed)
                return;

            _closed = true;
            _pc.Changed -= OnNetworkChanged;
            if (_heard is not null)
            {
                _heard.Heard -= FromArtNet;
                _heard = null;
            }

            retired = _sacn;
            _sacn = null;
        }

        retired?.Dispose();
    }

    // A sender of an input, and what it sent last.
    private sealed class Source(string from)
    {
        public string From { get; set; } = from;

        public byte[] Levels { get; set; } = [];

        public TimeSpan At { get; set; }

        public int Priority { get; set; } = SacnSender.DefaultPriority;

        public byte Sequence { get; set; }
    }

    // The socket of sACN: it listens at the port, joins the groups of the universes, and reads on a thread of its own.
    private sealed class SacnSocket : IDisposable
    {
        private readonly Socket _socket;
        private readonly Thread _thread;
        private readonly Action<byte[], IPAddress> _heard;
        private readonly ILogger _log;
        private readonly HashSet<(IPAddress Group, IPAddress Local)> _joined = [];
        private volatile bool _stopping;
        private string? _lastFault;

        // Opens the socket: shared with other sACN programs on this PC, as a receiver does.
        public SacnSocket(IPAddress bind, int port, Action<byte[], IPAddress> heard, ILogger log)
        {
            _heard = heard;
            _log = log;
            _socket = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            try
            {
                _socket.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
                _socket.Bind(new IPEndPoint(bind, port));
            }
            catch
            {
                _socket.Dispose();
                throw;
            }

            // Half a second at most in a read, so that the thread sees the end in time.
            _socket.ReceiveTimeout = 500;
            _thread = new Thread(Read) { IsBackground = true, Name = "sACN inputs" };
            _thread.Start();
        }

        public int Port => (_socket.LocalEndPoint as IPEndPoint)?.Port ?? 0;

        // Joins the group of each universe on each of the addresses of this PC, and leaves the groups no longer wanted.
        // Every wanted group is asked for again each time: a network that dropped it (a cable, a Wi-Fi that came back)
        // has it again, and one that still has it says so, which is no fault. A network without multicast refuses it.
        public void Join(int[] universes, IPAddress[] locals)
        {
            HashSet<(IPAddress Group, IPAddress Local)> wanted =
                [.. universes.SelectMany(universe => locals.Select(local => (SacnSender.MulticastAddress(universe), local)))];
            foreach ((IPAddress group, IPAddress local) in _joined.Where(pair => !wanted.Contains(pair)).ToList())
            {
                try
                {
                    _socket.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.DropMembership, new MulticastOption(group, local));
                }
                catch (SocketException)
                {
                    // the network went away with its groups
                }

                _joined.Remove((group, local));
            }

            foreach ((IPAddress group, IPAddress local) in wanted)
            {
                try
                {
                    _socket.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.AddMembership, new MulticastOption(group, local));
                    _joined.Add((group, local));
                }
                catch (SocketException) when (_joined.Contains((group, local)))
                {
                    // joined already
                }
                catch (SocketException e)
                {
                    _log.LogDebug("Inputs: the sACN group {Group} cannot be joined at {Local}: {Reason}", group, local, e.Message);
                }
            }
        }

        public void Dispose()
        {
            _stopping = true;
            _thread.Join(TimeSpan.FromSeconds(2));
            _socket.Dispose();
        }

        private void Read()
        {
            byte[] buffer = new byte[1024];
            EndPoint from = new IPEndPoint(IPAddress.Any, 0);
            while (!_stopping)
            {
                int length;
                try
                {
                    length = _socket.ReceiveFrom(buffer, ref from);
                }
                catch (SocketException)
                {
                    continue;   // nothing came within the half second
                }
                catch (ObjectDisposedException)
                {
                    return;
                }

                if (_stopping)
                    return;   // closing: what came last is not taken

                try
                {
                    _heard(buffer.AsSpan(0, length).ToArray(), ((IPEndPoint)from).Address);
                    _lastFault = null;
                }
                catch (Exception e) when (e is not OutOfMemoryException)
                {
                    // A fault in this program must not end the reading; the log hears of it once.
                    if (e.Message != _lastFault)
                        _log.LogError(e, "Inputs: an sACN packet could not be taken; the next one is taken as usual.");

                    _lastFault = e.Message;
                }
            }
        }
    }
}
