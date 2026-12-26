namespace DmxBox.Server.Core;

// The part of the desk that plays effects (see Effect): shapes worked out anew for every frame, on
// lights of the stage plan. An effect is stored in the project; its playback is not: whether it
// runs, its fader, and its live speed, size and spread, like the positions of the faders.
//
// How an effect mixes with the rest of the desk, frame by frame (GetOutput):
//  1. The faders, memories, sequences and the stack give their light as always, highest wins.
//  2. The effects work on that light, light by light, cell by cell:
//     - An intensity effect: highest wins. A light gives the higher of what the rest gives it and
//       what the effect gives it, its fader scaling the wave. A light's intensity is its dimmer, or
//       for a light without one its color channels together, keeping their mix; a light the rest
//       gives no color comes up white. Two intensity effects: the higher wins.
//     - A color effect takes over the color: from the color the rest gives (its fader at zero) to
//       the effect's (at full), the two mixed in between. A light the rest lights keeps its
//       intensity; one the rest leaves dark the effect lights itself, in its color, as bright as its
//       fader (near dark the two blend, so that a fade of the rest through dark has no jump). Where
//       an intensity effect plays the light, that one gives the brightness, and the color effect
//       only colors it. Two color effects: the one started last takes it.
//     - A pixel effect gives each cell a color and a brightness: the brightness as an intensity
//       effect (highest wins), the color as a color effect, but only as much as the pattern is
//       bright there. Where the pattern is black, the cell stays as the rest has it.
//  3. Solo, each light's limit, the master and blackout act on the result, on light only.
//  4. The attributes come from the fader that took them last; a movement effect moves a head from
//     there (or around a center of its own), its fader scaling the size. A head never jumps through
//     the master, blackout or a solo. Two movements: the one started last takes each axis it uses.
//     A head an intensity effect lights gets its shutter opened; a color effect turns a color wheel.
//
// A playback: raising its fader from zero starts the effect, bringing it to zero stops it. The fader
// says how much of the effect there is (for a movement around a center of its own, also how far the
// heads have gone there). Its key moves the fader: up to full in the effect's fade-in time, and down
// to zero in its fade-out time. The stack moves the fader in its step times, like a memory fader.
//
// A sequence plays an effect without moving its fader: while a step of it is up, the effect plays as
// strongly as the step, scaled by the fader of the sequence's memory (Desk.Sequences.cs). The higher
// of that and the fader counts. An effect a sequence starts begins its cycle, as from its fader; one
// that runs already goes on where it is. It stops when neither its fader nor a sequence plays it.
internal sealed partial class Desk
{
    /// <summary>Number of independent keys for effects. Each is bound to one effect, which the key starts and stops.</summary>
    public const int EffectIndependentCount = 32;

    // The effects of the project, by number; null where there is none.
    private readonly Effect?[] _effects = new Effect?[Effect.MaxEffects];

    // The playback of each effect, also of a number without an effect.
    private readonly EffectRun[] _runs = [.. Enumerable.Range(0, Effect.MaxEffects).Select(_ => new EffectRun())];

    // The lights of each effect and of each of its layers, made when first needed and anew when the plan
    // or the effect changes.
    private readonly EffectRig[]?[] _rigs = new EffectRig[]?[Effect.MaxEffects];

    // What the sound inputs that effects follow hear now, by their names as a Sound to light has them;
    // told by Sound to light (HearSound), on the inputs' own threads, under a lock of its own.
    private readonly Dictionary<string, HeardSound> _heardSounds = new(StringComparer.Ordinal);
    private readonly Lock _hearing = new();

    // How long ago a sound input must have been heard to count: older is silence.
    private const double HeardFor = 0.5;

    // How fast the light of a beat fades, in seconds: to about a third in this time.
    private const double BeatFades = 0.12;

    // Where the fade of a beat ends: below this share of it, it is dark. Without an end the light crept on at
    // the lowest levels until the next beat, where the cells of an RGB light show their colors apart: a
    // dim white came out red on one cell and green on the next. So it ends at about 0.36 seconds.
    private const double BeatEnds = 0.05;

    private sealed record HeardSound(double Level, double Bass, double Mid, double Treble, double At, double? BeatAt);

    // The effect each effect key of the independents is bound to.
    private readonly int[] _effectIndependents = DefaultEffectIndependents();

    // Counts the starts of effects: the one started last counts most.
    private long _effectStarts;

    /// <summary>The bindings of the effect keys of the independents on a new desk: key 1 on effect 1, and so on.</summary>
    public static int[] DefaultEffectIndependents()
    {
        return [.. Enumerable.Range(1, EffectIndependentCount)];
    }

    /// <summary>The effects of the project, in the order of their numbers.</summary>
    public Effect[] GetEffects()
    {
        lock (_lock)
        {
            return [.. _effects.OfType<Effect>()];
        }
    }

    /// <summary>
    /// Stores an effect under its number, a new one or in place of the one there. Its playback
    /// takes the new speed, size and spread; one that runs goes on.
    /// </summary>
    /// <param name="effect">The effect.</param>
    /// <returns>The effect as the desk keeps it.</returns>
    /// <exception cref="DeskException">Something about it cannot be used, or the stack is live.</exception>
    public Effect SetEffect(Effect? effect)
    {
        Effect checkedEffect = (effect ?? throw new DeskException("The effect is missing.")).Checked();

        lock (_lock)
        {
            RequireUnlocked();
            int index = checkedEffect.Number - 1;
            if (_effects[index] is { } old && old.SameAs(checkedEffect))
                return old;

            double now = Now;
            _effects[index] = checkedEffect;
            _rigs[index] = null;
            TakeLiveValues(_runs[index], checkedEffect, now);
            foreach (LiveRun live in _liveRuns.Where(live => live.Effect == checkedEffect.Number))
            {
                live.Rigs = null;
                TakeLiveValues(live.Run, checkedEffect, now);
            }
            _projectChanges++;
            _outputChanges++;
            return checkedEffect;
        }
    }

    /// <summary>Takes an effect out of the project. Its playback stops; an effect key bound to it starts nothing.</summary>
    /// <param name="number">The effect, 1-64.</param>
    /// <returns>True when there was one.</returns>
    /// <exception cref="DeskException">The stack is live.</exception>
    public bool DeleteEffect(int number)
    {
        RequireEffectNumber(number);

        lock (_lock)
        {
            RequireUnlocked();
            if (_effects[number - 1] is null)
                return false;

            _effects[number - 1] = null;
            _rigs[number - 1] = null;
            _liveRuns.RemoveAll(live => live.Effect == number);
            _runs[number - 1].Running = false;
            _runs[number - 1].Level = 0;
            _runs[number - 1].Played = 0;
            _projectChanges++;
            _outputChanges++;
            return true;
        }
    }

    /// <summary>Stores a copy of an effect under another number, in place of what is there.</summary>
    /// <param name="from">The effect to copy, 1-64.</param>
    /// <param name="to">The number for the copy, 1-64.</param>
    /// <returns>The copy.</returns>
    /// <exception cref="DeskException">There is no effect to copy, both numbers are the same, or the stack is live.</exception>
    public Effect CopyEffect(int from, int to)
    {
        RequireEffectNumber(from);
        RequireEffectNumber(to);
        if (from == to)
            throw new DeskException($"Effect {from} cannot be copied onto itself.");

        Effect source;
        lock (_lock)
        {
            source = _effects[from - 1] ?? throw new DeskException($"There is no effect {from} to copy.");
        }

        return SetEffect(source with { Number = to });
    }

    /// <summary>
    /// Stores the live speed, size and spread of an effect's playback in the effect, and in its layers the
    /// sizes and spreads the live ones give them: the effect looks the same after it as before.
    /// </summary>
    /// <param name="number">The effect, 1-64.</param>
    /// <returns>The effect as it is now.</returns>
    /// <exception cref="DeskException">There is no such effect, or the stack is live.</exception>
    public Effect KeepEffect(int number)
    {
        RequireEffectNumber(number);

        Effect kept;
        lock (_lock)
        {
            Effect effect = _effects[number - 1] ?? throw new DeskException($"There is no effect {number}.");
            EffectRun run = _runs[number - 1];
            kept = effect with
            {
                Speed = run.Speed,
                Beats = run.Beats,
                Size = run.Size,
                Spread = run.Spread,
                Layers = [.. effect.Layers.Select(layer => layer with
                {
                    Size = (int)Math.Round(Scaled(layer.Size, run.Size, effect.Size)),
                    Spread = (int)Math.Round(Scaled(layer.Spread, run.Spread, effect.Spread)),
                })],
            };
        }

        return SetEffect(kept);
    }

    /// <summary>Binds an effect key of the independents to an effect.</summary>
    /// <param name="independent">Number of the key, 1-32.</param>
    /// <param name="effect">The effect the key starts and stops from now on, 1-64.</param>
    /// <exception cref="DeskException">The stack is live.</exception>
    public void SetEffectIndependent(int independent, int effect)
    {
        RequireRange("effect independent", independent, 1, EffectIndependentCount);
        RequireEffectNumber(effect);

        lock (_lock)
        {
            Bind(_effectIndependents, independent, effect);
        }
    }

    /// <summary>
    /// Works an effect's playback, as its key, its fader or its live controls do, and as anything
    /// outside the desk may (a MIDI controller): "effect 3 speed = 120 BPM" is
    /// <c>SetEffectControl(3, "speed", 120)</c>. It is no part of the project, so it works while the
    /// stack is live, and undo leaves it alone.
    /// </summary>
    /// <param name="number">The effect, 1-64.</param>
    /// <param name="control">
    /// "go": 1 brings the fader up to full in the effect's fade-in time, which starts it; 0 brings it
    /// down to zero in the fade-out time, which stops it. "toggle": down when the effect runs and is
    /// not already on its way down, else up. "level": its fader, 0 to 100 per cent, at once; from
    /// zero it starts the effect, at zero it stops it. "speed": in cycles a minute (BPM). "beats": for an
    /// effect on the beat, the beats of the tempo a cycle lasts. "size" and "spread": 0 to 100 per cent.
    /// "reset": the speed (or the beats), size and spread of the effect again.
    /// </param>
    /// <param name="value">The value; for "toggle" and "reset" any.</param>
    /// <returns>The playback after the change.</returns>
    /// <exception cref="DeskException">No such control, the value is out of range, or there is no such effect to start.</exception>
    public EffectPlayback SetEffectControl(int number, string? control, double value)
    {
        RequireEffectNumber(number);
        if (double.IsNaN(value) || double.IsInfinity(value))
            throw new DeskException("The value must be a number.");

        lock (_lock)
        {
            double now = Now;
            EffectRun run = _runs[number - 1];
            Effect? effect = _effects[number - 1];
            switch (control)
            {
                // The key wins over the stack as the fader does: a cue still fading the effect up would otherwise take
                // it up again a moment after the key stopped it, from the beginning of its cycle.
                case "go":
                    _moves.Remove(new Fader(Memory: false, number, Effect: true));
                    Go(number, value >= 0.5, now);
                    break;
                case "toggle":
                    _moves.Remove(new Fader(Memory: false, number, Effect: true));
                    Go(number, !run.Running || (run.Moving && run.MoveTo == 0), now);
                    break;
                case "level":
                    if (!(value >= 0 && value <= 100))
                        throw new DeskException("The level of an effect goes from 0 to 100 per cent.");
                    MoveEffectFader(number, (byte)Math.Round(value * MaxLevel / 100, MidpointRounding.AwayFromZero), now);
                    _moves.Remove(new Fader(Memory: false, number, Effect: true));   // the hand wins over the stack
                    break;
                case "speed":
                    if (run.Beats is not null)
                        throw new DeskException($"Effect {number} runs on the beat of the tempo: its control is beats, not speed.");
                    if (!(value >= Effect.MinSpeed && value <= Effect.MaxSpeed))
                        throw new DeskException(FormattableString.Invariant($"The speed of an effect goes from {Effect.MinSpeed} to {Effect.MaxSpeed} BPM."));
                    Rebase(run, now, () => run.Speed = Math.Round(value, 1));
                    break;
                case "beats":
                    if (run.Beats is null)
                        throw new DeskException($"Effect {number} runs at a speed of its own: its control is speed, not beats.");
                    if (!(value >= Effect.MinBeats && value <= Effect.MaxBeats))
                        throw new DeskException(FormattableString.Invariant($"A cycle lasts {Effect.MinBeats} to {Effect.MaxBeats} beats of the tempo."));
                    Rebase(run, now, () => run.Beats = Math.Round(value, 2));
                    ToTheBeat(run, now);
                    break;
                case "size":
                    run.Size = Percent(value, "size");
                    break;
                case "spread":
                    run.Spread = Percent(value, "spread");
                    break;
                case "reset":
                    if (effect is not null)
                        TakeLiveValues(run, effect, now);
                    break;
                default:
                    throw new DeskException($"An effect has the controls go, toggle, level, speed, beats, size, spread and reset, not \"{control}\".");
            }

            _outputChanges++;
            return PlaybackOf(number, now);
        }
    }

    /// <summary>The playback of one effect.</summary>
    /// <param name="number">The effect, 1-64.</param>
    public EffectPlayback GetEffectPlayback(int number)
    {
        RequireEffectNumber(number);
        lock (_lock)
        {
            return PlaybackOf(number, Now);
        }
    }

    /// <summary>
    /// One round of a whole effect as its lights show it, for the preview on the plan of the Effects view: the effect
    /// alone, all its layers mixed as the desk mixes them while it runs (a layer that is off gives nothing), at full
    /// and in a loop, the heads moving from where they point now (every other channel starts dark); a pan or a tilt
    /// with limits stays within them. Each moment holds the levels of every channel of the lights it works on. The
    /// round lasts as many cycles of the effect as its layers take to come round together (at most 8, see
    /// LightsRoundOf), at 48 moments a cycle (fewer in a longer round, to stay small). What it needs of the desk is
    /// taken at once; the round itself is worked out after that, without holding up the output.
    /// </summary>
    /// <param name="effect">The effect, whether or not it is stored; for one layer alone, that layer as an effect.</param>
    /// <exception cref="DeskException">Something about it cannot be used.</exception>
    public EffectLightsPreview PreviewEffectLights(Effect? effect)
    {
        Effect shown = (effect ?? throw new DeskException("The effect is missing.")).Checked() with { Times = 0 };
        int round = LightsRoundOf(shown);
        int frames = round * Math.Min(48, Math.Max(12, 192 / round));

        EffectRig[] rigs;
        EffectRig[] fineRigs;
        EffectTarget[] heads;
        int[] channels;
        byte[] start;
        int room;
        AxisLimit[] limits;
        lock (_lock)
        {
            rigs = [.. shown.AllLayers.Select(layer => EffectRig.Of(_stage, layer))];
            EffectTarget[] targets = [.. rigs.SelectMany(rig => rig.Targets)];
            int count = Channels;
            channels = [.. targets
                .SelectMany(target => Enumerable.Range(target.First, target.Light.Channels.Length))
                .Where(channel => channel >= 0 && channel < count)
                .Distinct()
                .Order()];

            // where the heads point now, as the movements go from there; everything else starts dark
            byte[] where = WhereHeadsPoint(Now);
            start = new byte[count];
            foreach (EffectTarget target in targets)
            {
                foreach (int channel in new[] { target.Pan, target.PanFine, target.Tilt, target.TiltFine })
                {
                    if (channel >= 0 && channel < count)
                        start[channel] = where[channel];
                }
            }

            limits = _roles.AxisLimits;

            // For the map: each head's pan and tilt to 16 bits. One without fine channels gets scratch ones past the real
            // channels, the same in every layer, so that the frames work out where it points between its whole steps.
            room = count;
            var scratch = new Dictionary<int, (int Pan, int Tilt)>();
            (int Pan, int Tilt) FineOf(EffectTarget target)
            {
                if (!scratch.TryGetValue(target.Light.Id, out (int Pan, int Tilt) fine))
                {
                    fine = (target.PanFine >= 0 ? target.PanFine : target.Pan >= 0 ? room++ : -1,
                            target.TiltFine >= 0 ? target.TiltFine : target.Tilt >= 0 ? room++ : -1);
                    scratch[target.Light.Id] = fine;
                }

                return fine;
            }

            fineRigs = [.. rigs.Select(rig => rig.WithFineAxes(FineOf))];
            heads = [.. fineRigs.SelectMany(rig => rig.Targets)
                .Where(target => target.Pan >= 0 && target.Tilt >= 0 && target.Pan < count && target.Tilt < count)
                .DistinctBy(target => target.Light.Id)];
        }

        int[][] values = new int[frames][];
        int[][] aims = new int[frames][];
        for (int frame = 0; frame < frames; frame++)
        {
            double cycles = (double)frame / frames * round;
            var layers = new List<EffectNow>();
            int at = -1;
            foreach (Effect layer in shown.AllLayers)
            {
                at++;
                if (layer.Disabled)
                    continue;

                double layerCycles = EffectEngine.LayerRunAt(shown, layer, cycles);
                layers.Add(new EffectNow(layer, rigs[at], 0, layerCycles, 1, layer.Size, layer.Spread / 100.0) { Layer = at });
            }

            byte[] output = (byte[])start.Clone();
            var lights = new EffectFrame(layers);
            lights.PutLight(output, touched: null);
            lights.PutAttributes(output, touched: null);
            foreach (AxisLimit limit in limits)
                limit.Apply(output);

            values[frame] = [.. channels.Select(channel => (int)output[channel])];

            // the same moment with every head in 16 bits: where it points, for the map
            if (heads.Length > 0)
            {
                byte[] fine = new byte[room];
                Array.Copy(start, fine, start.Length);
                var aimed = new EffectFrame([.. layers.Select(layer => layer with { Rig = fineRigs[layer.Layer] })]);
                aimed.PutLight(fine, touched: null);
                aimed.PutAttributes(fine, touched: null);
                foreach (AxisLimit limit in limits)
                    limit.Apply(fine);
                aims[frame] = [.. heads.SelectMany(head => new[] { (fine[head.Pan] << 8) | fine[head.PanFine], (fine[head.Tilt] << 8) | fine[head.TiltFine] })];
            }
        }

        return new EffectLightsPreview(frames, [.. channels.Select(channel => channel + 1)], values)
        {
            Cycles = round,
            Heads = [.. heads.Select(head => head.Light.Id)],
            Aims = heads.Length > 0 ? aims : [],
        };
    }

    /// <summary>The longest round the preview on the plan shows, in cycles of the effect.</summary>
    private const int MostPreviewCycles = 8;

    // The cycles of an effect after which its layers come round together, as far as the preview on the plan goes: the
    // fewest, up to 8, in which every layer that plays makes whole rounds of its own (a layer at 1.5 times its effect
    // makes 3 in 2; one at a quarter takes 4 for one). Where no number up to 8 does (a layer at 0.33 times), the
    // longest round of a layer, at most 8: the preview then jumps once a round.
    private static int LightsRoundOf(Effect effect)
    {
        (double Round, double Factor)[] layers = [.. effect.AllLayers
            .Where(layer => !layer.Disabled)
            .Select(layer => (EffectEngine.RoundOf(layer with { Run = effect.Run }), layer.SpeedFactor))];
        if (layers.Length == 0)
            return 1;

        for (int cycles = 1; cycles <= MostPreviewCycles; cycles++)
        {
            if (layers.All(layer => IsWhole(cycles * layer.Factor / layer.Round)))
                return cycles;
        }

        double longest = layers.Max(layer => layer.Round / layer.Factor);
        return Math.Clamp((int)Math.Ceiling(longest - 1e-9), 1, MostPreviewCycles);
    }

    // True for a whole number of rounds, one or more.
    private static bool IsWhole(double rounds)
    {
        return rounds > 1 - 1e-9 && Math.Abs(rounds - Math.Round(rounds)) < 1e-6;
    }

    /// <summary>
    /// One round of an effect (a cycle, two when it runs there and back, more where its colors take longer
    /// to come round: see EffectEngine.RoundOf), sampled light by light (pixel by pixel), at its full level
    /// and in a loop whatever its times: the effect as given, whether or not it is stored. A movement starts
    /// from where each head points now. The tests read the shapes with it; the Effects view shows a whole
    /// effect on the plan with <see cref="PreviewEffectLights"/>.
    /// </summary>
    /// <param name="effect">The effect.</param>
    /// <exception cref="DeskException">Something about it cannot be used.</exception>
    public EffectPreview PreviewEffect(Effect? effect)
    {
        Effect shown = (effect ?? throw new DeskException("The effect is missing.")).Checked() with { Times = 0 };

        lock (_lock)
        {
            // 48 moments a cycle; a round of more than four cycles (colors that take long to come round) has
            // fewer a cycle, to stay small
            int round = EffectEngine.RoundOf(shown);
            int frames = round * Math.Min(48, Math.Max(12, 192 / round));
            double CyclesAt(int frame) => EffectEngine.RunAt(shown, (double)frame / frames * round);
            EffectRig rig = EffectRig.Of(_stage, shown);
            var items = new List<EffectPreviewItem>();
            double spread = shown.Spread / 100.0;
            if (shown.IsPixel)
            {
                foreach (EffectPixel pixel in rig.Pixels)
                {
                    double[] levels = new double[frames];
                    string[] colors = new string[frames];
                    for (int frame = 0; frame < frames; frame++)
                    {
                        (EffectEngine.Rgb color, double bright) = EffectEngine.Pattern(shown, rig, pixel, CyclesAt(frame), shown.Size);
                        levels[frame] = Math.Round(bright, 3);
                        colors[frame] = EffectEngine.Full(color).Hex;
                    }

                    items.Add(new EffectPreviewItem(pixel.Target.Light.Id, pixel.Cell, pixel.X, pixel.Y) { Levels = levels, Colors = colors });
                }

                return new EffectPreview(shown.Kind, frames, [.. items]) { Cycles = round };
            }

            byte[] where = shown.IsMovement ? WhereHeadsPoint(Now) : [];
            foreach (EffectTarget target in rig.Targets)
            {
                int light = target.Light.Id;
                var item = new EffectPreviewItem(light, -1, target.X, target.Y);
                double PhaseAt(int frame) => EffectEngine.PhaseOf(CyclesAt(frame), target.Place, spread, shown.Backwards);
                switch (shown.Kind)
                {
                    case Effect.MovementKind:
                        {
                            double[] pans = new double[frames], tilts = new double[frames];
                            (double basePan, double baseTilt) = (AxisOf(where, target.Pan, target.PanFine), AxisOf(where, target.Tilt, target.TiltFine));
                            for (int frame = 0; frame < frames; frame++)
                            {
                                (double pan, double tilt) = Moved(shown, target, PhaseAt(frame), basePan, baseTilt, size: shown.Size, level: 1);
                                pans[frame] = Math.Round(pan, 4);
                                tilts[frame] = Math.Round(tilt, 4);
                            }

                            item = item with { Pan = pans, Tilt = tilts };
                            break;
                        }

                    case Effect.IntensityKind when shown.IsAttribute:
                        // where the channel of the attribute stands, 0 to 1
                        item = item with { Levels = [.. Enumerable.Range(0, frames).Select(frame => Math.Round(EffectEngine.AttributeValue(shown, PhaseAt(frame), light, shown.Size), 3))] };
                        break;
                    case Effect.IntensityKind:
                        item = item with { Levels = [.. Enumerable.Range(0, frames).Select(frame => Math.Round(EffectEngine.Intensity(shown, PhaseAt(frame), light, shown.Size), 3))] };
                        break;
                    default:
                        item = item with { Colors = [.. Enumerable.Range(0, frames).Select(frame => EffectEngine.Full(EffectEngine.ColorOf(shown, PhaseAt(frame), shown.Size)).Hex)] };
                        break;
                }

                items.Add(item);
            }

            return new EffectPreview(shown.Kind, frames, [.. items]) { Cycles = round };
        }
    }

    // Call with the lock held. The playbacks for the UIs: of every effect the project has, and of any
    // other number whose fader is up.
    private EffectPlayback[] EffectPlaybacksNow(double now)
    {
        var playbacks = new List<EffectPlayback>();
        for (int index = 0; index < Effect.MaxEffects; index++)
        {
            if (_effects[index] is not null || _runs[index].Level > 0)
                playbacks.Add(PlaybackOf(index + 1, now));
        }

        return [.. playbacks];
    }

    // Call with the lock held. What the running effects give the channels they touch, mixed with the
    // rest as in GetOutput, for the UIs; null while none runs.
    private EffectLevels? EffectLevelsForUi(double now)
    {
        if (EffectFrameAt(now) is not { } effects)
            return null;

        var touched = new HashSet<int>();
        byte[] levels = FadersOutput(now, []);
        effects.PutLight(levels, touched);
        if (_roles.AttributeParts.Length > 0)
            PutAttributes(levels, now, leftOut: null);
        effects.PutAttributes(levels, touched);

        int[] channels = [.. touched.Where(channel => channel < Channels).Order()];
        return new EffectLevels([.. channels.Select(channel => channel + 1)], [.. channels.Select(channel => (int)levels[channel])]);
    }

    // Call with the lock held. Where the heads point without effects: the attributes as the faders give them.
    private byte[] WhereHeadsPoint(double now)
    {
        byte[] levels = FadersOutput(now, []);
        if (_roles.AttributeParts.Length > 0)
            PutAttributes(levels, now, leftOut: null);
        return levels;
    }

    // Call with the lock held. True while an effect runs.
    private bool EffectsRun()
    {
        return _runs.Any(run => run.Plays) || _liveRuns.Count > 0;
    }

    // Call with the lock held. Moves the faders the keys are moving to where they belong at "now";
    // a fader that has come down to zero stops its effect. Takes how strongly the sequences play
    // each effect: one they start begins its cycle. The UIs hear of every fader moved. True while
    // an effect runs.
    private bool SettleEffects(double now)
    {
        // The sequences, and an effect they start, at the time itself.
        double[] played = new double[Effect.MaxEffects];
        AddSequenceEffects(played, now, leftOut: null);
        for (int index = 0; index < _runs.Length; index++)
        {
            EffectRun run = _runs[index];
            bool wasPlayed = run.Played > 0;
            run.Played = _effects[index] is null ? 0 : played[index];
            if (run.Played > 0 && !wasPlayed && !run.Running)
            {
                Start(run, now, _effects[index]?.Begin);
                _outputChanges++;
            }
        }

        // Times are sums of fractions of seconds, which a computer does not add exactly: a fade of
        // 4 s can seem to be 3.9999999 s old at its end. A millionth of a second settles that.
        now += 0.000001;
        bool any = false;
        for (int index = 0; index < _runs.Length; index++)
        {
            EffectRun run = _runs[index];
            if (run.Moving)
            {
                byte level = (byte)Math.Round(LevelAt(run, now), MidpointRounding.AwayFromZero);
                if (now - run.MoveStart >= run.MoveTime)
                {
                    level = run.MoveTo;
                    run.Moving = false;
                    if (level == 0)
                    {
                        run.Running = false;
                        EndOfRun(index, now);
                    }

                    _outputChanges++;
                }

                if (level != run.Level || !run.Moving)
                {
                    run.Level = level;
                    NoteMoved(new FaderMoved(Memory: false, index + 1, level) { Effect = true });
                }
            }

            EndAfterItsTimes(index, now);
            any |= run.Plays;
        }

        // The copies given live fade in and out in their effects' fade times; one faded out ends.
        foreach (LiveRun live in _liveRuns.Where(live => live.Run.Moving).ToList())
        {
            EffectRun run = live.Run;
            _outputChanges++;
            if (now - run.MoveStart < run.MoveTime)
                continue;

            run.Level = run.MoveTo;
            run.Moving = false;
            if (run.Level == 0 && _liveRuns.Remove(live))
                Interlocked.Increment(ref _liveEnds);
        }

        // a copy given live to lights chosen on the console runs as long as it has lights
        return any || _liveRuns.Count > 0;
    }

    // Call with the lock held. Every effect stops at once and its fader goes to zero: Clear, a
    // project loaded, the stack going live. (A sequence still up would start it again.)
    private void StopEffects()
    {
        double now = Now;
        for (int index = 0; index < _runs.Length; index++)
        {
            EffectRun run = _runs[index];
            run.Running = false;
            run.Moving = false;
            run.Level = 0;
            run.Played = 0;
            run.PositionGiven = null;
            run.ColorGiven = null;
            EndOfRun(index, now);
        }

        _liveRuns.Clear();
    }

    // Call with the lock held. The effects and the effect keys of a project take the place of the
    // desk's. A playback whose effect changed takes its speed, size and spread; one whose effect is
    // gone stops, its fader at zero.
    private void PutEffects(Effect?[] effects, int[] independents)
    {
        double now = Now;
        for (int index = 0; index < Effect.MaxEffects; index++)
        {
            Effect? old = _effects[index];
            Effect? effect = index < effects.Length ? effects[index] : null;
            _effects[index] = effect;
            _rigs[index] = null;
            if (effect is null)
            {
                _runs[index].Running = false;
                _runs[index].Moving = false;
                _runs[index].Level = 0;
                _runs[index].Played = 0;
            }
            else if (old is null || !old.SameAs(effect))
            {
                TakeLiveValues(_runs[index], effect, now);
            }
        }

        independents.CopyTo(_effectIndependents, 0);

        // A copy given live by a preset whose effect is gone (an undo took it away) ends: it gave nothing, but counted
        // as running, its playback sent 30 times a second and its lamps lit, until Clear. One whose effect changed
        // finds its lights anew.
        _liveRuns.RemoveAll(live => _effects[live.Effect - 1] is null);
        foreach (LiveRun live in _liveRuns)
            live.Rigs = null;
    }

    // Call with the lock held. The plan changed: the lights of every effect are found anew. A copy given live keeps the
    // lights the patch still has, and ends without any.
    private void ForgetEffectRigs()
    {
        Array.Clear(_rigs);
        HashSet<int> patched = [.. _stage.Lights.Select(light => light.Id)];
        foreach (LiveRun live in _liveRuns)
        {
            live.Rigs = null;
            live.Lights = [.. live.Lights.Where(patched.Contains)];
        }

        _liveRuns.RemoveAll(live => live.Lights.Length == 0);
    }

    // Call with the lock held. The key of an effect: moves its fader up to full in the effect's
    // fade-in time, which starts it, or down to zero in its fade-out time, which stops it. A fader
    // already on its way goes on from where it is, at the same pace: a fade of 4 s from zero to
    // full takes 2 s from half way.
    private void Go(int number, bool start, double now)
    {
        EffectRun run = _runs[number - 1];
        if (_effects[number - 1] is not { } effect)
        {
            if (start)
                throw new DeskException($"There is no effect {number} to start.");
            return;
        }

        byte to = start ? (byte)MaxLevel : (byte)0;
        double from = LevelAt(run, now);
        double seconds = (start ? effect.FadeIn : effect.FadeOut) * Math.Abs(to - from) / MaxLevel;
        if (seconds <= 0)
        {
            MoveEffectFader(number, to, now);
            return;
        }

        if (start && !run.Running)
        {
            if (!run.Plays)
                Start(run, now, effect.Begin);
            run.Running = true;
        }
        else if (start && run.Moving && run.MoveTo == 0)
        {
            // Started again on its way out: it counts as started (it takes back the lights given a color or a position
            // on the console meanwhile, and its times count anew), going on from where its cycle stands.
            run.Claim = ++_effectStarts;
            run.PositionGiven = null;
            run.ColorGiven = null;
            run.StartPhase = PhaseOf(run, now);
        }

        run.Moving = true;
        run.MoveFrom = from;
        run.MoveTo = to;
        run.MoveStart = now;
        run.MoveTime = seconds;
    }

    // Call with the lock held. Every move of an effect's fader at once goes through here, by hand or
    // by the stack (a move the key began ends): a fader that leaves zero starts the effect, one that
    // comes to zero stops it (unless a sequence plays it).
    private void MoveEffectFader(int number, byte level, double now)
    {
        EffectRun run = _runs[number - 1];
        run.Moving = false;
        if (level > 0 && !run.Running && _effects[number - 1] is { } moved)
        {
            if (!run.Plays)
                Start(run, now, moved.Begin);
            run.Running = true;
        }
        else if (level == 0)
        {
            run.Running = false;
            EndOfRun(number - 1, now);
        }

        run.Level = level;
    }

    // Call with the lock held. An effect with a set number of times, started by its key or its fader, ends itself once it
    // has run them: its fader goes down in its fade-out time, as its key would take it. A bump or a hit lets go; it
    // stood at its end before, its key lit, until it was stopped by hand. (One a sequence plays is the sequence's.) A cue
    // that still brings its fader up lets go of it, as when its key is pressed: it started the effect again and again.
    private void EndAfterItsTimes(int index, double now)
    {
        EffectRun run = _runs[index];
        if (!run.Running || (run.Moving && run.MoveTo == 0) || _effects[index] is not { Times: > 0 } effect
            || PhaseOf(run, now) - run.StartPhase < effect.Times)
        {
            return;
        }

        _moves.Remove(new Fader(Memory: false, index + 1, Effect: true));
        Go(index + 1, start: false, now);
        if (!run.Running)
        {
            // no fade-out: down at once
            NoteMoved(new FaderMoved(Memory: false, index + 1, 0) { Effect = true });
        }

        _outputChanges++;
    }

    // Call with the lock held. An effect's live speed, size and spread last for that run only (decisions, 2026-11-24;
    // the owner's word again, 2026-12-21): once it stops (its fader at zero, no sequence playing it), the playback takes
    // the effect's own values, and the next start runs with them. Before, they lasted through a stop and Clear.
    private void EndOfRun(int index, double now)
    {
        EffectRun run = _runs[index];
        if (!run.Plays && _effects[index] is { } effect)
            TakeLiveValues(run, effect, now);
    }

    // Call with the lock held. An effect that starts begins its cycle (one on the beat where the beats of the
    // tempo have its cycle now, so it joins in step), and takes what it moves from the effects that started
    // before it, from a color or a position given on the console before too (see GiveLights).
    // An effect on the beat may wait to begin (Effect.Begin): until the next beat, or until its next cycle begins on the
    // count (its bar), it gives nothing; it then begins there, at the start of its cycle, and its times count from there.
    private void Start(EffectRun run, double now, string? begin = null)
    {
        run.Claim = ++_effectStarts;
        run.PositionGiven = null;
        run.ColorGiven = null;
        run.PhaseBase = run.Beats is double beats ? Fraction(BeatsAt(now) / beats) : 0;
        run.PhaseAt = now;
        run.StartPhase = run.PhaseBase;
        run.BeginsAtBeat = null;
        if (run.Beats is not double cycle || begin is null or Effect.BeginNow)
            return;

        // a whole beat (or cycle) only just begun counts as now
        double count = BeatsAt(now);
        double at = begin == Effect.BeginBeat ? Math.Ceiling(count - 0.001) : Math.Ceiling((count / cycle) - 0.001) * cycle;
        if (at <= count)
            return;

        run.BeginsAtBeat = at;
        run.StartPhase = run.PhaseBase + ((at - count) / cycle);
    }

    // Call with the lock held. The playback takes the effect's speed (or beats), size and spread, going on from where it is.
    private void TakeLiveValues(EffectRun run, Effect effect, double now)
    {
        Rebase(run, now, () =>
        {
            run.Speed = effect.Speed;
            run.Beats = effect.Beats;
        });
        ToTheBeat(run, now);
        run.Size = effect.Size;
        run.Spread = effect.Spread;
    }

    // Call with the lock held. An effect on the beat comes into step with the beats of the tempo: where it is
    // in its cycle moves the least way round to where the count has the cycle, so the cycles it has run stay
    // nearly what they were. An effect at a speed of its own stays as it is.
    private void ToTheBeat(EffectRun run, double now)
    {
        if (run.Beats is not double beats)
            return;

        double phase = PhaseOf(run, now);
        double move = Fraction(BeatsAt(now) / beats) - Fraction(phase);
        if (move > 0.5)
            move -= 1;
        else if (move <= -0.5)
            move += 1;
        run.PhaseBase = phase + move;
        run.PhaseAt = now;
    }

    private static double Fraction(double value)
    {
        return value - Math.Floor(value);
    }

    // Call with the lock held. Something that changes the speed of an effect: the effect stands where
    // it stands, and from here on its time runs at the new speed.
    private void Rebase(EffectRun run, double now, Action change)
    {
        double phase = PhaseOf(run, now);
        change();
        run.PhaseBase = phase;
        run.PhaseAt = now;
    }

    // Call with the lock held, around a change of the rate: every effect goes on from where it is.
    private void RebaseEffects(double now, Action change)
    {
        EffectRun[] runs = [.. _runs, .. _liveRuns.Select(live => live.Run)];
        double[] phases = [.. runs.Select(run => PhaseOf(run, now))];
        change();
        for (int index = 0; index < runs.Length; index++)
        {
            runs[index].PhaseBase = phases[index];
            runs[index].PhaseAt = now;
        }
    }

    // How many cycles the effect has run: at its live speed, and while RATE is lit at that speed
    // times the tempo over 120 BPM (at 120 nothing changes; an effect at 120 BPM then takes one cycle
    // per beat); an effect on the beat at the tempo over its beats, kept in step by ToTheBeat.
    private double PhaseOf(EffectRun run, double now)
    {
        return run.PhaseBase + ((now - run.PhaseAt) * CyclesPerMinute(run) / 60);
    }

    // On the beat: the tempo's beats a minute over the beats of a cycle, lit or not.
    private double CyclesPerMinute(EffectRun run)
    {
        if (run.Beats is double beats)
            return _bpm / beats;

        return _rateOn ? run.Speed * _bpm / DefaultBpm : run.Speed;
    }

    // Where an effect's fader stands, 0 to 255: on its way while its key moves it, between.
    private static double LevelAt(EffectRun run, double now)
    {
        if (!run.Moving)
            return run.Level;

        double done = run.MoveTime <= 0 ? 1 : Math.Clamp((now - run.MoveStart) / run.MoveTime, 0, 1);
        return run.MoveFrom + ((run.MoveTo - run.MoveFrom) * done);
    }

    private EffectPlayback PlaybackOf(int number, double now)
    {
        EffectRun run = _runs[number - 1];
        Effect? effect = _effects[number - 1];
        byte level = (byte)Math.Round(LevelAt(run, now), MidpointRounding.AwayFromZero);
        return new EffectPlayback(number, run.Plays, level, run.Speed, run.Size, run.Spread)
        {
            Fading = run.Moving,
            Phase = Math.Round(run.Plays ? PhaseOf(run, now) : 0, 4),
            Bpm = Math.Round(CyclesPerMinute(run), 2),
            Beats = run.Beats,
            Changed = effect is not null && (run.Speed != effect.Speed || run.Beats != effect.Beats || run.Size != effect.Size || run.Spread != effect.Spread),
            Played = (int)Math.Round(run.Played * MaxLevel, MidpointRounding.AwayFromZero),
        };
    }

    // Call with the lock held. The effects that give something at "now", in the order they started,
    // with what they need for this frame; null when none does. The higher of an effect's fader and
    // what the sequences give it counts; the memories in "leftOut" (held with SOLO DOWN) give nothing.
    // The copies given live to lights chosen on the console (Desk.LiveEffects.cs) run at full, on them.
    private EffectFrame? EffectFrameAt(double now, HashSet<Fader>? leftOut = null)
    {
        List<EffectNow>? running = null;
        double[]? played = null;
        for (int index = 0; index < Effect.MaxEffects; index++)
        {
            EffectRun run = _runs[index];
            if (!run.Plays || _effects[index] is not { } effect)
                continue;

            if (played is null)
            {
                played = new double[Effect.MaxEffects];
                AddSequenceEffects(played, now, leftOut);
            }

            double level = Math.Max(run.Running ? LevelAt(run, now) / MaxLevel : 0, played[index]);
            if (level <= 0)
                continue;

            EffectRig[] rigs = _rigs[index] ??= [.. effect.AllLayers.Select(layer => EffectRig.Of(_stage, layer))];
            AddLayers(running ??= [], effect, rigs, run, level, now);
        }

        foreach (LiveRun live in _liveRuns)
        {
            if (_effects[live.Effect - 1] is not { } effect)
                continue;

            live.Rigs ??= [.. effect.AllLayers.Select(layer => EffectRig.Of(_stage, layer with { Lights = live.Lights, Group = null }))];
            double level = LevelAt(live.Run, now) / MaxLevel;   // on its way in or out in its effect's fades
            if (level > 0)
                AddLayers(running ??= [], effect, live.Rigs, live.Run, level, now);
        }

        if (running is null || running.Count == 0)
            return null;

        // In the order the effects started, the layers of one in their order.
        running.Sort((left, right) => left.Claim != right.Claim ? left.Claim.CompareTo(right.Claim) : left.Layer.CompareTo(right.Layer));
        return new EffectFrame(running);
    }

    // Call with the lock held. What each layer of a playing effect gives in this frame, onto "running".
    private void AddLayers(List<EffectNow> running, Effect effect, EffectRig[] rigs, EffectRun run, double level, double now)
    {
        // started, but waiting for the beat or the cycle it begins on: nothing yet
        if (run.BeginsAtBeat is double begins && BeatsAt(now) < begins)
            return;

        double phase = PhaseOf(run, now);
        int at = -1;
        foreach (Effect layer in effect.AllLayers)
        {
            // a layer that is switched off gives nothing (its rig keeps its place among the others)
            at++;
            if (layer.Disabled)
                continue;

            // A layer runs at its share of the effect's speed, from its own offset (see LayerRunAt); the
            // live size and spread of the effect scale its own as they do the effect's.
            bool own = at == 0;
            double layerCycles = EffectEngine.LayerRunAt(effect, layer, phase, run.StartPhase);
            double size = own ? run.Size : Scaled(layer.Size, run.Size, effect.Size);
            double spread = own ? run.Spread : Scaled(layer.Spread, run.Spread, effect.Spread);
            double layerLevel = level;
            if (layer.Follows != "")
            {
                double depth = layer.Depth / 100.0;
                double factor = 1 - depth + (depth * HeardNow(layer, now));
                switch (layer.Changes)
                {
                    case "size":
                        size *= factor;
                        break;
                    case "spread":
                        spread *= factor;
                        break;
                    default:
                        layerLevel *= factor;
                        break;
                }
            }

            running.Add(new EffectNow(layer, rigs[at], run.Claim, layerCycles, layerLevel, (int)Math.Round(size), spread / 100.0)
            {
                Layer = at,
                PositionGiven = run.PositionGiven,
                ColorGiven = run.ColorGiven,
            });
        }
    }

    // A layer's own size or spread, as the effect's live one scales the effect's own; 0 to 100.
    private static double Scaled(int layer, int live, int own)
    {
        return own > 0 ? Math.Clamp(layer * (double)live / own, 0, 100) : layer;
    }

    /// <summary>
    /// What a sound input that effects follow hears now: Sound to light tells it as it hears it, many
    /// times a second. An effect that follows the input changes with it (see <see cref="Effect.Follows"/>).
    /// </summary>
    /// <param name="input">The input, as a console's Sound to light names it.</param>
    /// <param name="level">How loud the whole sound is, 0 to 1.</param>
    /// <param name="bass">The lows, 0 to 1.</param>
    /// <param name="mid">The middles, 0 to 1.</param>
    /// <param name="treble">The highs, 0 to 1.</param>
    /// <param name="beat">True when a beat was heard just now.</param>
    public void HearSound(string input, double level, double bass, double mid, double treble, bool beat)
    {
        double now = Now;
        lock (_hearing)
        {
            double? beatAt = beat ? now : _heardSounds.TryGetValue(input, out HeardSound? before) ? before.BeatAt : null;
            _heardSounds[input] = new HeardSound(level, bass, mid, treble, now, beatAt);
        }
    }

    /// <summary>
    /// The sound inputs the effects follow (and their layers that are not switched off), each once: Sound
    /// to light hears them.
    /// </summary>
    public string[] FollowedInputs()
    {
        lock (_lock)
        {
            return [.. _effects.OfType<Effect>().SelectMany(effect => effect.AllLayers)
                .Where(layer => layer.Follows != "" && !layer.Disabled)
                .Select(layer => layer.Input)
                .Distinct(StringComparer.Ordinal)];
        }
    }

    // What of the sound a layer follows now, 0 to 1: the beat as a flash that fades fast; nothing heard
    // lately is silence.
    private double HeardNow(Effect layer, double now)
    {
        HeardSound? heard;
        lock (_hearing)
        {
            _heardSounds.TryGetValue(layer.Input, out heard);
        }

        if (heard is null || now - heard.At > HeardFor)
            return 0;

        return layer.Follows switch
        {
            "level" => heard.Level,
            "bass" => heard.Bass,
            "mid" => heard.Mid,
            "treble" => heard.Treble,
            "beat" => heard.BeatAt is double at ? BeatFlash(now - at) : 0,
            _ => 0,
        };
    }

    // The light of a beat "since" seconds after it, 0 to 1: full at the beat, fading fast, and dark once the
    // fade comes down to BeatEnds.
    private static double BeatFlash(double since)
    {
        return Math.Max(0, (Math.Exp(-Math.Max(0, since) / BeatFades) - BeatEnds) / (1 - BeatEnds));
    }

    private static int Percent(double value, string what)
    {
        if (!(value >= 0 && value <= 100))
            throw new DeskException($"The {what} of an effect goes from 0 to 100 per cent.");

        return (int)Math.Round(value, MidpointRounding.AwayFromZero);
    }

    private static void RequireEffectNumber(int number)
    {
        RequireRange("effect", number, 1, Effect.MaxEffects);
    }

    // Where a head points on one axis, 0 to 1: its coarse channel, with the fine one where it has one.
    private static double AxisOf(byte[] levels, int coarse, int fine)
    {
        if (coarse < 0 || coarse >= levels.Length)
            return 0.5;

        return fine < 0 || fine >= levels.Length
            ? levels[coarse] / 255.0
            : ((levels[coarse] * 256) + levels[fine]) / 65535.0;
    }

    // Where a movement takes a head, each axis 0 to 1: around where it points, or around the effect's
    // center (as far towards it as the fader is up: in the fade-in all the way), the shape scaled by
    // the size and the fader. An axis the shape does not use stays where it points. A movement that
    // adds goes around where the head is taken already, never around a center of its own.
    private static (double Pan, double Tilt) Moved(
        Effect effect, EffectTarget target, double phase, double basePan, double baseTilt, int size, double level)
    {
        (double offsetPan, double offsetTilt) = EffectEngine.Movement(effect, phase, target.Light.Id);
        double amount = size / 100.0 * level;
        double pan = basePan, tilt = baseTilt;
        if (effect.MixesAsUsual && effect.CenterPan is double centerPan && effect.CenterTilt is double centerTilt)
        {
            pan = basePan + ((centerPan / 100 - basePan) * level);
            tilt = baseTilt + ((centerTilt / 100 - baseTilt) * level);
        }

        if (EffectEngine.UsesPan(effect))
            pan += offsetPan * amount;
        if (EffectEngine.UsesTilt(effect))
            tilt += offsetTilt * amount;

        return (Math.Clamp(pan, 0, 1), Math.Clamp(tilt, 0, 1));
    }

    // Writes where a head points on one axis, in 16 bits where it has a fine channel.
    private static void PutAxis(byte[] output, int coarse, int fine, double value, HashSet<int>? touched)
    {
        if (coarse < 0 || coarse >= output.Length)
            return;

        if (fine < 0 || fine >= output.Length)
        {
            output[coarse] = (byte)Math.Round(value * 255, MidpointRounding.AwayFromZero);
            touched?.Add(coarse);
            return;
        }

        int whole = (int)Math.Round(value * 65535, MidpointRounding.AwayFromZero);
        output[coarse] = (byte)(whole >> 8);
        output[fine] = (byte)(whole & 0xFF);
        touched?.Add(coarse);
        touched?.Add(fine);
    }
}
