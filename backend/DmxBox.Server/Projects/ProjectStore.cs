using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace DmxBox.Server.Projects;

/// <summary>
/// The projects folder, and the project that is open. A project is the set of stored
/// memories, the notes under the faders and the bindings of the independent keys: saving
/// writes them to a file, loading replaces those of the desk by those of a file.
/// </summary>
/// <remarks>
/// <para>
/// A project is saved as one ZIP, "Show.zip" (see <see cref="ProjectZip"/>): a JSON file for each of its parts
/// and its sound files. A project file of before, "Show.json" with its sounds in "Show sounds" beside it, is still
/// loaded; once it is saved as a ZIP, the ZIP stands for it in the lists, and the old files stay as they are.
/// The examples that come with the program are such files of before: they are read, never written.
/// </para>
/// <para>
/// Whatever goes wrong ends in a <see cref="DeskException"/> with a message for the user:
/// a name that cannot be used, a damaged file, a full disk.
/// </para>
/// <para>Thread-safe: one save or load at a time.</para>
/// </remarks>
internal sealed class ProjectStore
{
    // The ending of a project file of before, and of the examples.
    private const string JsonEnding = ".json";
    private const string NewProjectName = "Untitled";

    // The fields, for a moment at a time: every change of every page asks whether the project is unsaved.
    private readonly Lock _lock = new();

    // One save or load at a time. The long work with files (a ZIP of a gigabyte of sounds) is done under it and outside
    // _lock: under that one, every page's changes waited for a save to end, and their answers with them.
    private readonly Lock _work = new();
    private readonly Desk _desk;

    // The folder of the example projects that come with the program; null for none.
    private readonly string? _examples;

    // What each example shows, by its name, with the time of its file (see AboutExample).
    private readonly Dictionary<string, (DateTime Written, string Line)> _about = new(StringComparer.Ordinal);

    // The sound files: a project's go into its ZIP when it is saved, and come in when it is loaded (from its ZIP, or
    // from beside a file of before).
    private readonly SoundStore? _soundFiles;

    // The file that names the project open last, for the next start (last-project.json beside the
    // autosave file); null for none.
    private readonly string? _lastFile;

    // The file that lists the project files opened or saved last (recent-projects.json beside it); null for none.
    private readonly string? _recentFile;

    private string _name = NewProjectName;
    private string? _path;

    // The desk's ProjectChanges at the last save or load. Once the desk's count has moved on,
    // the project holds something that is not in its file.
    private long _savedChanges;

    // What TakeChange gave out the last time.
    private ProjectInfo _told;

    // When the work that Recover brought back was autosaved; null once the project was saved,
    // loaded or started anew, and when nothing was brought back.
    private DateTimeOffset? _recovered;

    /// <summary>Starts with a new, empty project. The folder is not touched yet.</summary>
    /// <param name="desk">The desk whose memories and notes make up the project.</param>
    /// <param name="folder">The projects folder. It is created when it is first needed.</param>
    /// <param name="examples">
    /// The folder of the example projects that come with the program, which are read and never
    /// written; null for none. A folder that is not there has no examples.
    /// </param>
    /// <param name="soundFiles">
    /// The sound files of the desk program: saving writes a project's into its ZIP, loading takes them in (from
    /// the ZIP, or from "Show sounds" beside a "Show.json" of before). Null for none (the tests of other parts).
    /// </param>
    /// <param name="lastFile">
    /// The file that names the project open last, for <see cref="OpenLast"/> at the next start; null for
    /// none (the tests of other parts).
    /// </param>
    /// <param name="recentFile">
    /// The file that lists the project files opened or saved last, for the list of recent ones; null for none.
    /// </param>
    public ProjectStore(
        Desk desk, string folder, string? examples = null, SoundStore? soundFiles = null, string? lastFile = null, string? recentFile = null)
    {
        _desk = desk;
        Folder = Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder));
        _examples = examples is null ? null : Path.TrimEndingDirectorySeparator(Path.GetFullPath(examples));
        _soundFiles = soundFiles;
        _lastFile = lastFile is null ? null : Path.GetFullPath(lastFile);
        if (_lastFile is not null)
            OwnFiles.Add(_lastFile);
        _recentFile = recentFile is null ? null : Path.GetFullPath(recentFile);
        if (_recentFile is not null)
            OwnFiles.Add(_recentFile);
        _savedChanges = desk.ProjectChanges;
        _told = CurrentInfo();
    }

    /// <summary>How many project files the list of recent ones holds.</summary>
    public const int RecentCount = 10;

    /// <summary>The projects folder, as a full path.</summary>
    public string Folder { get; }

    /// <summary>Where Windows' Open window starts: the folder of the open project's file, else the projects folder.</summary>
    public string StartFolder
    {
        get
        {
            lock (_lock)
            {
                return _path is not null && Path.GetDirectoryName(_path) is { Length: > 0 } folder && Directory.Exists(folder) ? folder : Folder;
            }
        }
    }

    /// <summary>
    /// The files of the desk program itself (the autosave, the start options, the kept show and the like),
    /// by their full paths: where they are in the projects folder (a test desk keeps everything in one), they
    /// are no projects, and no project may take their names.
    /// </summary>
    public HashSet<string> OwnFiles { get; } = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// A project was opened: loaded, an example, started new, imported or brought back by the autosave;
    /// with its name. Not a save: the project stays the same.
    /// </summary>
    public event Action<string>? Opened;

    /// <summary>The project that is open.</summary>
    public ProjectInfo Current
    {
        get
        {
            lock (_lock)
            {
                return CurrentInfo();
            }
        }
    }

    /// <summary>
    /// When the unsaved work that the desk program brought back at its start (see
    /// <see cref="Autosave"/>) was kept; null when nothing was brought back, and once the project
    /// was saved, loaded or started anew.
    /// </summary>
    public DateTimeOffset? Recovered
    {
        get
        {
            lock (_lock)
            {
                return _recovered;
            }
        }
    }

    /// <summary>
    /// For telling the UIs when the project changes. Gives the project if its name, file or
    /// "unsaved" mark differs from what this method gave out the last time, otherwise null.
    /// </summary>
    public ProjectInfo? TakeChange()
    {
        lock (_lock)
        {
            ProjectInfo current = CurrentInfo();
            if (current == _told)
                return null;

            _told = current;
            return current;
        }
    }

    /// <summary>
    /// Lists the project files in the folder, the newest first, and the examples. Creates the
    /// folder if it is not there yet: the UI shows its path, and a path that leads nowhere would
    /// be confusing. A project saved as a ZIP over a file of before ("Show.zip" beside "Show.json")
    /// is listed once, as its ZIP; backups that were written into the folder are left out.
    /// </summary>
    public ProjectList List()
    {
        try
        {
            Directory.CreateDirectory(Folder);
            FileInfo[] files = [.. new DirectoryInfo(Folder).EnumerateFiles().Where(IsListed)];
            var zipped = new HashSet<string>(
                files.Where(file => IsZip(file.Name)).Select(file => Path.GetFileNameWithoutExtension(file.Name)),
                StringComparer.OrdinalIgnoreCase);
            ProjectEntry[] projects = files
                .Where(file => IsZip(file.Name) || !zipped.Contains(Path.GetFileNameWithoutExtension(file.Name)))
                .OrderByDescending(file => file.LastWriteTimeUtc)
                .Select(file => new ProjectEntry(
                    Path.GetFileNameWithoutExtension(file.Name), file.FullName, file.LastWriteTimeUtc))
                .ToArray();

            string[] examples = Examples();
            ProjectEntry[] recent = Recent();
            return new ProjectList(Folder, projects, examples, recent) { About = [.. examples.Select(AboutExample)], Earlier = Earlier(recent) };
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            throw new DeskException($"The projects folder {Folder} cannot be read. {e.Message}");
        }
    }

    /// <summary>
    /// Opens one of the example projects, as loading does. The project gets the example's name
    /// but no file, so saving asks for a name and the example stays as it is; until something is
    /// changed there is nothing to save.
    /// </summary>
    /// <param name="name">The name of the example, as <see cref="List"/> gives it.</param>
    /// <returns>The project after it was opened.</returns>
    public ProjectInfo OpenExample(string name)
    {
        // Only a name of the list: nothing else can be read this way.
        if (_examples is null || !Examples().Contains(name, StringComparer.Ordinal))
            throw new DeskException($"There is no example \"{name}\".");

        lock (_work)
        {
            string path = Path.Combine(_examples, name + JsonEnding);
            ProjectContent content = ReadProject(name, path);
            lock (_lock)
                return Opening(content, name, null, example: name);
        }
    }

    // Under both locks: the desk takes a project read from a file, which is the open one from now on.
    private ProjectInfo Opening(ProjectContent content, string name, string? path, string? example = null)
    {
        _savedChanges = _desk.ReplaceProject(content);
        _name = name;
        _path = path;
        _recovered = null;
        RememberLast(example);
        if (path is not null)
            RememberRecent(path);
        Opened?.Invoke(_name);
        return CurrentInfo();
    }

    /// <summary>
    /// At the start of the desk program, when no autosave brought unsaved work back and the start
    /// options say so: opens the project that was open last, from its file in the projects folder, or
    /// the example it was. Nothing happens when none was noted or its file is gone.
    /// </summary>
    /// <returns>The project that was opened; null when none was.</returns>
    /// <exception cref="DeskException">Its file cannot be used: the desk stays as it is.</exception>
    public ProjectInfo? OpenLast()
    {
        if (ReadLast() is not { } last)
            return null;

        if (last.Example is { Length: > 0 } example)
            return Examples().Contains(example, StringComparer.Ordinal) ? OpenExample(example) : null;

        // A file of the projects folder by its name, as Load has it; one from elsewhere by its path, only while it is
        // among the recent ones (the owner opened it): a note that points anywhere else opens nothing.
        if (last.Path is not { Length: > 0 } path || !IsProjectFile(path) || !File.Exists(path))
            return null;

        if (InFolder(path))
            return Load(Path.GetFileNameWithoutExtension(path));

        return IsRecent(path) ? LoadFile(path) : null;
    }

    // What an example shows, in a line (see ProjectList.About); kept by the name and the time of its file.
    private string AboutExample(string name)
    {
        string path = Path.Combine(_examples!, name + JsonEnding);
        try
        {
            DateTime written = File.GetLastWriteTimeUtc(path);
            lock (_about)
            {
                if (_about.TryGetValue(name, out (DateTime Written, string Line) kept) && kept.Written == written)
                    return kept.Line;
            }

            using JsonDocument file = JsonDocument.Parse(File.ReadAllText(path));
            string line = file.RootElement.TryGetProperty("notes", out JsonElement notes) && notes.ValueKind == JsonValueKind.String
                ? FirstSentence(notes.GetString() ?? "")
                : "";
            lock (_about)
                _about[name] = (written, line);

            return line;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return "";
        }
    }

    /// <summary>
    /// The first sentence of the paragraph under the title of notes (their second &lt;div&gt;), as text: what an
    /// example shows. Empty when there is no such paragraph.
    /// </summary>
    /// <param name="notes">The notes, as the Notes view keeps them (HTML).</param>
    internal static string FirstSentence(string notes)
    {
        MatchCollection paragraphs = Regex.Matches(notes, "<div>(.*?)</div>", RegexOptions.Singleline);
        if (paragraphs.Count < 2)
            return "";

        string text = WebUtility.HtmlDecode(Regex.Replace(paragraphs[1].Groups[1].Value, "<[^>]+>", "")).Trim();
        Match end = Regex.Match(text, @"\.(\s|$)");
        return end.Success ? text[..(end.Index + 1)] : text;
    }

    // The names of the examples, in the order of the numbers they start with (10 after 9), then of the names.
    private string[] Examples()
    {
        if (_examples is null || !Directory.Exists(_examples))
            return [];

        try
        {
            return new DirectoryInfo(_examples)
                .EnumerateFiles("*" + JsonEnding)
                .Select(file => Path.GetFileNameWithoutExtension(file.Name))
                .OrderBy(LeadingNumber)
                .ThenBy(name => name, StringComparer.Ordinal)
                .ToArray();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            throw new DeskException($"The examples in {_examples} cannot be read. {e.Message}");
        }
    }

    // The number a name starts with ("7 Cues on the music": 7); a name without one comes after all that have one.
    private static int LeadingNumber(string name)
    {
        int digits = 0;
        while (digits < name.Length && digits < 6 && char.IsAsciiDigit(name[digits]))
            digits++;
        return digits == 0 ? int.MaxValue : int.Parse(name.AsSpan(0, digits), System.Globalization.CultureInfo.InvariantCulture);
    }

    /// <summary>
    /// Starts a new project: the desk is made clean (see <see cref="Desk.StartNewProject"/>),
    /// and the project is "Untitled" again, without a file and with nothing to save.
    /// </summary>
    /// <returns>The new project.</returns>
    public ProjectInfo StartNew()
    {
        lock (_work)
        lock (_lock)
        {
            _savedChanges = _desk.StartNewProject();
            _name = NewProjectName;
            _path = null;
            _recovered = null;
            RememberLast();
            Opened?.Invoke(_name);
            return CurrentInfo();
        }
    }

    /// <summary>
    /// Writes the project, its sound files and all, to its file: one ZIP. A project loaded from a file of before
    /// ("Show.json") gets its ZIP beside it ("Show.zip"), which it keeps from then on; the old files stay as they are.
    /// </summary>
    /// <param name="name">
    /// The name to save under; a project of that name is replaced. Null saves to the file the
    /// project already has.
    /// </param>
    /// <returns>The project after the save.</returns>
    public ProjectInfo Save(string? name)
    {
        return Save(name, out _);
    }

    /// <summary>
    /// The folder beside a project's file where the earlier versions of the project are kept, one folder for each
    /// project ("Earlier versions\Show\Show 2026-12-22 21-14-05.zip"): Save puts the file it replaces there.
    /// </summary>
    public const string EarlierFolderName = "Earlier versions";

    /// <summary>How many earlier versions of each project are kept; the oldest go.</summary>
    public const int KeepEarlier = 3;

    /// <summary>As <see cref="Save(string?)"/>, and tells which sounds went without their files.</summary>
    /// <param name="name">The name to save under, or null for the file the project has.</param>
    /// <param name="missing">The names of the sound files the desk program has none of: they are not in the file.</param>
    /// <returns>The project after the save.</returns>
    public ProjectInfo Save(string? name, out string[] missing)
    {
        lock (_work)
        {
            string path;
            string saved;
            lock (_lock)
            {
                path = name is null ? Path.ChangeExtension(CurrentPath(), ProjectZip.Ending) : PathOf(name);
                saved = name ?? _name;
            }

            // A project of that name is replaced, as the page asked; a file of that name that is no project is not.
            if (name is not null && File.Exists(path) && !ProjectZip.HoldsProject(path))
                throw new DeskException($"The projects folder has a file \"{Path.GetFileName(path)}\" that is no project. It stays: choose another name.");

            // the project as it is now; what changes while it is written is not in the file, and counts as unsaved. The
            // file it replaces is kept as an earlier version: a wrong Save over a good show had no way back.
            (ProjectContent content, long changes) = _desk.GetProject();
            string? earlier = IsZip(path) && File.Exists(path) && ProjectZip.HoldsProject(path) ? EarlierFileFor(path) : null;
            missing = WriteFile(path, saved, content, earlier);
            if (earlier is not null)
                PruneEarlier(Path.GetDirectoryName(earlier)!);

            lock (_lock)
            {
                _name = saved;
                _path = path;
                _savedChanges = changes;
                _recovered = null;
                RememberLast();
                RememberRecent(path);
                return CurrentInfo();
            }
        }
    }

    /// <summary>
    /// Replaces the desk's memories, notes and independent keys by those of a project file.
    /// A file that cannot be used leaves the desk and the open project as they were.
    /// </summary>
    /// <param name="name">The name of the project.</param>
    /// <returns>The project after the load.</returns>
    public ProjectInfo Load(string name)
    {
        lock (_work)
        {
            string path = ExistingPathOf(name);
            ProjectContent content = ReadProject(name, path);
            lock (_lock)
                return Opening(content, name, path);
        }
    }

    /// <summary>
    /// Loads a project file from anywhere, as <see cref="Load"/> does with one of the projects folder: the project
    /// keeps that file (saving writes back to it), and the sounds beside it come in. For a file the owner chose in
    /// Windows' Open window on the PC, and for one of the recent ones; never a path a device sent.
    /// </summary>
    /// <param name="path">The file: a project's ZIP, or a ".json" project file of before.</param>
    /// <returns>The project after the load.</returns>
    public ProjectInfo LoadFile(string path)
    {
        string file = Path.GetFullPath(path);
        if (!IsProjectFile(file))
            throw new DeskException($"{Path.GetFileName(file)} is no project file: a project is a {ProjectZip.Ending} file (or a {JsonEnding} file of before).");

        string name = ProjectName.Suggest(Path.GetFileNameWithoutExtension(file), NewProjectName);
        lock (_work)
        {
            ProjectContent content = ReadProject(name, file);
            lock (_lock)
                return Opening(content, name, file);
        }
    }

    /// <summary>
    /// What the start could not bring back, and where it lies: a damaged autosave put aside, a project open last that
    /// would not open, a kept show that could not be used. Every page that comes in hears it in its top bar; before,
    /// only the log said it, and the owner found an empty desk.
    /// </summary>
    public StartNotes StartNotes { get; } = new();

    // The file an earlier version of the project in "projectFile" goes to: named after the project and when that version
    // was saved, in the project's folder of earlier versions.
    private static string EarlierFileFor(string projectFile)
    {
        string name = Path.GetFileNameWithoutExtension(projectFile);
        string folder = Path.Combine(Path.GetDirectoryName(projectFile)!, EarlierFolderName, name);
        string when = File.GetLastWriteTime(projectFile).ToString("yyyy-MM-dd HH-mm-ss", System.Globalization.CultureInfo.InvariantCulture);
        string file = Path.Combine(folder, $"{name} {when}{ProjectZip.Ending}");
        for (int more = 2; File.Exists(file); more++)
            file = Path.Combine(folder, $"{name} {when} ({more}){ProjectZip.Ending}");
        return file;
    }

    // Keeps the newest KeepEarlier versions in a project's folder of earlier versions; the others go.
    private void PruneEarlier(string folder)
    {
        try
        {
            foreach (FileInfo old in new DirectoryInfo(folder).EnumerateFiles("*" + ProjectZip.Ending).OrderByDescending(file => file.LastWriteTimeUtc).Skip(KeepEarlier))
                old.Delete();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // one that cannot go now goes at the next save
        }
    }

    // The earlier versions kept beside the projects of the folder and beside the recent ones, the newest first: each by
    // the name of its project (its folder), its file, and when it was saved.
    private ProjectEntry[] Earlier(IEnumerable<ProjectEntry> recent)
    {
        var folders = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { Path.Combine(Folder, EarlierFolderName) };
        foreach (ProjectEntry entry in recent)
            folders.Add(Path.Combine(Path.GetDirectoryName(entry.Path)!, EarlierFolderName));

        var entries = new List<ProjectEntry>();
        foreach (string folder in folders)
        {
            try
            {
                if (!Directory.Exists(folder))
                    continue;

                foreach (DirectoryInfo project in new DirectoryInfo(folder).EnumerateDirectories())
                {
                    entries.AddRange(project.EnumerateFiles("*" + ProjectZip.Ending)
                        .Select(file => new ProjectEntry(project.Name, file.FullName, file.LastWriteTimeUtc)));
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                // a drive that cannot be read now: left out until it can
            }
        }

        return [.. entries.OrderByDescending(entry => entry.Modified)];
    }

    /// <summary>
    /// Brings an earlier version of a project back (<see cref="ProjectList.Earlier"/>; no other file): the desk takes it
    /// as that project, with its name and its file, not saved, so that Save makes it the project again (and keeps the
    /// one it replaces as an earlier version in turn).
    /// </summary>
    /// <param name="path">Its file, as the list gives it.</param>
    /// <returns>The project after it came back.</returns>
    public ProjectInfo LoadEarlier(string path)
    {
        ProjectEntry entry = Earlier(Recent()).FirstOrDefault(each => string.Equals(each.Path, path, StringComparison.OrdinalIgnoreCase))
            ?? throw new DeskException("That is no earlier version Lunet keeps.");

        // the project's own file: beside its folder of earlier versions
        string projectFile = Path.Combine(Path.GetDirectoryName(Path.GetDirectoryName(Path.GetDirectoryName(entry.Path)!)!)!, entry.Name + ProjectZip.Ending);
        lock (_work)
        {
            ProjectContent content = ReadProject(entry.Name, entry.Path);
            lock (_lock)
            {
                Opening(content, entry.Name, File.Exists(projectFile) ? projectFile : null);
                _savedChanges = long.MinValue;   // not saved: it is not what the project's file holds
                return CurrentInfo();
            }
        }
    }

    /// <summary>Loads one of the recent project files (<see cref="ProjectList.Recent"/>), wherever it is; no other file.</summary>
    /// <param name="path">Its path, as the list gives it.</param>
    /// <returns>The project after the load.</returns>
    public ProjectInfo LoadRecent(string path)
    {
        string? file = RecentPaths().FirstOrDefault(each => string.Equals(each, path, StringComparison.OrdinalIgnoreCase));
        return file is null
            ? throw new DeskException("That project is not among the recent ones.")
            : LoadFile(file);
    }

    /// <summary>
    /// Replaces the desk's project by one made from another console's show file, see
    /// <see cref="ShowImport"/>. The project gets its name but no file: until it is saved it
    /// counts as unsaved, because nothing of it is in a file yet.
    /// </summary>
    /// <param name="name">The name of the project, which <see cref="ProjectName"/> allows.</param>
    /// <param name="content">The project.</param>
    /// <returns>The project after the import.</returns>
    public ProjectInfo Import(string name, ProjectContent content)
    {
        ProjectName.Require(name);
        lock (_work)
        lock (_lock)
        {
            long changes = _desk.ReplaceProject(content);
            _name = name;
            _path = null;
            _savedChanges = changes - 1;   // one change, the import itself, is not in a file
            _recovered = null;
            RememberLast();
            Opened?.Invoke(_name);
            return CurrentInfo();
        }
    }

    /// <summary>
    /// Brings back the work the desk program had not saved when it stopped, as <see cref="Autosave"/>
    /// kept it: the project as it was, under its name and with its file, and unsaved, because
    /// it is not in its file.
    /// </summary>
    /// <param name="name">The project's name then.</param>
    /// <param name="path">Its file then; null for a project that had none yet.</param>
    /// <param name="content">The project as it was.</param>
    /// <param name="kept">When it was kept.</param>
    /// <returns>The project after it was brought back.</returns>
    public ProjectInfo Recover(string name, string? path, ProjectContent content, DateTimeOffset kept)
    {
        ProjectName.Require(name);

        // Only a project file is taken over: saving writes there. One of the projects folder, or one from elsewhere
        // the owner opened (among the recent ones); a note that points anywhere else is not followed.
        string? file = path is null ? null : Path.GetFullPath(path);
        if (file is not null && !(IsProjectFile(file) && (InFolder(file) || IsRecent(file))))
            file = null;

        lock (_work)
        lock (_lock)
        {
            long changes = _desk.ReplaceProject(content);
            _name = name;
            _path = file;
            _savedChanges = changes - 1;   // what was brought back is not in the file
            _recovered = kept;
            RememberLast();
            Opened?.Invoke(_name);
            return CurrentInfo();
        }
    }

    // Call with the lock held. Notes the project open now for the next start: its file, or the example
    // it is. A project with neither (new, imported) leaves nothing to open. A note that cannot be written
    // costs only that: the next start opens the project noted before, or none.
    private void RememberLast(string? example = null)
    {
        if (_lastFile is null)
            return;

        try
        {
            if (_path is null && example is null)
            {
                File.Delete(_lastFile);
                return;
            }

            string? folder = Path.GetDirectoryName(_lastFile);
            if (!string.IsNullOrEmpty(folder))
                Directory.CreateDirectory(folder);

            string written = _lastFile + ".new";
            File.WriteAllText(written, JsonSerializer.Serialize(new LastProject(LastFormat, 1, example is null ? _path : null, example), LastOptions));
            File.Move(written, _lastFile, overwrite: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // See above.
        }
    }

    // The project noted for the start; null when none was, or the note cannot be read.
    private LastProject? ReadLast()
    {
        if (_lastFile is null || !File.Exists(_lastFile))
            return null;

        try
        {
            LastProject? last = JsonSerializer.Deserialize<LastProject>(File.ReadAllText(_lastFile), LastOptions);
            return last?.Format == LastFormat ? last : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;
        }
    }

    // A file of the projects folder that the list shows: a ZIP that holds a project (and is no backup), or a project
    // file of before; none of the desk program's own files.
    private bool IsListed(FileInfo file)
    {
        if (OwnFiles.Contains(file.FullName))
            return false;
        if (IsJson(file.Name))
            return true;

        return IsZip(file.Name)
            && !file.Name.StartsWith(Backups.Prefix, StringComparison.OrdinalIgnoreCase)
            && !file.Name.StartsWith(Backups.OldPrefix, StringComparison.OrdinalIgnoreCase)
            && HoldsProject(file);
    }

    // Whether the ZIPs of the folder hold a project, by their path, with their size and time then: a ZIP is opened
    // again only when it changed. Load opened every ZIP of the folder each time, which a cloud drive with files on
    // demand may have to fetch first (the review's F14).
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, (long Length, DateTime Written, bool Holds)> _zipsSeen =
        new(StringComparer.OrdinalIgnoreCase);

    private bool HoldsProject(FileInfo file)
    {
        if (_zipsSeen.TryGetValue(file.FullName, out var seen) && seen.Length == file.Length && seen.Written == file.LastWriteTimeUtc)
            return seen.Holds;

        bool holds = ProjectZip.HoldsProject(file.FullName);
        _zipsSeen[file.FullName] = (file.Length, file.LastWriteTimeUtc, holds);
        return holds;
    }

    private static bool IsZip(string path)
    {
        return string.Equals(Path.GetExtension(path), ProjectZip.Ending, StringComparison.OrdinalIgnoreCase);
    }

    private static bool IsJson(string path)
    {
        return string.Equals(Path.GetExtension(path), JsonEnding, StringComparison.OrdinalIgnoreCase);
    }

    // A file right in the projects folder.
    private bool InFolder(string path)
    {
        return string.Equals(Path.GetDirectoryName(Path.GetFullPath(path)), Folder, StringComparison.OrdinalIgnoreCase);
    }

    // A file among the recent ones: the owner opened or saved it.
    private bool IsRecent(string path)
    {
        string file = Path.GetFullPath(path);
        return RecentPaths().Any(each => string.Equals(each, file, StringComparison.OrdinalIgnoreCase));
    }

    // A project's ZIP, or a ".json" file of before that is none of the desk program's own.
    private bool IsProjectFile(string path)
    {
        return (IsZip(path) || IsJson(path)) && !OwnFiles.Contains(Path.GetFullPath(path));
    }

    // The recent project files that are there now, as entries for the list.
    private ProjectEntry[] Recent()
    {
        var entries = new List<ProjectEntry>();
        foreach (string path in RecentPaths())
        {
            try
            {
                var file = new FileInfo(path);
                bool zipped = IsJson(path) && File.Exists(Path.ChangeExtension(path, ProjectZip.Ending));
                if (file.Exists && IsProjectFile(path) && !zipped)
                    entries.Add(new ProjectEntry(Path.GetFileNameWithoutExtension(file.Name), file.FullName, file.LastWriteTimeUtc));
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
            {
                // a drive that cannot be read now: left out until it can
            }
        }

        return [.. entries];
    }

    // The recent project files as noted, the last one first; whether they are there or not.
    private string[] RecentPaths()
    {
        if (_recentFile is null || !File.Exists(_recentFile))
            return [];

        try
        {
            RecentProjects? recent = JsonSerializer.Deserialize<RecentProjects>(File.ReadAllText(_recentFile), LastOptions);
            return recent?.Format == RecentFormat && recent.Paths is { } paths
                ? [.. paths.Where(path => !string.IsNullOrWhiteSpace(path)).Take(RecentCount)]
                : [];
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return [];
        }
    }

    // Call with the lock held. Puts a project file first among the recent ones. A note that cannot be written
    // costs only that: the list stays as it was.
    private void RememberRecent(string path)
    {
        if (_recentFile is null)
            return;

        string[] paths =
        [
            path,
            .. RecentPaths().Where(each => !string.Equals(each, path, StringComparison.OrdinalIgnoreCase)),
        ];
        try
        {
            string? folder = Path.GetDirectoryName(_recentFile);
            if (!string.IsNullOrEmpty(folder))
                Directory.CreateDirectory(folder);

            string written = _recentFile + ".new";
            File.WriteAllText(written, JsonSerializer.Serialize(new RecentProjects(RecentFormat, 1, [.. paths.Take(RecentCount)]), LastOptions));
            File.Move(written, _recentFile, overwrite: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // See above.
        }
    }

    private const string RecentFormat = "lumenet-recent-projects";

    // recent-projects.json: the project files opened or saved last, the last one first.
    private sealed record RecentProjects(string? Format, int Version, string[] Paths);

    private const string LastFormat = "lumenet-last-project";

    private static readonly JsonSerializerOptions LastOptions = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    // last-project.json: the file of the project open last, or the example it was.
    private sealed record LastProject(string? Format, int Version, string? Path, string? Example);

    // A project's sounds with the files beside its file ("Show sounds" beside "Show.json"), which the
    // store takes in: a project or an example brought from elsewhere plays them.
    private ProjectContent WithSoundsBeside(ProjectContent content, string path)
    {
        if (_soundFiles is null || !content.Sounds.Any(sound => sound is not null))
            return content;

        Sound?[] sounds = [.. content.Sounds];
        _soundFiles.LoadBeside(path, sounds);
        return content with { Sounds = sounds };
    }

    // Call with the lock held.
    private ProjectInfo CurrentInfo()
    {
        return new ProjectInfo(_name, _path, Unsaved: _desk.ProjectChanges != _savedChanges);
    }

    private string CurrentPath()
    {
        return _path ?? throw new DeskException("This project has no file yet. Save it under a name.");
    }

    // The file of the project with this name, as saving writes it: its ZIP. The rules for names keep it inside the
    // projects folder; the check at the end holds whatever those rules may have missed.
    private string PathOf(string? name)
    {
        ProjectName.Require(name);

        string path = Path.GetFullPath(Path.Combine(Folder, name + ProjectZip.Ending));
        if (!string.Equals(Path.GetDirectoryName(path), Folder, StringComparison.OrdinalIgnoreCase))
            throw new DeskException($"The project name \"{name}\" leads out of the projects folder.");
        if (OwnFiles.Contains(path) || OwnFiles.Contains(Path.ChangeExtension(path, JsonEnding)))
            throw new DeskException($"The name \"{name}\" is taken by a file of the desk program in this folder. Choose another name.");

        return path;
    }

    // The file of a project of the folder by its name, to load: its ZIP, else its file of before.
    private string ExistingPathOf(string name)
    {
        string zip = PathOf(name);
        string json = Path.ChangeExtension(zip, JsonEnding);
        if (File.Exists(zip) || !File.Exists(json))
            return zip;
        if (OwnFiles.Contains(json))
            throw new DeskException($"The name \"{name}\" is taken by a file of the desk program in this folder. Choose another name.");

        return json;
    }

    // Writes the project's ZIP; a temporary file first, which then takes the place of the old one (see ProjectZip.Write),
    // the old one going to "earlier" when given. Returns the names of the sound files there were none of.
    private string[] WriteFile(string path, string name, ProjectContent content, string? earlier = null)
    {
        try
        {
            return ProjectZip.Write(path, name, content, _soundFiles, earlier);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            throw new DeskException($"The project could not be saved as {path}. {e.Message}");
        }
    }

    // Reads a project: from its ZIP, sounds and all, or from a project file of before with its sounds beside it.
    private ProjectContent ReadProject(string name, string path)
    {
        try
        {
            if (IsZip(path))
                return ProjectZip.Read(path, _soundFiles);

            ProjectContent content;
            using (FileStream stream = File.OpenRead(path))
                content = ProjectFormat.Read(stream);

            return WithSoundsBeside(content, path);
        }
        catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException)
        {
            throw new DeskException($"There is no project \"{name}\".");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            throw new DeskException($"The project \"{name}\" could not be loaded. {e.Message}");
        }
    }
}
