using System.Globalization;
using System.Net;

namespace DmxBox.Server.Boxes;

/// <summary>
/// All boxes the desk plays on: a <see cref="BoxLink"/> for every box it looks for, and the
/// universe every output of every box plays (<see cref="BoxWiring"/>). It looks for four kinds
/// of boxes: the box of the settings ("Box:Host", the box with the Pico at 192.168.7.1 unless they
/// say otherwise), the boxes the project lists, every box on a network adapter of this PC, and
/// every simulated box that runs (<see cref="Simulators"/>). A box with the number n on its switch
/// has the address 10.1.n.1, and gives the PC 10.1.n.2 on its USB cable: an adapter with an
/// address 10.1.n.x stands for that box.
/// </summary>
/// <remarks>
/// Every link has a thread of its own, see <see cref="BoxLink"/>. The UIs get the whole list of
/// boxes (<see cref="IDeskClient.BoxesChanged"/>) whenever a box comes or goes, or the wiring
/// changes.
/// </remarks>
internal sealed class BoxNetwork : BackgroundService
{
    // The first two numbers of a box's address.
    private const byte NetworkA = 10;
    private const byte NetworkB = 1;

    // How often the list of boxes to look for is made anew, besides the moments when the PC's
    // addresses or the project change. Only a safety net: those moments are reported.
    private static readonly TimeSpan RefreshInterval = TimeSpan.FromSeconds(2);

    // How long a link's thread gets to finish its request when the link stops.
    private static readonly TimeSpan StopWait = TimeSpan.FromSeconds(3);

    private readonly Desk _desk;
    private readonly OutputMonitor? _monitor;
    private readonly IDeskClient _clients;
    private readonly ThisPc _pc;
    private readonly string? _configured;
    private readonly IBox? _configuredBox;
    private readonly Func<string, IBox>? _boxAt;
    private readonly bool _discover;
    private readonly Simulators? _simulators;
    private readonly ILogger<BoxLink> _linkLogger;
    private readonly ILogger<BoxNetwork> _logger;
    private volatile string? _lastFault;   // the last fault of a look for the boxes, logged once

    private readonly Lock _lock = new();
    private readonly Dictionary<string, Running> _links = new(StringComparer.Ordinal);

    // The boxes that answered since the project was opened, by address, with their outputs: while the project lists
    // none, a box that drops out keeps its place in the automatic wiring (BoxWiring.Views).
    private readonly Dictionary<string, int> _seen = new(StringComparer.Ordinal);
    private readonly List<Task> _finishing = [];   // links that were stopped and are being waited for
    private bool _closed;

    // Replaced whole under the lock; read without it.
    private volatile BoxView[] _views = [];
    private volatile Dictionary<string, int[]> _plays = new(StringComparer.Ordinal);

    /// <summary>Prepares the network. No box is looked for until the server starts it.</summary>
    /// <param name="desk">The desk whose output the boxes play.</param>
    /// <param name="clients">All connected UIs. They get the list of boxes when it changes.</param>
    /// <param name="pc">This PC, for its addresses: an adapter in 10.1.n.x stands for the box 10.1.n.1.</param>
    /// <param name="host">The box of the settings: an IPv4 address or a host name.</param>
    /// <param name="port">The port of the box of the settings.</param>
    /// <param name="discover">False to leave the PC's adapters alone, for a test desk beside the real one.</param>
    /// <param name="box">The box of the settings; null for the real one. The tests pass a pretend box.</param>
    /// <param name="loggers">For the lines about the boxes.</param>
    /// <param name="boxAt">Makes the box for any other address; null for real ones. The tests make pretend boxes.</param>
    /// <param name="simulators">
    /// The simulated devices that run on this PC: a simulated box is looked for as long as it runs,
    /// also when <paramref name="discover"/> is false (a test desk has a folder of its own). Null for none.
    /// </param>
    public BoxNetwork(
        Desk desk,
        IDeskClient clients,
        ThisPc pc,
        string host,
        int port,
        bool discover,
        IBox? box,
        ILoggerFactory loggers,
        Func<string, IBox>? boxAt = null,
        Simulators? simulators = null,
        OutputMonitor? monitor = null)
    {
        _desk = desk;
        _monitor = monitor;
        _clients = clients;
        _pc = pc;
        _discover = discover;
        _configuredBox = box;
        _boxAt = boxAt;
        _simulators = simulators;
        _linkLogger = loggers.CreateLogger<BoxLink>();
        _logger = loggers.CreateLogger<BoxNetwork>();
        _configured = BoxPlan.NormalAddress(port == BoxPlan.DefaultPort ? host : $"{host}:{port}");
        if (_configured is null)
        {
            _logger.LogWarning(
                "Box:Host \"{Host}\" is no address like 192.168.7.1 or a host name; the desk does not look for that box.", host);
        }
    }

    /// <summary>
    /// The boxes as the Boxes window shows them, with the universe each output plays: the project's
    /// boxes and the new ones, or every box that answers while the project lists none.
    /// </summary>
    public BoxView[] Boxes => _views;

    /// <summary>Settings of a box's own, from the Outputs tab, for the box at that address (see <see cref="BoxLink.SendSettings"/>).</summary>
    /// <param name="address">The box's address, as the Outputs tab has it.</param>
    /// <param name="settings">The settings.</param>
    /// <returns>False when no box is looked for at that address.</returns>
    public bool SendSettings(string address, BoxSettings settings)
    {
        lock (_lock)
        {
            if (!_links.TryGetValue(address, out Running? running))
                return false;
            running.Link.SendSettings(settings);
            return true;
        }
    }

    /// <summary>The look the box at that address sends now goes into its preset 1 (see <see cref="BoxLink.StoreLook"/>).</summary>
    /// <param name="address">The box's address, as the Outputs tab has it.</param>
    /// <returns>False when no box is looked for at that address.</returns>
    public bool StoreLook(string address)
    {
        lock (_lock)
        {
            if (!_links.TryGetValue(address, out Running? running))
                return false;
            running.Link.StoreLook();
            return true;
        }
    }

    /// <summary>How long each box that answers has had power: one that restarted since a show was kept went dark (see ShowRecovery).</summary>
    public TimeSpan[] Uptimes()
    {
        lock (_lock)
        {
            return [.. _links.Values.Select(running => running.Link.Uptime).OfType<TimeSpan>()];
        }
    }

    /// <summary>The DMX inputs of the boxes that answer and have one, by their names among the MIDI devices.</summary>
    public string[] InputNames()
    {
        lock (_lock)
        {
            return [.. _links.Values.Select(running => running.Link.InputName).OfType<string>().Distinct(StringComparer.Ordinal)];
        }
    }

    /// <summary>Listens to the DMX IN of that name (see <see cref="BoxLink.ListenToInput"/>); null when no box that answers has it.</summary>
    /// <param name="name">Its name, as <see cref="InputNames"/> has it.</param>
    /// <param name="changed">Called with each channel that changed and its level, on the box link's thread.</param>
    public InputListener? ListenToInput(string name, Action<int, byte> changed)
    {
        lock (_lock)
        {
            BoxLink? link = _links.Values.Select(running => running.Link).FirstOrDefault(found => found.InputName == name);
            return link?.ListenToInput(changed);
        }
    }

    /// <summary>
    /// Looks at what to look for again: the PC's adapters and the project's list. Starts a link for
    /// a box that is new to it, stops the link of a box it no longer has to look for, and tells the
    /// UIs when the list of boxes changed. Any thread may call this.
    /// </summary>
    public void Refresh()
    {
        lock (_lock)
        {
            if (_closed)
                return;

            HashSet<string> wanted = Wanted();
            _finishing.RemoveAll(task => task.IsCompleted);
            foreach (string address in _links.Keys.Where(address => !wanted.Contains(address)).ToList())
            {
                // A link that stops may be in the middle of a request: it is waited for on another
                // thread, and once more when the server stops.
                Running running = _links[address];
                _links.Remove(address);
                running.Stop.Cancel();
                _finishing.Add(Task.Run(() => Finish(running)));
            }

            foreach (string address in wanted.Where(address => !_links.ContainsKey(address)))
                Start(address);

            RewireLocked();
        }
    }

    /// <summary>
    /// Another project opened: the boxes it finds wire themselves anew, in their order, without the places of the
    /// boxes the project before saw (see <see cref="BoxWiring.Views"/>).
    /// </summary>
    /// <param name="project">Its name; not needed.</param>
    public void ProjectOpened(string project)
    {
        lock (_lock)
        {
            _seen.Clear();
            if (!_closed)
                RewireLocked();
        }
    }

    /// <summary>Stops every link, waiting for each, and closes its box.</summary>
    public override void Dispose()
    {
        StopAll();
        base.Dispose();
    }

    /// <summary>Looks for the boxes until the server stops.</summary>
    /// <param name="stoppingToken">Signals that the server is shutting down.</param>
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _pc.Changed += RefreshGuarded;
        try
        {
            RefreshGuarded();
            using var timer = new PeriodicTimer(RefreshInterval);
            while (await timer.WaitForNextTickAsync(stoppingToken))
                RefreshGuarded();
        }
        catch (OperationCanceledException)
        {
            // The server stops.
        }
        finally
        {
            _pc.Changed -= RefreshGuarded;
            StopAll();
        }
    }

    // A look for the boxes that fails is a fault in this program: the look goes on every 2 seconds, and the log
    // and the pages hear of each new fault once. Left alone, it would end the whole program.
    private void RefreshGuarded()
    {
        try
        {
            Refresh();
            _lastFault = null;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            if (e.Message != _lastFault)
                _logger.LogError(e, "The look for the boxes failed; it tries again.");

            _lastFault = e.Message;
        }
    }

    /// <summary>What the PC's adapters say of the boxes now (see <see cref="NotesOn"/>).</summary>
    public string[] Notes() => NotesOn(_pc.Cards());

    /// <summary>
    /// What the PC's adapters say of the boxes, for the Outputs tab: two boxes set to one number (each gives this PC an
    /// address 10.1.n.x on its own cable, and only one of them is reached), and a box whose cable has no address yet
    /// (its own hand-out of addresses did not reach the system).
    /// </summary>
    /// <param name="cards">The PC's adapters, as <see cref="ThisPc.Cards"/> reads them.</param>
    public static string[] NotesOn(IReadOnlyList<PcCard> cards)
    {
        var notes = new List<string>();
        foreach (var number in cards
            .Where(card => card.Up)
            .SelectMany(card => card.Addresses.Select(address => (card, box: BoxBeside(address))))
            .Where(pair => pair.box is not null)
            .GroupBy(pair => pair.box!, StringComparer.Ordinal)
            .Where(group => group.Select(pair => pair.card.Name).Distinct(StringComparer.Ordinal).Count() > 1))
        {
            string n = number.Key.Split('.')[2];
            string names = string.Join(" and ", number.Select(pair => pair.card.Name).Distinct(StringComparer.Ordinal));
            notes.Add($"Two boxes are set to the number {n} ({names}): only one of them is reached. Set another number on the switch of one.");
        }

        foreach (PcCard card in cards.Where(card =>
            card.Up && card.Addresses.Length == 0 && card.Description.Contains("dmxbox", StringComparison.OrdinalIgnoreCase)))
        {
            notes.Add($"The box on {card.Name} has no address on its cable yet. It gives one in a few seconds; if it stays so, plug it out and in again.");
        }

        return [.. notes];
    }

    /// <summary>
    /// The box on a network of this PC: 10.1.n.1 for the PC's address 10.1.n.x. Null for any
    /// other address, and for 10.1.n.1 itself, which would be the box and not the PC.
    /// </summary>
    /// <param name="pcAddress">An address of this PC.</param>
    internal static string? BoxBeside(IPAddress pcAddress)
    {
        byte[] bytes = ThisPc.Plain(pcAddress).GetAddressBytes();
        if (bytes.Length != 4 || bytes[0] != NetworkA || bytes[1] != NetworkB || bytes[3] == 1)
            return null;

        return string.Create(CultureInfo.InvariantCulture, $"{NetworkA}.{NetworkB}.{bytes[2]}.1");
    }

    /// <summary>
    /// True for an address on the USB cable of a box: 192.168.7.x, the network of the box with the
    /// Pico, or 10.1.n.x, the network of the box with the number n on its switch.
    /// </summary>
    /// <param name="address">An IPv4 address, of this PC or of another device.</param>
    internal static bool IsBoxCable(IPAddress address)
    {
        byte[] bytes = ThisPc.Plain(address).GetAddressBytes();
        return bytes.Length == 4
            && ((bytes[0] == NetworkA && bytes[1] == NetworkB) || (bytes[0] == 192 && bytes[1] == 168 && bytes[2] == 7));
    }

    /// <summary>
    /// True for the network of a box's USB cable, where no broadcast and no multicast of the outputs ever goes out: an
    /// address of the boxes' ranges, the second one of its network, as every box gives its computer, and no router, which
    /// a box never names. A venue's own network may lie in the same range (10.1.10.0/24 is a usual one): it was passed
    /// over, and an Art-Net broadcast had no network to go out on.
    /// </summary>
    /// <param name="network">A network of this PC.</param>
    internal static bool IsBoxCable(PcNetwork network)
    {
        return IsBoxCable(network.Address) && !network.Router && ThisPc.Plain(network.Address).GetAddressBytes()[3] == 2;
    }

    /// <summary>
    /// True for the address of a dmxbox, which the desk plays with its own protocol, so that no
    /// Art-Net may go there as well: 192.168.7.1 and 10.1.n.1, where the boxes always are, and the
    /// address of any box the desk looks for (the box of the settings, the project's boxes).
    /// </summary>
    /// <param name="host">An IPv4 address, "192.168.1.50".</param>
    public bool IsBoxAddress(string host)
    {
        if (IPAddress.TryParse(host, out IPAddress? ip) && IsBoxCable(ip) && ip.GetAddressBytes()[3] == 1)
            return true;

        lock (_lock)
        {
            if (_links.Keys.Any(address => HostOf(address) == host))
                return true;
        }

        return (_configured is not null && HostOf(_configured) == host) || _desk.Boxes.Any(plan => HostOf(plan.Address) == host);
    }

    // The host of a box's address, without the port: "127.0.0.1" of "127.0.0.1:7001".
    private static string HostOf(string address)
    {
        int colon = address.IndexOf(':', StringComparison.Ordinal);
        return colon < 0 ? address : address[..colon];
    }

    // The box of the settings, the project's boxes and the boxes on the PC's adapters.
    private HashSet<string> Wanted()
    {
        var wanted = new HashSet<string>(StringComparer.Ordinal);
        if (_configured is not null)
            wanted.Add(_configured);

        foreach (BoxPlan plan in _desk.Boxes)
            wanted.Add(plan.Address);

        if (_discover)
        {
            foreach (IPAddress address in _pc.LanAddresses)
            {
                if (BoxBeside(address) is { } box)
                    wanted.Add(box);
            }
        }

        // A simulated box is plugged in for as long as its simulator runs.
        foreach (string address in _simulators?.AddressesOf(SimulatedDevice.Dmxbox) ?? [])
        {
            if (BoxPlan.NormalAddress(address) is { } box)
                wanted.Add(box);
        }

        return wanted;
    }

    // Call with the lock held.
    private void Start(string address)
    {
        IBox box;
        if (address == _configured && _configuredBox is not null)
        {
            box = _configuredBox;
        }
        else if (_boxAt is not null)
        {
            box = _boxAt(address);
        }
        else
        {
            int colon = address.IndexOf(':', StringComparison.Ordinal);
            box = colon < 0
                ? new RealBox(address, BoxPlan.DefaultPort)
                : new RealBox(address[..colon], int.Parse(address[(colon + 1)..], CultureInfo.InvariantCulture));
        }

        var link = new BoxLink(_desk, box, _clients, address, _linkLogger, () => PlaysOf(address), Rewire, _monitor);
        var stop = new CancellationTokenSource();
        var thread = new Thread(() => link.Run(stop.Token))
        {
            IsBackground = true,
            Name = $"Box {address}",
        };
        _links[address] = new Running(link, thread, stop);
        thread.Start();
    }

    // The universe each output of a box plays now; nothing for a box that plays none.
    private int[] PlaysOf(string address)
    {
        return _plays.TryGetValue(address, out int[]? plays) ? plays : [];
    }

    // A link's box came or went, or the project's universes or boxes may have changed. Any thread.
    private void Rewire()
    {
        lock (_lock)
        {
            if (!_closed)
                RewireLocked();
        }
    }

    // The links that play something else now send their output again; the UIs hear of a change.
    private void RewireLocked()
    {
        BoxStatus[] links = [.. _links.Values.Select(running => running.Link.Status)];
        foreach (BoxStatus link in links.Where(link => link.Connected))
            _seen[link.Host] = link.Outputs;

        BoxView[] views = BoxWiring.Views(_desk.Boxes, links, _desk.Universes, _seen);
        var plays = views.ToDictionary(view => view.Address, view => view.Universes, StringComparer.Ordinal);
        foreach ((string address, Running running) in _links)
        {
            int[] before = _plays.GetValueOrDefault(address) ?? [];
            int[] after = plays.GetValueOrDefault(address) ?? [];
            if (!before.AsSpan().SequenceEqual(after))
                running.Link.ResendSoon();
        }

        _plays = plays;
        if (views.Length == _views.Length && views.Zip(_views).All(pair => pair.First.SameAs(pair.Second)))
            return;

        _views = views;

        // Not awaited: a browser that is slow to read its messages must not hold up the lights.
        _ = _clients.BoxesChanged(views);
    }

    // Every link stops at once; then each is waited for, those stopped before too, so that none
    // writes to the log after the server has closed it.
    private void StopAll()
    {
        List<Running> stopped;
        Task[] finishing;
        lock (_lock)
        {
            if (_closed)
                return;

            _closed = true;
            stopped = [.. _links.Values];
            _links.Clear();
            foreach (Running running in stopped)
                running.Stop.Cancel();

            finishing = [.. _finishing];
        }

        foreach (Running running in stopped)
            Finish(running);

        Task.WaitAll(finishing, StopWait);
    }

    // Waits for a link's thread and closes its box.
    private static void Finish(Running running)
    {
        running.Thread.Join(StopWait);
        running.Link.Dispose();
        running.Stop.Dispose();
    }

    private sealed record Running(BoxLink Link, Thread Thread, CancellationTokenSource Stop);
}
