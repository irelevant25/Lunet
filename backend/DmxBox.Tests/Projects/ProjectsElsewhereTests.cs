using System.IO.Compression;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;

namespace DmxBox.Tests.Projects;

/// <summary>
/// Projects from anywhere: a file opened through Windows' Open window keeps its place and saves back there, the
/// list of recent ones, how a start and the autosave find such a file again (only one the owner opened), and Open
/// file on the PC only. A pretend Open window answers: never Windows' real one.
/// </summary>
public sealed class ProjectsElsewhereTests : IDisposable
{
    private readonly DirectoryInfo _root = Directory.CreateTempSubdirectory("lumenet-elsewhere-");

    private string Projects => Path.Combine(_root.FullName, "projects");

    private string Data => Path.Combine(_root.FullName, "data");

    // A USB stick, say.
    private string Stick => Path.Combine(_root.FullName, "stick");

    public void Dispose()
    {
        try
        {
            _root.Delete(recursive: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // A leftover folder in the temp directory is harmless. It must not fail a test.
        }
    }

    // A desk program as it starts: a new desk, the projects folder, the notes of the last and the recent projects.
    private (Desk Desk, ProjectStore Store) Start()
    {
        var desk = new Desk();
        return (desk, new ProjectStore(
            desk, Projects, examples: null, soundFiles: null, Path.Combine(Data, "last-project.json"), Path.Combine(Data, "recent-projects.json")));
    }

    private string OnTheStick(string name, Action<Desk>? make = null)
    {
        var desk = new Desk();
        make?.Invoke(desk);
        Directory.CreateDirectory(Stick);
        string path = Path.Combine(Stick, name + ".json");
        File.WriteAllText(path, ProjectFormat.WriteText(desk.GetProject().Content));
        return path;
    }

    [Fact]
    public void AFileFromElsewhereKeepsItsPlaceAndSavesBackThere()
    {
        string concert = OnTheStick("Concert 2027", desk => desk.SetChannelNote(5, "Spot"));
        (Desk desk, ProjectStore store) = Start();
        Assert.Equal(new ProjectInfo("Concert 2027", concert, Unsaved: false), store.LoadFile(concert));
        Assert.Equal("Spot", desk.GetState().ChannelNotes[4]);
        Assert.Equal(Stick, store.StartFolder);   // the Open window starts beside it next time

        desk.SetChannelNote(6, "Wash");
        Assert.True(store.Current.Unsaved);
        store.Save(null);   // back beside its file on the stick, as a ZIP, not into the projects folder
        string zipped = Path.ChangeExtension(concert, ".zip");
        Assert.Equal(new ProjectInfo("Concert 2027", zipped, Unsaved: false), store.Current);
        using (ZipArchive zip = ZipFile.OpenRead(zipped))
            Assert.Contains("Wash", SoundPack.WholeProjectOf(zip), StringComparison.Ordinal);
        Assert.DoesNotContain("Wash", File.ReadAllText(concert), StringComparison.Ordinal);   // the file of before stays as it was
        Assert.Equal([zipped], store.List().Recent.Select(entry => entry.Path));   // its ZIP stands for it
        Assert.Empty(store.List().Projects);

        store.Save("Concert copy");   // under another name: into the projects folder
        Assert.Equal(Path.Combine(Projects, "Concert copy.zip"), store.Current.Path);

        // Neither a file that is no project file nor one of the desk program's own opens.
        string text = Path.Combine(Stick, "notes.txt");
        File.WriteAllText(text, "Act 2");
        Assert.Throws<DeskException>(() => store.LoadFile(text));
        Assert.Throws<DeskException>(() => store.LoadFile(Path.Combine(Data, "recent-projects.json")));
        Assert.Equal("Concert copy", store.Current.Name);
    }

    [Fact]
    public void TheRecentOnesAreTheFilesOpenedOrSavedLastWhereverTheyAre()
    {
        (_, ProjectStore store) = Start();
        store.Save("Hamlet");
        string concert = OnTheStick("Concert");
        store.LoadFile(concert);
        Assert.Equal([concert, Path.Combine(Projects, "Hamlet.zip")], store.List().Recent.Select(entry => entry.Path));

        store.Load("Hamlet");   // first again, and only once
        Assert.Equal(["Hamlet", "Concert"], store.List().Recent.Select(entry => entry.Name));

        // The stick taken out: its file is left out of the list until it is back.
        File.Move(concert, concert + ".away");
        Assert.Equal(["Hamlet"], store.List().Recent.Select(entry => entry.Name));
        File.Move(concert + ".away", concert);
        Assert.Equal(["Hamlet", "Concert"], store.List().Recent.Select(entry => entry.Name));
        Assert.Equal(new ProjectInfo("Concert", concert, Unsaved: false), store.LoadRecent(concert));

        // Only a file of the list loads this way; the list holds ten.
        Assert.Equal(
            "That project is not among the recent ones.",
            Assert.Throws<DeskException>(() => store.LoadRecent(Path.Combine(Stick, "Other.json"))).Message);
        for (int number = 1; number <= 11; number++)
            store.Save($"Show {number}");
        Assert.Equal(ProjectStore.RecentCount, store.List().Recent.Count);
        Assert.Equal("Show 11", store.List().Recent[0].Name);
    }

    [Fact]
    public void AStartOpensAFileFromElsewhereAgainAndTheAutosaveKeepsItsPlace()
    {
        string concert = OnTheStick("Concert");
        (_, ProjectStore first) = Start();
        first.LoadFile(concert);

        (_, ProjectStore next) = Start();
        Assert.Equal(new ProjectInfo("Concert", concert, Unsaved: false), next.OpenLast());

        // Unsaved work brought back by the autosave: saving writes to the stick again. A file elsewhere that the
        // owner never opened is not taken over: saving asks for a name in the projects folder.
        ProjectContent work = new Desk().GetProject().Content;
        Assert.Equal(concert, next.Recover("Concert", concert, work, DateTimeOffset.Now).Path);
        Assert.Null(next.Recover("Other", Path.Combine(Stick, "Other.json"), work, DateTimeOffset.Now).Path);
    }

    [Fact]
    public async Task ThePcOpensAFileThroughWindowsAndAPhoneCannot()
    {
        string concert = OnTheStick("Concert");
        var window = new PretendOpenWindow();
        await using TestServer server = await TestServer.StartWithAsync(builder => builder.Services.AddSingleton<IProjectFileWindow>(window));
        await using HubClient pc = await server.ConnectAsync();
        Assert.True((await pc.InvokeAsync("GetProjects")).GetProperty("canOpenFile").GetBoolean());

        // Cancel in the window: nothing opens. It started in the projects folder.
        Assert.Equal(JsonValueKind.Null, (await pc.InvokeAsync("OpenProjectFile")).ValueKind);
        Assert.Equal(server.ProjectsFolder, window.StartedIn);

        // A file chosen there opens, keeps its place, and is the first of the recent ones, which load by their path.
        window.Chosen = concert;
        Assert.Equal(concert, (await pc.InvokeAsync("OpenProjectFile")).GetProperty("path").GetString());
        JsonElement recent = (await pc.InvokeAsync("GetProjects")).GetProperty("recent");
        Assert.Equal(concert, recent[0].GetProperty("path").GetString());
        Assert.Equal("Concert", (await pc.InvokeAsync("LoadRecentProject", concert)).GetProperty("name").GetString());
        var other = await Assert.ThrowsAsync<HubCallException>(() => pc.InvokeAsync("LoadRecentProject", Path.Combine(Stick, "Other.json")));
        Assert.Contains("That project is not among the recent ones.", other.Message);

        // A phone has no Open file, and cannot ask for one.
        server.Lan.Switch(true);
        server.Pc.LoopbackIsAnotherDevice = true;
        var cookies = new CookieContainer();
        using HttpClient browser = server.CreateBrowser(cookies);
        using HttpResponseMessage welcome = await browser.PostAsync(
            "/lan/login",
            new FormUrlEncodedContent(new Dictionary<string, string> { ["password"] = server.Lan.Password, ["back"] = "/" }));
        await using HubClient phone = await server.ConnectAsync(cookies);
        Assert.False((await phone.InvokeAsync("GetProjects")).GetProperty("canOpenFile").GetBoolean());
        var refused = await Assert.ThrowsAsync<HubCallException>(() => phone.InvokeAsync("OpenProjectFile"));
        Assert.Contains("Only the PC opens files", refused.Message);
    }

    // Windows' Open window as the test wants it: the file the owner chooses, null for Cancel.
    private sealed class PretendOpenWindow : IProjectFileWindow
    {
        public bool Works => true;

        public string? Chosen { get; set; }

        public string? StartedIn { get; private set; }

        public Task<string?> ChooseAsync(string folder)
        {
            StartedIn = folder;
            return Task.FromResult(Chosen);
        }
    }
}
