namespace DmxBox.Tests.Stack;

/// <summary>
/// A cue that goes with the cue before it (Step.With): on the same GO, on top of what is on, Back going to before the
/// cue it goes with; and Update, which takes the channel faders the hand put up into the memory of the cue that is on,
/// also while the stack is live (the review's V9).
/// </summary>
public sealed class CueWithAndUpdateTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public CueWithAndUpdateTests()
    {
        _desk = new Desk(_time);
    }

    private static Step Cue(int channel, bool with = false) => new(Step.Channel, channel, 255, Up: 0, Wait: 0, Down: 0) { With = with };

    private int[] Lit(params int[] channels) => [.. channels.Select(channel => (int)_desk.GetOutput()[channel - 1])];

    private void Go()
    {
        _time.Pass(1);   // not a double press
        _desk.StackPlay();
        _desk.Tick();
    }

    [Fact]
    public void ACueThatGoesWithTheOneBeforeComesOnTheSameGoAndStaysOnWithIt()
    {
        _desk.AddStackStep(Cue(1));
        int second = _desk.AddStackStep(Cue(2));
        int third = _desk.AddStackStep(Cue(3, with: true));
        _desk.AddStackStep(Cue(4));
        _desk.SetStackLive(true);   // going live starts cue 1
        _desk.Tick();
        Assert.Equal([255, 0, 0, 0], Lit(1, 2, 3, 4));

        Go();   // cue 2, and cue 3 with it
        Assert.Equal([0, 255, 255, 0], Lit(1, 2, 3, 4));
        Assert.Equal(third, _desk.GetPlayback().Stack.CurrentId);
        Assert.Equal([second, third], _desk.GetPlayback().Stack.On);

        Go();   // cue 4 alone
        Assert.Equal([0, 0, 0, 255], Lit(1, 2, 3, 4));

        // Back: to cue 3, as GO left the stack there; again: to cue 1, not to cue 2, which would bring cue 3 straight back
        _desk.StackPrevious();
        _desk.Tick();
        Assert.Equal([0, 255, 255, 0], Lit(1, 2, 3, 4));
        _desk.StackPrevious();
        _desk.Tick();
        Assert.Equal([255, 0, 0, 0], Lit(1, 2, 3, 4));

        // Go to cue brings the cues that go with it too
        _desk.StackGoTo(second);
        _desk.Tick();
        Assert.Equal([0, 255, 255, 0], Lit(1, 2, 3, 4));
    }

    [Fact]
    public void BackPassesAGroupThatHasASkippedCueInside()
    {
        int first = _desk.AddStackStep(Cue(1));
        _desk.AddStackStep(Cue(2));
        int skipped = _desk.AddStackStep(Cue(3));
        int fourth = _desk.AddStackStep(Cue(4, with: true));
        _desk.SetStackStepDisabled(skipped, true);
        _desk.SetStackLive(true);
        _desk.Tick();
        Go();   // cue 2, and cue 4 with it
        Assert.Equal([0, 255, 0, 255], Lit(1, 2, 3, 4));
        Assert.Equal(fourth, _desk.GetPlayback().Stack.CurrentId);

        _desk.StackPrevious();   // not to cue 2, which would bring cue 4 straight back
        _desk.Tick();
        Assert.Equal(first, _desk.GetPlayback().Stack.CurrentId);
        Assert.Equal([255, 0, 0, 0], Lit(1, 2, 3, 4));
    }

    [Fact]
    public void ATickOnWithIsRefusedWhileTheCueHasAMomentOfASound()
    {
        // it dropped the moment without a word, and taking the tick away did not bring it back
        _desk.AddStackStep(Cue(1));
        int second = _desk.AddStackStep(Cue(2));
        _desk.SetStackStepAt(second, new SoundTime(1, 2));
        DeskException refused = Assert.Throws<DeskException>(() => _desk.UpdateStackStep(second, Cue(2, with: true)));
        Assert.Contains("comes at a moment of a sound", refused.Message, StringComparison.Ordinal);
        Assert.Equal(new SoundTime(1, 2), _desk.GetStack().Steps[1].At);

        _desk.SetStackStepAt(second, null);
        _desk.UpdateStackStep(second, Cue(2, with: true));
        Assert.True(_desk.GetStack().Steps[1].With);
    }

    [Fact]
    public void UpdateLeavesTheFadersThatACueOrAPresetMoved()
    {
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Par(address: 21)));
        _desk.SetChannel(1, 100);
        _desk.SaveMemory(1);
        _desk.SetChannel(1, 0);
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        _desk.AddStackStep(new Step(Step.Channel, 5, 200, Up: 0, Wait: 0, Down: 0) { Add = true });
        _desk.SetStackLive(true);
        Go();   // channel 5 on top of memory 1
        _desk.GiveLights([1], ConsolePreset.ColorKind, [21, 22], [255, 255], 0, preset: 4);
        _desk.Tick();
        Assert.Throws<DeskException>(() => _desk.UpdateCueMemory());   // nothing of the hand's is up

        _desk.SetChannel(2, 180);
        Assert.Equal([2], _desk.UpdateCueMemory().Taken.Keys);
        Assert.Equal([0, 0, 0, 0, 200], _desk.GetState().Channels.Take(5));   // the cue's fader stays up
        Assert.Equal([255, 255], _desk.GetState().Channels.Skip(20).Take(2));   // and the preset's
        Assert.Equal([100, 180, 0, 0, 0], _desk.GetMemoryLooks()[1].Take(5).Select(level => (int)level));

        _desk.SetChannel(5, 90);   // moved by hand since: the hand's
        Assert.Equal([5], _desk.UpdateCueMemory().Taken.Keys);
    }

    [Fact]
    public void OnlyACueOfTheStackGoesWithTheOneBeforeAndItHasNoMomentOfItsOwn()
    {
        Assert.Throws<DeskException>(() => _desk.AddSequenceStep(3, Cue(1, with: true)));
        Assert.Null((Cue(1, with: true) with { At = new SoundTime(1, 2) }).Checked().At);

        _desk.AddStackStep(Cue(1));
        int with = _desk.AddStackStep(Cue(2, with: true));
        Assert.True(_desk.GetStack().Steps[1].With);   // the pages get it
        Assert.Throws<DeskException>(() => _desk.SetStackStepAt(with, new SoundTime(1, 2)));

        // the file keeps it, as version 29
        using var file = new MemoryStream();
        ProjectFormat.Write(file, _desk.GetProject().Content);
        string text = System.Text.Encoding.UTF8.GetString(file.ToArray());
        Assert.Contains("\"with\": true", text, StringComparison.Ordinal);
        Assert.Contains("\"version\": 29", text, StringComparison.Ordinal);
        Assert.True(ProjectFormat.Read(new MemoryStream(file.ToArray())).Stack[1].Step.With);
    }

    [Fact]
    public void UpdateTakesTheChannelFadersIntoTheMemoryOfTheCueThatIsOnAndTheStageStaysAsItIs()
    {
        Assert.Throws<DeskException>(() => _desk.UpdateCueMemory());   // not live

        _desk.SetChannel(1, 100);
        _desk.SaveMemory(1);
        _desk.SetChannel(1, 0);
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        _desk.SetStackLive(true);
        _desk.Tick();
        Assert.Throws<DeskException>(() => _desk.UpdateCueMemory());   // no channel fader is up

        // the hand puts channel 2 up and channel 1 higher, live
        _desk.SetChannel(1, 150);
        _desk.SetChannel(2, 200);
        Assert.Equal([150, 200], Lit(1, 2));
        (int memory, IReadOnlyDictionary<int, byte> taken) = _desk.UpdateCueMemory();
        Assert.Equal(1, memory);
        Assert.Equal(new Dictionary<int, byte> { [1] = 150, [2] = 200 }, taken);
        _desk.Tick();
        Assert.Equal([150, 200], Lit(1, 2));                                         // the stage as it was
        Assert.Equal([0, 0], _desk.GetState().Channels.Take(2));                     // the faders back at zero
        Assert.Equal([150, 200], _desk.GetMemoryLooks()[1].Take(2).Select(level => (int)level));   // the memory has it
    }
}
