namespace DmxBox.Server.Core;

/// <summary>
/// The attributes of the lights of the stage plan (a pan, a tilt, a wheel, a shutter: see
/// <see cref="PlanRoles"/>) and what is done to the light at the end of the output: the limits of
/// the lights, the master and blackout.
/// </summary>
/// <remarks>
/// <para>
/// Latest takes precedence for an attribute: of the faders that hold it, the one that took it
/// last gives its value, as it is stored, not scaled by any fader. It goes by the parts of a light
/// (<see cref="PlanRoles.AttributePartsOf"/>): where it points, its color wheel, and the rest, each
/// on its own, so that a memory of a position and a memory of a color play together. A channel
/// fader takes its channel when it is moved (by hand, by Load or by the stack). A memory fader
/// takes every part its memory holds when it leaves zero: a look holds the parts it gives any
/// level, a sequence those its steps give something. When that fader goes back to zero, the one
/// that took the part before gives it again; with no memory left, the channel faders.
/// </para>
/// <para>
/// A sequence gives an attribute what the latest of its steps that are on gives it (with steps
/// that add, several are on), or else the last step before the one played last that gives it
/// something. Every move that takes something gets the next number of <see cref="_claims"/>; the
/// highest number is the latest.
/// </para>
/// </remarks>
internal sealed partial class Desk
{
    // What the stage plan says about every channel. Made anew whenever the plan changes.
    private PlanRoles _roles = PlanRoles.None;

    private long _claims;
    private readonly long[] _channelClaims = new long[MaxChannels];
    private readonly long[] _memoryClaims = new long[MemoryCount];

    // What the steps of fixtures and groups give, by what makes it: target, number, value and
    // color. Made when first needed, and anew when the plan changes.
    private readonly Dictionary<(string, int, int, string?), FixtureLooks.Part[]> _lightLooks = [];

    // Call with the lock held. The plan of the project changes, and with it the roles of the channels.
    private void PutStage(StagePlan plan, string by = "")
    {
        // what Clear took names the lights by their places in the patch: with other lights in it, it is no way back
        if (_beforeClear is not null && !plan.Lights.Select(light => light.Id).SequenceEqual(_stage.Lights.Select(light => light.Id)))
            _beforeClear = null;

        _stage = plan with { Revision = 0 };   // the count is kept beside it, see StageForPages
        Edited(_stageEdits, ++_stageRevision, by);
        _roles = new PlanRoles(plan);
        _lightLooks.Clear();
        ForgetEffectRigs();
        _outputChanges++;
    }

    // Call with the lock held. What a step of a fixture or a group gives, at its full value.
    private FixtureLooks.Part[] LookOfLights(Step step)
    {
        var key = (step.Target, step.Number, step.Value, step.Color);
        if (!_lightLooks.TryGetValue(key, out FixtureLooks.Part[]? parts))
            _lightLooks[key] = parts = FixtureLooks.Of(_stage, step);

        return parts;
    }

    // Call with the lock held. A channel fader was moved: from now on it gives its channel, if that is an attribute, and
    // the channel is out of a release's way back.
    private void ClaimChannel(int channel)
    {
        _channelClaims[channel - 1] = ++_claims;
        if (_glides.Count > 0)
            LeaveReleaseGlides([channel - 1]);
    }

    // Call with the lock held. A memory fader left zero: it takes the parts of the lights its memory holds.
    private void ClaimMemory(int memory)
    {
        _memoryClaims[memory - 1] = ++_claims;
        _pointingLetGo.Remove(memory - 1);
    }

    // The memories (from 0) that a release with a time for pan and tilt takes down, and the pans and tilts (channel 1 at
    // 0) they no longer give meanwhile: the heads glide to what is under them while the light fades. Until the memory's
    // fader is at zero, or takes its lights again.
    private readonly Dictionary<int, HashSet<int>> _pointingLetGo = [];

    // Call with the lock held.
    private void LetGoOfPointing(int memory, HashSet<int> channels)
    {
        if (!_pointingLetGo.TryGetValue(memory - 1, out HashSet<int>? gone))
            _pointingLetGo[memory - 1] = gone = [];
        gone.UnionWith(channels);
    }

    // Call with the lock held. What goes out of the channels that give light, as the faders gave
    // it in "output": each light held to its limit, scaled by the master, dark in blackout (on its way there while
    // Black out fades).
    private void FinishLight(byte[] output, double now)
    {
        foreach (LimitRule limit in _roles.Limits)
            limit.Apply(output);

        bool[] attribute = _roles.Attribute;
        double through = BlackoutFactor(now);
        byte share = (byte)Math.Round(through * MaxLevel);
        for (int channel = 0; channel < output.Length; channel++)
        {
            if (!attribute[channel])
                output[channel] = through <= 0 ? (byte)0 : Scale(Scale(output[channel], _master), share);
        }

        // a channel that gives light only up to a value of its own (a dimmer that runs programs above it): its whole
        // way spread over 0 to that value, so that full never takes the light out of its brightness
        foreach (TopRule top in _roles.Tops)
            top.Apply(output);
    }

    // Call with the lock held. Puts the attributes of the lights into "output": what the fader
    // that took each part last gives it. The memories in "leftOut" (held with SOLO DOWN) take nothing.
    // A pan or a tilt with a home of its light that gets 0 (coarse and fine) rests at its home; "resting" gets those.
    private void PutAttributes(byte[] output, double now, HashSet<Fader>? leftOut, HashSet<AxisHome>? resting = null)
    {
        int[][] parts = _roles.AttributeParts;
        for (int at = 0; at < parts.Length; at++)
        {
            int[] part = parts[at];
            int latest = LatestMemory(at, leftOut, sequencesOnly: false);
            foreach (int channel in part)
            {
                byte? held = latest >= 0 && _memoryClaims[latest] > _channelClaims[channel]
                    ? AttributeOf(latest, channel, part, now)
                    : null;
                output[channel] = held ?? _channels[channel];
            }
        }

        foreach (AxisHome home in _roles.AxisHomes)
        {
            if (home.Apply(output))
                resting?.Add(home);
        }
    }

    // Call with the lock held. For the UIs: what the running sequences give the attributes, the
    // sequence that took each part last; 0 where no sequence holds the part. Returns the channels (from 1) a sequence
    // really gives: the others of a part it holds go out at their own faders' levels (PutAttributes).
    private int[] PutSequenceAttributes(byte[] levels, double now)
    {
        var given = new List<int>();
        int[][] parts = _roles.AttributeParts;
        for (int at = 0; at < parts.Length; at++)
        {
            int[] part = parts[at];
            int latest = LatestMemory(at, leftOut: null, sequencesOnly: true);
            foreach (int channel in part)
            {
                byte? held = latest >= 0 ? AttributeOf(latest, channel, part, now) : null;
                levels[channel] = held ?? 0;
                if (held is not null)
                    given.Add(channel + 1);
            }
        }

        return [.. given];
    }

    // Which parts of the lights (as PlanRoles.AttributeParts numbers them) the look or the sequence of each memory holds:
    // worked out when a memory is first asked about after a change of the project or of the plan, and not again for
    // every frame and every part, which went through every step of a sequence and every light of its fixtures.
    private readonly bool[]?[] _partsHeld = new bool[]?[MemoryCount];
    private (long Changes, PlanRoles Roles)? _partsHeldOf;

    // Call with the lock held. The memory whose fader is up, holds the part (its number in PlanRoles.AttributeParts) and
    // took it last; -1 for none.
    // Call with the lock held. The attribute channels that memories hold now, as PutAttributes gives them (no fader held
    // with SOLO DOWN left out: the pages show the faders as the desk has them, SOLO apart); null in a rig without
    // attributes. For the pages, so that they need no copy of the rule of the latest fader (the review's PG13).
    private HeldAttributes? HeldAttributesNow(double now)
    {
        int[][] parts = _roles.AttributeParts;
        if (parts.Length == 0)
            return null;

        var channels = new List<int>();
        var levels = new List<int>();
        var memories = new List<int>();
        for (int at = 0; at < parts.Length; at++)
        {
            int[] part = parts[at];
            int latest = LatestMemory(at, leftOut: null, sequencesOnly: false);
            if (latest < 0)
                continue;
            foreach (int channel in part)
            {
                if (_memoryClaims[latest] <= _channelClaims[channel])
                    continue; // its own fader took it after
                if (AttributeOf(latest, channel, part, now) is not byte held)
                    continue; // a sequence that gives it nothing: it goes out at its own fader
                channels.Add(channel + 1);
                levels.Add(held);
                memories.Add(latest + 1);
            }
        }

        int[] order = [.. Enumerable.Range(0, channels.Count).OrderBy(index => channels[index])];
        return new HeldAttributes(
            [.. order.Select(index => channels[index])],
            [.. order.Select(index => levels[index])],
            [.. order.Select(index => memories[index])]);
    }

    private int LatestMemory(int part, HashSet<Fader>? leftOut, bool sequencesOnly)
    {
        if (_partsHeldOf != (_projectChanges, _roles))
        {
            Array.Clear(_partsHeld);
            _partsHeldOf = (_projectChanges, _roles);
        }

        int latest = -1;
        for (int index = 0; index < MemoryCount; index++)
        {
            if (_memoryLevels[index] == 0 || (latest >= 0 && _memoryClaims[index] <= _memoryClaims[latest]))
                continue;
            if (leftOut?.Contains(new Fader(true, index + 1)) == true)
                continue;
            if (sequencesOnly && _memories[index] is not null)
                continue;

            bool[] held = _partsHeld[index] ??= PartsHeldBy(index);
            if (held[part] && !(_pointingLetGo.TryGetValue(index, out HashSet<int>? gone) && _roles.AttributeParts[part].Any(gone.Contains)))
                latest = index;
        }

        return latest;
    }

    // Call with the lock held. For each part of the lights: true when the look or the sequence of the memory at "index"
    // holds it.
    private bool[] PartsHeldBy(int index)
    {
        int[][] parts = _roles.AttributeParts;
        var held = new bool[parts.Length];
        for (int at = 0; at < parts.Length; at++)
        {
            held[at] = _memories[index] is { } look
                ? LookHolds(look, parts[at])
                : _sequences[index] is { } sequence && SequenceHolds(sequence, parts[at]);
        }

        return held;
    }

    // Call with the lock held. What the memory at "index" gives an attribute channel of a part it
    // holds: its look's level, or what its sequence gives; null if its sequence gives it nothing.
    private byte? AttributeOf(int index, int channel, int[] part, double now)
    {
        if (_memories[index] is { } look)
            return look[channel];
        if (_sequences[index] is not { Steps.Length: > 0 } sequence)
            return null;

        // Of the steps that are on, the latest that gives the channel something; or else the last
        // step before the one played last that gives it something: an attribute stays when its step goes.
        SequenceTimeline.Moment moment = MomentOf(index, sequence, now);
        for (int at = moment.On.Length - 1; at >= 0; at--)
        {
            if (AttributeOfStep(sequence.Steps[moment.On[at]], channel, part) is { } value)
                return value;
        }

        int count = sequence.Steps.Length;
        for (int back = 0; back < count; back++)
        {
            Step step = sequence.Steps[((moment.Current - back) % count + count) % count];
            if (AttributeOfStep(step, channel, part) is { } value)
                return value;
        }

        return null;
    }

    // Call with the lock held. What one step of a sequence gives an attribute channel of a part;
    // null if it gives it nothing, as an effect or a release never does.
    private byte? AttributeOfStep(Step step, int channel, int[] part)
    {
        if (step.IsLights)
        {
            foreach (FixtureLooks.Part given in LookOfLights(step))
            {
                if (given.Channel == channel && given.Attribute)
                    return given.Value;
            }

            return null;
        }

        if (!step.GivesLight)
            return null;
        if (!step.IsMemory)
            return step.Number - 1 == channel ? (byte)step.Value : null;

        return _memories[step.Number - 1] is { } stepLook && LookHolds(stepLook, part) ? stepLook[channel] : null;
    }

    // A look holds a part of a light when it gives any of the part's channels a level.
    private static bool LookHolds(byte[] look, int[] part)
    {
        foreach (int channel in part)
        {
            if (look[channel] > 0)
                return true;
        }

        return false;
    }

    // Call with the lock held. A sequence holds a part of a light when one of its steps is a channel
    // of the part, a memory whose look holds the part, or the light itself (or a group it is in)
    // giving the part something (its shutter open, its wheel on a color).
    private bool SequenceHolds(Sequence sequence, int[] part)
    {
        foreach (Step step in sequence.Steps)
        {
            if (!step.GivesLight)
                continue;

            bool holds = step.IsLights
                ? LookOfLights(step).Any(given => given.Attribute && Array.IndexOf(part, given.Channel) >= 0)
                : step.IsMemory
                    ? _memories[step.Number - 1] is { } look && LookHolds(look, part)
                    : Array.IndexOf(part, step.Number - 1) >= 0;
            if (holds)
                return true;
        }

        return false;
    }
}
