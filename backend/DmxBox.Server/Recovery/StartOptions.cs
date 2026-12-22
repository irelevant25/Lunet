using System.Text.Json;
using System.Text.Json.Serialization;

namespace DmxBox.Server.Recovery;

/// <summary>
/// What the desk program does as it starts: whether it opens the project that was open last (when no
/// autosave brings unsaved work back), what it does when it finds that it stopped in the middle of a
/// show (see ShowRecovery), and how the sounds come back when the show continues. They
/// belong to the desk program, as the autosave does (start-options.json beside the autosave file), and
/// only a page on the PC changes them.
/// </summary>
/// <param name="OpenLastProject">True (at first): the project that was open last opens at the start.</param>
/// <param name="AfterCrash">
/// <see cref="Ask"/> (at first): every page asks whether the show continues, and the lights keep the look
/// the box holds meanwhile; <see cref="Continue"/>: it continues by itself; <see cref="Clean"/>: it starts
/// clean, as a start always did.
/// </param>
/// <param name="SoundFade">
/// How the sounds that played come back when the show continues: in so many seconds of fade-in, from
/// where they stopped (0: at once; 1 at first), or <see cref="SoundsOff"/>: they stay off.
/// </param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record StartOptions(bool OpenLastProject, string AfterCrash, double SoundFade)
{
    /// <summary>After a crash every page asks, and the lights keep their look until one answers.</summary>
    public const string Ask = "ask";

    /// <summary>After a crash the show continues by itself.</summary>
    public const string Continue = "continue";

    /// <summary>After a crash the desk starts clean: every fader at zero, the stack off.</summary>
    public const string Clean = "clean";

    /// <summary>The sounds stay off when the show continues.</summary>
    public const double SoundsOff = -1;

    /// <summary>The choices of <see cref="SoundFade"/>, as Settings offers them.</summary>
    public static readonly double[] SoundFades = [SoundsOff, 0, 1, 2, 3, 5];

    /// <summary>The choices of <see cref="ExitFade"/>, as Settings offers them: 0 holds the last look.</summary>
    public static readonly double[] ExitFades = [0, 1, 2, 3, 5];

    /// <summary>The choices of <see cref="BlackoutFade"/>, as Settings offers them: 0 at once.</summary>
    public static readonly double[] BlackoutFades = [0, 1, 2, 3, 5];

    /// <summary>
    /// How long Black out takes to go dark, and to come back: 0 (at first) at once; the end of a play wants a fade.
    /// </summary>
    public double BlackoutFade { get; init; }

    /// <summary>
    /// The channels parked at a level of their own, as "12=150, 13=255": the house lights or a work light, which the
    /// faders, Black out, Clear, the stack and a load leave alone. Channels as Lunet counts them, 1 to 8192, and levels
    /// 0 to 255. Empty (at first) for none.
    /// </summary>
    public string Parked { get; init; } = "";

    /// <summary>The parked channels as the desk takes them: channel 1 at 0.</summary>
    /// <exception cref="DeskException">A part is no "channel=level", or out of range.</exception>
    internal IReadOnlyDictionary<int, byte> ParkedChannels()
    {
        var parked = new Dictionary<int, byte>();
        foreach (string part in (Parked ?? "").Split([',', ';', '\n'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            string[] sides = part.Split('=', StringSplitOptions.TrimEntries);
            if (sides.Length != 2 || !int.TryParse(sides[0], out int channel) || !int.TryParse(sides[1], out int level)
                || channel is < 1 or > Desk.MaxChannels || level is < 0 or > 255)
            {
                throw new DeskException($"A parked channel is written as channel=level, a channel from 1 to {Desk.MaxChannels} and a level from 0 to 255: not \"{part}\".");
            }

            parked[channel - 1] = (byte)level;
        }

        return parked;
    }

    /// <summary>A desk program that was never told otherwise.</summary>
    public static readonly StartOptions Default = new(OpenLastProject: true, Ask, SoundFade: 1);

    /// <summary>
    /// What the lights do when the desk program ends as it should (Exit, Windows shutting down, Ctrl+C), the same for
    /// every output: 0 (at first) holds the last look (a box, an interface and a node keep it, sACN is not ended);
    /// so many seconds fades the light to dark first (the attributes stay), and then every output ends. A crash
    /// still holds what the outputs can hold.
    /// </summary>
    public double ExitFade { get; init; }

    /// <summary>The options, if they are among the choices.</summary>
    /// <exception cref="DeskException">Another choice.</exception>
    internal StartOptions Checked()
    {
        if (AfterCrash is not (Ask or Continue or Clean))
            throw new DeskException($"After a crash the desk asks (\"{Ask}\"), continues (\"{Continue}\") or starts clean (\"{Clean}\"), not \"{AfterCrash}\".");
        if (!SoundFades.Contains(SoundFade))
            throw new DeskException($"The sounds come back in {string.Join(", ", SoundFades.Where(seconds => seconds >= 0))} seconds, or stay off ({SoundsOff}), not in {SoundFade}.");
        if (!ExitFades.Contains(ExitFade))
            throw new DeskException($"When Lunet ends, the lights hold (0) or fade out in {string.Join(", ", ExitFades.Where(seconds => seconds > 0))} seconds, not in {ExitFade}.");
        if (!BlackoutFades.Contains(BlackoutFade))
            throw new DeskException($"Black out goes at once (0) or fades in {string.Join(", ", BlackoutFades.Where(seconds => seconds > 0))} seconds, not in {BlackoutFade}.");

        // the parked channels written the one way, in the order of the channels
        IReadOnlyDictionary<int, byte> parked = ParkedChannels();
        return this with { Parked = string.Join(", ", parked.OrderBy(pair => pair.Key).Select(pair => $"{pair.Key + 1}={pair.Value}")) };
    }
}

/// <summary>
/// The start options of this desk program, read from start-options.json at its start and written there
/// when a page on the PC changes them. A file that cannot be read is put aside as start-options.json.bad,
/// and the usual options hold.
/// </summary>
internal sealed class StartOptionsStore
{
    /// <summary>The name of the file, beside the autosave file.</summary>
    public const string FileName = "start-options.json";

    private const string Format = "lumenet-start-options";
    private const int Version = 1;

    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    private readonly Lock _lock = new();
    private readonly string _path;
    private readonly ILogger _log;
    private StartOptions _options;

    /// <summary>Reads the options, or takes the usual ones.</summary>
    /// <param name="path">Usually start-options.json beside the autosave file.</param>
    /// <param name="log">Where a file that cannot be read is told about.</param>
    public StartOptionsStore(string path, ILogger log)
    {
        _path = path;
        _log = log;
        _options = Read();
    }

    /// <summary>The options as they are now.</summary>
    public StartOptions Current
    {
        get
        {
            lock (_lock)
                return _options;
        }
    }

    /// <summary>Takes new options and keeps them for the next start.</summary>
    /// <param name="options">The options.</param>
    /// <returns>The options as they are now.</returns>
    /// <exception cref="DeskException">An option is not among the choices, or the file cannot be written.</exception>
    public StartOptions Set(StartOptions options)
    {
        StartOptions checkedOptions = options.Checked();
        lock (_lock)
        {
            try
            {
                string? folder = Path.GetDirectoryName(_path);
                if (!string.IsNullOrEmpty(folder))
                    Directory.CreateDirectory(folder);

                string written = _path + ".new";
                var shape = new FileShape
                {
                    Format = Format,
                    Version = Version,
                    OpenLastProject = checkedOptions.OpenLastProject,
                    AfterCrash = checkedOptions.AfterCrash,
                    SoundFade = checkedOptions.SoundFade,
                    ExitFade = checkedOptions.ExitFade,
                    BlackoutFade = checkedOptions.BlackoutFade,
                    Parked = checkedOptions.Parked,
                };
                File.WriteAllText(written, JsonSerializer.Serialize(shape, Options));
                File.Move(written, _path, overwrite: true);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                throw new DeskException($"The start options cannot be kept in {_path}: {e.Message}");
            }

            _options = checkedOptions;
            return _options;
        }
    }

    private StartOptions Read()
    {
        if (!File.Exists(_path))
            return StartOptions.Default;

        try
        {
            FileShape? shape = JsonSerializer.Deserialize<FileShape>(File.ReadAllText(_path), Options);
            if (shape is null || shape.Format != Format)
                throw new DeskException("It is no file of the start options of Lunet.");

            return new StartOptions(
                shape.OpenLastProject ?? StartOptions.Default.OpenLastProject,
                shape.AfterCrash ?? StartOptions.Default.AfterCrash,
                shape.SoundFade ?? StartOptions.Default.SoundFade)
            {
                ExitFade = shape.ExitFade ?? StartOptions.Default.ExitFade,
                BlackoutFade = shape.BlackoutFade ?? StartOptions.Default.BlackoutFade,
                Parked = shape.Parked ?? "",
            }.Checked();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or DeskException)
        {
            _log.LogWarning("The start options {File} cannot be read ({Reason}): the usual ones hold, and the file is kept as {Bad}.", _path, e.Message, _path + ".bad");
            try
            {
                File.Move(_path, _path + ".bad", overwrite: true);
            }
            catch (Exception moving) when (moving is IOException or UnauthorizedAccessException)
            {
                // It stays where it is; the next start tells of it again.
            }

            return StartOptions.Default;
        }
    }

    // The file as JSON.
    private sealed class FileShape
    {
        [JsonPropertyOrder(-2)]
        public string? Format { get; set; }

        [JsonPropertyOrder(-1)]
        public int Version { get; set; }

        public bool? OpenLastProject { get; set; }

        public string? AfterCrash { get; set; }

        public double? SoundFade { get; set; }

        public double? ExitFade { get; set; }

        public double? BlackoutFade { get; set; }

        public string? Parked { get; set; }
    }
}
