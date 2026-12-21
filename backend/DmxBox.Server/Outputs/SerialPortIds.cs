using System.Runtime.Versioning;
using Microsoft.Win32;

namespace DmxBox.Server.Outputs;

/// <summary>A serial port of this PC, and the lasting identity of the USB device at it, as the system knows it.</summary>
/// <param name="Port">The port: "COM3", "/dev/ttyUSB0".</param>
/// <param name="Id">The device's identity, which holds its serial number and stays the same at another port.</param>
internal sealed record SerialPortId(string Port, string Id);

/// <summary>
/// The USB serial devices of this PC that the system knows by their serial numbers, at the ports where they are now:
/// an interface pulled out and plugged in again can come back at another port (COM7 where it was COM3,
/// /dev/ttyUSB1 where it was /dev/ttyUSB0), and is found again by its identity (see <see cref="SerialPortFinder"/>).
/// </summary>
/// <remarks>
/// <para>
/// Windows: the devices that are there are those its drivers list (HKLM\SYSTEM\CurrentControlSet\Services\*\Enum),
/// each with its instance in the registry, whose "Device Parameters" name its port. An instance whose last part holds
/// a "&amp;" is named by the place it is plugged in, not by a serial number of its own (a CH340 has none): it has no
/// lasting identity. An FTDI interface, and most others with a serial number, keep it.
/// </para>
/// <para>Linux: the links of /dev/serial/by-id, whose names hold the device's maker, model and serial number.</para>
/// <para>Elsewhere, and whatever cannot be read: none, and an interface is known by its port alone, as before.</para>
/// </remarks>
internal static class SerialPortIds
{
    /// <summary>The ports of this PC whose devices have a lasting identity, now.</summary>
    public static IReadOnlyList<SerialPortId> Now()
    {
        try
        {
            if (OperatingSystem.IsWindows())
                return Lasting(WindowsInstances());
            if (OperatingSystem.IsLinux())
                return LinuxLinks();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException or InvalidOperationException)
        {
            // Not readable now: the ports' names count alone.
        }

        return [];
    }

    /// <summary>
    /// The Windows device instances at serial ports, as the registry lists them, kept where they have a lasting
    /// identity: the last part of the instance holds no "&amp;" (a serial number, not the place it is plugged in).
    /// </summary>
    /// <param name="instances">Each instance ("FTDIBUS\VID_0403+PID_6001+A10KXYZA\0000") and its port ("COM3").</param>
    internal static IReadOnlyList<SerialPortId> Lasting(IEnumerable<(string Instance, string Port)> instances)
    {
        return [.. instances
            .Where(instance => !instance.Instance.Split('\\')[^1].Contains('&', StringComparison.Ordinal))
            .Select(instance => new SerialPortId(instance.Port, instance.Instance))];
    }

    // Every device instance that a driver of Windows lists as there now, with the serial port it has.
    [SupportedOSPlatform("windows")]
    private static IEnumerable<(string Instance, string Port)> WindowsInstances()
    {
        using RegistryKey? services = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services");
        using RegistryKey? devices = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Enum");
        if (services is null || devices is null)
            yield break;

        foreach (string service in services.GetSubKeyNames())
        {
            using RegistryKey? listed = services.OpenSubKey(service + @"\Enum");
            if (listed?.GetValue("Count") is not int count)
                continue;

            for (int index = 0; index < count; index++)
            {
                if (listed.GetValue(index.ToString(System.Globalization.CultureInfo.InvariantCulture)) is not string instance)
                    continue;

                using RegistryKey? parameters = devices.OpenSubKey(instance + @"\Device Parameters");
                if (parameters?.GetValue("PortName") is string port && port.StartsWith("COM", StringComparison.OrdinalIgnoreCase))
                    yield return (instance, port);
            }
        }
    }

    // The links of /dev/serial/by-id: each name is a device's identity, and its link leads to the port.
    private static IReadOnlyList<SerialPortId> LinuxLinks()
    {
        const string folder = "/dev/serial/by-id";
        if (!Directory.Exists(folder))
            return [];

        var found = new List<SerialPortId>();
        foreach (string link in Directory.GetFiles(folder))
        {
            string? target = new FileInfo(link).LinkTarget;
            if (target is not null)
                found.Add(new SerialPortId(Path.GetFullPath(Path.Combine(folder, target)), Path.GetFileName(link)));
        }

        return found;
    }
}

/// <summary>
/// Where the USB interface of an output is now: at the serial port the project names, or, once it was seen there,
/// wherever the device with that identity went (see <see cref="SerialPortIds"/>). Without a lasting identity, or when
/// the device is not there, the port the project names counts, whatever is at it: a spare interface plugged in for
/// one that broke plays at once.
/// </summary>
/// <remarks>Belongs to the thread of its link.</remarks>
internal sealed class SerialPortFinder
{
    private readonly string _name;
    private readonly Func<string[]> _names;
    private readonly Func<IReadOnlyList<SerialPortId>> _ids;
    private string? _id;

    /// <summary>Prepares the finder.</summary>
    /// <param name="name">The port the project names: "COM3".</param>
    /// <param name="names">The serial ports of this PC now.</param>
    /// <param name="ids">The identities of the devices at the ports now.</param>
    public SerialPortFinder(string name, Func<string[]> names, Func<IReadOnlyList<SerialPortId>> ids)
    {
        _name = name;
        _names = names;
        _ids = ids;
    }

    /// <summary>The port to open now; null when the interface is not there.</summary>
    public string? Find()
    {
        string[] names = _names();
        if (_id is { } id
            && _ids().FirstOrDefault(found => found.Id == id) is { } moved
            && names.Contains(moved.Port, StringComparer.OrdinalIgnoreCase))
        {
            return moved.Port;
        }

        return names.Contains(_name, StringComparer.OrdinalIgnoreCase) ? _name : null;
    }

    /// <summary>True while the port is among those of the PC.</summary>
    /// <param name="port">The port the link has open.</param>
    public bool There(string port)
    {
        return _names().Contains(port, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>A port was opened: at the port the project names, the identity of the device there is learned.</summary>
    /// <param name="port">The port.</param>
    public void Opened(string port)
    {
        if (_id is null && string.Equals(port, _name, StringComparison.OrdinalIgnoreCase))
            _id = _ids().FirstOrDefault(found => string.Equals(found.Port, port, StringComparison.OrdinalIgnoreCase))?.Id;
    }
}
