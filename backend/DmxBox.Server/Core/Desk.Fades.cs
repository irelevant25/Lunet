namespace DmxBox.Server.Core;

/// <summary>
/// Channel faders on their way to a level in a time of their own: a preset of the console that colors lights or
/// points heads in its time (<see cref="ConsolePreset.Time"/>). They move at an even pace, as a hand that takes
/// that long would; a pan or a tilt with its fine channel as one value of 16 bits, so that the head goes its way
/// smoothly; a wheel, a shutter and the like jump at once, as on a lighting console (<see cref="PlanRoles.Jumps"/>).
/// A channel moved by hand, by the stack or by another fade leaves the fade it was in, and Clear ends them all.
/// </summary>
internal sealed partial class Desk
{
    /// <summary>The longest a fade of channels takes, in seconds.</summary>
    public const double MaxFadeSeconds = 60;

    // The fades, by the index of their channel (of a pan or a tilt with a fine channel, the coarse one).
    private readonly Dictionary<int, ChannelFade> _fades = [];

    /// <summary>
    /// Moves channel faders to these levels in a time. Each takes its channel (latest takes precedence), as a
    /// fader moved by hand does; 0 seconds, and a channel that jumps, moves at once.
    /// </summary>
    /// <param name="channels">The channels, from 1.</param>
    /// <param name="levels">The level of each, 0 to 255.</param>
    /// <param name="seconds">How long the way takes, 0 to <see cref="MaxFadeSeconds"/>.</param>
    /// <exception cref="DeskException">A channel, a level or the time is out of range.</exception>
    public void FadeChannels(int[] channels, int[] levels, double seconds)
    {
        RequireFade(channels, levels, seconds);
        lock (_lock)
        {
            for (int at = 0; at < channels.Length; at++)
            {
                LetGoOfPresets(channels[at] - 1, levels[at]);
                _movedByShow[channels[at] - 1] = false;
            }

            Fade(channels, levels, seconds);
        }
    }

    // A fade with a level for each channel, all in range, in a time it may take.
    private void RequireFade(int[] channels, int[] levels, double seconds)
    {
        if (channels is null || levels is null || channels.Length != levels.Length)
            throw new DeskException("Each channel of a fade has a level of its own.");
        if (!(seconds >= 0 && seconds <= MaxFadeSeconds))
            throw new DeskException(FormattableString.Invariant($"A fade takes 0 to {MaxFadeSeconds} seconds, not {seconds}."));
        foreach (int channel in channels)
            RequireChannel(channel);
        foreach (int level in levels)
            RequireLevel(level);
    }

    // Call with the lock held, with a fade that RequireFade let through. The faders set off, each from where it is.
    private void Fade(int[] channels, int[] levels, double seconds)
    {
        double now = Now;
        var wanted = new Dictionary<int, int>();
        for (int index = 0; index < channels.Length; index++)
            wanted[channels[index] - 1] = levels[index];

        // as the hand: it wins over the stack and over a fade before
        foreach (int index in wanted.Keys)
        {
            _moves.Remove(new Fader(Memory: false, index + 1));
            LeaveCrossfade(new Fader(Memory: false, index + 1));
            LeaveFade(index);
            ClaimChannel(index + 1);
        }

        foreach ((int index, int level) in wanted)
        {
            // a fine channel goes with the one it refines, when that fades too
            if (_roles.CoarseOfFine[index] is int coarse and >= 0 && wanted.ContainsKey(coarse))
                continue;

            int fine = _roles.FineOfCoarse[index];
            bool paired = fine >= 0 && wanted.ContainsKey(fine);
            if (seconds <= 0 || _roles.Jumps[index])
            {
                SetFaded(index, (byte)level);
                if (paired)
                    SetFaded(fine, (byte)wanted[fine]);
                continue;
            }

            _fades[index] = paired
                ? new ChannelFade(now, seconds, (_channels[index] << 8) | _channels[fine], (level << 8) | wanted[fine], fine)
                : new ChannelFade(now, seconds, _channels[index], level, Fine: -1);
        }

        _outputChanges++;
    }

    // Call with the lock held. A channel leaves its fade: a channel of its own, or the fine one of a pan or a tilt.
    private void LeaveFade(int index)
    {
        _fades.Remove(index);
        if (_roles.CoarseOfFine[index] is int coarse and >= 0 && _fades.TryGetValue(coarse, out ChannelFade? fade) && fade.Fine == index)
            _fades.Remove(coarse);
    }

    // Call with the lock held. Brings the channels of the fades to where they belong at "now", for the UIs too; a
    // fade at its end is over. True while one runs.
    private bool AdvanceFades(double now)
    {
        if (_fades.Count == 0)
            return false;

        foreach ((int index, ChannelFade fade) in _fades.ToArray())
        {
            double done = Math.Clamp((now - fade.Start) / fade.Seconds, 0, 1);
            int value = (int)Math.Round(fade.From + ((fade.To - fade.From) * done));
            if (fade.Fine >= 0)
            {
                SetFaded(index, (byte)(value >> 8));
                SetFaded(fade.Fine, (byte)(value & 0xff));
            }
            else
            {
                SetFaded(index, (byte)value);
            }

            if (done >= 1)
                _fades.Remove(index);
        }

        return true;
    }

    // Call with the lock held. A channel fader at a level a fade gives it: the UIs hear of it on the next round.
    private void SetFaded(int index, byte level)
    {
        if (_channels[index] == level)
            return;

        _channels[index] = level;
        NoteMoved(new FaderMoved(Memory: false, index + 1, level));
    }

    // A fade of a channel, or of a pan or tilt with its fine channel as one value of 16 bits.
    private sealed record ChannelFade(double Start, double Seconds, int From, int To, int Fine);
}
