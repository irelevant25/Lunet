namespace DmxBox.Tests.Effects;

/// <summary>
/// Effects given live to lights chosen on the console (a preset of an effect): a copy runs on those lights
/// at full, from the moment it was given, and the effect itself stays as it is; a light runs one copy of
/// each kind, the latest; a stop, Clear and an effect taken out end them. A color or a position given to
/// lights (<see cref="Desk.GiveLights"/>) takes them out of the effects that colored or moved them.
/// </summary>
public sealed class LiveEffectTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public LiveEffectTests()
    {
        _desk = new Desk(_time);

        // two heads at 31-33 and 41-43 (pan, tilt, dimmer), and a PAR at 1-4; the heads point at the middle
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head(3, 31), EffectRuleTests.Head(6, 41), EffectRuleTests.Par()));
        foreach (int channel in new[] { 31, 32, 41, 42 })
            _desk.SetChannel(channel, 128);

        // a swing of the pan and one of the tilt, a cycle a second, on no lights of their own
        _desk.SetEffect(new Effect(1, "Pan swing", Effect.MovementKind, "pan") { Size = 40, Speed = 60, Spread = 0 });
        _desk.SetEffect(new Effect(2, "Tilt swing", Effect.MovementKind, "tilt") { Size = 40, Speed = 60, Spread = 0 });
        _desk.SetEffect(new Effect(3, "Red", Effect.ColorKind, "chase") { Colors = ["#ff0000"], Speed = 60 });
    }

    private int[] Output(int from, int count) => [.. _desk.GetOutput().Skip(from - 1).Take(count).Select(level => (int)level)];

    private (int Effect, int[] Lights)[] Given() => [.. _desk.LiveEffects.Select(given => (given.Effect, given.Lights))];

    private (int Preset, int[] Lights)[] Held() => [.. _desk.GivenPresets.Select(held => (held.Preset, held.Lights))];

    private void Pass(double seconds)
    {
        _time.Pass(seconds);
        _desk.Tick();
    }

    [Fact]
    public void ACopyRunsOnTheChosenLightsAtFullFromWhenItIsGivenAndTheEffectStaysAsItIs()
    {
        _desk.GiveLiveEffect(1, [3]);
        _time.Pass(0.25);   // a quarter of the swing: the pan at its far end

        Assert.Equal([179, 128], Output(31, 2));
        Assert.Equal([128, 128], Output(41, 2));   // the other head is not chosen
        Assert.False(_desk.GetEffectPlayback(1).Running);
        Assert.Equal([(1, [3])], Given());
        Assert.Equal([(1, [3])], _desk.GetState().LiveEffects.Select(given => (given.Effect, given.Lights)));

        // the desk runs while it does: the clock goes on, and the pages hear where the copy has the head
        Assert.True(_desk.Animating);
        EffectLevels levels = _desk.GetPlayback().EffectLevels!;
        Assert.Equal(179, levels.Levels[Array.IndexOf(levels.Channels, 31)]);
        Assert.True(_desk.StopLiveEffects([3]));
        Assert.False(_desk.Animating);
    }

    [Fact]
    public void ALightRunsOneCopyOfEachKindTheOneGivenLast()
    {
        _desk.GiveLiveEffect(1, [3, 6]);
        _desk.GiveLiveEffect(2, [6]);   // the tilt swing takes head 6 from the pan swing
        _desk.GiveLiveEffect(3, [6, 1]);   // a color beside it: another kind
        _time.Pass(0.25);

        Assert.Equal([(1, [3]), (2, [6]), (3, [6, 1])], Given());
        Assert.Equal([179, 128], Output(31, 2));
        Assert.Equal([128, 179], Output(41, 2));
        Assert.Equal([255, 255, 0, 0], Output(1, 4));   // the PAR red, at full

        // the same effect again on the head that ran it: a copy of its own, from now
        _desk.GiveLiveEffect(1, [3]);
        Assert.Equal([(2, [6]), (3, [6, 1]), (1, [3])], Given());
        Assert.Equal([128, 128], Output(31, 2));
    }

    [Fact]
    public void AStopClearAndAnEffectTakenOutEndTheCopies()
    {
        _desk.GiveLiveEffect(1, [3, 6]);
        _desk.GiveLiveEffect(3, [1]);

        Assert.True(_desk.StopLiveEffects([6, 1]));
        Assert.Equal([(1, [3])], Given());
        Assert.False(_desk.StopLiveEffects([6]));   // it runs none now

        _desk.GiveLiveEffect(2, [6]);
        _desk.DeleteEffect(2);
        Assert.Equal([(1, [3])], Given());

        _desk.Clear();
        Assert.Empty(Given());
        _time.Pass(0.25);
        Assert.Equal([0, 0], Output(31, 2));

        Assert.Equal("Effect 9 is empty: make it on the Effects view first.", Assert.Throws<DeskException>(() => _desk.GiveLiveEffect(9, [3])).Message);
        Assert.Equal("Choose lights first, on the Stage of the console.", Assert.Throws<DeskException>(() => _desk.GiveLiveEffect(1, [])).Message);
    }

    [Fact]
    public void AColorGivenToLightsTakesThemOutOfTheColorsOfTheEffectsThatRanOnThem()
    {
        // a wash of red, green and blue at 11-13 beside the PAR; green started by its key on both, and the copy of red after it
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head(3, 31), EffectRuleTests.Head(6, 41), EffectRuleTests.Par(), EffectRuleTests.Wash()));
        _desk.SetEffect(new Effect(4, "Green", Effect.ColorKind, "chase") { Colors = ["#00ff00"], Lights = [1, 2], Speed = 60 });
        _desk.SetEffectControl(4, "go", 1);
        _desk.GiveLiveEffect(3, [1, 2]);
        Pass(0.25);
        Assert.Equal([255, 255, 0, 0], Output(1, 4));   // the copy came last: red
        Assert.Equal([255, 0, 0], Output(11, 3));

        // the PAR given blue: it leaves the copy and the effect, which go on with the wash
        Assert.True(_desk.GiveLights([1], ConsolePreset.ColorKind, [1, 2, 3, 4], [255, 0, 0, 255], 0));
        Assert.Equal([(3, [2])], Given());
        Pass(0.25);
        Assert.Equal([255, 0, 0, 255], Output(1, 4));
        Assert.Equal([255, 0, 0], Output(11, 3));

        // the wash given blue as well: the copy, left without lights, ends; the effect leaves the wash too
        Assert.True(_desk.GiveLights([2], ConsolePreset.ColorKind, [11, 12, 13], [0, 0, 255], 0));
        Assert.Empty(Given());
        Pass(0.25);
        Assert.Equal([0, 0, 255], Output(11, 3));
        Assert.True(_desk.GetEffectPlayback(4).Running);

        // the effect started again is the latest: it colors both again
        _desk.SetEffectControl(4, "go", 0);
        _desk.SetEffectControl(4, "go", 1);
        Pass(0.25);
        Assert.Equal([255, 0, 255, 0], Output(1, 4));
        Assert.Equal([0, 255, 0], Output(11, 3));

        Assert.Equal(
            "Choose lights first, on the Stage of the console.",
            Assert.Throws<DeskException>(() => _desk.GiveLights([], ConsolePreset.ColorKind, [1], [255], 0)).Message);
        Assert.Equal(
            "A preset gives lights a color or a position, not \"effect\".",
            Assert.Throws<DeskException>(() => _desk.GiveLights([1], ConsolePreset.EffectKind, [1], [255], 0)).Message);
        Assert.Throws<DeskException>(() => _desk.GiveLights([1], ConsolePreset.ColorKind, [1, 2], [255], 0));
    }

    [Fact]
    public void APositionGivenToAHeadTakesItOutOfTheMovementsThatRanOnItAndItGlidesFromWhereItWas()
    {
        // the pan swing started by its key on both heads
        _desk.SetEffect(new Effect(1, "Pan swing", Effect.MovementKind, "pan") { Size = 40, Speed = 60, Spread = 0, Lights = [3, 6] });
        _desk.SetEffectControl(1, "go", 1);
        Pass(0.25);   // the pan at its far end
        Assert.Equal([179, 128], Output(31, 2));

        // head 3 given a position in 2 s: it leaves the swing, and sets off from where the swing had it
        Assert.False(_desk.GiveLights([3], ConsolePreset.PositionKind, [31, 32], [29, 228], 2));
        Assert.Equal([179, 128], Output(31, 2));
        Pass(1);   // half way
        Assert.Equal([104, 178], Output(31, 2));
        Pass(1);
        Assert.Equal([29, 228], Output(31, 2));
        Assert.Equal([179, 128], Output(41, 2));   // the other head swings on

        // a copy of the swing given to it later is the latest: it swings around where it was given
        _desk.GiveLiveEffect(1, [3]);
        Pass(0.25);
        Assert.Equal([80, 228], Output(31, 2));

        // given a position again, at once: it leaves the copy, which ends
        Assert.True(_desk.GiveLights([3], ConsolePreset.PositionKind, [31, 32], [128, 128], 0));
        Assert.Empty(Given());
        Assert.Equal([128, 128], Output(31, 2));

        // the swing started again by its key takes it again
        _desk.SetEffectControl(1, "go", 0);
        _desk.SetEffectControl(1, "go", 1);
        Pass(0.25);
        Assert.Equal([179, 128], Output(31, 2));
    }

    [Fact]
    public void ACopyComesInAndGoesOutInItsEffectsFadeTimes()
    {
        // A copy was born at full and a stop took it away at once: heads snapped to the movement's middle and back.
        _desk.SetEffect(new Effect(1, "Pan swing", Effect.MovementKind, "pan") { Size = 40, Speed = 60, Spread = 0, FadeIn = 2, FadeOut = 2 });
        _desk.GiveLiveEffect(1, [3]);
        _time.Pass(0.25);
        Assert.InRange(Output(31, 1)[0], 132, 136);   // at its far end, an eighth of the swing: on its way in
        Pass(0.75);
        _time.Pass(0.25);                              // 1.25 s of 2 in: five eighths of the swing
        Assert.InRange(Output(31, 1)[0], 157, 163);

        _desk.StopLiveEffects([3]);                // out in its fade-out, the head with it
        Pass(0.75);
        Assert.Equal([(1, [3])], Given());
        Pass(2);
        Assert.Empty(Given());
        Assert.Equal([128, 128], Output(31, 2));
    }

    [Fact]
    public void AColorGivenToACopyOfALayeredEffectLeavesItsMovementRunning()
    {
        // A copy of an effect whose first layer is a color and whose second a movement: a color preset took its
        // lights out of the whole copy, and the movement stopped too.
        _desk.SetEffect(new Effect(4, "Red swing", Effect.ColorKind, "chase")
        {
            Colors = ["#ff0000"], Speed = 60, Layers = [new Effect(4, "", Effect.MovementKind, "pan") { Size = 40, Spread = 0 }],
        });
        _desk.GiveLiveEffect(4, [3]);
        _desk.GiveLights([3], ConsolePreset.ColorKind, [33], [200], 0);
        _time.Pass(0.25);
        Assert.Equal([(4, [3])], Given());
        Assert.Equal(179, Output(31, 1)[0]);       // it goes on swinging
    }

    [Fact]
    public void ACopyEndsWhenItsEffectOrItsLightsAreGone()
    {
        // An undo took the effect away, or the patch its lights: the copy gave nothing but still counted as running.
        _desk.GiveLiveEffect(1, [3, 6]);
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head(3, 31), EffectRuleTests.Par()));
        Assert.Equal([(1, [3])], Given());

        var (content, _) = _desk.GetProject();
        _desk.RestoreProject(content with { Effects = new Effect?[Effect.MaxEffects] });
        Assert.Empty(Given());
        Assert.False(_desk.Animating);
    }

    [Fact]
    public void ReleaseHandsALightBackToWhatHeldItBeforeThePreset()
    {
        // A memory points head 3 at pan 60, later than its fader; a position preset takes it to 200. Release: the
        // fader goes back where it stood, and the memory, which held the head before the preset, holds it again.
        _desk.SetChannel(31, 60);
        _desk.SaveMemory(1);
        _desk.SetChannel(31, 128);
        _desk.SetMemoryLevel(1, 255);
        Assert.Equal(60, Output(31, 1)[0]);

        _desk.GiveLights([3], ConsolePreset.PositionKind, [31], [200], 0);
        Assert.Equal(200, Output(31, 1)[0]);
        Assert.True(_desk.ReleaseLights([3], 0));
        Assert.Equal(128, _desk.GetState().Channels[30]);
        Assert.Equal(60, Output(31, 1)[0]);
        Assert.False(_desk.ReleaseLights([3], 0));   // nothing left to hand back
    }

    [Fact]
    public void ReleaseGivesTheLightBackToTheEffectsAndTheCopiesItLeftWithoutStartingThemAnew()
    {
        _desk.SetEffect(new Effect(5, "Swing", Effect.MovementKind, "pan") { Lights = [3, 6], Size = 40, Speed = 60, Spread = 0 });
        _desk.SetEffectControl(5, "go", 1);
        _desk.GiveLiveEffect(2, [3, 6]);                       // a copy of the tilt swing on both heads
        _desk.GiveLights([3], ConsolePreset.PositionKind, [31, 32], [200, 90], 0);
        _time.Pass(0.25);
        Assert.Equal([200, 90], Output(31, 2));                // out of both swings
        Assert.Equal([(2, [6])], Given());

        _desk.ReleaseLights([3], 0);
        Assert.Equal([(2, [6, 3])], Given());
        Assert.Equal([179, 179], Output(31, 2));               // in both again, in step with head 6
        Assert.Equal([179, 179], Output(41, 2));
    }

    [Fact]
    public void ReleaseInATimeGlidesFromWhereTheLightIsAndAHandMoveStays()
    {
        _desk.GiveLights([3], ConsolePreset.PositionKind, [31], [228], 0);
        _desk.GiveLights([6], ConsolePreset.PositionKind, [41], [228], 0);
        _desk.SetChannel(41, 30);                              // moved by hand since: the hand's
        _desk.ReleaseLights([3, 6], 2);
        Assert.Equal(228, Output(31, 1)[0]);
        Pass(1);
        Assert.InRange(Output(31, 1)[0], 176, 180);            // half way back to 128
        Pass(1.2);
        Assert.Equal(128, Output(31, 1)[0]);
        Assert.Equal(30, Output(41, 1)[0]);
        Assert.False(_desk.Animating);
    }

    [Fact]
    public void ReleaseInATimeGoesThroughTheMasterAndBlackOutAndItsWheelsAndShuttersAreThereAtOnce()
    {
        // the spot of the effect tests at 61-67: pan, its fine part, tilt, its fine part, dimmer, shutter, color wheel
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot(), EffectRuleTests.Par()));
        _desk.SetChannel(1, 255);                              // the PAR's dimmer
        _desk.SetChannel(65, 255);
        _desk.SetChannel(66, 10);                              // open
        _desk.SetChannel(67, 5);                               // white
        _desk.GiveLights([1], ConsolePreset.ColorKind, [2, 3, 4], [255, 0, 0], 0);
        _desk.GiveLights([5], ConsolePreset.ColorKind, [66, 67], [200, 25], 0);   // a strobe, in blue
        Assert.Equal([255, 255, 0, 0], Output(1, 4));

        _desk.ReleaseLights([1, 5], 4);
        Assert.Equal([10, 5], Output(66, 2));                  // not through every value between
        Pass(1);
        Assert.Equal([255, 191, 0, 0], Output(1, 4));          // its red a quarter of the way down

        _desk.SetMaster(128);
        Assert.Equal([128, 96], Output(1, 2));                 // the master works on the way too
        _desk.SetMaster(255);
        _desk.SetBlackout(true);
        Assert.Equal([0, 0, 0, 0], Output(1, 4));              // and Black out: they glowed until the release was over
        Assert.Equal(0, Output(65, 1)[0]);
        _desk.SetBlackout(false);

        _desk.SetChannel(2, 40);                               // a hand takes the red: its level, at once
        Assert.Equal(40, Output(2, 1)[0]);
        Pass(4);
        Assert.Equal([255, 40, 0, 0], Output(1, 4));
        Assert.False(_desk.Animating);

        _desk.ReleaseLights([1], 4);                           // nothing to hand back: nothing moves
        Assert.False(_desk.Animating);
    }

    [Fact]
    public void AColorInATimeSetsOffFromTheColorAnEffectHasTheLightIn()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head(3, 31), EffectRuleTests.Head(6, 41), EffectRuleTests.Par(), EffectRuleTests.Wash()));
        _desk.GiveLiveEffect(3, [2]);                          // the wash at 11-13, red by the effect alone: its faders are at zero
        Pass(0.25);
        Assert.Equal([255, 0, 0], Output(11, 3));

        _desk.GiveLights([2], ConsolePreset.ColorKind, [11, 12, 13], [0, 0, 255], 2);
        Assert.Equal([255, 0, 0], Output(11, 3));              // it went dark here, and came up in blue
        Pass(1);
        Assert.Equal([128, 0, 128], Output(11, 3));
        Pass(1.1);
        Assert.Equal([0, 0, 255], Output(11, 3));

        _desk.ReleaseLights([2], 0);                           // what stood under it is what the faders had: nothing
        Pass(0.1);
        Assert.Equal(0, _desk.GetState().Channels[12]);
    }

    [Fact]
    public void StopEndsEveryCopyOfItsLightsAndTheOneThatFadesOutTellsWhenItIsOver()
    {
        _desk.SetEffect(new Effect(1, "Pan swing", Effect.MovementKind, "pan") { Size = 40, Speed = 60, Spread = 0, FadeOut = 2 });
        _desk.SetEffect(new Effect(4, "Pulse", Effect.IntensityKind, "pulse") { Speed = 60, Spread = 0 });
        _desk.GiveLiveEffect(1, [3]);
        _desk.GiveLiveEffect(4, [3]);
        Pass(0.25);
        Assert.Equal([(1, [3]), (4, [3])], Given());

        Assert.True(_desk.StopLiveEffects([3]));
        Assert.Equal([(1, [3])], Given());                     // the pulse has no fade-out: gone at once; it ran on beside it
        long before = _desk.LiveEffectsVersion;
        Pass(1);
        Assert.Equal([(1, [3])], Given());
        Assert.Equal(before, _desk.LiveEffectsVersion);
        Pass(1.1);
        Assert.Empty(Given());
        Assert.NotEqual(before, _desk.LiveEffectsVersion);     // the clock tells the pages: the button goes dark
    }

    [Fact]
    public void APresetOfAColorOrAPositionHoldsItsLightsUntilAnotherReleaseOrClear()
    {
        // The buttons of colors and positions light for the lights they hold (the owner's word, 2026-12-23).
        long before = _desk.GivenPresetsVersion;
        _desk.GiveLights([3], ConsolePreset.PositionKind, [31, 32], [200, 90], 0, preset: 5);
        _desk.GiveLights([1], ConsolePreset.ColorKind, [1, 2, 3, 4], [255, 255, 0, 0], 0, preset: 2);
        Assert.Equal([(2, [1]), (5, [3])], Held());
        Assert.Equal(Held(), _desk.GetState().GivenPresets.Select(held => (held.Preset, held.Lights)));
        Assert.NotEqual(before, _desk.GivenPresetsVersion);

        // another position for both heads: the latest holds them; a color does not touch where they point
        _desk.GiveLights([6, 3], ConsolePreset.PositionKind, [31, 32, 41, 42], [60, 60, 60, 60], 0, preset: 7);
        Assert.Equal([(2, [1]), (7, [3, 6])], Held());

        // Release hands a light back, Clear all of them; a preset given without a number lights nothing
        _desk.ReleaseLights([6], 0);
        Assert.Equal([(2, [1]), (7, [3])], Held());
        _desk.GiveLights([6], ConsolePreset.PositionKind, [41, 42], [90, 90], 0);
        Assert.Equal([(2, [1]), (7, [3])], Held());
        long beforeClear = _desk.GivenPresetsVersion;
        _desk.Clear();
        Assert.Empty(Held());
        Assert.NotEqual(beforeClear, _desk.GivenPresetsVersion);
    }

    [Fact]
    public void AHandThatChangesWhatAPresetGaveLetsGoOfItAndDimmingDoesNot()
    {
        _desk.GiveLights([1], ConsolePreset.ColorKind, [1, 2, 3, 4], [255, 255, 0, 0], 0, preset: 2);
        _desk.GiveLights([3, 6], ConsolePreset.PositionKind, [31, 32, 41, 42], [200, 90, 200, 90], 0, preset: 5);

        // the PAR dimmed by hand keeps its red; the same level again changes nothing
        long before = _desk.GivenPresetsVersion;
        _desk.SetChannel(1, 100);
        _desk.SetChannel(2, 255);
        Assert.Equal([(2, [1]), (5, [3, 6])], Held());
        Assert.Equal(before, _desk.GivenPresetsVersion);

        // its green raised by hand: it is red no longer
        _desk.SetChannel(3, 80);
        Assert.Equal([(5, [3, 6])], Held());
        Assert.NotEqual(before, _desk.GivenPresetsVersion);

        // a pad moves head 6 (a fade of its faders): it leaves the position; Release still knows the light, and the
        // hand's move stays, as always
        _desk.FadeChannels([41, 42], [10, 10], 0);
        Assert.Equal([(5, [3])], Held());
        Assert.True(_desk.ReleaseLights([6], 0));
        Assert.Equal([10, 10], Output(41, 2));
    }

    [Fact]
    public void ACopyTakesTheNewWaysOfItsEffectAndOfThePlan()
    {
        _desk.GiveLiveEffect(1, [3]);
        _desk.SetEffect(new Effect(1, "Pan swing", Effect.MovementKind, "pan") { Size = 20, Speed = 60, Spread = 0 });
        _time.Pass(0.25);
        Assert.Equal([154, 128], Output(31, 2));   // half as wide

        // the head moves to other channels in the patch: the copy follows it there
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head(3, 51), EffectRuleTests.Head(6, 41), EffectRuleTests.Par()));
        _desk.SetChannel(51, 128);
        _desk.SetChannel(52, 128);
        Assert.Equal([154, 128], Output(51, 2));
    }
}
