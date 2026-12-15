using DmxBox.Server.Stage;

namespace DmxBox.Server.Library;

/// <summary>
/// A light of one of the lists Lunet carries in itself: the Open Fixture Library (open-fixture-library.org, MIT
/// license), the library of QLC+ (qlcplus.org, Apache 2.0 license), or Jahoda, Lunet's own list of lights that
/// neither has (<c>Library/jahoda.json</c>, written by hand from the lights' manuals).
/// It is a maker's model with its modes, each a list of channels as the desk keeps them (see
/// <see cref="FixtureChannel"/>): what <see cref="OflReader"/> and <see cref="QlcReader"/> make of the
/// library's file.
/// </summary>
/// <remarks>Public only because the page asks for it.</remarks>
/// <param name="Library"><see cref="Ofl"/>, <see cref="Qlc"/> or <see cref="Jahoda"/>.</param>
/// <param name="Source">
/// Where it is in its library, as <see cref="FixtureType.Source"/> keeps it: maker and model as the Open
/// Fixture Library names their files ("american-dj/inno-pocket-spot"), or the file of QLC+ after
/// "qlcplus:" ("qlcplus:American_DJ/American-DJ-Dotz-Bar-1.4.qxf").
/// </param>
/// <param name="Maker">Who makes it, as the library says it.</param>
/// <param name="Model">Its model.</param>
/// <param name="Categories">What kind of light it is, as the library says it: "Moving Head", "LED Bar (Beams)".</param>
/// <param name="Modes">Its modes, each with at least one channel.</param>
public sealed record LibraryLight(string Library, string Source, string Maker, string Model, string[] Categories, LibraryMode[] Modes)
{
    /// <summary>The Open Fixture Library.</summary>
    public const string Ofl = "ofl";

    /// <summary>The library of QLC+.</summary>
    public const string Qlc = "qlcplus";

    /// <summary>What the <see cref="Source"/> of a light of QLC+ starts with.</summary>
    public const string QlcPrefix = "qlcplus:";

    /// <summary>Lunet's own list: lights neither library has, written by hand from their manuals.</summary>
    public const string Jahoda = "jahoda";

    /// <summary>What the <see cref="Source"/> of a light of Jahoda starts with: "jahoda:stairville/novaled-xbrick-rgbw".</summary>
    public const string JahodaPrefix = "jahoda:";

    /// <summary>The longest name of a maker, a model or a mode, as <see cref="FixtureType.MaxTextLength"/>.</summary>
    public const int MaxText = FixtureType.MaxTextLength;

    /// <summary>The longest name of a channel or of what a channel does at its values.</summary>
    public const int MaxName = FixtureChannel.MaxNameLength;

    /// <summary>
    /// The file it was made from, as git names its content in the library's repository: a newer file
    /// has another name, so an update reads only the files that changed. Empty for a light that was
    /// not made from a repository.
    /// </summary>
    public string Sha { get; init; } = "";
}

/// <summary>A mode of a light of a library: its name, and its channels in their order from the address.</summary>
/// <remarks>Public only because the page asks for it.</remarks>
public sealed record LibraryMode(string Name, FixtureChannel[] Channels);

/// <summary>What the texts of the libraries become: no tab, line break or other control character, no space at the ends, cut to a length.</summary>
internal static class LibraryText
{
    public static string Clean(string? text, int maxLength)
    {
        if (string.IsNullOrEmpty(text))
            return "";
        var kept = new System.Text.StringBuilder(text.Length);
        foreach (char character in text)
        {
            bool control = char.IsControl(character)
                || char.GetUnicodeCategory(character) is System.Globalization.UnicodeCategory.LineSeparator
                    or System.Globalization.UnicodeCategory.ParagraphSeparator;
            kept.Append(control ? ' ' : character);
        }

        string trimmed = kept.ToString().Trim();
        if (trimmed.Length <= maxLength)
            return trimmed;
        // not cut in the middle of a letter made of two halves
        int length = char.IsHighSurrogate(trimmed[maxLength - 1]) ? maxLength - 1 : maxLength;
        return trimmed[..length].TrimEnd();
    }

    /// <summary>"inno-pocket-spot" as "Inno Pocket Spot"; "PanTiltSpeed" as "Pan tilt speed".</summary>
    public static string Words(string text)
    {
        if (HasCamelCase(text))
        {
            string words = SplitCamelCase(text).ToLowerInvariant();
            return words.Length == 0 ? words : char.ToUpperInvariant(words[0]) + words[1..];
        }

        return string.Join(' ', text
            .Split(['-', '_', ' '], StringSplitOptions.RemoveEmptyEntries)
            .Select(word => char.ToUpperInvariant(word[0]) + word[1..]));
    }

    /// <summary>A small letter right before a capital one: "PanTilt".</summary>
    public static bool HasCamelCase(string text)
    {
        for (int index = 1; index < text.Length; index++)
        {
            if (text[index - 1] is >= 'a' and <= 'z' && text[index] is >= 'A' and <= 'Z')
                return true;
        }

        return false;
    }

    /// <summary>"PositionPan" as "Position Pan": a space between a small letter and the capital after it.</summary>
    public static string SplitCamelCase(string text)
    {
        var split = new System.Text.StringBuilder(text.Length + 8);
        for (int index = 0; index < text.Length; index++)
        {
            if (index > 0 && text[index - 1] is >= 'a' and <= 'z' && text[index] is >= 'A' and <= 'Z')
                split.Append(' ');
            split.Append(text[index]);
        }

        return split.ToString();
    }

    /// <summary>True for "#" and six digits of base 16, in either case.</summary>
    public static bool IsColor(string? text)
    {
        return text is { Length: 7 } && text[0] == '#' && text.Skip(1).All(char.IsAsciiHexDigit);
    }
}
