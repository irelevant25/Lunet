using DmxBox;

namespace DmxBox.Server.Boxes;

/// <summary>Whether the server reaches a box, as its link knows it.</summary>
/// <param name="Connected">True while the box answers.</param>
/// <param name="Host">The address at which the server looks for the box, as in <see cref="BoxPlan.Address"/>.</param>
/// <param name="Firmware">The box's firmware version, for example "1.0"; null while not connected.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record BoxStatus(bool Connected, string Host, string? Firmware)
{
    /// <summary>
    /// How many outputs the box has, each a universe: its channels, as it last said them, divided
    /// by 512. 1 before it ever answered.
    /// </summary>
    public int Outputs { get; init; } = 1;

    /// <summary>Which dmxbox it is, 0 to 4, as it last said; null before it said (firmware before 3.1).</summary>
    public int? Model { get; init; }

    /// <summary>Its settings of its own, as it last said; null for a box without them (firmware before 3.3).</summary>
    public BoxSettingsView? Settings { get; init; }

    /// <summary>Why it does not answer, as the last try said ("no answer from 10.1.3.1:7000"); null while it answers.</summary>
    public string? Failure { get; init; }
}

/// <summary>
/// A box's settings of its own (firmware 3.3 and later, kept in the box with its presets), as the Outputs tab shows and
/// changes them: what it does when the desk is quiet for <paramref name="Seconds"/> (a PC that hangs, Lunet stopped),
/// and whether it looks for the lights with RDM at power-up.
/// </summary>
/// <param name="Quiet">"hold" (the look stays, as ever), "dark" (it fades to dark in 3 s) or "preset".</param>
/// <param name="Seconds">How long the desk is quiet first, 1 to 3600.</param>
/// <param name="Preset">The box's preset for "preset", 1 to 16.</param>
/// <param name="RdmAtStart">True: it searches at power-up (its DMX frames come slower meanwhile).</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record BoxSettingsView(string Quiet, int Seconds, int Preset, bool RdmAtStart)
{
    private static readonly string[] Actions = ["hold", "dark", "preset"];

    /// <summary>As the box says them.</summary>
    public static BoxSettingsView Of(BoxSettings settings) =>
        new(Actions[(int)settings.Quiet], settings.QuietSeconds, settings.QuietPreset + 1, settings.RdmAtStart);

    /// <summary>As the box takes them; null when a field is out of its range.</summary>
    public BoxSettings? ForBox()
    {
        int action = Array.IndexOf(Actions, Quiet);
        var settings = new BoxSettings((QuietAction)Math.Max(0, action), Seconds, Preset - 1, RdmAtStart);
        return action >= 0 && settings.IsValid ? settings : null;
    }
}

/// <summary>A box as the Boxes window shows it.</summary>
/// <param name="Address">Where the box answers, as in <see cref="BoxPlan.Address"/>.</param>
/// <param name="Connected">True while it answers.</param>
/// <param name="Firmware">Its firmware version while it answers; null otherwise.</param>
/// <param name="Outputs">How many outputs it has: as it said, or as the project plans them while it does not answer.</param>
/// <param name="Universes">For each output, output 1 first: the universe it plays now, 1 to 16, or 0 for none.</param>
/// <param name="Kind">
/// "automatic" while the project lists no boxes; "listed" for a box of the project's list;
/// "new" for a box that answers but is not on the project's list, and so plays nothing.
/// </param>
/// <param name="Model">
/// Which dmxbox it is, 0 to 4, as it said, also while it is gone; null if it never said (firmware
/// before 3.1, or a box that has not answered).
/// </param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record BoxView(string Address, bool Connected, string? Firmware, int Outputs, int[] Universes, string Kind, int? Model = null)
{
    /// <summary>Its settings of its own while it answers and has them (firmware 3.3 and later); null otherwise.</summary>
    public BoxSettingsView? Settings { get; init; }

    /// <summary>Why it does not answer, as the last try said; null while it answers or before a try.</summary>
    public string? Failure { get; init; }

    /// <summary>The same as another view in every field, the universes included.</summary>
    public bool SameAs(BoxView other)
    {
        return Address == other.Address && Connected == other.Connected && Firmware == other.Firmware
            && Outputs == other.Outputs && Kind == other.Kind && Model == other.Model && Settings == other.Settings
            && Failure == other.Failure
            && Universes.AsSpan().SequenceEqual(other.Universes);
    }
}
