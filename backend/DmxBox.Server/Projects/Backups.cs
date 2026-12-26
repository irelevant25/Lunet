using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace DmxBox.Server.Projects;

/// <summary>Where the backups go, whether a save makes one, and how many are kept. It belongs to the PC (backup.json).</summary>
/// <param name="Folder">The folder, as a full path; empty while none is chosen.</param>
/// <param name="OnSave">True: every save of the project makes a backup.</param>
/// <param name="Keep">How many backups the folder keeps: the oldest go.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record BackupSetup(string Folder, bool OnSave, int Keep)
{
    /// <summary>How many backups a folder keeps at first.</summary>
    public const int DefaultKeep = 30;

    /// <summary>The most backups a folder keeps.</summary>
    public const int MaxKeep = 1000;

    /// <summary>No folder yet: a save makes a backup once there is one.</summary>
    public static readonly BackupSetup None = new("", OnSave: true, DefaultKeep);

    // A whole path of a folder of backups, as this system writes one.
    private static readonly string WholePathExample = OperatingSystem.IsWindows()
        ? @"G:\My Drive\Lunet backups"
        : "/media/usb/Lunet backups";

    /// <summary>The setup, if it is possible.</summary>
    /// <exception cref="DeskException">The folder is no full path, or the number is out of range.</exception>
    internal BackupSetup Checked()
    {
        string folder = (Folder ?? "").Trim();
        if (folder.Length > 0 && (!Path.IsPathFullyQualified(folder) || folder.IndexOfAny(Path.GetInvalidPathChars()) >= 0))
            throw new DeskException($"The folder of the backups has to be a whole path, like {WholePathExample}.");
        if (Keep is < 1 or > MaxKeep)
            throw new DeskException($"A folder keeps 1 to {MaxKeep} backups of each project.");
        return this with { Folder = folder };
    }
}

/// <summary>The backups as the Backup tab of Settings shows them.</summary>
/// <param name="Folder">The folder; empty while none is chosen.</param>
/// <param name="OnSave">True: every save makes a backup.</param>
/// <param name="Keep">How many backups of each project the folder keeps.</param>
/// <param name="Last">The newest backup in the folder, its file name; null for none.</param>
/// <param name="LastAt">When it was made, in milliseconds since 1970 (UTC); null for none.</param>
/// <param name="Count">How many backups the folder has.</param>
/// <param name="Problem">Why the folder cannot be used now (not there, cannot be written); null while it can.</param>
/// <param name="GoogleDrive">A folder in "My Drive" of Google Drive for desktop, to choose; null where it is not installed.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record BackupView(
    string Folder, bool OnSave, int Keep, string? Last, long? LastAt, int Count, string? Problem, string? GoogleDrive);

/// <summary>The backups of one project in the folder, as the Backup tab lists them.</summary>
/// <param name="Project">The project, as the names of its backups say it.</param>
/// <param name="Bytes">How big they are together.</param>
/// <param name="Backups">Each of them, the newest first.</param>
/// <remarks>Public only because the hub's answers are.</remarks>
public sealed record BackupProjectView(string Project, long Bytes, BackupFileView[] Backups);

/// <summary>One backup in the folder.</summary>
/// <param name="File">Its file's name.</param>
/// <param name="Bytes">How big it is.</param>
/// <param name="At">When it was made, in milliseconds since 1970 (UTC).</param>
/// <remarks>Public only because the hub's answers are.</remarks>
public sealed record BackupFileView(string File, long Bytes, long At);

/// <summary>A backup that was made: its file, and the sound files of the project it could not hold.</summary>
/// <param name="File">The file's name.</param>
/// <param name="Missing">The sound files the desk program does not have.</param>
/// <param name="Backups">The backups now.</param>
/// <remarks>Public only because the hub's answers are.</remarks>
public sealed record BackupMade(string File, string[] Missing, BackupView Backups);

/// <summary>
/// Backups: everything Export can take (the project with its sound files, the stage, the settings and the
/// keyboard of the PC, the MIDI), one ZIP each time (<see cref="SoundPack"/>), into a folder of the PC.
/// A folder that Google Drive for desktop syncs, in "My Drive", goes up to Google Drive by itself; so
/// does one of OneDrive or Dropbox. The page on the PC asks for a backup (Back up now, and after a save);
/// the desk program writes it, keeps the newest <see cref="BackupSetup.Keep"/> of each project and deletes older
/// ones of its own (their names begin with <see cref="Prefix"/>), never another file. Import brings one back.
/// </summary>
/// <remarks>Thread-safe.</remarks>
internal sealed partial class Backups
{
    /// <summary>How the name of every backup begins; only such files are ever deleted.</summary>
    public const string Prefix = "Lunet backup - ";

    /// <summary>How the backups began before Lunet was renamed: they are still listed and kept in the count.</summary>
    public const string OldPrefix = "Lumenet backup - ";

    private readonly Lock _lock = new();
    private readonly BackupSetupFile _file;
    private readonly SoundStore _store;
    private readonly Func<DateTime> _now;
    private BackupSetup _setup;

    /// <summary>The backups of the PC.</summary>
    /// <param name="file">backup.json.</param>
    /// <param name="store">The sound files of the desk program.</param>
    /// <param name="now">The time of now, as the PC has it; null for the clock (the tests pass theirs).</param>
    public Backups(BackupSetupFile file, SoundStore store, Func<DateTime>? now = null)
    {
        _file = file;
        _store = store;
        _now = now ?? (() => DateTime.Now);
        _setup = file.Read();
    }

    /// <summary>The backups as the Backup tab shows them.</summary>
    public BackupView View
    {
        get
        {
            lock (_lock)
                return ViewLocked();
        }
    }

    /// <summary>
    /// The backups in the folder by project, with their sizes and times: the project with the newest backup first, its
    /// backups the newest first. Empty while no folder is chosen or it cannot be read.
    /// </summary>
    public BackupProjectView[] List()
    {
        lock (_lock)
        {
            if (_setup.Folder.Length == 0)
                return [];

            FileInfo[] backups;
            try
            {
                var folder = new DirectoryInfo(_setup.Folder);
                backups = folder.Exists ? BackupsIn(folder) : [];
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException or ArgumentException)
            {
                return [];
            }

            return [.. backups
                .Select(file => (Project: ProjectOf(file.Name), File: file))
                .Where(entry => entry.Project is not null)
                .GroupBy(entry => entry.Project!, StringComparer.Ordinal)
                .Select(group => new BackupProjectView(
                    group.Key,
                    group.Sum(entry => SizeOf(entry.File)),
                    [.. group.Select(entry => new BackupFileView(
                        entry.File.Name,
                        SizeOf(entry.File),
                        new DateTimeOffset(entry.File.LastWriteTimeUtc).ToUnixTimeMilliseconds()))]))];
        }
    }

    /// <summary>
    /// Deletes one backup of the folder, by its file's name: only a file whose name is a backup's (it begins with
    /// <see cref="Prefix"/> and ends with its time), right in the folder, never another file.
    /// </summary>
    /// <param name="file">The name of the backup's file.</param>
    /// <returns>The backups now.</returns>
    /// <exception cref="DeskException">The name is no backup's, the backup is not there, or it cannot be deleted.</exception>
    public BackupView Delete(string? file)
    {
        if (string.IsNullOrEmpty(file) || Path.GetFileName(file) != file || ProjectOf(file) is null)
            throw new DeskException($"\"{file}\" is no backup.");

        lock (_lock)
        {
            if (_setup.Folder.Length == 0)
                throw new DeskException("No folder of backups is chosen.");

            string path = Path.Combine(_setup.Folder, file);
            if (!File.Exists(path))
                throw new DeskException($"The backup \"{file}\" is not in the folder (any more).");

            try
            {
                File.Delete(path);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                throw new DeskException($"The backup \"{file}\" cannot be deleted: {e.Message}");
            }

            return ViewLocked();
        }
    }

    // How big a file is; 0 for one gone meanwhile.
    private static long SizeOf(FileInfo file)
    {
        try
        {
            return file.Length;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return 0;
        }
    }

    /// <summary>Another folder, another number to keep, a save that makes a backup or not; kept in backup.json.</summary>
    /// <param name="setup">The setup.</param>
    /// <exception cref="DeskException">It is not possible, or backup.json cannot be written.</exception>
    public BackupView Set(BackupSetup setup)
    {
        BackupSetup checkedSetup = (setup ?? throw new DeskException("Which backups?")).Checked();
        lock (_lock)
        {
            try
            {
                _file.Write(checkedSetup);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                throw new DeskException($"The setup of the backups cannot be kept in {_file.Path}: {e.Message}");
            }

            _setup = checkedSetup;
            return ViewLocked();
        }
    }

    /// <summary>
    /// Makes a backup of a text of Export: a ZIP in the folder, named after the project and the time,
    /// "Lunet backup - Concert - 2026-11-26 14.05.33.zip". It is written beside under another name and
    /// takes its own one when it is whole, so that a sync never takes half a file. Older backups of the same
    /// project beyond the number to keep go; those of other projects stay.
    /// </summary>
    /// <param name="json">The text of Export with every part.</param>
    /// <param name="project">The name of the project.</param>
    /// <exception cref="DeskException">No folder is chosen, it cannot be reached, or the text is no Export of a project.</exception>
    public BackupMade Write(string json, string project)
    {
        // Only a project is backed up: anything else writes nothing, and never deletes a real backup to make room.
        if (!SoundPack.HoldsProject(json))
            throw new DeskException("A backup needs a project: the text holds none.");

        lock (_lock)
        {
            string folder = _setup.Folder;
            if (folder.Length == 0)
                throw new DeskException("Choose the folder of the backups first.");

            string name = $"{Prefix}{SoundPack.SafeName(project)} - {_now().ToString("yyyy-MM-dd HH.mm.ss", CultureInfo.InvariantCulture)}.zip";
            string path = Path.Combine(folder, name);
            string partial = path + ".partial";
            string[] missing;
            try
            {
                Directory.CreateDirectory(folder);
                using (var output = new FileStream(partial, FileMode.Create, FileAccess.Write, FileShare.None))
                    missing = SoundPack.Write(output, json, _store);
                DiskRoom.RequireLeft(folder, "the backup");
                File.Move(partial, path, overwrite: true);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                TryDelete(partial);
                throw new DeskException($"The backup cannot be written to {folder}: {e.Message}");
            }
            catch (DeskException)
            {
                TryDelete(partial);
                throw;
            }

            Prune(folder, SoundPack.SafeName(project), _setup.Keep);
            return new BackupMade(name, missing, ViewLocked());
        }
    }

    /// <summary>
    /// The folder "Lunet backups" in "My Drive" of Google Drive for desktop, where it is installed: on a
    /// drive of its own (G:\My Drive), or in the user's folder (the way of the older Backup and Sync).
    /// Null where none is found.
    /// </summary>
    public static string? GoogleDriveFolder()
    {
        var candidates = new List<string>();
        foreach (DriveInfo drive in SafeDrives())
            candidates.Add(Path.Combine(drive.RootDirectory.FullName, "My Drive"));
        string home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile, Environment.SpecialFolderOption.DoNotVerify);
        if (home.Length > 0)
        {
            candidates.Add(Path.Combine(home, "My Drive"));
            candidates.Add(Path.Combine(home, "Google Drive"));
        }

        string? found = candidates.FirstOrDefault(Directory.Exists);
        return found is null ? null : Path.Combine(found, "Lunet backups");
    }

    // Call with the lock held.
    private BackupView ViewLocked()
    {
        string? problem = null;
        FileInfo[] backups = [];
        if (_setup.Folder.Length > 0)
        {
            try
            {
                var folder = new DirectoryInfo(_setup.Folder);
                if (folder.Exists)
                    backups = BackupsIn(folder);
                else if (!Directory.Exists(Path.GetPathRoot(_setup.Folder)))
                    problem = $"{Path.GetPathRoot(_setup.Folder)} is not there now: is the drive connected, and Google Drive running?";
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException)
            {
                problem = $"The folder cannot be read: {e.Message}";
            }
        }

        FileInfo? last = backups.FirstOrDefault();
        return new BackupView(
            _setup.Folder,
            _setup.OnSave,
            _setup.Keep,
            last?.Name,
            last is null ? null : new DateTimeOffset(last.LastWriteTimeUtc).ToUnixTimeMilliseconds(),
            backups.Length,
            problem,
            GoogleDriveFolder());
    }

    // The backups in a folder, the newest first: those of Lumenet before the rename too.
    private static FileInfo[] BackupsIn(DirectoryInfo folder)
    {
        return [.. folder.EnumerateFiles(Prefix + "*.zip").Concat(folder.EnumerateFiles(OldPrefix + "*.zip"))
            .OrderByDescending(file => file.LastWriteTimeUtc).ThenByDescending(file => file.Name, StringComparer.Ordinal)];
    }

    /// <summary>
    /// The project a backup's file is of, by its name: "Concert" for "Lunet backup - Concert - 2026-11-26
    /// 14.05.33.zip" (or the same of Lumenet before the rename); null for a name that is no backup's.
    /// </summary>
    /// <param name="fileName">The name of the file.</param>
    internal static string? ProjectOf(string fileName)
    {
        string? rest = fileName.StartsWith(Prefix, StringComparison.Ordinal) ? fileName[Prefix.Length..]
            : fileName.StartsWith(OldPrefix, StringComparison.Ordinal) ? fileName[OldPrefix.Length..]
            : null;
        Match time = rest is null ? Match.Empty : BackupTime().Match(rest);
        return time.Success ? rest![..time.Index] : null;
    }

    // " - 2026-11-26 14.05.33.zip" at the end of a backup's name.
    [GeneratedRegex(@" - \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}\.zip$", RegexOptions.CultureInvariant)]
    private static partial Regex BackupTime();

    // The backups of one project beyond the newest "keep" go: thirty saves of one show in an evening leave those of
    // another alone. One that cannot be deleted now stays until the next time.
    private static void Prune(string folder, string project, int keep)
    {
        try
        {
            foreach (FileInfo old in BackupsIn(new DirectoryInfo(folder)).Where(file => ProjectOf(file.Name) == project).Skip(keep))
                TryDelete(old.FullName);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // the next backup tries again
        }
    }

    private static void TryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // it stays
        }
    }

    // The drives that answer: a drive that is gone or not ready (an empty card reader) is passed over.
    private static IEnumerable<DriveInfo> SafeDrives()
    {
        DriveInfo[] drives;
        try
        {
            drives = DriveInfo.GetDrives();
        }
        catch (IOException)
        {
            yield break;
        }

        foreach (DriveInfo drive in drives)
        {
            bool ready;
            try
            {
                ready = drive.IsReady && drive.DriveType is DriveType.Fixed or DriveType.Network or DriveType.Removable;
            }
            catch (IOException)
            {
                ready = false;
            }

            if (ready)
                yield return drive;
        }
    }
}

/// <summary>backup.json: the setup of the backups, beside midi.json and the LAN password.</summary>
internal sealed class BackupSetupFile
{
    /// <summary>The name of the file, beside the LAN password.</summary>
    public const string FileName = "backup.json";

    private const string Format = "lumenet-backup";
    private const int Version = 1;

    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly string _path;
    private readonly ILogger _log;

    /// <summary>The file at this path.</summary>
    /// <param name="path">Usually backup.json beside the LAN password.</param>
    /// <param name="log">Where a file that cannot be read is told about.</param>
    public BackupSetupFile(string path, ILogger log)
    {
        _path = path;
        _log = log;
    }

    /// <summary>The path of the file.</summary>
    public string Path => _path;

    /// <summary>The setup in the file; none when there is no file or it cannot be read.</summary>
    public BackupSetup Read()
    {
        if (!File.Exists(_path))
            return BackupSetup.None;

        try
        {
            FileShape? shape = JsonSerializer.Deserialize<FileShape>(File.ReadAllText(_path), Options);
            if (shape is null || shape.Format != Format)
                throw new DeskException("It is no setup of the backups of Lunet.");

            return new BackupSetup(shape.Folder ?? "", shape.OnSave ?? true, shape.Keep ?? BackupSetup.DefaultKeep).Checked();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or DeskException)
        {
            _log.LogWarning("The setup of the backups {File} cannot be read ({Reason}): there are none until a folder is chosen.", _path, e.Message);
            return BackupSetup.None;
        }
    }

    /// <summary>Writes the setup, beside the file first and then in its place.</summary>
    /// <param name="setup">The setup, checked.</param>
    public void Write(BackupSetup setup)
    {
        string? folder = System.IO.Path.GetDirectoryName(_path);
        if (!string.IsNullOrEmpty(folder))
            Directory.CreateDirectory(folder);

        string written = _path + ".new";
        var shape = new FileShape { Format = Format, Version = Version, Folder = setup.Folder, OnSave = setup.OnSave, Keep = setup.Keep };
        File.WriteAllText(written, JsonSerializer.Serialize(shape, Options));
        File.Move(written, _path, overwrite: true);
    }

    // The file as JSON.
    private sealed class FileShape
    {
        [JsonPropertyOrder(-2)]
        public string? Format { get; set; }

        [JsonPropertyOrder(-1)]
        public int Version { get; set; }

        public string? Folder { get; set; }

        public bool? OnSave { get; set; }

        public int? Keep { get; set; }
    }
}
