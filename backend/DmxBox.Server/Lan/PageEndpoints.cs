using System.Net;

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
