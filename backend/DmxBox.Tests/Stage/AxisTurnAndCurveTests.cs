using DmxBox.Tests.Effects;

namespace DmxBox.Tests.Stage;

/// <summary>
/// A head's pan or tilt turned the other way round, or the two swapped (the review's X5), and a channel that switches or
/// keeps a floor (X6): applied to what goes out, after the limits, so that what the desk gives a head stays its own
/// everywhere else; checked, and kept by the file as version 29.
/// </summary>
public sealed class AxisTurnAndCurveTests
{
    // The spot of the effect tests at 61-67: pan, pan fine, tilt, tilt fine, dimmer, shutter, color wheel.
    private const int Pan = 61, Tilt = 63, Dimmer = 65;

    private readonly Desk _desk = new(new ManualTime());

    private int[] Head() => [.. _desk.GetOutput().Skip(Pan - 1).Take(4).Select(level => (int)level)];

    [Fact]
    public void AnInvertedPanGoesOutTheOtherWayRoundInSixteenBitsAndTheDeskKeepsItsOwn()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot() with { PanInvert = true }));
        _desk.SetChannel(Pan, 0x10);
        _desk.SetChannel(Pan + 1, 0x20);
        _desk.SetChannel(Tilt, 0x40);

        Assert.Equal([0xEF, 0xDF, 0x40, 0], Head());   // 65535 - 0x1020 = 0xEFDF; the tilt as it is
        Assert.Equal(0x10, _desk.GetState().Channels[Pan - 1]);   // the fader keeps the desk's own pan
    }

    [Fact]
    public void ASwapGivesThePanTheTiltAndTheInversionsAreOfTheHeadsOwnChannels()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot() with { SwapPanTilt = true, TiltInvert = true }));
        _desk.SetChannel(Pan, 0x10);
        _desk.SetChannel(Tilt, 0x40);

        // the head's pan gets the desk's tilt; its tilt gets the desk's pan, turned round
        Assert.Equal([0x40, 0, 0xEF, 0xFF], Head());
    }

    [Fact]
    public void ALightOfLettersTurnsItsChannelAndTheLimitsAreTheDesksOwn()
    {
        // no fine channels: a level turns round as 255 less it; the pan held at most at half, then turned
        var head = new StageLight(1, "Head", 1, "PTD", null, 3, 3, 0) { PanInvert = true, PanHigh = 50 };
        _desk.SetStage(new StagePlan(16, 10, [head]));
        _desk.SetChannel(1, 200);   // over the limit: held at 127, then turned to 128
        _desk.SetChannel(2, 60);
        Assert.Equal([128, 60], _desk.GetOutput().Take(2).Select(level => (int)level));
    }

    [Fact]
    public void AChannelThatSwitchesIsOffBelowHalfAndFullFromHalfAndAFloorStaysAlsoAtZero()
    {
        var light = new StageLight(1, "Fan and lamp", 1, "DD", null, 3, 3, 0)
        {
            Curves = [new ChannelCurve(1, ChannelCurve.Switch), new ChannelCurve(2, ChannelCurve.Floor, 10)],
        };
        _desk.SetStage(new StagePlan(16, 10, [light]));
        byte[] Out() => _desk.GetOutput();

        _desk.SetChannel(1, 127);
        Assert.Equal([0, 26], Out().Take(2).Select(level => (int)level));   // 10 % of 255 is 26, at 0 too
        _desk.SetChannel(1, 128);
        _desk.SetChannel(2, 200);
        Assert.Equal([255, 200], Out().Take(2).Select(level => (int)level));
        _desk.SetBlackout(true);
        Assert.Equal([0, 26], Out().Take(2).Select(level => (int)level));   // the lamp stays warm in Black out
    }

    [Fact]
    public void WhatALightCannotHaveIsDroppedOrRefused()
    {
        // a turn needs its axis, a swap both
        StageLight dimmer = new StageLight(1, "Par", 1, "D", null, 3, 3, 0) { PanInvert = true, SwapPanTilt = true }.Checked(new StagePlan(16, 10, []), new Dictionary<int, FixtureType>(), "Light 1");
        Assert.False(dimmer.PanInvert || dimmer.SwapPanTilt);

        StageLight Checked(params ChannelCurve[] curves) =>
            new StageLight(1, "Par", 1, "DRG", null, 3, 3, 0) { Curves = curves }.Checked(new StagePlan(16, 10, []), new Dictionary<int, FixtureType>(), "Light 1");
        Assert.Throws<DeskException>(() => Checked(new ChannelCurve(4, ChannelCurve.Switch)));          // no channel 4
        Assert.Throws<DeskException>(() => Checked(new ChannelCurve(1, "wobble")));
        Assert.Throws<DeskException>(() => Checked(new ChannelCurve(1, ChannelCurve.Floor, 0)));
        Assert.Throws<DeskException>(() => Checked(new ChannelCurve(1, ChannelCurve.Floor, 60)));
        Assert.Throws<DeskException>(() => Checked(new ChannelCurve(1, ChannelCurve.Switch), new ChannelCurve(1, ChannelCurve.Floor, 5)));
        Assert.Equal(0, Checked(new ChannelCurve(2, ChannelCurve.Switch, 30)).Curves[0].Percent);   // a switch has no floor
    }

    [Fact]
    public void ATimedPositionPresetOnATurnedHeadStartsWhereTheHeadPoints()
    {
        // before, the preset's faders started from what went out, turned round already: the head jumped to its mirror
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot() with { PanInvert = true }));
        _desk.SetChannel(Pan, 50);
        int[] before = Head();

        _desk.GiveLights([5], ConsolePreset.PositionKind, [Pan], [200], 2);
        Assert.Equal(before, Head());
    }

    [Fact]
    public void TheFileKeepsThemAsVersion29()
    {
        var light = EffectRuleTests.Spot() with { PanInvert = true, SwapPanTilt = true, Curves = [new ChannelCurve(5, ChannelCurve.Floor, 5)] };
        _desk.SetStage(EffectRuleTests.Plan(light));
        using var file = new MemoryStream();
        ProjectFormat.Write(file, _desk.GetProject().Content);
        string text = System.Text.Encoding.UTF8.GetString(file.ToArray());
        Assert.Contains("\"version\": 29", text, StringComparison.Ordinal);
        Assert.Contains("\"panInvert\": true", text, StringComparison.Ordinal);

        StageLight read = ProjectFormat.Read(new MemoryStream(file.ToArray())).Stage!.Lights[0];
        Assert.Equal((true, false, true), (read.PanInvert, read.TiltInvert, read.SwapPanTilt));
        Assert.Equal([new ChannelCurve(5, ChannelCurve.Floor, 5)], read.Curves);

        // a plan without them stays at the version it was
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot()));
        using var plain = new MemoryStream();
        ProjectFormat.Write(plain, _desk.GetProject().Content);
        Assert.DoesNotContain("\"version\": 29", System.Text.Encoding.UTF8.GetString(plain.ToArray()), StringComparison.Ordinal);
    }
}
