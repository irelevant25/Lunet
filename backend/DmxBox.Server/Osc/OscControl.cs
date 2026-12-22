using System.Net;
using System.Net.Sockets;

namespace DmxBox.Server.Osc;

/// <summary>
/// OSC from other programs (QLab, TouchOSC, a show controller): while it is on, the desk listens on a
/// UDP port, and each message works the key or fader its address names (<see cref="OscInput"/>), as a
/// control of a MIDI controller does: the keys through the page on the PC used last, the faders in
/// the desk itself. The messages go into the list of incoming messages of Settings, MIDI.
/// <list type="bullet">
/// <item>A message from this PC always counts. One from another device counts only with "From the network" on
/// (<see cref="OscSetup.Network"/>; until then the port listens on the PC's own address alone), while LAN is on, as
/// the pages of phones and tablets, and from an address named as a sender when some are. UDP has no password. One
/// that does not count is listed as refused.</item>
/// <item>The setup belongs to the PC (osc.json beside midi.json); only a page on the PC changes it.
/// OSC is off until it is switched on.</item>
/// </list>
/// </summary>
/// <remarks>Thread-safe. The messages come on a task of their own.</remarks>
internal sealed class OscControl : IHostedService, IDisposable
{
    /// <summary>Why a message of another device does not count while LAN is off.</summary>
    public const string LanOff = "From another device only while LAN is on.";

    /// <summary>Why a message of another device does not count while OSC takes none from the network.</summary>
    public const string NetworkOff = "From another device only with From the network on.";

    /// <summary>Why a message of another device does not count when it is not one of the senders named.</summary>
    public const string NotASender = "Not one of the addresses that may send.";

    private readonly Lock _lock = new();
    private readonly OscSetupFile _file;
    private readonly MidiControl _midi;
    private readonly Func<IPAddress?, IPAddress?, bool> _isThisPc;
    private readonly Func<bool> _lanOn;
    private readonly IPAddress _bind;
    private readonly ILogger _log;
    private OscSetup _setup;
    private HashSet<string> _senders = [];
    private UdpClient? _udp;
    private CancellationTokenSource? _stop;
    private bool _started;

    /// <summary>Puts OSC together; nothing listens until it starts.</summary>
    /// <param name="file">osc.json.</param>
    /// <param name="midi">The MIDI, which does what the messages name and lists them.</param>
    /// <param name="isThisPc">True for a packet of this PC itself, by the address it came in at and the one it came from.</param>
    /// <param name="lanOn">True while devices in the network may use the desk.</param>
    /// <param name="bind">The address to listen at: every one of the PC, or 127.0.0.1 for a test desk.</param>
    /// <param name="log">The log.</param>
    public OscControl(OscSetupFile file, MidiControl midi, Func<IPAddress?, IPAddress?, bool> isThisPc, Func<bool> lanOn, IPAddress bind, ILogger log)
    {
        _file = file;
        _midi = midi;
        _isThisPc = isThisPc;
        _lanOn = lanOn;
        _bind = bind;
        _log = log;
        _setup = file.Read();
        _senders = [.. OscSetup.AddressesOf(_setup.Senders)];
        _midi.TakeOsc(View(OscView.Off, null));
    }

    /// <summary>The port of the setup, which it listens on while OSC is on.</summary>
    public int Port
    {
        get
        {
            lock (_lock)
                return _setup.Port;
        }
    }

    /// <summary>The port it listens on while it does; 0 while it does not (a test that asked for port 0 learns the real one).</summary>
    public int ListeningPort
    {
        get
        {
            lock (_lock)
                return (_udp?.Client.LocalEndPoint as IPEndPoint)?.Port ?? 0;
        }
    }

    /// <summary>Switches OSC on or off, on a port, and keeps that in osc.json.</summary>
    /// <param name="on">True to receive OSC.</param>
    /// <param name="port">The UDP port, 1 to 65535.</param>
    /// <returns>The MIDI with OSC as it is now.</returns>
    /// <exception cref="DeskException">The port is no port, or the setup cannot be kept.</exception>
    public MidiState Set(bool on, int port)
    {
        lock (_lock)
            return Keep((_setup with { On = on, Port = port }).Checked());
    }

    /// <summary>
    /// Lets devices of the network send OSC too, or none, and names the addresses that may, and keeps that in osc.json.
    /// </summary>
    /// <param name="network">True to take OSC from the network as well, while LAN is on.</param>
    /// <param name="senders">The addresses that may send, parted by commas; empty for any device of the network.</param>
    /// <returns>The MIDI with OSC as it is now.</returns>
    /// <exception cref="DeskException">A sender is no address, or the setup cannot be kept.</exception>
    public MidiState SetNetwork(bool network, string? senders)
    {
        lock (_lock)
            return Keep((_setup with { Network = network, Senders = senders ?? "" }).Checked());
    }

    // Keeps a setup and listens by it. Call with the lock held.
    private MidiState Keep(OscSetup setup)
    {
        try
        {
            _file.Write(setup);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            throw new DeskException($"The OSC setup cannot be kept in {_file.Path}: {e.Message}");
        }

        _setup = setup;
        _senders = [.. OscSetup.AddressesOf(setup.Senders)];
        if (_started)
            Listen();
        else
            _midi.TakeOsc(View(OscView.Off, null));

        return _midi.State;
    }

    // OSC as the page shows it, by the setup. Call with the lock held.
    private OscView View(string state, string? problem)
    {
        return new OscView(_setup.On, _setup.Port, state, problem) { Network = _setup.Network, Senders = _setup.Senders };
    }

    /// <inheritdoc />
    public Task StartAsync(CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            _started = true;
            Listen();
        }

        return Task.CompletedTask;
    }

    /// <inheritdoc />
    public Task StopAsync(CancellationToken cancellationToken)
    {
        lock (_lock)
        {
            _started = false;
            Close();
        }

        return Task.CompletedTask;
    }

    /// <inheritdoc />
    public void Dispose()
    {
        lock (_lock)
            Close();
    }

    /// <summary>A packet came in: each of its messages works what it names, if its sender may.</summary>
    /// <param name="packet">The packet.</param>
    /// <param name="from">The address it came from.</param>
    /// <param name="to">The address of this PC it came in at: only the loopback is this PC (a packet can say any sender).</param>
    internal void Take(ReadOnlySpan<byte> packet, IPAddress from, IPAddress? to)
    {
        List<OscMessage> messages = OscPacket.Read(packet);
        if (messages.Count == 0)
            return;

        IPAddress sender = from.IsIPv4MappedToIPv6 ? from.MapToIPv4() : from;
        OscSetup setup;
        HashSet<string> senders;
        lock (_lock)
            (setup, senders) = (_setup, _senders);

        string? refused = _isThisPc(to, sender) ? null
            : !setup.Network ? NetworkOff
            : !_lanOn() ? LanOff
            : senders.Count > 0 && !senders.Contains(sender.ToString()) ? NotASender
            : null;
        foreach (OscMessage message in messages)
            _midi.HandleOsc(sender.ToString(), message, refused);
    }

    // Opens the port of the setup, or closes it while OSC is off. Call with the lock held.
    private void Listen()
    {
        Close();
        if (!_setup.On)
        {
            _midi.TakeOsc(View(OscView.Off, null));
            return;
        }

        var udp = new UdpClient(AddressFamily.InterNetwork);
        try
        {
            // No other program may listen on the same port beside the desk: messages would go to one of the two. Without
            // "From the network" only the PC's own address is listened on: the network cannot even reach the port.
            udp.Client.ExclusiveAddressUse = true;
            udp.Client.Bind(new IPEndPoint(_setup.Network ? _bind : IPAddress.Loopback, _setup.Port));

            // each packet with the address it came in at: only the loopback is this PC
            udp.Client.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.PacketInformation, true);
        }
        catch (SocketException e)
        {
            udp.Dispose();
            string problem = e.SocketErrorCode is SocketError.AddressAlreadyInUse or SocketError.AccessDenied
                ? $"UDP port {_setup.Port} is taken by another program: choose another port, in both programs."
                : $"UDP port {_setup.Port} cannot be used: {e.Message}";
            _log.LogWarning("OSC: {Problem}", problem);
            _midi.TakeOsc(View(OscView.Failed, problem));
            return;
        }

        var stop = new CancellationTokenSource();
        _udp = udp;
        _stop = stop;
        _ = Task.Run(() => ReceiveAsync(udp, stop.Token));
        _log.LogInformation("OSC: listening on UDP port {Port}.", _setup.Port);
        _midi.TakeOsc(View(OscView.Listening, null));
    }

    // Call with the lock held.
    private void Close()
    {
        _stop?.Cancel();
        _stop?.Dispose();
        _stop = null;
        _udp?.Dispose();
        _udp = null;
    }

    private async Task ReceiveAsync(UdpClient udp, CancellationToken stop)
    {
        byte[] buffer = new byte[65_536];
        var anyone = new IPEndPoint(IPAddress.Any, 0);
        while (!stop.IsCancellationRequested)
        {
            SocketReceiveMessageFromResult received;
            try
            {
                received = await udp.Client.ReceiveMessageFromAsync(buffer, SocketFlags.None, anyone, stop);
            }
            catch (Exception e) when (e is OperationCanceledException or ObjectDisposedException)
            {
                return;   // closed
            }
            catch (SocketException e) when (e.SocketErrorCode == SocketError.ConnectionReset)
            {
                continue;   // Windows tells of an earlier packet that found nobody; nothing to do
            }
            catch (SocketException e)
            {
                _log.LogWarning("OSC: receiving stopped: {Reason}", e.Message);
                return;
            }

            try
            {
                Take(buffer.AsSpan(0, received.ReceivedBytes), ((IPEndPoint)received.RemoteEndPoint).Address, received.PacketInformation.Address);
            }
            catch (Exception e) when (e is not OutOfMemoryException)
            {
                _log.LogError(e, "OSC: a message could not be done; the next one is taken as usual.");
            }
        }
    }
}
