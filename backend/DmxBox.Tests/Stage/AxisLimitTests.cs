using DmxBox.Tests.Effects;

namespace DmxBox.Tests.Stage;

/// <summary>
/// Pan and tilt limits of a light: whatever moves a head (a channel fader, a movement effect), its pan and its tilt
/// stay between the limits of the light, to the 16 bits of its fine channels; the check of the limits, and the
/// project file (version 21 only with them).
/// </summary>
public sealed class AxisLimitTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public AxisLimitTests()
    {
        _desk = new Desk(_time);
    }

    [Fact]
    public void APanOrATiltStaysBetweenTheLimitsOfItsLightWhateverMovesIt()
    {
        // a head of letters at 31-33 (pan, tilt, dimmer; 8 bits): tilt 10 to 60 %, pan to 50 %
        StageLight head = EffectRuleTests.Head() with { TiltLow = 10, TiltHigh = 60, PanHigh = 50 };
        _desk.SetStage(EffectRuleTests.Plan(head));
        Assert.Equal([0, 26, 0], _desk.GetOutput()[30..33]);   // the tilt at least 10 %: level 26

        _desk.SetChannel(31, 255);
        _desk.SetChannel(32, 255);
        _desk.SetChannel(33, 200);
        Assert.Equal([127, 153, 200], _desk.GetOutput()[30..33]);   // at most 50 % and 60 %; the dimmer as it is

        // a circle of the full range around the middle: never past the limits
        _desk.SetChannel(31, 64);
        _desk.SetChannel(32, 128);
        _desk.SetEffect(new Effect(1, "Circle", Effect.MovementKind, "circle") { Lights = [3], Speed = 60, CenterPan = 50, CenterTilt = 50 });
        _desk.SetEffectControl(1, "go", 1);
        var pans = new List<int>();
        var tilts = new List<int>();
        for (int step = 0; step < 40; step++)
        {
            _time.Pass(0.025);
            byte[] output = _desk.GetOutput();
            pans.Add(output[30]);
            tilts.Add(output[31]);
        }

        Assert.InRange(pans.Max(), 0, 127);
        Assert.InRange(tilts.Min(), 26, 153);
        Assert.InRange(tilts.Max(), 26, 153);
        Assert.Equal(153, tilts.Max());   // the circle reaches the limit and stays there for a while
    }

    [Fact]
    public void AHeadWithFineChannelsIsHeldToSixteenBits()
    {
        // a spot of the library at 61-67: pan and its fine part, tilt and its fine part
        StageLight spot = EffectRuleTests.Spot() with { PanLow = 25, PanHigh = 75 };
        _desk.SetStage(EffectRuleTests.Plan(spot));
        _desk.SetChannel(61, 255);
        _desk.SetChannel(62, 255);
        byte[] output = _desk.GetOutput();
        Assert.Equal(49151, (output[60] << 8) | output[61]);   // 75 % of 65535
        _desk.SetChannel(61, 10);
        _desk.SetChannel(62, 0);
        output = _desk.GetOutput();
        Assert.Equal(16384, (output[60] << 8) | output[61]);   // 25 %
        Assert.Equal(0, output[62]);   // the tilt has no limit
    }

    [Theory]
    [InlineData(-1, 100, 0, 100, "pan held between 0 and 100 per cent, the lower limit first, not -1 to 100")]
    [InlineData(0, 101, 0, 100, "pan held between 0 and 100 per cent, the lower limit first, not 0 to 101")]
    [InlineData(0, 100, 70, 60, "tilt held between 0 and 100 per cent, the lower limit first, not 70 to 60")]
    public void LimitsOutOfTheirRangeAreRefused(int panLow, int panHigh, int tiltLow, int tiltHigh, string message)
    {
        StageLight head = EffectRuleTests.Head() with { PanLow = panLow, PanHigh = panHigh, TiltLow = tiltLow, TiltHigh = tiltHigh };
        Assert.Contains(message, Assert.Throws<DeskException>(() => EffectRuleTests.Plan(head).Checked()).Message);
    }

    [Fact]
    public void TheProjectFileHoldsTheLimitsAsVersion21()
    {
        StageLight head = EffectRuleTests.Head() with { TiltLow = 10, TiltHigh = 60 };
        ProjectContent project = _desk.GetProject().Content with { Stage = EffectRuleTests.Plan(head, EffectRuleTests.Par()).Checked() };

        string text = ProjectFormat.WriteText(project);
        Assert.Contains("\"version\": 21", text);
        Assert.Contains("\"tiltLow\": 10", text);
        Assert.Contains("\"tiltHigh\": 60", text);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(text, "\"panHigh\""));   // the PAR has none

        StageLight read = ProjectFormat.ReadText(text).Stage!.Lights[0];
        Assert.Equal((0, 100, 10, 60), (read.PanLow, read.PanHigh, read.TiltLow, read.TiltHigh));

        // without limits the file says the version it said before
        string without = ProjectFormat.WriteText(project with { Stage = EffectRuleTests.Plan(EffectRuleTests.Head()).Checked() });
        Assert.DoesNotContain("\"version\": 21", without);
        Assert.DoesNotContain("tiltLow", without);
    }
}
