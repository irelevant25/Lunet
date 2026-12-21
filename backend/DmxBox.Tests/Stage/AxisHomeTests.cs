using DmxBox.Tests.Effects;

namespace DmxBox.Tests.Stage;

/// <summary>
/// The home of a moving head: while nothing gives its pan or its tilt anything (its faders at zero, no memory holding
/// it), it rests there, to the 16 bits of its fine channels; a fader or a memory that gives the axis something takes
/// it, a movement around where the head points goes around the home, and its limits still hold it. The check of the
/// home, and the project file (version 24 only with one).
/// </summary>
public sealed class AxisHomeTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public AxisHomeTests()
    {
        _desk = new Desk(_time);
    }

    [Fact]
    public void AHeadRestsAtItsHomeWhileNothingGivesItsPanOrTiltAnything()
    {
        // a head of letters at 31-33 (pan, tilt, dimmer; 8 bits) at home in the middle of its pan, a quarter of its tilt
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head() with { HomePan = 50, HomeTilt = 25 }));
        Assert.Equal([128, 64, 0], _desk.GetOutput()[30..33]);

        // a fader that gives the pan something takes it; the tilt stays at home, and comes back when the pan's fader does
        _desk.SetChannel(31, 200);
        Assert.Equal([200, 64, 0], _desk.GetOutput()[30..33]);
        _desk.SetChannel(31, 0);
        Assert.Equal([128, 64, 0], _desk.GetOutput()[30..33]);

        // a memory that holds the pan gives it; one that gives the tilt nothing leaves it at home
        _desk.SetChannel(31, 10);
        _desk.SaveMemory(1);
        _desk.SetChannel(31, 0);
        _desk.SetMemoryLevel(1, 255);
        Assert.Equal([10, 64, 0], _desk.GetOutput()[30..33]);
    }

    [Fact]
    public void ACueWithAnUpTimeTakesAHeadFromItsHomeAndAWayToZeroEndsThere()
    {
        // 0 is the head's home. A cue that took the pan from 0 to 200 in its time set off from the edge, so the head
        // first swung the wrong way; one that took it back to 0 glided to the edge and jumped home on its last frame.
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head() with { HomePan = 50, HomeTilt = 25 }));
        _desk.AddStackStep(new Step(Step.Channel, 31, 200, Up: 2, Wait: 0, Down: 2));
        _desk.AddStackStep(new Step(Step.Channel, 32, 255, Up: 0, Wait: 0, Down: 0));
        _desk.SetStackLive(true);
        _desk.StackPlay();
        _time.Pass(0.02);
        _desk.Tick();
        Assert.InRange(_desk.GetOutput()[30], 128, 131);   // from its home, not from the edge
        _time.Pass(1);
        _desk.Tick();
        Assert.InRange(_desk.GetOutput()[30], 162, 166);   // half way from 128 to 200
        _time.Pass(1.1);
        _desk.Tick();
        Assert.Equal(200, _desk.GetOutput()[30]);

        _desk.StackPlay();   // the next cue takes the pan down to 0 in 2 s: home, by the way home
        _time.Pass(1);
        _desk.Tick();
        Assert.InRange(_desk.GetOutput()[30], 162, 166);
        _time.Pass(1.1);
        _desk.Tick();
        Assert.Equal(0, _desk.GetState().Channels[30]);    // the fader stands at 0
        Assert.Equal(128, _desk.GetOutput()[30]);          // and the head at its home
    }

    [Fact]
    public void AHeadWithFineChannelsRestsToSixteenBitsAndAMovementGoesAroundItsHome()
    {
        // a spot of the library at 61-67: pan and its fine part, tilt and its fine part
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot() with { HomePan = 50, HomeTilt = 50 }));
        byte[] output = _desk.GetOutput();
        Assert.Equal(32768, (output[60] << 8) | output[61]);   // 50 % of 65535, rounded
        Assert.Equal(32768, (output[62] << 8) | output[63]);

        // a circle around where the head points: around its home, both ways
        _desk.SetEffect(new Effect(1, "Circle", Effect.MovementKind, "circle") { Lights = [5], Speed = 60, Size = 20, Spread = 0 });
        _desk.SetEffectControl(1, "go", 1);
        var pans = new List<int>();
        for (int step = 0; step < 40; step++)
        {
            _time.Pass(0.025);
            byte[] now = _desk.GetOutput();
            pans.Add((now[60] << 8) | now[61]);
        }

        Assert.True(pans.Min() < 32768 - 3000 && pans.Max() > 32768 + 3000, $"it swings both ways around its home: {pans.Min()} to {pans.Max()}");
    }

    [Fact]
    public void ItsLimitsStillHoldItsHome()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head() with { HomePan = 90, PanHigh = 60 }));
        Assert.Equal(153, _desk.GetOutput()[30]);   // home at 90 %, held at 60 %
    }

    [Theory]
    [InlineData(-1, 0)]
    [InlineData(0, 101)]
    public void AHomeOutOfTheRangeIsRefused(int homePan, int homeTilt)
    {
        StageLight head = EffectRuleTests.Head() with { HomePan = homePan, HomeTilt = homeTilt };
        Assert.Contains("can rest at a pan and a tilt of 0 to 100 per cent", Assert.Throws<DeskException>(() => EffectRuleTests.Plan(head).Checked()).Message);
    }

    [Fact]
    public void TheProjectFileHoldsTheHomeAsVersion24()
    {
        StageLight head = EffectRuleTests.Head() with { HomePan = 50, HomeTilt = 40 };
        ProjectContent project = _desk.GetProject().Content with { Stage = EffectRuleTests.Plan(head, EffectRuleTests.Par()).Checked() };

        string text = ProjectFormat.WriteText(project);
        Assert.Contains("\"version\": 24", text);
        Assert.Contains("\"homePan\": 50", text);
        Assert.Contains("\"homeTilt\": 40", text);
        Assert.Single(System.Text.RegularExpressions.Regex.Matches(text, "\"homePan\""));   // the PAR has none

        StageLight read = ProjectFormat.ReadText(text).Stage!.Lights[0];
        Assert.Equal((50, 40), (read.HomePan, read.HomeTilt));

        // a head that rests at 0, as before homes: the file says the version it said before
        string without = ProjectFormat.WriteText(project with { Stage = EffectRuleTests.Plan(EffectRuleTests.Head()).Checked() });
        Assert.DoesNotContain("\"version\": 24", without);
        Assert.DoesNotContain("homePan", without);
    }
}
