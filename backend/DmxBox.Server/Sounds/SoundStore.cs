using System.Text.Json;
using System.Security.Cryptography;
using NAudio.Wave;

namespace DmxBox.Server.Sounds;

/// <summary>
/// The sound files the desk program plays, kept in a folder of its own under a hash of their
/// content (<c>3f2a....mp3</c>): a file added twice is kept once, and a project that is not saved
/// yet, an older moment of undo or the autosave still find their files.
/// </summary>
/// <remarks>
/// <para>
/// A project's files also go into its ZIP when it is saved (see <see cref="ProjectZip"/>), under the
/// names of its sounds' files ("thunder.mp3"), so the project goes to another PC as it is, and
/// loading it takes in the files the desk program does not have yet. A project file of before had
/// them in a folder beside it: "Show.json" with "Show sounds" (<see cref="LoadBeside"/>), and so do
/// the examples.
/// </para>
/// <para>Thread-safe.</para>
/// </remarks>
internal sealed class SoundStore
{
    /// <summary>The kinds of files that can be added, by their endings.</summary>
    public static readonly string[] Endings = [".mp3", ".wav", ".aif", ".aiff", ".flac", ".m4a", ".aac", ".wma"];

    /// <summary>The biggest file that can be added: 1 GB, a few hours of WAV.</summary>
    public const long MaxBytes = 1L << 30;

    /// <summary>
    /// How much of the disk a new file must leave free: a full disk stopped the autosave, the kept show and Save, and a
    /// phone with the password could send files of 1 GB until it was (the review's F9).
    /// </summary>
    public const long KeepFree = 1L << 30;

    /// <summary>The longest name a file can have.</summary>
    public const int MaxFileNameLength = 120;

    /// <summary>What the folder of a project's sounds is called after the project: "Show sounds" beside "Show.json".</summary>
    public const string BesideSuffix = " sounds";

    private readonly Lock _lock = new();
    private readonly Dictionary<string, SoundFileInfo> _known = [];

    // The waves measured since the start, by hash: a file of a hash never changes.
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, SoundWave> _waves = new();

    // The room left on the disk of the folder, in bytes; null where it cannot be told. The tests give their own.
    private readonly Func<long?> _diskRoom;

    /// <summary>Keeps the files in a folder, which is made when the first file comes.</summary>
    /// <param name="folder">The folder.</param>
    /// <param name="diskRoom">The room left on its disk; the disk's own unless a test gives another.</param>
    public SoundStore(string folder, Func<long?>? diskRoom = null)
    {
        Folder = Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder));
        _diskRoom = diskRoom ?? DiskRoom;
    }

    /// <summary>The folder, as a full path.</summary>
    public string Folder { get; }

    /// <summary>True for a name the store keeps a file under: 32 hex digits, small.</summary>
    public static bool IsHash(string? hash)
    {
        return hash is { Length: 32 } && hash.All(digit => digit is >= '0' and <= '9' or >= 'a' and <= 'f');
    }

    /// <summary>
    /// The name of a sound's file as the desk keeps it: a name alone, no folder, with one of the
    /// <see cref="Endings"/>.
    /// </summary>
    /// <param name="name">The name.</param>
    /// <param name="where">The sound, for the message.</param>
    /// <exception cref="DeskException">The name cannot be used.</exception>
    public static string CheckedFileName(string? name, string where)
    {
        string trimmed = (name ?? "").Trim();
        if (trimmed.Length == 0 || trimmed.Length > MaxFileNameLength)
            throw new DeskException($"{where}: the name of its file has 1 to {MaxFileNameLength} characters.");
        if (trimmed.IndexOfAny([.. Path.GetInvalidFileNameChars(), '/', '\\', ':']) >= 0 || trimmed is "." or "..")
            throw new DeskException($"{where}: \"{trimmed}\" is no name of a file.");
        if (!Endings.Contains(Path.GetExtension(trimmed).ToLowerInvariant()))
            throw new DeskException($"{where}: a file of sound ends with {string.Join(", ", Endings)}, not \"{trimmed}\".");

        return trimmed;
    }

    /// <summary>
    /// Takes in a file: keeps it under the hash of its content, unless a file with that content is
    /// there already, and tells what it is. A file that cannot be played is refused.
    /// </summary>
    /// <param name="content">The file's content; it is read to its end.</param>
    /// <param name="fileName">The name of the file, like "thunder.mp3".</param>
    /// <returns>The file as the store keeps it.</returns>
    /// <exception cref="DeskException">It is too big, its name or kind cannot be used, or it cannot be played.</exception>
    public SoundFileInfo Add(Stream content, string? fileName)
    {
        return AddAsync(content, fileName, CancellationToken.None).GetAwaiter().GetResult();
    }

    /// <summary>
    /// The file with this hash, when the store has it with this length and this CRC-32 (as a ZIP gives both of each of its
    /// files without reading it): a load takes it as it is, where it read, hashed and copied the file of the ZIP again.
    /// Null when the store has no such file; the ZIP's own is then taken in as usual.
    /// </summary>
    /// <param name="hash">The hash the project names.</param>
    /// <param name="name">The name of the file, as the sound has it.</param>
    /// <param name="length">The length of the file in the ZIP.</param>
    /// <param name="crc">The CRC-32 of the file in the ZIP.</param>
    public SoundFileInfo? SameAs(string? hash, string name, long length, uint crc)
    {
        if (!IsHash(hash) || PathOf(hash) is not { } path)
            return null;

        try
        {
            var file = new FileInfo(path);
            if (file.Length != length || Crc32Of(path) != crc)
                return null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }

        return InfoOf(hash, name);
    }

    /// <summary>How many files were taken in, read to their end and kept or found kept; for the tests.</summary>
    internal int Taken => Volatile.Read(ref _taken);

    private int _taken;

    // The CRC-32 of a file, as ZIP has it (the polynomial of IEEE 802.3, reflected).
    internal static uint Crc32Of(string path)
    {
        uint crc = 0xFFFFFFFF;
        byte[] buffer = new byte[1 << 16];
        using FileStream file = File.OpenRead(path);
        int read;
        while ((read = file.Read(buffer, 0, buffer.Length)) > 0)
        {
            for (int at = 0; at < read; at++)
                crc = (crc >> 8) ^ CrcTable[(crc ^ buffer[at]) & 0xFF];
        }

        return ~crc;
    }

    private static readonly uint[] CrcTable = MakeCrcTable();

    private static uint[] MakeCrcTable()
    {
        uint[] table = new uint[256];
        for (uint value = 0; value < 256; value++)
        {
            uint crc = value;
            for (int bit = 0; bit < 8; bit++)
                crc = (crc & 1) != 0 ? (crc >> 1) ^ 0xEDB88320 : crc >> 1;
            table[value] = crc;
        }

        return table;
    }

    /// <summary>As <see cref="Add"/>, reading the content as it comes: a file sent by a page.</summary>
    /// <param name="content">The file's content; it is read to its end.</param>
    /// <param name="fileName">The name of the file, like "thunder.mp3".</param>
    /// <param name="cancel">Stops the reading.</param>
    /// <returns>The file as the store keeps it.</returns>
    /// <exception cref="DeskException">It is too big, its name or kind cannot be used, or it cannot be played.</exception>
    public async Task<SoundFileInfo> AddAsync(Stream content, string? fileName, CancellationToken cancel)
    {
        Interlocked.Increment(ref _taken);
        string name = CheckedFileName(fileName, "The sound");
        string ending = Path.GetExtension(name).ToLowerInvariant();
        string temporary = Path.Combine(Folder, $"adding-{Guid.NewGuid():N}{ending}");
        try
        {
            Directory.CreateDirectory(Folder);
            long? room = _diskRoom() is long free ? free - KeepFree : null;
            string hash;
            long length;
            await using (var file = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            using (var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256))
            {
                byte[] buffer = new byte[81920];
                long total = 0;
                int read;
                while ((read = await content.ReadAsync(buffer, cancel)) > 0)
                {
                    total += read;
                    if (total > MaxBytes)
                        throw new DeskException($"\"{name}\" is bigger than {MaxBytes >> 20} MB.");
                    if (room is long left && total > left)
                    {
                        throw new DeskException(
                            $"The disk has too little room for \"{name}\": Lunet keeps {KeepFree >> 30} GB of it free for the autosave and the show it keeps. Clear the sound files nothing uses (Settings, Sound) or make room on the disk.");
                    }

                    sha.AppendData(buffer, 0, read);
                    await file.WriteAsync(buffer.AsMemory(0, read), cancel);
                }

                if (total == 0)
                    throw new DeskException($"\"{name}\" is empty.");

                hash = Convert.ToHexStringLower(sha.GetHashAndReset())[..32];
                length = total;
            }

            // A kept file of this hash is used, unless it is not whole any more (cut short, damaged on the disk): then this
            // one takes its place. A damaged file stood in front of a good copy for good.
            string path = Path.Combine(Folder, hash + ending);
            string? kept;
            lock (_lock)
                kept = FindPath(hash);
            if (kept is not null && Whole(kept, hash, length))
            {
                lock (_lock)
                    return Info(hash, kept, name);
            }

            // The check reads a first piece of the sound, which takes a moment: not under the store's lock, which a sound
            // that starts meanwhile waits for, and the desk's tick with it.
            SoundFileInfo info = Probe(hash, temporary, name);
            lock (_lock)
            {
                if (kept is null && FindPath(hash) is { } keptMeanwhile)
                    return Info(hash, keptMeanwhile, name);

                if (kept is not null)
                {
                    TryDelete(kept);
                    TryDelete(Path.ChangeExtension(kept, WaveEnding));
                    _known.Remove(hash);
                    _waves.TryRemove(hash, out _);
                }

                File.Move(temporary, path, overwrite: true);
                _known[hash] = info with { Path = path };
                return _known[hash];
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            throw new DeskException($"\"{name}\" could not be kept in {Folder}. {e.Message}");
        }
        finally
        {
            TryDelete(temporary);
        }
    }

    /// <summary>Where the file with this hash is; null when the store does not have it.</summary>
    /// <param name="hash">The hash, see <see cref="Sound.Hash"/>.</param>
    public string? PathOf(string? hash)
    {
        if (!IsHash(hash))
            return null;

        lock (_lock)
        {
            return FindPath(hash!);
        }
    }

    /// <summary>What the file with this hash is; null when the store does not have it, or it cannot be played.</summary>
    /// <param name="hash">The hash.</param>
    /// <param name="name">The name to give it in the answer.</param>
    public SoundFileInfo? InfoOf(string? hash, string name = "")
    {
        if (!IsHash(hash))
            return null;

        lock (_lock)
        {
            if (FindPath(hash!) is not { } path)
                return null;

            try
            {
                return Info(hash!, path, name);
            }
            catch (DeskException)
            {
                return null;
            }
        }
    }

    /// <summary>
    /// How loud the file with this hash is along its length, for the wave the Sounds view draws.
    /// Measured once (it reads the whole file) and kept beside the file as &lt;hash&gt;.wave, so that a start does not
    /// measure it again.
    /// </summary>
    /// <param name="hash">The hash.</param>
    /// <returns>The wave; null when the store does not have the file.</returns>
    /// <exception cref="DeskException">The file cannot be read.</exception>
    public SoundWave? WaveOf(string? hash)
    {
        if (PathOf(hash) is not { } path)
            return null;
        if (_waves.TryGetValue(hash!, out SoundWave? known))
            return known;

        // kept beside the file once measured: every wave was measured again after each start, by decoding the whole
        // file (seconds a song on a Raspberry Pi)
        string kept = Path.ChangeExtension(path, WaveEnding);
        if (ReadWave(kept) is { } read)
        {
            _waves[hash!] = read;
            return read;
        }

        try
        {
            SoundWave wave = SoundWave.Measure(path);
            _waves[hash!] = wave;
            WriteWave(kept, wave);
            return wave;
        }
        catch (Exception e) when (e is not DeskException)
        {
            throw new DeskException($"The file of sound {hash} cannot be read: {e.Message}");
        }
    }

    /// <summary>
    /// Takes in the files beside a project's file that the store does not have, and gives each sound
    /// the file the folder has under its name: a file changed there is what the sound plays now.
    /// </summary>
    /// <param name="projectFile">The project's file.</param>
    /// <param name="sounds">Its sounds, by number; the array is changed in place.</param>
    /// <returns>The names of the files no one has: neither the folder nor the store.</returns>
    public string[] LoadBeside(string projectFile, Sound?[] sounds)
    {
        string folder = BesideFolder(projectFile);
        var missing = new List<string>();
        for (int index = 0; index < sounds.Length; index++)
        {
            if (sounds[index] is not { } sound)
                continue;

            string beside = Path.Combine(folder, sound.File);
            if (File.Exists(beside))
            {
                try
                {
                    using FileStream stream = File.OpenRead(beside);
                    SoundFileInfo info = Add(stream, sound.File);
                    sounds[index] = sound with { Hash = info.Hash, Seconds = info.Seconds };
                    continue;
                }
                catch (Exception e) when (e is DeskException or IOException or UnauthorizedAccessException)
                {
                    // a file there that cannot be played: the one the store has, if any
                }
            }

            if (PathOf(sound.Hash) is null)
                missing.Add(sound.File);
        }

        return [.. missing.Distinct(StringComparer.OrdinalIgnoreCase)];
    }

    /// <summary>The folder beside a project's file that holds its sounds: "Show sounds" beside "Show.json".</summary>
    public static string BesideFolder(string projectFile)
    {
        string full = Path.GetFullPath(projectFile);
        return Path.Combine(Path.GetDirectoryName(full) ?? "", Path.GetFileNameWithoutExtension(full) + BesideSuffix);
    }

    /// <summary>The sound files the store keeps: how many, and their bytes.</summary>
    public SoundStoreView Size()
    {
        lock (_lock)
        {
            (string Hash, FileInfo File)[] files = KeptFiles();
            return new SoundStoreView(files.Length, files.Sum(each => each.File.Length));
        }
    }

    /// <summary>
    /// Deletes every sound file (and its kept wave) whose hash "keep" does not name. A saved project keeps its own sound
    /// files in its ZIP and gives them back to the store when it is loaded; a file in use that cannot be deleted stays.
    /// </summary>
    /// <param name="keep">The hashes still in use.</param>
    /// <returns>What the store keeps then.</returns>
    public SoundStoreView ClearUnused(IReadOnlySet<string> keep)
    {
        lock (_lock)
        {
            foreach ((string hash, FileInfo file) in KeptFiles().Where(each => !keep.Contains(each.Hash)))
            {
                TryDelete(file.FullName);
                TryDelete(Path.ChangeExtension(file.FullName, WaveEnding));
                _known.Remove(hash);
                _waves.TryRemove(hash, out _);
            }

            (string Hash, FileInfo File)[] left = KeptFiles();
            return new SoundStoreView(left.Length, left.Sum(each => each.File.Length));
        }
    }

    // Call with the lock held. The sound files the store keeps, with their hashes: not the files on their way in.
    private (string Hash, FileInfo File)[] KeptFiles()
    {
        if (!Directory.Exists(Folder))
            return [];

        return
        [
            .. new DirectoryInfo(Folder).EnumerateFiles()
                .Where(file => Endings.Contains(file.Extension.ToLowerInvariant()) && IsHash(Path.GetFileNameWithoutExtension(file.Name)))
                .Select(file => (Path.GetFileNameWithoutExtension(file.Name), file)),
        ];
    }

    // True when a kept file is the one its name says: its length, and the start of its SHA-256. One that cannot be read
    // just now (a sound plays it) counts as whole.
    private static bool Whole(string path, string hash, long length)
    {
        try
        {
            if (new FileInfo(path).Length != length)
                return false;

            using FileStream stream = new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return Convert.ToHexStringLower(SHA256.HashData(stream))[..32] == hash;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return true;
        }
    }

    // The room left on the disk of the folder; null where it cannot be told (a share of the network, say).
    private long? DiskRoom()
    {
        try
        {
            // Windows names a disk by its root; elsewhere any folder on it will do
            string drive = OperatingSystem.IsWindows() ? Path.GetPathRoot(Folder) ?? Folder : Folder;
            return new DriveInfo(drive).AvailableFreeSpace;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return null;
        }
    }

    // Call with the lock held. The kept file of a hash, whatever its ending.
    private string? FindPath(string hash)
    {
        if (_known.TryGetValue(hash, out SoundFileInfo? info) && File.Exists(info.Path))
            return info.Path;
        if (!Directory.Exists(Folder))
            return null;

        return Directory.EnumerateFiles(Folder, hash + ".*").FirstOrDefault(path => Endings.Contains(Path.GetExtension(path).ToLowerInvariant()));
    }

    // Call with the lock held.
    private SoundFileInfo Info(string hash, string path, string name)
    {
        if (!_known.TryGetValue(hash, out SoundFileInfo? info) || info.Path != path)
            _known[hash] = info = Probe(hash, path, name);

        return info with { Name = name.Length > 0 ? name : info.Name };
    }

    // Opens the file as it will be played, to learn what it is; one that cannot be played is refused.
    private static SoundFileInfo Probe(string hash, string path, string name)
    {
        try
        {
            using WaveStream reader = SoundFiles.Open(path);

            // a first piece of the sound is read, as it will be played: a file that opens but gives nothing is refused (a
            // tenth of a second, at most as long as at 96 kHz)
            int frames = Math.Clamp(reader.WaveFormat.SampleRate / 10, 1, 9600);
            float[] first = new float[frames * reader.WaveFormat.Channels];
            if (reader.TotalTime > TimeSpan.Zero && reader.ToSampleProvider().Read(first.AsSpan()) <= 0)
                throw new DeskException("it gives no sound");

            reader.Position = 0;
            return new SoundFileInfo(hash, name, Math.Round(reader.TotalTime.TotalSeconds, 3), reader.WaveFormat.Channels, reader.WaveFormat.SampleRate)
            {
                Path = path,
            };
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            // every reason with the file's name: "it gives no sound" came to the page alone
            throw new DeskException($"\"{name}\" cannot be played: {e.Message}");
        }
    }

    // The ending of a wave kept beside its sound's file: no ending of sound, so the store never takes it for one.
    private const string WaveEnding = ".wave";

    private static readonly JsonSerializerOptions WaveJson = new(JsonSerializerDefaults.Web);

    private static SoundWave? ReadWave(string path)
    {
        try
        {
            if (!File.Exists(path))
                return null;

            SoundWave? wave = JsonSerializer.Deserialize<SoundWave>(File.ReadAllText(path), WaveJson);
            return wave is { Peaks.Length: SoundWave.Parts, Levels.Length: SoundWave.Parts } ? wave : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException)
        {
            return null;   // measured again
        }
    }

    private static void WriteWave(string path, SoundWave wave)
    {
        try
        {
            File.WriteAllText(path, JsonSerializer.Serialize(wave, WaveJson));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // measured again at the next start
        }
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path))
                File.Delete(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // a file left behind does no harm: it has a name nothing looks for
        }
    }
}

/// <summary>The sound files the desk program keeps on its PC, for Settings, Sound: how many, and their bytes.</summary>
/// <remarks>Public only because the hub's answers have to be.</remarks>
public sealed record SoundStoreView(int Files, long Bytes);

/// <summary>A sound file the desk program keeps, as the UIs learn of it.</summary>
/// <param name="Hash">What it is kept under, see <see cref="Sound.Hash"/>.</param>
/// <param name="Name">Its name, like "thunder.mp3".</param>
/// <param name="Seconds">How long it is.</param>
/// <param name="Channels">1 for mono, 2 for stereo.</param>
/// <param name="Rate">Its samples per second.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record SoundFileInfo(string Hash, string Name, double Seconds, int Channels, int Rate)
{
    /// <summary>Where the desk program keeps it; the UIs do not get it.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    internal string Path { get; init; } = "";
}

/// <summary>
/// Opens the sound files for playing: WAV and AIFF everywhere, MP3 through Windows' Media Foundation or, on
/// Linux, NLayer (<see cref="Mp3Reader"/>); the rest through Media Foundation, so on Windows only.
/// </summary>
internal static class SoundFiles
{
    /// <summary>True when this computer plays a file of this name: MP3, WAV and AIFF everywhere, the others on Windows.</summary>
    /// <param name="file">The file's name, as a sound has it.</param>
    public static bool PlaysHere(string file)
    {
        return OperatingSystem.IsWindows() || Path.GetExtension(file).ToLowerInvariant() is ".mp3" or ".wav" or ".aif" or ".aiff";
    }

    /// <summary>
    /// What a page hears at Load when a project has sounds this computer cannot play (a show made on Windows with M4A or
    /// FLAC, opened on a Raspberry Pi); null when it plays them all. Before, it said so only when such a sound started.
    /// </summary>
    /// <param name="sounds">The project's sounds.</param>
    public static string? NotPlayedHere(IEnumerable<Sound> sounds)
    {
        string[] files = [.. sounds.Where(sound => !PlaysHere(sound.File)).Select(sound => sound.File).Distinct()];
        return files.Length == 0
            ? null
            : $"This computer cannot play {(files.Length == 1 ? "a sound" : $"{files.Length} sounds")} of the project: {string.Join(", ", files.Take(5))}{(files.Length > 5 ? " ..." : "")}. MP3, WAV and AIFF play everywhere; the others on Windows.";
    }

    /// <summary>A reader of the file, from its start.</summary>
    /// <param name="path">The file.</param>
    /// <exception cref="DeskException">It needs Windows to be played, and this is not Windows.</exception>
    public static WaveStream Open(string path)
    {
        WaveStream reader = OpenReader(path);
        WaveFormat format = reader.WaveFormat;
        if (format.SampleRate is >= MinRate and <= MaxRate && format.Channels is >= 1 and <= MaxChannels)
            return reader;

        // a file that says it has a million samples a second, or thousands of channels: what is read for it would be
        // as big as the file says, not as big as the file is
        reader.Dispose();
        throw new DeskException($"It says it has {format.SampleRate} samples a second in {format.Channels} channels: a sound has {MinRate} to {MaxRate} a second, in 1 to {MaxChannels} channels.");
    }

    /// <summary>The fewest samples a second a sound file can have.</summary>
    public const int MinRate = 1000;

    /// <summary>The most samples a second a sound file can have.</summary>
    public const int MaxRate = 384_000;

    /// <summary>The most channels a sound file can have.</summary>
    public const int MaxChannels = 32;

    /// <summary>The most a sample of a file can be, 64 times full scale: one past it (or no number) is taken as that.</summary>
    public const float MaxSample = 64;

    /// <summary>Puts right what a file gives that no sound has: no number becomes silence, a huge one the most a sample can be.</summary>
    /// <param name="samples">Samples as read.</param>
    public static void Sane(Span<float> samples)
    {
        for (int at = 0; at < samples.Length; at++)
        {
            float sample = samples[at];
            if (!float.IsFinite(sample))
                samples[at] = float.IsNaN(sample) ? 0 : Math.Sign(sample) * MaxSample;
            else if (Math.Abs(sample) > MaxSample)
                samples[at] = Math.Sign(sample) * MaxSample;
        }
    }

    private static WaveStream OpenReader(string path)
    {
        string ending = Path.GetExtension(path).ToLowerInvariant();
        if (ending == ".wav")
            return Wave(path);
        if (ending is ".aif" or ".aiff")
            return new AiffFileReader(path);
        if (!OperatingSystem.IsWindows())
        {
            return ending == ".mp3"
                ? new Mp3Reader(path)
                : throw new DeskException($"A {ending} file plays on Windows only; MP3, WAV and AIFF play everywhere.");
        }

        // The reader opened here is the one that reads: by default it was thrown away and the file opened again at the
        // first read, inside the device's call, and at every seek and round of a loop. And a place is taken at once, not
        // at the next read. Every thread of the desk program that opens or reads a sound is an MTA thread, as the first
        // setting asks.
        return new MediaFoundationReader(path, new MediaFoundationReader.MediaFoundationReaderSettings
        {
            SingleReaderObject = true,
            RepositionInRead = false,
        });
    }

    // A WAV file. One of plain samples is read as it is; one that holds another coding (ADPCM, a telephone coding, MP3)
    // is decoded by Windows; elsewhere it is refused, as it would never play.
    private static WaveStream Wave(string path)
    {
        var reader = new WaveFileReader(path);
        if (reader.WaveFormat.Encoding is WaveFormatEncoding.Pcm or WaveFormatEncoding.IeeeFloat or WaveFormatEncoding.Extensible)
            return reader;

        WaveFormatEncoding coding = reader.WaveFormat.Encoding;
        if (!OperatingSystem.IsWindows())
        {
            reader.Dispose();
            throw new DeskException($"A WAV file of the coding {coding} plays on Windows only; one of plain samples plays everywhere.");
        }

        try
        {
            return WaveFormatConversionStream.CreatePcmStream(reader);
        }
        catch
        {
            reader.Dispose();
            throw new DeskException($"This PC has no decoder for a WAV file of the coding {coding}.");
        }
    }
}

/// <summary>
/// An MP3 file decoded by NLayer, a decoder in C# alone: on Linux, where Windows' Media Foundation is not.
/// It gives 32-bit floats; its length and position count their bytes, as NLayer's own.
/// </summary>
internal sealed class Mp3Reader : WaveStream
{
    private readonly NLayer.MpegFile _file;
    private readonly WaveFormat _format;

    /// <summary>Opens the file.</summary>
    /// <param name="path">An MP3 file.</param>
    public Mp3Reader(string path)
    {
        _file = new NLayer.MpegFile(path);
        _format = WaveFormat.CreateIeeeFloatWaveFormat(_file.SampleRate, _file.Channels);
    }

    /// <inheritdoc />
    public override WaveFormat WaveFormat => _format;

    /// <inheritdoc />
    public override long Length => _file.Length;

    /// <inheritdoc />
    /// <remarks>
    /// On a whole frame of samples, inside the file. NLayer goes to the start of the MP3 frame (1152 samples)
    /// that holds it: the samples from there to it are read and left.
    /// </remarks>
    public override long Position
    {
        get => _file.Position;
        set
        {
            long wanted = Math.Clamp(value - (value % _format.BlockAlign), 0, _file.Length);
            _file.Position = wanted;
            byte[] skipped = new byte[4096];
            long behind;
            while ((behind = wanted - _file.Position) > 0)
            {
                int count = (int)Math.Min(behind, skipped.Length);
                if (_file.ReadSamples(skipped, 0, count - (count % _format.BlockAlign)) <= 0)
                    break;
            }
        }
    }

    /// <inheritdoc />
    public override int Read(byte[] buffer, int offset, int count)
    {
        return _file.ReadSamples(buffer, offset, count - (count % _format.BlockAlign));
    }

    /// <inheritdoc />
    protected override void Dispose(bool disposing)
    {
        if (disposing)
            _file.Dispose();
        base.Dispose(disposing);
    }
}
