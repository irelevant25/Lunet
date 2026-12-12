namespace DmxBox.Server.Core;

/// <summary>PULSE now: whether it is on, the level the music must rise above, and what it hears.</summary>
/// <param name="On">True while it is on: the desk hears the music for it.</param>
/// <param name="Level">The level, 0 to 100 per cent of the loudness (-60 dBFS at 0, 0 dBFS at 100).</param>
/// <param name="Input">
/// What it hears, as a Sound to light names it: empty for the PC's default recording device, the name of another
/// input, or "output:" and a name for what the PC plays on an output.
/// </param>
internal sealed record PulseState(bool On, int Level, string Input);

/// <summary>
/// PULSE: a lamp of the pages that flashes whenever the music rises above a level, which its fader sets,
/// with no tempo involved (the rate's tempo is another thing). While it is on, Sound to light hears its
/// input for it (Settings, Sound: the PC's default recording device at first, which the PC keeps in its
/// sound.json) and counts its pulses (<see cref="Sounds.BeatTracker.Pulses"/>). It plays nothing of the
/// desk: it shows the hits of the music, to play on them. Like the rate, it is no part of the project, and
/// the stack being live does not hold it.
/// </summary>
internal sealed partial class Desk
{
    /// <summary>The level of PULSE at first, in per cent.</summary>
    public const int DefaultPulseLevel = 50;

    /// <summary>The highest level of PULSE, in per cent.</summary>
    public const int MaxPulseLevel = 100;

    private bool _pulseOn;
    private int _pulseLevel = DefaultPulseLevel;
    private string _pulseInput = "";

    /// <summary>PULSE now.</summary>
    public PulseState Pulse
    {
        get
        {
            lock (_lock)
                return new PulseState(_pulseOn, _pulseLevel, _pulseInput);
        }
    }

    /// <summary>Switches PULSE on (the desk hears the music for it) or off.</summary>
    /// <param name="on">True for on.</param>
    /// <returns>True if it changed.</returns>
    public bool SetPulse(bool on)
    {
        lock (_lock)
        {
            if (_pulseOn == on)
                return false;

            _pulseOn = on;
            return true;
        }
    }

    /// <summary>What PULSE hears: an input of the PC, or what it plays on an output (as a Sound to light names it).</summary>
    /// <param name="input">Empty for the PC's default recording device; a name; or "output:" and a name.</param>
    /// <returns>True if it changed.</returns>
    /// <exception cref="DeskException">The name is too long.</exception>
    public bool SetPulseInput(string? input)
    {
        string kept = (input ?? "").Trim();
        if (SoundSource.Of(kept).Name is { Length: > ConsoleControl.MaxInputLength } named)
            throw new DeskException($"What PULSE hears has a name of {named.Length} characters; it can have {ConsoleControl.MaxInputLength}.");

        lock (_lock)
        {
            if (_pulseInput == kept)
                return false;

            _pulseInput = kept;
            return true;
        }
    }

    /// <summary>The level the music must rise above for a pulse: the fader of PULSE.</summary>
    /// <param name="level">0 to 100 per cent of the loudness (-60 dBFS at 0, 0 dBFS at 100).</param>
    /// <returns>True if it changed.</returns>
    /// <exception cref="DeskException">The level is not 0 to 100.</exception>
    public bool SetPulseLevel(int level)
    {
        if (level < 0 || level > MaxPulseLevel)
            throw new DeskException($"The level of the pulse goes from 0 to {MaxPulseLevel} per cent.");

        lock (_lock)
        {
            if (_pulseLevel == level)
                return false;

            _pulseLevel = level;
            return true;
        }
    }
}
