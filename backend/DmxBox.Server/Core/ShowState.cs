namespace DmxBox.Server.Core;

/// <summary>
/// The live state of the desk at one moment, for a show to continue after the desk program stopped
/// (see Desk.ShowState.cs and Recovery/ShowRecovery.cs): the levels of every fader, the master, blackout,
/// the rate, the stack with its fades and waits, the sequences (paused or learned too), the effects and the sounds
/// as they run, what the console's presets gave live (copies of effects, colors and positions, fades of faders on
/// their way), the clocks and the lit beat buttons of the console. Nothing a project holds: the project is opened
/// from its file or the autosave. Times are the desk seconds of the program that took it; <see cref="Now"/>
/// is the moment it was taken, and every time is moved on by the gap when it comes back, so that the
/// show goes on from where it stood.
/// </summary>
internal sealed class ShowState
{
    /// <summary>The desk seconds of the moment it was taken.</summary>
    public double Now { get; set; }

    /// <summary>The level of every channel fader of the project's universes, as Base64.</summary>
    public string Channels { get; set; } = "";

    /// <summary>The level of every memory fader, as Base64.</summary>
    public string MemoryLevels { get; set; } = "";

    public int Master { get; set; } = Desk.MaxLevel;

    public bool Blackout { get; set; }

    public double Bpm { get; set; }

    public bool RateOn { get; set; }

    public double SoundDecibels { get; set; }

    public bool SoundMute { get; set; }

    public bool PulseOn { get; set; }

    public int PulseLevel { get; set; } = Desk.DefaultPulseLevel;

    /// <summary>The count of the claims of the attributes, and the channels and memories that hold one (latest takes precedence).</summary>
    public long Claims { get; set; }

    public Dictionary<int, long> ChannelClaims { get; set; } = [];

    // the channel faders a cue or a preset moved last, not the hand (what Update leaves)
    public List<int> MovedByShow { get; set; } = [];

    public Dictionary<int, long> MemoryClaims { get; set; } = [];

    public List<SequenceRunState> Sequences { get; set; } = [];

    public long EffectStarts { get; set; }

    public List<EffectRunState> Effects { get; set; } = [];

    public long SoundStarts { get; set; }

    public List<SoundRunState> Sounds { get; set; } = [];

    public StackRunState Stack { get; set; } = new();

    public List<ClockState> Clocks { get; set; } = [];

    public int[] BeatsLit { get; set; } = [];

    /// <summary>The copies of effects the console's presets started on lights of their own (Desk.LiveEffects.cs).</summary>
    public List<LiveRunState> LiveRuns { get; set; } = [];

    /// <summary>What the console's color and position presets gave the lights, with what stood under it (Desk.Gifts.cs).</summary>
    public List<GiftState> Gifts { get; set; } = [];

    /// <summary>The fades of channel faders on their way: a preset given in a time.</summary>
    public List<ChannelFadeState> Fades { get; set; } = [];

    /// <summary>The sequences paused (Pause of the Sequences view), by memory: where in their time they stand.</summary>
    public Dictionary<int, double> SequencesPaused { get; set; } = [];

    /// <summary>Where Next or Back took a sequence to a step at once, by memory, in its time: what went down then stays gone.</summary>
    public Dictionary<int, double> SequenceCuts { get; set; } = [];

    /// <summary>The sequence being learned (Learn of the Sequences view); null while none is.</summary>
    public SequenceLearnState? SequenceLearn { get; set; }
}

/// <summary>A sequence that runs: its memory, when it started (desk seconds), its seed, and the step of a sound it saw last.</summary>
internal sealed record SequenceRunState(int Memory, double Start, int Seed, long SeenRound, int SeenStep);

/// <summary>
/// An effect as it plays: its fader and the move of it, its live values and where its cycle stands; its live
/// beats when it runs on the beat (missing from an older state: at its speed).
/// </summary>
internal sealed record EffectRunState(
    int Number,
    bool Running,
    byte Level,
    bool Moving,
    double MoveFrom,
    byte MoveTo,
    double MoveStart,
    double MoveTime,
    double Speed,
    int Size,
    int Spread,
    double PhaseBase,
    double PhaseAt,
    long Claim,
    double? Beats = null)
{
    /// <summary>The cycles it had run when it started: its times count from there. Missing from an older state: 0.</summary>
    public double StartPhase { get; init; }

    /// <summary>The lights a position preset took out of it since it started (it moves them no more); null for none.</summary>
    public int[]? PositionGiven { get; init; }

    /// <summary>The lights a color preset took out of it since it started (it colors them no more); null for none.</summary>
    public int[]? ColorGiven { get; init; }
}

/// <summary>A copy of an effect a preset started on lights of its own: the effect, its kind, its lights, whether it goes out, and how it plays.</summary>
internal sealed record LiveRunState(int Effect, string Kind, int[] Lights, bool Ending, EffectRunState Run);

/// <summary>
/// What a preset gave a part ("color", "position") of a light: its channels, each with what stood under it, the stamp of
/// the fader that held it then and what the preset gave it; and the copies of effects the light left for it, by their
/// places in <see cref="ShowState.LiveRuns"/> (-1 for one that had ended); and the preset whose button it lights (0 for
/// none, as in a file from before 2026-12-23).
/// </summary>
internal sealed record GiftState(int Light, string Part, List<GiftChannelState> Channels, int[] Left, int Preset = 0);

/// <summary>A channel (from 1) under a preset's gift: the level under it, the stamp of the fader that held it, what the preset gave.</summary>
internal sealed record GiftChannelState(int Channel, int Under, long Claim, int? Given, bool ByShow = false);

/// <summary>A fade of a channel fader on its way: the channel (from 1), from when (desk seconds), how long, from where to where, and its fine channel (from 0, -1 for none).</summary>
internal sealed record ChannelFadeState(int Channel, double Start, double Seconds, int From, int To, int Fine);

/// <summary>
/// A sequence being learned: its memory, the step that stands (from 0), when that started and where it is held, in the
/// time of the sequence; null where it is held nowhere yet (Learn waits for its first GO). A number without end has no
/// place in JSON: written so, it stopped the show from being kept at all in that moment.
/// </summary>
internal sealed record SequenceLearnState(int Memory, int Step, double StepStart, double? HoldAt);

/// <summary>
/// A sound as it plays: its fader and the move of it, whether it plays and where in its file, and whether
/// Pause of the stack or of the Sounds view holds it (the latter missing from an older state: false).
/// </summary>
internal sealed record SoundRunState(
    int Number,
    byte Level,
    bool Moving,
    double MoveFrom,
    byte MoveTo,
    double MoveStart,
    double MoveTime,
    bool Voice,
    bool Ended,
    double Position,
    long StartOrder,
    bool EndFading,
    bool Paused,
    bool Unheard,
    bool HandPaused = false);

/// <summary>A fader the stack holds or moves: "channel", "memory", "effect" or "sound", and its number.</summary>
internal sealed record FaderState(string Kind, int Number);

/// <summary>A move of a fader by the stack: from when (desk seconds), how long, from where to where.</summary>
internal sealed record MoveState(FaderState Fader, double Start, double Seconds, int From, int To);

/// <summary>
/// A crossfade of the stack as it runs: its faders, its looks at the start and the end, Base64; the seconds each channel
/// takes (none in a file of before 2026-12-24: its faders then go on without a crossfade).
/// </summary>
internal sealed record CrossfadeState(
    double Start,
    double Elapsed,
    List<CrossfadeFaderState> Faders,
    string From,
    string To,
    double[]? Seconds);

/// <summary>A fader that takes part in a crossfade, with the levels it goes from and to, and whether it counts on its own too.</summary>
internal sealed record CrossfadeFaderState(FaderState Fader, byte From, byte To, bool OnItsOwn = false);

/// <summary>
/// The stack as it plays: live or not, the cue that is on and the cues that are on (by their numbers,
/// "22.0"), its phase and when that ends, a pause, and the faders it moves.
/// </summary>
internal sealed class StackRunState
{
    public bool Live { get; set; }

    public string? Current { get; set; }

    public List<string> On { get; set; } = [];

    public string Phase { get; set; } = Desk.Idle;

    public double PhaseEnd { get; set; }

    public bool Paused { get; set; }

    public double PausedAt { get; set; }

    public List<MoveState> Moves { get; set; } = [];

    public CrossfadeState? Crossfade { get; set; }
}

/// <summary>A clock of the console that was started: when it stood at 0 (desk seconds), and how long it had run when paused.</summary>
internal sealed record ClockState(int Id, double Start, double? Paused);
