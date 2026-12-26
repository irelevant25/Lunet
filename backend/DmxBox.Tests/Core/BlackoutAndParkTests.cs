namespace DmxBox.Tests.Core;

/// <summary>
/// Black out that fades over a time of the PC's choosing, both ways, and channels parked at a level of their own (the
/// house lights, a work light), which the faders, Black out, Clear and the master leave alone.
/// </summary>
public sealed class BlackoutAndParkTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public BlackoutAndParkTests()
    {
        _desk = new Desk(_time);
    }

    private int Out(int channel) => _desk.GetOutput()[channel - 1];

    [Fact]
    public void BlackOutFadesOverItsTimeBothWaysAndMovesTheDeskMeanwhile()
    {
        _desk.BlackoutFade = 2;
        _desk.SetChannel(1, 200);
        Assert.False(_desk.Animating);

        _desk.SetBlackout(true);
        Assert.True(_desk.Animating);
        _time.Pass(1);
        Assert.InRange(Out(1), 98, 102);                 // half way down
        _time.Pass(1);
        Assert.Equal(0, Out(1));
        Assert.False(_desk.Animating);

        _desk.SetBlackout(false);                        // and back up in the same time
        _time.Pass(0.5);
        Assert.InRange(Out(1), 48, 52);
        _desk.SetBlackout(true);                         // turned again on its way: down from where it is
        _time.Pass(0.25);
        Assert.InRange(Out(1), 23, 27);
        _time.Pass(1);
        Assert.Equal(0, Out(1));

        _desk.BlackoutFade = 0;                          // at once, as at first
        _desk.SetBlackout(false);
        Assert.Equal(200, Out(1));
    }

    [Fact]
    public void EveryTickOfBlackOutsFadeIsAChangeForTheOutputs()
    {
        // the outputs read the desk when this count moves, and else once a second: the light went out in steps of a second
        _desk.BlackoutFade = 2;
        _desk.SetChannel(1, 200);
        _desk.Tick();
        _desk.Tick();
        foreach (bool dark in new[] { true, false })
        {
            _desk.SetBlackout(dark);
            long last = _desk.OutputChanges;
            for (int tick = 0; tick < 20; tick++)
            {
                _time.Pass(0.1);
                _desk.Tick();
                Assert.True(_desk.OutputChanges > last);
                last = _desk.OutputChanges;
            }

            _desk.Tick();                                // one more after the last step, then rest
            last = _desk.OutputChanges;
            _desk.Tick();
            Assert.Equal(last, _desk.OutputChanges);
            Assert.Equal(dark ? 0 : 200, Out(1));
        }
    }

    [Fact]
    public void AParkedChannelHoldsItsLevelWhateverTheFadersBlackOutClearAndTheMasterDo()
    {
        _desk.SetParked(new Dictionary<int, byte> { [4] = 150 });   // channel 5, the house lights
        Assert.Equal(150, Out(5));

        _desk.SetChannel(5, 255);
        Assert.Equal(150, Out(5));
        _desk.SetBlackout(true);
        Assert.Equal(150, Out(5));
        _desk.SetBlackout(false);
        _desk.SetMaster(0);
        Assert.Equal(150, Out(5));
        _desk.SetMaster(255);
        _desk.Clear();
        Assert.Equal(150, Out(5));

        _desk.SetParked(new Dictionary<int, byte>());   // let go: the fader gives it again (it was cleared)
        Assert.Equal(0, Out(5));
    }

    [Fact]
    public void TheOptionsTakeTheParkedChannelsWrittenTheOneWayAndRefuseOthers()
    {
        StartOptions options = (StartOptions.Default with { BlackoutFade = 3, Parked = " 13=255;12 = 150 " }).Checked();
        Assert.Equal("12=150, 13=255", options.Parked);
        Assert.Equal(new Dictionary<int, byte> { [11] = 150, [12] = 255 }, options.ParkedChannels());

        Assert.Throws<DeskException>(() => (StartOptions.Default with { Parked = "12" }).Checked());
        Assert.Throws<DeskException>(() => (StartOptions.Default with { Parked = "0=10" }).Checked());
        Assert.Throws<DeskException>(() => (StartOptions.Default with { Parked = "12=256" }).Checked());
        Assert.Throws<DeskException>(() => (StartOptions.Default with { BlackoutFade = 4 }).Checked());
    }
}
