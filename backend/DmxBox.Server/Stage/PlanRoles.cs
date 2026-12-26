namespace DmxBox.Server.Stage;

/// <summary>
/// What the stage plan says about the channels of its lights, for the output.
/// </summary>
/// <remarks>
/// <para>
/// A channel gives light when it is a dimmer (D) or a color (R G B W A U) of a light, a channel of
/// a device that gives no light (a hazer: no dimmer, color, pan or tilt), or no light's channel at
/// all. For these the highest level wins, and the master, blackout, a solo and a light's limit act
/// on them, as always.
/// </para>
/// <para>
/// Every other channel of a light that gives light is an attribute of it: a pan, a tilt, a wheel,
/// a shutter, a mode, a fine channel. An attribute keeps its value through the master, blackout and
/// a solo (the light goes dark, the moving head does not move), but for the shutter of a light without
/// dimmer and color, which Black out and the master at zero close (<see cref="Shutters"/>); the fader or memory that took
/// it last gives it: latest takes precedence, for each part of a light on its own (where it points,
/// its color wheel, the rest), see Desk.Attributes.cs.
/// </para>
/// </remarks>
internal sealed class PlanRoles
{
    /// <summary>The roles on a plan without lights: every channel gives light.</summary>
    public static PlanRoles None { get; } = new(StagePlan.Empty);

    // The letters of channels that give light.
    private const string LightLetters = "DRGBWAU";

    /// <summary>Works out the roles of the channels of a plan's lights.</summary>
    /// <param name="plan">A plan as <see cref="StagePlan.Checked"/> keeps it.</param>
    public PlanRoles(StagePlan plan)
    {
        var attributeParts = new List<int[]>();
        var limits = new List<LimitRule>();
        var axisLimits = new List<AxisLimit>();
        var axisHomes = new List<AxisHome>();
        var axisTurns = new List<AxisTurn>();
        var curves = new List<CurveRule>();
        var tops = new List<TopRule>();
        var shutters = new List<ShutterRule>();
        foreach (StageLight light in plan.Lights)
        {
            int first = light.Address - 1;
            string letters = light.Channels;
            int[] channels = [.. Enumerable.Range(first, letters.Length)];

            // a channel of its kind that gives light only up to a value of its own (FixtureChannel.Top)
            FixtureType? kind = light.Type is int typeId ? plan.Types.FirstOrDefault(each => each.Id == typeId) : null;
            for (int offset = 0; offset < letters.Length; offset++)
            {
                if (KindOf(kind, offset)?.Top is int top && first + offset < Desk.MaxChannels)
                    tops.Add(new TopRule(first + offset, top));
            }

            bool device = IsDevice(letters);

            // a light that has only its shutter to go dark by (a scanner, a discharge head: no dimmer, no color): Black
            // out, and the master at zero, close it (a shutter of letters at 0; one of the library at its "Closed")
            if (!device && !letters.Any(letter => LightLetters.Contains(letter)))
            {
                for (int offset = 0; offset < letters.Length && first + offset < Desk.MaxChannels; offset++)
                {
                    if (letters[offset] != 'S')
                        continue;

                    if (KindOf(kind, offset) is not { } channel)
                        shutters.Add(new ShutterRule(first + offset, 0));
                    else if (channel.Ranges.FirstOrDefault(range => range.Label.StartsWith("Closed", StringComparison.OrdinalIgnoreCase)) is { } closed)
                        shutters.Add(new ShutterRule(first + offset, (byte)Math.Clamp(closed.From, 0, 255)));
                }
            }
            int[] attributes = device ? [] : [.. channels.Where(channel => !LightLetters.Contains(letters[channel - first]))];
            if (attributes.Length > 0)
            {
                foreach (int channel in attributes)
                    Attribute[channel] = true;
                FixtureType? type = light.Type is int id ? plan.Types.FirstOrDefault(kind => kind.Id == id) : null;
                attributeParts.AddRange(AttributePartsOf(light, type, attributes));

                // a fine channel and the one it refines; what jumps when it fades: all but where the light points
                foreach (int channel in attributes)
                {
                    int offset = channel - first;
                    int coarse = letters[offset] == 'F' ? CoarseOf(letters, offset, KindOf(type, offset)) : offset;
                    if (coarse != offset && coarse >= 0)
                    {
                        CoarseOfFine[channel] = first + coarse;
                        FineOfCoarse[first + coarse] = channel;
                    }

                    Jumps[channel] = PartOf(letters, coarse, KindOf(type, coarse)) != 0;
                }
            }

            if (light.Limit < StageLight.NoLimit)
                limits.Add(LimitRule.For(light, device));

            if (light.HasAxisLimits)
            {
                FixtureType? type = light.Type is int id ? plan.Types.FirstOrDefault(kind => kind.Id == id) : null;
                axisLimits.AddRange(AxisLimit.For(light, type));
            }

            if (light.HasHome)
            {
                FixtureType? type = light.Type is int id ? plan.Types.FirstOrDefault(kind => kind.Id == id) : null;
                axisHomes.AddRange(AxisHome.For(light, type));
            }

            if (light.HasAxisTurns)
            {
                FixtureType? type = light.Type is int id ? plan.Types.FirstOrDefault(kind => kind.Id == id) : null;
                if (AxisTurn.For(light, type) is { } turn)
                    axisTurns.Add(turn);
            }

            foreach (ChannelCurve curve in light.Curves ?? [])
                curves.Add(new CurveRule(light.Address - 1 + curve.Channel - 1, curve.Kind == ChannelCurve.Switch, (int)Math.Round(curve.Percent * 255 / 100.0)));
        }

        AttributeParts = [.. attributeParts];
        Limits = [.. limits];
        AxisLimits = [.. axisLimits];
        AxisHomes = [.. axisHomes];
        AxisTurns = [.. axisTurns];
        Curves = [.. curves];
        Tops = [.. tops];
        Shutters = [.. shutters];
    }

    /// <summary>
    /// The shutters of the lights that go dark by their shutter alone (no dimmer, no color), with the value that closes
    /// each: Black out and the master at zero put them there.
    /// </summary>
    public ShutterRule[] Shutters { get; }

    /// <summary>The channels that give light only up to a value of their own: the last step of what goes out spreads them over it.</summary>
    public TopRule[] Tops { get; }

    /// <summary>The pans and tilts held between limits of their lights: applied last of all to what goes out.</summary>
    public AxisLimit[] AxisLimits { get; }

    /// <summary>The pans and tilts that rest at a home of their lights while nothing gives them anything.</summary>
    public AxisHome[] AxisHomes { get; }

    /// <summary>The heads whose pan or tilt turns the other way round, or whose two swap: applied on the way out, after the limits.</summary>
    public AxisTurn[] AxisTurns { get; }

    /// <summary>The channels that switch or keep a floor: applied on the way out, after the turns.</summary>
    public CurveRule[] Curves { get; }

    /// <summary>For each channel (channel 1 at index 0): true for an attribute of a light, false for a channel that gives light.</summary>
    public bool[] Attribute { get; } = new bool[Desk.MaxChannels];

    /// <summary>For each channel (channel 1 at index 0): the channel a fine channel refines, as an index; -1 for any other.</summary>
    public int[] CoarseOfFine { get; } = [.. Enumerable.Repeat(-1, Desk.MaxChannels)];

    /// <summary>For each channel (channel 1 at index 0): its fine channel, as an index; -1 for one without.</summary>
    public int[] FineOfCoarse { get; } = [.. Enumerable.Repeat(-1, Desk.MaxChannels)];

    /// <summary>
    /// For each channel (channel 1 at index 0): true for an attribute that jumps where a fade would take it, as on
    /// a lighting console: a wheel of colors or gobos, a shutter, a mode, everything but where a light points.
    /// </summary>
    public bool[] Jumps { get; } = new bool[Desk.MaxChannels];

    /// <summary>
    /// The attributes of the lights in their parts, each a list of channels (channel 1 at 0): latest
    /// takes precedence for every part on its own (<see cref="AttributePartsOf"/>). Empty for a plan
    /// without attributes.
    /// </summary>
    public int[][] AttributeParts { get; }

    /// <summary>What the limits of the lights with one below 100 % do.</summary>
    public LimitRule[] Limits { get; }

    /// <summary>True for the letters of a light that gives no light: no dimmer, no color, no pan or tilt (a hazer).</summary>
    public static bool IsDevice(string letters)
    {
        return !letters.Any(letter => LightLetters.Contains(letter) || letter is 'P' or 'T');
    }

    /// <summary>
    /// The parts of a light's attributes that latest takes precedence for each on its own, as on a
    /// lighting console: where it points (the pan and the tilt), its color (a wheel of colors, from
    /// the library), and the rest (a shutter, a gobo, a prism ...). A fine channel goes with the
    /// channel it refines. A memory of a position and a memory of a color then play together.
    /// </summary>
    /// <param name="light">The light.</param>
    /// <param name="type">Its kind from the library; null for a light of letters.</param>
    /// <param name="attributes">Its attributes, as channels (channel 1 at 0).</param>
    /// <returns>The parts it has, in that order, each a list of channels.</returns>
    internal static int[][] AttributePartsOf(StageLight light, FixtureType? type, int[] attributes)
    {
        int first = light.Address - 1;
        string letters = light.Channels;
        List<int>[] parts = [[], [], []];   // where it points, its color, the rest
        foreach (int channel in attributes)
        {
            int offset = channel - first;
            int coarse = letters[offset] == 'F' ? CoarseOf(letters, offset, KindOf(type, offset)) : offset;
            parts[PartOf(letters, coarse, KindOf(type, coarse))].Add(channel);
        }

        return [.. parts.Where(part => part.Count > 0).Select(part => part.ToArray())];
    }

    // The part of a channel (its place from the address; -1 for none): 0 where the light points
    // (a pan, a tilt), 1 its color (a channel with colors among its ranges: a wheel), 2 the rest.
    private static int PartOf(string letters, int offset, FixtureChannel? kind)
    {
        if (offset < 0)
            return 2;
        if (letters[offset] is 'P' or 'T')
            return 0;

        return kind?.Ranges.Any(range => range.Color is not null) == true ? 1 : 2;
    }

    // What the library says about the channel at "offset"; null for a light of letters.
    private static FixtureChannel? KindOf(FixtureType? type, int offset)
    {
        return type is not null && offset >= 0 && offset < type.Channels.Length ? type.Channels[offset] : null;
    }

    // The channel a fine channel refines, as a place from the address: the one the library names, or else, for a run of
    // fine channels, the channels right before the run in the same order (PTFF: the first F the pan's, the second the
    // tilt's; PFTF and PTF: the one right before); -1 for none. As fixtures.ts has it.
    internal static int CoarseOf(string letters, int offset, FixtureChannel? kind)
    {
        if (kind?.Fine is int coarse)
            return coarse < letters.Length ? coarse : -1;

        int first = offset;
        while (first > 0 && letters[first - 1] == 'F')
            first--;

        int last = offset;
        while (last + 1 < letters.Length && letters[last + 1] == 'F')
            last++;

        int before = first - 1;   // the last channel before the run
        int paired = before - (last - first) + (offset - first);
        return paired >= 0 && paired <= before && letters[paired] != 'F' ? paired : before;
    }

    /// <summary>
    /// Finds the cells and the dimmers in the letters of a light's channels, as the UI does
    /// (stage-lights.ts): a cell is a run of color letters, a color that comes again starts the
    /// next cell; a D dims the cell it stands in, before or after its colors; one D in a light of
    /// several cells dims all of them.
    /// </summary>
    /// <returns>The color channels of each cell and its own dimmers, and the dimmers of the whole light, as places from the address.</returns>
    public static (List<(List<int> Colors, List<int> Dimmers)> Cells, List<int> Masters) PartsOf(string letters)
    {
        var cells = new List<(List<int> Colors, List<int> Dimmers)>();
        List<int>? colors = null;
        List<int>? dimmers = null;
        var waiting = new List<int>();   // dimmers before the colors of the next cell
        int dimmerCount = 0;

        for (int offset = 0; offset < letters.Length; offset++)
        {
            char letter = letters[offset];
            if (letter is 'R' or 'G' or 'B' or 'W' or 'A' or 'U')
            {
                if (colors is null || colors.Any(place => letters[place] == letter))
                {
                    colors = [];
                    dimmers = waiting;
                    waiting = [];
                    cells.Add((colors, dimmers));
                }

                colors.Add(offset);
            }
            else if (letter == 'D')
            {
                dimmerCount++;
                // After the colors of a cell that has no dimmer yet: that cell's. Otherwise the next one's.
                if (dimmers is { Count: 0 } && waiting.Count == 0)
                    dimmers.Add(offset);
                else
                    waiting.Add(offset);
            }
        }

        if (cells.Count == 0)
            return (cells, waiting);

        cells[^1].Dimmers.AddRange(waiting);   // dimmers after the last colors

        // One dimmer for a light of several cells: it dims them all.
        if (dimmerCount == 1 && cells.Count > 1)
        {
            List<int> master = [.. cells.SelectMany(cell => cell.Dimmers)];
            return ([.. cells.Select(cell => (cell.Colors, new List<int>()))], master);
        }

        return (cells, []);
    }
}

/// <summary>
/// What the limit of a light does: its dimmers, and the channels of a device, stop at the limit;
/// the colors of a cell without a dimmer are dimmed together, so that the color stays.
/// </summary>
/// <param name="Cap">The limit as a level, 0-255.</param>
/// <param name="Stopped">The channels that stop at the limit (channel 1 at 0).</param>
/// <param name="Cells">For each cell without a dimmer: its color channels.</param>
/// <summary>
/// A channel that gives light only up to a value of its own (<see cref="FixtureChannel.Top"/>): its whole way, from 0
/// to full, is spread over 0 to that value, the last step of what goes out.
/// </summary>
/// <param name="Channel">The channel (channel 1 at 0).</param>
/// <param name="Top">The highest value that still gives light, 1 to 254.</param>
/// <summary>The shutter of a light that goes dark by it alone, and the value that closes it.</summary>
/// <param name="Channel">The channel, 0 for channel 1.</param>
/// <param name="Closed">The value that closes it.</param>
internal readonly record struct ShutterRule(int Channel, byte Closed);

internal readonly record struct TopRule(int Channel, int Top)
{
    /// <summary>Spreads the channel in "levels" over 0 to its top.</summary>
    public void Apply(byte[] levels)
    {
        if (Channel < levels.Length)
            levels[Channel] = (byte)Math.Round(levels[Channel] * Top / (double)Desk.MaxLevel, MidpointRounding.AwayFromZero);
    }
}

internal sealed record LimitRule(byte Cap, int[] Stopped, int[][] Cells)
{
    /// <summary>The rule for a light with a limit.</summary>
    /// <param name="light">The light.</param>
    /// <param name="device">True for a light that gives no light: all its channels stop at the limit.</param>
    public static LimitRule For(StageLight light, bool device)
    {
        int first = light.Address - 1;

        // Halves round up, as the UI rounds them, so that both show the same.
        var cap = (byte)Math.Round(light.Limit * Desk.MaxLevel / 100.0, MidpointRounding.AwayFromZero);
        if (device)
            return new LimitRule(cap, [.. Enumerable.Range(first, light.Channels.Length)], []);

        (List<(List<int> Colors, List<int> Dimmers)> cells, List<int> masters) = PlanRoles.PartsOf(light.Channels);
        int[] stopped = [.. masters.Concat(cells.SelectMany(cell => cell.Dimmers)).Select(offset => first + offset)];
        int[][] free = masters.Count > 0
            ? []
            : [.. cells.Where(cell => cell.Dimmers.Count == 0).Select(cell => cell.Colors.Select(offset => first + offset).ToArray())];
        return new LimitRule(cap, stopped, free);
    }

    /// <summary>Holds the light's channels in "levels" to its limit.</summary>
    public void Apply(byte[] levels)
    {
        foreach (int channel in Stopped)
            levels[channel] = Math.Min(levels[channel], Cap);

        foreach (int[] cell in Cells)
        {
            byte strongest = cell.Max(channel => levels[channel]);
            if (strongest <= Cap)
                continue;

            foreach (int channel in cell)
                levels[channel] = (byte)Math.Round(levels[channel] * (double)Cap / strongest, MidpointRounding.AwayFromZero);
        }
    }
}

/// <summary>
/// Where a pan or a tilt of a light rests (<see cref="StageLight.HomePan"/>): the axis (its coarse channel, and its
/// fine one when it has one) goes there while what the faders, memories and sequences give it is 0, coarse and fine.
/// </summary>
/// <param name="Coarse">Its channel (channel 1 at 0).</param>
/// <param name="Fine">Its fine channel; -1 for none.</param>
/// <param name="Value">Where it rests, as a 16-bit value, 0-65535.</param>
internal sealed record AxisHome(int Coarse, int Fine, int Value)
{
    /// <summary>The homes of a light's pan and tilt; none for an axis that rests at 0, or a light without the axis.</summary>
    /// <param name="light">The light, with <see cref="StageLight.HasHome"/>.</param>
    /// <param name="type">Its kind of the library, for its fine channels; null for a light of letters.</param>
    public static IEnumerable<AxisHome> For(StageLight light, FixtureType? type)
    {
        int first = light.Address - 1;
        AxisHome? Of(char letter, int home)
        {
            int coarse = light.Channels.IndexOf(letter);
            if (coarse < 0 || home <= 0)
                return null;

            int fine = type is null ? -1 : Array.FindIndex(type.Channels, channel => channel.Code == "F" && channel.Fine == coarse);
            return new AxisHome(first + coarse, fine >= 0 ? first + fine : -1, (int)Math.Round(home * 65535 / 100.0, MidpointRounding.AwayFromZero));
        }

        if (Of('P', light.HomePan) is { } pan)
            yield return pan;
        if (Of('T', light.HomeTilt) is { } tilt)
            yield return tilt;
    }

    /// <summary>Puts the axis at its home in "levels" where it is 0, coarse and fine: with a fine channel to the 16-bit value, else to the nearest level.</summary>
    /// <returns>True when it was: nothing points the axis, it rests.</returns>
    public bool Apply(byte[] levels)
    {
        if (levels[Coarse] != 0 || (Fine >= 0 && levels[Fine] != 0))
            return false;

        if (Fine >= 0)
        {
            levels[Coarse] = (byte)(Value >> 8);
            levels[Fine] = (byte)(Value & 0xff);
            return true;
        }

        levels[Coarse] = (byte)Math.Round(Value / 257.0, MidpointRounding.AwayFromZero);
        return true;
    }
}

/// <summary>
/// What a pan or tilt limit of a light does: the axis (its coarse channel, and its fine one when it has one)
/// stays between its lower and its upper limit, whatever gave it its value.
/// </summary>
/// <param name="Coarse">Its channel (channel 1 at 0).</param>
/// <param name="Fine">Its fine channel; -1 for none.</param>
/// <param name="Low">The lowest it goes, as a 16-bit value, 0-65535.</param>
/// <param name="High">The highest it goes, as a 16-bit value.</param>
internal sealed record AxisLimit(int Coarse, int Fine, int Low, int High)
{
    /// <summary>The limits of a light's pan and tilt; none for an axis without one, or a light without the axis.</summary>
    /// <param name="light">The light, with <see cref="StageLight.HasAxisLimits"/>.</param>
    /// <param name="type">Its kind of the library, for its fine channels; null for a light of letters.</param>
    public static IEnumerable<AxisLimit> For(StageLight light, FixtureType? type)
    {
        int first = light.Address - 1;
        int FineOf(int coarse) => type is null ? -1 : Array.FindIndex(type.Channels, channel => channel.Code == "F" && channel.Fine == coarse);
        AxisLimit? Of(char letter, int low, int high)
        {
            int coarse = light.Channels.IndexOf(letter);
            if (coarse < 0 || (low <= 0 && high >= StageLight.NoLimit))
                return null;

            int fine = FineOf(coarse);
            return new AxisLimit(first + coarse, fine >= 0 ? first + fine : -1, Sixteen(low), Sixteen(high));
        }

        if (Of('P', light.PanLow, light.PanHigh) is { } pan)
            yield return pan;
        if (Of('T', light.TiltLow, light.TiltHigh) is { } tilt)
            yield return tilt;
    }

    // A per cent of the range as a 16-bit value: 100 is 65535.
    private static int Sixteen(int percent) => (int)Math.Round(percent * 65535 / 100.0, MidpointRounding.AwayFromZero);

    /// <summary>Holds the axis in "levels" between its limits: with a fine channel to the 16-bit value, else to the nearest level of its channel inside them.</summary>
    public void Apply(byte[] levels)
    {
        if (Fine >= 0)
        {
            int value = Math.Clamp((levels[Coarse] << 8) | levels[Fine], Low, High);
            levels[Coarse] = (byte)(value >> 8);
            levels[Fine] = (byte)(value & 0xff);
            return;
        }

        // without a fine channel a level stands for the middle of its 256 values: the first level at or over the
        // lower limit, the last at or under the upper one
        int low = (Low + 255) / 257;
        int high = High / 257;
        levels[Coarse] = (byte)Math.Clamp((int)levels[Coarse], low, Math.Max(low, high));
    }
}

/// <summary>
/// How a head's pan and tilt go out (<see cref="StageLight.PanInvert"/>, <see cref="StageLight.TiltInvert"/>,
/// <see cref="StageLight.SwapPanTilt"/>): swapped first, then each of the head's own channels turned the other way round,
/// in 16 bits where it has a fine channel.
/// </summary>
/// <param name="Pan">The pan's channel (channel 1 at 0).</param>
/// <param name="PanFine">Its fine channel; -1 for none.</param>
/// <param name="Tilt">The tilt's channel.</param>
/// <param name="TiltFine">Its fine channel; -1 for none.</param>
/// <param name="Swap">True: the pan gets the tilt and the other way round.</param>
/// <param name="InvertPan">True: the head's pan channel turns the other way round.</param>
/// <param name="InvertTilt">True: the head's tilt channel turns the other way round.</param>
internal sealed record AxisTurn(int Pan, int PanFine, int Tilt, int TiltFine, bool Swap, bool InvertPan, bool InvertTilt)
{
    /// <summary>The turn of a light's pan and tilt; null for a light without them, or with nothing turned.</summary>
    /// <param name="light">The light.</param>
    /// <param name="type">Its kind of the library, for its fine channels; null for a light of letters.</param>
    public static AxisTurn? For(StageLight light, FixtureType? type)
    {
        int first = light.Address - 1;
        int pan = light.Channels.IndexOf('P'), tilt = light.Channels.IndexOf('T');
        int FineOf(int coarse) => coarse < 0 || type is null ? -1 : Array.FindIndex(type.Channels, channel => channel.Code == "F" && channel.Fine == coarse);
        int At(int offset) => offset < 0 ? -1 : first + offset;
        bool invertPan = light.PanInvert && pan >= 0, invertTilt = light.TiltInvert && tilt >= 0, swap = light.SwapPanTilt && pan >= 0 && tilt >= 0;
        return invertPan || invertTilt || swap
            ? new AxisTurn(At(pan), At(FineOf(pan)), At(tilt), At(FineOf(tilt)), swap, invertPan, invertTilt)
            : null;
    }

    /// <summary>Turns the head's pan and tilt in "levels".</summary>
    public void Apply(byte[] levels)
    {
        int pan = Read(levels, Pan, PanFine), tilt = Read(levels, Tilt, TiltFine);
        if (Swap)
            (pan, tilt) = (tilt, pan);
        if (InvertPan && pan >= 0)
            pan = 65535 - pan;
        if (InvertTilt && tilt >= 0)
            tilt = 65535 - tilt;
        Write(levels, Pan, PanFine, pan);
        Write(levels, Tilt, TiltFine, tilt);
    }

    // An axis as a 16-bit value: with its fine channel, else its level as the whole range has it (255 is 65535); -1 for none.
    private static int Read(byte[] levels, int coarse, int fine)
    {
        if (coarse < 0 || coarse >= levels.Length)
            return -1;
        return fine >= 0 && fine < levels.Length ? (levels[coarse] << 8) | levels[fine] : levels[coarse] * 257;
    }

    private static void Write(byte[] levels, int coarse, int fine, int value)
    {
        if (coarse < 0 || coarse >= levels.Length || value < 0)
            return;
        if (fine >= 0 && fine < levels.Length)
        {
            levels[coarse] = (byte)(value >> 8);
            levels[fine] = (byte)(value & 0xff);
        }
        else
        {
            levels[coarse] = (byte)Math.Round(value / 257.0, MidpointRounding.AwayFromZero);
        }
    }
}

/// <summary>How a channel with a curve goes out (<see cref="StageLight.Curves"/>).</summary>
/// <param name="Channel">The channel (channel 1 at 0).</param>
/// <param name="Switches">True: 0 below half, full from half on.</param>
/// <param name="Floor">Else the level it keeps at least, 0-255.</param>
internal sealed record CurveRule(int Channel, bool Switches, int Floor)
{
    /// <summary>Gives the channel in "levels" its curve.</summary>
    public void Apply(byte[] levels)
    {
        if (Channel < 0 || Channel >= levels.Length)
            return;
        levels[Channel] = Switches
            ? (byte)(levels[Channel] >= 128 ? 255 : 0)
            : (byte)Math.Max(levels[Channel], Floor);
    }
}
