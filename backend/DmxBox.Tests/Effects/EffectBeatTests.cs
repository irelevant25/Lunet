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
    public void OnTheBeatItsTimesCountFromWhereItStartedAndAStartInItsFadeOutCounts()
    {
        // Started at nine tenths of its bar, a one-shot of 4 beats played a tenth of its cycle and stood.
        _desk.SetRate(true, 120);   // two beats a second
        _desk.SetEffect(Pulse() with { Beats = 4, Times = 1, FadeOut = 1 });
        _time.Pass(1.8);            // beat 3.6 of the count: nine tenths of a bar of 4
        _desk.SetEffectControl(1, "go", 1);
        _time.Pass(1);
        _desk.Tick();
        Assert.True(Playback().Running);          // half its time on: it plays on
        Assert.Equal(0.4, InCycle(), 3);          // in step with the count all the same
        _time.Pass(1.1);
        _desk.Tick();                             // its time is up: it goes out in its fade-out
        _time.Pass(0.3);
        _desk.Tick();
        Assert.InRange(Playback().Level, 150, 200);

        // GO again in its fade-out counts as a start: its times anew
        _desk.SetEffectControl(1, "go", 1);
        _time.Pass(1);
        _desk.Tick();
        Assert.True(Playback().Running);
    }

    [Fact]
    public void AOneShotThatACueBringsUpInATimePlaysItsTimesOnce()
    {
        // its own end took its fader down, and the cue's way up raised it again on the next tick: it started anew each time
        _desk.SetEffect(Pulse() with { Speed = 240, Times = 1 });   // over in a quarter of a second
        _desk.AddStackStep(new Step(Step.EffectTarget, 1, 255, Up: 3, Wait: 0, Down: 0));
        _desk.SetStackLive(true);
        int starts = 0;
        bool ran = false;
        for (int tick = 0; tick < 40; tick++)
        {
            _time.Pass(0.1);
            _desk.Tick();
            bool runs = Playback().Running;
            starts += runs && !ran ? 1 : 0;
            ran = runs;
        }

        Assert.Equal(1, starts);
        Assert.False(ran);
    }

    [Fact]
    public void ItCanBeginOnTheNextBeatOrWhereItsNextCycleBeginsAndKeepsThatInTheFile()
    {
        _desk.SetRate(true, 120);   // two beats a second
        _desk.SetEffect(Pulse() with { Beats = 4, Begin = Effect.BeginCycle });
        _time.Pass(0.3);            // beat 0.6 of the count
        _desk.SetEffectControl(1, "go", 1);
        Assert.True(Playback().Running);                 // its key is lit, it waits
        Assert.Equal(0, _desk.GetOutput()[0]);           // nothing until the bar line, at beat 4
        _time.Pass(1.6);                                 // beat 3.8
        Assert.Equal(0, _desk.GetOutput()[0]);
        _time.Pass(0.2);                                 // beat 4.2: it began at the bar line, at the start of its cycle
        Assert.Equal(255, _desk.GetOutput()[0]);
        Assert.Equal(0.05, InCycle(), 3);

        _desk.SetEffectControl(1, "go", 0);
        _desk.SetEffect(Pulse() with { Beats = 4, Begin = Effect.BeginBeat });
        _time.Pass(0.1);                                 // beat 4.4
        _desk.SetEffectControl(1, "go", 1);
        Assert.Equal(0, _desk.GetOutput()[0]);           // until the next beat, at 5
        _time.Pass(0.35);                                // beat 5.1
        Assert.Equal(255, _desk.GetOutput()[0]);

        // the file keeps it, as version 26
        using var file = new MemoryStream();
        ProjectFormat.Write(file, _desk.GetProject().Content);
        string text = System.Text.Encoding.UTF8.GetString(file.ToArray());
        Assert.Contains("\"begin\": \"beat\"", text, StringComparison.Ordinal);
        Assert.Contains("\"version\": 26", text, StringComparison.Ordinal);
        Assert.Equal(Effect.BeginBeat, ProjectFormat.Read(new MemoryStream(file.ToArray())).Effects[0]!.Begin);
        Assert.Throws<DeskException>(() => (Pulse() with { Begin = "later" }).Checked());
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
    public void ABeatOfTheMusicPutsTheEffectsOnTheBeatWhileRateIsLit()
    {
        // The owner's choice, 2026-12-23: the music sets where the beat falls too, as a tap of TEMPO does.
        _desk.SetRate(true, 120);
        _desk.SetEffect(Pulse() with { Beats = 4 });
        _desk.SetEffect(Pulse(2) with { Beats = 1 });
        _desk.SetEffectControl(1, "go", 1);
        _desk.SetEffectControl(2, "go", 1);
        _time.Pass(2.7);                                   // beat 5.4 of the count
        Assert.Equal(0.35, InCycle(1), 3);
        Assert.Equal(0.4, InCycle(2), 3);

        // a beat of the music heard 0.05 s after it fell: the count goes to beat 5 there, by the least way round
        Assert.True(_desk.MusicBeat(0.05));
        Assert.Equal(0.275, InCycle(1), 3);                // beat 5.1 now: in the second beat of the bar still
        Assert.Equal(0.1, InCycle(2), 3);

        // with RATE dark the rate keeps its own beat
        _desk.SetRate(false, 120);
        _time.Pass(0.2);
        Assert.False(_desk.MusicBeat(0));
        Assert.Equal(0.5, InCycle(2), 3);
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
