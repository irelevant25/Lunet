using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Nodes;
using NAudio.Wave;

namespace DmxBox.Tests.Sounds;

/// <summary>
/// The store of sound files: the wave of a file measured once and kept beside it, how loud a file is, a sound's level
/// matched to the others of the project, and what a page hears at Load about sounds this computer cannot play.
/// </summary>
public sealed class SoundStoreTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("lumenet-store-");

    public void Dispose()
    {
        _folder.Delete(recursive: true);
    }

    private string Store => Path.Combine(_folder.FullName, "store");

    // A second of a tone (440 Hz) at this peak, with this much silence before it.
    private string Tone(string name, double peak, double silence = 0)
    {
        string path = Path.Combine(_folder.FullName, name);
        using var writer = new WaveFileWriter(path, WaveFormat.CreateIeeeFloatWaveFormat(48000, 1));
        int quiet = (int)(silence * 48000);
        float[] samples = [.. Enumerable.Range(0, quiet + 48000).Select(frame => frame < quiet ? 0f : (float)(peak * Math.Sin(frame * 0.0576)))];
        writer.WriteSamples(samples, 0, samples.Length);
        return path;
    }

    private static async Task<SoundFileInfo> AddAsync(SoundStore store, string path)
    {
        await using FileStream file = File.OpenRead(path);
        return await store.AddAsync(file, Path.GetFileName(path), CancellationToken.None);
    }

    [Fact]
    public async Task HowLoudAFileIsIsTheMeanOfItsSoundAndLeavesItsSilenceOut()
    {
        var store = new SoundStore(Store);
        SoundFileInfo half = await AddAsync(store, Tone("half.wav", 0.5));
        SoundFileInfo late = await AddAsync(store, Tone("late.wav", 0.5, silence: 1));
        SoundFileInfo silent = await AddAsync(store, Tone("silent.wav", 0));

        // a tone at half of full scale: its RMS is 0.354, 9 dB under full scale
        Assert.InRange(store.WaveOf(half.Hash)!.Loudness!.Value, -9.5, -8.5);
        Assert.InRange(store.WaveOf(late.Hash)!.Loudness!.Value, -9.5, -8.5);   // not 3 dB less for its second of silence
        Assert.Null(store.WaveOf(silent.Hash)!.Loudness);
    }

    [Fact]
    public async Task AFileThatWouldLeaveTooLittleRoomOnTheDiskIsRefused()
    {
        string tone = Tone("tone.wav", 0.5);
        long size = new FileInfo(tone).Length;

        // the disk has the file's size and 1 GB besides, less a byte: refused, and nothing is left of it in the folder
        var tight = new SoundStore(Store, () => SoundStore.KeepFree + size - 1);
        DeskException full = await Assert.ThrowsAsync<DeskException>(() => AddAsync(tight, tone));
        Assert.StartsWith("The disk has too little room for \"tone.wav\"", full.Message, StringComparison.Ordinal);
        Assert.Empty(Directory.GetFiles(Store));

        // with room enough, or a disk that does not say, it is taken
        await AddAsync(new SoundStore(Store, () => SoundStore.KeepFree + size), tone);
        await AddAsync(new SoundStore(Store, () => null), Tone("other.wav", 0.4));
        Assert.Equal(2, new SoundStore(Store).Size().Files);
    }

    [Fact]
    public async Task TheRoomIsReadAgainAsAFileComesAndCountsWhatOthersWroteMeanwhile()
    {
        // 40 MB coming in; the disk had 50 MB more than the reserve at the start, and lost what this file wrote and 40 MB
        // another file took meanwhile: read again as it comes, the room says no near 10 MB. Read only at the start, both
        // filled the disk together.
        long reads = 0;
        using var coming = new MemoryStream(new byte[40 << 20]);
        using var written = new MemoryStream();
        long? Room() => DiskRoom.KeepFree + (50L << 20) - written.Length - (Interlocked.Increment(ref reads) > 1 ? 40L << 20 : 0);
        DeskException full = await Assert.ThrowsAsync<DeskException>(() =>
            DiskRoom.CopyAsync(coming, written, Store, long.MaxValue, "the ZIP", Room, seen: null, CancellationToken.None));
        Assert.StartsWith("The disk has too little room for the ZIP", full.Message, StringComparison.Ordinal);
        Assert.InRange(written.Length, 9L << 20, 10L << 20);
        Assert.True(reads >= 2);
    }

    [Fact]
    public async Task AKeptFileThatIsNotWholeGivesWayToAGoodCopyAndUnusedFilesCanBeCleared()
    {
        var store = new SoundStore(Store);
        string tone = Tone("tone.wav", 0.5);
        SoundFileInfo kept = await AddAsync(store, tone);
        store.WaveOf(kept.Hash);

        // the kept file cut short on the disk: the same file added again takes its place, whole
        string path = store.PathOf(kept.Hash)!;
        using (var file = new FileStream(path, FileMode.Open))
            file.SetLength(file.Length / 2);
        await AddAsync(new SoundStore(Store), tone);
        Assert.Equal(new FileInfo(tone).Length, new FileInfo(path).Length);
        Assert.False(File.Exists(Path.ChangeExtension(path, ".wave")));   // its wave goes with it, measured again when asked
        Assert.NotNull(new SoundStore(Store).WaveOf(kept.Hash));

        // Size counts the sound files; Clear unused deletes those not named, with their kept waves
        SoundFileInfo other = await AddAsync(store, Tone("other.wav", 0.4));
        store.WaveOf(other.Hash);
        Assert.Equal(new SoundStoreView(2, new FileInfo(path).Length + new FileInfo(store.PathOf(other.Hash)!).Length), store.Size());
        SoundStoreView left = store.ClearUnused(new HashSet<string> { kept.Hash });
        Assert.Equal(1, left.Files);
        Assert.Null(store.PathOf(other.Hash));
        Assert.Equal([kept.Hash], Directory.GetFiles(Store, "*.wave").Select(Path.GetFileNameWithoutExtension));
    }

    [Fact]
    public async Task AWaveIsKeptBesideItsFileAndReadFromThereAfterAStart()
    {
        var store = new SoundStore(Store);
        SoundFileInfo tone = await AddAsync(store, Tone("tone.wav", 0.5));
        Assert.NotNull(store.WaveOf(tone.Hash));
        string kept = Assert.Single(Directory.GetFiles(Store, "*.wave"));
        Assert.Equal(tone.Hash, Path.GetFileNameWithoutExtension(kept));

        // marked, so that a wave read from there is told from one measured again
        JsonNode wave = JsonNode.Parse(File.ReadAllText(kept))!;
        wave["loudness"] = -42.5;
        File.WriteAllText(kept, wave.ToJsonString());
        Assert.Equal(-42.5, new SoundStore(Store).WaveOf(tone.Hash)!.Loudness);

        // one that cannot be read is measured again; and the kept file is never taken for a sound
        File.WriteAllText(kept, "{ not a wave");
        Assert.InRange(new SoundStore(Store).WaveOf(tone.Hash)!.Loudness!.Value, -9.5, -8.5);
        File.Delete(Path.ChangeExtension(kept, ".wav"));
        Assert.True(File.Exists(kept));
        Assert.Null(new SoundStore(Store).PathOf(tone.Hash));
    }

    [Fact]
    public async Task MatchSetsASoundsLevelSoThatItSoundsAsLoudAsTheOthers()
    {
        await using TestServer server = await TestServer.StartAsync();
        await using HubClient ui = await server.ConnectAsync();
        string loud = await SendAsync(server, Tone("loud.wav", 0.5));
        string quiet = await SendAsync(server, Tone("quiet.wav", 0.25));   // 6 dB under the loud one
        string silent = await SendAsync(server, Tone("silent.wav", 0));

        // alone, it goes to -18 dB of full scale: 9 dB under its file
        await ui.InvokeAsync("SetSound", new Sound(1, "Loud", "loud.wav", loud));
        Assert.Equal(-9, (await ui.InvokeAsync("MatchSoundLevel", 1)).GetProperty("decibels").GetDouble(), precision: 0);

        // with others, as loud as they are with their own levels: 6 dB up to the loud one at -9 dB, then the loud one
        // back to the quiet one played 6 dB up (the same)
        await ui.InvokeAsync("SetSound", new Sound(1, "Loud", "loud.wav", loud));
        await ui.InvokeAsync("SetSound", new Sound(2, "Quiet", "quiet.wav", quiet));
        Assert.Equal(6, (await ui.InvokeAsync("MatchSoundLevel", 2)).GetProperty("decibels").GetDouble(), precision: 0);
        Assert.Equal(0, (await ui.InvokeAsync("MatchSoundLevel", 1)).GetProperty("decibels").GetDouble(), precision: 0);
        Assert.Equal(6, (await ui.InvokeAsync("GetSounds"))[1].GetProperty("decibels").GetDouble(), precision: 0);

        // a silent file has no loudness to match; a sound faded to nothing counts for none
        await ui.InvokeAsync("SetSound", new Sound(3, "Silent", "silent.wav", silent));
        HubCallException failed = await Assert.ThrowsAsync<HubCallException>(() => ui.InvokeAsync("MatchSoundLevel", 3));
        Assert.Contains("silent", failed.Message, StringComparison.Ordinal);
        await ui.InvokeAsync("SetSound", new Sound(2, "Quiet", "quiet.wav", quiet) { Decibels = Sound.MinDecibels });
        Assert.Equal(-9, (await ui.InvokeAsync("MatchSoundLevel", 1)).GetProperty("decibels").GetDouble(), precision: 0);
    }

    private static async Task<string> SendAsync(TestServer server, string path)
    {
        using HttpClient http = server.CreateHttpClient();
        using var content = new ByteArrayContent(File.ReadAllBytes(path));
        content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("audio/wav");
        HttpResponseMessage sent = await http.PostAsync($"/api/sounds?name={Path.GetFileName(path)}", content);
        Assert.True(sent.IsSuccessStatusCode, await sent.Content.ReadAsStringAsync());
        using JsonDocument answer = JsonDocument.Parse(await sent.Content.ReadAsStringAsync());
        return answer.RootElement.GetProperty("hash").GetString()!;
    }

    [Fact]
    public async Task AFileOfNoSoundIsRefusedByNameAndNumbersNoSoundHasArePutRight()
    {
        var store = new SoundStore(Store);

        // a header that asks for a million samples a second: what is read for it would be as big as it says
        string huge = Path.Combine(_folder.FullName, "huge.wav");
        using (var writer = new WaveFileWriter(huge, new WaveFormat(1_000_000, 16, 1)))
            writer.Write(new byte[2000], 0, 2000);
        DeskException refused = await Assert.ThrowsAsync<DeskException>(() => AddAsync(store, huge));
        Assert.StartsWith("\"huge.wav\" cannot be played: It says it has 1000000 samples a second", refused.Message);

        // a file of floats with no numbers and huge ones in it plays them as silence and as the most a sample can be:
        // the wave and the meter go to the pages as JSON, which has no such numbers
        string spoiled = Path.Combine(_folder.FullName, "spoiled.wav");
        using (var writer = new WaveFileWriter(spoiled, WaveFormat.CreateIeeeFloatWaveFormat(48000, 1)))
        {
            float[] samples = [.. Enumerable.Range(0, 48000).Select(frame => (frame % 3) switch { 0 => float.NaN, 1 => float.PositiveInfinity, _ => 1e30f })];
            writer.WriteSamples(samples, 0, samples.Length);
        }

        SoundFileInfo info = await AddAsync(store, spoiled);
        SoundWave wave = store.WaveOf(info.Hash)!;
        Assert.True(double.IsFinite(wave.Loudness!.Value));
        Assert.Contains("loudness", JsonSerializer.Serialize(wave, new JsonSerializerOptions(JsonSerializerDefaults.Web)));

        var mixer = new SoundMixer(48000, 2);
        mixer.Attach(1, new SoundVoice(new Sound(1, "Spoiled", "spoiled.wav", info.Hash) { Seconds = 1 }, store.PathOf(info.Hash)!, 48000));
        mixer.SetLevel(1, 1);
        float[] buffer = new float[4800 * 2];
        for (int read = 0; read < 3; read++)
        {
            mixer.Read(buffer);
            Assert.All(buffer, sample => Assert.True(float.IsFinite(sample)));
        }

        Assert.True(double.IsFinite(mixer.Meter.Peak));
        Assert.True(mixer.Meter.Clipping);
        mixer.Clear();
    }

    [Fact]
    public async Task ALoadTakesASoundTheStoreHasAsItIsAndOneChangedInTheZipAnew()
    {
        var sounds = new SoundStore(Store);
        SoundFileInfo tone = await AddAsync(sounds, Tone("tone.wav", 0.5));
        var desk = new Desk(new ManualTime());
        string projects = Path.Combine(_folder.FullName, "projects");
        var store = new ProjectStore(desk, projects, soundFiles: sounds);
        desk.SetSound(new Sound(1, "Tone", "tone.wav", tone.Hash) { Seconds = 1 });
        store.Save("show");

        // the store has it, with the length and the checksum the ZIP gives without reading it: taken as it is
        int before = sounds.Taken;
        store.Load("show");
        Assert.Equal(before, sounds.Taken);
        Assert.Equal(tone.Hash, Assert.Single(desk.GetSounds()).Hash);

        // changed in the ZIP, as long as before: the ZIP's is what plays now
        using (ZipArchive archive = ZipFile.Open(Path.Combine(projects, "show.zip"), ZipArchiveMode.Update))
        {
            ZipArchiveEntry old = archive.GetEntry("sounds/tone.wav")!;
            byte[] bytes;
            using (Stream from = old.Open())
            using (var copy = new MemoryStream())
            {
                from.CopyTo(copy);
                bytes = copy.ToArray();
            }

            bytes[^1] ^= 0x10;   // a sample changed, the length the same
            old.Delete();
            using Stream to = archive.CreateEntry("sounds/tone.wav", CompressionLevel.NoCompression).Open();
            to.Write(bytes);
        }

        store.Load("show");
        Assert.Equal(before + 1, sounds.Taken);
        Assert.NotEqual(tone.Hash, Assert.Single(desk.GetSounds()).Hash);
        Assert.Equal(new FileInfo(sounds.PathOf(tone.Hash)!).Length, new FileInfo(sounds.PathOf(desk.GetSounds()[0].Hash)!).Length);
    }

    [Fact]
    public void LoadNamesTheFilesOfSoundsThisComputerCannotPlay()
    {
        Sound[] sounds =
        [
            new(1, "Song", "song.mp3", new string('1', 32)),
            new(2, "Intro", "intro.m4a", new string('2', 32)),
            new(3, "Bells", "bells.flac", new string('3', 32)),
            new(4, "Again", "intro.m4a", new string('2', 32)),
        ];

        Assert.True(SoundFiles.PlaysHere("song.MP3") && SoundFiles.PlaysHere("a.wav") && SoundFiles.PlaysHere("b.aiff"));
        Assert.Equal(OperatingSystem.IsWindows(), SoundFiles.PlaysHere("intro.m4a"));
        string? said = SoundFiles.NotPlayedHere(sounds);
        if (OperatingSystem.IsWindows())
        {
            Assert.Null(said);
        }
        else
        {
            Assert.StartsWith("This computer cannot play 2 sounds of the project: intro.m4a, bells.flac.", said);
        }
    }
}
