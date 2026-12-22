namespace DmxBox;

/// <summary>What a box does when no word comes from the desk for a while (firmware 3.3 and later).</summary>
public enum QuietAction
{
    /// <summary>It keeps the look it has, for ever (as boxes before 3.3 do): a stage stays lit through a restart.</summary>
    Hold = 0,

    /// <summary>It fades every channel to dark in 3 seconds, and lets go of what Art-Net gave.</summary>
    Dark = 1,

    /// <summary>It goes to one of its presets in 3 seconds (dark, should the preset be empty).</summary>
    Preset = 2,
}

/// <summary>
/// A box's settings of its own, stored in it with its presets (firmware 3.3 and later). A word from the desk is any DX
/// message (it sends ten a second) or Art-Net levels; once one comes again, the desk's levels take over.
/// </summary>
/// <param name="Quiet">What it does when the desk is quiet for <paramref name="QuietSeconds"/>.</param>
/// <param name="QuietSeconds">How long, 1 to 3600 seconds.</param>
/// <param name="QuietPreset">The preset slot for <see cref="QuietAction.Preset"/>, 0 to 15.</param>
/// <param name="RdmAtStart">True: it looks for the lights with RDM on its line at power-up (the search slows its DMX
/// frames down while it runs); false: only when asked.</param>
public sealed record BoxSettings(QuietAction Quiet, int QuietSeconds, int QuietPreset, bool RdmAtStart)
{
    /// <summary>The longest quiet time, in seconds.</summary>
    public const int MaxQuietSeconds = 3600;

    /// <summary>What a new box has: it holds the look; 10 seconds; it searches at power-up.</summary>
    public static BoxSettings Usual { get; } = new(QuietAction.Hold, 10, 0, true);

    /// <summary>True when every field is in its range.</summary>
    public bool IsValid => Enum.IsDefined(Quiet) && QuietSeconds is >= 1 and <= MaxQuietSeconds && QuietPreset is >= 0 and <= 15;
}
