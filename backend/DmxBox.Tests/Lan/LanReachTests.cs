using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;

namespace DmxBox.Tests.Lan;

/// <summary>
/// Whether phones and tablets can reach the desk, as Windows tells it: how its firewall decides for the desk
/// program, and what the PC's page is told and can do. A pretend Windows answers: never the real firewall, and
/// never its question to the owner.
/// </summary>
public sealed class LanReachTests
{
    private const string Desk = "C:/Shows/Lunet.exe";   // forward slashes: a path on Linux too, where the tests also run

    private static FirewallView Firewall(params FirewallRule[] rules)
    {
        return Firewall(new FirewallProfile(On: true, BlockAllInbound: false, AllowByDefault: false), rules);
    }

    private static FirewallView Firewall(FirewallProfile profile, params FirewallRule[] rules)
    {
        return new FirewallView(
            new Dictionary<NetworkCategory, FirewallProfile>
            {
                [NetworkCategory.Domain] = profile,
                [NetworkCategory.Private] = profile,
                [NetworkCategory.Public] = profile,
            },
            rules);
    }

    // A rule for incoming connections: profiles 1 domain, 2 private, 4 public; protocol 6 TCP, 17 UDP, 256 any.
    private static FirewallRule Rule(bool allow, int profiles, int protocol = 6, string? ports = "*", string? program = Desk, string? service = null, bool enabled = true)
    {
        return new FirewallRule(enabled, allow, profiles, protocol, ports, program, service);
    }

    [Fact]
    public void TheFirewallDecidesForTheDeskProgramAsWindowsDoes()
    {
        // What Allow in Windows' question leaves: a rule for TCP and one for UDP, here for private networks only.
        FirewallView allowed = Firewall(Rule(true, 2), Rule(true, 2, protocol: 17));
        Assert.Equal("allowed", LanReachCheck.Decide(allowed, NetworkCategory.Private, Desk, 5080));
        Assert.Equal("ask", LanReachCheck.Decide(allowed, NetworkCategory.Public, Desk, 5080));

        // Cancel leaves rules that keep out; one wins over any that lets in.
        Assert.Equal("blocked", LanReachCheck.Decide(Firewall(Rule(true, 6), Rule(false, 2)), NetworkCategory.Private, Desk, 5080));

        // None of these counts: UDP only, a rule switched off, another program, a service's rule, a rule of every
        // program for any port (a part of Windows, held by conditions of its own).
        FirewallView others = Firewall(
            Rule(true, 7, protocol: 17),
            Rule(true, 7, enabled: false),
            Rule(true, 7, program: "C:/Other/Lunet.exe"),
            Rule(true, 7, program: null, ports: "5080", service: "upnphost"),
            Rule(true, 7, program: null));
        Assert.Equal("ask", LanReachCheck.Decide(others, NetworkCategory.Private, Desk, 5080));

        // A rule of every program that names the desk's port, or a range with it; any protocol; the program's
        // path written with a variable and in other letters.
        Assert.Equal("allowed", LanReachCheck.Decide(Firewall(Rule(true, 4, program: null, ports: "80, 5000-5100")), NetworkCategory.Public, Desk, 5080));
        Assert.Equal("ask", LanReachCheck.Decide(Firewall(Rule(true, 4, program: null, ports: "80,RPC")), NetworkCategory.Public, Desk, 5080));
        Assert.Equal("allowed", LanReachCheck.Decide(Firewall(Rule(true, 2, protocol: 256)), NetworkCategory.Private, Desk, 5080));
        Environment.SetEnvironmentVariable("LUNET_REACH_TEST_SHOWS", "C:/Shows");
        Assert.Equal("allowed", LanReachCheck.Decide(Firewall(Rule(true, 2, program: "%LUNET_REACH_TEST_SHOWS%/lunet.EXE")), NetworkCategory.Private, Desk, 5080));

        // The firewall off for the network, keeping everything out, or letting in what no rule names.
        Assert.Equal("off", LanReachCheck.Decide(Firewall(new FirewallProfile(false, false, false), Rule(false, 7)), NetworkCategory.Private, Desk, 5080));
        Assert.Equal("blocked", LanReachCheck.Decide(Firewall(new FirewallProfile(true, true, false), Rule(true, 7)), NetworkCategory.Private, Desk, 5080));
        Assert.Equal("allowed", LanReachCheck.Decide(Firewall(new FirewallProfile(true, false, true)), NetworkCategory.Public, Desk, 5080));
    }

    [Fact]
    public async Task ThePcIsToldHowDevicesReachItAndCanLetThemIn()
    {
        var windows = new PretendWindows { Network = ("Network 4", NetworkCategory.Public) };
        await using TestServer server = await StartAsync(windows, Desk);
        await using HubClient pc = await server.ConnectAsync();

        // The address devices come in at, its adapter and network: public, and nothing told the firewall yet.
        JsonElement reach = await pc.InvokeAsync("GetLanReach");
        Assert.Equal(
            """{"known":true,"adapter":"Pretend 1","address":"10.20.30.40","network":"Network 4","category":"public","firewall":"ask","program":"Lunet.exe","canAllow":true}""",
            reach.GetRawText());
        Assert.Equal("Pretend 1", windows.AskedFor);

        // Allow lets devices in on private networks only: on a public one it says to make it private first, and Windows
        // is not asked
        var publicOne = await Assert.ThrowsAsync<HubCallException>(() => pc.AskAsync("AllowLanInFirewall"));
        Assert.EndsWith(LanReachCheck.PublicRefused, publicOne.Message);
        Assert.Null(windows.Allowed);

        // On a private one Windows asks the owner, who says yes: the page's port (TCP), and Art-Net's and OSC's (UDP)
        windows.Network = ("Network 4", NetworkCategory.Private);
        windows.Rules = [Rule(true, 2), Rule(true, 2, protocol: 17)];
        JsonElement after = await pc.AskAsync("AllowLanInFirewall");
        (string program, int pagePort, int[] udpPorts) = windows.Allowed!.Value;
        Assert.Equal(Desk, program);
        Assert.True(pagePort > 0);
        Assert.Equal(2, udpPorts.Length);
        Assert.Contains(OscSetup.DefaultPort, udpPorts);
        Assert.Equal("allowed", after.GetProperty("firewall").GetString());

        // Take back: the rules go again, when the owner says yes
        windows.Rules = [];
        JsonElement back = await pc.AskAsync("TakeBackFromFirewall");
        Assert.Equal(Desk, windows.TakenBack);
        Assert.Equal("ask", back.GetProperty("firewall").GetString());

        // The owner says no: nothing changed, and the page is told so.
        windows.Answer = false;
        var no = await Assert.ThrowsAsync<HubCallException>(() => pc.AskAsync("AllowLanInFirewall"));
        Assert.Contains("Windows asked, and the answer was no: nothing changed.", no.Message);

        // Windows' settings of that network open on the PC.
        await pc.InvokeAsync("OpenNetworkSettings");
        Assert.Equal("Pretend 1", windows.Opened);
    }

    [Fact]
    public void AllowRunsItsCommandsAsArgumentsForThePagesPortAndPrivateNetworksOnly()
    {
        if (OperatingSystem.IsWindows())
            AssertAllowCommandLine();   // Windows' own
    }

    [System.Runtime.Versioning.SupportedOSPlatform("windows")]
    private static void AssertAllowCommandLine()
    {
        string line = WindowsLanProbe.AllowCommandLine(@"C:\Shows\A & B\Lunet.exe", 5080, [8000, 6454, 8000]);
        Assert.StartsWith("/d /s /c \"\"", line);
        Assert.Contains("""delete rule name=all dir=in program="C:\Shows\A & B\Lunet.exe" & """, line);
        Assert.Contains("profile=private,domain protocol=tcp localport=5080", line);
        Assert.Contains("profile=private,domain protocol=udp localport=6454,8000", line);
        Assert.DoesNotContain("public", line);
        Assert.Contains("netsh.exe\" advfirewall", line);   // by its path, not found on the PATH

        // a path cmd would read otherwise is refused, not run
        Assert.Throws<DeskException>(() => WindowsLanProbe.AllowCommandLine(@"C:\%TEMP%\Lunet.exe", 5080, [6454]));
        Assert.Throws<DeskException>(() => WindowsLanProbe.AllowCommandLine("C:\\x\"y\\Lunet.exe", 5080, [6454]));
    }

    [Fact]
    public async Task OffWindowsOrForDotnetNothingIsAskedAndAPhoneIsRefused()
    {
        // dotnet.exe runs other programs too: the desk does not ask to let it in.
        await using (TestServer dotnet = await StartAsync(new PretendWindows { Network = ("Network 4", NetworkCategory.Private) }, "C:/Program Files/dotnet/dotnet.exe"))
        {
            await using HubClient pc = await dotnet.ConnectAsync();
            Assert.False((await pc.InvokeAsync("GetLanReach")).GetProperty("canAllow").GetBoolean());
            var refused = await Assert.ThrowsAsync<HubCallException>(() => pc.AskAsync("AllowLanInFirewall"));
            Assert.Contains("cannot ask Windows to let devices in to dotnet.exe", refused.Message);
        }

        // Off Windows nothing is known.
        await using TestServer linux = await StartAsync(new PretendWindows { Works = false }, "/opt/lunet/Lunet");
        await using HubClient ui = await linux.ConnectAsync();
        Assert.Equal(
            """{"known":false,"adapter":null,"address":null,"network":null,"category":null,"firewall":null,"program":"Lunet","canAllow":false}""",
            (await ui.InvokeAsync("GetLanReach")).GetRawText());

        // A phone is not told, and cannot let anything in.
        linux.Lan.Switch(true);
        linux.Pc.LoopbackIsAnotherDevice = true;
        var cookies = new CookieContainer();
        using HttpClient browser = linux.CreateBrowser(cookies);
        using HttpResponseMessage welcome = await browser.PostAsync(
            "/lan/login",
            new FormUrlEncodedContent(new Dictionary<string, string> { ["password"] = linux.Lan.Password, ["back"] = "/" }));
        await using HubClient phone = await linux.ConnectAsync(cookies);
        var asked = await Assert.ThrowsAsync<HubCallException>(() => phone.InvokeAsync("GetLanReach"));
        Assert.Contains("Only the PC can be asked about its network.", asked.Message);
        var allow = await Assert.ThrowsAsync<HubCallException>(() => phone.AskAsync("AllowLanInFirewall"));
        Assert.Contains("Only the PC can let devices in.", allow.Message);
    }

    private static Task<TestServer> StartAsync(PretendWindows windows, string program)
    {
        return TestServer.StartWithAsync(builder =>
        {
            builder.Services.AddSingleton<ILanProbe>(windows);
            builder.Services.AddSingleton(provider => new LanReachCheck(
                provider.GetRequiredService<ThisPc>(),
                provider.GetRequiredService<LanAccess>(),
                windows,
                program,
                () => [ArtNetSender.DefaultPort, provider.GetRequiredService<OscControl>().Port]));
        });
    }

    // Windows as the test wants it: one network for every adapter, a firewall with the test's rules, and the
    // owner's answer to its question.
    private sealed class PretendWindows : ILanProbe
    {
        public bool Works { get; init; } = true;

        public (string Name, NetworkCategory Category)? Network { get; set; }

        public FirewallRule[] Rules { get; set; } = [];

        public bool Answer { get; set; } = true;

        public string? AskedFor { get; private set; }

        public (string Program, int PagePort, int[] UdpPorts)? Allowed { get; private set; }

        public string? TakenBack { get; private set; }

        public string? Opened { get; private set; }

        public (string Name, NetworkCategory Category)? NetworkOf(string adapter)
        {
            AskedFor = adapter;
            return Network;
        }

        public FirewallView? Firewall()
        {
            return LanReachTests.Firewall(Rules);
        }

        public bool Allow(string program, int pagePort, IReadOnlyList<int> udpPorts)
        {
            Allowed = (program, pagePort, [.. udpPorts]);
            return Answer;
        }

        public bool TakeBack(string program)
        {
            TakenBack = program;
            return Answer;
        }

        public void OpenNetworkSettings(string adapter)
        {
            Opened = adapter;
        }
    }
}
