using System.ComponentModel;
using System.Diagnostics;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace DmxBox.Server.Lan;

/// <summary>
/// Windows' answers for <see cref="LanReachCheck"/>: the network of an adapter from Windows' network list, the
/// firewall through its own programming interface (HNetCfg.FwPolicy2), both read only. Letting devices in goes
/// through netsh, which Windows runs only after the owner said yes to its question (User Account Control).
/// </summary>
[SupportedOSPlatform("windows")]
internal sealed class WindowsLanProbe : ILanProbe
{
    // How long netsh may take once the owner said yes.
    private static readonly TimeSpan NetshTime = TimeSpan.FromSeconds(30);

    /// <inheritdoc />
    public bool Works => true;

    /// <inheritdoc />
    public (string Name, NetworkCategory Category)? NetworkOf(string adapter)
    {
        if (AdapterId(adapter) is not Guid id)
            return null;

        try
        {
            var manager = (INetworkListManager)Activator.CreateInstance(
                Type.GetTypeFromCLSID(new Guid("DCB00C01-570F-4A9B-8D69-199FDBA5723B"), throwOnError: true)!)!;
            IEnumNetworkConnections connections = manager.GetNetworkConnections();
            while (connections.Next(1, out INetworkConnection? connection, out uint fetched) == 0 && fetched == 1 && connection is not null)
            {
                if (connection.GetAdapterId() != id)
                    continue;

                INetwork network = connection.GetNetwork();
                int category = network.GetCategory();
                return (network.GetName(), Enum.IsDefined((NetworkCategory)category) ? (NetworkCategory)category : NetworkCategory.Public);
            }
        }
        catch (Exception e) when (e is COMException or InvalidCastException or TypeLoadException)
        {
            // Windows' network list cannot be read: not known.
        }

        return null;
    }

    /// <inheritdoc />
    public FirewallView? Firewall()
    {
        try
        {
            dynamic policy = Activator.CreateInstance(Type.GetTypeFromProgID("HNetCfg.FwPolicy2", throwOnError: true)!)!;
            var profiles = new Dictionary<NetworkCategory, FirewallProfile>();
            foreach ((NetworkCategory category, int bit) in new[] { (NetworkCategory.Domain, 1), (NetworkCategory.Private, 2), (NetworkCategory.Public, 4) })
            {
                bool on = policy.FirewallEnabled[bit];
                bool blockAll = policy.BlockAllInboundTraffic[bit];
                int byDefault = policy.DefaultInboundAction[bit];
                profiles[category] = new FirewallProfile(on, blockAll, AllowByDefault: byDefault == 1);
            }

            var rules = new List<FirewallRule>();
            foreach (dynamic rule in policy.Rules)
            {
                int direction = rule.Direction;
                if (direction != 1)
                    continue;   // only the rules for incoming connections count

                int action = rule.Action;
                rules.Add(new FirewallRule(
                    Enabled: (bool)rule.Enabled,
                    Allow: action == 1,
                    Profiles: (int)rule.Profiles,
                    Protocol: (int)rule.Protocol,
                    LocalPorts: (string?)rule.LocalPorts,
                    Program: (string?)rule.ApplicationName,
                    Service: (string?)rule.ServiceName));
            }

            return new FirewallView(profiles, rules);
        }
        catch (Exception e) when (e is COMException or InvalidCastException or TypeLoadException or Microsoft.CSharp.RuntimeBinder.RuntimeBinderException)
        {
            return null;
        }
    }

    /// <inheritdoc />
    public bool Allow(string program, bool publicToo)
    {
        // One netsh with a script, so that Windows asks once. A line that finds nothing to delete does not stop
        // the next ones; the check afterwards tells whether it worked, not netsh's exit code.
        string name = Path.GetFileNameWithoutExtension(program);
        string profiles = publicToo ? "private,domain,public" : "private,domain";
        string script = Path.Combine(Path.GetTempPath(), $"lunet-firewall-{Guid.NewGuid():N}.txt");
        File.WriteAllLines(script,
        [
            $"advfirewall firewall delete rule name=all dir=in program=\"{program}\"",
            $"advfirewall firewall add rule name=\"{name}\" dir=in action=allow program=\"{program}\" enable=yes profile={profiles} protocol=tcp",
            $"advfirewall firewall add rule name=\"{name}\" dir=in action=allow program=\"{program}\" enable=yes profile={profiles} protocol=udp",
        ]);
        try
        {
            using Process? netsh = Process.Start(new ProcessStartInfo("netsh.exe", $"-f \"{script}\"")
            {
                UseShellExecute = true,
                Verb = "runas",
                WindowStyle = ProcessWindowStyle.Hidden,
            });
            netsh?.WaitForExit(NetshTime);
            return true;
        }
        catch (Win32Exception e) when (e.NativeErrorCode == 1223)
        {
            return false;   // ERROR_CANCELLED: the owner said no
        }
        catch (Win32Exception e)
        {
            throw new DeskException($"Windows could not be asked: {e.Message}");
        }
        finally
        {
            try
            {
                File.Delete(script);
            }
            catch (IOException)
            {
                // left in the temporary folder: it says nothing that is not in the firewall
            }
        }
    }

    /// <inheritdoc />
    public void OpenNetworkSettings(string adapter)
    {
        NetworkInterfaceType? kind = Adapter(adapter)?.NetworkInterfaceType;
        string page = kind switch
        {
            NetworkInterfaceType.Wireless80211 => "ms-settings:network-wifi",
            NetworkInterfaceType.Ethernet or NetworkInterfaceType.GigabitEthernet or NetworkInterfaceType.FastEthernetT => "ms-settings:network-ethernet",
            _ => "ms-settings:network-status",
        };
        try
        {
            Process.Start(new ProcessStartInfo(page) { UseShellExecute = true })?.Dispose();
        }
        catch (Win32Exception e)
        {
            throw new DeskException($"Windows' settings could not be opened: {e.Message}");
        }
    }

    private static NetworkInterface? Adapter(string name)
    {
        try
        {
            return NetworkInterface.GetAllNetworkInterfaces().FirstOrDefault(card => card.Name == name);
        }
        catch (NetworkInformationException)
        {
            return null;
        }
    }

    private static Guid? AdapterId(string name)
    {
        return Adapter(name) is { } card && Guid.TryParse(card.Id, out Guid id) ? id : null;
    }

    // Windows' network list (netlistmgr.h), the parts used here. Dual interfaces: the methods in the order of
    // their table, up to the last one used; the GUIDs come through this way, not through IDispatch.

    [ComImport]
    [Guid("DCB00000-570F-4A9B-8D69-199FDBA5723B")]
    [InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface INetworkListManager
    {
        [return: MarshalAs(UnmanagedType.Interface)]
        object GetNetworks(int flags);

        INetwork GetNetwork(Guid networkId);

        IEnumNetworkConnections GetNetworkConnections();
    }

    [ComImport]
    [Guid("DCB00006-570F-4A9B-8D69-199FDBA5723B")]
    [InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface IEnumNetworkConnections
    {
        [return: MarshalAs(UnmanagedType.Interface)]
        object GetNewEnum();

        [PreserveSig]
        int Next(uint count, out INetworkConnection? connection, out uint fetched);
    }

    [ComImport]
    [Guid("DCB00005-570F-4A9B-8D69-199FDBA5723B")]
    [InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface INetworkConnection
    {
        INetwork GetNetwork();

        bool IsConnectedToInternet { [return: MarshalAs(UnmanagedType.VariantBool)] get; }

        bool IsConnected { [return: MarshalAs(UnmanagedType.VariantBool)] get; }

        int GetConnectivity();

        Guid GetConnectionId();

        Guid GetAdapterId();
    }

    [ComImport]
    [Guid("DCB00002-570F-4A9B-8D69-199FDBA5723B")]
    [InterfaceType(ComInterfaceType.InterfaceIsDual)]
    private interface INetwork
    {
        [return: MarshalAs(UnmanagedType.BStr)]
        string GetName();

        void SetName([MarshalAs(UnmanagedType.BStr)] string name);

        [return: MarshalAs(UnmanagedType.BStr)]
        string GetDescription();

        void SetDescription([MarshalAs(UnmanagedType.BStr)] string description);

        Guid GetNetworkId();

        int GetDomainType();

        IEnumNetworkConnections GetNetworkConnections();

        void GetTimeCreatedAndConnected(out uint lowCreated, out uint highCreated, out uint lowConnected, out uint highConnected);

        bool IsConnectedToInternet { [return: MarshalAs(UnmanagedType.VariantBool)] get; }

        bool IsConnected { [return: MarshalAs(UnmanagedType.VariantBool)] get; }

        int GetConnectivity();

        int GetCategory();
    }
}
