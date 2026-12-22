using System.Globalization;
using System.Net;

namespace DmxBox.Server.Lan;

/// <summary>
/// Whether phones and tablets can reach the desk on this PC, as Windows has it: the network of the address they
/// come in at, private or public, and whether Windows Firewall lets them in to the desk program. The LAN tab of
/// Settings shows it, on the PC only. The firewall of an antivirus can still keep them out: Windows does not
/// tell of it.
/// </summary>
/// <param name="Known">False where Windows was not asked: on Linux, and when it could not be asked. Nothing else is told then.</param>
/// <param name="Adapter">The adapter of the address devices come in at: "Wi-Fi", "Ethernet 3". Null without a network.</param>
/// <param name="Address">That address, "192.168.1.20". Null without a network.</param>
/// <param name="Network">Windows' name of the network of that adapter, "Network 4"; null when Windows has none for it.</param>
/// <param name="Category">
/// How Windows counts that network: "private" (other devices may find this PC), "public" (it hides the PC from
/// them) or "domain" (a company's network); null when Windows has none for it.
/// </param>
/// <param name="Firewall">
/// Whether Windows Firewall lets devices of that network in to the desk program: "allowed", "blocked", "ask" (it
/// was not told yet, so it keeps them out; Windows asks when the desk program starts) or "off" (the firewall is
/// off for that network). Null when unknown.
/// </param>
/// <param name="Program">The file of the desk program, as the firewall knows it: "Lunet.exe".</param>
/// <param name="CanAllow">True when the desk program can ask Windows to let devices in (Windows asks the owner first).</param>
internal sealed record LanReach(
    bool Known,
    string? Adapter,
    string? Address,
    string? Network,
    string? Category,
    string? Firewall,
    string Program,
    bool CanAllow);

/// <summary>How Windows counts a network, as its network list has it.</summary>
internal enum NetworkCategory
{
    /// <summary>A network Windows does not trust: it hides the PC there.</summary>
    Public = 0,

    /// <summary>A network of the owner's: the PC can be found there.</summary>
    Private = 1,

    /// <summary>A company's network, with its domain.</summary>
    Domain = 2,
}

/// <summary>Windows Firewall as it was read: its profiles, one for each category of network, and its rules for incoming connections.</summary>
/// <param name="Profiles">The profile of each category of network.</param>
/// <param name="Rules">The rules for incoming connections.</param>
internal sealed record FirewallView(IReadOnlyDictionary<NetworkCategory, FirewallProfile> Profiles, IReadOnlyList<FirewallRule> Rules);

/// <summary>One profile of the firewall.</summary>
/// <param name="On">False when the firewall is off for that category of network.</param>
/// <param name="BlockAllInbound">True when it keeps out every incoming connection, whatever the rules say.</param>
/// <param name="AllowByDefault">True when a connection that no rule names gets in (Windows keeps it out unless told otherwise).</param>
internal sealed record FirewallProfile(bool On, bool BlockAllInbound, bool AllowByDefault);

/// <summary>A rule of the firewall for incoming connections, as Windows keeps it.</summary>
/// <param name="Enabled">True while the rule counts.</param>
/// <param name="Allow">True for a rule that lets in, false for one that keeps out.</param>
/// <param name="Profiles">The profiles it counts in: 1 domain, 2 private, 4 public, added up.</param>
/// <param name="Protocol">6 TCP, 17 UDP, 256 any.</param>
/// <param name="LocalPorts">"*", or ports and ranges like "80,5000-5100"; null for any.</param>
/// <param name="Program">The program it is for, a full path (it may hold %variables%); null for every program.</param>
/// <param name="Service">The Windows service it is for; null for none.</param>
internal sealed record FirewallRule(bool Enabled, bool Allow, int Profiles, int Protocol, string? LocalPorts, string? Program, string? Service);

/// <summary>What Windows tells of the network and its firewall, and what it is asked to do: behind an interface for the tests.</summary>
internal interface ILanProbe
{
    /// <summary>False off Windows: nothing can be asked there.</summary>
    bool Works { get; }

    /// <summary>The network Windows has for the adapter with this name ("Wi-Fi"), with its category; null when it has none.</summary>
    /// <param name="adapter">The adapter's name, as <see cref="PcNetwork.Adapter"/> has it.</param>
    (string Name, NetworkCategory Category)? NetworkOf(string adapter);

    /// <summary>The firewall's profiles and its rules for incoming connections; null when it cannot be read.</summary>
    FirewallView? Firewall();

    /// <summary>
    /// Asks Windows to let devices of private and company networks in to the program: at the port of the desk's pages
    /// (TCP) and at the ports devices send to (UDP: Art-Net, OSC). Its rules for incoming connections are put in
    /// place of the program's old ones (a rule that keeps out wins over one that lets in). Windows asks the owner
    /// first.
    /// </summary>
    /// <param name="program">The program's full path.</param>
    /// <param name="pagePort">The port of the desk's pages.</param>
    /// <param name="udpPorts">The UDP ports devices send to.</param>
    /// <returns>False when the owner said no.</returns>
    bool Allow(string program, int pagePort, IReadOnlyList<int> udpPorts);

    /// <summary>Takes the program's rules for incoming connections away again. Windows asks the owner first.</summary>
    /// <param name="program">The program's full path.</param>
    /// <returns>False when the owner said no.</returns>
    bool TakeBack(string program);

    /// <summary>Opens Windows' settings of the network of the adapter, where it is made private or public.</summary>
    /// <param name="adapter">The adapter's name.</param>
    void OpenNetworkSettings(string adapter);
}

/// <summary>Where Windows cannot be asked (Linux): nothing is known, nothing can be done.</summary>
internal sealed class NoLanProbe : ILanProbe
{
    /// <inheritdoc />
    public bool Works => false;

    /// <inheritdoc />
    public (string Name, NetworkCategory Category)? NetworkOf(string adapter) => null;

    /// <inheritdoc />
    public FirewallView? Firewall() => null;

    /// <inheritdoc />
    public bool Allow(string program, int pagePort, IReadOnlyList<int> udpPorts) => throw new DeskException("Only Windows can be asked to let devices in.");

    /// <inheritdoc />
    public bool TakeBack(string program) => throw new DeskException("Only Windows can be asked to let devices in.");

    /// <inheritdoc />
    public void OpenNetworkSettings(string adapter) => throw new DeskException("Only Windows has these settings.");
}

/// <summary>
/// Checks whether phones and tablets can reach the desk (see <see cref="LanReach"/>), for the address they come in
/// at: the one chosen for LAN, else the first of this PC. It can ask Windows to let them in, and open Windows'
/// settings of the network.
/// </summary>
/// <param name="pc">This PC: the adapter of each address.</param>
/// <param name="lan">LAN: the address devices come in at, and the port.</param>
/// <param name="probe">Windows.</param>
/// <param name="program">The desk program's file, a full path (<see cref="Environment.ProcessPath"/>).</param>
internal sealed class LanReachCheck(ThisPc pc, LanAccess lan, ILanProbe probe, string program, Func<IReadOnlyList<int>>? udpPorts = null)
{
    /// <summary>What the rules of Allow are for: the network's category that devices come in through.</summary>
    public const string PublicRefused =
        "This network is public, and Allow lets devices in on private networks only. Make it private in its settings (Network settings), then Allow.";

    // The profile bits of Windows Firewall (NET_FW_PROFILE2_DOMAIN, _PRIVATE, _PUBLIC).
    private const int DomainBit = 1;
    private const int PrivateBit = 2;
    private const int PublicBit = 4;

    private const int Tcp = 6;
    private const int AnyProtocol = 256;

    /// <summary>Checks it now.</summary>
    public LanReach Check()
    {
        string file = Path.GetFileName(program);
        if (!probe.Works)
            return new LanReach(false, null, null, null, null, null, file, false);

        // dotnet.exe runs many programs: letting it in would let them all in.
        bool canAllow = !string.Equals(Path.GetFileNameWithoutExtension(file), "dotnet", StringComparison.OrdinalIgnoreCase);
        (IPAddress? address, int? port) = lan.InUse();
        PcNetwork? network = address is null ? null : pc.Networks.FirstOrDefault(each => each.Address.Equals(address));
        if (network is null)
            return new LanReach(true, null, null, null, null, null, file, canAllow);

        (string Name, NetworkCategory Category)? windows = probe.NetworkOf(network.Adapter);
        FirewallView? firewall = windows is null ? null : probe.Firewall();
        string? verdict = windows is { } known && firewall is not null && port is int number
            ? Decide(firewall, known.Category, program, number)
            : null;
        return new LanReach(
            true,
            network.Adapter,
            network.Address.ToString(),
            windows?.Name,
            windows?.Category.ToString().ToLowerInvariant(),
            verdict,
            file,
            canAllow);
    }

    /// <summary>
    /// Asks Windows to let devices in to the desk program (Windows asks the owner first): on private and company
    /// networks, and on public ones too while devices come in through one.
    /// </summary>
    /// <returns>The check after it.</returns>
    /// <exception cref="DeskException">The desk cannot ask, or the owner said no.</exception>
    public LanReach Allow()
    {
        LanReach before = Check();
        if (!before.Known || !before.CanAllow)
            throw new DeskException($"The desk program cannot ask Windows to let devices in to {before.Program}. Allow it in Windows' firewall settings.");

        // Only the doors the desk uses, and on private networks only: a rule of every port of the program on public
        // networks too let any café's Wi-Fi at every port it ever opens.
        if (before.Category == "public")
            throw new DeskException(PublicRefused);
        if (lan.InUse().Port is not int pagePort)
            throw new DeskException("The desk program takes no devices of the network at a port now.");

        if (!probe.Allow(program, pagePort, udpPorts?.Invoke() ?? [ArtNetSender.DefaultPort]))
            throw new DeskException("Windows asked, and the answer was no: nothing changed.");

        return Check();
    }

    /// <summary>Takes the desk program's rules out of Windows Firewall again (Windows asks the owner first).</summary>
    /// <returns>The check after it.</returns>
    /// <exception cref="DeskException">The desk cannot ask, or the owner said no.</exception>
    public LanReach TakeBack()
    {
        LanReach before = Check();
        if (!before.Known || !before.CanAllow)
            throw new DeskException($"The desk program cannot ask Windows about {before.Program}. Change it in Windows' firewall settings.");
        if (!probe.TakeBack(program))
            throw new DeskException("Windows asked, and the answer was no: nothing changed.");

        return Check();
    }

    /// <summary>Opens Windows' settings of the network devices come in through.</summary>
    /// <exception cref="DeskException">This PC is in no network now, or it is not Windows.</exception>
    public void OpenNetworkSettings()
    {
        (IPAddress? address, _) = lan.InUse();
        PcNetwork network = pc.Networks.FirstOrDefault(each => each.Address.Equals(address))
            ?? throw new DeskException("This PC is in no network now.");
        probe.OpenNetworkSettings(network.Adapter);
    }

    /// <summary>
    /// Whether the firewall lets devices of a network of this category in to the program at the port, as Windows
    /// decides it: a rule that keeps out wins over one that lets in; with neither, the profile's default (which
    /// keeps out: Windows asks the owner when the program starts listening).
    /// </summary>
    /// <param name="firewall">The firewall as read.</param>
    /// <param name="category">The category of the network.</param>
    /// <param name="program">The program's full path.</param>
    /// <param name="port">The port of the desk's pages.</param>
    /// <returns>"allowed", "blocked", "ask" or "off".</returns>
    public static string Decide(FirewallView firewall, NetworkCategory category, string program, int port)
    {
        if (!firewall.Profiles.TryGetValue(category, out FirewallProfile? profile) || !profile.On)
            return "off";
        if (profile.BlockAllInbound)
            return "blocked";

        int bit = category switch
        {
            NetworkCategory.Domain => DomainBit,
            NetworkCategory.Private => PrivateBit,
            _ => PublicBit,
        };
        FirewallRule[] counting = firewall.Rules
            .Where(rule => rule.Enabled && (rule.Profiles & bit) != 0 && rule.Protocol is Tcp or AnyProtocol && Covers(rule, program, port))
            .ToArray();
        if (counting.Any(rule => !rule.Allow))
            return "blocked";
        if (counting.Length > 0)
            return "allowed";

        return profile.AllowByDefault ? "allowed" : "ask";
    }

    // A rule of the program, whatever its ports; or one for every program that names the port itself (one with
    // any port is a part of Windows, held by conditions not read here). A service's rule is for that service.
    private static bool Covers(FirewallRule rule, string program, int port)
    {
        if (!string.IsNullOrEmpty(rule.Service))
            return false;

        if (!string.IsNullOrEmpty(rule.Program))
            return SamePath(rule.Program, program) && Names(rule.LocalPorts, port, anyCounts: true);

        return Names(rule.LocalPorts, port, anyCounts: false);
    }

    private static bool SamePath(string rulePath, string program)
    {
        try
        {
            string expanded = Path.GetFullPath(Environment.ExpandEnvironmentVariables(rulePath));
            return string.Equals(expanded, Path.GetFullPath(program), StringComparison.OrdinalIgnoreCase);
        }
        catch (Exception e) when (e is ArgumentException or NotSupportedException or PathTooLongException)
        {
            return false;
        }
    }

    // "*" (or nothing): any port; else ports and ranges, "80,5000-5100". Words like "RPC" name no port of ours.
    private static bool Names(string? ports, int port, bool anyCounts)
    {
        if (string.IsNullOrWhiteSpace(ports) || ports.Trim() is "*" or "Any")
            return anyCounts;

        foreach (string part in ports.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            string[] ends = part.Split('-', StringSplitOptions.TrimEntries);
            if (ends.Length is 1 or 2
                && int.TryParse(ends[0], NumberStyles.None, CultureInfo.InvariantCulture, out int low)
                && int.TryParse(ends[^1], NumberStyles.None, CultureInfo.InvariantCulture, out int high)
                && port >= low && port <= high)
            {
                return true;
            }
        }

        return false;
    }
}
