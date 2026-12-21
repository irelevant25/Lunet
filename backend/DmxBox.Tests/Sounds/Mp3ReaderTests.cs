using NAudio.Wave;

namespace DmxBox.Tests.Sounds;

/// <summary>
/// The MP3 reader of Linux (NLayer), tried everywhere on an example's sound: its format and length, its
/// sound, and a place to start from, as the desk plays files with it.
/// </summary>
public sealed class Mp3ReaderTests
{
    private static readonly string Applause = Path.Combine(AppContext.BaseDirectory, "examples", "6 Sounds and cues sounds", "applause.mp3");

    [Fact]
    public void AnMp3GivesItsFloatsItsLengthAndItsSound()
    {
        using var reader = new Mp3Reader(Applause);
        Assert.Equal(WaveFormatEncoding.IeeeFloat, reader.WaveFormat.Encoding);
        Assert.Equal((44100, 1), (reader.WaveFormat.SampleRate, reader.WaveFormat.Channels));
        Assert.InRange(reader.TotalTime.TotalSeconds, 6.0, 6.1);

        float[] samples = new float[44100];
        ISampleProvider floats = reader.ToSampleProvider();
        reader.Position = reader.Length / 2;   // the middle of the applause
        Assert.Equal(samples.Length, floats.Read(samples.AsSpan()));
        Assert.Contains(samples, sample => Math.Abs(sample) > 0.05f);
        Assert.InRange(reader.CurrentTime.TotalSeconds, 4.0, 4.1);
    }

    [Fact]
    public void ThePlaceIsOnAWholeSampleInsideTheFile()
    {
        using var reader = new Mp3Reader(Applause);
        reader.Position = 4003;   // inside a sample of 4 bytes
        Assert.Equal(4000, reader.Position);
        reader.Position = reader.Length + 100;
        Assert.Equal(reader.Length, reader.Position);
        Assert.Equal(0, reader.Read(new byte[64], 0, 64));
    }

    [Fact]
    public async Task AVoiceOpenedAndPrimedOnOneThreadPlaysOnAnother()
    {
        // As the engine does: opened, put at its place and read ahead on a worker, then read by the device's thread. The
        // reader of Windows keeps the reader it opened (it opened the file again at the first read, in the device's call).
        Sound sound = new Sound(1, "Applause", "applause.mp3", new string('a', 32)) with { Start = 0 };
        SoundVoice voice = await Task.Run(() =>
        {
            var made = new SoundVoice(sound, Applause, 48000);
            made.Seek(3);
            made.Prime();
            return made;
        });
        try
        {
            Assert.InRange(voice.Position, 2.99, 3.01);   // what was read ahead is not yet heard
            float[] stereo = new float[48000];
            await Task.Factory.StartNew(() => voice.Render(stereo), CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
            Assert.Contains(stereo, sample => Math.Abs(sample) > 0.05f);
            Assert.InRange(voice.Position, 3.45, 3.55);
        }
        finally
        {
            voice.Dispose();
        }
    }

    [Fact]
    public void AWavOfATelephoneCodingIsDecodedOnWindowsAndRefusedElsewhere()
    {
        // A WAV of mu-law passed the check and never played.
        string folder = Directory.CreateTempSubdirectory("lumenet-mulaw-").FullName;
        string path = Path.Combine(folder, "phone.wav");
        try
        {
            using (var writer = new WaveFileWriter(path, WaveFormat.CreateMuLawFormat(8000, 1)))
            {
                byte[] tone = new byte[8000];
                for (int index = 0; index < tone.Length; index++)
                    tone[index] = (byte)(index % 16 < 8 ? 0x20 : 0xA0);   // a loud square
                writer.Write(tone, 0, tone.Length);
            }

            if (!OperatingSystem.IsWindows())
            {
                Assert.Throws<DeskException>(() => SoundFiles.Open(path));
                return;
            }

            using WaveStream opened = SoundFiles.Open(path);
            float[] samples = new float[4000];
            Assert.True(opened.ToSampleProvider().Read(samples.AsSpan()) > 0);
            Assert.Contains(samples, sample => Math.Abs(sample) > 0.05f);
        }
        finally
        {
            Directory.Delete(folder, recursive: true);
        }
    }

    [Fact]
    public void OnLinuxAnMp3OpensWithIt()
    {
        using WaveStream opened = SoundFiles.Open(Applause);
        Assert.IsType(OperatingSystem.IsWindows() ? typeof(MediaFoundationReader) : typeof(Mp3Reader), opened);
    }
}
