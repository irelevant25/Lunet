using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace DmxBox.Server.Lan;

/// <summary>
/// The devices of the network that gave the LAN password, each with a cookie of its own (since 2026-12-22; before, one
/// key for all, which "Devices from before" still names): kept with a name made from its browser, the address it came
/// from, and when it came in and was seen last, in lan-devices.json beside the password. One device can be cut off
/// alone, its cookie counting no more; a new password cuts them all off. Only a hash of each cookie is kept.
/// </summary>
/// <remarks>Not thread-safe: <see cref="LanAccess"/> calls it under its lock.</remarks>
internal sealed class LanDevices
{
    /// <summary>The most devices that are kept: one more pushes out the one seen longest ago.</summary>
    public const int Most = 100;

    /// <summary>The name of the file, beside the LAN password.</summary>
    public const string FileName = "lan-devices.json";

    private const string Format = "lumenet-lan-devices";

    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly string _file;
    private readonly ILogger _log;
    private readonly Dictionary<string, Known> _known = new(StringComparer.Ordinal);   // by the hash of its cookie
    private bool _read;

    /// <summary>The devices kept in this file.</summary>
    /// <param name="file">lan-devices.json, beside the password.</param>
    /// <param name="log">Where a file that cannot be kept is told about.</param>
    public LanDevices(string file, ILogger log)
    {
        _file = file;
        _log = log;
    }

    /// <summary>A device, as it is kept.</summary>
    /// <param name="Id">What it is told apart by: the start of the hash of its cookie.</param>
    /// <param name="Name">Its system and browser, as its browser says them ("iPhone, Safari").</param>
    /// <param name="Address">The address it came from when it gave the password.</param>
    /// <param name="Since">When it gave the password.</param>
    /// <param name="LastSeen">When it was seen last.</param>
    public sealed record Known(string Id, string Name, string Address, DateTimeOffset Since, DateTimeOffset LastSeen);

    /// <summary>The devices, the one seen last first.</summary>
    public IReadOnlyList<Known> All
    {
        get
        {
            Read();
            return [.. _known.Values.OrderByDescending(device => device.LastSeen)];
        }
    }

    /// <summary>Notes a device that gave the right password, with its cookie, and keeps the file.</summary>
    /// <param name="cookie">Its new cookie.</param>
    /// <param name="remote">The address it came from.</param>
    /// <param name="userAgent">What its browser says it is.</param>
    /// <param name="now">The time.</param>
    /// <returns>The devices pushed out to keep at most <see cref="Most"/>: their pages are to go too.</returns>
    public IReadOnlyList<string> Add(string cookie, IPAddress? remote, string? userAgent, DateTimeOffset now)
    {
        Read();
        string hash = HashOf(cookie);
        string address = remote is null ? "" : ThisPc.Plain(remote).ToString();
        _known[hash] = new Known(hash[..12], NameOf(userAgent), address, now, now);
        var gone = new List<string>();
        while (_known.Count > Most)
        {
            KeyValuePair<string, Known> oldest = _known.MinBy(pair => pair.Value.LastSeen);
            gone.Add(oldest.Value.Id);
            _known.Remove(oldest.Key);
        }

        Keep();
        return gone;
    }

    /// <summary>The id of the device of a cookie, noted as seen now; null for a cookie of no device kept.</summary>
    /// <param name="cookie">The cookie.</param>
    /// <param name="now">The time.</param>
    public string? Seen(string cookie, DateTimeOffset now)
    {
        Read();
        string hash = HashOf(cookie);
        if (!_known.TryGetValue(hash, out Known? device))
            return null;

        _known[hash] = device with { LastSeen = now };   // kept in the file with the next change
        return device.Id;
    }

    /// <summary>Forgets a device: its cookie counts no more.</summary>
    /// <param name="id">Its id.</param>
    /// <returns>False when no device has that id.</returns>
    public bool Remove(string id)
    {
        Read();
        string? hash = _known.FirstOrDefault(pair => pair.Value.Id == id).Key;
        if (hash is null)
            return false;

        _known.Remove(hash);
        Keep();
        return true;
    }

    /// <summary>Forgets every device (a new password).</summary>
    public void Clear()
    {
        Read();
        if (_known.Count == 0)
            return;

        _known.Clear();
        Keep();
    }

    /// <summary>A short name of a device from what its browser says it is: its system and its browser.</summary>
    /// <param name="userAgent">The User-Agent of its requests.</param>
    internal static string NameOf(string? userAgent)
    {
        string agent = userAgent ?? "";
        string system =
            agent.Contains("iPhone", StringComparison.Ordinal) ? "iPhone"
            : agent.Contains("iPad", StringComparison.Ordinal) ? "iPad"
            : agent.Contains("Android", StringComparison.Ordinal) ? "Android"
            : agent.Contains("Windows", StringComparison.Ordinal) ? "Windows"
            : agent.Contains("Mac OS", StringComparison.Ordinal) ? "Mac"
            : agent.Contains("CrOS", StringComparison.Ordinal) ? "Chromebook"
            : agent.Contains("Linux", StringComparison.Ordinal) ? "Linux"
            : "A device";
        string browser =
            agent.Contains("Edg", StringComparison.Ordinal) ? "Edge"
            : agent.Contains("OPR/", StringComparison.Ordinal) ? "Opera"
            : agent.Contains("Firefox/", StringComparison.Ordinal) || agent.Contains("FxiOS/", StringComparison.Ordinal) ? "Firefox"
            : agent.Contains("Chrome/", StringComparison.Ordinal) || agent.Contains("CriOS/", StringComparison.Ordinal) ? "Chrome"
            : agent.Contains("Safari/", StringComparison.Ordinal) ? "Safari"
            : "";
        return browser.Length > 0 ? $"{system}, {browser}" : system;
    }

    private static string HashOf(string cookie)
    {
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(cookie)));
    }

    // The file, the first time the devices are needed. One that cannot be read counts as none: their devices give the
    // password again.
    private void Read()
    {
        if (_read)
            return;

        _read = true;
        try
        {
            if (!File.Exists(_file))
                return;

            Shape? shape = JsonSerializer.Deserialize<Shape>(File.ReadAllText(_file), Options);
            if (shape?.Format != Format)
                return;

            foreach (Kept device in shape.Devices ?? [])
            {
                if (device.Hash is { Length: 64 } hash && hash.All(Uri.IsHexDigit))
                    _known[hash] = new Known(hash[..12], device.Name ?? "A device", device.Address ?? "", device.Since, device.LastSeen);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            _log.LogWarning("The devices of LAN in {File} cannot be read ({Reason}): they give the password again.", _file, e.Message);
        }
    }

    private void Keep()
    {
        try
        {
            string? folder = Path.GetDirectoryName(_file);
            if (!string.IsNullOrEmpty(folder))
                Directory.CreateDirectory(folder);

            Kept[] devices = [.. _known.Select(pair => new Kept(pair.Key, pair.Value.Name, pair.Value.Address, pair.Value.Since, pair.Value.LastSeen))];
            string written = _file + ".new";
            File.WriteAllText(written, JsonSerializer.Serialize(new Shape(Format, 1, devices), Options));
            File.Move(written, _file, overwrite: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _log.LogWarning("The devices of LAN cannot be kept in {File}: {Reason}", _file, e.Message);
        }
    }

    // The file as JSON.
    private sealed record Shape(string? Format, int Version, Kept[]? Devices);

    private sealed record Kept(string? Hash, string? Name, string? Address, DateTimeOffset Since, DateTimeOffset LastSeen);
}

/// <summary>A device of the network that gave the LAN password, as the LAN tab lists it.</summary>
/// <param name="Id">What it is cut off by; "" for the devices from before cookies of their own (one key for all).</param>
/// <param name="Name">Its system and browser ("iPhone, Safari"); "Devices from before" for those.</param>
/// <param name="Address">The address it came from when it gave the password.</param>
/// <param name="Since">When it gave the password, in milliseconds since 1970; 0 when not known.</param>
/// <param name="LastSeen">When it was seen last, in milliseconds since 1970; 0 when not known.</param>
/// <param name="Connections">How many pages of it are connected now.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record LanDeviceView(string Id, string Name, string Address, long Since, long LastSeen, int Connections);
