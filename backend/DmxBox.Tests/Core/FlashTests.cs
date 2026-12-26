namespace DmxBox.Tests.Core;

/// <summary>
/// A flash of a console button: the page moves the faders, the desk keeps where they go back, for a page that goes
/// away with the finger still down.
/// </summary>
public sealed class FlashTests
{
    private readonly Desk _desk = new();

    [Fact]
    public void ThePageThatPutsItsFadersBackItselfLeavesNothingToPutBack()
    {
        _desk.HoldFlash("tablet", 7, [Memory(3, before: 80)]);
        _desk.SetMemoryLevel(3, 255);
        _desk.SetMemoryLevel(3, 80);
        _desk.LetFlashGo("tablet", 7);

        Assert.Empty(_desk.DropFlashes("tablet"));
    }

    [Fact]
    public void APageThatGoesAwayGetsItsOwnFlashesPutBackAndTheLastHeldFirst()
    {
        _desk.SetMemoryLevel(3, 80);
        _desk.HoldFlash("tablet", 7, [Memory(3, before: 80)]);
        _desk.SetMemoryLevel(3, 255);
        _desk.HoldFlash("tablet", 8, [Memory(3, before: 255), Channel(5, held: 200, before: 10)]);   // the same memory, at full already
        _desk.HoldFlash("phone", 9, [Memory(4, before: 0)]);

        FlashReturn[] back = _desk.DropFlashes("tablet");

        Assert.Equal([Memory(3, before: 255), Channel(5, held: 200, before: 10), Memory(3, before: 80)], back);
        Assert.Empty(_desk.DropFlashes("tablet"));
        Assert.Single(_desk.DropFlashes("phone"));
    }

    [Fact]
    public void AFaderThatAnotherHandMovedMeanwhileIsNotTheFlashsAnyMore()
    {
        FlashReturn flash = Memory(3, before: 80);
        _desk.SetMemoryLevel(3, 255);
        Assert.True(_desk.StillFlashed(flash));

        _desk.SetMemoryLevel(3, 0);   // the operator took it down at the PC, or Clear did

        Assert.False(_desk.StillFlashed(flash));
    }

    [Fact]
    public void AnEffectOrAChannelThatIsGoneIsNotPutBack()
    {
        Assert.False(_desk.StillFlashed(new FlashReturn("effect", 1, 100, 0)));
        Assert.False(_desk.StillFlashed(new FlashReturn("sound", 1, 100, 0)));

        _desk.SetUniverses(2);
        _desk.SetChannel(600, 200);
        Assert.True(_desk.StillFlashed(Channel(600, held: 200, before: 0)));
        _desk.SetUniverses(1);
        Assert.False(_desk.StillFlashed(Channel(600, held: 200, before: 0)));
    }

    [Theory]
    [InlineData("stage", 1, 255, 0, "A flash is for a channel, a memory, an effect or a sound, not \"stage\".")]
    [InlineData("memory", 0, 255, 0, "A flash has no memory 0.")]
    [InlineData("effect", 100000, 100, 0, "A flash has no effect 100000.")]
    [InlineData("sound", 1, 101, 0, "A flash of sound 1 has a level that no fader has.")]
    [InlineData("channel", 1, 255, double.NaN, "A flash of channel 1 has a level that no fader has.")]
    public void AFaderThatDoesNotExistIsRefused(string kind, int number, double held, double before, string message)
    {
        var refused = Assert.Throws<DeskException>(() => _desk.HoldFlash("tablet", 1, [new FlashReturn(kind, number, held, before)]));
        Assert.Equal(message, refused.Message);
    }

    private static FlashReturn Memory(int number, double before) => new(FlashReturn.Memory, number, 255, before);

    private static FlashReturn Channel(int number, double held, double before) => new(FlashReturn.Channel, number, held, before);
}
