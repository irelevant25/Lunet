namespace DmxBox.Server.Core;

/// <summary>
/// What color and position presets of the console gave lights, kept as a layer of its own, light by light and part by
/// part, so that a Release preset can hand the lights back (the owner's choice, 2026-12-21: "Layer + Release"). A
/// preset still moves the channel faders, as the page shows them; under it the desk keeps where each of those faders
/// stood before, and which fader then held the attribute, and the copies of effects the lights left.
/// <see cref="ReleaseLights"/> takes the layer off: the faders back where they stood (unless moved by hand since), the
/// effects that colored or moved the lights do so again, without starting anew for the others, and a copy the lights
/// left takes them back. In a time, the lights glide from where they are to where that leaves them: their light and
/// where they point; wheels and shutters are there at once, and the master and Black out work on the glide as on the
/// rest. A channel that a hand, a cue or another preset takes meanwhile leaves the glide.
/// </summary>
internal sealed partial class Desk
{
    // What the presets gave, by light and part ("color", "position"). A later preset of the same part on the same light
    // keeps what stood under the first.
    private readonly Dictionary<(int Light, string Part), Gift> _gifts = [];

    // How often what the presets hold changed (see GivenPresets): the clock tells the pages when it moves on.
    private long _presetHolds;

    /// <summary>
    /// The presets of colors and positions that hold lights now, each with those lights: the preset that gave a light
    /// its color (or where it points) last, until Release, Clear, a project loaded, or a hand that changed what it gave
    /// (a fader, a key of a matrix, a pad; a light's dimmer and shutter are not its color, so dimming it keeps it). The
    /// owner's word, 2026-12-23: the buttons of colors and positions light up, as those of effects do.
    /// </summary>
    public GivenPresetView[] GivenPresets
    {
        get
        {
            lock (_lock)
                return GivenPresetsNow();
        }
    }

    /// <summary>A number that changes whenever <see cref="GivenPresets"/> does: the clock compares it.</summary>
    public long GivenPresetsVersion => Interlocked.Read(ref _presetHolds);

    // Lights handed back in a time, gliding from where they were to where the rest has them now; and heads that a cue of
    // the stack points in a time (Step.Move), gliding the same way where the faders and the memories point them.
    private readonly List<Glide> _glides = [];

    /// <summary>
    /// Hands lights back to the effects that ran on them, as a Release preset of the console does (see the class).
    /// </summary>
    /// <param name="lights">The lights, by their numbers in the patch.</param>
    /// <param name="seconds">How long the way back takes, 0 (at once) to <see cref="MaxFadeSeconds"/>.</param>
    /// <returns>True when a preset had given them something, or an effect had left them.</returns>
    /// <exception cref="DeskException">No light is given, or the time is out of range.</exception>
    public bool ReleaseLights(int[] lights, double seconds)
    {
        int[] chosen = [.. (lights ?? []).Distinct()];
        if (chosen.Length == 0)
            throw new DeskException("Choose lights first, on the Stage of the console.");
        if (!(seconds >= 0 && seconds <= MaxFadeSeconds))
            throw new DeskException(FormattableString.Invariant($"A release takes 0 to {MaxFadeSeconds} seconds, not {seconds}."));

        lock (_lock)
        {
            double now = Now;
            byte[] before = ShownNow(now);   // the glide's start
            bool changed = false;
            var gliding = new HashSet<int>();
            foreach (int id in chosen)
            {
                bool had = false;
                foreach (string part in new[] { ConsolePreset.ColorKind, ConsolePreset.PositionKind })
                {
                    if (!_gifts.Remove((id, part), out Gift? gift))
                        continue;

                    had = true;
                    if (gift.Preset != 0)
                        Interlocked.Increment(ref _presetHolds);
                    foreach ((int index, (byte under, long claim, bool byShow)) in gift.Under)
                    {
                        // a fader moved by hand since is the hand's; one the preset's fade still moves is the preset's
                        if (_channels[index] != gift.Given[index] && !_fades.ContainsKey(index))
                            continue;

                        LeaveFade(index);
                        SetFaded(index, under);
                        _channelClaims[index] = claim;
                        _movedByShow[index] = byShow;
                    }

                    foreach (LiveRun copy in gift.Left)
                    {
                        // the copy it left takes it back; one that ended meanwhile starts anew on it
                        if (_liveRuns.Contains(copy))
                        {
                            if (!copy.Lights.Contains(id))
                            {
                                copy.Lights = [.. copy.Lights, id];
                                copy.Rigs = null;
                            }
                        }
                        else if (_effects[copy.Effect - 1] is { } effect && !_liveRuns.Any(live => live.Kind == effect.Kind && live.Lights.Contains(id)))
                        {
                            var again = new LiveRun(copy.Effect, effect.Kind, [id]);
                            again.Run.Speed = copy.Run.Speed;
                            again.Run.Beats = copy.Run.Beats;
                            again.Run.Size = copy.Run.Size;
                            again.Run.Spread = copy.Run.Spread;
                            Start(again.Run, now);
                            _liveRuns.Add(again);
                        }
                    }
                }

                foreach (EffectRun run in _runs.Concat(_liveRuns.Select(live => live.Run)))
                {
                    had |= run.ColorGiven?.Remove(id) == true;
                    had |= run.PositionGiven?.Remove(id) == true;
                }

                changed |= had;
                if (had && _stage.Lights.FirstOrDefault(light => light.Id == id) is { } found)
                    gliding.UnionWith(Enumerable.Range(found.Address - 1, found.Channels.Length));
            }

            LeaveReleaseGlides(gliding);
            if (seconds > 0 && gliding.Count > 0)
                _glides.Add(new Glide(now, seconds, before, [.. gliding.Order()]));

            _outputChanges++;
            return changed;
        }
    }

    // Call with the lock held, before a color or position preset moves the faders: what stands under it, light by light,
    // and the preset that gives it (0 for none).
    private void KeepGifts(int[] lights, string part, int[] channels, int[] levels, List<(LiveRun Copy, int Light)> left, int preset)
    {
        var given = new Dictionary<int, byte>();
        for (int at = 0; at < channels.Length; at++)
            given[channels[at] - 1] = (byte)levels[at];

        foreach (int id in lights)
        {
            if (_stage.Lights.FirstOrDefault(light => light.Id == id) is not { } light)
                continue;

            int[] own = [.. Enumerable.Range(light.Address - 1, light.Channels.Length).Where(given.ContainsKey)];
            if (!_gifts.TryGetValue((id, part), out Gift? gift))
            {
                gift = new Gift();
                _gifts[(id, part)] = gift;
            }

            foreach (int index in own)
            {
                gift.Under.TryAdd(index, (_channels[index], _channelClaims[index], _movedByShow[index]));
                gift.Given[index] = given[index];
                _movedByShow[index] = true;
            }

            gift.Left.AddRange(left.Where(each => each.Light == id).Select(each => each.Copy));
            if (gift.Preset != preset)
            {
                gift.Preset = preset;
                Interlocked.Increment(ref _presetHolds);
            }
        }
    }

    // Call with the lock held. The presets that hold lights, each with its lights, by the preset's number.
    private GivenPresetView[] GivenPresetsNow()
    {
        return
        [
            .. _gifts.Where(gift => gift.Value.Preset != 0)
                .GroupBy(gift => gift.Value.Preset)
                .OrderBy(group => group.Key)
                .Select(group => new GivenPresetView(group.Key, [.. group.Select(gift => gift.Key.Light).Distinct().Order()])),
        ];
    }

    // Call with the lock held: a hand (a fader, a key of a matrix, a pad) moves a channel fader to this level. A light that
    // a preset gave another level there has that preset no longer, and its button goes dark for it; Release still hands
    // the light back. A light's dimmer and its shutter are not its color: dimming a light keeps its color preset.
    private void LetGoOfPresets(int index, int level)
    {
        foreach (((int light, _), Gift gift) in _gifts)
        {
            if (gift.Preset == 0 || !gift.Given.TryGetValue(index, out byte given) || given == level || Brightens(light, index))
                continue;

            gift.Preset = 0;
            Interlocked.Increment(ref _presetHolds);
        }
    }

    // Call with the lock held. True for a channel (from 0) that is the dimmer (D) or the shutter (S) of this light.
    private bool Brightens(int id, int index)
    {
        if (_stage.Lights.FirstOrDefault(light => light.Id == id) is not { } light)
            return false;

        int at = index - (light.Address - 1);
        return at >= 0 && at < light.Channels.Length && light.Channels[at] is 'D' or 'S';
    }

    // Call with the lock held: Clear, a project loaded. What the presets gave is the faders' now.
    private void ForgetGifts()
    {
        if (_gifts.Values.Any(gift => gift.Preset != 0))
            Interlocked.Increment(ref _presetHolds);
        _gifts.Clear();
        _glides.Clear();
    }

    // Call with the lock held. Lights handed back in a time glide from where they were (a pan or a tilt with its fine
    // channel as one value of 16 bits) to where the rest has them now: their light ("light") before the master and Black
    // out, or where they point, after the effects. What jumps (a wheel, a shutter) is where the rest has it at once: it
    // passed through every value on the way.
    private void GlideBack(byte[] output, double now, bool light)
    {
        foreach (Glide glide in _glides.Where(glide => !glide.Cue))
            PutGlide(output, glide, now, index => light ? !_roles.Attribute[index] : _roles.Attribute[index] && !_roles.Jumps[index]);
    }

    // Call with the lock held. What the lights show now, in the terms a release glides in: their light before the master
    // and Black out, and where the heads point in the desk's own terms.
    private byte[] ShownNow(double now)
    {
        byte[] shown = OwnOutput(now), light = LightGiven(now, [], EffectFrameAt(now, []));
        for (int index = 0; index < shown.Length; index++)
        {
            if (!_roles.Attribute[index])
                shown[index] = light[index];
        }

        return shown;
    }

    // Call with the lock held. Channels (channel 1 at 0) that something else takes now, a hand, a cue or a preset, leave
    // the way back of a release.
    private void LeaveReleaseGlides(ICollection<int> channels)
    {
        for (int index = _glides.Count - 1; index >= 0; index--)
        {
            Glide glide = _glides[index];
            if (glide.Cue || !glide.Channels.Any(channels.Contains))
                continue;

            int[] kept = [.. glide.Channels.Where(channel => !channels.Contains(channel))];
            if (kept.Length == 0)
                _glides.RemoveAt(index);
            else
                _glides[index] = glide with { Channels = kept };
        }
    }

    // Call with the lock held, on the output right after the attributes the faders and the memories give, before the
    // effects: heads that a cue points in a time glide there, and a movement effect moves them from where they glide.
    // While the stack is paused, they stand.
    private void GlideCues(byte[] output, double now)
    {
        foreach (Glide glide in _glides.Where(glide => glide.Cue))
            PutGlide(output, glide, _paused ? _pausedAt : now);
    }

    // One glide on the output: from where it started to where the rest has the channels now (a pan or a tilt with its
    // fine channel as one value of 16 bits). "takes": which of its channels, all of them when null.
    private void PutGlide(byte[] output, Glide glide, double now, Func<int, bool>? takes = null)
    {
        double done = Math.Clamp((now - glide.Start) / glide.Seconds, 0, 1);
        foreach (int index in glide.Channels)
        {
            if (takes?.Invoke(index) == false)
                continue;
            if (index >= output.Length || index >= glide.From.Length || _roles.CoarseOfFine[index] is int coarse and >= 0 && glide.Channels.Contains(coarse))
                continue;

            int fine = _roles.FineOfCoarse[index];
            if (fine >= 0 && fine < output.Length && glide.Channels.Contains(fine))
            {
                int from = (glide.From[index] << 8) | glide.From[fine];
                int to = (output[index] << 8) | output[fine];
                int value = (int)Math.Round(from + ((to - from) * done));
                output[index] = (byte)(value >> 8);
                output[fine] = (byte)(value & 0xff);
                continue;
            }

            output[index] = (byte)Math.Round(glide.From[index] + ((output[index] - glide.From[index]) * done));
        }
    }

    // Call with the lock held, by the clock. True while a glide runs; one at its end is over.
    private bool AdvanceGlides(double now)
    {
        if (_glides.Count == 0)
            return false;

        _glides.RemoveAll(glide => (glide.Cue && _paused ? _pausedAt : now) - glide.Start >= glide.Seconds + 0.1);
        return true;
    }

    // Call with the lock held, as a cue with a time for pan and tilt comes in: its heads glide from "from" over the
    // channels given. A glide of an earlier cue lets go of those channels: the new one starts from where it had them.
    private void StartCueGlide(double at, double seconds, byte[] from, HashSet<int> channels)
    {
        LeaveCueGlides(channels);
        _glides.Add(new Glide(at, seconds, from, [.. channels.Order()], Cue: true));
    }

    // Call with the lock held. The glides that earlier cues started let go of these channels (null: of all of them), which
    // are then where the faders and the memories have them, at once: a cue without a time for pan and tilt, Next and Back.
    private void LeaveCueGlides(HashSet<int>? channels)
    {
        for (int index = _glides.Count - 1; index >= 0; index--)
        {
            Glide glide = _glides[index];
            if (!glide.Cue)
                continue;

            int[] kept = channels is null ? [] : [.. glide.Channels.Where(channel => !channels.Contains(channel))];
            if (kept.Length == 0)
                _glides.RemoveAt(index);
            else if (kept.Length < glide.Channels.Length)
                _glides[index] = glide with { Channels = kept };
        }
    }

    // Call with the lock held, as the stack goes on after a pause: the heads a cue glides go on from where they stood.
    private void ShiftCueGlides(double gap)
    {
        for (int index = 0; index < _glides.Count; index++)
        {
            if (_glides[index].Cue)
                _glides[index] = _glides[index] with { Start = _glides[index].Start + gap };
        }
    }

    // Call with the lock held. Where the lights point now, before the effects move them: the attributes the faders and
    // the memories give, with the heads a cue glides where they are on their way. The light in it is not worked out.
    private byte[] PositionsNow(double now)
    {
        byte[] output = _channels[..Channels];
        if (_roles.AttributeParts.Length > 0)
            PutAttributes(output, now, SoloFaders().Down);
        GlideCues(output, now);
        return output;
    }

    // Call with the lock held. The pans and tilts (with their fine channels, channel 1 at 0) that a cue's step points: of
    // a memory, those of the parts its look or its sequence holds; of a fixture or a group, those its look gives; of a
    // channel, the channel itself; of a release, those of the step it takes down.
    private HashSet<int> PointedBy(Step step)
    {
        var channels = new HashSet<int>();
        if (step.IsRelease)
        {
            if (_stack.Find(entry => entry.Id == step.Number) is { Step.IsRelease: false } released)
                channels.UnionWith(PointedBy(released.Step));
            return channels;
        }

        if (!step.GivesLight)
            return channels;

        FixtureLooks.Part[] given = step.IsLights ? LookOfLights(step) : [];
        foreach (int[] part in _roles.AttributeParts)
        {
            if (!part.Any(Points))
                continue;

            bool points = step.IsLights ? given.Any(each => each.Attribute && Array.IndexOf(part, each.Channel) >= 0)
                : !step.IsMemory ? Array.IndexOf(part, step.Number - 1) >= 0
                : _memories[step.Number - 1] is { } look ? LookHolds(look, part)
                : _sequences[step.Number - 1] is { } sequence && SequenceHolds(sequence, part);
            if (points)
                channels.UnionWith(part.Where(Points));
        }

        return channels;
    }

    // True for a channel (channel 1 at 0) of where a light points: a pan, a tilt or a fine channel of one.
    private bool Points(int channel)
    {
        return _roles.Attribute[channel] && !_roles.Jumps[channel];
    }

    // A preset's gift to one light and part: the channel faders under it, as they stood before it with the stamp of the
    // fader that held each attribute then, and whether the show or the hand had moved them; what it gave each; the copies of effects the light left for it; and the preset
    // that gave it last (0 once a hand changed what it gave, or for none).
    private sealed class Gift
    {
        public int Preset { get; set; }

        public Dictionary<int, (byte Under, long Claim, bool ByShow)> Under { get; } = [];

        public Dictionary<int, byte> Given { get; } = [];

        public List<LiveRun> Left { get; } = [];
    }

    // Lights handed back in a time, or heads a cue points in a time ("Cue"): from when, how long, the output then, and
    // their channels.
    private sealed record Glide(double Start, double Seconds, byte[] From, int[] Channels, bool Cue = false);
}
