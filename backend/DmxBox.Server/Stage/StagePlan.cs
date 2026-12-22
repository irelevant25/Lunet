using System.Globalization;
using System.Text.Json.Serialization;

namespace DmxBox.Server.Stage;

/// <summary>
/// The stage plan of a project: the stage seen from above, a grid of squares, and the lights of
/// the rig on it, each where it hangs. The UI draws every light in the color its channels give
/// it at the moment, so that a show can be programmed without the rig.
/// </summary>
/// <remarks>
/// A light can also hang around the stage: <see cref="SideRoom"/> squares beside it and
/// <see cref="BackRoom"/> behind it, and <see cref="FrontRoom"/> in front of it, over the
/// audience. Public only because <see cref="IDeskClient"/> has to be.
/// </remarks>
/// <param name="Width">How wide the stage is, in squares of its grid.</param>
/// <param name="Depth">How deep the stage is, from its back to its front edge, in squares.</param>
/// <param name="Lights">The lights, in no particular order.</param>
public sealed record StagePlan(int Width, int Depth, StageLight[] Lights)
{
    /// <summary>
    /// Counts the changes of the plan in this desk program. A page sends back the one it changed, so that a change
    /// made from an older plan is refused when another page changed it meanwhile, rather than taking its change away
    /// (see Desk.SetStage). No part of the project file.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingDefault)]
    public long Revision { get; init; }

    /// <summary>The size of the stage of a new plan, in squares.</summary>
    public const int DefaultWidth = 16;

    /// <summary>The depth of the stage of a new plan, in squares.</summary>
    public const int DefaultDepth = 10;

    /// <summary>The smallest a stage can be, across and from back to front, in squares.</summary>
    public const int MinSize = 4;

    /// <summary>The biggest a stage can be, across and from back to front, in squares.</summary>
    public const int MaxSize = 64;

    /// <summary>The most lights a plan can have: one for every channel of the most universes.</summary>
    public const int MaxLights = Desk.MaxChannels;

    /// <summary>The most kinds of lights from the fixture library a plan can have.</summary>
    public const int MaxTypes = 64;

    /// <summary>The most groups of lights a plan can have.</summary>
    public const int MaxGroups = 64;

    /// <summary>Squares beside the stage, at the left and the right, where lights can hang too.</summary>
    public const int SideRoom = 2;

    /// <summary>Squares behind the stage where lights can hang too.</summary>
    public const int BackRoom = 2;

    /// <summary>Squares in front of the stage, over the audience, where lights can hang too.</summary>
    public const int FrontRoom = 4;

    /// <summary>How brightly a new picture shows through: 0.1 is faint, 1 as it is.</summary>
    public const double DefaultPictureOpacity = 0.6;

    /// <summary>A picture under the stage only; <see cref="PictureOverPlan"/> under the stage and the room around it.</summary>
    public const string PictureOverStage = "stage";

    /// <summary>A picture under the whole plan: the stage and the room around it.</summary>
    public const string PictureOverPlan = "plan";

    /// <summary>How long the side of a square of the grid is, in meters: the 3D view draws the plan at this scale.</summary>
    public const double SquareMeters = 0.5;

    /// <summary>How high the stage stands over the floor of the hall at first, in meters.</summary>
    public const double DefaultStageHeight = 0.6;

    /// <summary>The highest the stage can stand over the floor of the hall, in meters.</summary>
    public const double MaxStageHeight = 3;

    /// <summary>The lowest a light or a truss can be, in meters from the floor of the stage: the floor of the hall at most 3 m lower.</summary>
    public const double MinHeight = -MaxStageHeight;

    /// <summary>The highest a light or a truss can be, in meters from the floor of the stage.</summary>
    public const double MaxHeight = 20;

    /// <summary>The most trusses a plan can have.</summary>
    public const int MaxTrusses = 64;

    /// <summary>The plan of a desk that has none yet: a stage of the usual size without lights.</summary>
    public static StagePlan Empty { get; } = new(DefaultWidth, DefaultDepth, []);

    /// <summary>
    /// The picture under the plan, a photo or a drawing of the stage, by a short name of its
    /// content; null without one. The picture itself is not part of the plan the UIs get with
    /// every change: they ask for it (GetStagePicture) when this name changes. A plan from a UI
    /// cannot change it, see <see cref="Desk.SetStagePicture"/>.
    /// </summary>
    public string? PictureId { get; init; }

    /// <summary>How brightly the picture shows through, from 0.1 to 1.</summary>
    public double PictureOpacity { get; init; } = DefaultPictureOpacity;

    /// <summary>What the picture lies under: <see cref="PictureOverStage"/> or <see cref="PictureOverPlan"/>.</summary>
    public string PictureOver { get; init; } = PictureOverStage;

    /// <summary>
    /// The kinds of lights from the fixture library (the Open Fixture Library) that lights of the
    /// plan are, each with the names of its channels. A light names its kind by its
    /// <see cref="FixtureType.Id"/>; a kind no light names is dropped.
    /// </summary>
    public FixtureType[] Types { get; init; } = [];

    /// <summary>Groups of lights: each has one fader on the Fixtures page that moves all of them.</summary>
    public LightGroup[] Groups { get; init; } = [];

    /// <summary>
    /// How high the stage stands over the floor of the hall, in meters (0 to <see cref="MaxStageHeight"/>; 0 for a
    /// stage at the floor's height). The heights of the lights and the trusses count from the floor of the stage; the
    /// floor of the hall around it is this much lower. For the 3D view.
    /// </summary>
    public double StageHeight { get; init; } = DefaultStageHeight;

    /// <summary>The trusses of the rig, for the 3D view: lights hang on them, or stand on them.</summary>
    public Truss[] Trusses { get; init; } = [];

    /// <summary>True when the plan has anything of the 3D view: a truss, a stage of another height, a light placed in 3D.</summary>
    [JsonIgnore]
    public bool HasThreeD => (Trusses ?? []).Length > 0 || StageHeight != DefaultStageHeight || (Lights ?? []).Any(light => light.HasThreeD);

    /// <summary>
    /// The plan as the desk keeps it: every light checked, its letters in capitals, its color in
    /// small letters, its place to two decimals and its angle from 0 to 359; the kinds of lights
    /// that no light is, and the lights of groups that are not on the plan, left out.
    /// </summary>
    /// <returns>A plan the desk can keep.</returns>
    /// <exception cref="DeskException">Something in the plan cannot be used. The message says what.</exception>
    public StagePlan Checked()
    {
        if (Width < MinSize || Width > MaxSize || Depth < MinSize || Depth > MaxSize)
        {
            throw new DeskException(
                $"The stage can be {MinSize} to {MaxSize} squares wide and deep, not {Width} by {Depth}.");
        }

        if (!(StageHeight >= 0 && StageHeight <= MaxStageHeight))
            throw new DeskException($"The stage can stand 0 to {MaxStageHeight.ToString(CultureInfo.InvariantCulture)} m over the floor of the hall, not {StageHeight.ToString(CultureInfo.InvariantCulture)} m.");

        if (!(PictureOpacity >= 0.1 && PictureOpacity <= 1))
            throw new DeskException($"The picture can show from 0.1 to 1, not {PictureOpacity.ToString(CultureInfo.InvariantCulture)}.");

        string over = (PictureOver ?? PictureOverStage).ToLowerInvariant();
        if (over is not (PictureOverStage or PictureOverPlan))
            throw new DeskException($"The picture can lie under the stage or under the whole plan, not \"{PictureOver}\".");

        FixtureType?[] types = Types ?? [];
        if (types.Length > MaxTypes)
            throw new DeskException($"The plan has {types.Length} kinds of lights from the library; there can be {MaxTypes}.");

        var typesById = new Dictionary<int, FixtureType>();
        for (int index = 0; index < types.Length; index++)
        {
            FixtureType type = (types[index] ?? throw new DeskException($"Kind {index + 1} of the plan's lights is missing."))
                .Checked($"Kind {index + 1} of the plan's lights");
            if (!typesById.TryAdd(type.Id, type))
                throw new DeskException($"Two kinds of the plan's lights have the same number, {type.Id}.");
        }

        // The trusses first: a light's place says the truss it is on, and only a truss of the plan counts.
        StagePlan plan = this with { Trusses = CheckedTrusses() };

        StageLight?[] lights = Lights ?? throw new DeskException("The plan has no list of lights.");
        if (lights.Length > MaxLights)
            throw new DeskException($"The plan has {lights.Length} lights; there can be {MaxLights}.");

        var ids = new HashSet<int>();
        var kept = new StageLight[lights.Length];
        for (int index = 0; index < lights.Length; index++)
        {
            StageLight light = lights[index] ?? throw new DeskException($"Light {index + 1} of the plan is missing.");
            kept[index] = light.Checked(plan, typesById, $"Light {index + 1} of the plan");
            if (!ids.Add(light.Id))
                throw new DeskException($"Two lights of the plan have the same number, {light.Id}.");
        }

        // Kinds of lights stay as long as a light is one: a kind no light is any more goes.
        var used = kept.Select(light => light.Type).OfType<int>().ToHashSet();
        FixtureType[] keptTypes = [.. typesById.Values.Where(type => used.Contains(type.Id))];

        return plan with
        {
            Lights = kept,
            Types = keptTypes,
            Groups = CheckedGroups(ids),
            PictureOpacity = Math.Round(PictureOpacity, 2),
            PictureOver = over,
            StageHeight = Math.Round(StageHeight, 2),
        };
    }

    /// <summary>True when the other plan has the same stage, picture, lights, kinds, groups and trusses, in the same order.</summary>
    /// <param name="other">The other plan.</param>
    public bool SameAs(StagePlan other)
    {
        return Width == other.Width && Depth == other.Depth && StageHeight == other.StageHeight
            && Trusses.SequenceEqual(other.Trusses)
            && PictureId == other.PictureId && PictureOpacity == other.PictureOpacity && PictureOver == other.PictureOver
            && Lights.SequenceEqual(other.Lights)
            && Types.Length == other.Types.Length && Types.Zip(other.Types).All(pair => pair.First.SameAs(pair.Second))
            && Groups.Length == other.Groups.Length && Groups.Zip(other.Groups).All(pair => pair.First.SameAs(pair.Second));
    }

    // The trusses, checked: numbered 1 or more, each number once.
    private Truss[] CheckedTrusses()
    {
        Truss?[] trusses = Trusses ?? [];
        if (trusses.Length > MaxTrusses)
            throw new DeskException($"The plan has {trusses.Length} trusses; there can be {MaxTrusses}.");

        var ids = new HashSet<int>();
        var kept = new Truss[trusses.Length];
        for (int index = 0; index < trusses.Length; index++)
        {
            Truss truss = trusses[index] ?? throw new DeskException($"Truss {index + 1} of the plan is missing.");
            if (truss.Id < 1)
                throw new DeskException($"Truss {index + 1} of the plan needs a number of 1 or more.");
            // named as the page names it: by its name, or by its number
            string where = string.IsNullOrWhiteSpace(truss.Name) ? $"Truss {truss.Id} of the plan" : $"The truss \"{truss.Name.Trim()}\"";
            if (!ids.Add(truss.Id))
                throw new DeskException($"Two trusses of the plan have the same number, {truss.Id}.");

            kept[index] = truss.Checked(this, where);
        }

        return kept;
    }

    // The groups, checked: a light that is not on the plan (any more) is left out of them.
    private LightGroup[] CheckedGroups(HashSet<int> lightIds)
    {
        LightGroup?[] groups = Groups ?? [];
        if (groups.Length > MaxGroups)
            throw new DeskException($"The plan has {groups.Length} groups of lights; there can be {MaxGroups}.");

        var ids = new HashSet<int>();
        var kept = new LightGroup[groups.Length];
        for (int index = 0; index < groups.Length; index++)
        {
            LightGroup group = groups[index] ?? throw new DeskException($"Group {index + 1} of the plan is missing.");
            string where = $"Group {index + 1} of the plan";
            if (group.Id < 1)
                throw new DeskException($"{where} needs a number of 1 or more.");
            if (!ids.Add(group.Id))
                throw new DeskException($"Two groups of the plan have the same number, {group.Id}.");

            int[] members = [.. (group.Lights ?? []).Where(lightIds.Contains).Distinct()];
            kept[index] = group with
            {
                Name = PlanText.Checked(group.Name, LightGroup.MaxNameLength, where, "a name"),
                Note = PlanText.CheckedNote(group.Note, where),
                Lights = members,
            };
        }

        return kept;
    }
}

/// <summary>A text of the plan: a name, the name of a channel, a label.</summary>
internal static class PlanText
{
    /// <summary>The text without spaces at its ends, checked: not too long, no tab, line break or the like.</summary>
    /// <param name="text">The text as it came; null for none.</param>
    /// <param name="maxLength">The most characters it can have.</param>
    /// <param name="where">Names what it belongs to in the message, like "Light 3 of the plan".</param>
    /// <param name="what">Says what it is in the message, like "a name".</param>
    /// <exception cref="DeskException">It is too long, or has a control character.</exception>
    public static string Checked(string? text, int maxLength, string where, string what)
    {
        string kept = (text ?? "").Trim();
        if (kept.Length > maxLength)
            throw new DeskException($"{where}: {what} can have at most {maxLength} characters.");
        if (kept.Any(character => char.IsControl(character) || char.GetUnicodeCategory(character) is UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator))
            throw new DeskException($"{where}: {what} cannot contain a tab, a line break or the like.");

        return kept;
    }

    /// <summary>A note under a key of the Fixtures page, with the rules of the notes under the faders.</summary>
    /// <param name="note">The note as it came; null for none.</param>
    /// <param name="where">Names what it belongs to in the message, like "Light 3 of the plan".</param>
    /// <exception cref="DeskException">It is too long, or has a tab, a line break or the like.</exception>
    public static string CheckedNote(string? note, string where)
    {
        try
        {
            return Note.Clean(note);
        }
        catch (DeskException e)
        {
            // "A note can ..." goes on after the colon as "a note can ..."
            throw new DeskException($"{where}: {char.ToLowerInvariant(e.Message[0])}{e.Message[1..]}");
        }
    }

    /// <summary>True for "#" and six digits of base 16, in small letters, like "#ff2000".</summary>
    public static bool IsColor(string text)
    {
        return text.Length == 7 && text[0] == '#' && text.Skip(1).All(digit => digit is >= '0' and <= '9' or >= 'a' and <= 'f');
    }
}

/// <summary>
/// A kind of light from the fixture library (the Open Fixture Library): a maker's model in one of
/// its modes, with what each of its channels does. The lights of the plan that are of this kind
/// have its <see cref="Codes"/> as their channels.
/// </summary>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
/// <param name="Id">Its number in the plan; a project file numbers the kinds from 1 in its order.</param>
/// <param name="Maker">The maker, like "American DJ".</param>
/// <param name="Model">The model, like "Inno Pocket Spot".</param>
/// <param name="Mode">The mode of the model, like "11-channel".</param>
/// <param name="Source">
/// Where it is in its library: in the Open Fixture Library maker and model as it names their files,
/// like "american-dj/inno-pocket-spot"; in the library of QLC+ its file after "qlcplus:", like
/// "qlcplus:American_DJ/American-DJ-Dotz-Bar-1.4.qxf".
/// </param>
/// <param name="Channels">Its channels, in their order from the address.</param>
public sealed record FixtureType(int Id, string Maker, string Model, string Mode, string Source, FixtureChannel[] Channels)
{
    /// <summary>The longest name of a maker, a model or a mode.</summary>
    public const int MaxTextLength = 80;

    /// <summary>The letters of its channels, one each, as the lights of this kind have them.</summary>
    public string Codes => string.Concat(Channels.Select(channel => channel.Code));

    /// <summary>The kind as the plan keeps it.</summary>
    /// <param name="where">Names it in the messages, like "Kind 2 of the plan's lights".</param>
    internal FixtureType Checked(string where)
    {
        if (Id < 1)
            throw new DeskException($"{where} needs a number of 1 or more.");

        // Letters, digits and the few signs the two libraries use in the names of their files.
        string source = (Source ?? "").Trim();
        if (source.Length > MaxTextLength * 2 || !source.All(character => char.IsAsciiLetterOrDigit(character) || "-/_.:+&(),".Contains(character)))
            throw new DeskException($"{where}: \"{Source}\" is not where a light is in the library.");

        FixtureChannel?[] channels = Channels ?? [];
        if (channels.Length < 1 || channels.Length > StageLight.MaxChannels)
            throw new DeskException($"{where} needs 1 to {StageLight.MaxChannels} channels.");

        var kept = new FixtureChannel[channels.Length];
        for (int index = 0; index < channels.Length; index++)
        {
            FixtureChannel channel = channels[index] ?? throw new DeskException($"{where}: channel {index + 1} is missing.");
            kept[index] = channel.Checked(index, channels.Length, $"{where}, channel {index + 1}");
        }

        return this with
        {
            Maker = PlanText.Checked(Maker, MaxTextLength, where, "the maker"),
            Model = PlanText.Checked(Model, MaxTextLength, where, "the model"),
            Mode = PlanText.Checked(Mode, MaxTextLength, where, "the mode"),
            Source = source,
            Channels = kept,
        };
    }

    /// <summary>True when the other kind is the same in every part.</summary>
    internal bool SameAs(FixtureType other)
    {
        return Id == other.Id && Maker == other.Maker && Model == other.Model && Mode == other.Mode && Source == other.Source
            && Channels.Length == other.Channels.Length && Channels.Zip(other.Channels).All(pair => pair.First.SameAs(pair.Second));
    }
}

/// <summary>A channel of a kind of light from the fixture library.</summary>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
/// <param name="Name">What the library calls it, like "Pan" or "Color Wheel".</param>
/// <param name="Code">
/// Its letter, as in <see cref="StageLight.Channels"/>: D dimmer, R G B W A U colors; P pan, T
/// tilt, F the fine part of another channel, S shutter or strobe, X anything else.
/// </param>
public sealed record FixtureChannel(string Name, string Code)
{
    /// <summary>The longest name of a channel and of a range.</summary>
    public const int MaxNameLength = 40;

    /// <summary>The most ranges a channel can have.</summary>
    public const int MaxRanges = 128;

    /// <summary>For the fine part of another channel (16 bits): the index of that channel, 0 for the first; null for any other.</summary>
    public int? Fine { get; init; }

    /// <summary>
    /// What the channel does at its values, for a channel that does several things: a slot of a
    /// wheel, a shutter that is open or closed, a mode. Empty for one that simply goes from 0 to full.
    /// </summary>
    public FixtureRange[] Ranges { get; init; } = [];

    /// <summary>
    /// For a channel that gives light only up to a value and does other things above it (a dimmer whose brightness
    /// ends at 136, above which the light runs programs of its own): that value, 1 to 254. The desk spreads the
    /// channel's whole way, from 0 to full, over 0 to that value as the last step of what goes out, so the light never
    /// leaves its brightness. Null for a channel that uses its whole way.
    /// </summary>
    public int? Top { get; init; }

    internal FixtureChannel Checked(int index, int count, string where)
    {
        string code = (Code ?? "").Trim().ToUpperInvariant();
        if (code.Length != 1 || code[0] is < 'A' or > 'Z')
            throw new DeskException($"{where} needs one letter, like D or P.");
        if (Fine is int fine && (fine < 0 || fine >= count || fine == index))
            throw new DeskException($"{where} is the fine part of a channel the light does not have.");

        FixtureRange?[] ranges = Ranges ?? [];
        if (ranges.Length > MaxRanges)
            throw new DeskException($"{where} has {ranges.Length} ranges; there can be {MaxRanges}.");

        var kept = new FixtureRange[ranges.Length];
        for (int number = 0; number < ranges.Length; number++)
        {
            FixtureRange range = ranges[number] ?? throw new DeskException($"{where}: range {number + 1} is missing.");
            string what = $"{where}, range {number + 1}";
            if (range.From < 0 || range.To > Desk.MaxLevel || range.From > range.To)
                throw new DeskException($"{what} must lie within 0 to {Desk.MaxLevel}, not {range.From} to {range.To}.");

            string? color = string.IsNullOrEmpty(range.Color) ? null : range.Color.ToLowerInvariant();
            if (color is not null && !PlanText.IsColor(color))
                throw new DeskException($"{what}: \"{range.Color}\" is no color like #ff2000.");

            kept[number] = range with { Label = PlanText.Checked(range.Label, MaxNameLength, what, "a label"), Color = color };
        }

        if (Top is int top && (top < 1 || top >= Desk.MaxLevel))
            throw new DeskException($"{where} gives light up to {top}; that must lie within 1 to {Desk.MaxLevel - 1}.");

        return this with { Name = PlanText.Checked(Name, MaxNameLength, where, "a name"), Code = code, Ranges = kept };
    }

    internal bool SameAs(FixtureChannel other)
    {
        return Name == other.Name && Code == other.Code && Fine == other.Fine && Top == other.Top
            && Ranges.SequenceEqual(other.Ranges);
    }
}

/// <summary>What a channel of a kind of light does from one value to another, like "Red" on a color wheel.</summary>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
/// <param name="From">The first value, 0-255.</param>
/// <param name="To">The last value, 0-255.</param>
/// <param name="Label">What it does, like "Red", "Open" or "Strobe slow to fast".</param>
public sealed record FixtureRange(int From, int To, string Label)
{
    /// <summary>For a slot of a color wheel: its color, like "#ff0000"; null for anything else.</summary>
    public string? Color { get; init; }
}

/// <summary>A group of lights of the plan, with one fader on the Fixtures page that moves all of them.</summary>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
/// <param name="Id">Its number in the plan; a project file numbers the groups from 1 in its order.</param>
/// <param name="Name">What the owner calls it, up to <see cref="MaxNameLength"/> characters.</param>
/// <param name="Lights">The numbers (<see cref="StageLight.Id"/>) of its lights.</param>
public sealed record LightGroup(int Id, string Name, int[] Lights)
{
    /// <summary>The longest name a group can have.</summary>
    public const int MaxNameLength = 24;

    /// <summary>
    /// The note under its key on the Fixtures page, as the owner typed it there: two lines in one
    /// text, with the rules of the notes under the faders. Empty for none: then the page shows the
    /// name there, dimmed.
    /// </summary>
    public string Note { get; init; } = "";

    internal bool SameAs(LightGroup other)
    {
        return Id == other.Id && Name == other.Name && Note == other.Note && Lights.SequenceEqual(other.Lights);
    }
}

/// <summary>
/// The picture under a stage plan: a photo or a drawing, as a data URL of a JPEG, PNG or WebP
/// image ("data:image/jpeg;base64,..."). The UI makes it smaller before it sends it.
/// </summary>
internal static class StagePicture
{
    /// <summary>The most characters a picture can have: about 3 MB of image.</summary>
    public const int MaxLength = 4_000_000;

    private static readonly string[] Starts = ["data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,"];

    /// <summary>A picture from a UI or a file, checked; null or an empty text for none.</summary>
    /// <exception cref="DeskException">It is no JPEG, PNG or WebP picture as a data URL, or it is too big.</exception>
    public static string? Checked(string? picture)
    {
        if (string.IsNullOrEmpty(picture))
            return null;
        if (picture.Length > MaxLength)
            throw new DeskException($"The picture is too big: at most {MaxLength / 1_000_000} million characters.");

        string? start = Starts.FirstOrDefault(prefix => picture.StartsWith(prefix, StringComparison.Ordinal));
        if (start is null)
            throw new DeskException("The picture must be a JPEG, PNG or WebP image.");

        Span<byte> bytes = new byte[(picture.Length - start.Length) / 4 * 3 + 3];
        if (!Convert.TryFromBase64Chars(picture.AsSpan(start.Length), bytes, out _))
            throw new DeskException("The picture is damaged.");

        return picture;
    }

    /// <summary>A short name of a picture's content: the same picture always has the same name.</summary>
    public static string IdOf(string picture)
    {
        byte[] hash = System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.ASCII.GetBytes(picture));
        return Convert.ToHexStringLower(hash, 0, 8);
    }
}

/// <summary>
/// A light of the rig: a device on the channels from its address, as the Patch view puts it there,
/// and the places on the stage plan where it stands.
/// </summary>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
/// <param name="Id">
/// Its number for the UI while the plan is edited: one no other light of the plan has. A project
/// file does not keep it; the lights are numbered from 1 when the file is read.
/// </param>
/// <param name="Name">What the owner calls it, up to <see cref="MaxNameLength"/> characters.</param>
/// <param name="Address">Its first channel: 1 to 512 in the first universe, 513 to 1024 in the second and so on.</param>
/// <param name="Channels">
/// One letter for each of its channels, in their order from the address: D dimmer, R red, G green,
/// B blue, W white, A amber, U ultraviolet. Any other letter is a channel that gives no light,
/// such as a strobe or a mode; P is a pan and T a tilt. A light of several cells repeats its
/// color letters: RGBRGB is two cells. A light without color letters shines in
/// <paramref name="Color"/>, and one without color letters, dimmer, pan and tilt, such as a
/// hazer, gives no light at all. See <see cref="PlanRoles"/> for what the letters do to the output.
/// </param>
/// <param name="Color">The color of a light without color channels (a gel), like "#ff2000"; null: warm white.</param>
public sealed record StageLight(int Id, string Name, int Address, string Channels, string? Color)
{
    /// <summary>The longest name a light can have: about what fits under it on the plan.</summary>
    public const int MaxNameLength = 24;

    /// <summary>The most channels a light can have: a pixel bar from the library can have hundreds, but all in one universe.</summary>
    public const int MaxChannels = Desk.UniverseSize;

    /// <summary>A light without a limit: it can go to full.</summary>
    public const int NoLimit = 100;

    /// <summary>The biggest a light can be on the plan, across and from back to front, in squares.</summary>
    public const int MaxSize = 32;

    /// <summary>The most places a light can have on the plan.</summary>
    public const int MaxPlaces = 64;

    /// <summary>How many colors a light can have on the Patch view, see <see cref="Mark"/>.</summary>
    public const int Marks = 8;

    /// <summary>A round light: a circle, or an ellipse when it is wider than deep.</summary>
    public const string Round = "round";

    /// <summary>A square light: a square, or an oblong over several squares of the grid.</summary>
    public const string Square = "square";

    /// <summary>A light that stands on its base, as on the floor: its top up. How a light stands at first.</summary>
    public const string Upright = "upright";

    /// <summary>A light that hangs from its base, as under a truss: its top down.</summary>
    public const string Hanging = "hanging";

    /// <summary>A light fixed by its base to something at its side, as to an upright truss.</summary>
    public const string Sideways = "sideways";

    /// <summary>The widest a beam can open, in degrees.</summary>
    public const int MaxBeam = 90;

    /// <summary>The farthest a moving head's pan can turn from one end to the other, in degrees.</summary>
    public const int MaxPanRange = 720;

    /// <summary>The farthest a moving head's tilt can turn from one end to the other, in degrees.</summary>
    public const int MaxTiltRange = 360;

    /// <summary>A light at one place of the plan, as most lights are; round and one square big there.</summary>
    /// <param name="id">Its number, see <see cref="Id"/>.</param>
    /// <param name="name">What the owner calls it.</param>
    /// <param name="address">Its first channel.</param>
    /// <param name="channels">One letter for each of its channels.</param>
    /// <param name="color">The color of a light without color channels; null: warm white.</param>
    /// <param name="x">Where it hangs, across: squares from the left edge of the stage.</param>
    /// <param name="y">Where it hangs, from the back: squares from the back edge of the stage.</param>
    /// <param name="angle">How it is turned on the plan, in degrees clockwise.</param>
    internal StageLight(int id, string name, int address, string channels, string? color, double x, double y, int angle)
        : this(id, name, address, channels, color)
    {
        Places = [new StagePlace(x, y, angle)];
    }

    /// <summary>
    /// Where it stands on the plan: one place for most lights; none for a light that is patched but
    /// not on the plan; several for lamps on the same channels, which always do the same, like two
    /// pars on one dimmer. Effects that go across the stage take it to be at its first place.
    /// </summary>
    public StagePlace[] Places { get; init; } = [];

    /// <summary>
    /// The kind of light from the fixture library it is, by its <see cref="FixtureType.Id"/> in the
    /// plan; null for a light whose channels were given as letters. Its channels are then the
    /// letters of that kind.
    /// </summary>
    public int? Type { get; init; }

    /// <summary>
    /// The most it gives, in per cent of full (1 to 100), like a hazer at most 60: its dimmers and
    /// the channels of a device stop there, the colors of a cell without a dimmer are dimmed
    /// together so that the color stays.
    /// </summary>
    public int Limit { get; init; } = NoLimit;

    /// <summary>
    /// The lowest its pan goes, in per cent of its range (0 to 100; 0 for no limit): a moving head's pan stays
    /// between <see cref="PanLow"/> and <see cref="PanHigh"/>, whatever moves it (a fader, a memory, an
    /// effect), so that its beam keeps away from where it must not shine (the audience, a balcony, a camera).
    /// </summary>
    public int PanLow { get; init; }

    /// <summary>The highest its pan goes, in per cent of its range (0 to 100; 100 for no limit).</summary>
    public int PanHigh { get; init; } = NoLimit;

    /// <summary>The lowest its tilt goes, in per cent of its range (0 to 100; 0 for no limit), see <see cref="PanLow"/>.</summary>
    public int TiltLow { get; init; }

    /// <summary>The highest its tilt goes, in per cent of its range (0 to 100; 100 for no limit).</summary>
    public int TiltHigh { get; init; } = NoLimit;

    /// <summary>True when its pan or its tilt is held between limits of its own.</summary>
    [JsonIgnore]
    public bool HasAxisLimits => PanLow > 0 || PanHigh < NoLimit || TiltLow > 0 || TiltHigh < NoLimit;

    /// <summary>
    /// Where a moving head's pan rests, in per cent of its range (0 to 100): while nothing gives its pan anything (its
    /// faders at zero, no memory, no sequence holding it), it points there, and a movement around where it points goes
    /// around there. A head hung so that the middle of its range faces the audience rests there at 50, and can swing
    /// both ways. 0 rests at the edge, as every head did before homes; a head added on the Patch view gets 50.
    /// </summary>
    public int HomePan { get; init; }

    /// <summary>Where a moving head's tilt rests, in per cent of its range (0 to 100), see <see cref="HomePan"/>.</summary>
    public int HomeTilt { get; init; }

    /// <summary>True when its pan or its tilt rests anywhere but at 0.</summary>
    [JsonIgnore]
    public bool HasHome => HomePan > 0 || HomeTilt > 0;

    /// <summary>
    /// True for a moving head whose own pan channel turns the other way round: what the desk gives its pan goes out as
    /// the whole range less it (65535 less it in 16 bits), as one of the last steps before the light, after the limits.
    /// Heads that hang facing each other, or one upside down among standing ones, then move alike: a circle turns the
    /// same way on all of them (the review's X5). Effects, presets, the pad, the home and the limits keep to the desk's
    /// own pan; the plan and the 3D view show the head as it really points.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool PanInvert { get; init; }

    /// <summary>True for a moving head whose own tilt channel turns the other way round, see <see cref="PanInvert"/>.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool TiltInvert { get; init; }

    /// <summary>
    /// True for a moving head whose pan channel gets what the desk gives its tilt and the other way round (before the
    /// inversions, which are of the head's own channels), see <see cref="PanInvert"/>.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool SwapPanTilt { get; init; }

    /// <summary>True when the head's pan or tilt is turned round or the two swapped on the way out.</summary>
    [JsonIgnore]
    public bool HasAxisTurns => PanInvert || TiltInvert || SwapPanTilt;

    /// <summary>
    /// How some of its channels give their level, one of the last steps before the light (the review's X6): a channel
    /// that only switches (a relay, a fan, a motor: off below half, full from half on), or a floor that a filament lamp
    /// keeps warm at (also at 0, also in Black out). Empty: every channel as it is.
    /// </summary>
    public ChannelCurve[] Curves { get; init; } = [];

    /// <summary>The highest floor a channel can keep, in per cent.</summary>
    public const int MaxFloor = 50;

    /// <summary>
    /// How wide its beam opens, in degrees (1 to <see cref="MaxBeam"/>), as the 3D view draws it; 0 for as wide as a
    /// light of its kind usually is there (a moving head 15°, a PAR 25° ...).
    /// </summary>
    public int Beam { get; init; }

    /// <summary>
    /// How far a moving head's pan turns from one end to the other, in degrees (1 to <see cref="MaxPanRange"/>), as the
    /// 3D view turns it; 0 for 540°, as most heads do.
    /// </summary>
    public int PanRange { get; init; }

    /// <summary>
    /// How far a moving head's tilt turns from one end to the other, in degrees (1 to <see cref="MaxTiltRange"/>), as
    /// the 3D view turns it; 0 for 270°, as most heads do.
    /// </summary>
    public int TiltRange { get; init; }

    /// <summary>True when the light has anything of the 3D view: its beam, its reach, a place placed in 3D.</summary>
    [JsonIgnore]
    public bool HasThreeD => Beam > 0 || PanRange > 0 || TiltRange > 0 || (Places ?? []).Any(place => place is { HasThreeD: true });

    /// <summary>
    /// The note under its key on the Fixtures page, as the owner typed it there: two lines in one
    /// text, with the rules of the notes under the faders. Empty for none: then the page shows the
    /// name there, dimmed.
    /// </summary>
    public string Note { get; init; } = "";

    /// <summary>
    /// Its color on the Patch view, on its channel faders there and in its frame on Memories and
    /// Main, so that it can be told from its neighbours: one of eight, 1 to <see cref="Marks"/>, as
    /// the page has them; 0 for the one its number gives.
    /// </summary>
    public int Mark { get; init; }

    /// <summary>
    /// Where effects that go across the stage take the light to be: its first place; the middle of
    /// the stage for a light that is not on the plan.
    /// </summary>
    /// <param name="plan">The plan it is in.</param>
    internal StagePlace FirstPlace(StagePlan plan)
    {
        return Places is [StagePlace first, ..] ? first : new StagePlace(plan.Width / 2.0, plan.Depth / 2.0, 0);
    }

    /// <summary>True when the other light is the same in every part, its places too, in the same order.</summary>
    /// <param name="other">The other light.</param>
    public bool Equals(StageLight? other)
    {
        return other is not null
            && Id == other.Id && Name == other.Name && Address == other.Address && Channels == other.Channels && Color == other.Color
            && Type == other.Type && Limit == other.Limit && Note == other.Note && Mark == other.Mark
            && PanLow == other.PanLow && PanHigh == other.PanHigh && TiltLow == other.TiltLow && TiltHigh == other.TiltHigh
            && HomePan == other.HomePan && HomeTilt == other.HomeTilt
            && PanInvert == other.PanInvert && TiltInvert == other.TiltInvert && SwapPanTilt == other.SwapPanTilt
            && (Curves ?? []).SequenceEqual(other.Curves ?? [])
            && Beam == other.Beam && PanRange == other.PanRange && TiltRange == other.TiltRange
            && (Places ?? []).SequenceEqual(other.Places ?? []);
    }

    /// <inheritdoc/>
    public override int GetHashCode()
    {
        return HashCode.Combine(Id, Name, Address, Channels, Color, Type, Limit, (Places ?? []).Length);
    }

    /// <summary>The light as the desk keeps it, see <see cref="StagePlan.Checked"/>.</summary>
    /// <param name="plan">The plan it is on: its stage says how far the light can be from it.</param>
    /// <param name="types">The kinds of lights of the plan, by their number.</param>
    /// <param name="where">Names the light in the messages, like "Light 3 of the plan".</param>
    internal StageLight Checked(StagePlan plan, IReadOnlyDictionary<int, FixtureType> types, string where)
    {
        if (Id < 1)
            throw new DeskException($"{where} needs a number of 1 or more.");

        string name = PlanText.Checked(Name, MaxNameLength, where, "a name");

        string channels = (Channels ?? "").Trim().ToUpperInvariant();
        if (channels.Length < 1 || channels.Length > MaxChannels || !channels.All(letter => letter is >= 'A' and <= 'Z'))
            throw new DeskException($"{where} needs 1 to {MaxChannels} letters for its channels, like RGB.");
        if (Type is int type && (!types.TryGetValue(type, out FixtureType? kind) || kind.Codes != channels))
            throw new DeskException($"{where} is of a kind of light the plan does not have, or its channels do not match it.");
        if (Limit < 1 || Limit > NoLimit)
            throw new DeskException($"{where} can be limited to 1 to {NoLimit} per cent, not {Limit}.");
        if (PanLow < 0 || PanHigh > NoLimit || PanLow > PanHigh)
            throw new DeskException($"{where} can have its pan held between 0 and {NoLimit} per cent, the lower limit first, not {PanLow} to {PanHigh}.");
        if (TiltLow < 0 || TiltHigh > NoLimit || TiltLow > TiltHigh)
            throw new DeskException($"{where} can have its tilt held between 0 and {NoLimit} per cent, the lower limit first, not {TiltLow} to {TiltHigh}.");
        if (HomePan < 0 || HomePan > NoLimit || HomeTilt < 0 || HomeTilt > NoLimit)
            throw new DeskException($"{where} can rest at a pan and a tilt of 0 to {NoLimit} per cent, not {HomePan} and {HomeTilt}.");
        if (Beam < 0 || Beam > MaxBeam)
            throw new DeskException($"{where} can have a beam of 1 to {MaxBeam} degrees, or 0 for as its kind has it, not {Beam}.");
        if (PanRange < 0 || PanRange > MaxPanRange || TiltRange < 0 || TiltRange > MaxTiltRange)
        {
            throw new DeskException(
                $"{where} can pan up to {MaxPanRange} and tilt up to {MaxTiltRange} degrees, or 0 for as most heads do, not {PanRange} and {TiltRange}.");
        }
        if (Mark < 0 || Mark > Marks)
            throw new DeskException($"{where} can have color 1 to {Marks} on the Patch view, or 0 for the one its number gives, not {Mark}.");
        if (Address < 1 || Address > Desk.MaxChannels)
        {
            throw new DeskException(
                $"{where} cannot have the address {Address}: the desk has {Desk.MaxUniverses} universes of {Desk.UniverseSize} channels at most.");
        }

        // A light is on one cable: all its channels in one universe.
        if ((Address - 1) / Desk.UniverseSize != (Address + channels.Length - 2) / Desk.UniverseSize)
        {
            int universeEnd = ((Address - 1) / Desk.UniverseSize + 1) * Desk.UniverseSize;
            throw new DeskException(
                $"{where} at address {Desk.ChannelLabel(Address)} with {channels.Length} channels reaches past channel " +
                $"{Desk.ChannelLabel(universeEnd)}, the end of its universe: all channels of a light must be in one universe.");
        }

        string? color = string.IsNullOrEmpty(Color) ? null : Color.ToLowerInvariant();
        if (color is not null && !PlanText.IsColor(color))
            throw new DeskException($"{where}: \"{Color}\" is no color like #ff2000.");

        StagePlace?[] places = Places ?? [];
        if (places.Length > MaxPlaces)
            throw new DeskException($"{where} stands at {places.Length} places of the plan; a light can stand at {MaxPlaces}.");

        // A light at one place is named as before; one at several names the place too.
        var keptPlaces = new StagePlace[places.Length];
        for (int index = 0; index < places.Length; index++)
        {
            StagePlace place = places[index] ?? throw new DeskException($"{where}: place {index + 1} is missing.");
            keptPlaces[index] = place.Checked(plan, places.Length == 1 ? where : $"{where}, at place {index + 1},");
        }

        // a curve for a channel the light has, one for each channel; a floor of 1 to MaxFloor per cent
        ChannelCurve[] curves = Curves ?? [];
        foreach (ChannelCurve curve in curves)
        {
            if (curve is null || curve.Channel < 1 || curve.Channel > channels.Length)
                throw new DeskException($"{where} has {channels.Length} channels: a curve is for one of them.");
            if (curve.Kind is not (ChannelCurve.Switch or ChannelCurve.Floor))
                throw new DeskException($"{where}: a channel's curve is \"{ChannelCurve.Switch}\" or \"{ChannelCurve.Floor}\", not \"{curve.Kind}\".");
            if (curve.Kind == ChannelCurve.Floor && (curve.Percent < 1 || curve.Percent > MaxFloor))
                throw new DeskException($"{where} can keep a channel at a floor of 1 to {MaxFloor} per cent, not {curve.Percent}.");
        }

        if (curves.Select(curve => curve.Channel).Distinct().Count() != curves.Length)
            throw new DeskException($"{where} has two curves for one channel.");

        // a turn needs the axis it turns, a swap both
        bool pan = channels.Contains('P'), tilt = channels.Contains('T');
        return this with
        {
            Name = name,
            Note = PlanText.CheckedNote(Note, where),
            Channels = channels,
            Color = color,
            Places = keptPlaces,
            PanInvert = PanInvert && pan,
            TiltInvert = TiltInvert && tilt,
            SwapPanTilt = SwapPanTilt && pan && tilt,
            Curves = [.. curves.Select(curve => curve.Kind == ChannelCurve.Switch ? curve with { Percent = 0 } : curve).OrderBy(curve => curve.Channel)],
        };
    }
}

/// <summary>A place of a light on the stage plan: where one of its lamps hangs, and how it is drawn there.</summary>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
/// <param name="X">Where it hangs, across: squares from the left edge of the stage.</param>
/// <param name="Y">Where it hangs, from the back: squares from the back edge of the stage.</param>
/// <param name="Angle">How it is turned on the plan, in degrees clockwise, 0 to 359.</param>
public sealed record StagePlace(double X, double Y, int Angle)
{
    /// <summary><see cref="StageLight.Round"/> or <see cref="StageLight.Square"/>.</summary>
    public string Shape { get; init; } = StageLight.Round;

    /// <summary>
    /// How wide it is before it is turned, in whole squares (1 to 32). The light's cells, if it has
    /// several, lie along its longer side; one cell fills it all.
    /// </summary>
    public int Width { get; init; } = 1;

    /// <summary>How deep it is before it is turned, in whole squares (1 to 32).</summary>
    public int Depth { get; init; } = 1;

    /// <summary>
    /// How high its base is, in meters from the floor of the stage (from <see cref="StagePlan.MinHeight"/>, the floor
    /// of the hall in front of a raised stage, to <see cref="StagePlan.MaxHeight"/>), as the 3D view draws it; null for
    /// a place not placed in 3D yet, which stands on the floor under it.
    /// </summary>
    public double? Height { get; init; }

    /// <summary>
    /// How it hangs: <see cref="StageLight.Hanging"/> or <see cref="StageLight.Sideways"/>; null for upright, as on
    /// the floor.
    /// </summary>
    public string? Hang { get; init; }

    /// <summary>
    /// For a light whose beam does not move by itself (a PAR, a bar): how far up or down its beam points, in degrees
    /// from level (90 straight up, -90 straight down), toward where <see cref="Angle"/> turns it; null for as the 3D
    /// view points such a light at first.
    /// </summary>
    public int? Tilt { get; init; }

    /// <summary>True when it stands on a stand from the floor up to its base, as the 3D view draws it.</summary>
    public bool Stand { get; init; }

    /// <summary>The truss it is fixed to, by its <see cref="Truss.Id"/>; null for none. Moving the truss moves it too.</summary>
    public int? Truss { get; init; }

    /// <summary>True when the place has anything of the 3D view.</summary>
    [JsonIgnore]
    public bool HasThreeD => Height is not null || Hang is not null || Tilt is not null || Stand || Truss is not null;

    /// <summary>The place as the desk keeps it: its shape in small letters, to two decimals, its angle from 0 to 359.</summary>
    /// <param name="plan">The plan it is on: its stage says how far the place can be from it.</param>
    /// <param name="where">Names the light in the messages, like "Light 3 of the plan".</param>
    internal StagePlace Checked(StagePlan plan, string where)
    {
        string shape = (Shape ?? StageLight.Round).ToLowerInvariant();
        if (shape is not (StageLight.Round or StageLight.Square))
            throw new DeskException($"{where} can be round or square, not \"{Shape}\".");
        if (Width < 1 || Width > StageLight.MaxSize || Depth < 1 || Depth > StageLight.MaxSize)
            throw new DeskException($"{where} can be 1 to {StageLight.MaxSize} squares wide and deep, not {Width} by {Depth}.");

        if (!double.IsFinite(X) || !double.IsFinite(Y)
            || X < -StagePlan.SideRoom || X > plan.Width + StagePlan.SideRoom
            || Y < -StagePlan.BackRoom || Y > plan.Depth + StagePlan.FrontRoom)
        {
            throw new DeskException($"{where} is not on the plan.");
        }

        if (Height is double height && !(height >= StagePlan.MinHeight && height <= StagePlan.MaxHeight))
        {
            throw new DeskException(
                $"{where} can be {StagePlan.MinHeight.ToString(CultureInfo.InvariantCulture)} to {StagePlan.MaxHeight.ToString(CultureInfo.InvariantCulture)} m high, not {height.ToString(CultureInfo.InvariantCulture)} m.");
        }

        string? hang = Hang?.ToLowerInvariant();
        if (hang is not (null or StageLight.Upright or StageLight.Hanging or StageLight.Sideways))
            throw new DeskException($"{where} can stand upright, hang or be fixed sideways, not \"{Hang}\".");
        if (Tilt is int tilt && (tilt < -90 || tilt > 90))
            throw new DeskException($"{where} can point its beam from 90 degrees down to 90 degrees up, not {tilt}.");

        return this with
        {
            Shape = shape,
            X = Math.Round(X, 2),
            Y = Math.Round(Y, 2),
            Angle = ((Angle % 360) + 360) % 360,
            Height = Height is double kept ? Math.Round(kept, 2) : null,
            Hang = hang == StageLight.Upright ? null : hang,
            // a truss the plan does not have (any more) holds it no longer
            Truss = Truss is int truss && (plan.Trusses ?? []).Any(item => item.Id == truss) ? truss : null,
        };
    }
}

/// <summary>
/// A truss of the rig, for the 3D view: a straight piece of box truss, seen from above at <see cref="X"/>,
/// <see cref="Y"/> (its middle; the foot of an upright one), turned by <see cref="Angle"/>. Lights hang under it,
/// stand on it or are fixed to its side.
/// </summary>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
/// <param name="Id">Its number in the plan; a project file numbers the trusses from 1 in its order.</param>
/// <param name="X">Where its middle is, across: squares from the left edge of the stage.</param>
/// <param name="Y">Where its middle is, from the back: squares from the back edge of the stage.</param>
/// <param name="Angle">How it is turned on the plan, in degrees clockwise, 0 to 359: at 0 it runs across the stage.</param>
public sealed record Truss(int Id, double X, double Y, int Angle)
{
    /// <summary>A truss that hangs from above on chains (a motor, a hoist).</summary>
    public const string Chains = "chains";

    /// <summary>A truss that stands on a tower at each end, down to the floor under it.</summary>
    public const string Towers = "towers";

    /// <summary>A truss that lies on the floor, of the stage or of the hall.</summary>
    public const string Floor = "floor";

    /// <summary>A truss that stands upright on a base plate, as a totem on the stage: <see cref="Length"/> is how tall it is.</summary>
    public const string Upright = "upright";

    /// <summary>The longest name a truss can have.</summary>
    public const int MaxNameLength = 24;

    /// <summary>The shortest a truss can be, in meters.</summary>
    public const double MinLength = 0.5;

    /// <summary>The longest a truss can be, in meters.</summary>
    public const double MaxLength = 32;

    /// <summary>How high a truss is when nothing says: its bottom at 4.5 m over the stage, on chains.</summary>
    public const double DefaultHeight = 4.5;

    /// <summary>What the owner calls it, like "Front truss"; empty for none (the page calls it by its number).</summary>
    public string Name { get; init; } = "";

    /// <summary>How long it is, in meters (0.5 to 32); for an upright truss how tall.</summary>
    public double Length { get; init; } = 3;

    /// <summary>
    /// How high it is, in meters from the floor of the stage: the bottom of a truss that lies (where lights hang under
    /// it), the foot of an upright one. On the floor it is the floor's height (0, or lower in front of a raised stage).
    /// </summary>
    public double Height { get; init; } = DefaultHeight;

    /// <summary>What holds it: <see cref="Chains"/>, <see cref="Towers"/>, <see cref="Floor"/> or <see cref="Upright"/>.</summary>
    public string Support { get; init; } = Chains;

    /// <summary>The truss as the desk keeps it: its name checked, its support in small letters, to two decimals, its angle from 0 to 359.</summary>
    /// <param name="plan">The plan it is on: its stage says how far the truss can be from it.</param>
    /// <param name="where">Names the truss in the messages, like "Truss 2 of the plan".</param>
    internal Truss Checked(StagePlan plan, string where)
    {
        string name = PlanText.Checked(Name, MaxNameLength, where, "a name");
        string support = (Support ?? Chains).ToLowerInvariant();
        if (support is not (Chains or Towers or Floor or Upright))
            throw new DeskException($"{where} can hang on chains, stand on towers, lie on the floor or stand upright, not \"{Support}\".");
        if (!(Length >= MinLength && Length <= MaxLength))
        {
            throw new DeskException(
                $"{where} can be {MinLength.ToString(CultureInfo.InvariantCulture)} to {MaxLength.ToString(CultureInfo.InvariantCulture)} m long, not {Length.ToString(CultureInfo.InvariantCulture)} m.");
        }
        if (!(Height >= StagePlan.MinHeight && Height <= StagePlan.MaxHeight))
        {
            throw new DeskException(
                $"{where} can be {StagePlan.MinHeight.ToString(CultureInfo.InvariantCulture)} to {StagePlan.MaxHeight.ToString(CultureInfo.InvariantCulture)} m high, not {Height.ToString(CultureInfo.InvariantCulture)} m.");
        }
        if (!double.IsFinite(X) || !double.IsFinite(Y)
            || X < -StagePlan.SideRoom || X > plan.Width + StagePlan.SideRoom
            || Y < -StagePlan.BackRoom || Y > plan.Depth + StagePlan.FrontRoom)
        {
            throw new DeskException($"{where} is not on the plan.");
        }

        return this with
        {
            Name = name,
            Support = support,
            X = Math.Round(X, 2),
            Y = Math.Round(Y, 2),
            Angle = ((Angle % 360) + 360) % 360,
            Length = Math.Round(Length, 2),
            Height = Math.Round(Height, 2),
        };
    }
}

/// <summary>How one channel of a light gives its level, see <see cref="StageLight.Curves"/>.</summary>
/// <param name="Channel">The channel of the light, from 1.</param>
/// <param name="Kind"><see cref="Switch"/> or <see cref="Floor"/>.</param>
/// <param name="Percent">For a floor, how high it keeps the channel at least, 1 to <see cref="StageLight.MaxFloor"/> per cent; 0 for a switch.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record ChannelCurve(int Channel, string Kind, int Percent = 0)
{
    /// <summary>The channel only switches: 0 below half (128), full from half on.</summary>
    public const string Switch = "switch";

    /// <summary>The channel keeps at least its floor, also at 0: a filament lamp kept warm.</summary>
    public const string Floor = "floor";
}
