namespace DmxBox.Server.VirtualConsole;

/// <summary>
/// A preset of the console: a color, a position or an effect made ready for no lights in particular. A
/// button of the console gives it to the lights chosen on the console's Stage, live: a color and a
/// position as their faders would (the page moves them), an effect as a copy of it that runs on them
/// (<see cref="Desk.GiveLiveEffect"/>); a stop ends the effects given to them. Nothing of the project
/// changes when it is given.
/// </summary>
/// <param name="Number">Its number, 1 to <see cref="MaxPresets"/>, unique in the console: a button names it by it.</param>
/// <param name="Name">Its name, as its buttons show it; empty for one made from what it gives ("Red", "Effect 3").</param>
/// <param name="Kind"><see cref="ColorKind"/>, <see cref="PositionKind"/>, <see cref="EffectKind"/>, <see cref="StopKind"/> or <see cref="ReleaseKind"/>.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record ConsolePreset(int Number, string Name, string Kind)
{
    /// <summary>A color: the lights mix it, or take the nearest of their wheel.</summary>
    public const string ColorKind = "color";

    /// <summary>A position: the moving heads point there.</summary>
    public const string PositionKind = "position";

    /// <summary>An effect of the project (a movement, a chase of colors ...): a copy of it runs on the lights.</summary>
    public const string EffectKind = "effect";

    /// <summary>The effects given to the lights stop.</summary>
    public const string StopKind = "stop";

    /// <summary>
    /// The lights go back to the effects that ran on them: what color and position presets gave them is taken away
    /// (see <see cref="Desk.ReleaseLights"/>), in its time.
    /// </summary>
    public const string ReleaseKind = "release";

    /// <summary>The kinds of presets, in the order the console offers them.</summary>
    public static readonly string[] Kinds = [ColorKind, PositionKind, EffectKind, StopKind, ReleaseKind];

    /// <summary>The most presets a console can have.</summary>
    public const int MaxPresets = 128;

    /// <summary>The most heads a position preset keeps a place for.</summary>
    public const int MaxHeads = 512;

    /// <summary>For a color: the color, as "#ff3b30".</summary>
    public string Color { get; init; } = "";

    /// <summary>For a position: the pan, in per cent of the head's pan from one end (0) to the other (100).</summary>
    public int Pan { get; init; } = 50;

    /// <summary>For a position: the tilt, in per cent of the head's tilt, the same way.</summary>
    public int Tilt { get; init; } = 50;

    /// <summary>For an effect: the effect of the project, by its number, whose copy the lights run.</summary>
    public int Effect { get; init; }

    /// <summary>
    /// For a position: a place of its own for each head it was stored from (Store on the console: where the chosen heads
    /// point then), in 16 bits, so that heads hung at different places all meet one spot; a head not among them takes
    /// <see cref="Pan"/> and <see cref="Tilt"/>. Empty for one pair for all heads.
    /// </summary>
    public PresetHead[] Heads { get; init; } = [];

    /// <summary>
    /// For a color and a position: how long the lights take to get there, in seconds, 0 (at once) to 60, to a tenth
    /// of a second (see <see cref="Desk.FadeChannels"/>). A wheel and a shutter jump all the same.
    /// </summary>
    public double Time { get; init; }

    /// <param name="where">Where it is, for the messages: "preset 3 of the console".</param>
    internal ConsolePreset Checked(string where)
    {
        if (Number < 1 || Number > MaxPresets)
            throw new DeskException($"The presets of the console are numbered 1 to {MaxPresets}, not {Number}.");

        string name = (Name ?? "").Trim();
        if (name.Length > ConsoleControl.MaxLabelLength)
            throw new DeskException($"The name of {where} has {name.Length} characters; it can have {ConsoleControl.MaxLabelLength}.");

        string kind = (Kind ?? "").Trim().ToLowerInvariant();
        if (!Kinds.Contains(kind))
            throw new DeskException($"A preset of the console is a color, a position, an effect, a stop or a release; {where} is \"{Kind}\".");

        string color = (Color ?? "").Trim().ToLowerInvariant();
        if (kind == ColorKind ? !ConsolePlan.ColorText().IsMatch(color) : color.Length > 0)
            throw new DeskException($"{Capital(where)} gives a color like #ff3b30, not \"{Color}\".");

        if (Pan < 0 || Pan > 100 || Tilt < 0 || Tilt > 100)
            throw new DeskException($"{Capital(where)} points heads at 0 to 100 per cent of their pan and tilt, not {Pan} and {Tilt}.");

        if (!(Time >= 0 && Time <= Desk.MaxFadeSeconds) || (Time > 0 && kind is not (ColorKind or PositionKind or ReleaseKind)))
        {
            throw new DeskException(kind is ColorKind or PositionKind or ReleaseKind
                ? FormattableString.Invariant($"{Capital(where)} takes 0 to {Desk.MaxFadeSeconds} seconds, not {Time}.")
                : $"{Capital(where)} has no time: only a color, a position and a release take one.");
        }

        if (kind == EffectKind ? Effect < 1 || Effect > DmxBox.Server.Effects.Effect.MaxEffects : Effect != 0)
        {
            throw new DeskException(kind == EffectKind
                ? $"{Capital(where)} gives an effect numbered 1 to {DmxBox.Server.Effects.Effect.MaxEffects}, not {Effect}."
                : $"{Capital(where)} gives no effect, so it names none.");
        }

        PresetHead[] heads = Heads ?? [];
        if (heads.Length > 0 && kind != PositionKind)
            throw new DeskException($"{Capital(where)} is no position, so it keeps no places of heads.");
        if (heads.Length > MaxHeads)
            throw new DeskException($"{Capital(where)} keeps the places of {heads.Length} heads; it can keep {MaxHeads}.");
        foreach (PresetHead? head in heads)
        {
            if (head is null || head.Light < 0 || head.Pan < 0 || head.Pan > PresetHead.Full || head.Tilt < 0 || head.Tilt > PresetHead.Full)
                throw new DeskException($"{Capital(where)} keeps a place of a head out of its range: pan and tilt are 0 to {PresetHead.Full}.");
        }

        if (heads.Where(head => head.Light > 0).GroupBy(head => head.Light).Any(same => same.Count() > 1))
            throw new DeskException($"{Capital(where)} keeps a place for a head twice.");

        return this with
        {
            Name = name,
            Kind = kind,
            Color = color,
            Pan = kind == PositionKind ? Pan : 50,
            Tilt = kind == PositionKind ? Tilt : 50,
            Heads = heads,
            Time = Math.Round(Time, 1, MidpointRounding.AwayFromZero),
        };
    }

    private static string Capital(string text) => text.Length == 0 ? text : char.ToUpperInvariant(text[0]) + text[1..];
}

/// <summary>The place of one head in a position preset, as it was stored from where the head pointed.</summary>
/// <param name="Light">The head, by its number in the patch; 0 for one the patch no longer has.</param>
/// <param name="Pan">Its pan, 0 to <see cref="Full"/> (16 bits: the coarse channel and its fine one).</param>
/// <param name="Tilt">Its tilt, the same way.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record PresetHead(int Light, int Pan, int Tilt)
{
    /// <summary>The end of a pan or a tilt in 16 bits.</summary>
    public const int Full = 65535;
}
