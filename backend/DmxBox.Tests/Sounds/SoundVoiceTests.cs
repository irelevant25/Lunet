using System.Diagnostics;
using NAudio.Wave;

namespace DmxBox.Tests.Sounds;

/// <summary>
/// A voice's file read ahead by a thread of its own: what the sound's thread gets is the file as the sound has it, sample
/// for sample, as when the sound's thread read it itself, and so is where the sound is, across a loop, a seek, and a
/// change of its end or its loop while it plays.
/// </summary>
public sealed class SoundVoiceTests : IDisposable
{
    private const int Rate = 48000;
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("lumenet-voice-");
    private readonly List<SoundVoice> _voices = [];

    public void Dispose()
    {
        foreach (SoundVoice voice in _voices)
            voice.Dispose();

        _folder.Delete(recursive: true);
    }

    // A second whose every frame is told from the others: the left side climbs from 0 to 1, the right falls to -1.
    private string Ramp()
    {
        string path = Path.Combine(_folder.FullName, "ramp.wav");
        if (File.Exists(path))
            return path;

        using var writer = new WaveFileWriter(path, WaveFormat.CreateIeeeFloatWaveFormat(Rate, 2));
        float[] samples = new float[Rate * 2];
        for (int frame = 0; frame < Rate; frame++)
        {
            samples[frame * 2] = Left(frame);
            samples[(frame * 2) + 1] = -Left(frame);
        }

        writer.WriteSamples(samples, 0, samples.Length);
        return path;
    }

    private static float Left(long frame) => frame / (float)Rate;

    private static Sound Ramped(double start = 0, double? end = null, bool loop = false) =>
        new(1, "Ramp", "ramp.wav", "0123456789abcdef0123456789abcdef") { Seconds = 1, Start = start, End = end, Loop = loop };

    // A voice of the ramp: read ahead by its helper (primed, with "ahead" seconds ready), or read by the caller alone.
    private SoundVoice Voice(Sound sound, double? ahead)
    {
        var voice = new SoundVoice(sound, Ramp(), Rate);
        _voices.Add(voice);
        if (ahead is { } seconds)
        {
            voice.Prime();
            WaitAhead(voice, seconds);
        }

        return voice;
    }

    private static void WaitAhead(SoundVoice voice, double seconds)
    {
        var waited = Stopwatch.StartNew();
        while (voice.ReadAhead < seconds - 0.001)
        {
            Assert.True(waited.Elapsed < TimeSpan.FromSeconds(5), $"only {voice.ReadAhead} s read ahead, not {seconds}");
            Thread.Sleep(1);
        }
    }

    // Renders in reads of 10 ms, as a device asks, giving the helper a moment now and then; where the voice was after
    // each read is kept.
    private static (float[] Samples, List<double> Places) Render(SoundVoice voice, double seconds)
    {
        const int Frames = 480;
        int reads = (int)Math.Round(seconds * Rate / Frames);
        float[] all = new float[reads * Frames * 2];
        var places = new List<double>();
        for (int read = 0; read < reads; read++)
        {
            voice.Render(all.AsSpan(read * Frames * 2, Frames * 2));
            places.Add(voice.Position);
            if (read % 4 == 3)
                Thread.Sleep(1);
        }

        return (all, places);
    }

    private static void AssertSame((float[] Samples, List<double> Places) heard, (float[] Samples, List<double> Places) alone)
    {
        Assert.Equal(alone.Samples.Length, heard.Samples.Length);
        for (int at = 0; at < alone.Samples.Length; at++)
        {
            if (heard.Samples[at] != alone.Samples[at])
                Assert.Fail($"frame {at / 2}: {heard.Samples[at]} read ahead, {alone.Samples[at]} read alone");
        }

        Assert.Equal(alone.Places, heard.Places);
    }

    [Fact]
    public void AVoiceReadAheadGivesItsFileSampleForSampleToItsEnd()
    {
        SoundVoice ahead = Voice(Ramped(start: 0.1), ahead: 0.3);
        Assert.Equal(0.1, ahead.Position, 6);   // what was read ahead is not heard yet
        var heard = Render(ahead, 1);
        AssertSame(heard, Render(Voice(Ramped(start: 0.1), ahead: null), 1));

        // the file from 0.1 s to its end, then silence, and the voice is over
        for (int frame = 0; frame < 0.9 * Rate; frame++)
            Assert.Equal(Left(frame + (Rate / 10)), heard.Samples[frame * 2]);
        Assert.All(heard.Samples[(int)(0.9 * Rate * 2)..], sample => Assert.Equal(0, sample));
        Assert.True(ahead.Ended);
        Assert.Equal(0.5, heard.Places[39], 6);   // 40 reads of 10 ms from 0.1 s
    }

    [Fact]
    public void ALoopGoesRoundWithWhereItIsInStep()
    {
        Sound loop = Ramped(start: 0.2, end: 0.5, loop: true);
        var heard = Render(Voice(loop, ahead: 0.3), 1);
        AssertSame(heard, Render(Voice(loop, ahead: null), 1));

        int round = (int)(0.3 * Rate);
        for (int frame = 0; frame < Rate; frame++)
            Assert.Equal(Left((Rate / 5) + (frame % round)), heard.Samples[frame * 2]);
        Assert.All(heard.Places, place => Assert.InRange(place, 0.2, 0.5));
    }

    [Fact]
    public void ASeekDropsWhatWasReadAheadAndGoesOnFromItsPlace()
    {
        SoundVoice ahead = Voice(Ramped(), ahead: 0.3);
        SoundVoice alone = Voice(Ramped(), ahead: null);
        Render(ahead, 0.1);
        Render(alone, 0.1);
        WaitAhead(ahead, 0.3);

        ahead.Seek(0.7);
        alone.Seek(0.7);
        Assert.Equal(0.7, ahead.Position, 6);
        var heard = Render(ahead, 0.2);
        AssertSame(heard, Render(alone, 0.2));
        Assert.Equal(Left((int)(0.7 * Rate)), heard.Samples[0]);
        Assert.Equal(0.9, ahead.Position, 6);

        // started later, as Continue the show does: from its place, and read ahead from there
        var later = new SoundVoice(Ramped(), Ramp(), Rate);
        _voices.Add(later);
        later.Seek(0.4);
        later.Prime();
        Assert.Equal(0.4, later.Position, 6);
        Assert.Equal(Left((int)(0.4 * Rate)), Render(later, 0.01).Samples[0]);
    }

    [Fact]
    public void ALoopTakenOffWhileItPlaysEndsAtItsEndThoughTheHelperWentRound()
    {
        Sound loop = Ramped(end: 0.3, loop: true);
        SoundVoice ahead = Voice(loop, ahead: 0.3);
        SoundVoice alone = Voice(loop, ahead: null);
        Render(ahead, 0.2);
        Render(alone, 0.2);
        WaitAhead(ahead, 0.3);   // read past its end, and round from its start again

        ahead.Apply(loop with { Loop = false });
        alone.Apply(loop with { Loop = false });
        var heard = Render(ahead, 0.2);
        AssertSame(heard, Render(alone, 0.2));
        Assert.Equal(Left((int)(0.2 * Rate)), heard.Samples[0]);
        Assert.All(heard.Samples[(int)(0.1 * Rate * 2)..], sample => Assert.Equal(0, sample));   // not its start again
        Assert.True(ahead.Ended);
    }

    [Fact]
    public void AVeryShortLoopKeepsFewPiecesReadAheadAndPlaysAsItIs()
    {
        // a loop of a few frames: each piece is one round of it; counted by frames alone, the pieces had no end
        Sound tiny = Ramped(start: 0.5, end: 0.5 + (10.0 / Rate), loop: true);
        long first = Rate / 2;
        long round = (long)(tiny.End!.Value * Rate) - first;
        SoundVoice voice = Voice(tiny, ahead: null);
        voice.Prime();
        Thread.Sleep(300);
        Assert.InRange(voice.ReadAhead, 0, 16.0 * round / Rate);   // 0.3 s of pieces of 1024 frames, and two more

        var heard = Render(voice, 0.05);
        for (int frame = 0; frame < heard.Samples.Length / 2; frame++)
            Assert.Equal(Left(first + (frame % round)), heard.Samples[frame * 2]);
    }

    [Fact]
    public void AnEndMovedBeforeWhatWasReadAheadCountsAtOnce()
    {
        SoundVoice ahead = Voice(Ramped(), ahead: 0.3);
        SoundVoice alone = Voice(Ramped(), ahead: null);
        Render(ahead, 0.1);
        Render(alone, 0.1);
        WaitAhead(ahead, 0.3);   // read to 0.4 s

        ahead.Apply(Ramped(end: 0.2));
        alone.Apply(Ramped(end: 0.2));
        var heard = Render(ahead, 0.2);
        AssertSame(heard, Render(alone, 0.2));
        Assert.All(heard.Samples[(int)(0.1 * Rate * 2)..], sample => Assert.Equal(0, sample));
        Assert.True(ahead.Ended);

        // what only changes how it sounds keeps what was read ahead
        SoundVoice louder = Voice(Ramped(), ahead: 0.3);
        louder.Apply(Ramped() with { Decibels = -6, Pan = 20 });
        Assert.True(louder.ReadAhead >= 0.29);
    }
}
