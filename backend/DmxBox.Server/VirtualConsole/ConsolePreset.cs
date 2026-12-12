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
/// <param name="Kind"><see cref="ColorKind"/>, <see cref="PositionKind"/>, <see cref="EffectKind"/> or <see cref="StopKind"/>.</param>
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

    /// <summary>The kinds of presets, in the order the console offers them.</summary>
    public static readonly string[] Kinds = [ColorKind, PositionKind, EffectKind, StopKind];

    /// <summary>The most presets a console can have.</summary>
    public const int MaxPresets = 128;

    /// <summary>For a color: the color, as "#ff3b30".</summary>
    public string Color { get; init; } = "";

    /// <summary>For a position: the pan, in per cent of the head's pan from one end (0) to the other (100).</summary>
    public int Pan { get; init; } = 50;

    /// <summary>For a position: the tilt, in per cent of the head's tilt, the same way.</summary>
    public int Tilt { get; init; } = 50;

    /// <summary>For an effect: the effect of the project, by its number, whose copy the lights run.</summary>
    public int Effect { get; init; }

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
            throw new DeskException($"A preset of the console is a color, a position, an effect or a stop; {where} is \"{Kind}\".");

        string color = (Color ?? "").Trim().ToLowerInvariant();
        if (kind == ColorKind ? !ConsolePlan.ColorText().IsMatch(color) : color.Length > 0)
            throw new DeskException($"{Capital(where)} gives a color like #ff3b30, not \"{Color}\".");

        if (Pan < 0 || Pan > 100 || Tilt < 0 || Tilt > 100)
            throw new DeskException($"{Capital(where)} points heads at 0 to 100 per cent of their pan and tilt, not {Pan} and {Tilt}.");

        if (!(Time >= 0 && Time <= Desk.MaxFadeSeconds) || (Time > 0 && kind is not (ColorKind or PositionKind)))
        {
            throw new DeskException(kind is ColorKind or PositionKind
                ? FormattableString.Invariant($"{Capital(where)} takes 0 to {Desk.MaxFadeSeconds} seconds, not {Time}.")
                : $"{Capital(where)} has no time: only a color and a position take one.");
        }

        if (kind == EffectKind ? Effect < 1 || Effect > DmxBox.Server.Effects.Effect.MaxEffects : Effect != 0)
        {
            throw new DeskException(kind == EffectKind
                ? $"{Capital(where)} gives an effect numbered 1 to {DmxBox.Server.Effects.Effect.MaxEffects}, not {Effect}."
                : $"{Capital(where)} gives no effect, so it names none.");
        }

        return this with
        {
            Name = name,
            Kind = kind,
            Color = color,
            Pan = kind == PositionKind ? Pan : 50,
            Tilt = kind == PositionKind ? Tilt : 50,
            Time = Math.Round(Time, 1, MidpointRounding.AwayFromZero),
        };
    }

    private static string Capital(string text) => text.Length == 0 ? text : char.ToUpperInvariant(text[0]) + text[1..];
}
