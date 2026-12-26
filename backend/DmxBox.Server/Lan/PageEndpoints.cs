using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace DmxBox.Server.Lan;

/// <summary>
/// The addresses the pages' server listens on, as a source of settings that changes (Kestrel's "Kestrel:Endpoints",
/// which it binds again when they change): this PC's own (localhost) always; the PC's addresses in the network only while
/// LAN is lit, and only where the setting "Listen" lets the network in at all (a "*" or "0.0.0.0", as at first). Listening on
/// the network from the start made Windows ask its firewall question at the first start, before anyone wanted other
/// devices in (the review's S15). This PC's page stays connected as LAN is switched: its endpoint does not change.
/// </summary>
/// <remarks>Thread-safe.</remarks>
internal sealed class PageEndpoints : ConfigurationProvider, IConfigurationSource
{
    private readonly Lock _lock = new();
    private readonly Listen[] _urls;
    private IPAddress[] _network = [];

    /// <summary>Reads the setting "Listen" (or "--urls"): addresses like "http://*:5080", ";" between them.</summary>
    /// <param name="urls">The setting.</param>
    public PageEndpoints(string urls)
    {
        _urls = [.. urls.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(Parse).OfType<Listen>()];
        Data = Compute([]);
    }

    /// <summary>True when the setting lets the network in at all: LAN can then open it.</summary>
    public bool OpensToNetwork => _urls.Any(url => url.Kind != Reach.ThisPc);

    /// <summary>The addresses listened on now, as Kestrel gets them.</summary>
    public IReadOnlyList<string> Urls
    {
        get
        {
            lock (_lock)
                return [.. Data.Where(entry => entry.Key.EndsWith(":Url", StringComparison.Ordinal)).Select(entry => entry.Value ?? "").Order(StringComparer.Ordinal)];
        }
    }

    /// <summary>
    /// The first of the addresses whose port another program has on this PC, or null: Lunet.exe asks before it starts its
    /// desk, which talks to the boxes before the server binds. It is this PC's own address that counts, where the desk
    /// always listens: a port held only there is free on "every address" for Windows, and another desk was not seen.
    /// </summary>
    public string? Taken()
    {
        foreach (Listen url in _urls)
        {
            if (url.Port > 0 && IsTaken(url.Port))
                return url.Kind == Reach.ThisPc ? url.Text : $"{url.Scheme}://localhost:{url.Port}";
        }

        return null;
    }

    private static bool IsTaken(int port)
    {
        try
        {
            // who listens now: at this PC's own address, or on every address, which has it too
            if (IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(listener => listener.Port == port
                && (IPAddress.IsLoopback(listener.Address) || listener.Address.Equals(IPAddress.Any) || listener.Address.Equals(IPAddress.IPv6Any))))
            {
                return true;
            }
        }
        catch (Exception e) when (e is NetworkInformationException or PlatformNotSupportedException)
        {
            // the list cannot be read: the bind below says enough
        }

        // a port Windows keeps for itself has no listener, and cannot be had either
        using var probe = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        try
        {
            probe.Bind(new IPEndPoint(IPAddress.Loopback, port));
            return false;
        }
        catch (SocketException e)
        {
            // another error is no other program: the desk finds out by itself, and says so
            return e.SocketErrorCode is SocketError.AddressAlreadyInUse or SocketError.AccessDenied;
        }
    }

    /// <inheritdoc/>
    public IConfigurationProvider Build(IConfigurationBuilder builder) => this;

    /// <summary>
    /// The PC's addresses in the network to listen at besides its own: none while LAN is off, the chosen one, or all of
    /// them. Kestrel binds the change at once; nothing changes when they are those of now.
    /// </summary>
    /// <param name="network">The addresses.</param>
    public void ListenAt(IReadOnlyList<IPAddress> network)
    {
        lock (_lock)
        {
            IPAddress[] wanted = [.. network.Distinct()];
            if (wanted.SequenceEqual(_network))
                return;

            _network = wanted;
            Data = Compute(wanted);
        }

        OnReload();
    }

    // The settings of the endpoints: this PC's own of every address, and those in the network given.
    private Dictionary<string, string?> Compute(IPAddress[] network)
    {
        var data = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
        for (int index = 0; index < _urls.Length; index++)
        {
            Listen url = _urls[index];
            if (url.Kind == Reach.ThisPc)
            {
                data[$"Kestrel:Endpoints:Pc{index}:Url"] = url.Text;
                continue;
            }

            // this PC's own always: its page, the guard, the tray; the network only while LAN is lit
            data[$"Kestrel:Endpoints:Pc{index}:Url"] = $"{url.Scheme}://localhost:{url.Port}";
            if (url.Kind == Reach.Anywhere)
            {
                for (int at = 0; at < network.Length; at++)
                    data[$"Kestrel:Endpoints:Net{index}x{at}:Url"] = $"{url.Scheme}://{Host(network[at])}:{url.Port}";
            }
            else if (network.Length > 0)
            {
                data[$"Kestrel:Endpoints:Net{index}:Url"] = url.Text;   // one address in the network named in the setting
            }
        }

        return data;
    }

    private static string Host(IPAddress address) => address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetworkV6 ? $"[{address}]" : address.ToString();

    // One address of the setting: this PC's own (localhost, 127.0.0.1, [::1]), anywhere ("*", "+", "0.0.0.0", "[::]"), or
    // one address in the network. Null for one that cannot be read.
    private static Listen? Parse(string text)
    {
        int scheme = text.IndexOf("://", StringComparison.Ordinal);
        if (scheme <= 0)
            return null;

        string rest = text[(scheme + 3)..].TrimEnd('/');
        int colon = rest.LastIndexOf(':');
        if (colon <= 0 || !int.TryParse(rest[(colon + 1)..], out int port) || port < 0 || port > 65535)
            return null;

        string host = rest[..colon];
        Reach kind = host is "*" or "+" or "0.0.0.0" or "[::]" ? Reach.Anywhere
            : host.Equals("localhost", StringComparison.OrdinalIgnoreCase) || (IPAddress.TryParse(host.Trim('[', ']'), out IPAddress? address) && IPAddress.IsLoopback(address)) ? Reach.ThisPc
            : Reach.Named;
        return new Listen(text[..scheme], port, kind, text);
    }

    private enum Reach
    {
        ThisPc,
        Anywhere,
        Named,
    }

    private sealed record Listen(string Scheme, int Port, Reach Kind, string Text);
}
