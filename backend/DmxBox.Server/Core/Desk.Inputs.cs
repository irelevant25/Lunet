namespace DmxBox.Server.Core;

/// <summary>
/// The project's inputs (see <see cref="InputPlan"/>): what another console sends by Art-Net or sACN, into universes of
/// the project. The desk keeps the list and the levels that come (<see cref="InputNetwork"/> brings them), and mixes them
/// into what goes out, highest wins. Their light goes through the master, Black out, the light coming back after a restart
/// and the fade as the desk program ends, as the desk's own does: Black out makes the stage dark (the owner's word,
/// 2026-12-22). What is no light (a head's pan and tilt, a wheel) comes as it is, and a parked channel stays parked.
/// </summary>
internal sealed partial class Desk
{
    private InputPlan[] _inputs = [];

    // The levels the inputs give now, by the universe of the project they go into (highest of them wins there).
    private readonly Dictionary<int, byte[]> _inputLevels = [];

    /// <summary>The inputs the project lists; empty for none.</summary>
    public InputPlan[] Inputs
    {
        get
        {
            lock (_lock)
            {
                return _inputs;
            }
        }
    }

    /// <summary>Puts a new list of inputs in place of the project's, as the Outputs tab changed it.</summary>
    /// <param name="inputs">The whole list as it is to be.</param>
    /// <returns>True if it differs from the list the desk had.</returns>
    /// <exception cref="DeskException">Something in the list cannot be used.</exception>
    public bool SetInputs(InputPlan[]? inputs)
    {
        InputPlan[] kept = CheckedInputs(inputs ?? throw new DeskException("The list of inputs is missing."), number => $"Input {number}");
        lock (_lock)
        {
            // as the outputs: wiring, not the show, also while the stack is live
            if (kept.SequenceEqual(_inputs))
                return false;

            _inputs = kept;
            foreach (int universe in _inputLevels.Keys.Where(universe => !kept.Any(input => input.Universe == universe)).ToList())
                _inputLevels.Remove(universe);
            _projectChanges++;
            _outputChanges++;
            return true;
        }
    }

    /// <summary>Checks a list of inputs from a UI or a file: each one, how many, and that none comes twice.</summary>
    /// <param name="inputs">The list.</param>
    /// <param name="name">How the entry with a number, 1 for the first, is called: "Input 2".</param>
    /// <exception cref="DeskException">Something in the list cannot be used.</exception>
    internal static InputPlan[] CheckedInputs(InputPlan?[] inputs, Func<int, string> name)
    {
        if (inputs.Length > InputPlan.MaxInputs)
            throw new DeskException($"A project can have {InputPlan.MaxInputs} inputs, not {inputs.Length}.");
        var kept = new InputPlan[inputs.Length];
        for (int index = 0; index < inputs.Length; index++)
        {
            InputPlan input = inputs[index] ?? throw new DeskException($"{name(index + 1)} is missing.");
            kept[index] = input.Checked(name(index + 1));
            if (kept[..index].Any(other => other.Identity == kept[index].Identity))
                throw new DeskException($"{kept[index].Said} is in the list twice.");
        }

        return kept;
    }

    /// <summary>
    /// The levels the inputs give a universe of the project now (highest of them where several go there), or null when
    /// none gives it anything any more. Called by <see cref="InputNetwork"/> when they change.
    /// </summary>
    /// <param name="universe">The universe of the project, from 1.</param>
    /// <param name="levels">512 levels, or null.</param>
    public void SetInputLevels(int universe, byte[]? levels)
    {
        lock (_lock)
        {
            if (levels is null ? !_inputLevels.Remove(universe) : _inputLevels.TryGetValue(universe, out byte[]? had) && had.AsSpan().SequenceEqual(levels))
                return;
            if (levels is not null)
                _inputLevels[universe] = (byte[])levels.Clone();
            _outputChanges++;
        }
    }

    // Call with the lock held, on the output after the desk's own, its turns and its curves: what the inputs give, highest
    // wins. A channel that gives light (no attribute of a light of the plan, a channel no light has too) goes through the
    // master, Black out, the light coming back after a restart and the fade as Lunet ends; an attribute comes as it is.
    // A shutter that Black out or the master at zero closes (Desk.cs) stays closed. The desk's own rules of its lights
    // (their limits, a dimmer's top, a head's turns, the curves) are not the other console's: they do not apply.
    private void PutInputs(byte[] output, double now)
    {
        if (_inputLevels.Count == 0)
            return;

        bool[] attribute = _roles.Attribute;
        double through = BlackoutFactor(now);
        byte share = (byte)Math.Round(through * MaxLevel);
        byte comeBack = ComeBackShare(now);
        byte goOut = GoOutShare(now);
        HashSet<int>? closed = (_blackout && through == 0) || _master == 0
            ? [.. _roles.Shutters.Select(shutter => shutter.Channel)]
            : null;
        foreach ((int universe, byte[] levels) in _inputLevels)
        {
            int start = (universe - 1) * UniverseSize;
            for (int channel = 0; channel < UniverseSize && channel < levels.Length && start + channel < output.Length; channel++)
            {
                int index = start + channel;
                byte level = levels[channel];
                if (level == 0 || closed?.Contains(index) == true)
                    continue;
                if (!attribute[index])
                    level = through <= 0 ? (byte)0 : Scale(Scale(Scale(Scale(level, _master), share), comeBack), goOut);
                if (level > output[index])
                    output[index] = level;
            }
        }
    }
}
