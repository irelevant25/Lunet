namespace DmxBox.Server.Core;

/// <summary>
/// The fader desk: a channel fader for every channel of its universes (512 each, 1 to 16
/// universes), 512 memories with a fader each, a master fader, a blackout switch, a note under
/// every fader, and the independent keys. It holds this state
/// and computes the DMX output from it. It knows nothing about the box, the project files or
/// the UI.
/// </summary>
/// <remarks>
/// <para>
/// Channels and memories are numbered from 1, as on the UI; levels go from 0 to 255. A number
/// outside its range ends in an <see cref="ArgumentOutOfRangeException"/>, anything else that
/// cannot be done in a <see cref="DeskException"/>. Both carry a message for the user.
/// </para>
/// <para>
/// The channels of all universes are counted on: universe 1 has the channels 1 to 512, universe 2
/// the channels 513 to 1024, and so on (the UI writes them as "1 (U2)" if it likes). How many
/// universes there are is the project's (<see cref="Universes"/>); the desk keeps room for the
/// most there can be, so that a change of the number moves nothing.
/// </para>
/// <para>Thread-safe: the hub and the box link use the same desk from different threads.</para>
/// <para>
/// Two things on the desk change with time: a memory can hold a sequence instead of a look
/// (Desk.Sequences.cs), and the stack moves faders by itself (Desk.Stack.cs). The desk has no
/// timer of its own: <see cref="Tick"/> has to be called many times a second, and
/// <see cref="GetOutput"/> gives the output of the moment it is called.
/// </para>
/// <para>
/// While the stack is live (<see cref="SetStackLive"/>) the desk plays a show, and nothing a
/// project holds can be changed: looks, sequences, the steps of the stack, notes and the
/// bindings of the independent keys. Such a request ends in a <see cref="DeskException"/>.
/// The faders, the master, blackout and Clear work as always.
/// </para>
/// </remarks>
internal sealed partial class Desk
{
    /// <summary>The channels of one DMX universe: one cable, one output of a box.</summary>
    public const int UniverseSize = 512;

    /// <summary>The most universes a project can have. Up to version 13 of the project files it was 8.</summary>
    public const int MaxUniverses = 16;

    /// <summary>The most channels the desk can have: all channels of the most universes.</summary>
    public const int MaxChannels = UniverseSize * MaxUniverses;

    /// <summary>
    /// A channel as the user reads it: its number 1 to 512 in its universe, and the universe.
    /// Channel 625 is "113 (U2)". Inside, channels are numbered on through the universes.
    /// </summary>
    public static string ChannelLabel(int channel) =>
        $"{(channel - 1) % UniverseSize + 1} (U{(channel - 1) / UniverseSize + 1})";

    /// <summary>
    /// Number of memories, each with a fader. A page shows as many of them as its settings say (128
    /// at first); the desk always has them all. Up to version 13 of the project files there were 128.
    /// </summary>
    public const int MemoryCount = 512;

    /// <summary>The highest level: a fader that is fully up.</summary>
    public const int MaxLevel = 255;

    /// <summary>
    /// Number of independent keys for channels. Each is bound to one channel, which the UI
    /// switches between 0 and full with the key. The desk only remembers the bindings; a UI shows
    /// as many of the keys as its settings say (10 unless its owner chose another number).
    /// </summary>
    public const int ChannelIndependentCount = 32;

    /// <summary>
    /// Number of independent keys for memories. Each is bound to one memory, whose fader the UI
    /// switches between 0 and full with the key. A UI shows as many as its settings say.
    /// </summary>
    public const int MemoryIndependentCount = 32;

    private readonly Lock _lock = new();

    // The channel arrays have room for every channel there can be (MaxChannels); only the first
    // Channels of them are in use. Those of universes the project does not have stay at 0 or empty.
    private readonly byte[] _channels = new byte[MaxChannels];
    private readonly byte[] _memoryLevels = new byte[MemoryCount];
    private int _universes = 1;

    // The look stored in each memory, one level per channel (MaxChannels of them). Null while the memory is empty.
    private readonly byte[]?[] _memories = new byte[]?[MemoryCount];

    // The note under each fader. An empty text where there is none.
    private readonly string[] _channelNotes = NoNotes(MaxChannels);
    private readonly string[] _memoryNotes = NoNotes(MemoryCount);

    // The channel each channel key and the memory each memory key of the independents is bound to.
    private readonly int[] _independents = DefaultIndependents();
    private readonly int[] _memoryIndependents = DefaultMemoryIndependents();

    private byte _master = MaxLevel;
    private bool _blackout;
    private double _blackoutFade;   // seconds Black out takes each way
    private double _blackoutFrom = 1;   // how much light it let through when it changed last, and when
    private double _blackoutAt = double.NegativeInfinity;
    private Dictionary<int, byte> _parked = [];
    private long _outputChanges;
    private long _projectChanges;

    // The last frame worked out for the outputs (OutputFrame): the count of changes it was worked out at, and when.
    private byte[]? _frame;
    private long _frameChanges = -1;
    private double _frameAt;

    private readonly TimeProvider _time;
    private readonly long _born;

    /// <summary>A desk that goes by the computer's clock.</summary>
    public Desk()
        : this(TimeProvider.System)
    {
    }

    /// <summary>A desk that goes by the given clock. The tests pass one they can set by hand.</summary>
    /// <param name="time">Tells how much time has passed, for the sequences and the stack.</param>
    public Desk(TimeProvider time)
    {
        _time = time;
        _born = time.GetTimestamp();
    }

    // Seconds since the desk was made. Sequences and the stack count in these.
    private double Now => _time.GetElapsedTime(_born).TotalSeconds;

    // The channels in use now. Call with the lock held.
    private int Channels => _universes * UniverseSize;

    /// <summary>How many universes the project has, 1 to <see cref="MaxUniverses"/>.</summary>
    public int Universes
    {
        get
        {
            lock (_lock)
            {
                return _universes;
            }
        }
    }

    /// <summary>How many channels there are now: 512 for every universe of the project.</summary>
    public int ChannelCount
    {
        get
        {
            lock (_lock)
            {
                return Channels;
            }
        }
    }

    /// <summary>
    /// True while blackout is on: <see cref="GetOutput"/> gives every channel that gives light 0,
    /// and leaves the attributes of the lights (a pan, a tilt) where they are, so that no moving
    /// head moves. The blackout button of the box switches it too, see <see cref="BoxLink"/>.
    /// </summary>
    public bool Blackout
    {
        get
        {
            lock (_lock)
            {
                return _blackout;
            }
        }
    }

    /// <summary>
    /// How long an output goes at most without reading <see cref="GetOutput"/> anew, even when
    /// <see cref="OutputChanges"/> did not move: a net under the count, so that a change the count
    /// missed stands on the stage for a second at most.
    /// </summary>
    public static readonly TimeSpan OutputReadAgain = TimeSpan.FromSeconds(1);

    /// <summary>
    /// Grows with every change that can alter <see cref="GetOutput"/>. Whoever sends the output
    /// to the box remembers the count and sends again once it has moved. Read the count before
    /// the output, not after: then no change can slip through between the two.
    /// </summary>
    public long OutputChanges
    {
        get
        {
            lock (_lock)
            {
                return _outputChanges;
            }
        }
    }

    /// <summary>
    /// How long a frame worked out for the outputs (<see cref="OutputFrame"/>) serves the others that read after it,
    /// when nothing changed: less than a tick of the clock, so that each tick's light is worked out anew.
    /// </summary>
    public static readonly TimeSpan FrameLife = TimeSpan.FromMilliseconds(20);

    /// <summary>
    /// The levels the outputs send at this moment, as <see cref="GetOutput"/> works them out, but worked out once for
    /// all of them: the outputs that read within <see cref="FrameLife"/> of each other, with no change between
    /// (<see cref="OutputChanges"/>), get the same frame. So every universe shows the same moment, and the work under
    /// the desk's lock is done once, not once for every box, node and interface.
    /// </summary>
    /// <returns>A copy the caller may keep: a level for every channel of the project's universes.</returns>
    public byte[] OutputFrame()
    {
        lock (_lock)
        {
            double now = Now;
            if (_frame is null || _frameChanges != _outputChanges || now - _frameAt >= FrameLife.TotalSeconds || now < _frameAt)
            {
                _frame = GetOutput();
                _frameChanges = _outputChanges;
                _frameAt = now;
            }

            return (byte[])_frame.Clone();
        }
    }

    /// <summary>
    /// Grows with every change of what a project file holds: a stored look, or a note. The
    /// project compares it with the count at its last save to tell whether there is something
    /// to save.
    /// </summary>
    public long ProjectChanges
    {
        get
        {
            lock (_lock)
            {
                return _projectChanges;
            }
        }
    }

    /// <summary>
    /// The bindings of the channel keys of the independents on a new desk, and in a project that
    /// does not say otherwise: key 1 on channel 1, and so on up to key 32 on channel 32.
    /// </summary>
    public static int[] DefaultIndependents()
    {
        return Enumerable.Range(1, ChannelIndependentCount).ToArray();
    }

    /// <summary>The bindings of the memory keys of the independents on a new desk: key 1 on memory 1, and so on.</summary>
    public static int[] DefaultMemoryIndependents()
    {
        return Enumerable.Range(1, MemoryIndependentCount).ToArray();
    }

    /// <summary>Copies the whole state for the UI.</summary>
    public DeskState GetState()
    {
        lock (_lock)
        {
            bool[] stored = new bool[MemoryCount];
            bool[] sequence = new bool[MemoryCount];
            for (int index = 0; index < MemoryCount; index++)
            {
                sequence[index] = _sequences[index] is not null;
                stored[index] = sequence[index] || _memories[index] is not null;
            }

            int channels = Channels;
            return new DeskState(
                Channels: Array.ConvertAll(_channels[..channels], level => (int)level),
                MemoryLevels: Array.ConvertAll(_memoryLevels, level => (int)level),
                MemoryStored: stored,
                Master: _master,
                Blackout: _blackout,
                ChannelNotes: _channelNotes[..channels],
                MemoryNotes: Copy(_memoryNotes),
                Independents: Copy(_independents),
                MemorySequence: sequence,
                MemoryIndependents: Copy(_memoryIndependents),
                Bpm: _bpm,
                RateOn: _rateOn,
                Solo: SoloNow(),
                ChannelClaims: _channelClaims[..channels],
                MemoryClaims: Copy(_memoryClaims))
            {
                Universes = _universes,
                ProjectNumber = _projectNumber,
                EffectIndependents = Copy(_effectIndependents),
                SoundIndependents = Copy(_soundIndependents),
                Effects = EffectPlaybacksNow(Now),
                Sounds = SoundPlaybacksNow(),
                SoundDecibels = _soundDecibels,
                SoundMute = _soundMute,
                PulseOn = _pulseOn,
                PulseLevel = _pulseLevel,
                PulseInput = _pulseInput,
                LiveEffects = LiveEffectsNow(),
                GivenPresets = GivenPresetsNow(),
            };
        }
    }

    /// <summary>
    /// Copies the looks of all memories that hold one, for the UI: it shows what a memory
    /// holds, and which channels a memory fader raises.
    /// </summary>
    /// <param name="only">The memories asked for; null for every one.</param>
    /// <returns>For each stored memory, by its number (1-512): a level for every channel, channel 1 at index 0.</returns>
    public Dictionary<int, int[]> GetMemoryLooks(IReadOnlyCollection<int>? only = null)
    {
        lock (_lock)
        {
            var looks = new Dictionary<int, int[]>();
            for (int index = 0; index < MemoryCount; index++)
            {
                if (_memories[index] is { } look && (only is null || only.Contains(index + 1)))
                    looks[index + 1] = Array.ConvertAll(look[..Channels], level => (int)level);
            }

            return looks;
        }
    }

    /// <summary>
    /// Computes the levels the box has to send at this moment. For every channel that gives
    /// light the highest wins: its own fader, or a memory that holds the channel, scaled by that
    /// memory's fader. While the stack goes from one step to the next, the faders of the two
    /// steps give their light through its crossfade instead (Desk.Stack.cs), which is the highest
    /// of the rest too. A memory with a sequence gives what its sequence gives right now. A solo
    /// changes that (see Desk.Solo.cs): with keys held with SOLO UP only their faders count, at
    /// full; with keys held with SOLO DOWN their faders give nothing. The running effects work on
    /// that light (Desk.Effects.cs). Then each light is held to its limit, the master scales the
    /// result, and blackout makes it dark. The attributes of the lights (a pan, a tilt) come from
    /// the fader that took them last, untouched by all of that, see Desk.Attributes.cs; a movement
    /// effect moves a head from there. A pan or a tilt with limits of its light stays between them
    /// (<see cref="StageLight.PanLow"/>). Then a head's turns and the curves of the channels, what
    /// other consoles send (the inputs, highest wins, their light through the master and Black out
    /// too), and last of all the parked channels.
    /// </summary>
    /// <returns>A level for every channel of the project's universes; channel 1 is at index 0.</returns>
    public byte[] GetOutput()
    {
        lock (_lock)
        {
            double now = Now;
            HashSet<AxisHome>? resting = _inputLevels.Count > 0 ? [] : null;
            byte[] output = OwnOutput(now, resting);

            // a head's pan and tilt as its own channels take them (turned round, swapped), and the curves of the
            // channels: what the desk gives stays the desk's own until here, so movements start from where heads point
            foreach (AxisTurn turn in _roles.AxisTurns)
                turn.Apply(output);
            foreach (CurveRule curve in _roles.Curves)
                curve.Apply(output);

            // what other consoles send by Art-Net or sACN (the project's inputs), highest wins, their light through the
            // master and Black out as the desk's own; and last of all a parked channel, which stays at its level
            PutInputs(output, now, resting);
            foreach ((int channel, byte level) in _parked)
            {
                if (channel < output.Length)
                    output[channel] = level;
            }

            return output;
        }
    }

    // Call with the lock held. What the desk itself gives now, in its own terms: the light of the faders, the memories,
    // the stack and the sequences with the effects, the master and Black out, the attributes, the glides, and the
    // limits of pan and tilt; before a head's turns, the curves, the inputs and the parked channels. A glide and a
    // timed preset start from here, so that a turned head or another console's light is no start of the desk's own.
    // "resting", if given, gets the pans and tilts that stand at the home of their light because nothing points them.
    private byte[] OwnOutput(double now, HashSet<AxisHome>? resting = null)
    {
        (HashSet<Fader> up, HashSet<Fader> down) = SoloFaders();
        EffectFrame? effects = EffectFrameAt(now, down);

        // with keys held with SOLO UP only those shine: the effects give no light, but heads still move
        byte[] output = up.Count > 0 ? SoloUpOutput(up, now) : LightGiven(now, down, effects);
        FinishLight(output, now);
        if (_roles.AttributeParts.Length > 0)
            PutAttributes(output, now, down, resting);
        GlideCues(output, now);

        HashSet<int>? moved = resting is null ? null : [];
        effects?.PutAttributes(output, moved);
        resting?.RemoveWhere(home => moved!.Contains(home.Coarse) || _glides.Any(glide => glide.Channels.Contains(home.Coarse)));
        GlideBack(output, now, light: false);

        // a light that has only its shutter to go dark by (a scanner, a discharge head): Black out, and the master at
        // zero, close it; where it points and its wheels stay (the owner's word, 2026-12-22)
        if ((_blackout && BlackoutFactor(now) == 0) || _master == 0)
        {
            foreach (ShutterRule shutter in _roles.Shutters)
            {
                if (shutter.Channel < output.Length)
                    output[shutter.Channel] = shutter.Closed;
            }
        }

        ComeBack(output, now);
        GoOut(output, now);

        // a pan or a tilt held between limits of its light stays there, whatever moved it
        foreach (AxisLimit limit in _roles.AxisLimits)
            limit.Apply(output);

        return output;
    }

    // Call with the lock held. The light the faders and the effects on it give, with the lights that a release hands back
    // in a time on their way, before the limits of the lights, the master and Black out: those work on all of it.
    // "touched", if given, gets the channels the effects gave.
    private byte[] LightGiven(double now, HashSet<Fader> down, EffectFrame? effects, HashSet<int>? touched = null)
    {
        byte[] output = FadersOutput(now, down);
        effects?.PutLight(output, touched);
        GlideBack(output, now, light: true);

        // a channel held with SOLO DOWN is dark, whatever holds it up, an effect too
        foreach (Fader fader in down.Where(fader => fader.Channel))
            output[fader.Number - 1] = 0;

        return output;
    }

    // Call with the lock held. The light the faders give, highest wins: the channel faders, the
    // memories, the stack's crossfade and the sequences; the memories in "down" (held with SOLO
    // DOWN) give nothing.
    private byte[] FadersOutput(double now, HashSet<Fader> down)
    {
        // While the stack crossfades, the faders taking part give their light through the
        // crossfade (Desk.Stack.cs), not each on its own. A key held with SOLO DOWN on one of
        // them stops that: then every fader counts on its own again.
        Crossfade? cross = _crossfade is { } running && !running.Faders.Keys.Any(down.Contains) ? running : null;
        byte[] output = _channels[..Channels];
        bool InIt(Fader fader) => cross is not null && cross.Faders.ContainsKey(fader) && !cross.OnTheirOwn.Contains(fader);
        foreach (Fader fader in cross?.Faders.Keys.Where(fader => fader.Channel && fader.Number - 1 < Channels && InIt(fader)) ?? [])
            output[fader.Number - 1] = 0;

        for (int index = 0; index < MemoryCount; index++)
        {
            // A memory whose fader is down adds nothing, like an empty one.
            var fader = new Fader(true, index + 1);
            if (_memories[index] is { } look && _memoryLevels[index] > 0 && !down.Contains(fader) && !InIt(fader))
            {
                RaiseTo(output, look, _memoryLevels[index]);
            }
        }

        for (int channel = 0; cross is not null && channel < output.Length && channel < cross.From.Length; channel++)
            output[channel] = Math.Max(output[channel], cross.ValueAt(channel));

        AddSequences(output, now, stepsOn: null, leftOut: down);
        return output;
    }

    // Highest takes precedence: a memory can raise a channel, never lower it. As far as the output goes.
    private static void RaiseTo(byte[] output, byte[] look, byte memoryLevel)
    {
        for (int channel = 0; channel < output.Length; channel++)
            output[channel] = Math.Max(output[channel], Scale(look[channel], memoryLevel));
    }

    // level x factor / 255, rounded to the nearest whole number. The box's own master works the same way.
    private static byte Scale(byte level, byte factor)
    {
        return (byte)((level * factor + 127) / 255);
    }

    private static T[] Copy<T>(T[] items)
    {
        return (T[])items.Clone();
    }

    private static string[] NoNotes(int count)
    {
        string[] notes = new string[count];
        Array.Fill(notes, "");
        return notes;
    }

    // A look of the project's channels, with room for all there can be.
    private static byte[] Widened(byte[] look)
    {
        byte[] wide = new byte[MaxChannels];
        look.CopyTo(wide, 0);
        return wide;
    }

    // Call with the lock held. Binding a key to what it has already is no change for the project.
    private void Bind(int[] keys, int key, int number)
    {
        RequireUnlocked();
        if (keys[key - 1] == number)
            return;

        keys[key - 1] = number;
        _projectChanges++;
    }

    // Call with the lock held, before anything a project holds is changed. While the stack is
    // live the desk plays a show, and what the show is made of must not change under it.
    private void RequireUnlocked()
    {
        if (_live)
            throw new DeskException("The stack is live, so nothing that is stored can be changed. Switch Stack off first.");
    }

    // A project that is not whole is a fault in this program, not a mistake of the user:
    // the reader of project files always hands over an entry for every memory and fader.
    private static void RequireWhole(ProjectContent project)
    {
        if (project.Universes < 1 || project.Universes > MaxUniverses)
            throw new ArgumentException($"A project has 1 to {MaxUniverses} universes, not {project.Universes}.", nameof(project));

        int channels = project.Universes * UniverseSize;
        if (project.Looks.Length != MemoryCount)
            throw new ArgumentException($"There must be {MemoryCount} looks, one per memory.", nameof(project));
        if (project.Looks.Any(look => look is not null && look.Length != channels))
            throw new ArgumentException($"Every look must have {channels} levels.", nameof(project));
        if (project.ChannelNotes.Length != channels || project.MemoryNotes.Length != MemoryCount)
            throw new ArgumentException("There must be a note, or an empty text, for every fader.", nameof(project));
        if (UseAbove(channels, project.Sequences, project.Stack.Select(step => (step.Cue, step.Step)), project.Stage ?? StagePlan.Empty, project.Independents)
            is { } use)
        {
            throw new ArgumentException($"In a project of {UniversesSaid(project.Universes)}, {use}.", nameof(project));
        }
        if (project.Independents.Length != ChannelIndependentCount)
            throw new ArgumentException($"There must be {ChannelIndependentCount} channel independents.", nameof(project));
        if (project.MemoryIndependents.Length != MemoryIndependentCount)
            throw new ArgumentException($"There must be {MemoryIndependentCount} memory independents.", nameof(project));
        if (project.Sounds.Length != Sound.MaxSounds)
            throw new ArgumentException($"There must be {Sound.MaxSounds} entries for sounds, one per number.", nameof(project));
        if (project.Effects.Length != Effect.MaxEffects)
            throw new ArgumentException($"There must be {Effect.MaxEffects} entries for effects, one per number.", nameof(project));
        if (project.EffectIndependents.Length != EffectIndependentCount)
            throw new ArgumentException($"There must be {EffectIndependentCount} effect independents.", nameof(project));
        if (project.SoundIndependents.Length != SoundIndependentCount)
            throw new ArgumentException($"There must be {SoundIndependentCount} sound independents.", nameof(project));
        if (project.Sequences.Length != MemoryCount)
            throw new ArgumentException($"There must be {MemoryCount} entries for sequences, one per memory.", nameof(project));
        for (int index = 0; index < MemoryCount; index++)
        {
            if (project.Looks[index] is not null && project.Sequences[index] is not null)
                throw new ArgumentException($"Memory {index + 1} cannot hold a look and a sequence.", nameof(project));
        }
    }

    // Against the channels of the project's universes; read without the lock, as an int is read whole.
    private void RequireChannel(int channel)
    {
        RequireRange("channel", channel, 1, Volatile.Read(ref _universes) * UniverseSize);
    }

    private static void RequireMemory(int memory)
    {
        RequireRange("memory", memory, 1, MemoryCount);
    }

    private static void RequireLevel(int level)
    {
        RequireRange("level", level, 0, MaxLevel);
    }

    // These numbers come straight from the UI, and the message goes back there as it is. So the
    // exception gets no parameter name: .NET would append "(Parameter 'channel')" to the message.
    private static void RequireRange(string what, int value, int min, int max)
    {
        if (value < min || value > max)
        {
            throw new ArgumentOutOfRangeException(
                paramName: null, message: $"The {what} must be from {min} to {max}, not {value}.");
        }
    }
}
