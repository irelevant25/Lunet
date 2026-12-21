using System.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;

namespace DmxBox.Tests.Outputs;

/// <summary>
/// What the lights do as the desk program ends as it should, as Settings, Outputs says: hold the last look (at first),
/// or go out over a few seconds with the heads where they are, and stay dark while the outputs end.
/// </summary>
public sealed class ExitFadeTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("lumenet-exit-");

    public void Dispose()
    {
        try
        {
            _folder.Delete(recursive: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // A leftover folder in the temp directory is harmless.
        }
    }

    private string OptionsFile => Path.Combine(_folder.FullName, StartOptionsStore.FileName);

    [Fact]
    public void TheLightGoesOutOverTheTimeAndTheHeadsStayWhereTheyAre()
    {
        var time = new ManualTime();
        var desk = new Desk(time);
        desk.SetStage(new StagePlan(16, 10, [new StageLight(1, "Spot", 1, "PTD", null, 4, 4, 0)]));
        desk.SetChannel(1, 100);   // the pan
        desk.SetChannel(3, 200);   // the dimmer
        desk.Tick();
        Assert.False(desk.Animating);

        long before = desk.OutputChanges;
        desk.FadeOutForExit(2);
        Assert.True(desk.OutputChanges > before);   // the outputs read the desk at once
        Assert.True(desk.Animating);                // and the clock goes on telling them
        Assert.Equal(200, desk.GetOutput()[2]);

        time.Pass(1);
        byte[] half = desk.GetOutput();
        Assert.Equal(100, half[0]);
        Assert.InRange(half[2], 99, 101);

        time.Pass(1);
        Assert.Equal([100, 0], desk.GetOutput().Where((_, index) => index is 0 or 2).Select(level => (int)level));

        time.Pass(5);
        desk.SetChannel(3, 255);   // nothing brings the light back now
        Assert.Equal(0, desk.GetOutput()[2]);
        Assert.False(desk.Animating);
    }

    [Fact]
    public async Task TheServiceHoldsAtFirstAndWaitsForTheFadeWhenTheStartOptionsSaySo()
    {
        var desk = new Desk();
        var options = new StartOptionsStore(OptionsFile, NullLogger.Instance);
        var exit = new ExitFade(desk, options, NullLogger<ExitFade>.Instance);
        desk.SetChannel(1, 255);

        var clock = Stopwatch.StartNew();
        await exit.StopAsync(CancellationToken.None);   // hold, at first
        Assert.True(clock.Elapsed < TimeSpan.FromMilliseconds(500), $"Holding took {clock.Elapsed}.");
        Assert.Equal(255, desk.GetOutput()[0]);

        options.Set(options.Current with { ExitFade = 1 });
        clock.Restart();
        await exit.StopAsync(CancellationToken.None);
        Assert.True(clock.Elapsed >= TimeSpan.FromSeconds(1), $"The fade took {clock.Elapsed}.");
        Assert.Equal(0, desk.GetOutput()[0]);
    }

    [Fact]
    public async Task AHostThatWaitsNoLongerEndsTheWaitAndAHeldOutputIsNotFaded()
    {
        var desk = new Desk();
        var options = new StartOptionsStore(OptionsFile, NullLogger.Instance);
        options.Set(options.Current with { ExitFade = 5 });
        var exit = new ExitFade(desk, options, NullLogger<ExitFade>.Instance);
        desk.SetChannel(1, 255);

        using var hurry = new CancellationTokenSource(TimeSpan.FromMilliseconds(200));
        var clock = Stopwatch.StartNew();
        await exit.StopAsync(hurry.Token);
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(3), $"It waited {clock.Elapsed}.");

        // a desk that holds its output after a crash, waiting for the owner, sends nothing to fade
        var waiting = new Desk();
        waiting.HoldOutput();
        var held = new ExitFade(waiting, options, NullLogger<ExitFade>.Instance);
        clock.Restart();
        await held.StopAsync(CancellationToken.None);
        Assert.True(clock.Elapsed < TimeSpan.FromMilliseconds(500), $"It waited {clock.Elapsed}.");
    }

    [Fact]
    public void TheChoiceIsKeptForTheNextStartAndOtherTimesAreRefused()
    {
        var options = new StartOptionsStore(OptionsFile, NullLogger.Instance);
        Assert.Equal(0, options.Current.ExitFade);

        options.Set(options.Current with { ExitFade = 3 });
        Assert.Equal(3, new StartOptionsStore(OptionsFile, NullLogger.Instance).Current.ExitFade);
        Assert.Throws<DeskException>(() => options.Set(options.Current with { ExitFade = 4 }));
        Assert.Throws<DeskException>(() => options.Set(options.Current with { ExitFade = -1 }));
    }
}
