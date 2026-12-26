using System.IO.Compression;
using System.Text.Json;
using NAudio.Wave;

namespace DmxBox.Tests.Sounds;

/// <summary>
/// A ZIP of Export or a project's own that was damaged: cut short, a bit changed, its directory spoiled. Refused in a
/// sentence, never in an error of the program; a sound damaged in it is named, not taken in under another sum; and a Save
/// over it still works (the second review's F16, F17, F20 and F24).
/// </summary>
public sealed class DamagedPackTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("lumenet-damaged-");

    public void Dispose()
    {
        _folder.Delete(recursive: true);
    }

    [Fact]
    public async Task ADamagedZipIsRefusedInASentenceOrRead()
    {
        (byte[] zip, _) = await PackAsync();
        var random = new Random(20261225);
        int read = 0, refused = 0;
        var store = new SoundStore(Path.Combine(_folder.FullName, "there"));
        for (int round = 0; round < 500; round++)
        {
            byte[] damaged = Damage(zip, random);
            try
            {
                await SoundPack.ReadAsync(new MemoryStream(damaged), store, CancellationToken.None);
                read++;
            }
            catch (DeskException)
            {
                refused++;   // any other error fails the test
            }
        }

        Assert.True(read > 50 && refused > 50, $"{read} read, {refused} refused");
    }

    [Fact]
    public async Task ASoundDamagedInsideTheZipIsNamedAndNotTakenIn()
    {
        (byte[] zip, SoundFileInfo sound) = await PackAsync();
        var whole = new SoundStore(Path.Combine(_folder.FullName, "whole"));
        (_, string[] none) = await SoundPack.ReadAsync(new MemoryStream(zip), whole, CancellationToken.None);
        Assert.Empty(none);
        Assert.NotNull(whole.PathOf(sound.Hash));

        zip[zip.Length / 2] ^= 0x10;                 // one bit in the middle: in the sound's bytes
        var store = new SoundStore(Path.Combine(_folder.FullName, "store"));
        (_, string[] leftOut) = await SoundPack.ReadAsync(new MemoryStream(zip), store, CancellationToken.None);
        Assert.Equal(["tone.wav"], leftOut);
        Assert.Null(store.PathOf(sound.Hash));
        Assert.Empty(Directory.GetFiles(store.Folder));
    }

    [Fact]
    public async Task ASaveOverAFileWithADamagedSoundIsMadeWithoutThatSound()
    {
        // the store has the sound's file no more, so Save takes it from the ZIP it replaces: damaged there, every Save failed
        string store = Path.Combine(_folder.FullName, "sounds");
        var sounds = new SoundStore(store);
        SoundFileInfo info = await AddToneAsync(sounds);
        var desk = new Desk();
        desk.SetSound(new Sound(1, "Tone", "tone.wav", info.Hash) { Seconds = 0.5 });
        string path = Path.Combine(_folder.FullName, "Show.zip");
        Assert.Empty(ProjectZip.Write(path, "Show", desk.GetProject().Content, sounds));
        Directory.Delete(store, recursive: true);

        byte[] zip = File.ReadAllBytes(path);
        int head = zip.AsSpan().IndexOf("sounds/tone.wav"u8) - 30;   // the head of that file in the ZIP
        zip[head] = 0;
        File.WriteAllBytes(path, zip);
        Assert.Equal(["tone.wav"], ProjectZip.Write(path, "Show", desk.GetProject().Content, new SoundStore(store)));
        Assert.Single(ProjectZip.Read(path, null).Sounds.OfType<Sound>());
    }

    [Fact]
    public void AFileThatWouldLeaveNoRoomToWorkIsRefused()
    {
        DiskRoom.RequireLeft(_folder.FullName, "the project", () => DiskRoom.KeepForWork);
        DiskRoom.RequireLeft(_folder.FullName, "the project", () => null);   // a share that does not tell its room
        DeskException refused = Assert.Throws<DeskException>(() => DiskRoom.RequireLeft(_folder.FullName, "the backup", () => DiskRoom.KeepForWork - 1));
        Assert.StartsWith("The disk has too little room for the backup: less than 100 MB", refused.Message, StringComparison.Ordinal);
    }

    // An exported show with one sound of half a second.
    private async Task<(byte[] Zip, SoundFileInfo Sound)> PackAsync()
    {
        var here = new SoundStore(Path.Combine(_folder.FullName, "here"));
        SoundFileInfo info = await AddToneAsync(here);
        string json = JsonSerializer.Serialize(new
        {
            format = "lumenet-export",
            version = 1,
            name = "Show",
            project = new
            {
                format = "lumenet-project",
                version = 9,
                sounds = new object[] { new { number = 1, name = "Tone", category = "effect", file = "tone.wav", hash = info.Hash } },
            },
        });
        using var pack = new MemoryStream();
        Assert.Empty(SoundPack.Write(pack, json, here));
        return (pack.ToArray(), info);
    }

    private async Task<SoundFileInfo> AddToneAsync(SoundStore store)
    {
        string path = Path.Combine(_folder.FullName, "tone.wav");
        using (var writer = new WaveFileWriter(path, WaveFormat.CreateIeeeFloatWaveFormat(48000, 1)))
        {
            float[] samples = [.. Enumerable.Range(0, 24000).Select(frame => (float)(0.5 * Math.Sin(frame * 0.0576)))];
            writer.WriteSamples(samples, 0, samples.Length);
        }

        await using FileStream wave = File.OpenRead(path);
        return await store.AddAsync(wave, "tone.wav", CancellationToken.None);
    }

    private static byte[] Damage(byte[] zip, Random random)
    {
        byte[] damaged = (byte[])zip.Clone();
        switch (random.Next(4))
        {
            case 0:
                return damaged[..random.Next(1, damaged.Length)];
            case 1:
                damaged[random.Next(damaged.Length)] ^= (byte)(1 << random.Next(8));
                return damaged;
            case 2:
                random.NextBytes(damaged.AsSpan(random.Next(damaged.Length - 64), random.Next(1, 64)));
                return damaged;
            default:   // the directory at the end, where the lengths and places of its files stand
                damaged[damaged.Length - 1 - random.Next(300)] = (byte)random.Next(256);
                return damaged;
        }
    }
}
