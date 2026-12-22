using DmxBox.Tests.Sounds;

namespace DmxBox.Tests.Sequences;

/// <summary>
/// The steps of a sequence as the stack has its cues: their numbers (+ after a step, moved, a number typed), a release
/// that follows its step, playing from a step, Learn with GO, a muted sound step, and the time of a sequence for the
/// timeline of the Sequences view.
/// </summary>
public sealed class SequenceStepsTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public SequenceStepsTests()
    {
        _desk = new Desk(_time);
    }

    private static Step Channel(int channel, double up = 0, double wait = 1) => new(Step.Channel, channel, 255, up, wait, 0);

    private Step[] Steps(int memory) => _desk.GetSequences()[memory].Steps;

    private string[] Numbers(int memory) => [.. Steps(memory).Select(step => step.Cue!)];

    private int[] Channels(int memory) => [.. Steps(memory).Select(step => step.Number)];

    [Fact]
    public void StepsAreNumberedAsTheStackNumbersItsCues()
    {
        // without numbers (a page or a file of before, a template): by their places
        _desk.SetSequence(3, loop: true, [Channel(1), Channel(2), Channel(3)]);
        Assert.Equal(["1.0", "2.0", "3.0"], Numbers(3));

        _desk.AddSequenceStep(3, Channel(4));                       // at the end: the next whole number
        Assert.Equal(["1.0", "2.0", "3.0", "4.0"], Numbers(3));

        Assert.Equal(2, _desk.AddSequenceStepAfter(3, 1, Channel(9)));   // + after 1.0: 1.1, right behind it
        Assert.Equal(["1.0", "1.1", "2.0", "3.0", "4.0"], Numbers(3));
        Assert.Equal([1, 9, 2, 3, 4], Channels(3));

        Assert.Equal(2, _desk.AddSequenceStepAfter(3, 1, Channel(8)));   // + after 1.0 again: the new one is 1.1, the old 1.1 gives way to 1.2
        Assert.Equal(["1.0", "1.1", "1.2", "2.0", "3.0", "4.0"], Numbers(3));
        Assert.Equal([1, 8, 9, 2, 3, 4], Channels(3));

        _desk.MoveSequenceStep(3, 6, 4);                           // 4.0 dragged behind 2.0: 2.1
        Assert.Equal(["1.0", "1.1", "1.2", "2.0", "2.1", "3.0"], Numbers(3));
        Assert.Equal([1, 8, 9, 2, 4, 3], Channels(3));

        _desk.RenumberSequenceStep(3, 1, "3.0");                   // 3.0 is taken: it gives way to 4.0
        Assert.Equal(["1.1", "1.2", "2.0", "2.1", "3.0", "4.0"], Numbers(3));
        Assert.Equal([8, 9, 2, 4, 1, 3], Channels(3));

        // numbers a page sends along with the steps are kept where they rise
        _desk.SetSequence(3, loop: true, [Channel(1) with { Cue = "0.5" }, Channel(2) with { Cue = "7" }]);
        Assert.Equal(["0.5", "7.0"], Numbers(3));
        Assert.Throws<DeskException>(() => _desk.RenumberSequenceStep(3, 3, "1.0"));   // no step 3
        Assert.Throws<DeskException>(() => _desk.RenumberSequenceStep(3, 1, "one"));
    }

    [Fact]
    public void AReleaseKeepsTheStepItTakesDownWhenTheStepsMove()
    {
        Step release = new(Step.Release, 1, 0, 0, 1, 1);
        _desk.SetSequence(4, loop: true, [Channel(1), Channel(2), release]);
        _desk.MoveSequenceStep(4, 1, 2);   // channel 1 goes behind channel 2: it is step 2 now
        Assert.Equal([2, 1, 2], Channels(4));   // the release names step 2 now, still channel 1
        Assert.True(Steps(4)[2].IsRelease);

        _desk.RenumberSequenceStep(4, 3, "0.5");   // the release to the top: channel 1 is step 3 now
        Assert.Equal([3, 2, 1], Channels(4));
    }

    [Fact]
    public void PlayingFromAStepRaisesTheMemoryAndGoesStraightToThatStep()
    {
        _desk.SetSequence(2, loop: true, [Channel(1, wait: 2), Channel(2, wait: 2), Channel(3, wait: 2)]);
        Assert.True(_desk.PlaySequenceFrom(2, 3));                // its fader was down: it goes up to full
        Assert.Equal(255, _desk.GetState().MemoryLevels[1]);
        Assert.Equal(3, _desk.GetPlayback().SequenceSteps[2]);
        Assert.Equal(255, _desk.GetOutput()[2]);

        _time.Pass(2.5);                                         // on as it goes: round and round
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[2]);
        Assert.False(_desk.PlaySequenceFrom(2, 2));               // running: it goes there at once
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[2]);
        Assert.Equal(2, _desk.GetPlayback().SequenceTimes[2]);   // two seconds into its round, where step 2 starts

        _desk.SetSequenceStepDisabled(2, 3, true);
        Assert.Throws<DeskException>(() => _desk.PlaySequenceFrom(2, 3));   // a skipped step cannot be gone to
    }

    [Fact]
    public void ASkippedStepLeavesTheStepThatPlaysWhereItIs()
    {
        // four steps of a second each, a second and a half in: step 2, half way
        _desk.SetSequence(2, loop: true, [Channel(1), Channel(2), Channel(3), Channel(4)]);
        _desk.SetMemoryLevel(2, 255);
        _time.Pass(1.5);
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[2]);

        // step 4 skipped: still step 2, still half way (the round's clock had stayed, and it jumped to step 1)
        _desk.SetSequenceStepDisabled(2, 4, true);
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[2]);
        _time.Pass(0.6);
        Assert.Equal(3, _desk.GetPlayback().SequenceSteps[2]);
        _time.Pass(1);
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[2]);   // round and round over three steps now

        // and taken back while step 1 plays: step 1 stays
        _time.Pass(0.3);
        _desk.SetSequenceStepDisabled(2, 4, false);
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[2]);
    }

    [Fact]
    public void LearnKeepsTheTimeItsStepStoodWhenTheTempoChanges()
    {
        _desk.SetSequence(5, loop: true, [Channel(1, up: 1, wait: 9), Channel(2, wait: 9), Channel(3, wait: 9)]);
        _desk.SetRate(true, 120);
        _desk.LearnSequence(5, true);
        _desk.SequenceGo(5);                                     // step 1 starts
        _time.Pass(4);
        _desk.SetRate(true, 90);                                 // the tempo changes while it stands (taps, Sound to light)
        _time.Pass(2);

        Assert.True(_desk.SequenceGo(5).Learned);
        Assert.Equal(5, Steps(5)[0].Wait);                       // stood 6 s, of which 1 to come up (the 4 s before were lost)
    }

    [Fact]
    public void LearnWaitsForGoWhoseFirstPressStartsTheFirstStepAndEachNextOneTimesAStep()
    {
        _desk.SetSequence(5, loop: true, [Channel(1, up: 1, wait: 9), Channel(2, wait: 9), Channel(3, wait: 9)]);
        _desk.LearnSequence(5, true);                            // nothing moves: the fader stays down
        Assert.Equal((5, 0), _desk.SequenceLearning);
        Assert.Equal(0, _desk.GetState().MemoryLevels[4]);
        _time.Pass(5);

        Desk.SequenceGoResult went = _desk.SequenceGo(5);        // the first GO: the fader up, step 1 starts now
        Assert.True(went.Raised);
        Assert.False(went.Learned);
        Assert.Equal((5, 1), _desk.SequenceLearning);
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[5]);

        _time.Pass(20);                                          // held at the end of step 1, however long
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[5]);
        Assert.Equal(20, _desk.GetPlayback().SequenceTimes[5]);   // the timeline goes on past the step's end

        Assert.True(_desk.SequenceGo(5).Learned);                // stood 20 s, of which 1 to come up: wait 19
        Assert.Equal(19, Steps(5)[0].Wait);
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[5]);   // and the next step comes now
        Assert.Equal((5, 2), _desk.SequenceLearning);

        _time.Pass(0.5);
        _desk.SequenceGo(5);
        Assert.Equal(0.5, Steps(5)[1].Wait);                     // shorter than it was
        _time.Pass(1.27);
        _desk.SequenceGo(5);                                     // the last step: Learn goes off
        Assert.Equal(1.3, Steps(5)[2].Wait);                     // to a tenth of a second, as every time of a step
        Assert.Null(_desk.SequenceLearning);
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[5]);   // a new round, by the times learned

        _time.Pass(20);
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[5]);
        Assert.False(_desk.SequenceGo(5).Learned);               // GO as on the stack: the next step now
        Assert.Equal(3, _desk.GetPlayback().SequenceSteps[5]);
        Assert.Equal(1.3, Steps(5)[2].Wait);
    }

    [Fact]
    public void LearnWhileItRunsMovesNothingUntilGoStartsItAgainAndIsNoneAtRandom()
    {
        _desk.SetSequence(6, loop: true, [Channel(1, wait: 2), Channel(2, wait: 2)]);
        _desk.SetMemoryLevel(6, 255);
        _time.Pass(3);                                           // step 2 stands, a second into it
        _desk.LearnSequence(6, true);
        Assert.Equal((6, 0), _desk.SequenceLearning);
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[6]);   // it changed nothing
        _time.Pass(0.5);
        Assert.False(_desk.SequenceGo(6).Raised);                // the first GO: step 1 again, now
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[6]);
        Assert.Equal((6, 1), _desk.SequenceLearning);
        Assert.Throws<DeskException>(() => _desk.SequenceNext(6));   // GO goes through it while it is learned

        _time.Pass(10);
        _desk.LearnSequence(6, false);                           // stops: on by its times from where it stood
        Assert.Null(_desk.SequenceLearning);
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[6]);
        _time.Pass(0.1);
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[6]);

        _desk.LearnSequence(6, true);
        _desk.SetMemoryLevel(6, 0);                              // the fader down ends it
        Assert.Null(_desk.SequenceLearning);

        _desk.SetSequence(6, new Sequence(true, [Channel(1), Channel(2)]) { Random = true });
        Assert.Throws<DeskException>(() => _desk.LearnSequence(6, true));
    }

    [Fact]
    public void ClearAndTheStackGoingLiveEndLearnAndPauseAsAFaderTakenDownDoes()
    {
        // Clear zeroes the faders at once, not one by one: Learn stayed on, the playback went out 30 times a second, and
        // with the stack live GO of that sequence was refused.
        _desk.SetSequence(6, loop: true, [Channel(1, wait: 2), Channel(2, wait: 2)]);
        _desk.SetMemoryLevel(6, 255);
        _desk.LearnSequence(6, true);
        _desk.SequenceGo(6);
        _time.Pass(1);
        _desk.SequenceGo(6);
        _desk.Clear();
        Assert.Null(_desk.SequenceLearning);
        Assert.False(_desk.Animating);

        _desk.SetMemoryLevel(6, 255);
        _desk.SequencePause(6);
        Assert.Equal([6], _desk.GetPlayback().SequencesPaused!);
        _desk.Clear();
        Assert.Null(_desk.GetPlayback().SequencesPaused);

        _desk.AddStackStep(new Step("channel", 1, 255, 0, 0, 0));
        _desk.SetMemoryLevel(6, 255);
        _desk.LearnSequence(6, true);
        _desk.SetStackLive(true);                                // every fader to zero
        Assert.Null(_desk.SequenceLearning);
    }

    [Fact]
    public void GoBackPauseAndNextGoThroughASequenceAsOnTheStack()
    {
        _desk.SetSequence(7, loop: true, [Channel(1, wait: 10), Channel(2, wait: 10), Channel(3, wait: 10)]);
        Assert.Throws<DeskException>(() => _desk.SequenceNext(7));   // it does not run: its fader is down
        Assert.Throws<DeskException>(() => _desk.SequencePause(7));

        Assert.True(_desk.SequenceGo(7).Raised);                 // GO starts it: its fader up, step 1
        Assert.Equal(255, _desk.GetState().MemoryLevels[6]);
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[7]);
        _time.Pass(2);
        _desk.SequenceGo(7);                                     // the next step, now
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[7]);
        Assert.Equal(10, _desk.GetPlayback().SequenceTimes[7]);

        _desk.SequencePause(7);                                  // it stands
        Assert.Equal([7], _desk.GetPlayback().SequencesPaused!);
        _time.Pass(30);
        Assert.Equal(10, _desk.GetPlayback().SequenceTimes[7]);
        _desk.SequenceNext(7);                                   // the step after, at once, and still paused
        Assert.Equal(3, _desk.GetPlayback().SequenceSteps[7]);
        Assert.Equal(20, _desk.GetPlayback().SequenceTimes[7]);
        _desk.SequenceGo(7);                                     // GO lets it go on
        Assert.Null(_desk.GetPlayback().SequencesPaused);
        _time.Pass(1);
        Assert.Equal(21, _desk.GetPlayback().SequenceTimes[7]);

        _desk.SequenceBack(7);                                   // the step before, at once
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[7]);
        Assert.Equal(10, _desk.GetPlayback().SequenceTimes[7]);
        _desk.SequenceBack(7);
        _desk.SequenceBack(7);                                   // from the first step round to the last
        Assert.Equal(3, _desk.GetPlayback().SequenceSteps[7]);

        _desk.SetMemoryLevel(7, 0);                              // the fader down: no pause is left
        Assert.Null(_desk.GetPlayback().SequencesPaused);

        // played once, the last step stays; GO goes round, from its first step again
        _desk.SetSequence(9, loop: false, [Channel(4, wait: 1), Channel(5, wait: 1)]);
        _desk.SetMemoryLevel(9, 255);
        _time.Pass(5);
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[9]);
        _desk.SequenceGo(9);
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[9]);
    }

    [Fact]
    public void NextAndBackGoAtOnceWhereGoTakesTheStepsTimes()
    {
        // step 1 takes 5 s to go down, step 2 2 s to come up
        _desk.SetSequence(8, loop: true, [new Step(Step.Channel, 1, 255, 0, 10, 5), new Step(Step.Channel, 2, 255, 2, 10, 5)]);
        _desk.SetMemoryLevel(8, 255);
        _time.Pass(1);
        Assert.Equal(255, _desk.GetOutput()[0]);

        _desk.SequenceNext(8);                                   // step 2 all the way up, step 1 gone at once
        Assert.Equal(0, _desk.GetOutput()[0]);
        Assert.Equal(255, _desk.GetOutput()[1]);

        _desk.SequenceBack(8);                                   // and back: step 1 up, step 2 gone at once
        Assert.Equal(255, _desk.GetOutput()[0]);
        Assert.Equal(0, _desk.GetOutput()[1]);

        _desk.SequenceGo(8);                                     // GO: step 2 comes up in its 2 s, step 1 goes in its 5
        Assert.Equal(0, _desk.GetOutput()[1]);
        Assert.Equal(255, _desk.GetOutput()[0]);
        _time.Pass(1);
        Assert.InRange(_desk.GetOutput()[1], 120, 135);          // half way up
        Assert.InRange(_desk.GetOutput()[0], 200, 210);          // a fifth of the way down
    }

    [Fact]
    public void AMutedSoundStepOfASequencePlaysItsSoundUnheard()
    {
        var player = new PretendSoundPlayer();
        _desk.UseSoundPlayer(player);
        _desk.SetSound(new Sound(1, "Thunder", "thunder.wav", new string('a', 32)) { Seconds = 10 });
        _desk.SetSequence(7, loop: false, [new Step(Step.SoundTarget, 1, 255, 0, 5, 0) with { Muted = true }]);
        Assert.True(Steps(7)[0].Muted);
        player.Calls.Clear();

        _desk.SetMemoryLevel(7, 255);
        _desk.Tick();
        Assert.Equal(["start 1"], player.Calls);                 // it runs, so its timing stays
        Assert.True(_desk.GetSoundPlayback(1).Muted);
        Assert.Equal(0, player.Levels[0]);                       // but nothing of it goes out

        // only a sound is muted: on any other step the mark is left out
        _desk.SetSequence(8, loop: false, [Channel(1) with { Muted = true }]);
        Assert.False(Steps(8)[0].Muted);
    }

    [Fact]
    public void TheFileKeepsNumbersThatAreNotThePlacesAndAMutedStepIsVersion23()
    {
        _desk.SetSequence(3, loop: true, [Channel(1), Channel(2)]);
        string plain = ProjectFormat.WriteText(_desk.GetProject().Content);
        Assert.DoesNotContain("\"cue\"", plain, StringComparison.Ordinal);   // 1.0 and 2.0: their places say it

        _desk.AddSequenceStepAfter(3, 1, Channel(9));
        _desk.SetSound(new Sound(1, "Rain", "rain.wav", new string('b', 32)) { Seconds = 10 });
        _desk.AddSequenceStep(3, new Step(Step.SoundTarget, 1, 255, 0, 1, 0) with { Muted = true });
        string text = ProjectFormat.WriteText(_desk.GetProject().Content);
        Assert.Contains("\"cue\": \"1.1\"", text, StringComparison.Ordinal);
        Assert.Contains("\"version\": 23", text, StringComparison.Ordinal);

        ProjectContent read = ProjectFormat.ReadText(text);
        Assert.Equal(["1.0", "1.1", "2.0", "3.0"], read.Sequences[2]!.Steps.Select(step => step.Cue));
        Assert.True(read.Sequences[2]!.Steps[3].Muted);

        var other = new Desk(_time);
        other.ReplaceProject(read);
        Assert.Equal([1, 9, 2, 1], other.GetSequences()[3].Steps.Select(step => step.Number));
    }
}
