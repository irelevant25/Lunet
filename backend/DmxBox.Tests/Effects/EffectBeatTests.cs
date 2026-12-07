using System.Text.Json;

namespace DmxBox.Tests.Effects;

/// <summary>
/// Effects on the beat of the tempo: a cycle every so many beats of RATE's tempo, lit or not, joining the count of
/// the beats in step; the taps of TEMPO put them in step (the first tap after a pause where their cycles begin);
/// their live beats with Keep and reset, their layers, and the project file (version 18 only with them).
/// </summary>
public sealed class EffectBeatTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public EffectBeatTests()
    {
        _desk = new Desk(_time);
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Par()));
    }

    private static Effect Pulse(int number = 1) =>
        new(number, "Pulse", Effect.IntensityKind, "pulse") { Lights = [1], Speed = 60, Spread = 0 };

    private EffectPlayback Playback(int number = 1) => _desk.GetEffectPlayback(number);

    // Where in its cycle an effect is, 0 to 1 (just under 1 counts as 0).
    private double InCycle(int number = 1)
    {
        double phase = Playback(number).Phase;
        double part = phase - Math.Floor(phase);
        return part > 0.9995 ? 0 : part;
    }

    [Fact]
    public void OnTheBeatAnEffectRunsAtTheTempoOverItsBeatsLitOrNot()
    {
        _desk.SetEffect(Pulse() with { Beats = 2 });
        _desk.SetEffectControl(1, "go", 1);
        Assert.Equal(60, Playback().Bpm);   // 120 BPM over 2 beats, with RATE dark
        Assert.Equal(2, Playback().Beats);

        _desk.SetRate(false, 90);   // the tempo's fader moves it, lit or not
        Assert.Equal(45, Playback().Bpm);
        _desk.SetRate(true, 128);
        Assert.Equal(64, Playback().Bpm);   // not its speed times the tempo over 120
        Assert.Equal(60, _desk.GetEffects().Single().Speed);   // kept for when it goes back to it
    }

    [Fact]
    public void ItJoinsInStepAndTheTapsOfTempoKeepEverythingOnTheBeat()
    {
        _desk.SetRate(true, 120);   // two beats a second, counted from the start
        _desk.SetEffect(Pulse() with { Beats = 4 });
        _desk.SetEffect(Pulse(2) with { Beats = 1 });
        _time.Pass(0.3);
        _desk.SetEffectControl(1, "go", 1);
        Assert.Equal(0.15, InCycle(1), 3);   // beat 0.6 of the count: 0.15 of a bar of 4, not the start of a cycle
        _time.Pass(0.37);
        _desk.SetEffectControl(2, "go", 1);

        _desk.TapTempo(null, first: true);   // the first tap: a bar begins here
        Assert.Equal(0, InCycle(1), 3);
        Assert.Equal(0, InCycle(2), 3);
        _time.Pass(0.5);   // a beat later
        Assert.Equal(0.25, InCycle(1), 3);
        Assert.Equal(0, InCycle(2), 3);

        // The next tap comes a little early, with the tempo of the taps: it is the second beat of the bar, and
        // from there the beats go at the new tempo.
        _time.Pass(0.47);
        _desk.TapTempo(126, first: false);
        Assert.Equal((true, 126.0), _desk.Rate);
        Assert.Equal(0.5, InCycle(1), 3);
        Assert.Equal(0, InCycle(2), 3);
        _time.Pass(60.0 / 126);
        Assert.Equal(0.75, InCycle(1), 3);
        Assert.Equal(0, InCycle(2), 3);
        Assert.Equal(126, Playback(2).Bpm);

        // The tempo's fader changes the speed and keeps the step.
        _desk.SetRate(true, 100);
        _time.Pass(0.6);   // a beat of 100
        Assert.Equal(0, InCycle(1), 3);
        Assert.Equal(0, InCycle(2), 3);
    }

    [Fact]
    public void TheLiveBeatsChangeTheRunUntilResetOrKeep()
    {
        _desk.SetEffect(Pulse() with { Beats = 2 });
        _desk.SetEffectControl(1, "go", 1);

        EffectPlayback faster = _desk.SetEffectControl(1, "beats", 1);
        Assert.Equal((1.0, 120.0, true), (faster.Beats!.Value, faster.Bpm, faster.Changed));
        Assert.Equal(
            "Effect 1 runs on the beat of the tempo: its control is beats, not speed.",
            Assert.Throws<DeskException>(() => _desk.SetEffectControl(1, "speed", 90)).Message);
        Assert.Throws<DeskException>(() => _desk.SetEffectControl(1, "beats", 100));

        Assert.False(_desk.SetEffectControl(1, "reset", 0).Changed);
        Assert.Equal(2, Playback().Beats);

        _desk.SetEffectControl(1, "beats", 8);
        _desk.KeepEffect(1);
        Assert.Equal(8, _desk.GetEffects().Single().Beats);

        // An effect at a speed of its own has no beats to set.
        _desk.SetEffect(Pulse(2));
        Assert.Equal(
            "Effect 2 runs at a speed of its own: its control is speed, not beats.",
            Assert.Throws<DeskException>(() => _desk.SetEffectControl(2, "beats", 1)).Message);
        Assert.Null(Playback(2).Beats);
    }

    [Fact]
    public void ItsLayersRunOnTheBeatAtTheirShareAndTheFileKeepsTheBeatsAsVersion18()
    {
        static int VersionOf(string text)
        {
            using JsonDocument file = JsonDocument.Parse(text);
            return file.RootElement.GetProperty("version").GetInt32();
        }

        Effect layered = Pulse() with { Beats = 4, Layers = [Pulse() with { SpeedFactor = 2 }] };
        Assert.Equal(4, _desk.SetEffect(layered).Layers[0].Beats);   // a layer runs as its effect does

        string text = ProjectFormat.WriteText(_desk.GetProject().Content);
        Assert.Equal(18, VersionOf(text));
        using (JsonDocument file = JsonDocument.Parse(text))
        {
            JsonElement effect = file.RootElement.GetProperty("effects")[0];
            Assert.Equal(4, effect.GetProperty("beats").GetDouble());
            Assert.False(effect.GetProperty("layers")[0].TryGetProperty("beats", out _));
        }

        var loaded = new Desk(_time);
        loaded.ReplaceProject(ProjectFormat.ReadText(text));
        Effect back = loaded.GetEffects().Single();
        Assert.Equal((4.0, 4.0), (back.Beats!.Value, back.Layers[0].Beats!.Value));

        // Back at its speed: no beats in the file, and the version of its other parts.
        _desk.SetEffect(layered with { Beats = null });
        Assert.Equal(15, VersionOf(ProjectFormat.WriteText(_desk.GetProject().Content)));

        Assert.Equal(
            "Effect 1: a cycle lasts 0.25 to 64 beats of the tempo, not 100.",
            Assert.Throws<DeskException>(() => _desk.SetEffect(Pulse() with { Beats = 100 })).Message);
    }
}
