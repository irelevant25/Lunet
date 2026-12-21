using DmxBox.Tests.Effects;

namespace DmxBox.Tests.VirtualConsole;

/// <summary>
/// The fades of presets (<see cref="Desk.FadeChannels"/>): channel faders on their way at an even pace, a pan with
/// its fine channel as one value of 16 bits, a wheel and a shutter that jump, and the hand and Clear that end them.
/// </summary>
public sealed class PresetFadeTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public PresetFadeTests()
    {
        _desk = new Desk(_time);

        // a moving head from the library at 61-67: pan, its fine part, tilt, its fine part, dimmer, shutter, color wheel
        _desk.SetStage(EffectRuleTests.Plan(EffectRuleTests.Spot()));
    }

    private int[] Output(int from, int count) => [.. _desk.GetOutput().Skip(from - 1).Take(count).Select(level => (int)level)];

    private void Pass(double seconds)
    {
        _time.Pass(seconds);
        _desk.Tick();
    }

    [Fact]
    public void AFadeGoesAtAnEvenPaceAPanWithItsFineChannelAsOneValueAndAWheelJumps()
    {
        _desk.FadeChannels([61, 62, 65, 66, 67], [128, 0, 255, 8, 20], 2);
        Assert.True(_desk.Animating);
        Assert.Equal([8, 20], Output(66, 2));   // the shutter and the wheel at once

        Pass(1);   // half way: the pan at 16384 of 65535, the dimmer at half
        Assert.Equal([64, 0], Output(61, 2));
        Assert.Equal(128, Output(65, 1)[0]);

        Pass(1);
        Assert.Equal([128, 0], Output(61, 2));
        Assert.Equal(255, Output(65, 1)[0]);
        Assert.False(_desk.Animating);

        // 0 seconds: at once
        _desk.FadeChannels([65], [40], 0);
        Assert.Equal(40, Output(65, 1)[0]);
    }

    [Fact]
    public void TheHandAndClearEndAFade()
    {
        _desk.FadeChannels([65], [255], 4);
        Pass(1);
        _desk.SetChannel(65, 10);   // the hand wins
        Pass(1);
        Assert.Equal(10, Output(65, 1)[0]);

        _desk.FadeChannels([65], [255], 4);
        _desk.Clear();
        Pass(1);
        Assert.Equal(0, Output(65, 1)[0]);
        Assert.False(_desk.Animating);

        Assert.Throws<DeskException>(() => _desk.FadeChannels([65], [255], 61));
        Assert.Throws<DeskException>(() => _desk.FadeChannels([65, 66], [255], 1));
    }

    [Fact]
    public void APresetOfAColorOrAPositionKeepsItsTimeAndNoOtherHasOne()
    {
        ConsolePreset position = new ConsolePreset(1, "Drums", ConsolePreset.PositionKind) { Pan = 50, Tilt = 40, Time = 1.25 }.Checked("preset 1");
        Assert.Equal(1.3, position.Time);   // to a tenth of a second
        Assert.Equal(
            "Preset 2 has no time: only a color, a position and a release take one.",
            Assert.Throws<DeskException>(() => new ConsolePreset(2, "", ConsolePreset.StopKind) { Time = 1 }.Checked("preset 2")).Message);
        Assert.Equal(
            "Preset 3 takes 0 to 60 seconds, not 90.",
            Assert.Throws<DeskException>(() => new ConsolePreset(3, "", ConsolePreset.ColorKind) { Color = "#ff0000", Time = 90 }.Checked("preset 3")).Message);
    }
}
