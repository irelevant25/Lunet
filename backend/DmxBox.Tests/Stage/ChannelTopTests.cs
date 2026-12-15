using DmxBox.Server.Library;
using DmxBox.Tests.Effects;

namespace DmxBox.Tests.Stage;

/// <summary>
/// A channel that gives light only up to a value of its own (<see cref="FixtureChannel.Top"/>), like the dimmer of
/// the Stairville novaLED xBrick RGBW in Jahoda, Lunet's own list of lights: its whole way is spread over 0 to that
/// value as the last step of what goes out, after the limit, the master and blackout; Jahoda carries the light; the
/// plan checks the value; the project file holds it (version 22 only with it).
/// </summary>
public sealed class ChannelTopTests
{
    private const string XBrick = "jahoda:stairville/novaled-xbrick-rgbw";

    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public ChannelTopTests()
    {
        _desk = new Desk(_time);
    }

    // The lists with Jahoda alone: none of the two libraries, which a test does not need.
    private static FixtureLibrary Jahoda() =>
        new(Path.Combine(Path.GetTempPath(), "lunet-no-newer-lights.json.gz"), carried: () => null);

    // The xBrick of Jahoda as the Patch view puts it into the plan: its 6-channel mode at 20.
    private static StagePlan XBrickAt20(int limit = StageLight.NoLimit)
    {
        LibraryLight xbrick = Jahoda().Find(XBrick)!;
        LibraryMode mode = xbrick.Modes[0];
        var type = new FixtureType(1, xbrick.Maker, xbrick.Model, mode.Name, xbrick.Source, mode.Channels);
        string letters = string.Concat(mode.Channels.Select(channel => channel.Code));
        var light = new StageLight(1, "xBrick", 20, letters, null, 4, 2, 0) { Type = 1, Limit = limit };
        return new StagePlan(16, 10, [light]) { Types = [type] };
    }

    private int[] Output(int from, int count) => [.. _desk.GetOutput().Skip(from - 1).Take(count).Select(level => (int)level)];

    [Fact]
    public void ADimmerThatGivesLightUpToAValueIsSpreadOverItAfterTheLimitTheMasterAndBlackout()
    {
        _desk.SetStage(XBrickAt20());
        _desk.SetChannel(20, 255);
        _desk.SetChannel(21, 255);
        Assert.Equal([136, 255], Output(20, 2));   // full: the end of its brightness, never its programs; red its whole way
        _desk.SetChannel(20, 128);
        Assert.Equal(68, Output(20, 1)[0]);   // half way: half of it

        _desk.SetChannel(20, 255);
        _desk.SetMaster(128);
        Assert.Equal(68, Output(20, 1)[0]);   // the master first (128), then spread (68)
        _desk.SetMaster(255);
        _desk.SetBlackout(true);
        Assert.Equal(0, Output(20, 1)[0]);
        _desk.SetBlackout(false);

        // a limit of the light stops the dimmer first (at 128 for 50 %), and that is spread too
        _desk.SetStage(XBrickAt20(limit: 50));
        Assert.Equal(68, Output(20, 1)[0]);
    }

    [Fact]
    public void JahodaCarriesTheXBrickAsAKindOfLightThePlanTakesAndThePlanChecksTheTop()
    {
        FixtureLibrary library = Jahoda();
        LibraryEntry entry = Assert.Single(library.Index, each => each.Source == XBrick);
        Assert.Equal((LibraryLight.Jahoda, "Stairville", "novaLED xBrick RGBW"), (entry.Library, entry.Maker, entry.Model));
        Assert.Equal([("6-channel", 6)], entry.Modes.Select(mode => (mode.Name, mode.Channels)));

        LibraryMode mode = library.Find(XBrick)!.Modes[0];
        Assert.Equal("DRGBWS", string.Concat(mode.Channels.Select(channel => channel.Code)));
        Assert.Equal(136, mode.Channels[0].Top);
        Assert.Equal("Brightness", mode.Channels[0].Ranges[0].Label);

        // every light of Jahoda is a kind of light the plan takes, as those of the libraries are
        foreach (LibraryEntry each in library.Index.Where(each => each.Library == LibraryLight.Jahoda))
        {
            LibraryLight light = library.Find(each.Source)!;
            Assert.StartsWith(LibraryLight.JahodaPrefix, light.Source);
            foreach (LibraryMode kind in light.Modes)
                new FixtureType(1, light.Maker, light.Model, kind.Name, light.Source, kind.Channels).Checked($"{light.Source}, mode {kind.Name}");
        }

        // a top lies within 1 to 254: at 255 the channel would use its whole way anyway
        FixtureChannel[] wrong = [new FixtureChannel("Dimmer", "D") { Top = 255 }];
        Assert.Contains(
            "gives light up to 255; that must lie within 1 to 254.",
            Assert.Throws<DeskException>(() => new FixtureType(1, "Maker", "Light", "1-channel", "maker/light", wrong).Checked("kind 1")).Message);
    }

    [Fact]
    public void TheProjectFileHoldsTheTopAsVersion22()
    {
        ProjectContent project = _desk.GetProject().Content with { Stage = XBrickAt20().Checked() };

        string text = ProjectFormat.WriteText(project);
        Assert.Contains("\"version\": 22", text);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(text, "\"top\": 136"));
        Assert.Equal(136, ProjectFormat.ReadText(text).Stage!.Types[0].Channels[0].Top);

        // without such a channel the file says the version it said before
        string without = ProjectFormat.WriteText(project with { Stage = EffectRuleTests.Plan(EffectRuleTests.Head()).Checked() });
        Assert.DoesNotContain("\"version\": 22", without);
        Assert.DoesNotContain("\"top\"", without);
    }
}
