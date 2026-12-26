namespace DmxBox.Server.Core;

/// <summary>
/// Flashes: a button of the console held down puts what it plays at full, and lets it go back as the finger leaves
/// it. The page moves the faders itself; the desk keeps where each of them goes back, by the page that holds them, so
/// that a page that goes away with a finger down (a tablet out of the Wi-Fi's reach, a closed tab) leaves nothing at
/// full. The keys held for a solo are kept in the same way (Desk.Solo.cs).
/// </summary>
internal sealed partial class Desk
{
    // The flashes held now, the first held first: the page (its connection), its button, and its faders.
    private readonly List<(string Owner, int Button, FlashReturn[] Faders)> _flashes = [];

    /// <summary>A button of a page flashes: where the faders it holds up go back.</summary>
    /// <param name="owner">The page, by the name of its connection.</param>
    /// <param name="button">The button's id. Held already, its faders are the new ones.</param>
    /// <param name="faders">The faders, each with where the flash puts it and where it stood.</param>
    /// <exception cref="DeskException">A kind, a number or a level that no fader has.</exception>
    public void HoldFlash(string owner, int button, FlashReturn[] faders)
    {
        foreach (FlashReturn fader in faders)
            RequireFlash(fader);

        lock (_lock)
        {
            _flashes.RemoveAll(held => held.Owner == owner && held.Button == button);
            _flashes.Add((owner, button, faders));
        }
    }

    /// <summary>The button came up, and its page put the faders back.</summary>
    /// <param name="owner">The page, by the name of its connection.</param>
    /// <param name="button">The button's id.</param>
    public void LetFlashGo(string owner, int button)
    {
        lock (_lock)
        {
            _flashes.RemoveAll(held => held.Owner == owner && held.Button == button);
        }
    }

    /// <summary>Lets go every flash a page held: it went away.</summary>
    /// <param name="owner">The page, by the name of its connection.</param>
    /// <returns>
    /// The faders to put back, those of the last flash first: a second button on the same memory found it at full, and
    /// only the first knows where it stood before.
    /// </returns>
    public FlashReturn[] DropFlashes(string owner)
    {
        lock (_lock)
        {
            FlashReturn[] back = [.. Enumerable.Reverse(_flashes).Where(held => held.Owner == owner).SelectMany(held => held.Faders)];
            _flashes.RemoveAll(held => held.Owner == owner);
            return back;
        }
    }

    /// <summary>True while a fader stands where a flash put it: no other hand, no cue and no Clear moved it since.</summary>
    /// <param name="fader">The fader.</param>
    public bool StillFlashed(FlashReturn fader)
    {
        lock (_lock)
        {
            double? stands = fader.Kind switch
            {
                FlashReturn.Channel => fader.Number <= Channels ? _channels[fader.Number - 1] : null,
                FlashReturn.Memory => _memoryLevels[fader.Number - 1],
                FlashReturn.Effect => _effects[fader.Number - 1] is null ? null : _runs[fader.Number - 1].Level * 100.0 / MaxLevel,
                _ => _sounds[fader.Number - 1] is null ? null : _soundRuns[fader.Number - 1].Level * 100.0 / MaxLevel,
            };
            return stands is double level && Math.Abs(level - fader.Held) < 0.5;
        }
    }

    // A flash is told by a page, any device in the network with LAN on among them: its faders must exist.
    private static void RequireFlash(FlashReturn fader)
    {
        int last = fader.Kind switch
        {
            FlashReturn.Channel => MaxChannels,
            FlashReturn.Memory => MemoryCount,
            FlashReturn.Effect => Effect.MaxEffects,
            FlashReturn.Sound => Sound.MaxSounds,
            _ => throw new DeskException($"A flash is for a channel, a memory, an effect or a sound, not \"{fader.Kind}\"."),
        };
        if (fader.Number < 1 || fader.Number > last)
            throw new DeskException($"A flash has no {fader.Kind} {fader.Number}.");

        double top = fader.Kind is FlashReturn.Channel or FlashReturn.Memory ? MaxLevel : 100;
        if (!(fader.Held >= 0 && fader.Held <= top && fader.Before >= 0 && fader.Before <= top))
            throw new DeskException($"A flash of {fader.Kind} {fader.Number} has a level that no fader has.");
    }
}

/// <summary>A fader that a flash holds up, and where it goes back.</summary>
/// <param name="Kind">"channel", "memory", "effect" or "sound".</param>
/// <param name="Number">Its number.</param>
/// <param name="Held">Where the flash puts it: 0-255 for a channel or a memory, per cent for an effect or a sound.</param>
/// <param name="Before">Where it stood, and goes back to.</param>
/// <remarks>Public only because the hub's calls are.</remarks>
public sealed record FlashReturn(string Kind, int Number, double Held, double Before)
{
    /// <summary>The fader of a channel.</summary>
    public const string Channel = "channel";

    /// <summary>The fader of a memory.</summary>
    public const string Memory = "memory";

    /// <summary>The level of an effect.</summary>
    public const string Effect = "effect";

    /// <summary>The level of a sound.</summary>
    public const string Sound = "sound";
}
