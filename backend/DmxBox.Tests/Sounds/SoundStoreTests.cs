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
