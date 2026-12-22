using System.Net;
using System.Text;
using DmxBox.Server;
using DmxBox.Server.Library;
using DmxBox.Server.Stage;

namespace DmxBox.Tests.Library;

/// <summary>
/// The lists of lights Lunet carries in itself, and Look for newer lists: the repositories of both libraries
/// asked how they stand (a pretend GitHub here), only the files that changed read again, the newer lists kept
/// beside the LAN password and used from then on, also by a desk that starts again.
/// </summary>
public sealed class FixtureLibraryTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("lunet-lights-");

    public void Dispose()
    {
        _folder.Delete(recursive: true);
    }

    private string Downloaded => Path.Combine(_folder.FullName, FixtureLibrary.DownloadedName);

    [Fact]
    public void EveryLightLunetCarriesIsAKindOfLightThePlanTakes()
    {
        var library = new FixtureLibrary(Downloaded);

        LightsInfo info = library.Info;
        Assert.False(info.Downloaded);
        Assert.True(info.Ofl > 500, $"{info.Ofl} lights of the Open Fixture Library");
        Assert.True(info.Qlc > 1500, $"{info.Qlc} lights of QLC+");
        Assert.Equal(info.Ofl + info.Qlc + library.Index.Count(entry => entry.Library == LibraryLight.Jahoda), library.Index.Length);   // and Jahoda's

        int modes = 0;
        foreach (LibraryEntry entry in library.Index)
        {
            LibraryLight light = library.Find(entry.Source) ?? throw new InvalidOperationException($"{entry.Source} is listed but not found");
            Assert.Equal(entry.Modes.Select(mode => (mode.Name, mode.Channels)), light.Modes.Select(mode => (mode.Name, mode.Channels.Length)));
            foreach (LibraryMode mode in light.Modes)
            {
                // the plan keeps a kind of light up to a universe of channels: a mode beyond that is not offered (see the page)
                if (mode.Channels.Length > StageLight.MaxChannels)
                    continue;
                new FixtureType(1, light.Maker, light.Model, mode.Name, light.Source, mode.Channels).Checked($"{light.Source}, mode {mode.Name}");
                modes++;
            }
        }

        Assert.True(modes > 4000, $"{modes} modes");
        Assert.Equal("Inno Pocket Spot", library.Find("american-dj/inno-pocket-spot")?.Model);
        Assert.Null(library.Find("../secret"));
    }

    [Fact]
    public async Task NewerListsReadOnlyTheFilesThatChangedAndAreKeptAndUsedAfterAStartToo()
    {
        var github = new PretendLibraries();
        var library = new FixtureLibrary(Downloaded, () => Carried(github.Lists("old-ofl", "old-qlc", ("maker/spot", "sha-spot"), ("Maker/Bar.qxf", "sha-bar"))));
        Assert.Equal(1, library.Info.Ofl);

        // the Open Fixture Library has a new light and a changed one; QLC+ is as it was
        github.OflCommit = "new-ofl";
        github.OflFiles["maker/spot.json"] = ("sha-spot-2", Spot("Spot 2"));
        github.OflFiles["maker/wash.json"] = ("sha-wash", Spot("Wash"));
        github.QlcFiles["Maker/Bar.qxf"] = ("sha-bar", Bar);
        var update = new LightsUpdate(new HttpClient(github), api: "https://api.test", raw: "https://raw.test");
        List<LightsStep> steps = [];
        await foreach (LightsStep step in library.UpdateAsync(update, CancellationToken.None))
            steps.Add(step);

        Assert.Equal((2, 2), (steps[^2].Done, steps[^2].Total)); // the two files of the Open Fixture Library, not the one of QLC+
        Assert.Equal("2 lights are new or changed.", steps[^1].Said);
        Assert.True(steps[^1].Info!.Downloaded);
        Assert.Equal(["maker/spot.json", "maker/wash.json"], github.RawAsked.Where(path => path.EndsWith(".json") && !path.EndsWith("manufacturers.json")).Order());
        Assert.Equal("Spot 2", library.Find("maker/spot")?.Model);
        Assert.Equal("Wash", library.Find("maker/wash")?.Model);
        Assert.Equal("Bar", library.Find("qlcplus:Maker/Bar.qxf")?.Model); // taken over as it was
        Assert.Equal("The Maker", library.Find("maker/wash")?.Maker);      // as manufacturers.json names the maker

        // a desk that starts again uses the newer lists it kept
        var again = new FixtureLibrary(Downloaded, () => Carried(github.Lists("old-ofl", "old-qlc", ("maker/spot", "sha-spot"))));
        Assert.Equal("Wash", again.Find("maker/wash")?.Model);
        Assert.True(again.Info.Downloaded);

        // nothing changed since: GitHub is asked how both stand, no file is read
        github.RawAsked.Clear();
        steps.Clear();
        await foreach (LightsStep step in library.UpdateAsync(update, CancellationToken.None))
            steps.Add(step);
        Assert.Equal("The lists are the newest the libraries have.", steps.Single().Said);
        Assert.Empty(github.RawAsked);
    }

    [Fact]
    public async Task GitHubThatAsksToWaitOrMissesFilesLeavesTheListsAsTheyWere()
    {
        var github = new PretendLibraries { Status = HttpStatusCode.Forbidden };
        var library = new FixtureLibrary(Downloaded, () => Carried(github.Lists("old-ofl", "old-qlc", ("maker/spot", "sha-spot"), ("Maker/Bar.qxf", "sha-bar"))));
        var update = new LightsUpdate(new HttpClient(github), api: "https://api.test", raw: "https://raw.test");

        DeskException wait = await Assert.ThrowsAsync<DeskException>(async () =>
        {
            await foreach (LightsStep _ in library.UpdateAsync(update, CancellationToken.None))
            {
            }
        });
        Assert.Equal("GitHub asks to wait: try again in an hour.", wait.Message);

        // a file GitHub does not give: the lists would miss a light, so they stay as they were
        github.Status = HttpStatusCode.OK;
        github.OflCommit = "new-ofl";
        github.OflFiles["maker/spot.json"] = ("sha-spot-2", Spot("Spot 2"));
        github.Missing.Add("maker/spot.json");
        DeskException missing = await Assert.ThrowsAsync<DeskException>(async () =>
        {
            await foreach (LightsStep _ in library.UpdateAsync(update, CancellationToken.None))
            {
            }
        });
        Assert.Equal("GitHub did not give 1 of the 1 files of lights: the lists stay as they were. Try again later.", missing.Message);
        Assert.Equal("Spot", library.Find("maker/spot")?.Model);
        Assert.False(File.Exists(Downloaded));
    }

    [Fact]
    public async Task NewerListsThatLostManyLightsAreRefusedAndBuiltInListsTakesTheListsBack()
    {
        // Lunet carries ten lights of the Open Fixture Library; its repository now shows one (a change of its form)
        var github = new PretendLibraries { OflCommit = "new-ofl" };
        (string Source, string Sha)[] ten = [.. Enumerable.Range(1, 10).Select(number => ($"maker/spot{number}", $"sha-{number}")), ("Maker/Bar.qxf", "sha-bar")];
        var library = new FixtureLibrary(Downloaded, () => Carried(github.Lists("old-ofl", "old-qlc", ten)));
        var update = new LightsUpdate(new HttpClient(github), api: "https://api.test", raw: "https://raw.test");
        DeskException lost = await Assert.ThrowsAsync<DeskException>(async () =>
        {
            await foreach (LightsStep _ in library.UpdateAsync(update, CancellationToken.None))
            {
            }
        });
        Assert.Equal("The newer lists have only 1 of the 10 lights of the Open Fixture Library: they are not taken. A newer Lunet may read them.", lost.Message);
        Assert.False(File.Exists(Downloaded));
        Assert.Equal(10, library.Info.Ofl);

        // newer lists that are fine are taken; Built-in lists goes back to those Lunet carries
        var fine = new FixtureLibrary(Downloaded, () => Carried(github.Lists("old-ofl", "old-qlc", ("maker/spot", "sha-spot"), ("Maker/Bar.qxf", "sha-bar"))));
        github.OflFiles["maker/wash.json"] = ("sha-wash", Spot("Wash"));
        await foreach (LightsStep _ in fine.UpdateAsync(update, CancellationToken.None))
        {
        }

        Assert.True(fine.Info.Downloaded);
        Assert.Equal("Wash", fine.Find("maker/wash")?.Model);
        Assert.True(fine.UseBuiltIn());
        Assert.False(fine.Info.Downloaded);
        Assert.Null(fine.Find("maker/wash"));
        Assert.False(File.Exists(Downloaded));
        Assert.False(fine.UseBuiltIn());   // they are in use already
    }

    // ---------------------------------------------------------------- the pretend libraries

    private static string Spot(string name) => $$"""
        { "name": "{{name}}", "availableChannels": { "Dimmer": { "capability": { "type": "Intensity" } } }, "modes": [{ "name": "1-channel", "channels": ["Dimmer"] }] }
        """;

    private const string Bar = """
        <FixtureDefinition><Manufacturer>Maker</Manufacturer><Model>Bar</Model>
         <Channel Name="Red" Preset="IntensityRed"/><Mode Name="1 Channel"><Channel Number="0">Red</Channel></Mode></FixtureDefinition>
        """;

    // A file of lists as Lunet carries them, of lights whose files had these names in git.
    private static Stream Carried(LightsFile file)
    {
        var stream = new MemoryStream();
        FixtureLibrary.Write(file, stream);
        stream.Position = 0;
        return stream;
    }

    // GitHub as the update asks it: how each repository stands, its files with their names in git, and the files themselves.
    private sealed class PretendLibraries : HttpMessageHandler
    {
        public string OflCommit { get; set; } = "old-ofl";

        public string QlcCommit { get; set; } = "old-qlc";

        public HttpStatusCode Status { get; set; } = HttpStatusCode.OK;

        public Dictionary<string, (string Sha, string Text)> OflFiles { get; } = new() { ["maker/spot.json"] = ("sha-spot", Spot("Spot")) };

        public Dictionary<string, (string Sha, string Text)> QlcFiles { get; } = new() { ["Maker/Bar.qxf"] = ("sha-bar", Bar) };

        public HashSet<string> Missing { get; } = [];

        public List<string> RawAsked { get; } = [];

        // The lists as they would have been made from the repositories at these commits.
        public LightsFile Lists(string ofl, string qlc, params (string Source, string Sha)[] lights)
        {
            LibraryLight[] made = lights.Select(light => light.Source.EndsWith(".qxf")
                ? QlcReader.Read(Bar, LibraryLight.QlcPrefix + light.Source) with { Sha = light.Sha }
                : Read(Spot("Spot"), light.Source) with { Sha = light.Sha }).ToArray();
            return new LightsFile(LightsFile.ThisFormat, LightsFile.ThisVersion, 1, new() { ["ofl"] = ofl, ["qlcplus"] = qlc }, made);
        }

        private static LibraryLight Read(string json, string source)
        {
            using var document = System.Text.Json.JsonDocument.Parse(json);
            return OflReader.Read(document.RootElement, source, "Maker");
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            string url = request.RequestUri!.ToString();
            if (Status != HttpStatusCode.OK)
                return Task.FromResult(new HttpResponseMessage(Status));
            string? text = url switch
            {
                "https://api.test/repos/OpenLightingProject/open-fixture-library/commits/HEAD" => $$"""{ "sha": "{{OflCommit}}" }""",
                "https://api.test/repos/mcallegari/qlcplus/commits/HEAD" => $$"""{ "sha": "{{QlcCommit}}" }""",
                _ when url.StartsWith("https://api.test/repos/OpenLightingProject/open-fixture-library/git/trees/", StringComparison.Ordinal) => Tree(OflFiles),
                _ when url.StartsWith("https://api.test/repos/mcallegari/qlcplus/git/trees/", StringComparison.Ordinal) => Tree(QlcFiles),
                _ => null,
            };
            if (text is null && url.StartsWith("https://raw.test/", StringComparison.Ordinal))
            {
                string path = url.EndsWith("manufacturers.json") ? "manufacturers.json" : url.Split("/fixtures/")[1];
                RawAsked.Add(Uri.UnescapeDataString(path));
                text = path == "manufacturers.json" ? """{ "maker": { "name": "The Maker" } }"""
                    : Missing.Contains(path) ? null
                    : OflFiles.TryGetValue(path, out var ofl) ? ofl.Text
                    : QlcFiles.TryGetValue(Uri.UnescapeDataString(path), out var qlc) ? qlc.Text
                    : null;
            }

            return Task.FromResult(text is null
                ? new HttpResponseMessage(HttpStatusCode.NotFound)
                : new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(text, Encoding.UTF8, "application/json") });
        }

        private static string Tree(Dictionary<string, (string Sha, string Text)> files)
        {
            string entries = string.Join(",", files.Select(file => $$"""{ "path": "{{file.Key}}", "type": "blob", "sha": "{{file.Value.Sha}}" }"""));
            return $$"""{ "tree": [{{entries}}, { "path": "maker", "type": "tree", "sha": "t" }], "truncated": false }""";
        }
    }
}
