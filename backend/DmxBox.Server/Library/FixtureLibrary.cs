using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace DmxBox.Server.Library;

/// <summary>A light of the libraries as the Patch page lists it: who makes it, its model, its kind, and its modes with how many channels each has.</summary>
/// <remarks>Public only because the page asks for it.</remarks>
public sealed record LibraryEntry(string Library, string Source, string Maker, string Model, string Category, LibraryEntryMode[] Modes);

/// <summary>A mode of a light of the list: its name, and how many channels it has.</summary>
public sealed record LibraryEntryMode(string Name, int Channels);

/// <summary>
/// How the lists of lights stand: when they were listed from the libraries (milliseconds since 1970),
/// how many lights each library gave, and whether they are a newer copy that Look for newer lists
/// brought, rather than the lists Lunet carries in itself.
/// </summary>
public sealed record LightsInfo(long Listed, int Ofl, int Qlc, bool Downloaded);

/// <summary>
/// How an update of the lists goes: files of lights read so far of all that changed, and at the end the
/// lists as they stand then, with a sentence for the page.
/// </summary>
public sealed record LightsStep(int Done, int Total, LightsInfo? Info, string? Said);

/// <summary>The lists of lights as a file: the lights of both libraries, when they were listed, and from which state of each repository.</summary>
internal sealed record LightsFile(string Format, int Version, long Listed, Dictionary<string, string> Commits, LibraryLight[] Lights)
{
    public const string ThisFormat = "lunet-lights";
    public const int ThisVersion = 1;
}

/// <summary>
/// The two fixture libraries, the Open Fixture Library and that of QLC+, as Lunet carries them in itself
/// (made by <c>--make-lights</c>, see <see cref="LightsCommand"/>) so that lights are added without the
/// internet. Look for newer lists (<see cref="UpdateAsync"/>) reads the libraries' repositories on GitHub
/// again, only the files that changed, and keeps the newer lists beside the LAN password; they are used
/// from then on, also after a start, until Lunet carries newer ones itself.
/// </summary>
internal sealed class FixtureLibrary
{
    /// <summary>The name of the lists Lunet carries, among the resources of the program.</summary>
    public const string ResourceName = "lunet-lights.json.gz";

    /// <summary>The name of Jahoda, Lunet's own list (lights neither library has), among the resources of the program.</summary>
    public const string JahodaResourceName = "lunet-jahoda.json";

    /// <summary>The name of the newer lists an update keeps, beside the LAN password.</summary>
    public const string DownloadedName = "lights.json.gz";

    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly string _downloadedPath;
    private readonly Func<Stream?> _carried;
    private readonly Func<Stream?> _jahoda;
    private readonly ILogger? _log;
    private LibraryLight[]? _jahodaLights;
    private readonly Lock _lock = new();
    private Lists? _lists;
    private bool _updating;

    /// <param name="downloadedPath">Where newer lists are kept, and found again.</param>
    /// <param name="carried">The lists Lunet carries in itself; the program's resource unless a test gives others.</param>
    /// <param name="log">Says what could not be read.</param>
    /// <param name="jahoda">Jahoda, Lunet's own list; the program's resource unless a test gives another.</param>
    public FixtureLibrary(string downloadedPath, Func<Stream?>? carried = null, ILogger? log = null, Func<Stream?>? jahoda = null)
    {
        _downloadedPath = downloadedPath;
        _carried = carried ?? (() => typeof(FixtureLibrary).Assembly.GetManifestResourceStream(ResourceName));
        _jahoda = jahoda ?? (() => typeof(FixtureLibrary).Assembly.GetManifestResourceStream(JahodaResourceName));
        _log = log;
    }

    // Jahoda's lights, read once: they come with the program and go with every list in use, a newer one too.
    private LibraryLight[] JahodaLights()
    {
        if (_jahodaLights is { } read)
            return read;

        try
        {
            using Stream? stream = _jahoda();
            read = stream is null ? [] : JsonSerializer.Deserialize<LibraryLight[]>(stream, Json) ?? [];
        }
        catch (JsonException e)
        {
            _log?.LogWarning("Jahoda, Lunet's own list of lights, cannot be read: {Message}", e.Message);
            read = [];
        }

        return _jahodaLights = read;
    }

    /// <summary>How the lists stand.</summary>
    public LightsInfo Info => Current.Info;

    /// <summary>Every light of both libraries, by maker and model, for the list of the Patch page.</summary>
    public LibraryEntry[] Index => Current.Index;

    /// <summary>A light of the libraries with its channels; null for one the lists do not have.</summary>
    public LibraryLight? Find(string source)
    {
        return Current.BySource.GetValueOrDefault(source ?? "");
    }

    // The lists in use: read at the first question, the newer of those carried and those an update kept.
    private Lists Current
    {
        get
        {
            Lists? lists = Volatile.Read(ref _lists);
            if (lists is not null)
                return lists;
            lock (_lock)
            {
                _lists ??= Load();
                return _lists;
            }
        }
    }

    private Lists Load()
    {
        LightsFile? carried = ReadCarried();

        LightsFile? downloaded = null;
        try
        {
            if (File.Exists(_downloadedPath))
            {
                using FileStream stream = File.OpenRead(_downloadedPath);
                downloaded = Read(stream);
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidDataException)
        {
            _log?.LogWarning("The newer lists of lights in {Path} cannot be read: {Message}", _downloadedPath, e.Message);
        }

        // the newer of the two: a newer Lunet carries newer lists than those an older one brought
        if (downloaded is not null && (carried is null || downloaded.Listed > carried.Listed))
            return new Lists(downloaded, downloaded: true, JahodaLights());
        return new Lists(carried ?? Empty, downloaded: false, JahodaLights());
    }

    private static readonly LightsFile Empty = new(LightsFile.ThisFormat, LightsFile.ThisVersion, 0, [], []);

    // The share of a library's lights newer lists may lose: more is no newer list but a change upstream that this
    // Lunet does not read (the review's F10).
    private const double MostLost = 0.1;

    // The lists Lunet carries in itself; null when they cannot be read.
    private LightsFile? ReadCarried()
    {
        try
        {
            using Stream? stream = _carried();
            return stream is null ? null : Read(stream);
        }
        catch (Exception e) when (e is IOException or JsonException or InvalidDataException)
        {
            _log?.LogWarning("The lists of lights Lunet carries cannot be read: {Message}", e.Message);
            return null;
        }
    }

    // A sentence when newer lists hold far fewer lights of a library than the lists in use or those Lunet carries;
    // null when they do not.
    private string? Shrunk(LightsFile newer, LightsFile current)
    {
        LightsFile? carried = ReadCarried();
        static int Count(LightsFile file, string library) => file.Lights.Count(light => light.Library == library);
        foreach ((string library, string name) in new[] { (LibraryLight.Ofl, "the Open Fixture Library"), (LibraryLight.Qlc, "QLC+") })
        {
            int had = Math.Max(Count(current, library), carried is null ? 0 : Count(carried, library));
            int has = Count(newer, library);
            if (had > 0 && has < had * (1 - MostLost))
                return $"The newer lists have only {has} of the {had} lights of {name}: they are not taken. A newer Lunet may read them.";
        }

        return null;
    }

    /// <summary>
    /// Back to the lists Lunet carries: the newer lists an update kept are deleted. False when the lists in use are
    /// those Lunet carries already.
    /// </summary>
    /// <exception cref="DeskException">An update runs, or the newer lists cannot be deleted.</exception>
    public bool UseBuiltIn()
    {
        lock (_lock)
        {
            if (_updating)
                throw new DeskException("The lists of lights are being updated: wait until that is done.");
            if (!Current.Info.Downloaded)
                return false;

            try
            {
                File.Delete(_downloadedPath);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                throw new DeskException($"The newer lists of lights cannot be deleted: {e.Message}");
            }

            _lists = new Lists(ReadCarried() ?? Empty, downloaded: false, JahodaLights());
            return true;
        }
    }

    /// <summary>Reads a file of the lists (JSON, compressed with gzip).</summary>
    /// <exception cref="InvalidDataException">It is no such file.</exception>
    internal static LightsFile Read(Stream stream)
    {
        using var gzip = new GZipStream(stream, CompressionMode.Decompress, leaveOpen: true);
        LightsFile? file = JsonSerializer.Deserialize<LightsFile>(gzip, Json);
        if (file is null || file.Format != LightsFile.ThisFormat || file.Version > LightsFile.ThisVersion || file.Lights is null)
            throw new InvalidDataException("It is no file of the lists of lights, or one of a newer Lunet.");
        return file with { Commits = file.Commits ?? [] };
    }

    /// <summary>Writes a file of the lists: JSON, compressed with gzip.</summary>
    internal static void Write(LightsFile file, Stream stream)
    {
        using var gzip = new GZipStream(stream, CompressionLevel.SmallestSize, leaveOpen: true);
        JsonSerializer.Serialize(gzip, file, Json);
    }

    /// <summary>
    /// Look for newer lists: the repositories of both libraries are asked how they stand, and the files of the
    /// lights that changed since the lists in use were made are read and made into lights; the others are taken
    /// over as they are. Newer lists are kept, and used from then on. Steps tell how far it is.
    /// </summary>
    /// <exception cref="DeskException">An update runs already, or GitHub cannot be asked.</exception>
    public async IAsyncEnumerable<LightsStep> UpdateAsync(
        LightsUpdate update, [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken cancel)
    {
        lock (_lock)
        {
            if (_updating)
                throw new DeskException("The lists of lights are being updated already.");
            _updating = true;
        }

        try
        {
            LightsFile current = Current.File;
            var steps = System.Threading.Channels.Channel.CreateUnbounded<LightsStep>();
            Task<LightsFile?> work = Task.Run(async () =>
            {
                try
                {
                    return await update.FetchAsync(current, (done, total) => steps.Writer.TryWrite(new LightsStep(done, total, null, null)), cancel);
                }
                finally
                {
                    steps.Writer.TryComplete();
                }
            }, cancel);

            await foreach (LightsStep step in steps.Reader.ReadAllAsync(cancel))
                yield return step;

            LightsFile? newer = await work;
            if (newer is null)
            {
                yield return new LightsStep(0, 0, Info, "The lists are the newest the libraries have.");
                yield break;
            }

            if (Shrunk(newer, current) is { } lost)
                throw new DeskException(lost);

            Keep(newer);
            int changed = newer.Lights.Count(light => !current.Lights.Any(old => old.Source == light.Source && old.Sha == light.Sha));
            yield return new LightsStep(0, 0, Info, changed == 0 ? "The lists are up to date." : $"{changed} lights are new or changed.");
        }
        finally
        {
            lock (_lock)
                _updating = false;
        }
    }

    // Newer lists: kept beside the LAN password, and used from now on.
    private void Keep(LightsFile file)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(_downloadedPath))!);
            string temporary = _downloadedPath + ".new";
            using (FileStream stream = File.Create(temporary))
                Write(file, stream);
            File.Move(temporary, _downloadedPath, overwrite: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            _log?.LogWarning("The newer lists of lights cannot be kept in {Path}: {Message} They are used until the desk program stops.", _downloadedPath, e.Message);
        }

        lock (_lock)
            _lists = new Lists(file, downloaded: true, JahodaLights());
    }

    // The lists in use, with what the page asks of them made once: the libraries' lights, and Jahoda's after them.
    private sealed class Lists
    {
        public Lists(LightsFile file, bool downloaded, LibraryLight[] jahoda)
        {
            File = file;
            LibraryLight[] lights = [.. file.Lights, .. jahoda];
            BySource = new Dictionary<string, LibraryLight>(StringComparer.Ordinal);
            foreach (LibraryLight light in lights)
                BySource.TryAdd(light.Source, light);
            Index = lights
                .Select(light => new LibraryEntry(
                    light.Library, light.Source, light.Maker, light.Model, light.Categories.FirstOrDefault() ?? "",
                    light.Modes.Select(mode => new LibraryEntryMode(mode.Name, mode.Channels.Length)).ToArray()))
                .ToArray();
            Info = new LightsInfo(
                file.Listed,
                file.Lights.Count(light => light.Library == LibraryLight.Ofl),
                file.Lights.Count(light => light.Library == LibraryLight.Qlc),
                downloaded);
        }

        public LightsFile File { get; }

        public Dictionary<string, LibraryLight> BySource { get; }

        public LibraryEntry[] Index { get; }

        public LightsInfo Info { get; }
    }
}
