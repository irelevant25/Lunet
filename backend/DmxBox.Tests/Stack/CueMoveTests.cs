using DmxBox.Tests.Effects;

namespace DmxBox.Tests.Stack;

/// <summary>
/// A time for pan and tilt in a cue of the stack (Step.Move): where the cue's heads point glides from where they pointed
/// at GO, in 16 bits, while the other attributes jump as ever; it stands while the stack is paused, Back and Next jump,
/// and a cue without one jumps as before. Only a cue of the stack has one, and the file keeps it as version 27.
/// </summary>
public sealed class CueMoveTests
{
    // The spot of the effect tests at 61-67: pan, pan fine, tilt, tilt fine, dimmer, shutter, color wheel.
    private const int Pan = 61, Tilt = 63, Dimmer = 65, Wheel = 67;

    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public CueMoveTests()
    {
        _desk = new Desk(_time);
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot()));

        // memory 1 points the spot at 0x10/0x20 in white, memory 2 at 0x90/0xA0 in blue
        Store(1, pan: 0x10, tilt: 0x20, wheel: 5);
        Store(2, pan: 0x90, tilt: 0xA0, wheel: 25);
    }

    [Fact]
    public void ACueWithAMoveTimeGlidesItsHeadsIn16BitsAndTheRestJumps()
    {
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        _desk.AddStackStep(new Step(Step.Memory, 2, 255, Up: 0, Wait: 0, Down: 0) { Move = 2 });
        _desk.SetStackLive(true);   // going live starts cue 1
        _desk.Tick();
        Assert.Equal([0x10, 0, 0x20, 0], Head());

        _time.Pass(1);   // not a double press
        _desk.StackPlay();
        _desk.Tick();
        Assert.Equal([0x10, 0, 0x20, 0], Head());      // where it pointed at GO
        Assert.Equal(25, Out(Wheel));                   // the color wheel jumps to blue at once

        _time.Pass(0.3);                                // 0.15 of the way, in 16 bits: 0x1000 + 0x8000 * 0.15 = 0x2333
        _desk.Tick();
        Assert.Equal([0x23, 0x33, 0x33, 0x33], Head());

        _time.Pass(0.7);                                // half way
        _desk.Tick();
        Assert.Equal([0x50, 0, 0x60, 0], Head());

        _time.Pass(1.1);                                // there, and the glide is over
        _desk.Tick();
        Assert.Equal([0x90, 0, 0xA0, 0], Head());
        Assert.False(_desk.Animating);
    }

    [Fact]
    public void AGlideStandsWhileTheStackIsPausedAndBackJumps()
    {
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        _desk.AddStackStep(new Step(Step.Memory, 2, 255, Up: 0, Wait: 0, Down: 0) { Move = 2 });
        _desk.SetStackLive(true);
        _time.Pass(1);
        _desk.StackPlay();

        _time.Pass(1);
        _desk.StackPause();
        _desk.Tick();
        Assert.Equal([0x50, 0, 0x60, 0], Head());

        _time.Pass(5);                                  // paused: it stands half way
        _desk.Tick();
        Assert.Equal([0x50, 0, 0x60, 0], Head());

        _desk.StackPlay();                              // Play goes on from there
        _time.Pass(0.5);
        _desk.Tick();
        Assert.Equal([0x70, 0, 0x80, 0], Head());

        _desk.StackPrevious();                          // Back is at once: no glide
        _desk.Tick();
        Assert.Equal([0x10, 0, 0x20, 0], Head());
    }

    [Fact]
    public void AReleaseWithAMoveTimeGlidesTheHeadsBackWhileItsLightFades()
    {
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        int second = _desk.AddStackStep(new Step(Step.Memory, 2, 255, Up: 0, Wait: 0, Down: 0) { Add = true });
        _desk.AddStackStep(new Step(Step.Release, second, 0, Up: 0, Wait: 0, Down: 4) { Move = 2 });
        _desk.SetStackLive(true);
        _time.Pass(1);
        _desk.StackPlay();
        _desk.Tick();
        Assert.Equal([0x90, 0, 0xA0, 0], Head());

        _time.Pass(1);
        _desk.StackPlay();                              // the release: its light in 4 s, its heads in 2 s
        _desk.Tick();
        Assert.Equal([0x90, 0, 0xA0, 0], Head());
        _time.Pass(1);
        _desk.Tick();
        Assert.Equal([0x50, 0, 0x60, 0], Head());       // half way back to memory 1's
        _time.Pass(1.5);
        _desk.Tick();
        Assert.Equal([0x10, 0, 0x20, 0], Head());       // there, while memory 2's fader is still on its way down
        Assert.InRange(_desk.GetState().MemoryLevels[1], 1, 254);
        Assert.Equal(25, Out(Wheel));                   // its wheel stays until its light is out, as ever
        _time.Pass(2);
        _desk.Tick();
        Assert.Equal([0x10, 0, 0x20, 0], Head());
        Assert.Equal(5, Out(Wheel));

        _desk.StackPrevious();                          // memory 2 comes on again and points its heads again
        _desk.Tick();
        Assert.Equal([0x90, 0, 0xA0, 0], Head());
    }

    [Fact]
    public void NextAndACueWithoutAMoveTimeEndTheGlideOfTheCueBefore()
    {
        Store(3, pan: 0xD0, tilt: 0xE0, wheel: 45);
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        _desk.AddStackStep(new Step(Step.Memory, 2, 255, Up: 0, Wait: 0, Down: 0) { Move = 2 });
        _desk.AddStackStep(new Step(Step.Memory, 3, 255, Up: 0, Wait: 0, Down: 0));
        _desk.SetStackLive(true);
        foreach (bool next in new[] { true, false })
        {
            _time.Pass(1);
            _desk.StackPlay();
            _time.Pass(1);
            _desk.Tick();
            Assert.Equal([0x50, 0, 0x60, 0], Head());   // half way to cue 2

            if (next)
                _desk.StackNext();
            else
                _desk.StackPlay();
            _desk.Tick();
            Assert.Equal([0xD0, 0, 0xE0, 0], Head());   // cue 3 has no time for them: there at once
            _time.Pass(3);
            _desk.StackNext();                          // round to cue 1
            _desk.Tick();
        }
    }

    [Fact]
    public void AGlideThatPauseHoldsGoesOnFromThereWhenTheStackGoesOff()
    {
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        _desk.AddStackStep(new Step(Step.Memory, 2, 255, Up: 0, Wait: 0, Down: 0) { Move = 2 });
        _desk.SetStackLive(true);
        _time.Pass(1);
        _desk.StackPlay();
        _time.Pass(1);
        _desk.StackPause();
        _time.Pass(9);
        _desk.SetStackLive(false);
        _desk.Tick();
        Assert.Equal([0x50, 0, 0x60, 0], Head());
        _time.Pass(0.5);
        _desk.Tick();
        Assert.Equal([0x70, 0, 0x80, 0], Head());
    }

    [Fact]
    public void ACueWithoutAMoveTimeJumpsAsBefore()
    {
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        _desk.AddStackStep(new Step(Step.Memory, 2, 255, Up: 3, Wait: 0, Down: 0));
        _desk.SetStackLive(true);
        _time.Pass(1);
        _desk.StackPlay();
        _time.Pass(0.1);
        _desk.Tick();
        Assert.Equal([0x90, 0, 0xA0, 0], Head());
    }

    [Fact]
    public void ACueOfThePansOwnChannelWithAMoveTimeSetsItsFaderAndTheHeadGlides()
    {
        // without the move time the fader would take the cue's up time of 4 s, in 8 bits
        _desk.AddStackStep(new Step(Step.Memory, 1, 255, Up: 0, Wait: 0, Down: 0));
        _desk.AddStackStep(new Step(Step.Channel, Pan, 0x30, Up: 4, Wait: 0, Down: 0) { Add = true, Move = 1 });
        _desk.SetStackLive(true);
        _desk.Tick();
        _time.Pass(1);
        _desk.StackPlay();
        _desk.Tick();
        Assert.Equal(0x30, _desk.GetState().Channels[Pan - 1]);
        _time.Pass(0.5);
        _desk.Tick();
        Assert.Equal([0x20, 0, 0x20, 0], Head());     // half way from 0x10 to 0x30, the tilt stays
        _time.Pass(0.6);
        _desk.Tick();
        Assert.Equal([0x30, 0, 0x20, 0], Head());
    }

    [Fact]
    public void OnlyACueOfTheStackHasAMoveTimeAndTheFileKeepsIt()
    {
        // a step of a sequence has none; a cue of an effect or a sound points no head, and 0 is none
        Assert.Throws<DeskException>(() => _desk.AddSequenceStep(3, new Step(Step.Memory, 1, 255, 0, 1, 0) { Move = 1 }));
        Assert.Null((new Step(Step.EffectTarget, 1, 255, 0, 0, 0) { Move = 1 }).Checked().Move);
        Assert.Null((new Step(Step.Memory, 1, 255, 0, 0, 0) { Move = 0 }).Checked().Move);
        Assert.Equal(1.3, (new Step(Step.Memory, 1, 255, 0, 0, 0) { Move = 1.26 }).Checked().Move);
        Assert.Throws<DeskException>(() => (new Step(Step.Memory, 1, 255, 0, 0, 0) { Move = double.NaN }).Checked());
        Assert.Throws<DeskException>(() => (new Step(Step.Memory, 1, 255, 0, 0, 0) { Move = 1000 }).Checked());

        // the file keeps it, as version 27; a project without one stays at the version it was
        using var before = new MemoryStream();
        ProjectFormat.Write(before, _desk.GetProject().Content);
        Assert.DoesNotContain("\"version\": 27", System.Text.Encoding.UTF8.GetString(before.ToArray()), StringComparison.Ordinal);

        _desk.AddStackStep(new Step(Step.Memory, 2, 255, Up: 0, Wait: 0, Down: 0) { Move = 1.5 });
        Assert.Equal(1.5, _desk.GetStack().Steps[^1].Move);   // the pages get it with the stack
        using var file = new MemoryStream();
        ProjectFormat.Write(file, _desk.GetProject().Content);
        string text = System.Text.Encoding.UTF8.GetString(file.ToArray());
        Assert.Contains("\"move\": 1.5", text, StringComparison.Ordinal);
        Assert.Contains("\"version\": 27", text, StringComparison.Ordinal);
        Assert.Equal(1.5, ProjectFormat.Read(new MemoryStream(file.ToArray())).Stack[0].Step.Move);

        // a file whose step of a sequence has one is refused, as one that comes at a moment of a sound
        string WithSequence(string extra)
        {
            var project = System.Text.Json.Nodes.JsonNode.Parse(text)!.AsObject();
            project["sequences"] = System.Text.Json.Nodes.JsonNode.Parse($$"""
                [ { "number": 3, "steps": [ { "target": "memory", "number": 1, "value": 255, "up": 0, "wait": 1, "down": 0{{extra}} } ] } ]
                """);
            return project.ToJsonString();
        }

        Assert.Single(ProjectFormat.ReadText(WithSequence("")).Sequences[2]!.Steps);
        InvalidDataException refused = Assert.Throws<InvalidDataException>(() => ProjectFormat.ReadText(WithSequence(", \"move\": 1")));
        Assert.Contains("pan and tilt", refused.Message, StringComparison.Ordinal);
    }

    // Stores a look of the spot, its light full, in a memory, and takes the faders down again.
    private void Store(int memory, int pan, int tilt, int wheel)
    {
        _desk.SetChannel(Pan, pan);
        _desk.SetChannel(Tilt, tilt);
        _desk.SetChannel(Dimmer, 255);
        _desk.SetChannel(Wheel, wheel);
        _desk.SaveMemory(memory);
        foreach (int channel in new[] { Pan, Tilt, Dimmer, Wheel })
            _desk.SetChannel(channel, 0);
    }

    // The pan, its fine channel, the tilt and its fine channel as they go out.
    private int[] Head()
    {
        byte[] output = _desk.GetOutput();
        return [output[Pan - 1], output[Pan], output[Tilt - 1], output[Tilt]];
    }

    private int Out(int channel) => _desk.GetOutput()[channel - 1];
}
