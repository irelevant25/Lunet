namespace DmxBox.Server.Stack;

/// <summary>A sequence that is being learned, for the UIs.</summary>
/// <param name="Memory">Its memory, 1-128.</param>
/// <param name="Step">Its step that stands until GO, counted from 1.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record SequenceLearnView(int Memory, int Step);

/// <summary>A step of the stack as the UI gets it: a <see cref="Step"/> with its name and its number.</summary>
/// <param name="Id">Names the step for as long as the program runs; its number may change, this does not.</param>
/// <param name="Cue">Its number in the order of the stack, written like "2.1".</param>
/// <param name="Target">What the step stands for: "channel", "memory", "fixture", "group", "effect", "sound" or "release".</param>
/// <param name="Number">
/// The channel (1-512) or the memory (1-128); a fixture or a group by its number in the stage plan;
/// an effect or a sound by its number (1-64); for a release the <see cref="Id"/> of the step it takes down, 0 for none.
/// </param>
/// <param name="Value">The level the step brings its fader to, 0-255.</param>
/// <param name="Up">Seconds the fader takes to the value.</param>
/// <param name="Wait">Seconds after which the stack goes on by itself; 0 means it stays until Play.</param>
/// <param name="Down">Seconds the fader takes back to zero when the stack leaves the step.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record StackStep(int Id, string Cue, string Target, int Number, int Value, double Up, double Wait, double Down)
{
    /// <summary>For a step of a fixture or a group: the color of its lights, see <see cref="Step.Color"/>.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Color { get; init; }

    /// <summary>True for a step that comes up on top of what is on, see <see cref="Step.Add"/>. Sent only when it is true.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Add { get; init; }

    /// <summary>True for a step of a sound that plays on, see <see cref="Step.Continue"/>. Sent only when it is true.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Continue { get; init; }

    /// <summary>True for a step the stack passes over, see <see cref="Step.Disabled"/>. Sent only when it is true.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Disabled { get; init; }

    /// <summary>True for a cue of a sound whose sound plays unheard, see <see cref="Step.Muted"/>. Sent only when it is true.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Muted { get; init; }

    /// <summary>The moment of a sound the cue comes at, see <see cref="Step.At"/>. Sent only when it has one.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public SoundTime? At { get; init; }

    /// <summary>The seconds the cue's heads take to where it points them, see <see cref="Step.Move"/>. Sent only when it has one.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public double? Move { get; init; }

    /// <summary>True for a cue that goes with the cue before, see <see cref="Step.With"/>. Sent only when it is true.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool With { get; init; }

    /// <summary>The cue's own text, what it is called on, see <see cref="Step.Text"/>. Sent only when it has one.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Text { get; init; }
}

/// <summary>The stack as the UI gets it.</summary>
/// <param name="Steps">The steps in the order of their numbers.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record StackState(StackStep[] Steps);

/// <summary>Where the stack stands.</summary>
/// <param name="CurrentId">The step that is on, or on its way up; null if no step is on.</param>
/// <param name="NextId">
/// The step Play goes to: the one behind the current step, and behind the last step the first.
/// Null if the stack has no other step.
/// </param>
/// <param name="State">
/// "idle": no step is on. "fading": the current step is on its way up. "waiting": it is up, and
/// the stack goes on by itself when its wait is over. "holding": it is up, and the stack waits
/// for Play.
/// </param>
/// <param name="Paused">True while Pause holds a fade, a wait or the sounds of the cues that are on.</param>
/// <param name="Remaining">Seconds left of the fade or of the wait; 0 otherwise.</param>
/// <param name="Live">
/// True while the stack is live: it runs, and nothing that is stored can be changed. While it
/// is false no step is on and Play, Pause, Next and Previous are refused.
/// </param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record StackPlayback(int? CurrentId, int? NextId, string State, bool Paused, double Remaining, bool Live)
{
    /// <summary>
    /// The steps that are on, in the order they came: the current one, and with it the steps
    /// it came on top of (<see cref="Step.Add"/>) and the steps of sounds that play on
    /// (<see cref="Step.Continue"/>). Empty while no step is on, and after a release that took the
    /// last one down.
    /// </summary>
    public int[] On { get; init; } = [];

    /// <summary>
    /// True while GO learns the moments of sounds: each GO stores the moment of the sound that
    /// started last and plays into the cue it goes to (<see cref="Step.At"/>), for a rehearsal with
    /// the music. The UIs get the field only when it is true.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Learning { get; init; }
}

/// <summary>
/// While the stack goes from one look to the next, the faders that take part give their light
/// through its crossfade, channel by channel, instead of the higher one winning (Desk.Stack.cs).
/// </summary>
/// <param name="Channels">The channel faders that take part.</param>
/// <param name="Memories">The memory faders that take part.</param>
/// <param name="Levels">
/// What the crossfade gives every channel of the project right now, 0 where it gives nothing. The pages get only the
/// channels lit (<see cref="Lit"/>).
/// </param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record StackCrossfade(
    int[] Channels,
    int[] Memories,
    [property: System.Text.Json.Serialization.JsonIgnore] int[] Levels)
{
    /// <summary>
    /// What the crossfade gives, as the pages get it: only the channels it gives more than 0, as the sequences' levels
    /// go (<see cref="Playback.SequenceLevels"/>); left out while it gives nothing. A level for every channel went to
    /// every page about 30 times a second while a cue faded.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public ChannelLevels? Lit => ChannelLevels.Lit(Levels);
}

/// <summary>The levels of some channels, for the pages: those that something lights.</summary>
/// <param name="Channels">The channels, counted from 1 through the universes.</param>
/// <param name="Levels">The level of each, 1-255.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record ChannelLevels(int[] Channels, int[] Levels)
{
    /// <summary>The channels of <paramref name="levels"/> (one for every channel) above 0; null when none is.</summary>
    /// <param name="levels">A level for every channel, from channel 1 on.</param>
    /// <returns>Those channels and their levels, or null.</returns>
    public static ChannelLevels? Lit(int[] levels)
    {
        var channels = new List<int>();
        var lit = new List<int>();
        for (int index = 0; index < levels.Length; index++)
        {
            if (levels[index] <= 0)
                continue;
            channels.Add(index + 1);
            lit.Add(levels[index]);
        }

        return channels.Count == 0 ? null : new ChannelLevels([.. channels], [.. lit]);
    }
}

/// <summary>
/// The channels of the lights' attributes that memories hold now, for the pages to show what the desk gives them
/// instead of working it out again by a copy of its rules: each channel, its level and the memory that holds it (the
/// latest fader that took its part, a look or a sequence that gives the channel something). An attribute channel not
/// listed goes out at its own fader's level. Before effects, the master and SOLO.
/// </summary>
/// <param name="Channels">The channels, by number from 1, in order.</param>
/// <param name="Levels">The level of each, 0-255.</param>
/// <param name="Memories">The memory that holds each, 1-512.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record HeldAttributes(int[] Channels, int[] Levels, int[] Memories)
{
    /// <summary>True when both hold the same channels at the same levels, held by the same memories.</summary>
    public bool SameAs(HeldAttributes? other) =>
        other is not null && Channels.SequenceEqual(other.Channels) && Levels.SequenceEqual(other.Levels)
        && Memories.SequenceEqual(other.Memories);
}

/// <summary>What changes with time, for the UI: about 30 times a second while something runs.</summary>
/// <param name="Levels">
/// A level for every channel of the project, through its universes: what the running sequences give
/// each channel right now, already scaled by the faders of their memories. 0 where they give nothing.
/// The pages get only the channels lit (<see cref="SequenceLevels"/>).
/// </param>
/// <param name="SequenceSteps">For each memory whose sequence is running: the step it played last, counted from 1.</param>
/// <param name="Stack">Where the stack stands.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record Playback(
    [property: System.Text.Json.Serialization.JsonIgnore] int[] Levels,
    Dictionary<int, int> SequenceSteps,
    StackPlayback Stack)
{
    /// <summary>
    /// What the running sequences give, as the pages get it: only the channels they give more than 0;
    /// left out while they give nothing. All of <see cref="Levels"/> was 16 KB in a project of 16
    /// universes, about 30 times a second to every page, nearly all of it zeros.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public ChannelLevels? SequenceLevels => ChannelLevels.Lit(Levels);

    /// <summary>
    /// For each memory whose sequence is running: the steps that are on, counted from 1, in the
    /// order they came on. Several with steps that add; none after a release took the last one down.
    /// </summary>
    public Dictionary<int, int[]> SequenceOn { get; init; } = [];

    /// <summary>
    /// For each memory whose sequence is running: how far into its round it is, in the seconds of the sequence (its
    /// steps' times): what the timeline of the Sequences view shows. Played once, it stops at the end of the round.
    /// One that is being learned counts from where Learn started its round, on past the step Learn holds.
    /// </summary>
    public Dictionary<int, double> SequenceTimes { get; init; } = [];

    /// <summary>
    /// The sequence that is being learned (Learn on the Sequences view), with its step that stands (0 while Learn waits
    /// for the first GO); left out while none is.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public SequenceLearnView? SequenceLearning { get; init; }

    /// <summary>The memories whose sequences are paused (Pause on the Sequences view); left out while none is.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public int[]? SequencesPaused { get; init; }

    /// <summary>
    /// The channels of attributes (by number from 1) that a running sequence gives now, in a part of a light it holds:
    /// the rest of such a part goes out at the level of its channel's own fader, and the pages show that. Left out
    /// while none does. Without it the pages showed 0 for a gobo, a prism or a zoom a chase held but did not step.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public int[]? SequenceAttributes { get; init; }

    /// <summary>
    /// The attribute channels memories hold now, with what the desk gives them (see <see cref="HeldAttributes"/>); left
    /// out in a rig without attributes, and with <see cref="Partial"/> while they are as they were the round before.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public HeldAttributes? Attributes { get; init; }

    /// <summary>The stack's crossfade while one runs; left out while none does.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public StackCrossfade? Crossfade { get; init; }

    /// <summary>
    /// The playbacks of the effects the project has, and of any other whose fader is up; with <see cref="Partial"/>, only
    /// those that changed.
    /// </summary>
    public EffectPlayback[] Effects { get; init; } = [];

    /// <summary>What the running effects give the channels they touch; left out while none runs.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public EffectLevels? EffectLevels { get; init; }

    /// <summary>
    /// The playbacks of the sounds the project has, and of any other whose fader is up; with <see cref="Partial"/>, only
    /// those that changed.
    /// </summary>
    public SoundPlayback[] Sounds { get; init; } = [];

    /// <summary>
    /// True when <see cref="Effects"/> and <see cref="Sounds"/> hold only the playbacks that changed since the clock's
    /// message before: a UI keeps the others it has. The clock sends them so on all rounds but every 30th
    /// (<see cref="DeskClock"/>): every effect and sound of a project went to every page about 30 times a second, most
    /// of them standing still. Sent only when true.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Partial { get; init; }

    /// <summary>
    /// The timecode from outside while it runs, with its rate: "01:02:03:04 (25)"; null while none comes.
    /// Cues can come at its times (see <see cref="SoundTime.Timecode"/>). Sent only while it runs.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Timecode { get; init; }

    /// <summary>
    /// What goes out of the sound now, while a sound plays: how loud it peaks, and whether its sum went over full
    /// scale in the last second (the CLIP lamp). Null while no sound plays.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public SoundMeter? SoundMeter { get; init; }
}

/// <summary>
/// The playback of a sound as the UIs see it: whether it plays, its fader, where it is. None of it
/// is part of the project, like the positions of the faders.
/// </summary>
/// <param name="Number">The sound, 1 to 512.</param>
/// <param name="Playing">True from its start until it is over or stopped.</param>
/// <param name="Level">Its fader, 0-255: how loud it is, of its own volume.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record SoundPlayback(int Number, bool Playing, int Level)
{
    /// <summary>True while its key moves its fader up or down, in the sound's fade times.</summary>
    public bool Fading { get; init; }

    /// <summary>How strongly the sequences play it, 0-255; 0 while none does.</summary>
    public int Played { get; init; }

    /// <summary>Where it is in its file, in seconds.</summary>
    public double Position { get; init; }

    /// <summary>True when its file could not be found or played.</summary>
    public bool Missing { get; init; }

    /// <summary>True while Pause of the stack holds it where it is, silent, until GO. Sent only when it is true.</summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Paused { get; init; }

    /// <summary>
    /// True while it plays unheard: a muted cue of the stack plays it (<see cref="Step.Muted"/>). Sent only
    /// when it is true.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Muted { get; init; }
}

/// <summary>A fader the stack has moved, to be told to the UIs.</summary>
/// <param name="Memory">True for the fader of a memory, false for a channel fader.</param>
/// <param name="Number">The memory (1-128), the channel (1-512) or the effect (1-64).</param>
/// <param name="Level">The fader's new level, 0-255.</param>
internal readonly record struct FaderMoved(bool Memory, int Number, int Level)
{
    /// <summary>True for the fader of an effect.</summary>
    public bool Effect { get; init; }

    /// <summary>True for the fader of a sound.</summary>
    public bool Sound { get; init; }
}

/// <summary>A step of the stack with its number, as a project holds it.</summary>
/// <param name="Cue">The number of the step.</param>
/// <param name="Step">The step.</param>
internal sealed record ProjectStep(CueNumber Cue, Step Step)
{
    /// <summary>
    /// For a release: the number of the step it takes down, as the names of the steps last only
    /// as long as the program runs; null for none. The <see cref="Step.Number"/> of a release is
    /// not used in a project.
    /// </summary>
    public CueNumber? Releases { get; init; }
}
