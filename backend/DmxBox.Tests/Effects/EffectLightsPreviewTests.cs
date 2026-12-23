namespace DmxBox.Tests.Effects;

/// <summary>
/// The preview of a whole effect on the plan (Desk.PreviewEffectLights): its layers mixed as while it runs, the
/// channels of its lights at each moment of a round, a layer that is off giving nothing, a round as long as its layers
/// take to come round together, a head moving from where it points and staying within its limits.
/// </summary>
public sealed class EffectLightsPreviewTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public EffectLightsPreviewTests()
    {
        _desk = new Desk(_time);
    }

    // The levels of channel "channel" (channel 1 as 1) through the round.
    private static int[] Levels(EffectLightsPreview preview, int channel)
    {
        int at = Array.IndexOf(preview.Channels, channel);
        Assert.True(at >= 0, $"channel {channel} is in the preview");
        return [.. preview.Values.Select(frame => frame[at])];
    }

    [Fact]
    public void TheLayersOfAnEffectAreMixedAsWhileItRunsOnTheChannelsOfItsLights()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Par()));   // a PAR: dimmer, red, green, blue on 1 to 4
        var red = new Effect(2, "Red", Effect.ColorKind, "chase") { Lights = [1], Colors = ["#ff0000"], Spread = 0 };
        var effect = new Effect(1, "Breathe red", Effect.IntensityKind, "sine") { Lights = [1], Speed = 60, Spread = 0, Layers = [red] };

        EffectLightsPreview preview = _desk.PreviewEffectLights(effect);

        Assert.Equal([1, 2, 3, 4], preview.Channels);
        Assert.Equal(1, preview.Cycles);
        Assert.Equal(preview.Frames, preview.Values.Length);
        int[] dimmer = Levels(preview, 1);
        Assert.True(dimmer.Max() > 200 && dimmer.Min() < 30, "the sine breathes the dimmer");
        Assert.All(Levels(preview, 2), level => Assert.Equal(255, level));   // red, all the round
        Assert.All(Levels(preview, 3), level => Assert.Equal(0, level));     // no green
        Assert.Equal(0, _desk.GetOutput()[0]);                               // the desk's own light is untouched
    }

    [Fact]
    public void ALayerThatIsOffGivesNothingAndASlowLayerMakesTheRoundLonger()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Par()));
        var green = new Effect(2, "Green", Effect.ColorKind, "chase") { Lights = [1], Colors = ["#00ff00"], Spread = 0, Disabled = true };
        var effect = new Effect(1, "Red", Effect.ColorKind, "chase") { Lights = [1], Colors = ["#ff0000"], Spread = 0, Layers = [green] };

        EffectLightsPreview off = _desk.PreviewEffectLights(effect);
        Assert.All(Levels(off, 3), level => Assert.Equal(0, level));   // the green layer is off

        var slow = effect with { Layers = [green with { Disabled = false, Shape = "fade", Colors = ["#00ff00", "#0000ff"], SpeedFactor = 0.25 }] };
        EffectLightsPreview round = _desk.PreviewEffectLights(slow);
        Assert.Equal(4, round.Cycles);   // a quarter of the speed: four cycles of the effect to come round
        Assert.Equal(round.Frames, round.Values.Length);
    }

    [Theory]
    [InlineData(1.5, 2)]    // 3 of its own cycles in 2 of the effect
    [InlineData(0.75, 4)]   // 3 in 4
    [InlineData(0.25, 4)]   // 1 in 4
    [InlineData(0.33, 4)]   // no whole number up to 8: the longest round of a layer, and the preview jumps once a round
    public void TheRoundLastsUntilEveryLayerHasComeRoundAWholeNumberOfTimes(double factor, int cycles)
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Par()));
        var layer = new Effect(1, "", Effect.IntensityKind, "sine") { Lights = [1], Spread = 0, SpeedFactor = factor };
        var effect = new Effect(1, "Red", Effect.ColorKind, "chase") { Lights = [1], Colors = ["#ff0000"], Spread = 0, Layers = [layer] };

        EffectLightsPreview preview = _desk.PreviewEffectLights(effect);

        Assert.Equal(cycles, preview.Cycles);
        Assert.Equal(preview.Frames, preview.Values.Length);
    }

    [Fact]
    public void APanWithLimitsStaysWithinThem()
    {
        // a head of letters at 31-33 (pan, tilt, dimmer) whose pan may only go from 40 to 60 per cent
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head() with { PanLow = 40, PanHigh = 60 }));
        var circle = new Effect(1, "Circle", Effect.MovementKind, "circle")
        {
            Lights = [3], Size = 100, Spread = 0, CenterPan = 50, CenterTilt = 50,
        };

        int[] pan = Levels(_desk.PreviewEffectLights(circle), 31);

        Assert.True(pan.Min() >= 100 && pan.Max() <= 155, $"the pan stays between its limits: {pan.Min()} to {pan.Max()}");
        Assert.True(pan.Max() - pan.Min() > 30, "it still moves between them");
    }

    [Fact]
    public void AHeadMovesFromWhereItPoints()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot()));   // pan 61, fine 62, tilt 63, fine 64, dimmer 65, shutter 66
        _desk.SetChannel(61, 128);
        var circle = new Effect(1, "Circle", Effect.MovementKind, "circle") { Lights = [5], Size = 50, Spread = 0 };

        EffectLightsPreview preview = _desk.PreviewEffectLights(circle);

        int[] pan = Levels(preview, 61);
        Assert.True(pan.Max() > 128 && pan.Min() < 128, "it swings around where the pan points");
        Assert.True(Levels(preview, 63).Distinct().Count() > 1, "the tilt goes round too");
    }

    [Fact]
    public void TheMapGetsWhereHeadsPointTo16BitsAlsoForAHeadOf8Bits()
    {
        // A head of 8 bits (pan 31, tilt 32) draws a circle on the map, not the steps of its levels (the owner's
        // choice, 2026-12-23: "Draw the shape smooth"); a head with fine channels is read as it is.
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head(3, 31), EffectRuleTests.Spot()));
        foreach (int channel in new[] { 31, 32, 61, 63 })
            _desk.SetChannel(channel, 128);
        var circle = new Effect(1, "Circle", Effect.MovementKind, "circle") { Lights = [3, 5], Size = 25, Spread = 0 };

        EffectLightsPreview preview = _desk.PreviewEffectLights(circle);

        Assert.Equal([3, 5], preview.Heads.Order());
        Assert.Equal(preview.Frames, preview.Aims.Length);
        int head = Array.IndexOf(preview.Heads, 3);
        (double Pan, double Tilt)[] aims = [.. preview.Aims.Select(frame => (frame[2 * head] / 65535.0, frame[(2 * head) + 1] / 65535.0))];
        double middlePan = aims.Average(aim => aim.Pan), middleTilt = aims.Average(aim => aim.Tilt);
        double[] radii = [.. aims.Select(aim => Math.Sqrt(Math.Pow(aim.Pan - middlePan, 2) + Math.Pow(aim.Tilt - middleTilt, 2)))];
        Assert.True(radii.Max() - radii.Min() < 0.002, $"a round circle: its radius from {radii.Min():F4} to {radii.Max():F4}");
        Assert.Contains(preview.Aims, frame => (frame[2 * head] & 0xFF) != 0);   // between the whole steps of 8 bits

        // its 8-bit levels stay as the light gets them: the coarse part of the aim
        int[] pan = Levels(preview, 31);
        Assert.All(Enumerable.Range(0, preview.Frames), frame => Assert.InRange(preview.Aims[frame][2 * head] / 256.0 - pan[frame], -1, 1));
    }
}
