namespace DmxBox.Tests.Core;

/// <summary>
/// The frame of the outputs: worked out once and handed to every output that reads within its life with no change
/// between, so that every universe shows the same moment and the work under the desk's lock is done once.
/// </summary>
public sealed class OutputFrameTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public OutputFrameTests()
    {
        _desk = new Desk(_time);
    }

    [Fact]
    public void ItIsTheDesksOutputAndACopyTheCallerMayKeep()
    {
        _desk.SetChannel(1, 100);
        byte[] frame = _desk.OutputFrame();
        Assert.Equal(_desk.GetOutput(), frame);

        frame[0] = 7;
        Assert.Equal(100, _desk.OutputFrame()[0]);
    }

    [Fact]
    public void OneFrameServesWithinItsLifeAndAChangeOrTheEndOfItsLifeWorksItOutAnew()
    {
        // The light going out as the desk program ends moves with time alone, between two ticks of the clock.
        _desk.SetChannel(1, 200);
        _desk.FadeOutForExit(1);
        Assert.Equal(200, _desk.OutputFrame()[0]);

        _time.Pass(0.01);   // within its life, no change: the same frame, the same moment for every output
        Assert.Equal(200, _desk.OutputFrame()[0]);
        Assert.True(_desk.GetOutput()[0] < 200);

        _time.Pass(Desk.FrameLife.TotalSeconds);
        Assert.Equal(_desk.GetOutput()[0], _desk.OutputFrame()[0]);

        _desk.SetChannel(2, 50);   // a change: at once
        Assert.Equal(_desk.GetOutput()[1], _desk.OutputFrame()[1]);
    }
}
