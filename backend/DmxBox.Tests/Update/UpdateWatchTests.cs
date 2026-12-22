namespace DmxBox.Tests.Update;

/// <summary>
/// The watcher of an update of Lunet.exe: it waits for the new one's word that it runs, and puts the one before back
/// when the word does not come, or the new one ends first; and the word of the Lunet put back.
/// </summary>
public sealed class UpdateWatchTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("lumenet-update-");

    public void Dispose()
    {
        _folder.Delete(recursive: true);
    }

    // The watcher's wait on a pretend clock: each look of "said" and "ended" moves it on.
    private static (bool Said, int Looks) Wait(int saidAt, int endedAt, int limitLooks)
    {
        int looks = 0;
        TimeSpan now = TimeSpan.Zero;
        bool said = UpdateWatch.WaitForWord(
            () => looks >= saidAt,
            () => looks >= endedAt,
            UpdateWatch.LookEvery * limitLooks,
            () => now,
            pause =>
            {
                looks++;
                now += pause;
            });
        return (said, looks);
    }

    [Fact]
    public void TheWordOfTheNewOneEndsTheWatchAndItsEndOrTheTimeOutPutTheOldOneBack()
    {
        Assert.Equal((true, 3), Wait(saidAt: 3, endedAt: int.MaxValue, limitLooks: 100));     // it runs
        Assert.Equal((false, 2), Wait(saidAt: int.MaxValue, endedAt: 2, limitLooks: 100));    // it ended first
        Assert.Equal((false, 100), Wait(saidAt: int.MaxValue, endedAt: int.MaxValue, limitLooks: 100));   // it hangs
        Assert.Equal((true, 5), Wait(saidAt: 5, endedAt: 5, limitLooks: 100));                // the word at its very end counts
        Assert.Equal(TimeSpan.FromMinutes(2), UpdateWatch.ReadyLimit);
    }

    [Fact]
    public void PuttingBackTakesTheNewFileAwayAlsoWhileItIsHeldAMomentAndGivesTheOldOneItsName()
    {
        string exe = Path.Combine(_folder.FullName, "Lunet.exe");
        string old = exe + ".old";
        File.WriteAllText(exe, "new");
        File.WriteAllText(old, "old");

        // the new one's process still holds its file for a moment after it ended
        var held = new FileStream(exe, FileMode.Open, FileAccess.Read, FileShare.None);
        int pauses = 0;
        UpdateWatch.PutBack(old, exe, _ =>
        {
            if (++pauses == 3)
                held.Dispose();
        });

        held.Dispose();
        if (OperatingSystem.IsWindows())
            Assert.Equal(3, pauses);   // Linux deletes a file that is open at once
        Assert.Equal("old", File.ReadAllText(exe));
        Assert.False(File.Exists(old));
    }

    [Fact]
    public void TheLunetPutBackSaysSoToThePagesForTenMinutes()
    {
        Assert.Equal(
            "Lunet 0.1.99 did not start after the update, so Lunet 0.1.98 is back. Try the update again later, or tell its maker.",
            UpdateWatch.FellBackMessage("0.1.99", "0.1.98"));
        Assert.StartsWith("The new Lunet did not start", UpdateWatch.FellBackMessage("", "0.1.98"));

        var update = new AppUpdate(new HttpClient(), null, null, "0.1.98");
        Assert.Null(update.FellBack);
        update.TellFellBack("0.1.99");
        Assert.Equal(UpdateWatch.FellBackMessage("0.1.99", "0.1.98"), update.FellBack);
        Assert.Equal(@"Local\Lunet.Ready.42", UpdateWatch.ReadyName(42));
    }
}
