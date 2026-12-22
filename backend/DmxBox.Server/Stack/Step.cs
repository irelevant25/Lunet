namespace DmxBox.Server.Stack;

/// <summary>
/// One step of a sequence or of the stack: a channel, a memory, a fixture or a group of fixtures
/// of the stage plan, an effect or a sound, the value it is brought to, and three times in seconds.
/// A step can also release another step of the same stack or sequence, see <see cref="Release"/>.
/// </summary>
/// <param name="Target">What the step stands for: "channel", "memory", "fixture", "group", "effect", "sound" or "release".</param>
/// <param name="Number">
/// The channel (1-512) or the memory (1-128); for a fixture or a group its number in the stage
/// plan (<see cref="StageLight.Id"/>, <see cref="LightGroup.Id"/>), 0 for one that is gone; for an
/// effect or a sound its number (1-64); for a release the step it takes down, 0 for none: in the stack that
/// step's name (<see cref="StackStep.Id"/>), in a sequence its number in the list, from 1.
/// </param>
/// <param name="Value">The level the step brings it to, 0-255; for a fixture or a group the intensity of its lights.</param>
/// <param name="Up">Seconds for the way from zero to the value.</param>
/// <param name="Wait">
/// Seconds the step stays once it is up. In a sequence 0 means "go on at once"; in the stack
/// 0 means "stay until Play".
/// </param>
/// <param name="Down">Seconds for the way back to zero, when the next step takes over.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record Step(string Target, int Number, int Value, double Up, double Wait, double Down)
{
    /// <summary>The <see cref="Target"/> of a step that stands for a channel.</summary>
    public const string Channel = "channel";

    /// <summary>The <see cref="Target"/> of a step that stands for a memory.</summary>
    public const string Memory = "memory";

    /// <summary>The <see cref="Target"/> of a step that stands for a fixture: a light of the stage plan.</summary>
    public const string Fixture = "fixture";

    /// <summary>The <see cref="Target"/> of a step that stands for a group of fixtures of the stage plan.</summary>
    public const string Group = "group";

    /// <summary>
    /// The <see cref="Target"/> of a step that takes the light of another step of the same stack or
    /// sequence down, in its own down time, and leaves everything else as it is. <see cref="Number"/>
    /// names that step; the value and the up time are not used.
    /// </summary>
    public const string Release = "release";

    /// <summary>
    /// The <see cref="Target"/> of a step that plays an effect. In the stack it brings the effect's
    /// fader to its value in its up time, which starts the effect, and back to zero in its down time
    /// when the stack leaves it, which stops it. In a sequence it plays the effect as strongly as the
    /// step is up, and leaves the fader alone (Desk.Effects.cs). <see cref="Number"/> names the effect.
    /// </summary>
    public const string EffectTarget = "effect";

    /// <summary>
    /// The <see cref="Target"/> of a step that plays a sound. In the stack it brings the sound's
    /// fader to its value in its up time, which starts the sound, and back to zero in its down time
    /// when the stack leaves it, which stops it. In a sequence it plays the sound as loud as the step
    /// is up, and leaves the fader alone (Desk.Sounds.cs). <see cref="Number"/> names the sound.
    /// </summary>
    public const string SoundTarget = "sound";

    /// <summary>The longest any of the three times can be.</summary>
    public const double MaxSeconds = 999.9;

    /// <summary>
    /// For a step of a fixture or a group: the color its lights shine in, like "#ff2000"; null
    /// for white. See <see cref="FixtureLooks"/>. A step of a channel or a memory has none, and
    /// the UIs get no such field for it.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Color { get; init; }

    /// <summary>
    /// Only for a step of a sequence: its number, like "2.1", by the rules of the numbers of the stack's cues
    /// (<see cref="CueNumbers"/>): a new step at the end gets the next whole number, one put after another gets that
    /// one's number with the digit after the dot one higher. The steps stand in the order of their numbers. The
    /// stack keeps the numbers of its cues itself (<see cref="StackStep.Cue"/>). Null for a step from a page or a
    /// file of before: its place numbers it (the third: 3.0). The UIs get the field only when it is set.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Cue { get; init; }

    /// <summary>
    /// True for a step that comes up on top of what is on and takes nothing down. A step without
    /// it takes down every step that is on (in the stack: unless it uses the same fader itself).
    /// False for a release; the UIs get the field only when it is true.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Add { get; init; }

    /// <summary>
    /// Only for a step of a sound: true for one that plays on through the steps after it, with Add
    /// or without, until the sound ends by itself (a sound in a loop never does) or a release names
    /// the step. Switching the stack off, Clear, and the fader of its sequence's memory at zero stop
    /// it too. False for every other step; the UIs get the field only when it is true.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Continue { get; init; }

    /// <summary>
    /// True for a step that is skipped: the stack and the sequence pass over it as if it were not
    /// there, and it stays in the list. It can be switched while the stack is live, as a way out when
    /// something goes wrong; the step that is on just then cannot. The UIs get the field only when it is true.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Disabled { get; init; }

    /// <summary>
    /// Only for a cue of the stack or a step of a sequence that plays a sound: true for one whose sound plays
    /// unheard. It runs as ever (its fader, its moments, its end), but nothing of it goes out, for a rehearsal
    /// of the light without it, or a show where the sound is not wanted and its timing is. A cue of the stack
    /// can be switched while the stack is live too. The UIs get the field only when it is true.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool Muted { get; init; }

    /// <summary>
    /// Only for a cue of the stack: the moment of a sound it comes at. While the stack is live and
    /// on the cue before it, the stack goes to it when that sound plays and reaches the moment, as
    /// GO would (GO still takes it there earlier); a jump in the sound takes the stack to the cue of
    /// the moment it jumped to (Desk.FollowSoundTimes). Null for a cue that waits for GO or for the
    /// wait of the cue before it; a step of a sequence has none. The UIs get the field only when set.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public SoundTime? At { get; init; }

    /// <summary>
    /// Only for a cue of the stack that gives light or releases a step: seconds for where its lights point (a pan, a
    /// tilt and their fine channels, in 16 bits) to glide from where they point at GO to where the cue has them, under
    /// the effects that move them. Null for a cue whose heads jump there at GO, as every other attribute does; a step of
    /// a sequence has none. The UIs get the field only when it is set.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public double? Move { get; init; }

    /// <summary>
    /// Only for a cue of the stack: a text of its own, what the one who calls the show calls it on ("on Good night",
    /// "when the door closes"), in one line of at most <see cref="MaxTextLength"/> characters. The stack shows it in
    /// place of the note of what the cue plays, and the cue sheet writes it under Called on. It can be changed while
    /// the stack is live too (<see cref="Desk.SetStackStepText"/>), as it changes nothing that plays. Null for none; a
    /// step of a sequence has none. The UIs get the field only when it is set.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string? Text { get; init; }

    /// <summary>The most characters the text of a cue can have.</summary>
    public const int MaxTextLength = 200;

    /// <summary>
    /// Only for a cue of the stack: true for one that goes with the cue before it, on the same GO (light and a sound
    /// together, which needed a wait of 0.1 s or a sequence; the review's V9). It comes on top of what is on, as Add
    /// does; Back goes to before the cue it goes with. It has no moment of a sound of its own. The UIs get the field
    /// only when it is true.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public bool With { get; init; }

    /// <summary>True for a step that stands for a memory.</summary>
    internal bool IsMemory => Target == Memory;

    /// <summary>True for a step that stands for a fixture or a group of fixtures.</summary>
    internal bool IsLights => Target is Fixture or Group;

    /// <summary>True for a step that releases another one.</summary>
    internal bool IsRelease => Target == Release;

    /// <summary>True for a step that plays an effect.</summary>
    internal bool IsEffect => Target == EffectTarget;

    /// <summary>True for a step that plays a sound.</summary>
    internal bool IsSound => Target == SoundTarget;

    /// <summary>True for a step that gives light: a channel, a memory, a fixture or a group.</summary>
    internal bool GivesLight => !IsRelease && !IsEffect && !IsSound;

    /// <summary>
    /// Checks a step that came from a UI or a file, and rounds its times to tenths of a second.
    /// </summary>
    /// <returns>The step as the desk keeps it.</returns>
    /// <exception cref="DeskException">Something about the step is out of range. The message says what.</exception>
    internal Step Checked()
    {
        if (Target is not (Channel or Memory or Fixture or Group or Release or EffectTarget or SoundTarget))
            throw new DeskException($"A step stands for a channel, a memory, a fixture, a group, an effect or a sound, not for \"{Target}\".");

        if (IsEffect)
        {
            if (Number < 1 || Number > Effect.MaxEffects)
                throw new DeskException($"The effect of a step must be from 1 to {Effect.MaxEffects}, not {Number}.");
        }
        else if (IsSound)
        {
            if (Number < 1 || Number > Sound.MaxSounds)
                throw new DeskException($"The sound of a step must be from 1 to {Sound.MaxSounds}, not {Number}.");
        }
        else if (IsLights)
        {
            if (Number < 0)
                throw new DeskException($"The {Target} of a step must be one of the stage plan, not {Number}.");
        }
        else if (IsRelease)
        {
            // which steps there are, the stack or the sequence checks
            if (Number < 0)
                throw new DeskException($"A release names another step, not {Number}.");
        }
        else
        {
            // A channel against all there can be; the desk checks it against the project's universes.
            int highest = IsMemory ? Desk.MemoryCount : Desk.MaxChannels;
            if (Number < 1 || Number > highest)
                throw new DeskException($"The {Target} of a step must be from 1 to {highest}, not {Number}.");
        }

        if (Value < 0 || Value > Desk.MaxLevel)
            throw new DeskException($"The value of a step must be from 0 to {Desk.MaxLevel}, not {Value}.");

        string? color = IsLights && !string.IsNullOrEmpty(Color) ? Color.ToLowerInvariant() : null;
        if (color is not null && !PlanText.IsColor(color))
            throw new DeskException($"\"{Color}\" is no color like #ff2000.");

        // A release takes down and adds nothing: it never counts as a step that adds. Only a sound
        // plays on, and only a sound is muted: Continue and Muted are kept for its steps alone.
        return this with
        {
            Up = Seconds(Up, "up"), Wait = Seconds(Wait, "wait"), Down = Seconds(Down, "down"), Color = color, Add = Add && !IsRelease,
            Continue = Continue && IsSound, Muted = Muted && IsSound, At = With ? null : At?.Checked(), Move = MoveSeconds(),
            Text = CheckedText(Text),
        };
    }

    /// <summary>
    /// The text of a cue as the desk keeps it: in one line (breaks and tabs become spaces), without spaces around it;
    /// null for an empty one.
    /// </summary>
    /// <param name="text">The text as it came.</param>
    /// <returns>The text kept; null for none.</returns>
    /// <exception cref="DeskException">It is longer than <see cref="MaxTextLength"/>.</exception>
    internal static string? CheckedText(string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
            return null;

        string line = string.Join(' ', text.Split(['\r', '\n', '\t'], StringSplitOptions.RemoveEmptyEntries)).Trim();
        if (line.Length > MaxTextLength)
            throw new DeskException($"The text of a cue can have at most {MaxTextLength} characters, not {line.Length}.");

        return line.Length == 0 ? null : line;
    }

    // A time for pan and tilt of 0 is none: the heads jump. Only a step that gives light, or releases one, points heads.
    private double? MoveSeconds()
    {
        if (Move is not { } move || !(GivesLight || IsRelease))
            return null;

        double seconds = Seconds(move, "pan and tilt");
        return seconds > 0 ? seconds : null;
    }

    private static double Seconds(double time, string which)
    {
        // "Not a number" fails both comparisons, so it is refused as well.
        if (!(time >= 0 && time <= MaxSeconds))
            throw new DeskException(FormattableString.Invariant($"The {which} time of a step must be from 0 to {MaxSeconds} seconds."));

        return Math.Round(time, 1);
    }
}
