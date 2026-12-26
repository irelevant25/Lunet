using System.Collections.Concurrent;
using NAudio.Wave;

namespace DmxBox.Server.Sounds;

/// <summary>
/// Mixes the sounds that play into what goes out: each sound at its level and its own level in
/// decibels, panned, onto one pair of outputs, under the volume of all sounds and MUTE.
/// </summary>
/// <remarks>
/// <para>
/// The output's thread reads it (<see cref="Read"/>) and is the only one that touches the voices.
/// Everything else posts its changes (<see cref="Post"/>), which the next read takes in first; the
/// levels and the master are plain numbers it reads each time. A gain never jumps: it moves to
/// what is asked over the frames of one read, so nothing clicks.
/// </para>
/// </remarks>
internal sealed class SoundMixer : ISampleProvider
{
    // How long a voice takes to fade out when it is stopped or started again, in seconds.
    private const double LeaveSeconds = 0.015;

    private readonly ConcurrentQueue<Action> _posted = new();
    private readonly Dictionary<int, SoundVoice> _voices = [];
    private readonly List<SoundVoice> _leaving = [];
    private readonly double[] _levels = new double[Sound.MaxSounds];
    private readonly bool[] _paused = new bool[Sound.MaxSounds];
    private readonly SoundVoiceState[] _states = new SoundVoiceState[Sound.MaxSounds];
    private readonly Lock _statesLock = new();
    private float[] _voiceBuffer = [];
    private float[] _bus = [];
    private float[] _listen = [];
    private ListenTap? _tap;
    private float[] _ownSound = [];
    private OwnSound? _own;
    private float _master = 1;
    private double _volume = 1;
    private bool _mute;
    private int _pair;

    /// <summary>A mixer of the given rate and outputs.</summary>
    /// <param name="rate">Samples per second.</param>
    /// <param name="channels">Outputs, 2 or more.</param>
    public SoundMixer(int rate, int channels)
    {
        WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(rate, Math.Max(2, channels));
    }

    public WaveFormat WaveFormat { get; private set; }

    /// <summary>
    /// Told on the output's thread of a fault the mixer dealt with: a sound whose file could not be read further
    /// (it stopped and is marked missing; the others play on), or a change that failed. Set it before the first read.
    /// </summary>
    public Action<string, Exception>? Faulted { get; set; }

    /// <summary>Hands a change to the output's thread, which makes it before its next read.</summary>
    public void Post(Action change)
    {
        _posted.Enqueue(change);
    }

    /// <summary>The level of a sound, 0 to 1: its fader, from any thread. Its own level in decibels comes on top.</summary>
    public void SetLevel(int number, double level)
    {
        Volatile.Write(ref _levels[number - 1], Math.Clamp(level, 0, 1));
    }

    /// <summary>
    /// A sound holds where it is (Pause of the stack), from any thread: it fades out over one read, and
    /// then nothing more of its file is read until it goes on, coming in again from silence.
    /// </summary>
    public void Pause(int number, bool pause)
    {
        Volatile.Write(ref _paused[number - 1], pause);
    }

    /// <summary>The master volume as a gain (0 to 1, which is 0 dB) and MUTE, from any thread.</summary>
    public void SetMaster(double volume, bool mute)
    {
        Volatile.Write(ref _volume, Math.Clamp(volume, 0, 1));
        Volatile.Write(ref _mute, mute);
    }

    /// <summary>The pair of outputs the sounds go out on, counted from 0, from any thread.</summary>
    public void Route(int pair)
    {
        Volatile.Write(ref _pair, Math.Max(0, pair));
    }

    /// <summary>
    /// Where a copy of what goes out goes as well, in stereo (under the volume of all sounds and MUTE):
    /// the device to listen on; null for none. From any thread.
    /// </summary>
    public void Tap(ListenTap? tap)
    {
        Volatile.Write(ref _tap, tap);
    }

    /// <summary>
    /// Where what goes out goes as well, in one channel (the mean of the two, under the volume of all sounds and
    /// MUTE): sound to light on Linux, which has no other way to hear it; null for none. From any thread.
    /// </summary>
    public void Hear(OwnSound? own)
    {
        Volatile.Write(ref _own, own);
    }

    /// <summary>Whether a sound plays, and where it is; from any thread.</summary>
    public SoundVoiceState StateOf(int number)
    {
        lock (_statesLock)
        {
            return _states[number - 1];
        }
    }

    /// <summary>Marks a sound as on its way: started, its file still being opened.</summary>
    /// <param name="number">The sound.</param>
    /// <param name="position">Where in its file it starts, in seconds.</param>
    public void MarkStarting(int number, double position = 0)
    {
        lock (_statesLock)
        {
            _states[number - 1] = new SoundVoiceState(Playing: true, Position: position, Missing: false);
        }
    }

    /// <summary>Marks a sound as stopped, at once: its voice fades out on the output's thread.</summary>
    public void MarkStopped(int number)
    {
        lock (_statesLock)
        {
            _states[number - 1] = default;
        }
    }

    /// <summary>Marks a sound whose file could not be found or opened.</summary>
    public void MarkMissing(int number)
    {
        lock (_statesLock)
        {
            _states[number - 1] = new SoundVoiceState(Playing: false, Position: 0, Missing: true);
        }
    }

    /// <summary>
    /// On the output's thread: the voice of a sound goes on from another place of its file, coming in
    /// again from silence over one read, so that the jump does not click.
    /// </summary>
    public void Seek(int number, double seconds)
    {
        if (!_voices.TryGetValue(number, out SoundVoice? voice))
            return;

        // It goes there once it has faded out over the next read, and comes in from silence: a seek cut the sound with a
        // click. The pages hear of the new place at once.
        double place = voice.PlaceOf(seconds);
        voice.SeekTo = place;
        lock (_statesLock)
            _states[number - 1] = new SoundVoiceState(Playing: true, place, Missing: false);
    }

    /// <summary>How long what the mixer gives waits in the device's buffer before it is heard, in seconds (0 for none).</summary>
    public double OutputLatency { get; set; }

    /// <summary>On the output's thread: a voice for a sound, in place of the one it had (which fades out).</summary>
    public void Attach(int number, SoundVoice voice)
    {
        Detach(number);
        voice.Gain = 0;
        _voices[number] = voice;
    }

    /// <summary>On the output's thread: the voice of a sound fades out and goes.</summary>
    public void Detach(int number)
    {
        if (!_voices.Remove(number, out SoundVoice? voice))
            return;

        voice.Leaving = true;
        _leaving.Add(voice);
    }

    /// <summary>On the output's thread: what a voice plays changes, as far as it can while it plays.</summary>
    public void Apply(int number, Sound sound)
    {
        if (_voices.TryGetValue(number, out SoundVoice? voice))
            voice.Apply(sound);
    }

    /// <summary>On the output's thread: every voice goes at once (the output closes, or the desk program ends).</summary>
    public void Clear()
    {
        foreach (SoundVoice voice in _voices.Values.Concat(_leaving))
            DisposeQuietly(voice);

        _voices.Clear();
        _leaving.Clear();
        lock (_statesLock)
        {
            Array.Clear(_states);
        }
    }

    // The meter: the peak held and falling (to a tenth in a second, -20 dB/s), and when the sum last went over full scale.
    private const double PeakFallPerSecond = 0.1;
    private const float Knee = 0.8f;   // the soft limit begins at -2 dB
    private double _peak;
    private long _clippedAt = long.MinValue / 2;

    /// <summary>True: the sum is limited softly near full scale (Settings, Sound), see <see cref="SoundSetup.SoftLimit"/>.</summary>
    public bool SoftLimit { get; set; }

    /// <summary>How loud what goes out peaks now (1 is full scale), and whether its sum went over full scale in the last second.</summary>
    public SoundMeter Meter => new(
        Math.Round(Volatile.Read(ref _peak), 3),
        Environment.TickCount64 - Volatile.Read(ref _clippedAt) < 1000);

    /// <summary>
    /// While no output reads (the one before is closed, the new one not yet started): the mixer's rate and outputs for a
    /// new device. The sounds that play go on where they are, at the new rate: pulling the USB card while Lunet follows
    /// Windows' own choice of device ended every sound, and none came back with the card.
    /// </summary>
    public void Reshape(int rate, int channels)
    {
        foreach (SoundVoice voice in _voices.Values.Concat(_leaving))
            voice.Retarget(rate);
        WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(rate, Math.Max(2, channels));
    }

    public int Read(Span<float> buffer)
    {
        AudioThread.Raise();
        while (_posted.TryDequeue(out Action? change))
        {
            try
            {
                change();
            }
            catch (Exception e) when (e is not OutOfMemoryException)
            {
                Faulted?.Invoke("A change of the sounds failed.", e);
            }
        }

        int channels = WaveFormat.Channels;
        int frames = buffer.Length / channels;
        buffer.Clear();
        if (frames == 0)
            return buffer.Length;

        // the bus of all sounds, in stereo
        if (_bus.Length < frames * 2)
            _bus = new float[frames * 2];
        if (_voiceBuffer.Length < frames * 2)
            _voiceBuffer = new float[frames * 2];

        Span<float> bus = _bus.AsSpan(0, frames * 2);
        bus.Clear();

        float leaveStep = (float)(1 / (LeaveSeconds * WaveFormat.SampleRate));
        List<(int Number, Exception Error)>? failed = null;
        foreach ((int number, SoundVoice voice) in _voices)
        {
            // a paused voice fades out over this read, and then holds where it is
            bool paused = Volatile.Read(ref _paused[number - 1]);
            if (paused && voice.Gain <= 0)
                continue;

            float target = paused ? 0 : (float)Volatile.Read(ref _levels[number - 1]);
            try
            {
                MixLevel(voice, bus, frames, target, (float)Sound.GainOf(voice.Sound.Decibels));
            }
            catch (Exception e) when (e is not OutOfMemoryException)
            {
                (failed ??= []).Add((number, e));
            }
        }

        if (failed is not null)
            DropFailed(failed);

        for (int index = _leaving.Count - 1; index >= 0; index--)
        {
            SoundVoice voice = _leaving[index];
            try
            {
                MixVoice(voice, bus, frames, 0, leaveStep);
            }
            catch (Exception e) when (e is not OutOfMemoryException)
            {
                voice.Gain = 0;   // it was on its way out: it goes at once
            }

            if (voice.Gain <= 0)
            {
                DisposeQuietly(voice);
                _leaving.RemoveAt(index);
            }
        }

        // the bus onto its pair of outputs, under the master
        int pair = Math.Min(Volatile.Read(ref _pair), channels / 2 - 1);
        float target2 = Volatile.Read(ref _mute) ? 0 : (float)Volatile.Read(ref _volume);
        float master = _master;
        float masterStep = (target2 - master) / frames;
        ListenTap? tap = Volatile.Read(ref _tap);
        if (tap is not null && _listen.Length < frames * 2)
            _listen = new float[frames * 2];
        OwnSound? own = Volatile.Read(ref _own);
        if (own is not null && _ownSound.Length < frames)
            _ownSound = new float[frames];
        for (int frame = 0; frame < frames; frame++)
        {
            master += masterStep;
            int at = frame * channels;
            buffer[at + pair * 2] += bus[frame * 2] * master;
            buffer[at + pair * 2 + 1] += bus[frame * 2 + 1] * master;
            if (tap is not null)
            {
                _listen[frame * 2] = Math.Clamp(bus[frame * 2] * master, -1f, 1f);
                _listen[frame * 2 + 1] = Math.Clamp(bus[frame * 2 + 1] * master, -1f, 1f);
            }

            if (own is not null)
                _ownSound[frame] = Math.Clamp((bus[frame * 2] + bus[frame * 2 + 1]) * 0.5f * master, -1f, 1f);
        }

        _master = target2;

        // the meter: how loud the sum peaks, and whether it went over full scale (the CLIP lamp, held a second); then,
        // with the soft limit, a sum that nears full scale is rounded off, and whatever is over is cut
        float peak = 0;
        bool soft = SoftLimit;
        for (int index = 0; index < buffer.Length; index++)
        {
            float sample = buffer[index];
            if (!float.IsFinite(sample))
                sample = 0;   // never from a file (they are put right as they are read), but the meter must never stick

            float size = Math.Abs(sample);
            if (size > peak)
                peak = size;
            if (soft && size > Knee)
                sample = MathF.CopySign(Knee + ((1 - Knee) * MathF.Tanh((size - Knee) / (1 - Knee))), sample);
            buffer[index] = Math.Clamp(sample, -1f, 1f);
        }

        double held = Volatile.Read(ref _peak) * Math.Pow(PeakFallPerSecond, frames / (double)WaveFormat.SampleRate);
        Volatile.Write(ref _peak, Math.Max(held, peak));
        if (peak > 1)
            Volatile.Write(ref _clippedAt, Environment.TickCount64);

        tap?.Write(_listen.AsSpan(0, frames * 2));
        own?.Write(_ownSound.AsSpan(0, frames), WaveFormat.SampleRate);

        PublishStates();
        return buffer.Length;
    }

    // On the output's thread. A voice whose file failed to read goes at once, and its sound is marked missing: one
    // bad file must not take the other sounds with it, nor the desk program.
    private void DropFailed(List<(int Number, Exception Error)> failed)
    {
        foreach ((int number, Exception error) in failed)
        {
            if (_voices.Remove(number, out SoundVoice? voice))
                DisposeQuietly(voice);

            MarkMissing(number);
            Faulted?.Invoke($"Sound {number} could not be read further, and stopped.", error);
        }
    }

    private static void DisposeQuietly(SoundVoice voice)
    {
        try
        {
            voice.Dispose();
        }
        catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException)
        {
            // its file is gone already
        }
    }

    // How long a sound's fader takes, in the mix, to get where the desk asks: a little more than the desk's tick (33 ms),
    // so that a fade, which the desk moves a step each tick, goes on smoothly sample by sample instead of in steps.
    private const double LevelSeconds = 0.04;

    // How long a sound that starts at its beginning takes to its level: no more than keeps a click away where its file is
    // cut in the middle of a wave. A shot, a slam or a hard consonant has its sharpest part in the first hundredths of a
    // second, and 40 ms took it off (24 dB down after 10 ms).
    private const double StartSeconds = 0.002;

    // Renders one voice into its bus: its fader's level moves sample by sample towards "target" (0 to 1), and the gain is
    // the level squared, as the volume's fader has it (-12 dB half way down, -40 dB at a tenth), times the sound's own.
    // A fade-out half way through was only 6 dB down and then dropped; now it goes down evenly in decibels.
    private void MixLevel(SoundVoice voice, Span<float> bus, int frames, float target, float soundGain)
    {
        if (voice.LevelTarget < 0)
            voice.Level = 0;   // a new voice comes in from silence, at once on its way up
        if (target != voice.LevelTarget)
        {
            double seconds = voice.LevelTarget == SoundVoice.FromTheStart ? StartSeconds : LevelSeconds;
            voice.LevelTarget = target;
            voice.LevelStep = (float)((target - voice.Level) / Math.Max(1, seconds * WaveFormat.SampleRate));
        }

        Span<float> stereo = _voiceBuffer.AsSpan(0, frames * 2);
        voice.Render(stereo);
        Sound sound = voice.Sound;
        float left = sound.Pan > 0 ? 1 - sound.Pan / 100f : 1;
        float right = sound.Pan < 0 ? 1 + sound.Pan / 100f : 1;
        float level = voice.Level;
        float step = voice.LevelStep;
        float gain = 0;
        bool seeking = voice.SeekTo is not null;
        float fall = seeking ? level / frames : 0;
        for (int frame = 0; frame < frames; frame++)
        {
            if (seeking)
                level = Math.Max(0, level - fall);   // out over this read, before it goes to its new place
            else if (level != target)
                level = step > 0 ? Math.Min(target, level + step) : Math.Max(target, level + step);

            gain = level * level * soundGain;
            bus[frame * 2] += stereo[frame * 2] * gain * left;
            bus[frame * 2 + 1] += stereo[frame * 2 + 1] * gain * right;
        }

        voice.Level = level;
        voice.Gain = gain;
        if (voice.SeekTo is double seekTo)
        {
            voice.Seek(seekTo);
            voice.SeekTo = null;
            voice.Level = 0;
            voice.LevelTarget = SoundVoice.FromTheMiddle;   // in again from silence, at its pace
        }
    }

    // Renders one voice into its bus at its gain, moving the gain towards "target" over the frames
    // (or down by "fall" each frame while it leaves), panned.
    private void MixVoice(SoundVoice voice, Span<float> bus, int frames, float target, float fall)
    {
        Span<float> stereo = _voiceBuffer.AsSpan(0, frames * 2);
        voice.Render(stereo);
        Sound sound = voice.Sound;
        float left = sound.Pan > 0 ? 1 - sound.Pan / 100f : 1;
        float right = sound.Pan < 0 ? 1 + sound.Pan / 100f : 1;
        float gain = voice.Gain;
        float step = fall > 0 ? -fall : (target - gain) / frames;
        for (int frame = 0; frame < frames; frame++)
        {
            gain = Math.Max(0, gain + step);
            bus[frame * 2] += stereo[frame * 2] * gain * left;
            bus[frame * 2 + 1] += stereo[frame * 2 + 1] * gain * right;
        }

        voice.Gain = fall > 0 ? gain : target;
    }

    // What the desk asks: which sounds play and where they are; a voice at its end goes.
    private void PublishStates()
    {
        int[] ended = [.. _voices.Where(pair => pair.Value.Ended).Select(pair => pair.Key)];
        lock (_statesLock)
        {
            // where it is heard: what was read, less what still waits in the device's buffer (at its speed): a cue at a
            // moment of the sound came 60 to 100 ms before that moment was heard
            double waiting = OutputLatency;
            foreach ((int number, SoundVoice voice) in _voices)
            {
                double heard = voice.SeekTo ?? Math.Max(voice.Sound.Start, voice.Position - (waiting * voice.Sound.Speed));
                _states[number - 1] = new SoundVoiceState(Playing: !voice.Ended, heard, Missing: false);
            }

            foreach (int number in ended)
                _states[number - 1] = _states[number - 1] with { Playing = false };
        }

        foreach (int number in ended)
        {
            if (_voices.Remove(number, out SoundVoice? voice))
                DisposeQuietly(voice);
        }
    }
}

/// <summary>What goes out of the sound: how loud it peaks, and whether it clips.</summary>
/// <param name="Peak">The peak of the sum, held and falling: 1 is full scale, above 1 over it.</param>
/// <param name="Clipping">True while the sum went over full scale in the last second: the CLIP lamp.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record SoundMeter(double Peak, bool Clipping)
{
    /// <summary>Nothing goes out.</summary>
    public static readonly SoundMeter Silent = new(0, false);
}

/// <summary>Whether a sound plays, as the mixer tells the desk.</summary>
/// <param name="Playing">True from its start until its end, or until it is stopped.</param>
/// <param name="Position">Where it is in its file, in seconds.</param>
/// <param name="Missing">True when its file could not be found or opened.</param>
internal readonly record struct SoundVoiceState(bool Playing, double Position, bool Missing);
