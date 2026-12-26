using System.Globalization;
using Microsoft.AspNetCore.SignalR;

namespace DmxBox.Server.Api;

// The hub's part for the project: its files, Export and Import, undo, the notes and the autosave.
internal partial class DeskHub
{
    // The name of an imported project whose file's name cannot be one.
    private const string ImportedProjectName = "Imported project";

    /// <summary>
    /// Undo: the project goes back to how it was before its last change. See <see cref="UndoHistory"/>
    /// for what counts. Every UI gets the whole desk again.
    /// </summary>
    /// <returns>What was undone, like "storing memory 5".</returns>
    public async Task<string> Undo()
    {
        string what = _history.Undo();
        await TellDeskAsync();
        return what;
    }

    /// <summary>Redo: a change that was undone is made again.</summary>
    /// <returns>What was redone, like "storing memory 5".</returns>
    public async Task<string> Redo()
    {
        string what = _history.Redo();
        await TellDeskAsync();
        return what;
    }

    /// <summary>What undo and redo would do now.</summary>
    public HistoryState GetHistory()
    {
        return _history.State;
    }

    /// <summary>The notes of the project: instructions for the show, as the Notes view wrote them; an empty text for none.</summary>
    public string GetNotes()
    {
        return _desk.Notes;
    }

    /// <summary>
    /// Takes the notes as the owner wrote them on the Notes view. Every UI hears of it, also the
    /// one that wrote them (which goes on writing in its own editor meanwhile). Changes in quick
    /// succession, as while typing, are one step of the history.
    /// </summary>
    /// <param name="notes">The notes as the UI wrote them; empty for none.</param>
    /// <param name="projectNumber">The project they were written for: another one opened meanwhile does not take them.</param>
    public async Task SetNotes(string notes, int projectNumber)
    {
        bool changed;
        using (_history.Change("the notes", "notes"))
            changed = _desk.SetNotes(notes, projectNumber);

        if (changed)
            await Clients.All.NotesChanged(_desk.Notes);

        await TellProjectAsync();
    }

    /// <summary>Whether the autosave keeps the work that is not saved, and how often.</summary>
    public AutosaveOptions GetAutosave()
    {
        return _autosave.Options;
    }

    /// <summary>
    /// Switches the autosave and sets how often it keeps the work. Only a UI on this PC can do
    /// this; the UIs on this PC hear of it.
    /// </summary>
    /// <param name="on">True to keep the work.</param>
    /// <param name="seconds">How often: 5, 30, 60 or 300 seconds.</param>
    public async Task<AutosaveOptions> SetAutosave(bool on, int seconds)
    {
        RequireLocal("The autosave can only be set on the PC.");
        AutosaveOptions options = _autosave.SetOptions(on, seconds);
        await Clients.Group(LanAccess.PcGroup).AutosaveChanged(options);
        return options;
    }

    /// <summary>
    /// When the unsaved work that the desk program brought back at its start was kept, as
    /// "2026-11-20T18:42:05+01:00"; null when nothing was brought back, and once the project was
    /// saved, loaded or started anew. See <see cref="Autosave"/>.
    /// </summary>
    public string? GetRecovered()
    {
        return _projects.Recovered?.ToString("yyyy-MM-ddTHH:mm:sszzz", CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// Lists the projects that can be loaded: those of the projects folder, the newest first, the recent ones from
    /// anywhere, and the examples; and whether this UI can open a file from anywhere (on the PC, with Windows).
    /// </summary>
    public ProjectList GetProjects()
    {
        return _projects.List() with { CanOpenFile = IsLocal && _fileWindow.Works };
    }

    /// <summary>
    /// Opens a project file from anywhere on the PC, chosen in Windows' Open window, which shows on the PC (only a UI
    /// on the PC can ask). The project keeps that file: saving writes back to it, the sounds beside it come in, and it
    /// is among the recent ones. Answers when the window closes.
    /// </summary>
    /// <returns>The project after the load; null when the window was closed without a file.</returns>
    /// <remarks>
    /// A stream of one item, which runs beside the other calls of the page that asked: a page's calls run one after the
    /// other, and a save or load of a gigabyte of sounds held its faders and keys (and the controllers' keys through it).
    /// </remarks>
    public async IAsyncEnumerable<ProjectInfo?> OpenProjectFile()
    {
        yield return await SayingRefusalsAsync<ProjectInfo?>(async () =>
        {
            RequireLocal("Only the PC opens files: its Open window shows on the PC.");
            string? path = await _fileWindow.ChooseAsync(_projects.StartFolder);
            if (path is null)
                return null;

            ProjectInfo project = _projects.LoadFile(path);
            _history.Clear();
            await TellDeskAsync();
            return project;
        });
    }

    // The work of a stream of one item. UserErrorFilter sees only the start of a stream: a refusal is said and logged
    // here as it says and logs those of every other call.
    private async Task<T> SayingRefusalsAsync<T>(Func<Task<T>> work, [System.Runtime.CompilerServices.CallerMemberName] string method = "")
    {
        try
        {
            return await work();
        }
        catch (Exception e) when (e is DeskException or ArgumentOutOfRangeException)
        {
            _log.LogInformation("Refused {Method}: {Reason}", method, e.Message);
            throw new HubException(e.Message);
        }
        catch (Exception e) when (e is not OperationCanceledException and not HubException)
        {
            // a fault of the program: the page hears only that the call failed, so the log gets all of it
            _log.LogError(e, "{Method} failed.", method);
            throw;
        }
    }

    /// <summary>Loads one of the recent projects (<see cref="ProjectList.Recent"/>), wherever its file is.</summary>
    /// <param name="path">Its file, as the list gives it; no other file is read.</param>
    /// <returns>The project after the load.</returns>
    /// <remarks>
    /// A stream of one item, which runs beside the other calls of the page that asked: a page's calls run one after the
    /// other, and a save or load of a gigabyte of sounds held its faders and keys (and the controllers' keys through it).
    /// </remarks>
    public async IAsyncEnumerable<ProjectInfo> LoadRecentProject(string path)
    {
        yield return await SayingRefusalsAsync(async () =>
        {
            ProjectInfo project = _projects.LoadRecent(path);
            _history.Clear();
            await TellDeskAsync();
            await SayWhatPlaysNotHereAsync();
            return project;
        });
    }

    /// <summary>
    /// Brings an earlier version of a project back, one of those Save keeps beside its file (the Earlier tab of Load):
    /// the desk takes it as that project, with its name and its file, not saved. A stream of one item, as Load is.
    /// </summary>
    /// <param name="path">Its file, as the list of the projects gives it; no other file.</param>
    /// <returns>The project after it came back.</returns>
    public async IAsyncEnumerable<ProjectInfo> LoadEarlierVersion(string path)
    {
        yield return await SayingRefusalsAsync(async () =>
        {
            ProjectInfo project = _projects.LoadEarlier(path);
            _history.Clear();
            await TellDeskAsync();
            await SayWhatPlaysNotHereAsync();
            return project;
        });
    }

    /// <summary>
    /// Starts a new project: a clean desk, called "Untitled", without a file. The master and
    /// blackout stay as they are.
    /// </summary>
    /// <returns>The new project.</returns>
    public async Task<ProjectInfo> NewProject()
    {
        ProjectInfo project = _projects.StartNew();
        _history.Clear();
        await TellDeskAsync();
        return project;
    }

    /// <summary>Writes the memories, the notes and the independent keys to a project file.</summary>
    /// <param name="name">
    /// The name to save under; a project of that name is replaced. Null saves to the file the
    /// project already has, which fails for a project that was never saved.
    /// </param>
    /// <returns>The project after the save.</returns>
    /// <remarks>
    /// A stream of one item, which runs beside the other calls of the page that asked: a page's calls run one after the
    /// other, and a save or load of a gigabyte of sounds held its faders and keys (and the controllers' keys through it).
    /// </remarks>
    public async IAsyncEnumerable<ProjectInfo> SaveProject(string? name)
    {
        yield return await SayingRefusalsAsync(async () =>
        {
            ProjectInfo project = _projects.Save(name, out string[] missing);
            await TellProjectAsync();
            return missing.Length > 0 ? project with { Missing = missing } : project;
        });
    }

    /// <summary>
    /// Replaces the memories, the notes and the independent keys by those of a project file.
    /// All memory faders go to 0.
    /// </summary>
    /// <param name="name">The name of the project.</param>
    /// <returns>The project after the load.</returns>
    /// <remarks>
    /// A stream of one item, which runs beside the other calls of the page that asked: a page's calls run one after the
    /// other, and a save or load of a gigabyte of sounds held its faders and keys (and the controllers' keys through it).
    /// </remarks>
    public async IAsyncEnumerable<ProjectInfo> LoadProject(string name)
    {
        yield return await SayingRefusalsAsync(async () =>
        {
            ProjectInfo project = _projects.Load(name);
            _history.Clear();
            await TellDeskAsync();
            await SayWhatPlaysNotHereAsync();
            return project;
        });
    }

    // At Load, the page that loaded hears which sounds of the project this computer cannot play.
    private async Task SayWhatPlaysNotHereAsync()
    {
        if (SoundFiles.NotPlayedHere(_desk.GetSounds()) is { } said)
            await Clients.Caller.Fault(said);
    }

    /// <summary>
    /// Opens one of the example projects that come with the program, in place of the open one, as
    /// loading does. The example itself never changes: the project has its name but no file, and
    /// nothing to save until something is changed.
    /// </summary>
    /// <param name="name">The name of the example, as <see cref="GetProjects"/> lists it.</param>
    /// <returns>The project after the load.</returns>
    /// <remarks>
    /// A stream of one item, which runs beside the other calls of the page that asked: a page's calls run one after the
    /// other, and a save or load of a gigabyte of sounds held its faders and keys (and the controllers' keys through it).
    /// </remarks>
    public async IAsyncEnumerable<ProjectInfo> LoadExample(string name)
    {
        yield return await SayingRefusalsAsync(async () =>
        {
            ProjectInfo project = _projects.OpenExample(name);
            _history.Clear();
            await TellDeskAsync();
            await SayWhatPlaysNotHereAsync();
            return project;
        });
    }

    /// <summary>
    /// The open project as a project file, as saving would write it, for Export: the UI hands it
    /// to the user as a file on their device. The project and its file stay as they are.
    /// </summary>
    public string ExportProject()
    {
        return ProjectFormat.WriteText(_desk.GetProject().Content);
    }

    /// <summary>
    /// Opens a project file that the user chose on their device (Import), in place of the open
    /// one, as loading does: all memory faders go to 0. The project has a name but no file until
    /// it is saved.
    /// </summary>
    /// <param name="name">What the project is to be called, like the name of the file it came in.</param>
    /// <param name="text">The project file, as saving or Export writes it.</param>
    /// <returns>The project, now open.</returns>
    public async Task<ProjectInfo> ImportProjectFile(string name, string text)
    {
        ProjectContent content;
        try
        {
            content = ProjectFormat.ReadText(text);
        }
        catch (InvalidDataException e)
        {
            throw new DeskException($"The project cannot be imported. {e.Message}");
        }

        ProjectInfo project = _projects.Import(ProjectName.Suggest(name, ImportedProjectName), content);
        _history.Clear();
        await TellDeskAsync();
        return project;
    }

    /// <summary>
    /// Takes some parts of a project that the user chose on their device (Import) into the open project, in place
    /// of its own: the memories, the stack, the patch and the stage, the console, the effects, the sounds, the
    /// notes, Main's notes and keys, or the outputs (see <see cref="ProjectParts"/>). One step of the history; the
    /// faders stay where they are, and the project keeps its name and its file. Where a part reaches into universes
    /// the project does not have, it gets them.
    /// </summary>
    /// <param name="text">The project file the parts come from, as saving or Export writes it; it may hold only those parts.</param>
    /// <param name="parts">The parts to take, by their names in <see cref="ProjectParts.Names"/>.</param>
    /// <returns>A sentence for each part that names lights or groups the patch does not have; none when all were found.</returns>
    public async Task<string[]> ImportProjectParts(string text, string[] parts)
    {
        string[] taken = [.. ProjectParts.Names.Where(part => parts?.Contains(part, StringComparer.Ordinal) == true)];
        if (taken.Length == 0)
            throw new DeskException("Choose the parts of the project to take.");

        ProjectContent from;
        try
        {
            from = ProjectFormat.ReadText(text, parts: true);
        }
        catch (InvalidDataException e)
        {
            throw new DeskException($"The parts cannot be imported. {e.Message}");
        }

        var said = new List<string>();
        using (_history.Change($"importing {ProjectParts.Words(taken)}"))
            _desk.RestoreProject(ProjectParts.Take(_desk.GetProject().Content, from, taken, said));

        await TellDeskAsync();
        return [.. said];
    }

    /// <summary>
    /// Makes a project out of a theatre console's show file in the USITT ASCII format (".asc"),
    /// see <see cref="ShowImport"/>, and opens it in place of the open one, as loading does: all
    /// memory faders go to 0. Nothing is saved.
    /// </summary>
    /// <param name="fileName">The name of the file; the project is called after it.</param>
    /// <param name="text">What the file holds.</param>
    /// <returns>The project, and what the import made of the file, for the user to read.</returns>
    public async Task<ImportAnswer> ImportProject(string fileName, string text)
    {
        ImportedShow show = ShowImport.Read(fileName, text);
        ProjectInfo project = _projects.Import(show.Name, show.Content);
        _history.Clear();
        await TellDeskAsync();
        return new ImportAnswer(project, show.Report);
    }

    /// <summary>
    /// Makes a project out of a workspace of QLC+ (".qxw"), see <see cref="QlcImport"/>, and opens it
    /// in place of the open one, as loading does: all memory faders go to 0. Nothing is saved.
    /// </summary>
    /// <param name="fileName">The name of the file; the project is called after it.</param>
    /// <param name="text">What the file holds.</param>
    /// <param name="kinds">
    /// The kinds of lights the page found for the workspace's fixtures, in QLC+'s fixture library or in
    /// files of fixtures the user added; a fixture of a kind not among them keeps its channels without a kind.
    /// </param>
    /// <returns>The project, and what the import made of the file, for the user to read.</returns>
    public async Task<ImportAnswer> ImportQlcWorkspace(string fileName, string text, QlcKind[] kinds)
    {
        ImportedShow show = QlcImport.Read(fileName, text, kinds ?? []);
        ProjectInfo project = _projects.Import(show.Name, show.Content);
        _history.Clear();
        await TellDeskAsync();
        return new ImportAnswer(project, show.Report);
    }

    // The project goes out only when its name, file or "unsaved" mark really changed, and what
    // undo and redo would do only when that changed.
    private async Task TellProjectAsync()
    {
        if (_projects.TakeChange() is { } project)
            await Clients.All.ProjectChanged(project);

        if (_history.TakeChange() is { } history)
            await Clients.All.HistoryChanged(history);
    }
}
