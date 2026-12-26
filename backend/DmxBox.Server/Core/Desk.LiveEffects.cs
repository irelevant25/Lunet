namespace DmxBox.Server.Core;

/// <summary>An effect given live to lights chosen on the console: the effect, and the lights its copy runs on now.</summary>
/// <param name="Effect">The effect, by its number.</param>
/// <param name="Lights">The lights its copy runs on, by their numbers in the patch.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record LiveEffectView(int Effect, int[] Lights);

/// <summary>
/// A preset of a color or a position of the console and the lights it holds now: those it gave their color (or where
/// they point) last, which no hand has changed since, until Release, Clear or a project loaded. Its button is lit for
/// them, as the button of an effect is for the lights its copy runs on.
/// </summary>
/// <param name="Preset">The preset, by its number.</param>
/// <param name="Lights">The lights it holds, by their numbers in the patch, from the lowest.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record GivenPresetView(int Preset, int[] Lights);

/// <summary>
/// Effects given live to lights chosen on the console's Stage (a preset of an effect, see
/// <see cref="ConsolePreset"/>): a copy of the effect runs on those lights, from the moment it was given, coming in
/// and going out in the effect's own fade times, at the effect's speed or on the beat, as if its key had started it;
/// the effect itself, its key and its fader are untouched. A light runs one copy of each kind of effect (a movement, a color, ...): the one
/// given last, so a movement given to some heads takes them from the movement they had. Like the faders
/// it is no part of the project: Clear, a project loaded and the stack going live end them all
/// (<see cref="StopEffects"/>). A color or a position given to lights works the other way round
/// (<see cref="GiveLights"/>): they leave the effects that colored or moved them.
/// </summary>
internal sealed partial class Desk
{
    // The copies running now, in the order they were given.
    private readonly List<LiveRun> _liveRuns = [];

    // How often a copy ended by itself, faded out: the clock tells the pages when it moves on, as no press does.
    private long _liveEnds;

    /// <summary>A number that changes whenever a copy of an effect ends by itself: the clock compares it.</summary>
    public long LiveEffectsVersion => Interlocked.Read(ref _liveEnds);

    /// <summary>The effects given live now, in the order they were given.</summary>
    public LiveEffectView[] LiveEffects
    {
        get
        {
            lock (_lock)
                return LiveEffectsNow();
        }
    }

    /// <summary>
    /// Gives these lights a copy of an effect, live: it runs on them from now on, at full. They leave any copy of
    /// an effect of the same kind they ran.
    /// </summary>
    /// <param name="effect">The effect, by its number.</param>
    /// <param name="lights">The lights, by their numbers in the patch, in the order they were chosen.</param>
    /// <exception cref="DeskException">The effect is empty, or no light is given.</exception>
    public void GiveLiveEffect(int effect, int[] lights)
    {
        RequireEffectNumber(effect);
        int[] chosen = [.. (lights ?? []).Distinct()];
        if (chosen.Length == 0)
            throw new DeskException("Choose lights first, on the Stage of the console.");

        lock (_lock)
        {
            if (_effects[effect - 1] is not { } found)
                throw new DeskException($"Effect {effect} is empty: make it on the Effects view first.");

            double now = Now;
            TakeOut(chosen, [found.Kind]);
            var live = new LiveRun(effect, found.Kind, chosen);
            live.Run.Speed = found.Speed;
            live.Run.Beats = found.Beats;
            live.Run.Size = found.Size;
            live.Run.Spread = found.Spread;
            Start(live.Run, now);
            if (found.FadeIn > 0)
            {
                // in, in its fade-in: heads do not snap to its movement, colors do not pop
                live.Run.Level = 0;
                FadeLive(live.Run, MaxLevel, found.FadeIn, now);
            }
            _liveRuns.Add(live);
            _outputChanges++;
        }
    }

    /// <summary>Ends every copy of an effect given live to these lights.</summary>
    /// <param name="lights">The lights, by their numbers in the patch.</param>
    /// <returns>True when one of them ran a copy.</returns>
    public bool StopLiveEffects(int[] lights)
    {
        lock (_lock)
        {
            // A copy that loses all its lights goes out in its effect's fade-out time, its lights with it; one that keeps
            // some lets these go at once.
            int[] stopped = [.. lights ?? []];
            double now = Now;
            bool changed = false;
            foreach (LiveRun live in _liveRuns.Where(live => live.Lights.All(stopped.Contains)))
            {
                if (_effects[live.Effect - 1] is { FadeOut: > 0 } effect && !(live.Run.Moving && live.Run.MoveTo == 0))
                {
                    FadeLive(live.Run, 0, effect.FadeOut, now);
                    live.Ending = true;
                    changed = true;
                }
            }

            changed |= TakeOut(stopped, kinds: null, notEnding: true);
            if (changed)
                _outputChanges++;

            return changed;
        }
    }

    // Call with the lock held. A copy's level goes to "to" in so many seconds for the whole way, from where it stands.
    private static void FadeLive(EffectRun run, byte to, double seconds, double now)
    {
        double from = LevelAt(run, now);
        run.Moving = true;
        run.MoveFrom = from;
        run.MoveTo = to;
        run.MoveStart = now;
        run.MoveTime = seconds * Math.Abs(to - from) / MaxLevel;
    }

    /// <summary>
    /// Gives these lights a color or a position, live, as a preset of the console does. Latest takes precedence:
    /// they leave the effects that color them (or move them) from now on, the copies given to them as well as the
    /// effects that their keys, the stack or a sequence started, which go on with the other lights; an effect that
    /// starts later works on them again. Then these channel faders go to these levels in that many seconds (see
    /// <see cref="FadeChannels"/>); a head that is given a position in a time sets off from where it points now, an
    /// effect's move and all, so it glides there from where it was seen, and a light given a color in a time from the
    /// color an effect has it in: its own faders, often at zero, took it to dark first.
    /// </summary>
    /// <param name="lights">The lights, by their numbers in the patch.</param>
    /// <param name="part"><see cref="ConsolePreset.ColorKind"/> or <see cref="ConsolePreset.PositionKind"/>.</param>
    /// <param name="channels">The channels of those lights that give it, from 1.</param>
    /// <param name="levels">The level of each, 0 to 255.</param>
    /// <param name="seconds">How long the way takes, 0 to <see cref="MaxFadeSeconds"/>.</param>
    /// <param name="preset">The preset that gives it, by its number, whose button is lit for these lights from now on
    /// (see <see cref="GivenPresets"/>); 0 for none.</param>
    /// <returns>True when the lights left a copy of an effect given to them.</returns>
    /// <exception cref="DeskException">
    /// No light is given; the part is neither; a channel, a level or the time is out of range.
    /// </exception>
    public bool GiveLights(int[] lights, string part, int[] channels, int[] levels, double seconds, int preset = 0)
    {
        int[] chosen = [.. (lights ?? []).Distinct()];
        if (chosen.Length == 0)
            throw new DeskException("Choose lights first, on the Stage of the console.");
        bool position = part == ConsolePreset.PositionKind;
        if (!position && part != ConsolePreset.ColorKind)
            throw new DeskException($"A preset gives lights a color or a position, not \"{part}\".");
        RequireFade(channels, levels, seconds);

        lock (_lock)
        {
            // where the heads point now, the effects' moves and all, in the desk's own terms (before a head's turns and
            // the curves, without another console's light): the faders start there
            byte[]? before = position && seconds > 0 ? OwnOutput(Now) : null;
            Dictionary<int, byte> shown = position || seconds <= 0 ? [] : LightOfEffects(Now);

            // A copy whose every layer gives what the preset gives lets the lights go; a copy of a layered effect keeps
            // them for its other layers (a color preset on a copy with a movement layer: the heads go on moving), and
            // is told below which part they left. Before, it let them go whole, by its first layer.
            string[] parts = position ? [Effect.MovementKind] : [Effect.ColorKind, Effect.PixelKind];
            var left = new List<(LiveRun Copy, int Light)>();
            bool changed = TakeOut(chosen, parts, whole: true, left);
            KeepGifts(chosen, part, channels, levels, left, Math.Max(0, preset));
            foreach (EffectRun run in _runs.Where(run => run.Plays).Concat(_liveRuns.Select(live => live.Run)))
            {
                // the layers of another kind of the effects that keep them leave them too
                if (position)
                    (run.PositionGiven ??= []).UnionWith(chosen);
                else
                    (run.ColorGiven ??= []).UnionWith(chosen);
            }

            if (before is not null)
            {
                foreach (int channel in channels)
                {
                    int index = channel - 1;
                    if (index < before.Length && _roles.Attribute[index] && !_roles.Jumps[index])
                        SetFaded(index, before[index]);
                }
            }

            foreach (int channel in channels)
            {
                if (shown.TryGetValue(channel - 1, out byte level) && !_roles.Attribute[channel - 1])
                    SetFaded(channel - 1, level);
            }

            Fade(channels, levels, seconds);
            return changed;
        }
    }

    // Call with the lock held. The light on the channels that effects, or the way back of a release, give now, before the
    // master and Black out: channel 1 at 0.
    private Dictionary<int, byte> LightOfEffects(double now)
    {
        var channels = new HashSet<int>();
        byte[] light = LightGiven(now, [], EffectFrameAt(now, []), channels);
        channels.UnionWith(_glides.Where(glide => !glide.Cue).SelectMany(glide => glide.Channels));
        return channels.Where(index => index < light.Length).ToDictionary(index => index, index => light[index]);
    }

    // Call with the lock held.
    private LiveEffectView[] LiveEffectsNow() => [.. _liveRuns.Select(live => new LiveEffectView(live.Effect, live.Lights))];

    // Call with the lock held. The lights leave the copies of effects of these kinds (every kind: null), "notEnding" but
    // those on their way out, which go with their lights; a copy left without lights ends. True when one of them ran one.
    private bool TakeOut(int[] lights, string[]? kinds, bool whole = false, List<(LiveRun Copy, int Light)>? left = null, bool notEnding = false)
    {
        bool changed = false;
        foreach (LiveRun live in _liveRuns.Where(live => (kinds is null || kinds.Contains(live.Kind)) && !(notEnding && live.Ending)))
        {
            // whole: only a copy whose every layer is of those kinds
            if (whole && kinds is not null && _effects[live.Effect - 1] is { } effect
                && effect.AllLayers.Any(layer => !kinds.Contains(layer.Kind)))
            {
                continue;
            }

            int[] kept = [.. live.Lights.Except(lights)];
            if (kept.Length != live.Lights.Length)
            {
                left?.AddRange(live.Lights.Except(kept).Select(light => (live, light)));
                live.Lights = kept;
                live.Rigs = null;
                changed = true;
            }
        }

        _liveRuns.RemoveAll(live => live.Lights.Length == 0);
        return changed;
    }

    // A copy of an effect running live on lights of its own: its playback, which starts at once at full.
    private sealed class LiveRun(int effect, string kind, int[] lights)
    {
        public int Effect { get; } = effect;

        public string Kind { get; } = kind;

        public int[] Lights { get; set; } = lights;

        public EffectRun Run { get; } = new() { Running = true, Level = MaxLevel };

        // Going out in its effect's fade-out, all its lights stopped: it ends at zero.
        public bool Ending { get; set; }

        // Its lights as the effect's layers find them; made when first needed, and anew when they change.
        public EffectRig[]? Rigs { get; set; }
    }
}
