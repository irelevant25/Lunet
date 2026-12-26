using System.Net;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Primitives;

namespace DmxBox.Tests.Lan;

/// <summary>
/// The addresses the pages' server listens on: this PC's own always, the network only while LAN is lit and only where
/// the setting "Urls" lets it in; Kestrel hears of every change. Listening on the network from the start made Windows ask
/// its firewall question at the first start (the review's S15).
/// </summary>
public sealed class PageEndpointsTests
{
    private static readonly IPAddress[] Network = [IPAddress.Parse("192.0.2.10"), IPAddress.Parse("198.51.100.5")];

    [Fact]
    public void ThisPcIsListenedAtAlwaysAndTheNetworkOnlyWhileLanIsLit()
    {
        var endpoints = new PageEndpoints("http://*:5080");
        Assert.True(endpoints.OpensToNetwork);
        Assert.Equal(["http://localhost:5080"], endpoints.Urls);

        int reloads = 0;
        using IDisposable watch = ChangeToken.OnChange(endpoints.GetReloadToken, () => reloads++);
        endpoints.ListenAt(Network);
        Assert.Equal(["http://192.0.2.10:5080", "http://198.51.100.5:5080", "http://localhost:5080"], endpoints.Urls);
        endpoints.ListenAt(Network);   // the same addresses: nothing to bind again
        endpoints.ListenAt([]);
        Assert.Equal(["http://localhost:5080"], endpoints.Urls);
        Assert.Equal(2, reloads);
    }

    [Fact]
    public void ASettingOfThisPcOnlyNeverOpensTheNetworkAndOneAddressOpensOnlyThat()
    {
        // "http://localhost:5080" in the settings keeps the desk on this PC for good, LAN or not
        var local = new PageEndpoints("http://localhost:5080");
        Assert.False(local.OpensToNetwork);
        local.ListenAt(Network);
        Assert.Equal(["http://localhost:5080"], local.Urls);
        Assert.Equal(["http://127.0.0.1:0"], new PageEndpoints("http://127.0.0.1:0").Urls);

        // one address of the network named: this PC's own always, that one while LAN is lit
        var named = new PageEndpoints("http://192.0.2.10:5080");
        Assert.Equal(["http://localhost:5080"], named.Urls);
        named.ListenAt([Network[0]]);
        Assert.Equal(["http://192.0.2.10:5080", "http://localhost:5080"], named.Urls);
    }

    [Theory]
    [InlineData("--Urls=http://*:5081|--Box:Host=127.0.0.250", "--Box:Host=127.0.0.250", "http://*:5081")]
    [InlineData("--urls|http://127.0.0.1:0|--Guard:On=true", "--Guard:On=true", "http://127.0.0.1:0")]
    [InlineData("--Lan:OnAtStart=true", "--Lan:OnAtStart=true", null)]
    public void TheAddressesComeOutOfTheCommandLineBeforeTheHostIsMade(string line, string rest, string? urls)
    {
        // the host kept a copy of them from its start, and Kestrel said at every start that it binds others
        (string[] args, string? taken) = DmxBox.Server.Program.TakeUrls(line.Split('|'));
        Assert.Equal(rest.Split('|'), args);
        Assert.Equal(urls, taken);
    }

    [Fact]
    public void TheSettingOfTheSourceThatCountsMostWinsWhateverItsName()
    {
        // the "Listen" of the settings file the program brings, and an "urls" set over it (an environment variable)
        IConfigurationRoot over = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Listen"] = "http://*:5080" })
            .AddInMemoryCollection(new Dictionary<string, string?> { ["urls"] = "http://localhost:5080" })
            .Build();
        Assert.Equal("http://localhost:5080", DmxBox.Server.Program.ListenSetting(over, NoVariables));

        IConfigurationRoot under = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["urls"] = "http://localhost:5080" })
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Listen"] = "http://*:5080" })
            .Build();
        Assert.Equal("http://*:5080", DmxBox.Server.Program.ListenSetting(under, NoVariables));
        Assert.Null(DmxBox.Server.Program.ListenSetting(new ConfigurationBuilder().Build(), NoVariables));

        // ASPNETCORE_URLS is read before the settings file the program brings, and still counts over its "Listen"
        Assert.Equal("http://localhost:5080", DmxBox.Server.Program.ListenSetting(under, name => name == "ASPNETCORE_URLS" ? "http://localhost:5080" : null));
    }

    private static string? NoVariables(string name) => null;

    [Fact]
    public void APortThatAnotherProgramHasAtThisPcIsSeenBeforeTheDeskStarts()
    {
        // Lunet.exe asks, or its boxes and outputs start beside those of the desk that has the port. The desk listens at this
        // PC's own address only while LAN is off, where Windows calls the port free on "every address".
        foreach (IPAddress address in new[] { IPAddress.Loopback, IPAddress.Any })
        {
            var other = new System.Net.Sockets.TcpListener(address, 0);
            other.Start();
            int port = ((IPEndPoint)other.LocalEndpoint).Port;
            Assert.Equal($"http://localhost:{port}", new PageEndpoints($"http://*:{port}").Taken());
            Assert.Equal($"http://127.0.0.1:{port}", new PageEndpoints($"http://127.0.0.1:{port}").Taken());
            other.Stop();
            Assert.Null(new PageEndpoints($"http://*:{port}").Taken());
        }
    }
}
