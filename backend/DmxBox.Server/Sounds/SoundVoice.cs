using System.Collections.Concurrent;
using System.Runtime.ExceptionServices;
using NAudio.Dsp;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;

namespace DmxBox.Server.Sounds;

/// <summary>
/// One sound while it plays: its file read from its start to its end (round again with a loop),
/// at its speed and pitch, with its echo and reverb, as stereo at the mixer's rate. The mixer gives
/// it its volume and pan (<see cref="SoundMixer"/>).
/// </summary>
/// <remarks>
/// Made on any thread (opening the file can take a moment), used by the mixer's thread only; its file is read ahead
/// by a thread of its own once it is primed (<see cref="Prime"/>).
/// The parts, in the order the sound goes through them: <see cref="FileSource"/> (the file, its
/// start, end and loop, in stereo, read ahead), <see cref="RateStage"/> (the speed: read faster or slower,
/// which also changes the pitch), <see cref="PitchStage"/> (the pitch put right again, or moved
/// as asked), <see cref="Echo"/> and <see cref="Reverb"/>.
/// </remarks>
internal sealed class SoundVoice : IDisposable
{
    private readonly FileSource _file;
    private readonly RateStage _rate;
    private readonly PitchStage _pitch;
    private Echo _echo;
    private Reverb _reverb;

    /// <summary>Opens the file of a sound, ready to play from its start.</summary>
    /// <param name="sound">The sound.</param>
    /// <param name="path">Its file.</param>
    /// <param name="rate">The mixer's samples per second.</param>
    public SoundVoice(Sound sound, string path, int rate)
    {
        Sound = sound;
        _file = new FileSource(SoundFiles.Open(path), sound);
        _rate = new RateStage(_file, rate, sound.Speed);
        _pitch = new PitchStage(_rate, PitchFactorOf(sound));
        _echo = new Echo(rate);
        _reverb = new Reverb(rate);
    }

    /// <summary>The sound as the voice plays it now.</summary>
    public Sound Sound { get; private set; }

    /// <summary>True once it has played to its end and no loop takes it round again.</summary>
    public bool Ended { get; private set; }

    /// <summary>Where it is in its file, in seconds.</summary>
    public double Position => _file.Position;

    /// <summary>How much of its file waits read ahead, in seconds.</summary>
    public double ReadAhead => _file.ReadAhead;

    /// <summary>Its gain right now, ramped by the mixer towards what is asked (no clicks).</summary>
    public float Gain { get; set; }

    /// <summary>Where its fader stands for the mixer right now, 0 to 1, moved sample by sample towards what the desk asks.</summary>
    public float Level { get; set; }

    /// <summary>Of <see cref="LevelTarget"/>: a voice not heard yet, that starts at its beginning (up almost at once), or in the middle (softly).</summary>
    public const float FromTheStart = -1, FromTheMiddle = -2;

    /// <summary>The level the desk asked for last, and how far the level moves each frame on its way there.</summary>
    public float LevelTarget { get; set; } = FromTheStart;

    public float LevelStep { get; set; }

    /// <summary>True while it fades out to be taken away: a sound started again, or stopped.</summary>
    public bool Leaving { get; set; }

    /// <summary>A place it goes to once it has faded out (a seek); null while none waits.</summary>
    public double? SeekTo { get; set; }

    /// <summary>Where a seek to these seconds takes it: between its start and a moment before its end.</summary>
    public double PlaceOf(double seconds) => _file.PlaceOf(seconds);

    /// <summary>Goes on from another place of its file, in seconds: between its start and its end.</summary>
    public void Seek(double seconds)
    {
        _file.Seek(seconds);
        Ended = false;
    }

    /// <summary>
    /// Plays on at another rate of the mixer: a device of another rate took the place of the one before (the USB card
    /// pulled, Windows' own device in its place). The sound goes on where it is. On the output's thread, or while none reads.
    /// </summary>
    /// <param name="rate">The mixer's samples per second now.</param>
    public void Retarget(int rate)
    {
        _rate.OutputRate = rate;
        _echo = new Echo(rate);
        _reverb = new Reverb(rate);
    }

    /// <summary>
    /// Finds its place and reads a first piece ahead, before it joins the mix, and sets a thread of its own reading on
    /// ahead of what is heard: the first seek and read of a file can take longer than the device's buffer, and were done
    /// inside the device's call, as all reading was. Call before the mixer has it; it fails when the file cannot be read.
    /// </summary>
    public void Prime()
    {
        _file.Prime();
    }

    /// <summary>Takes what can change while it plays: its end and loop, speed, pitch, echo and reverb.</summary>
    /// <param name="sound">The sound as it is now.</param>
    public void Apply(Sound sound)
    {
        Sound = sound;
        _file.Apply(sound);
        _rate.Speed = sound.Speed;
        _pitch.Factor = PitchFactorOf(sound);
    }

    /// <summary>
    /// Fills stereo frames (left, right, left, ...) and gives how many samples it filled; fewer than
    /// asked at its end, after which <see cref="Ended"/> is true.
    /// </summary>
    /// <param name="stereo">The frames to fill.</param>
    public int Render(Span<float> stereo)
    {
        int filled = Ended ? 0 : _pitch.Read(stereo);
        if (filled < stereo.Length)
        {
            // the echo and the reverb still ring when the file is over; the voice ends once they are quiet
            stereo[filled..].Clear();
            if (!Ended && _file.Over)
                Ended = Sound.Echo == 0 && Sound.Reverb == 0;
        }

        Sound sound = Sound;
        if (sound.Echo > 0)
            _echo.Process(stereo, sound.EchoTime, sound.EchoRepeats / 100f, sound.Echo / 100f);
        if (sound.Reverb > 0)
            _reverb.Process(stereo, sound.Room / 100f, sound.Reverb / 100f);

        if (filled < stereo.Length && _file.Over && !Ended)
        {
            // the tail of the echo and the reverb: over once it has died away
            float loudest = 0;
            foreach (float sample in stereo)
                loudest = Math.Max(loudest, Math.Abs(sample));
            if (loudest < 0.0005f)
                Ended = true;
        }

        return stereo.Length;
    }

    public void Dispose()
    {
        _file.Dispose();
    }

    // How far the pitch is moved: as asked in semitones, and back by the speed, which moved it too.
    private static float PitchFactorOf(Sound sound)
    {
        return (float)(Math.Pow(2, sound.Pitch / 12.0) / sound.Speed);
    }

    /// <summary>
    /// The file in stereo, from the sound's start to its end, round again with a loop, read ahead by a thread of its own:
    /// the sound's thread only copies what is ready. Reading and decoding the file, and folding its channels into two, were
    /// done on the sound's thread, inside the device's call, where one slow read made every sound skip.
    /// </summary>
    /// <remarks>
    /// <para>
    /// The helper keeps about <see cref="AheadSeconds"/> read, in pieces of <see cref="PieceFrames"/> frames. Each piece
    /// is one stretch of the file (a loop begins a new one), so where the sound is follows from the piece being played. The
    /// file is read under <c>_gate</c> only: by the helper, or by the sound's thread itself when nothing is ready (the
    /// helper fell behind, or does not run yet), as before, so that nothing is ever left out.
    /// </para>
    /// <para>
    /// A seek, and a change of the start, the end or the loop, drop what was read ahead and go on from the place heard. A
    /// file that cannot be read further fails on the sound's thread once it gets there, as before: the mixer stops that
    /// sound alone.
    /// </para>
    /// </remarks>
    private sealed class FileSource : ISampleProvider, IDisposable
    {
        private const int PieceFrames = 1024;
        private const double AheadSeconds = 0.3;
        private const double PrimeSeconds = 0.1;

        private readonly FileReading _reading;   // under _gate only
        private readonly Lock _gate = new();
        private readonly ConcurrentQueue<Piece> _ready = new();
        private readonly ConcurrentQueue<Piece> _spare = new();
        private readonly AutoResetEvent _wake = new(false);
        private readonly double _seconds;
        private Thread? _helper;
        private Sound _sound;
        private Piece? _playing;   // the piece given now, and how many of its samples were given
        private int _playingAt;
        private long _frame = -1;   // the frame of the file given next; -1 before the start was found
        private int _readyFrames;   // frames that wait in _ready, and in how many pieces
        private int _readyPieces;
        private int _generation;   // pieces read before the last seek or change are dropped
        private bool _over;
        private volatile bool _disposed;
        private ExceptionDispatchInfo? _failure;   // under _gate: the helper could not read further

        public FileSource(WaveStream reader, Sound sound)
        {
            _sound = sound;
            _reading = new FileReading(reader, sound);
            _seconds = reader.TotalTime.TotalSeconds;
            WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(reader.WaveFormat.SampleRate, 2);
        }

        public WaveFormat WaveFormat { get; }

        /// <summary>True once the sound's thread got to its end, with no loop: nothing more comes.</summary>
        public bool Over => _over;

        public double Position => Math.Max(0, _frame) / (double)WaveFormat.SampleRate;

        public double ReadAhead => Volatile.Read(ref _readyFrames) / (double)WaveFormat.SampleRate;

        // The place found and a first piece read before the mix has the voice, on the caller's thread (it fails there when
        // the file cannot be read); then the helper reads on.
        public void Prime()
        {
            lock (_gate)
            {
                int prime = (int)(PrimeSeconds * WaveFormat.SampleRate);
                while (Volatile.Read(ref _readyFrames) < prime && Volatile.Read(ref _readyPieces) < MostPieces(PrimeSeconds) && !_reading.Over)
                {
                    Piece piece = Rent();
                    if (!Read(piece))
                    {
                        Return(piece);
                        break;
                    }
                }

                _frame = _ready.TryPeek(out Piece? first) ? first.Frame : _reading.Frame;
            }

            if (_helper is null && !_disposed)
            {
                _helper = new Thread(Help, 256 * 1024) { IsBackground = true, Name = "Lunet sound file", Priority = ThreadPriority.AboveNormal };
                _helper.Start();
            }
        }

        public void Apply(Sound sound)
        {
            Sound before = _sound;
            _sound = sound;
            if (sound.Start == before.Start && sound.End == before.End && sound.Loop == before.Loop)
                return;   // nothing the file is read by

            lock (_gate)
            {
                _reading.Sound = sound;
                if (_frame >= 0 && !_over)
                {
                    // what was read ahead went by the start, end and loop before: read again from the place heard
                    _reading.SeekFrame(_frame);
                    NewGeneration();
                }
            }

            Wake();
        }

        public int Read(Span<float> buffer)
        {
            int filled = 0;
            while (filled < buffer.Length)
            {
                if (_playing is null && !TakeReady())
                {
                    if (!ReadHere(buffer[filled..], out int read))
                        continue;   // a piece came while this waited for the file: it comes first

                    filled += read;
                    break;
                }

                int given = Math.Min(buffer.Length - filled, _playing!.Length - _playingAt);
                _playing.Samples.AsSpan(_playingAt, given).CopyTo(buffer[filled..]);
                filled += given;
                _playingAt += given;
                _frame = _playing.Frame + (_playingAt / 2);
                if (_playingAt == _playing.Length)
                {
                    _frame = _playing.Next;   // its start again, where a loop went round
                    Return(_playing);
                    _playing = null;
                }
            }

            return filled;
        }

        // Another place: from the sound's start to a moment before its end (or the file's end).
        public void Seek(double seconds)
        {
            lock (_gate)
            {
                _reading.Seek(PlaceOf(seconds));
                NewGeneration();
            }

            Wake();
        }

        public double PlaceOf(double seconds)
        {
            double end = Math.Min(_sound.End ?? double.MaxValue, _seconds);
            return Math.Clamp(seconds, _sound.Start, Math.Max(_sound.Start, end - 0.05));
        }

        public void Dispose()
        {
            lock (_gate)
            {
                if (_disposed)
                    return;

                _disposed = true;
                _reading.Dispose();
            }

            if (_helper is null)
                _wake.Dispose();
            else
                Wake();   // it ends, and lets go of its signal
        }

        // The next piece read ahead, if one is ready.
        private bool TakeReady()
        {
            while (_ready.TryDequeue(out Piece? piece))
            {
                Interlocked.Add(ref _readyFrames, -(piece.Length / 2));
                Interlocked.Decrement(ref _readyPieces);
                if (piece.Generation != _generation)
                {
                    Return(piece);
                    continue;
                }

                _playing = piece;
                _playingAt = 0;
                _frame = piece.Frame;
                Wake();   // room for one more
                return true;
            }

            return false;
        }

        // Reads on the sound's thread, as before the helper: nothing is ready. False when a piece came while it waited
        // for the file (the helper was reading it).
        private bool ReadHere(Span<float> buffer, out int read)
        {
            lock (_gate)
            {
                read = 0;
                if (!_ready.IsEmpty)
                    return false;

                _failure?.Throw();
                read = _reading.Read(buffer, oneStretch: false, out _);
                _frame = _reading.Frame;
                if (read < buffer.Length && _reading.Over)
                    _over = true;
            }

            Wake();   // the helper reads on from here
            return true;
        }

        // Under the gate, on the sound's thread (or before the mix has the voice): what was read ahead is dropped, and the
        // file goes on from where the reading now is.
        private void NewGeneration()
        {
            _reading.Generation = ++_generation;
            if (_playing is not null)
            {
                Return(_playing);
                _playing = null;
            }

            while (_ready.TryDequeue(out Piece? stale))
            {
                Interlocked.Add(ref _readyFrames, -(stale.Length / 2));
                Interlocked.Decrement(ref _readyPieces);
                Return(stale);
            }

            _frame = _reading.Frame;
            _over = false;
        }

        // The helper's thread: keeps about AheadSeconds read, woken as the sound's thread takes pieces.
        private void Help()
        {
            int ahead = (int)(AheadSeconds * WaveFormat.SampleRate);
            int pieces = MostPieces(AheadSeconds);
            try
            {
                while (!_disposed)
                {
                    while (!_disposed && Volatile.Read(ref _readyFrames) < ahead && Volatile.Read(ref _readyPieces) < pieces && ReadPieceAhead())
                    {
                    }

                    _wake.WaitOne(250);
                }
            }
            finally
            {
                _wake.Dispose();
            }
        }

        // One piece more; false when none comes for now (its end, a fault, or the voice goes).
        private bool ReadPieceAhead()
        {
            Piece piece = Rent();
            lock (_gate)
            {
                try
                {
                    if (!_disposed && _failure is null && !_reading.Over && Read(piece))
                        return true;
                }
                catch (Exception e) when (e is not OutOfMemoryException)
                {
                    _failure = ExceptionDispatchInfo.Capture(e);   // the sound's thread meets it once it gets there
                }
            }

            Return(piece);
            return false;
        }

        // Under the gate: reads a piece and puts it with the ready ones; false when the file gave nothing.
        private bool Read(Piece piece)
        {
            int samples = _reading.Read(piece.Samples, oneStretch: true, out long first);
            if (samples == 0)
                return false;

            piece.Length = samples;
            piece.Frame = first;
            piece.Next = _reading.Frame;
            piece.Generation = _reading.Generation;
            Interlocked.Add(ref _readyFrames, samples / 2);
            Interlocked.Increment(ref _readyPieces);
            _ready.Enqueue(piece);
            return true;
        }

        // How many pieces may wait for so many seconds: a piece ends where a loop goes round, so a very short loop gives
        // pieces of a few frames, and counted by frames alone they had no end.
        private int MostPieces(double seconds) => ((int)(seconds * WaveFormat.SampleRate) / PieceFrames) + 2;

        private void Wake()
        {
            try
            {
                _wake.Set();
            }
            catch (ObjectDisposedException)
            {
                // the helper ended: the voice is going
            }
        }

        private Piece Rent() => _spare.TryDequeue(out Piece? piece) ? piece : new Piece();

        private void Return(Piece piece) => _spare.Enqueue(piece);

        // A stretch of the file in stereo, read ahead.
        private sealed class Piece
        {
            public readonly float[] Samples = new float[PieceFrames * 2];
            public int Length;   // samples
            public long Frame;   // the frame of the file it begins with
            public long Next;   // the frame of the file read after it: its start again, where a loop goes round
            public int Generation;
        }
    }

    /// <summary>The file's reader, read as the sound has it: from its start to its end, round again with a loop, in stereo.</summary>
    private sealed class FileReading(WaveStream reader, Sound sound) : IDisposable
    {
        private readonly ISampleProvider _samples = reader.ToSampleProvider();
        private readonly int _channels = reader.WaveFormat.Channels;
        private readonly int _rate = reader.WaveFormat.SampleRate;
        private readonly double _seconds = reader.TotalTime.TotalSeconds;
        private float[] _wide = [];

        public Sound Sound { get; set; } = sound;

        /// <summary>The frame of the file read next; -1 before the start was found.</summary>
        public long Frame { get; private set; } = -1;

        /// <summary>True at its end, with no loop to take it round again.</summary>
        public bool Over { get; private set; }

        /// <summary>Which reading of the file this is: a seek or a change begins a new one.</summary>
        public int Generation { get; set; }

        /// <summary>
        /// Reads stereo frames from where it is, and gives how many samples it read; fewer at its end. With
        /// <paramref name="oneStretch"/> it stops where a loop goes round, so that all it read is one stretch of the file,
        /// which begins with the frame <paramref name="first"/>.
        /// </summary>
        public int Read(Span<float> buffer, bool oneStretch, out long first)
        {
            if (Frame < 0)
                SeekTo(Sound.Start);

            first = Frame;
            int filled = 0;
            for (int round = 0; filled < buffer.Length && !Over && round < 64; round++)
            {
                long end = Sound.End is double seconds ? (long)(seconds * _rate) : long.MaxValue;
                long left = end - Frame;
                int frames = (int)Math.Min((buffer.Length - filled) / 2, Math.Max(0, left));
                if (filled == 0)
                    first = Frame;

                int read = frames > 0 ? ReadStereo(buffer.Slice(filled, frames * 2)) : 0;
                FadeBeforeEnd(buffer.Slice(filled, read * 2), end);
                filled += read * 2;
                Frame += read;
                if (read == frames && Frame < end)
                    continue;   // more of the file to come; the next round reads it

                // its end, or the end of the file
                if (!Sound.Loop)
                {
                    Over = true;
                    break;
                }

                SeekTo(Sound.Start);
                if (oneStretch && filled > 0)
                    break;   // the next stretch begins at the start
                if (read == 0 && round > 0)
                    break;   // a loop that gives nothing (a start past the file's end) must not spin
            }

            return filled;
        }

        /// <summary>Goes on from these seconds of the file.</summary>
        public void Seek(double seconds)
        {
            SeekTo(seconds);
            Over = false;
        }

        /// <summary>Goes on from this frame of the file.</summary>
        public void SeekFrame(long frame)
        {
            frame = Math.Clamp(frame, 0, (long)(_seconds * _rate));
            reader.CurrentTime = TimeSpan.FromSeconds(frame / (double)_rate);
            Frame = frame;
            Over = false;
        }

        public void Dispose()
        {
            reader.Dispose();
        }

        private void SeekTo(double seconds)
        {
            TimeSpan at = TimeSpan.FromSeconds(Math.Min(seconds, _seconds));
            reader.CurrentTime = at;
            Frame = (long)(at.TotalSeconds * _rate);
        }

        // A sound trimmed to an end of its own, without a loop: the last 10 ms before that end fade out, where it cut at
        // full level with a click. "frames" were read from Frame on.
        private void FadeBeforeEnd(Span<float> frames, long end)
        {
            if (Sound.End is null || Sound.Loop)
                return;

            int fade = Math.Max(1, _rate / 100);
            for (int at = 0; at < frames.Length / 2; at++)
            {
                long left = end - (Frame + at);
                if (left >= fade)
                    continue;

                float share = Math.Max(0, left) / (float)fade;
                frames[at * 2] *= share;
                frames[(at * 2) + 1] *= share;
            }
        }

        // Reads frames of the file into stereo: a mono file on both sides; one of more channels folded into two (the
        // centre and the surrounds into both sides at -3 dB, the bass channel of 5.1 and 7.1 left out), where it played
        // its first two channels only.
        private int ReadStereo(Span<float> stereo)
        {
            int frames = stereo.Length / 2;
            if (_channels == 2)
                return Fill(stereo) / 2;

            int wanted = frames * _channels;
            if (_wide.Length < wanted)
                _wide = new float[wanted];

            Span<float> wide = _wide.AsSpan(0, wanted);
            int read = Fill(wide) / _channels;
            for (int frame = 0; frame < read; frame++)
            {
                Span<float> all = wide.Slice(frame * _channels, _channels);
                if (_channels == 1)
                {
                    stereo[frame * 2] = all[0];
                    stereo[(frame * 2) + 1] = all[0];
                    continue;
                }

                (float left, float right) = Folded(all);
                stereo[frame * 2] = left;
                stereo[(frame * 2) + 1] = right;
            }

            return read;
        }

        // The channels of a frame folded into left and right, by the usual orders: 3 (L R C), 4 (L R SL SR),
        // 5 (L R C SL SR), 6 (5.1: L R C LFE SL SR), 8 (7.1: L R C LFE BL BR SL SR); others give their first two.
        private static (float Left, float Right) Folded(ReadOnlySpan<float> all)
        {
            const float Side = 0.7071f;
            (float left, float right, int extra) = all.Length switch
            {
                3 => (all[0] + (Side * all[2]), all[1] + (Side * all[2]), 1),
                4 => (all[0] + (Side * all[2]), all[1] + (Side * all[3]), 1),
                5 => (all[0] + (Side * (all[2] + all[3])), all[1] + (Side * (all[2] + all[4])), 2),
                6 => (all[0] + (Side * (all[2] + all[4])), all[1] + (Side * (all[2] + all[5])), 2),
                8 => (all[0] + (Side * (all[2] + all[4] + all[6])), all[1] + (Side * (all[2] + all[5] + all[7])), 3),
                _ => (all[0], all[1], 0),
            };

            // no channel added on top makes the sum overflow
            float scale = 1 / (1 + (Side * extra));
            return (left * scale, right * scale);
        }

        // Reads until the buffer is full or the file is over: a reader may give less than asked. Only whole frames
        // are ever asked for: a WAV reader refuses a part of one. A read that gives a frame in part is the file's
        // last frame, cut short (a download or a recording that broke off): it is left out, and the file is over.
        private int Fill(Span<float> buffer)
        {
            int filled = 0;
            while (filled < buffer.Length)
            {
                int read = _samples.Read(buffer[filled..]);
                if (read <= 0)
                    break;

                SoundFiles.Sane(buffer.Slice(filled, read));   // no number, or a huge one, would jam the mix and its meter
                filled += read;
                if (read % _channels != 0)
                    break;
            }

            return filled - filled % _channels;
        }
    }

    /// <summary>
    /// The speed: reads the file faster or slower and gives it at the mixer's rate, as a tape
    /// would (the pitch moves with it; <see cref="PitchStage"/> puts it right).
    /// </summary>
    private sealed class RateStage : ISampleProvider
    {
        private readonly ISampleProvider _source;
        private readonly WdlResampler _resampler = new();
        private readonly int _fileRate;
        private int _rate;
        private double _speed;

        public RateStage(ISampleProvider source, int rate, double speed)
        {
            _source = source;
            _fileRate = source.WaveFormat.SampleRate;
            _rate = rate;
            WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(rate, 2);
            // windowed sinc: the straight-line converter with its simple filter took the top off the sound (3.5 dB at
            // 14 kHz from 44.1 to 48 kHz, more at another speed)
            _resampler.SetMode(true, 0, true, 64, 32);
            _resampler.SetFeedMode(false);
            Speed = speed;
        }

        public WaveFormat WaveFormat { get; private set; }

        // The mixer's rate: another device may have another one.
        public int OutputRate
        {
            set
            {
                if (value == _rate)
                    return;

                _rate = value;
                WaveFormat = WaveFormat.CreateIeeeFloatWaveFormat(value, 2);
                _resampler.SetRates(_fileRate * _speed, value);
            }
        }

        public double Speed
        {
            get => _speed;
            set
            {
                if (value == _speed)
                    return;

                _speed = value;
                _resampler.SetRates(_fileRate * value, _rate);
            }
        }

        public int Read(Span<float> buffer)
        {
            if (_speed == 1 && _fileRate == _rate)
                return _source.Read(buffer);   // nothing to change

            int frames = buffer.Length / 2;
            int needed = _resampler.ResamplePrepare(frames, 2, out Span<float> input);
            int read = _source.Read(input[..(needed * 2)]) / 2;
            return _resampler.ResampleOut(buffer, read, frames, 2) * 2;
        }
    }

    /// <summary>The pitch: moved by a phase vocoder where it has to be, passed through where it does not.</summary>
    private sealed class PitchStage : ISampleProvider
    {
        private readonly ISampleProvider _source;
        private SmbPitchShiftingSampleProvider? _shifter;

        public PitchStage(ISampleProvider source, float factor)
        {
            _source = source;
            Factor = factor;
        }

        public WaveFormat WaveFormat => _source.WaveFormat;

        public float Factor
        {
            get;
            set
            {
                field = value;
                if (Math.Abs(value - 1) < 0.0001f)
                    return;

                _shifter ??= new SmbPitchShiftingSampleProvider(_source, 4096, 4, value);
                _shifter.PitchFactor = value;
            }
        }

        public int Read(Span<float> buffer)
        {
            return _shifter is not null && Math.Abs(Factor - 1) >= 0.0001f ? _shifter.Read(buffer) : _source.Read(buffer);
        }
    }

    /// <summary>An echo: the sound again after its time, each repeat quieter, on top of it.</summary>
    private sealed class Echo(int rate)
    {
        private readonly float[] _buffer = new float[(int)(Sound.MaxEchoTime * rate + 1) * 2];
        private int _write;

        public void Process(Span<float> stereo, double seconds, float repeats, float level)
        {
            int frames = _buffer.Length / 2;
            int delay = Math.Clamp((int)(seconds * rate), 1, frames - 1);
            for (int at = 0; at + 1 < stereo.Length; at += 2)
            {
                int read = ((_write - delay + frames) % frames) * 2;
                for (int side = 0; side < 2; side++)
                {
                    float input = stereo[at + side];
                    float delayed = _buffer[read + side];
                    _buffer[_write * 2 + side] = input + delayed * repeats;
                    stereo[at + side] = input + delayed * level;
                }

                _write = (_write + 1) % frames;
            }
        }
    }

    /// <summary>
    /// A room's reverb, after Jezar's Freeverb (public domain): eight comb filters and four all-pass
    /// filters on each side, the right side a little apart, added on top of the sound.
    /// </summary>
    private sealed class Reverb
    {
        private static readonly int[] CombTuning = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
        private static readonly int[] AllPassTuning = [556, 441, 341, 225];
        private const int StereoSpread = 23;
        private const float FixedGain = 0.015f;
        private const float Damping = 0.2f;

        private readonly Comb[][] _combs = new Comb[2][];
        private readonly AllPass[][] _allPasses = new AllPass[2][];

        public Reverb(int rate)
        {
            double scale = rate / 44100.0;
            for (int side = 0; side < 2; side++)
            {
                int spread = side * StereoSpread;
                _combs[side] = [.. CombTuning.Select(length => new Comb((int)((length + spread) * scale)))];
                _allPasses[side] = [.. AllPassTuning.Select(length => new AllPass((int)((length + spread) * scale)))];
            }
        }

        public void Process(Span<float> stereo, float room, float level)
        {
            float feedback = 0.7f + room * 0.28f;
            float wet = level * 3;
            for (int at = 0; at + 1 < stereo.Length; at += 2)
            {
                float input = (stereo[at] + stereo[at + 1]) * FixedGain;
                for (int side = 0; side < 2; side++)
                {
                    float sum = 0;
                    foreach (Comb comb in _combs[side])
                        sum += comb.Process(input, feedback, Damping);
                    foreach (AllPass pass in _allPasses[side])
                        sum = pass.Process(sum);

                    stereo[at + side] += sum * wet;
                }
            }
        }

        private sealed class Comb(int length)
        {
            private readonly float[] _buffer = new float[Math.Max(1, length)];
            private int _at;
            private float _store;

            public float Process(float input, float feedback, float damping)
            {
                float output = _buffer[_at];
                _store = output * (1 - damping) + _store * damping;
                _buffer[_at] = input + _store * feedback;
                _at = (_at + 1) % _buffer.Length;
                return output;
            }
        }

        private sealed class AllPass(int length)
        {
            private readonly float[] _buffer = new float[Math.Max(1, length)];
            private int _at;

            public float Process(float input)
            {
                float buffered = _buffer[_at];
                _buffer[_at] = input + buffered * 0.5f;
                _at = (_at + 1) % _buffer.Length;
                return buffered - input;
            }
        }
    }
}
