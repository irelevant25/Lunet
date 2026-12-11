using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using DmxBox.Server.Stage;

namespace DmxBox.Server.Library;

/// <summary>
/// A light of the library of QLC+ (a .qxf file, XML) made into the desk's kinds of channels, one list per
/// mode: as <see cref="OflReader"/> does with the other library, and as the page did before Lunet carried
/// the library (qlc-library.ts). Newer files say of each channel what it is (Preset); older ones give its
/// group, its byte (1 for the fine part) and, for an intensity, its colour.
/// </summary>
internal static partial class QlcReader
{
    /// <summary>The most characters a file of a light can have: the biggest of the library have about a million.</summary>
    public const int MaxCharacters = 8_000_000;

    /// <summary>What the desk makes of a file of the library.</summary>
    /// <param name="xml">The file.</param>
    /// <param name="source">Where it is: "qlcplus:American_DJ/American-DJ-Dotz-Bar-1.4.qxf".</param>
    /// <exception cref="DeskException">The file cannot be read.</exception>
    public static LibraryLight Read(string xml, string source)
    {
        XElement root = Parse(xml);
        var definitions = new Dictionary<string, QlcChannel>(StringComparer.Ordinal);
        foreach (XElement channel in Elements(root, "Channel"))
        {
            QlcChannel read = ChannelOf(channel);
            if (read.Name.Length > 0 && !definitions.ContainsKey(read.Name))
                definitions[read.Name] = read;
        }

        var modes = new List<LibraryMode>();
        int index = 0;
        foreach (XElement mode in Elements(root, "Mode"))
        {
            index++;
            string[] names = Elements(mode, "Channel")
                .Select(entry => (Number: Real(entry.Attribute("Number")?.Value, 0), Name: entry.Value.Trim()))
                .OrderBy(entry => entry.Number)
                .Select(entry => entry.Name)
                .ToArray();
            QlcChannel?[] resolved = names.Select(name => definitions.GetValueOrDefault(name)).ToArray();
            FixtureChannel[] channels = resolved.Select((channel, at) => DeskChannel(channel, names[at], resolved)).ToArray();
            string name = mode.Attribute("Name")?.Value is { Length: > 0 } named ? named : $"Mode {index}";
            if (channels.Length > 0)
                modes.Add(new LibraryMode(LibraryText.Clean(name, LibraryLight.MaxText), channels));
        }

        string type = TextOf(root, "Type");
        string folder = source.StartsWith(LibraryLight.QlcPrefix, StringComparison.Ordinal)
            ? source[LibraryLight.QlcPrefix.Length..].Split('/')[0].Replace('_', ' ')
            : "";
        string maker = TextOf(root, "Manufacturer") is { Length: > 0 } manufacturer ? manufacturer : folder;
        string model = TextOf(root, "Model") is { Length: > 0 } named2 ? named2 : "Light";
        return new LibraryLight(
            LibraryLight.Qlc,
            source,
            LibraryText.Clean(maker, LibraryLight.MaxText),
            LibraryText.Clean(model, LibraryLight.MaxText),
            type.Length > 0 ? [type] : [],
            modes.ToArray());
    }

    // What the desk reads of a channel of the file.
    private sealed record QlcChannel(string Name, string Preset, string Group, int Byte, string Colour, QlcCapability[] Capabilities);

    private sealed record QlcCapability(double Min, double Max, string Preset, string Text, string? Color);

    // The desk's letter for a channel by what QLC+ says it is; a fine channel by the one it is the fine part of.
    private static readonly Dictionary<string, string> PresetCodes = new(StringComparer.Ordinal)
    {
        ["IntensityMasterDimmer"] = "D",
        ["IntensityDimmer"] = "D",
        ["IntensityRed"] = "R",
        ["IntensityGreen"] = "G",
        ["IntensityBlue"] = "B",
        ["IntensityWhite"] = "W",
        ["IntensityAmber"] = "A",
        ["IntensityUV"] = "U",
        ["PositionPan"] = "P",
        ["PositionTilt"] = "T",
        ["ShutterStrobeSlowFast"] = "S",
        ["ShutterStrobeFastSlow"] = "S",
    };

    private static readonly Dictionary<string, string> ColourCodes = new(StringComparer.Ordinal)
    {
        ["Red"] = "R",
        ["Green"] = "G",
        ["Blue"] = "B",
        ["White"] = "W",
        ["Amber"] = "A",
        ["UV"] = "U",
    };

    private static QlcChannel ChannelOf(XElement element)
    {
        XElement? group = Elements(element, "Group").FirstOrDefault();
        QlcCapability[] capabilities = Elements(element, "Capability").Select(capability =>
        {
            // A color for a slot of a wheel or a macro: Res1 in newer files, Color in older ones; none for two colors.
            string? second = capability.Attribute("Res2")?.Value ?? capability.Attribute("Color2")?.Value;
            string? first = capability.Attribute("Res1")?.Value ?? capability.Attribute("Color")?.Value;
            return new QlcCapability(
                Real(capability.Attribute("Min")?.Value, 0),
                Real(capability.Attribute("Max")?.Value, 0),
                capability.Attribute("Preset")?.Value ?? "",
                capability.Value.Trim(),
                string.IsNullOrEmpty(second) && LibraryText.IsColor(first) ? first!.ToLowerInvariant() : null);
        }).ToArray();
        return new QlcChannel(
            (element.Attribute("Name")?.Value ?? "").Trim(),
            element.Attribute("Preset")?.Value ?? "",
            (group?.Value ?? "").Trim(),
            (int)Real(group?.Attribute("Byte")?.Value, 0),
            TextOf(element, "Colour"),
            capabilities);
    }

    // True for the fine part of another channel (the second byte of 16 bits).
    private static bool IsFine(QlcChannel channel)
    {
        return channel.Preset.Length > 0 ? FineEnd().IsMatch(channel.Preset) : channel.Byte == 1;
    }

    // What a channel and the one it is the fine part of have alike.
    private static string KindOf(QlcChannel channel)
    {
        return channel.Preset.Length > 0
            ? $"preset {(channel.Preset.EndsWith("Fine", StringComparison.Ordinal) ? channel.Preset[..^4] : channel.Preset)}"
            : $"group {channel.Group} {channel.Colour}";
    }

    private static string CodeOf(QlcChannel channel)
    {
        if (channel.Preset.Length > 0)
            return PresetCodes.GetValueOrDefault(channel.Preset, "X");
        return channel.Group switch
        {
            "Intensity" => ColourCodes.TryGetValue(channel.Colour, out string? code) ? code : channel.Colour is "" or "Generic" ? "D" : "X",
            "Pan" => "P",
            "Tilt" => "T",
            "Shutter" => "S",
            _ => "X",
        };
    }

    // A channel of a mode as the desk keeps it. A name the file does not define is a channel of no kind.
    private static FixtureChannel DeskChannel(QlcChannel? channel, string name, QlcChannel?[] mode)
    {
        if (channel is null)
            return new FixtureChannel(LibraryText.Clean(name.Length > 0 ? name : "Unknown", LibraryLight.MaxName), "X") { Fine = null, Ranges = [] };
        if (IsFine(channel))
        {
            int coarse = System.Array.FindIndex(mode, other => other is not null && !IsFine(other) && KindOf(other) == KindOf(channel));
            return new FixtureChannel(LibraryText.Clean(channel.Name, LibraryLight.MaxName), coarse >= 0 ? "F" : "X")
            {
                Fine = coarse >= 0 ? coarse : null,
                Ranges = [],
            };
        }

        return new FixtureChannel(LibraryText.Clean(channel.Name, LibraryLight.MaxName), CodeOf(channel)) { Fine = null, Ranges = RangesOf(channel) };
    }

    // What a channel that does several things does at its values; none for one that goes from 0 to full.
    private static FixtureRange[] RangesOf(QlcChannel channel)
    {
        if (channel.Capabilities.Length < 2)
            return [];
        return channel.Capabilities
            .Take(FixtureChannel.MaxRanges)
            .Select(capability =>
            {
                int from = (int)Math.Min(255, Math.Max(0, Math.Floor(capability.Min)));
                int to = (int)Math.Min(255, Math.Max(0, Math.Floor(capability.Max)));
                return new FixtureRange(from, Math.Max(from, to), LibraryText.Clean(LabelOf(capability), LibraryLight.MaxName)) { Color = capability.Color };
            })
            .OrderBy(range => range.From)
            .ToArray();
    }

    // What a capability does. An open shutter is said with "Open" first, a closed one with "Closed":
    // the desk opens the shutter of a light that a step lights up by those words.
    private static string LabelOf(QlcCapability capability)
    {
        string text = capability.Text.Length > 0 ? capability.Text : Words(capability.Preset) is { Length: > 0 } words ? words : "Range";
        if (capability.Preset == "ShutterOpen" || OpenStart().IsMatch(text))
            return Said(text, "Open", OpenOnly());
        if (capability.Preset == "ShutterClose" || ClosedStart().IsMatch(text))
            return Said(text, "Closed", ClosedOnly());
        return text;
    }

    // A text that says what the word says: the word alone, the text when it starts with the word, else the word with the text.
    private static string Said(string text, string word, Regex only)
    {
        if (only.IsMatch(text))
            return word;
        return text.StartsWith(word, StringComparison.OrdinalIgnoreCase) ? text : $"{word} ({text})";
    }

    /// <summary>"PositionPan" as "Position pan".</summary>
    private static string Words(string text)
    {
        string words = LibraryText.SplitCamelCase(text).ToLowerInvariant();
        return words.Length == 0 ? words : char.ToUpperInvariant(words[0]) + words[1..];
    }

    // The file as XML: its DOCTYPE passed over, nothing outside the text ever read.
    private static XElement Parse(string xml)
    {
        if (xml.Length > MaxCharacters)
            throw new DeskException("The file of the light is too big.");
        var settings = new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Ignore,
            XmlResolver = null,
            IgnoreComments = true,
            IgnoreProcessingInstructions = true,
            MaxCharactersInDocument = MaxCharacters,
        };
        try
        {
            using var reader = XmlReader.Create(new StringReader(xml), settings);
            return XDocument.Load(reader).Root ?? throw new DeskException("The file of the light cannot be read.");
        }
        catch (XmlException)
        {
            throw new DeskException("The file of the light cannot be read.");
        }
    }

    // The elements of this name right under an element, whatever namespace the file gives them.
    private static IEnumerable<XElement> Elements(XElement parent, string name)
    {
        return parent.Elements().Where(child => child.Name.LocalName == name);
    }

    private static string TextOf(XElement parent, string name)
    {
        return (Elements(parent, name).FirstOrDefault()?.Value ?? "").Trim();
    }

    // A number of an attribute, as JavaScript's Number() reads it; the fallback for none or no number.
    private static double Real(string? text, double fallback)
    {
        if (string.IsNullOrWhiteSpace(text))
            return fallback;
        return double.TryParse(text.Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out double number) && double.IsFinite(number) ? number : fallback;
    }

    [GeneratedRegex(".Fine$")]
    private static partial Regex FineEnd();

    [GeneratedRegex(@"^(shutter\s+)?open\b", RegexOptions.IgnoreCase)]
    private static partial Regex OpenStart();

    [GeneratedRegex(@"^(shutter\s+)?open$", RegexOptions.IgnoreCase)]
    private static partial Regex OpenOnly();

    [GeneratedRegex(@"^(shutter\s+)?closed?\b", RegexOptions.IgnoreCase)]
    private static partial Regex ClosedStart();

    [GeneratedRegex(@"^(shutter\s+)?closed?$", RegexOptions.IgnoreCase)]
    private static partial Regex ClosedOnly();
}
