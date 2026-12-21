using System.Diagnostics;

namespace DmxBox.Tests.Effects;

/// <summary>
/// What a big frame costs: an effect's frame is worked out under the desk's lock, 30 times a second and more, so a
/// rig far bigger than a club's must still leave the lock free nearly all the time. Before, each color's text was read
/// again for every pixel of every frame, and a drawn way built again for every head.
/// </summary>
public sealed class EffectCostTests
{
    [Fact]
    public void AFrameOf600CellsAnd12PatternLayersTakesAFewMillisecondsAtMost()
    {
        var time = new ManualTime();
        var desk = new Desk(time);
        desk.SetUniverses(4);

        // 34 bars of 6 cells of red, green and blue (18 channels each, 28 to a universe): 612 cells, across the stage
        StageLight[] bars = [.. Enumerable.Range(1, 34).Select(id =>
            new StageLight(id, $"Bar {id}", 1 + (((id - 1) / 28) * Desk.UniverseSize) + (((id - 1) % 28) * 18), "RGBRGBRGBRGBRGBRGB", null, (id % 16) + 0.5, 2 + (id / 16), 0))];
        desk.SetStage(EffectRuleTests.Plan(bars));

        // three effects of four pattern layers each (an effect has at most four): twelve layers on every cell
        string[] shapes = ["gradient", "ripple", "plasma", "rainbow", "bars", "sparkle", "wipe", "checker", "spiral", "fire", "rain", "plasma"];
        int[] all = [.. bars.Select(bar => bar.Id)];
        string[] colors = ["#ff0000", "#00ff00", "#0000ff", "#ffffff"];
        for (int number = 1; number <= 3; number++)
        {
            string[] own = shapes[((number - 1) * 4)..(number * 4)];
            desk.SetEffect(new Effect(number, $"Busy {number}", Effect.PixelKind, own[0])
            {
                Colors = colors,
                Lights = all,
                Layers = [.. own[1..].Select(shape => new Effect(number, "", Effect.PixelKind, shape) { Colors = colors, Lights = all })],
            });
            desk.SetEffectControl(number, "go", 1);
        }

        desk.GetOutput();   // the rigs are found once

        var clock = Stopwatch.StartNew();
        const int frames = 30;
        for (int frame = 0; frame < frames; frame++)
        {
            time.Pass(1 / 30.0);
            desk.GetOutput();
        }

        double each = clock.Elapsed.TotalMilliseconds / frames;
        Assert.True(each < 25, $"A frame took {each:0.0} ms: the clock ticks every 33 ms, and the outputs and pages wait for the lock.");
    }
}
