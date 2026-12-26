using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DmxBox.Tests.Logging;

/// <summary>
/// The log in files, a week of it, and the faults of the desk program's own work told to every page: what is
/// left to go by after a crash in a show, and how the operator learns that something failed.
/// </summary>
public sealed class LogTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("lumenet-log-");

    public void Dispose()
    {
        _folder.Delete(recursive: true);
    }

    [Fact]
    public void TheLogGoesIntoAFileForEachDayAndAWeekOfThemIsKept()
    {
        DateTime now = new(2026, 12, 1, 20, 15, 0);
        using var log = new LogFile(_folder.FullName, () => now);
        ILogger boxes = ((ILoggerProvider)log).CreateLogger("DmxBox.Server.Boxes.BoxLink");
        boxes.LogWarning("The box at {Host} is not connected.", "10.1.1.1");

        string first = Path.Combine(_folder.FullName, "lunet-2026-12-01.log");
        Assert.Contains("2026-12-01 20:15:00.000 WARNING BoxLink: The box at 10.1.1.1 is not connected.", ReadShared(first), StringComparison.Ordinal);

        for (int day = 1; day <= 7; day++)
        {
            now = now.AddDays(1);
            boxes.LogInformation("Day {Day}", day);
        }

        Assert.False(File.Exists(first));             // eight days ago: gone
        Assert.Equal(7, log.Files().Length);
        Assert.EndsWith("lunet-2026-12-08.log", log.Files()[^1], StringComparison.Ordinal);
    }

    [Fact]
    public void ADayThatFillsItsFileSaysSoAndTheNextDayWritesAgain()
    {
        DateTime now = new(2026, 12, 1, 20, 15, 0);
        using var log = new LogFile(_folder.FullName, () => now, most: 1 << 20);
        for (int line = 0; line < 400; line++)
            log.Write(LogLevel.Warning, "Test", new string('x', 6000));

        string file = Assert.Single(log.Files());
        Assert.InRange(new FileInfo(file).Length, 1 << 20, (1 << 20) + 7000);
        Assert.EndsWith("The log of this day is full (1 MB): nothing more of it is written.", ReadShared(file).TrimEnd(), StringComparison.Ordinal);

        now = now.AddDays(1);
        log.Write(LogLevel.Warning, "Test", "the next day");
        Assert.Contains("the next day", ReadShared(log.Files()[^1]), StringComparison.Ordinal);
    }

    [Fact]
    public void RefusedRequestsAreWrittenTenAMinuteAndTheRestCounted()
    {
        using var lines = new RecordingLog();
        long now = 0;
        var refusals = new RefusalLog(lines.CreateLogger("Test"), () => now);
        for (int request = 0; request < 4000; request++)
            refusals.Say($"Refused {RefusalLog.Short("/" + new string('a', 6000))}");

        Assert.Equal(RefusalLog.MostInARound, lines.Entries.Count);
        Assert.All(lines.Entries, entry => Assert.True(entry.Message.Length < 250));
        Assert.Contains("only counted", lines.Entries[^1].Message, StringComparison.Ordinal);

        now = 60_000;
        refusals.Say("Refused again");
        Assert.Equal(["3990 more requests were refused since.", "Refused again"], lines.Entries.Skip(RefusalLog.MostInARound).Select(entry => entry.Message));
    }

    [Fact]
    public void AnErrorIsWrittenWithItsTrace()
    {
        using var log = new LogFile(_folder.FullName);
        ILogger clock = ((ILoggerProvider)log).CreateLogger("DmxBox.Server.Core.DeskClock");
        clock.LogError(new InvalidOperationException("broken"), "A round of the desk clock failed.");

        string text = ReadShared(Assert.Single(log.Files()));
        Assert.Contains("ERROR DeskClock: A round of the desk clock failed.", text, StringComparison.Ordinal);
        Assert.Contains("System.InvalidOperationException: broken", text, StringComparison.Ordinal);
    }

    [Fact]
    public void AFolderThatCannotBeWrittenLosesTheLinesButNothingElse()
    {
        string blocked = Path.Combine(_folder.FullName, "blocked");
        File.WriteAllText(blocked, "a file where the folder would be");
        using var log = new LogFile(blocked);
        log.Write(LogLevel.Information, "Lunet", "Nowhere to go.");   // no error
        Assert.Empty(log.Files());
    }

    [Fact]
    public void AFaultOfTheDeskProgramGoesToEveryPageOnceAMinute()
    {
        var pages = new RecordingClient();
        long now = 0;
        ILoggerProvider faults = new PageFaults(() => pages, () => now);
        ILogger autosave = faults.CreateLogger("DmxBox.Server.Projects.Autosave");
        autosave.LogError(new InvalidOperationException("no room"), "The unsaved work could not be kept in {File}.", "a.json");
        autosave.LogError(new InvalidOperationException("no room"), "The unsaved work could not be kept in {File}.", "a.json");
        Assert.Equal(["The unsaved work could not be kept in a.json: no room"], pages.Faults);

        now += 61_000;
        autosave.LogError(new InvalidOperationException("no room"), "The unsaved work could not be kept in {File}.", "a.json");
        Assert.Equal(2, pages.Faults.Count);

        // Warnings and refusals are no faults; a hub call that failed is told to its own page; other programs'
        // lines are theirs. The host's own line about a background service that failed counts.
        autosave.LogWarning("Not a fault.");
        autosave.LogInformation("Refused SetChannel: out of range.");
        faults.CreateLogger("DmxBox.Server.Api.DeskHub").LogError(new InvalidOperationException("x"), "SetChannel failed.");
        faults.CreateLogger("Microsoft.AspNetCore.Server.Kestrel").LogError("Not ours.");
        Assert.Equal(2, pages.Faults.Count);

        faults.CreateLogger("Microsoft.Extensions.Hosting.Internal.Host").LogError(new InvalidOperationException("boom"), "BackgroundService failed");
        Assert.Equal("BackgroundService failed: boom", pages.Faults[^1]);
    }

    [Fact]
    public async Task TheDeskProgramKeepsItsLogBesideTheAutosaveAndGoesOnWhenWorkInTheBackgroundFails()
    {
        await using TestServer server = await TestServer.StartAsync();
        HostOptions host = server.Services.GetRequiredService<IOptions<HostOptions>>().Value;
        Assert.Equal(BackgroundServiceExceptionBehavior.Ignore, host.BackgroundServiceExceptionBehavior);

        LogFile log = server.Services.GetRequiredService<LogFile>();
        Assert.Equal(Path.Combine(server.ProjectsFolder, LogFile.FolderName), log.Folder);
        server.Services.GetRequiredService<ILogger<LogTests>>().LogInformation("A line for the file.");
        Assert.Contains("A line for the file.", ReadShared(Assert.Single(log.Files())), StringComparison.Ordinal);
    }

    [Fact]
    public async Task AReportHoldsTheLogTheVersionsAndTheOpenProject()
    {
        await using TestServer server = await TestServer.StartAsync();
        server.Services.GetRequiredService<ILogger<LogTests>>().LogWarning("Something to find in the report.");
        using HttpClient http = server.CreateHttpClient();

        using HttpResponseMessage answer = await http.GetAsync("/api/report");
        Assert.Equal("application/zip", answer.Content.Headers.ContentType?.MediaType);
        Assert.StartsWith("Lunet report ", answer.Content.Headers.ContentDisposition?.FileName?.Trim('"'), StringComparison.Ordinal);

        using var zip = new System.IO.Compression.ZipArchive(await answer.Content.ReadAsStreamAsync());
        Assert.Equal(["about.txt", "project.json"], zip.Entries.Take(2).Select(entry => entry.FullName));
        string about = new StreamReader(zip.GetEntry("about.txt")!.Open()).ReadToEnd();
        Assert.Contains($"Lunet {TestServer.Version}", about, StringComparison.Ordinal);
        Assert.Contains("Project: Untitled", about, StringComparison.Ordinal);
        Assert.Contains("\"format\": \"lumenet-project\"", new StreamReader(zip.GetEntry("project.json")!.Open()).ReadToEnd(), StringComparison.Ordinal);
        System.IO.Compression.ZipArchiveEntry log = Assert.Single(zip.Entries, entry => entry.FullName.StartsWith("logs/lunet-", StringComparison.Ordinal));
        Assert.Contains("Something to find in the report.", new StreamReader(log.Open()).ReadToEnd(), StringComparison.Ordinal);
    }

    // The log keeps its file open while it runs: read it as another program would.
    private static string ReadShared(string file)
    {
        using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}
