using System.Text.Json;

namespace DmxBox.Tests.Recovery;

/// <summary>
/// The live state of a desk, taken as a show runs and put back into a new desk with the same project
/// after the desk program stopped: the output comes back as it was, the stack stands where it stood with
/// its fade going on from there, effects and clocks go on in their cycles, the sounds start again where
/// they stopped (coming in, or staying off), and the output is held until the show continues. Every
/// state goes through JSON, as it does through its file.
/// </summary>
public sealed class ShowStateTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;
    private readonly PretendSoundPlayer _player = new();

    public ShowStateTests()
    {
        _desk = new Desk(_time);
        _desk.UseSoundPlayer(_player);
    }

    private static Step ChannelStep(int channel, double up = 0, bool add = false) => new(Step.Channel, channel, 255, up, 0, 0) { Add = add };

    // The desk program after the crash: a new desk with the same project, its own clock, some time later.
    private (Desk Desk, ManualTime Time, PretendSoundPlayer Player) Restart()
    {
        var time = new ManualTime();
        time.Pass(500);   // the new program's own seconds: they count from another start
        var desk = new Desk(time);
        var player = new PretendSoundPlayer();
        desk.UseSoundPlayer(player);
        desk.ReplaceProject(_desk.GetProject().Content);
        return (desk, time, player);
    }

    // The state as its file has it, and back.
    private static ShowState ThroughJson(ShowState? state)
    {
        Assert.NotNull(state);
        return JsonSerializer.Deserialize<ShowState>(JsonSerializer.Serialize(state))!;
    }

    private static string CueOf(Desk desk, int? id) => desk.GetStack().Steps.Single(step => step.Id == id).Cue;

    [Fact]
    public void WhatPresetsGaveLiveAndPausedAndLearnedSequencesComeBack()
    {
        // two heads at 31-33 and 41-43 and a PAR at 1-4, a swing of the pan, two sequences of two steps
        _desk.SetStage(Effects.EffectRuleTests.Plan(Effects.EffectRuleTests.Head(3, 31), Effects.EffectRuleTests.Head(6, 41), Effects.EffectRuleTests.Par()));
        _desk.SetEffect(new Effect(1, "Pan swing", Effect.MovementKind, "pan") { Size = 40, Speed = 60, Spread = 0 });
        _desk.SetSequence(5, loop: true, [new Step(Step.Channel, 20, 255, 0, 1, 0), new Step(Step.Channel, 21, 255, 0, 1, 0)]);
        _desk.SetSequence(6, loop: true, [new Step(Step.Channel, 22, 255, 0, 1, 0), new Step(Step.Channel, 23, 255, 0, 1, 0)]);

        // a copy of the swing on head 3; the PAR given red; head 6 given a place in 2 s; memory 5's sequence paused,
        // memory 6's learned
        _desk.GiveLiveEffect(1, [3]);
        _desk.GiveLights([1], ConsolePreset.ColorKind, [1, 2, 3, 4], [255, 255, 0, 0], 0, preset: 4);
        _desk.GiveLights([6], ConsolePreset.PositionKind, [41, 42], [200, 60], 2, preset: 9);
        _desk.SetMemoryLevel(5, 255);
        _time.Pass(0.5);
        _desk.SequencePause(5);
        _desk.LearnSequence(6, true);
        _desk.SequenceGo(6);
        _time.Pass(1);
        _desk.Tick();
        byte[] output = _desk.GetOutput();

        ShowState state = ThroughJson(_desk.TakeShowState());
        (Desk desk, ManualTime time, _) = Restart();
        desk.RestoreShowState(state, soundFade: 0);

        Assert.Equal(output, desk.GetOutput());   // the copy where its swing stood, the red, the head on its way, the sequences
        Assert.Equal([(1, [3])], desk.LiveEffects.Select(given => (given.Effect, given.Lights)));
        Assert.Equal([(4, [1]), (9, [6])], desk.GivenPresets.Select(held => (held.Preset, held.Lights)));   // their buttons still lit
        Assert.Equal([5], desk.GetPlayback().SequencesPaused ?? []);
        Assert.Equal(6, desk.SequenceLearning?.Memory);

        // the head goes on to its place; Release hands the PAR back to what held it
        time.Pass(1.5);
        desk.Tick();
        Assert.Equal([200, 60], desk.GetOutput()[40..42]);
        Assert.True(desk.ReleaseLights([1], 0));
        Assert.Equal([0, 0, 0, 0], desk.GetOutput()[0..4]);
    }

    [Fact]
    public void WhatPresetsGaveComesBackToTheSameLightsWhateverNumbersTheProjectGivesThemAnew()
    {
        // three heads at 31, 41 and 51; the one that was number 2 was taken out of the patch, so they are 1, 3 and 4 here, and
        // 1, 2 and 3 once the project is read again: Continue ran the swing on the head after the one meant
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Head(1, 31), EffectRuleTests.Head(3, 41), EffectRuleTests.Head(4, 51)));
        foreach (int channel in new[] { 31, 32, 41, 42, 51, 52 })
            _desk.SetChannel(channel, 128);
        _desk.SetEffect(new Effect(1, "Pan swing", Effect.MovementKind, "pan") { Size = 40, Speed = 60, Spread = 0 });
        _desk.SetEffect(new Effect(2, "Tilt swing", Effect.MovementKind, "tilt") { Lights = [1, 3, 4], Size = 40, Speed = 60, Spread = 0 });
        _desk.SetEffectControl(2, "go", 1);
        _desk.GiveLiveEffect(1, [3]);
        _desk.GiveLights([4], ConsolePreset.PositionKind, [51, 52], [200, 90], 0, preset: 7);
        _time.Pass(0.25);
        _desk.Tick();
        byte[] output = _desk.GetOutput();
        Assert.Equal([128, 179, 200], [output[30], output[40], output[50]]);   // the ground: the head at 41 swings, the one at 51 has its place

        ShowState state = ThroughJson(_desk.TakeShowState());
        using var file = new MemoryStream();
        ProjectFormat.Write(file, _desk.GetProject().Content);
        var desk = new Desk(new ManualTime());
        desk.ReplaceProject(ProjectFormat.Read(new MemoryStream(file.ToArray())));
        Assert.Equal([1, 2, 3], desk.Stage.Lights.Select(light => light.Id));
        desk.RestoreShowState(state, soundFade: 0);

        Assert.Equal(output, desk.GetOutput());
        Assert.Equal([(1, [2])], desk.LiveEffects.Select(given => (given.Effect, given.Lights)));
        Assert.Equal([(7, [3])], desk.GivenPresets.Select(held => (held.Preset, held.Lights)));
        Assert.True(desk.ReleaseLights([3], 0));                                // and Release finds what stood under it
        Assert.Equal(128, desk.GetState().Channels[50]);
    }

    [Fact]
    public void ASequenceWhoseLearnWaitsForItsFirstGoIsKeptAndComesBackWaiting()
    {
        // held nowhere yet: a number without end, which JSON has no place for, stopped the whole state from being kept
        _desk.SetSequence(6, loop: true, [new Step(Step.Channel, 22, 255, 0, 1, 0), new Step(Step.Channel, 23, 255, 0, 1, 0)]);
        _desk.LearnSequence(6, true);
        _desk.SetChannel(1, 10);

        ShowState state = ThroughJson(_desk.TakeShowState());
        Assert.Null(state.SequenceLearn?.HoldAt);
        (Desk desk, _, _) = Restart();
        desk.RestoreShowState(state, soundFade: 0);
        Assert.Equal((6, 0), desk.SequenceLearning);
    }

    [Fact]
    public void ADeskWithNothingUpAndTheStackOffHasNothingToContinue()
    {
        _desk.AddStackStep(ChannelStep(1));
        Assert.Null(_desk.TakeShowState());

        _desk.SetChannel(4, 1);
        Assert.NotNull(_desk.TakeShowState());
    }

    [Fact]
    public void TheStackComesBackLiveWhereItStoodWithTheFadersAndTheOutputAsTheyWere()
    {
        _desk.SetUniverses(2);
        _desk.AddStackStep(ChannelStep(1));
        _desk.AddStackStep(ChannelStep(2, add: true));
        _desk.AddStackStep(ChannelStep(600, add: true));
        _desk.SetStackLive(true);
        _time.Pass(Desk.DoublePress);
        _desk.StackPlay();
        _desk.Tick();
        _time.Pass(Desk.DoublePress);
        _desk.StackPlay();
        _desk.Tick();
        _desk.SetChannel(9, 77);   // a hand on a fader too
        _desk.SetMaster(200);
        _desk.SetRate(on: false, 128);
        byte[] before = _desk.GetOutput();
        ShowState state = ThroughJson(_desk.TakeShowState());

        (Desk desk, _, _) = Restart();
        desk.RestoreShowState(state, soundFade: 1);
        Assert.Equal(before, desk.GetOutput());
        Playback playback = desk.GetPlayback();
        Assert.True(playback.Stack.Live);
        Assert.Equal("3.0", CueOf(desk, playback.Stack.CurrentId));
        Assert.Equal(["1.0", "2.0", "3.0"], playback.Stack.On.Select(id => CueOf(desk, id)));
        Assert.Equal((200, 128.0), (desk.GetState().Master, desk.GetState().Bpm));
        Assert.Throws<DeskException>(() => desk.SetChannelNote(1, "x"));   // live: locked again

        _time.Pass(Desk.DoublePress);
        desk.StackPlay();          // GO goes on from there: round to cue 1, which takes the rest down
        desk.Tick();
        Assert.Equal([200, 0], desk.GetOutput()[..2]);   // under the master at 200
    }

    [Fact]
    public void AFadeThatRanGoesOnFromWhereItStood()
    {
        _desk.AddStackStep(ChannelStep(1));
        _desk.AddStackStep(ChannelStep(2, up: 4));
        _desk.SetStackLive(true);
        _desk.Tick();
        _time.Pass(Desk.DoublePress);
        _desk.StackPlay();
        _time.Pass(1);
        _desk.Tick();
        byte[] before = _desk.GetOutput();
        Assert.InRange(before[1], 60, 70);   // a quarter of the way up
        ShowState state = ThroughJson(_desk.TakeShowState());

        (Desk desk, ManualTime time, _) = Restart();
        desk.RestoreShowState(state, soundFade: 1);
        desk.Tick();
        Assert.Equal(before[..2], desk.GetOutput()[..2]);   // as if no time had passed
        time.Pass(1.5);
        desk.Tick();
        Assert.InRange(desk.GetOutput()[1], 155, 165);       // 2.5 of 4 s
        time.Pass(1.5);
        desk.Tick();
        Assert.Equal([0, 255], desk.GetOutput()[..2]);
        Assert.Equal("holding", desk.GetPlayback().Stack.State);
    }

    [Fact]
    public void ASoundThatPlayedStartsAgainWhereItStoppedAndComesInOrStaysOff()
    {
        _desk.SetSound(new Sound(1, "Music", "music.wav", new string('a', 32)) { Seconds = 300 });
        _desk.AddStackStep(new Step(Step.SoundTarget, 1, 200, 0, 0, 0) { Continue = true });
        _desk.SetStackLive(true);
        _desk.Tick();
        _player.Position[0] = 42.5;
        _desk.Tick();
        ShowState state = ThroughJson(_desk.TakeShowState());

        (Desk desk, ManualTime time, PretendSoundPlayer player) = Restart();
        desk.RestoreShowState(state, soundFade: 1);
        time.Pass(0.5);
        desk.Tick();
        Assert.Equal(["start 1 at 42.5"], player.Calls.Where(call => !call.StartsWith("master", StringComparison.Ordinal)));
        Assert.InRange(desk.GetSoundPlayback(1).Level, 95, 105);   // half way up to 200 in 1 s
        time.Pass(0.6);
        desk.Tick();
        Assert.Equal(200, desk.GetSoundPlayback(1).Level);

        (Desk quiet, _, PretendSoundPlayer quietPlayer) = Restart();
        quiet.RestoreShowState(state, soundFade: StartOptions.SoundsOff);
        quiet.Tick();
        Assert.DoesNotContain(quietPlayer.Calls, call => call.StartsWith("start", StringComparison.Ordinal));
        Assert.Equal(0, quiet.GetSoundPlayback(1).Level);
        Assert.True(quiet.GetPlayback().Stack.Live);
    }

    [Fact]
    public void ASoundTheStackHadPausedStartsPausedAndGoesOnWithGo()
    {
        _desk.SetSound(new Sound(1, "Music", "music.wav", new string('a', 32)) { Seconds = 300 });
        _desk.AddStackStep(new Step(Step.SoundTarget, 1, 255, 0, 0, 0));
        _desk.SetStackLive(true);
        _desk.Tick();
        _player.Position[0] = 10;
        _desk.Tick();
        _desk.StackPause();
        ShowState state = ThroughJson(_desk.TakeShowState());

        (Desk desk, _, PretendSoundPlayer player) = Restart();
        desk.RestoreShowState(state, soundFade: 0);
        desk.Tick();
        Assert.Equal(["start 1 at 10", "pause 1"], player.Calls.Where(call => !call.StartsWith("master", StringComparison.Ordinal)));
        Assert.True(desk.GetPlayback().Stack.Paused);

        desk.StackPlay();
        Assert.Contains("resume 1", player.Calls);
    }

    [Fact]
    public void EffectsAndClocksGoOnInTheirCyclesFromWhereTheyStood()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Par()));
        _desk.SetEffect(new Effect(1, "Pulse", Effect.IntensityKind, "pulse") { Lights = [1], Speed = 60, Spread = 0 });
        _desk.SetEffectControl(1, "level", 100);
        _desk.SetConsole(new ConsolePlan([new ConsolePage("Opener", [new ConsoleControl(1, ConsoleControl.ClockKind, 1, 1, 3, 1) { Show = ConsoleControl.Since }])]));
        _desk.PressConsoleClock(1);
        _time.Pass(0.3);
        _desk.Tick();
        byte[] before = _desk.GetOutput();
        ShowState state = ThroughJson(_desk.TakeShowState());

        (Desk desk, ManualTime time, _) = Restart();
        desk.RestoreShowState(state, soundFade: 1);
        desk.Tick();
        Assert.Equal(before[0], desk.GetOutput()[0]);
        Assert.Equal(0.3, desk.GetConsoleClocks().Single().Seconds, 3);

        _time.Pass(0.2);
        _desk.Tick();
        time.Pass(0.2);
        desk.Tick();
        Assert.Equal(_desk.GetOutput()[0], desk.GetOutput()[0]);   // the same moment of the cycle
        Assert.Equal(0.5, desk.GetConsoleClocks().Single().Seconds, 3);
    }

    [Fact]
    public void AHeldOutputIsReleasedAtOnceOrWithTheLightComingBackIn()
    {
        _desk.SetChannel(1, 200);
        _desk.HoldOutput();
        Assert.True(_desk.OutputHeld);

        _desk.ReleaseOutput(fadeIn: 2);
        Assert.False(_desk.OutputHeld);
        Assert.Equal(0, _desk.GetOutput()[0]);
        _time.Pass(1);
        Assert.InRange(_desk.GetOutput()[0], 99, 101);
        Assert.True(_desk.Animating);
        _time.Pass(1);
        Assert.Equal(200, _desk.GetOutput()[0]);
        Assert.False(_desk.Animating);
    }

    [Fact]
    public void WhatTheProjectHasNoMoreIsLeftOut()
    {
        _desk.AddStackStep(ChannelStep(1));
        _desk.AddStackStep(ChannelStep(2));
        _desk.SetStackLive(true);
        _desk.StackPlay();
        _desk.Tick();
        ShowState state = ThroughJson(_desk.TakeShowState());
        state.Stack.Current = "9.0";
        state.Stack.On = ["9.0"];
        state.Effects.Add(new EffectRunState(5, true, 255, false, 0, 0, 0, 0, 30, 100, 100, 0, 0, 1));

        (Desk desk, _, _) = Restart();
        desk.RestoreShowState(state, soundFade: 1);
        Playback playback = desk.GetPlayback();
        Assert.True(playback.Stack.Live);
        Assert.Null(playback.Stack.CurrentId);
        Assert.Empty(playback.Stack.On);
        Assert.DoesNotContain(desk.GetState().Effects, effect => effect.Number == 5 && effect.Running);
    }
}
