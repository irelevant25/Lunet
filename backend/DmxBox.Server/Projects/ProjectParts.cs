using System.Text.Json.Nodes;

namespace DmxBox.Server.Projects;

/// <summary>
/// The parts of a project: how one ZIP keeps them, a JSON file each (see <see cref="SoundPack"/>), and how Import
/// takes them one by one into the open project.
/// </summary>
/// <remarks>
/// <para>
/// Each file of a part is a project file that holds only that part: "format", "version" and "universes", and the
/// properties of the part. "project.json" holds the same three and whatever no part names (a property of a newer
/// version, one added by hand), and stands for the whole project. Joined, the files are the project file again:
/// </para>
/// <code>
/// project.json     format, version, universes (and what no part names)
/// memories.json    memories (the looks), memoryNotes (the names of the memories)
/// sequences.json   sequences
/// stack.json       stack
/// stage.json       stage (the lights, their kinds, the groups, the plan and its picture)
/// console.json     console
/// effects.json     effects
/// sounds.json      sounds
/// notes.json       notes
/// main.json        channelNotes, independents, memoryIndependents, effectIndependents, soundIndependents
/// outputs.json     boxes, outputs
/// </code>
/// <para>
/// The memories come as one part with their sequences: a memory holds a look or a sequence, and its name is the
/// same for either.
/// </para>
/// </remarks>
internal static class ProjectParts
{
    /// <summary>The whole project: the name of its file in a ZIP, and of the choice that takes everything.</summary>
    public const string Whole = "project";

    /// <summary>The parts, in the order a ZIP and the windows of Export and Import have them.</summary>
    public static readonly string[] Names = ["memories", "stack", "stage", "console", "effects", "sounds", "notes", "main", "outputs"];

    // What every file of a part holds besides its part: what kind of file it is, its version, and the universes,
    // which the looks, the notes under the channel faders and the channels of the stack are as long as.
    private static readonly string[] Frame = ["format", "version", "universes"];

    // The files of each part, and the properties of the project file each holds.
    private static readonly Dictionary<string, (string File, string[] Keys)[]> Files = new(StringComparer.Ordinal)
    {
        ["memories"] = [("memories", ["memories", "memoryNotes"]), ("sequences", ["sequences"])],
        ["stack"] = [("stack", ["stack"])],
        ["stage"] = [("stage", ["stage"])],
        ["console"] = [("console", ["console"])],
        ["effects"] = [("effects", ["effects"])],
        ["sounds"] = [("sounds", ["sounds"])],
        ["notes"] = [("notes", ["notes"])],
        ["main"] = [("main", ["channelNotes", "independents", "memoryIndependents", "effectIndependents", "soundIndependents"])],
        ["outputs"] = [("outputs", ["boxes", "outputs"])],
    };

    // Every property a part names.
    private static readonly HashSet<string> Named = [.. Files.Values.SelectMany(files => files.SelectMany(file => file.Keys))];

    // What each part is called in a sentence: "the memories", "Main's notes and keys".
    private static readonly Dictionary<string, string> Said = new(StringComparer.Ordinal)
    {
        ["memories"] = "the memories",
        ["stack"] = "the stack",
        ["stage"] = "the patch and the stage",
        ["console"] = "the console",
        ["effects"] = "the effects",
        ["sounds"] = "the sounds",
        ["notes"] = "the notes",
        ["main"] = "Main's notes and keys",
        ["outputs"] = "the outputs",
    };

    /// <summary>The names of the files of a part in a ZIP, without ".json": "memories" and "sequences" for the memories.</summary>
    /// <param name="part">One of <see cref="Names"/>.</param>
    public static IEnumerable<string> FilesOf(string part)
    {
        return Files.TryGetValue(part, out (string File, string[] Keys)[]? files) ? files.Select(file => file.File) : [];
    }

    /// <summary>
    /// Splits a project file into the files of its parts, by their names without ".json", in the order of
    /// <see cref="Names"/>: "project" first for the whole project, then each part. A file whose properties the
    /// project does not have is left out.
    /// </summary>
    /// <param name="project">The project file, as <see cref="ProjectFormat.Write"/> writes it.</param>
    /// <param name="parts">The parts to split off; for the whole project, every part and "project".</param>
    public static List<(string File, JsonObject Json)> Split(JsonObject project, IReadOnlyCollection<string> parts)
    {
        var files = new List<(string File, JsonObject Json)>();
        if (parts.Contains(Whole))
        {
            JsonObject whole = FrameOf(project);
            foreach ((string key, JsonNode? value) in project)
            {
                if (!Named.Contains(key) && !Frame.Contains(key))
                    whole[key] = value?.DeepClone();
            }

            files.Add((Whole, whole));
        }

        foreach (string part in Names.Where(name => parts.Contains(Whole) || parts.Contains(name)))
        {
            foreach ((string file, string[] keys) in Files[part])
            {
                if (!keys.Any(project.ContainsKey))
                    continue;

                JsonObject json = FrameOf(project);
                foreach (string key in keys.Where(project.ContainsKey))
                    json[key] = project[key]?.DeepClone();

                files.Add((file, json));
            }
        }

        return files;
    }

    /// <summary>
    /// Joins the files of parts into one project file: every property of each. The frame is the same in all of them;
    /// where a file says otherwise (edited by hand), the highest version and the most universes count.
    /// </summary>
    /// <param name="files">The files, as <see cref="Split"/> made them.</param>
    public static JsonObject Join(IEnumerable<JsonObject> files)
    {
        var project = new JsonObject();
        foreach (JsonObject file in files)
        {
            foreach ((string key, JsonNode? value) in file)
            {
                if ((key == "version" || key == "universes") && project[key] is JsonValue had && value is JsonValue now
                    && had.TryGetValue(out int before) && now.TryGetValue(out int after))
                {
                    project[key] = Math.Max(before, after);
                    continue;
                }

                project[key] = value?.DeepClone();
            }
        }

        return project;
    }

    /// <summary>
    /// The open project with some parts of another in place of its own, for Import. Where a part of the other
    /// reaches into universes the open project does not have, the project gets them: nothing that comes is cut off.
    /// </summary>
    /// <param name="open">The open project.</param>
    /// <param name="from">The project the parts come from.</param>
    /// <param name="parts">The parts to take, of <see cref="Names"/>.</param>
    public static ProjectContent Take(ProjectContent open, ProjectContent from, IReadOnlyCollection<string> parts)
    {
        // The parts whose content is as long as the channels go, or that use channels by their numbers.
        bool usesChannels = parts.Any(part => part is "memories" or "main" or "stack" or "stage" or "console" or "outputs");
        int universes = usesChannels ? Math.Max(open.Universes, from.Universes) : open.Universes;
        int channels = universes * Desk.UniverseSize;

        ProjectContent taken = open with
        {
            Looks = [.. open.Looks.Select(look => Longer(look, channels))],
            ChannelNotes = Longer(open.ChannelNotes, channels),
            Universes = universes,
        };

        if (parts.Contains("memories"))
        {
            taken = taken with
            {
                Looks = [.. from.Looks.Select(look => Longer(look, channels))],
                MemoryNotes = [.. from.MemoryNotes],
                Sequences = [.. from.Sequences],
            };
        }

        if (parts.Contains("stack"))
            taken = taken with { Stack = [.. from.Stack] };
        if (parts.Contains("stage"))
            taken = taken with { Stage = from.Stage, StagePicture = from.StagePicture };
        if (parts.Contains("console"))
            taken = taken with { Console = from.Console };
        if (parts.Contains("effects"))
            taken = taken with { Effects = [.. from.Effects] };
        if (parts.Contains("sounds"))
            taken = taken with { Sounds = [.. from.Sounds] };
        if (parts.Contains("notes"))
            taken = taken with { Notes = from.Notes };
        if (parts.Contains("main"))
        {
            taken = taken with
            {
                ChannelNotes = Longer(from.ChannelNotes, channels),
                Independents = [.. from.Independents],
                MemoryIndependents = [.. from.MemoryIndependents],
                EffectIndependents = [.. from.EffectIndependents],
                SoundIndependents = [.. from.SoundIndependents],
            };
        }

        if (parts.Contains("outputs"))
            taken = taken with { Boxes = [.. from.Boxes], Outputs = [.. from.Outputs] };

        return taken;
    }

    /// <summary>The parts in a sentence, for undo and for what Import says: "the memories, the console and the sounds".</summary>
    /// <param name="parts">Parts of <see cref="Names"/>.</param>
    public static string Words(IEnumerable<string> parts)
    {
        string[] said = [.. Names.Where(parts.Contains).Select(part => Said[part])];
        // "A and B"; "A, B, and C", and "A, and B" where a part says "and" itself ("the patch and the stage")
        return said.Length switch
        {
            0 => "nothing",
            1 => said[0],
            2 when !said.Any(words => words.Contains(" and ", StringComparison.Ordinal)) => $"{said[0]} and {said[1]}",
            _ => $"{string.Join(", ", said[..^1])}, and {said[^1]}",
        };
    }

    // The frame of a project file, for a file of one of its parts.
    private static JsonObject FrameOf(JsonObject project)
    {
        var frame = new JsonObject();
        foreach (string key in Frame.Where(project.ContainsKey))
            frame[key] = project[key]?.DeepClone();
        return frame;
    }

    // The levels of a look, or the notes of the channels, as long as the channels go now: the new ones at zero or
    // without a note.
    private static byte[]? Longer(byte[]? look, int channels)
    {
        if (look is null || look.Length >= channels)
            return look;

        byte[] longer = new byte[channels];
        look.CopyTo(longer, 0);
        return longer;
    }

    private static string[] Longer(string[] notes, int channels)
    {
        if (notes.Length >= channels)
            return [.. notes];

        string[] longer = new string[channels];
        notes.CopyTo(longer, 0);
        Array.Fill(longer, "", notes.Length, channels - notes.Length);
        return longer;
    }
}
