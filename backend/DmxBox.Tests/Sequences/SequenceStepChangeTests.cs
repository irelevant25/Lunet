namespace DmxBox.Tests.Sequences;

/// <summary>
/// One step of a sequence changed or taken out, named by its number (UpdateSequenceStep, DeleteSequenceStep): the number
/// stays with its step while others come and go, a running sequence goes on with the step that plays in its place, and
/// Learn goes on. Storing the whole sequence for a change of one field started it again and ended Learn (the review's V7).
/// </summary>
public sealed class SequenceStepChangeTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public SequenceStepChangeTests()
    {
        _desk = new Desk(_time);
    }

    private static Step Channel(int channel, double up = 0, double wait = 1, int value = 255) => new(Step.Channel, channel, value, up, wait, 0);

    private Step[] Steps(int memory) => _desk.GetSequences()[memory].Steps;

    [Fact]
    public void AChangeOfOneStepKeepsARunningSequenceWhereItIs()
    {
        _desk.SetSequence(2, loop: true, [Channel(1), Channel(2), Channel(3), Channel(4)]);
        _desk.SetMemoryLevel(2, 255);
        _time.Pass(1.5);
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[2]);
        Assert.Equal(1.5, _desk.GetPlayback().SequenceTimes[2]);

        // the wait of step 4 trimmed, the value of step 3 changed: step 2 plays on where it was
        Assert.True(_desk.UpdateSequenceStep(2, "4.0", Channel(4, wait: 0.5)));
        Assert.True(_desk.UpdateSequenceStep(2, "3.0", Channel(3, value: 100)));
        Assert.Equal(2, _desk.GetPlayback().SequenceSteps[2]);
        Assert.Equal(1.5, _desk.GetPlayback().SequenceTimes[2]);
        Assert.Equal(["1.0", "2.0", "3.0", "4.0"], Steps(2).Select(step => step.Cue));
        Assert.Equal(0.5, Steps(2)[3].Wait);
        Assert.Equal(100, Steps(2)[2].Value);

        _time.Pass(0.6);   // on into step 3, with its new value
        Assert.Equal(3, _desk.GetPlayback().SequenceSteps[2]);
        Assert.Equal(100, _desk.GetOutput()[2]);

        // the same again changes nothing
        Assert.False(_desk.UpdateSequenceStep(2, "3.0", Channel(3, value: 100)));
    }

    [Fact]
    public void AStepIsNamedByItsNumberSoAChangeNeverLandsOnAnotherStep()
    {
        _desk.SetSequence(3, loop: true, [Channel(1), Channel(2), Channel(3)]);

        // another page puts a step in before step 2.0 meanwhile: "2.0" still names channel 2
        _desk.AddSequenceStepAfter(3, 1, Channel(9));
        Assert.Equal(["1.0", "1.1", "2.0", "3.0"], Steps(3).Select(step => step.Cue));
        _desk.UpdateSequenceStep(3, "2.0", Channel(2, value: 50));
        Assert.Equal([255, 255, 50, 255], Steps(3).Select(step => step.Value));

        // a number the sequence does not have, or no number at all, is refused
        DeskException gone = Assert.Throws<DeskException>(() => _desk.UpdateSequenceStep(3, "7.0", Channel(7)));
        Assert.Contains("no step 7.0", gone.Message, StringComparison.Ordinal);
        Assert.Throws<DeskException>(() => _desk.UpdateSequenceStep(3, "soon", Channel(7)));
        Assert.Throws<DeskException>(() => _desk.UpdateSequenceStep(4, "1.0", Channel(7)));   // no sequence there

        // only what a sequence's step may have: no moment of a sound, no time for pan and tilt
        Assert.Throws<DeskException>(() => _desk.UpdateSequenceStep(3, "1.0", Channel(1) with { Move = 2 }));
    }

    [Fact]
    public void LearnGoesOnThroughAChangeOfAStep()
    {
        _desk.SetSequence(5, loop: true, [Channel(1), Channel(2), Channel(3)]);
        _desk.LearnSequence(5, true);
        Assert.Equal((5, 0), _desk.SequenceLearning);

        _desk.UpdateSequenceStep(5, "2.0", Channel(2, value: 80));
        Assert.Equal((5, 0), _desk.SequenceLearning);
    }

    [Fact]
    public void AStepTakenOutLeavesTheOthersWhereTheyAreAndItsReleasesReleaseNothing()
    {
        Step releaseOf2 = new(Step.Release, 2, 0, 0, 1, 0);
        Step releaseOf4 = new(Step.Release, 4, 0, 0, 1, 0);
        _desk.SetSequence(6, loop: true, [Channel(1), Channel(2), Channel(3), Channel(4), releaseOf2, releaseOf4]);
        _desk.SetMemoryLevel(6, 255);
        _time.Pass(3.5);
        Assert.Equal(4, _desk.GetPlayback().SequenceSteps[6]);

        // step 2 goes: step 4 (now the third) plays on where it was, the release of 2 releases nothing, that of 4 follows it
        _desk.DeleteSequenceStep(6, "2.0");
        Assert.Equal(["1.0", "3.0", "4.0", "5.0", "6.0"], Steps(6).Select(step => step.Cue));
        Assert.Equal([1, 3, 4, 0, 3], Steps(6).Select(step => step.Number));
        Assert.Equal(3, _desk.GetPlayback().SequenceSteps[6]);

        // the step that plays taken out: the sequence starts again
        _desk.DeleteSequenceStep(6, "4.0");
        Assert.Equal(1, _desk.GetPlayback().SequenceSteps[6]);
        Assert.Equal(0, _desk.GetPlayback().SequenceTimes[6]);
        Assert.Throws<DeskException>(() => _desk.DeleteSequenceStep(6, "4.0"));
    }

    [Fact]
    public void NeitherChangesWhileTheStackIsLive()
    {
        _desk.SetSequence(2, loop: true, [Channel(1), Channel(2)]);
        _desk.AddStackStep(new Step(Step.Channel, 9, 255, 0, 0, 0));
        _desk.SetStackLive(true);
        Assert.Throws<DeskException>(() => _desk.UpdateSequenceStep(2, "1.0", Channel(1, value: 10)));
        Assert.Throws<DeskException>(() => _desk.DeleteSequenceStep(2, "1.0"));
    }
}
