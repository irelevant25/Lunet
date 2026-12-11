using System.Globalization;
using System.Text.Json;
using DmxBox.Server.Stage;

namespace DmxBox.Server.Library;

/// <summary>
/// A light of the Open Fixture Library (its fixture format, JSON) made into the desk's kinds of channels,
/// one list per mode: each channel with its letter, the channel it is the fine part of, and what it does
/// at its values. The same as the page made of it before Lunet carried the library (fixture-library.ts).
/// </summary>
/// <remarks>
/// A mode names its channels by keys: an available channel, a fine channel of one ("Pan fine"), a channel a
/// switching channel stands for, a template channel made for a pixel of a matrix ("Red 3"), or an insert
/// block that stands for the template channels of several pixels; null for a channel that does nothing.
/// </remarks>
internal static class OflReader
{
    /// <summary>What the desk makes of a file of the library.</summary>
    /// <param name="file">The file, as JSON.</param>
    /// <param name="source">Where it is in the library: maker and model as the library names the file, "american-dj/inno-pocket-spot".</param>
    /// <param name="maker">The maker as the library names it: "American DJ".</param>
    public static LibraryLight Read(JsonElement file, string source, string maker)
    {
        var light = new OflFile(file);
        Func<string, Resolved> resolve = Resolver(light);
        var modes = new List<LibraryMode>();
        int index = 0;
        foreach (JsonElement mode in light.Modes)
        {
            index++;
            var keys = new List<string?>();
            foreach (JsonElement entry in Array(mode, "channels"))
            {
                if (entry.ValueKind == JsonValueKind.Object)
                    keys.AddRange(ExpandInsert(light, entry));
                else
                    keys.Add(entry.ValueKind == JsonValueKind.String ? entry.GetString() : null);
            }

            Resolved[] resolved = keys.Select(key => key is null ? new Resolved("Unused", null, null) : resolve(key)).ToArray();
            FixtureChannel[] channels = resolved.Select(channel => ChannelOf(channel, resolved, light)).ToArray();
            string name = Text(mode, "name") is { Length: > 0 } named ? named : Text(mode, "shortName") is { Length: > 0 } shortName ? shortName : $"Mode {index}";
            if (channels.Length > 0)
                modes.Add(new LibraryMode(LibraryText.Clean(name, LibraryLight.MaxText), channels));
        }

        string model = Text(file, "name") is { Length: > 0 } fileName ? fileName : source.Split('/').ElementAtOrDefault(1) ?? source;
        return new LibraryLight(
            LibraryLight.Ofl,
            source,
            LibraryText.Clean(maker, LibraryLight.MaxText),
            LibraryText.Clean(model, LibraryLight.MaxText),
            Array(file, "categories").Where(category => category.ValueKind == JsonValueKind.String).Select(category => category.GetString()!).ToArray(),
            modes.ToArray());
    }

    /// <summary>Where a light that moved or is sold under another name points ("redirectTo"); null for none.</summary>
    public static string? RedirectOf(JsonElement file)
    {
        return Text(file, "redirectTo") is { Length: > 0 } target ? target : null;
    }

    // What a channel of a mode is: its definition, and for a fine channel the key of its coarse one.
    private sealed record Resolved(string Name, OflChannel? Channel, string? Coarse);

    // Finds the definition of a channel key of a mode: an available channel, a fine channel of one, a
    // channel a switching channel stands for, or a template channel made for a pixel.
    private static Func<string, Resolved> Resolver(OflFile file)
    {
        var found = new Dictionary<string, Resolved>(StringComparer.Ordinal);
        void Add(string key, OflChannel channel)
        {
            found[key] = new Resolved(channel.Name ?? key, channel, null);
            foreach (string alias in channel.FineAliases)
                found[alias] = new Resolved(alias, channel, key);
            foreach (OflCapability capability in channel.Capabilities)
            {
                foreach ((string alias, string? target) in capability.SwitchChannels)
                {
                    if (!found.ContainsKey(alias) && !string.IsNullOrEmpty(target))
                        found[alias] = new Resolved(alias, file.Available.GetValueOrDefault(target), null);
                }
            }
        }

        foreach ((string key, OflChannel channel) in file.Available)
            Add(key, channel);
        string[] pixels = [.. PixelKeys(file), .. file.PixelGroups];
        foreach ((string template, JsonElement definition) in file.Templates)
        {
            foreach (string pixel in pixels)
            {
                string key = template.Replace("$pixelKey", pixel, StringComparison.Ordinal);
                if (found.ContainsKey(key))
                    continue; // an available channel overrides the template
                Add(key, new OflChannel(definition, alias => alias.Replace("$pixelKey", pixel, StringComparison.Ordinal)));
            }
        }

        return key => found.TryGetValue(key, out Resolved? resolved) ? resolved : new Resolved(key, null, null);
    }

    // The channel keys a matrix insert block of a mode stands for.
    private static IEnumerable<string> ExpandInsert(OflFile file, JsonElement insert)
    {
        if (Text(insert, "insert") != "matrixChannels")
            return [];

        string[] pixels;
        JsonElement repeat = insert.TryGetProperty("repeatFor", out JsonElement repeatFor) ? repeatFor : default;
        if (repeat.ValueKind == JsonValueKind.Array)
            pixels = repeat.EnumerateArray().Where(pixel => pixel.ValueKind == JsonValueKind.String).Select(pixel => pixel.GetString()!).ToArray();
        else
        {
            string how = repeat.ValueKind == JsonValueKind.String ? repeat.GetString()! : "";
            pixels = how switch
            {
                "eachPixelGroup" => file.PixelGroups,
                "eachPixelABC" => [.. PixelKeys(file).Order(NaturalOrder.Instance)],
                _ => PixelKeys(file, how.Replace("eachPixel", "", StringComparison.Ordinal)),
            };
        }

        string[] templates = Array(insert, "templateChannels").Where(template => template.ValueKind == JsonValueKind.String).Select(template => template.GetString()!).ToArray();
        static string Made(string template, string pixel) => template.Replace("$pixelKey", pixel, StringComparison.Ordinal);
        return Text(insert, "channelOrder") == "perChannel"
            ? templates.SelectMany(template => pixels.Select(pixel => Made(template, pixel)))
            : pixels.SelectMany(pixel => templates.Select(template => Made(template, pixel)));
    }

    /// <summary>
    /// The pixel keys of a matrix, in the order of <paramref name="axes"/> ("XYZ": along x first, then y,
    /// then z, as a book is read). From "pixelCount" they are numbers along the one axis that has more than
    /// one pixel ("1", "2"), else "(x, y)" or "(x, y, z)".
    /// </summary>
    private static string[] PixelKeys(OflFile file, string axes = "XYZ")
    {
        if (file.Matrix is not JsonElement matrix)
            return [];

        var cells = new List<(string Key, int X, int Y, int Z)>();
        if (matrix.TryGetProperty("pixelKeys", out JsonElement planes) && planes.ValueKind == JsonValueKind.Array)
        {
            int z = 0;
            foreach (JsonElement plane in planes.EnumerateArray())
            {
                int y = 0;
                foreach (JsonElement row in Items(plane))
                {
                    int x = 0;
                    foreach (JsonElement key in Items(row))
                    {
                        if (key.ValueKind == JsonValueKind.String && key.GetString() is { Length: > 0 } name)
                            cells.Add((name, x, y, z));
                        x++;
                    }

                    y++;
                }

                z++;
            }
        }
        else if (matrix.TryGetProperty("pixelCount", out JsonElement count) && count.ValueKind == JsonValueKind.Array)
        {
            int[] sizes = count.EnumerateArray().Select(size => size.TryGetInt32(out int number) ? number : 1).ToArray();
            int nx = sizes.ElementAtOrDefault(0) is > 0 and var sx ? sx : 1;
            int ny = sizes.ElementAtOrDefault(1) is > 0 and var sy ? sy : 1;
            int nz = sizes.ElementAtOrDefault(2) is > 0 and var sz ? sz : 1;
            int dimensions = new[] { nx, ny, nz }.Count(size => size > 1);
            for (int z = 1; z <= nz; z++)
            {
                for (int y = 1; y <= ny; y++)
                {
                    for (int x = 1; x <= nx; x++)
                    {
                        string key = dimensions <= 1 ? $"{(nx > 1 ? x : ny > 1 ? y : z)}"
                            : dimensions == 3 ? $"({x}, {y}, {z})"
                            : nz == 1 ? $"({x}, {y})"
                            : ny == 1 ? $"({x}, {z})"
                            : $"({y}, {z})";
                        cells.Add((key, x, y, z));
                    }
                }
            }
        }

        // The last letter of the axes changes slowest: "XYZ" sorts by z, then y, then x.
        char[] order = axes.ToLowerInvariant().Reverse().Where(axis => axis is 'x' or 'y' or 'z').ToArray();
        static int Of((string Key, int X, int Y, int Z) cell, char axis) => axis switch { 'x' => cell.X, 'y' => cell.Y, _ => cell.Z };
        IOrderedEnumerable<(string Key, int X, int Y, int Z)>? sorted = null;
        foreach (char axis in order)
            sorted = sorted is null ? cells.OrderBy(cell => Of(cell, axis)) : sorted.ThenBy(cell => Of(cell, axis));
        return (sorted ?? (IEnumerable<(string Key, int X, int Y, int Z)>)cells).Select(cell => cell.Key).ToArray();
    }

    // A channel of a mode as the desk keeps it: its name, its letter, the channel it is the fine part
    // of, and what it does at its values.
    private static FixtureChannel ChannelOf(Resolved resolved, Resolved[] mode, OflFile file)
    {
        string name = LibraryText.Clean(resolved.Name, LibraryLight.MaxName);
        if (resolved.Channel is null)
            return new FixtureChannel(name, "X") { Fine = null, Ranges = [] };
        if (resolved.Coarse is not null)
        {
            int coarse = System.Array.FindIndex(mode, other => other.Coarse is null && ReferenceEquals(other.Channel, resolved.Channel));
            return new FixtureChannel(name, coarse >= 0 ? "F" : "X") { Fine = coarse >= 0 ? coarse : null, Ranges = [] };
        }

        return new FixtureChannel(name, CodeOf(resolved.Channel.Capabilities)) { Fine = null, Ranges = RangesOf(resolved.Channel, file, resolved.Name) };
    }

    private static readonly Dictionary<string, string> ColorCodes = new(StringComparer.Ordinal)
    {
        ["Red"] = "R",
        ["Green"] = "G",
        ["Blue"] = "B",
        ["White"] = "W",
        ["Warm White"] = "W",
        ["Cold White"] = "W",
        ["Amber"] = "A",
        ["UV"] = "U",
    };

    // The letter of a channel by what it does: a dimmer (also a shutter that dims), a color, a pan,
    // a tilt, a shutter or strobe; X for anything else.
    private static string CodeOf(OflCapability[] capabilities)
    {
        var types = capabilities.Select(capability => capability.Type).ToHashSet(StringComparer.Ordinal);
        if (types.Contains("Intensity"))
            return "D";
        string? color = capabilities.FirstOrDefault(capability => capability.Type == "ColorIntensity")?.Color;
        if (!string.IsNullOrEmpty(color))
            return ColorCodes.GetValueOrDefault(color, "X");
        if (types.Contains("Pan") || types.Contains("PanContinuous"))
            return "P";
        if (types.Contains("Tilt") || types.Contains("TiltContinuous"))
            return "T";
        if (types.Contains("ShutterStrobe") || types.Contains("StrobeSpeed") || types.Contains("StrobeDuration"))
            return "S";
        return "X";
    }

    // What a channel that does several things does at its values; none for one that simply goes
    // from 0 to full. Values of a 16-bit channel are given in 16 bits: the coarse channel's are their top part.
    private static FixtureRange[] RangesOf(OflChannel channel, OflFile file, string key)
    {
        OflCapability[] capabilities = channel.Capabilities;
        if (capabilities.Length < 2)
            return [];

        int bytes = channel.Resolution switch
        {
            "8bit" => 1,
            "16bit" => 2,
            "24bit" => 3,
            _ => 1 + channel.FineAliases.Length,
        };
        double shift = Math.Pow(256, bytes - 1);
        return capabilities
            .Where(capability => capability.Range is not null)
            .Take(FixtureChannel.MaxRanges)
            .Select(capability =>
            {
                (double from, double to) = capability.Range!.Value;
                OflSlot[] slots = SlotOf(capability, file, key);
                int low = (int)Math.Min(255, Math.Max(0, Math.Floor(from / shift)));
                int high = (int)Math.Min(255, Math.Max(0, Math.Floor(to / shift)));
                return new FixtureRange(low, Math.Max(low, high), LibraryText.Clean(LabelOf(capability, slots), LibraryLight.MaxName))
                {
                    Color = ColorOf(capability, slots),
                };
            })
            .ToArray();
    }

    // The slot of a wheel a capability chooses; for one between two slots, both.
    private static OflSlot[] SlotOf(OflCapability capability, OflFile file, string key)
    {
        if (capability.SlotNumber is not double number)
            return [];

        OflSlot[] slots = file.Wheel(capability.Wheel ?? key);
        OflSlot? first = slots.ElementAtOrDefault((int)Math.Floor(number) - 1);
        OflSlot? second = number == Math.Floor(number) ? null : slots.ElementAtOrDefault((int)Math.Ceiling(number) - 1);
        return new[] { first, second }.Where(slot => slot is not null).Select(slot => slot!).ToArray();
    }

    private static string SlotName(OflSlot slot)
    {
        if (!string.IsNullOrEmpty(slot.Name))
            return slot.Name;
        if (slot.Type == "Gobo" && !string.IsNullOrEmpty(slot.Resource))
            return LibraryText.Words(slot.Resource.Split('/').Last() is { Length: > 0 } last ? last : "Gobo");
        return slot.Type;
    }

    // What a capability does, in a few words: a slot of a wheel, a shutter effect (random, and how
    // fast: "Random strobe", "Pulse, slow to fast"), an effect, or what its type and comment say.
    private static string LabelOf(OflCapability capability, OflSlot[] slots)
    {
        string comment = string.IsNullOrEmpty(capability.Comment) ? "" : $" ({capability.Comment})";
        string speed = SpeedOf(capability);
        switch (capability.Type)
        {
            case "WheelSlot":
                return slots.Length > 0 ? string.Join(" / ", slots.Select(SlotName)) : $"Slot {Number(capability.SlotNumber)}";
            case "WheelShake":
                return $"Shake {string.Join(" / ", slots.Select(SlotName))}".Trim();
            case "WheelRotation":
            case "WheelSlotRotation":
                return $"Rotation{speed}{comment}";
            case "ShutterStrobe":
            {
                string effect = string.IsNullOrEmpty(capability.ShutterEffect) ? "Shutter" : LibraryText.Words(capability.ShutterEffect);
                return $"{(capability.RandomTiming ? $"Random {effect.ToLowerInvariant()}" : effect)}{speed}{comment}";
            }
            case "NoFunction":
                return capability.Comment ?? "No function";
            case "Effect":
                return $"{capability.EffectName ?? capability.EffectPreset ?? $"Effect{comment}"}{speed}";
            case "Maintenance":
            case "Generic":
            case "ColorPreset":
                return capability.Comment ?? LibraryText.Words(capability.Type);
            default:
                return $"{LibraryText.Words(capability.Type)}{speed}{comment}";
        }
    }

    // How fast a capability goes, after a comma: ", slow to fast", ", 1Hz to 20Hz"; nothing when the file does not say.
    private static string SpeedOf(OflCapability capability)
    {
        if (!string.IsNullOrEmpty(capability.SpeedStart) && !string.IsNullOrEmpty(capability.SpeedEnd))
            return $", {capability.SpeedStart} to {capability.SpeedEnd}";
        return string.IsNullOrEmpty(capability.Speed) ? "" : $", {capability.Speed}";
    }

    // The color a capability gives: a color of a wheel slot, or a preset color.
    private static string? ColorOf(OflCapability capability, OflSlot[] slots)
    {
        string? color = capability.Type == "WheelSlot" && slots.Length == 1 ? slots[0].Colors.FirstOrDefault()
            : capability.Type == "ColorPreset" ? capability.Colors.FirstOrDefault()
            : null;
        return LibraryText.IsColor(color) ? color!.ToLowerInvariant() : null;
    }

    // A number as JavaScript writes it: 2, 2.5.
    private static string Number(double? number)
    {
        return number is double value ? value.ToString(CultureInfo.InvariantCulture) : "";
    }

    private static IEnumerable<JsonElement> Array(JsonElement element, string name)
    {
        return element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out JsonElement found) && found.ValueKind == JsonValueKind.Array
            ? found.EnumerateArray()
            : [];
    }

    private static IEnumerable<JsonElement> Items(JsonElement element)
    {
        return element.ValueKind == JsonValueKind.Array ? element.EnumerateArray() : [];
    }

    private static string Text(JsonElement element, string name)
    {
        return element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out JsonElement found) && found.ValueKind == JsonValueKind.String
            ? found.GetString() ?? ""
            : "";
    }

    private static string? OptionalText(JsonElement element, string name)
    {
        return element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out JsonElement found) && found.ValueKind == JsonValueKind.String
            ? found.GetString()
            : null;
    }

    // ---------------------------------------------------------------- what the reader keeps of a file

    // The parts of the file a light is made from.
    private sealed class OflFile
    {
        private readonly Dictionary<string, OflSlot[]> _wheels = new(StringComparer.Ordinal);

        public OflFile(JsonElement file)
        {
            if (file.ValueKind == JsonValueKind.Object && file.TryGetProperty("availableChannels", out JsonElement available) && available.ValueKind == JsonValueKind.Object)
            {
                foreach (JsonProperty channel in available.EnumerateObject())
                    Available[channel.Name] = new OflChannel(channel.Value, null);
            }

            if (file.ValueKind == JsonValueKind.Object && file.TryGetProperty("templateChannels", out JsonElement templates) && templates.ValueKind == JsonValueKind.Object)
            {
                foreach (JsonProperty template in templates.EnumerateObject())
                    Templates.Add((template.Name, template.Value));
            }

            if (file.ValueKind == JsonValueKind.Object && file.TryGetProperty("matrix", out JsonElement matrix) && matrix.ValueKind == JsonValueKind.Object)
            {
                Matrix = matrix;
                if (matrix.TryGetProperty("pixelGroups", out JsonElement groups) && groups.ValueKind == JsonValueKind.Object)
                    PixelGroups = groups.EnumerateObject().Select(group => group.Name).ToArray();
            }

            if (file.ValueKind == JsonValueKind.Object && file.TryGetProperty("wheels", out JsonElement wheels) && wheels.ValueKind == JsonValueKind.Object)
            {
                foreach (JsonProperty wheel in wheels.EnumerateObject())
                    _wheels[wheel.Name] = Array(wheel.Value, "slots").Select(slot => new OflSlot(slot)).ToArray();
            }

            Modes = Array(file, "modes").Where(mode => mode.ValueKind == JsonValueKind.Object).ToArray();
        }

        public Dictionary<string, OflChannel> Available { get; } = new(StringComparer.Ordinal);

        public List<(string Name, JsonElement Definition)> Templates { get; } = [];

        public JsonElement? Matrix { get; }

        public string[] PixelGroups { get; } = [];

        public JsonElement[] Modes { get; }

        public OflSlot[] Wheel(string name) => _wheels.GetValueOrDefault(name, []);
    }

    // A channel of the file; a template channel is made into one for each pixel, its fine aliases with the pixel's key.
    private sealed class OflChannel
    {
        public OflChannel(JsonElement channel, Func<string, string>? alias)
        {
            Name = OptionalText(channel, "name");
            FineAliases = Array(channel, "fineChannelAliases")
                .Where(item => item.ValueKind == JsonValueKind.String)
                .Select(item => alias is null ? item.GetString()! : alias(item.GetString()!))
                .ToArray();
            Resolution = OptionalText(channel, "dmxValueResolution");
            if (channel.ValueKind == JsonValueKind.Object && channel.TryGetProperty("capabilities", out JsonElement many) && many.ValueKind == JsonValueKind.Array)
                Capabilities = many.EnumerateArray().Where(item => item.ValueKind == JsonValueKind.Object).Select(item => new OflCapability(item)).ToArray();
            else if (channel.ValueKind == JsonValueKind.Object && channel.TryGetProperty("capability", out JsonElement one) && one.ValueKind == JsonValueKind.Object)
                Capabilities = [new OflCapability(one)];
            else
                Capabilities = [];
        }

        public string? Name { get; }

        public string[] FineAliases { get; }

        public string? Resolution { get; }

        public OflCapability[] Capabilities { get; }
    }

    private sealed class OflCapability
    {
        public OflCapability(JsonElement capability)
        {
            Type = Text(capability, "type");
            if (capability.TryGetProperty("dmxRange", out JsonElement range) && range.ValueKind == JsonValueKind.Array && range.GetArrayLength() == 2
                && range[0].TryGetDouble(out double from) && range[1].TryGetDouble(out double to))
            {
                Range = (from, to);
            }

            Comment = OptionalText(capability, "comment");
            Color = OptionalText(capability, "color");
            Colors = Array(capability, "colors").Where(item => item.ValueKind == JsonValueKind.String).Select(item => item.GetString()!).ToArray();
            Wheel = OptionalText(capability, "wheel");
            if (capability.TryGetProperty("slotNumber", out JsonElement slot) && slot.TryGetDouble(out double number))
                SlotNumber = number;
            ShutterEffect = OptionalText(capability, "shutterEffect");
            RandomTiming = capability.TryGetProperty("randomTiming", out JsonElement random) && random.ValueKind == JsonValueKind.True;
            Speed = OptionalText(capability, "speed");
            SpeedStart = OptionalText(capability, "speedStart");
            SpeedEnd = OptionalText(capability, "speedEnd");
            EffectName = OptionalText(capability, "effectName");
            EffectPreset = OptionalText(capability, "effectPreset");
            if (capability.TryGetProperty("switchChannels", out JsonElement switches) && switches.ValueKind == JsonValueKind.Object)
            {
                SwitchChannels = switches.EnumerateObject()
                    .Select(pair => (pair.Name, pair.Value.ValueKind == JsonValueKind.String ? pair.Value.GetString() : null))
                    .ToArray();
            }
        }

        public string Type { get; }

        public (double From, double To)? Range { get; }

        public string? Comment { get; }

        public string? Color { get; }

        public string[] Colors { get; }

        public string? Wheel { get; }

        public double? SlotNumber { get; }

        public string? ShutterEffect { get; }

        public bool RandomTiming { get; }

        public string? Speed { get; }

        public string? SpeedStart { get; }

        public string? SpeedEnd { get; }

        public string? EffectName { get; }

        public string? EffectPreset { get; }

        public (string Alias, string? Target)[] SwitchChannels { get; } = [];
    }

    private sealed class OflSlot
    {
        public OflSlot(JsonElement slot)
        {
            Type = Text(slot, "type");
            Name = OptionalText(slot, "name");
            Colors = Array(slot, "colors").Where(item => item.ValueKind == JsonValueKind.String).Select(item => item.GetString()!).ToArray();
            Resource = OptionalText(slot, "resource");
        }

        public string Type { get; }

        public string? Name { get; }

        public string[] Colors { get; }

        public string? Resource { get; }
    }
}

/// <summary>Texts with numbers in them in the order people count: "2" before "10", "(1, 2)" before "(1, 10)".</summary>
internal sealed class NaturalOrder : IComparer<string>
{
    public static readonly NaturalOrder Instance = new();

    public int Compare(string? a, string? b)
    {
        a ??= "";
        b ??= "";
        int i = 0;
        int j = 0;
        while (i < a.Length && j < b.Length)
        {
            if (char.IsAsciiDigit(a[i]) && char.IsAsciiDigit(b[j]))
            {
                int startA = i;
                int startB = j;
                while (i < a.Length && char.IsAsciiDigit(a[i]))
                    i++;
                while (j < b.Length && char.IsAsciiDigit(b[j]))
                    j++;
                string numberA = a[startA..i].TrimStart('0');
                string numberB = b[startB..j].TrimStart('0');
                int byLength = numberA.Length.CompareTo(numberB.Length);
                if (byLength != 0)
                    return byLength;
                int byDigits = string.CompareOrdinal(numberA, numberB);
                if (byDigits != 0)
                    return byDigits;
                continue;
            }

            int byLetter = char.ToLowerInvariant(a[i]).CompareTo(char.ToLowerInvariant(b[j]));
            if (byLetter != 0)
                return byLetter;
            i++;
            j++;
        }

        return (a.Length - i).CompareTo(b.Length - j);
    }
}
