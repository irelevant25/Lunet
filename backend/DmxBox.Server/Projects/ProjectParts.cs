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
/// outputs.json     boxes, outputs, inputs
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
        ["outputs"] = [("outputs", ["boxes", "outputs", "inputs"])],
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
    /// <remarks>
    /// A file names lights and groups by their places in its lists; the open project names them by their numbers,
    /// which have gaps once a light was taken out. So whatever names a light or a group is translated by its place:
    /// the parts that come without the patch name the lights of the open patch at those places, and when the patch
    /// and the stage come, the parts the project keeps name the lights at their places in the new one. What names a
    /// light or a group the patch does not have names none (a step plays nothing, a list leaves it out), and is said.
    /// </remarks>
    /// <param name="open">The open project.</param>
    /// <param name="from">The project the parts come from, as <see cref="ProjectFormat"/> read it from its file.</param>
    /// <param name="parts">The parts to take, of <see cref="Names"/>.</param>
    /// <param name="said">Gets a sentence for each part that names lights or groups the patch does not have.</param>
    public static ProjectContent Take(ProjectContent open, ProjectContent from, IReadOnlyCollection<string> parts, List<string>? said = null)
    {
        ProjectContent taken = TakeParts(open, from, parts);
        StagePlan openPlan = open.Stage ?? StagePlan.Empty;
        string[] naming = [.. Naming.Where(part => parts.Contains("stage") ? !parts.Contains(part) : parts.Contains(part))];
        if (naming.Length == 0)
            return taken;

        // The patch and the stage come: the light at a place of the open patch becomes the one at that place of the new.
        // They do not: the place a file names is that of the open patch.
        StagePlan plan = taken.Stage ?? StagePlan.Empty;
        Func<int, int?> light;
        Func<int, int?> group;
        if (parts.Contains("stage"))
        {
            Dictionary<int, int> lightPlaces = openPlan.Lights.Select((each, index) => (each.Id, index)).ToDictionary();
            Dictionary<int, int> groupPlaces = openPlan.Groups.Select((each, index) => (each.Id, index)).ToDictionary();
            light = id => lightPlaces.TryGetValue(id, out int index) && index < plan.Lights.Length ? plan.Lights[index].Id : null;
            group = id => groupPlaces.TryGetValue(id, out int index) && index < plan.Groups.Length ? plan.Groups[index].Id : null;
        }
        else
        {
            light = place => place >= 1 && place <= plan.Lights.Length ? plan.Lights[place - 1].Id : null;
            group = place => place >= 1 && place <= plan.Groups.Length ? plan.Groups[place - 1].Id : null;
        }

        var renaming = new Renaming(light, group);
        foreach (string part in naming)
        {
            taken = renaming.Of(taken, part);
            if (renaming.Lost > 0)
                said?.Add(Lost(part, renaming.Lost));
            renaming.Lost = 0;
        }

        return taken;
    }

    // The parts that name lights and groups of the patch: by their steps, their controls, their lights.
    private static readonly string[] Naming = ["memories", "stack", "console", "effects"];

    // "The console named 2 lights or groups the patch does not have: they are left out."
    private static string Lost(string part, int count)
    {
        string what = count == 1 ? "light or group" : "lights or groups";
        string now = part switch
        {
            "memories" or "stack" => "those steps play nothing",
            "console" => "those buttons play nothing",
            _ => "they are left out",
        };
        string who = char.ToUpperInvariant(Said[part][0]) + Said[part][1..];
        return $"{who} named {count} {what} the patch does not have: {now}.";
    }

    // Translates what names a light or a group in a part; counts what the patch does not have.
    private sealed class Renaming(Func<int, int?> light, Func<int, int?> group)
    {
        public int Lost { get; set; }

        public ProjectContent Of(ProjectContent content, string part) => part switch
        {
            "memories" => content with { Sequences = [.. content.Sequences.Select(sequence => sequence is null ? null : sequence with { Steps = [.. sequence.Steps.Select(StepOf)] })] },
            "stack" => content with { Stack = [.. content.Stack.Select(step => step with { Step = StepOf(step.Step) })] },
            "effects" => content with { Effects = [.. content.Effects.Select(EffectOf)] },
            "console" => content with { Console = ConsoleOf(content.Console) },
            _ => content,
        };

        private Step StepOf(Step step)
        {
            Func<int, int?>? map = step.Target switch
            {
                Step.Fixture => light,
                Step.Group => group,
                _ => null,
            };
            if (map is null || step.Number == 0)
                return step;

            int? to = map(step.Number);
            if (to is null)
                Lost++;
            return step with { Number = to ?? 0 };
        }

        private Effect? EffectOf(Effect? effect)
        {
            return effect is null ? null : effect with
            {
                Lights = LightsOf(effect.Lights),
                Group = GroupOf(effect.Group),
                Layers = [.. effect.Layers.Select(layer => layer with { Lights = LightsOf(layer.Lights), Group = GroupOf(layer.Group) })],
            };
        }

        // An effect's group: without a group the patch has, it works on its lights, as many as it names (none).
        private int? GroupOf(int? id)
        {
            if (id is not int number)
                return null;

            int? to = group(number);
            if (to is null)
                Lost++;
            return to;
        }

        private int[] LightsOf(int[] ids)
        {
            var kept = new List<int>();
            foreach (int id in ids)
            {
                if (light(id) is { } to)
                    kept.Add(to);
                else
                    Lost++;
            }

            return [.. kept.Distinct()];
        }

        private ConsolePlan? ConsoleOf(ConsolePlan? console)
        {
            return console is null ? null : console with
            {
                Pages = [.. console.Pages.Select(page => page with
                {
                    Controls = [.. page.Controls.Select(control => control with { Targets = TargetsOf(control.Targets) })],
                })],

                // the places of heads a position preset keeps, by the heads of this patch; one it does not have is lost
                Presets = [.. console.Presets.Select(preset => preset with
                {
                    Heads = [.. preset.Heads.Select(head =>
                    {
                        if (head.Light == 0)
                            return head;
                        int? to = light(head.Light);
                        if (to is null)
                            Lost++;
                        return head with { Light = to ?? 0 };
                    })],
                })],
            };
        }

        // A control keeps as many targets as it had (a button drives one thing): one the patch does not have
        // becomes light or group 0, which plays nothing, as a file writes it.
        private ConsoleTarget[] TargetsOf(ConsoleTarget[] targets)
        {
            return [.. targets.Select(target =>
            {
                Func<int, int?>? map = target.Kind switch
                {
                    ConsoleTarget.FixtureKind => light,
                    ConsoleTarget.GroupKind => group,
                    _ => null,
                };
                if (map is null || target.Number == 0)
                    return target;

                int? to = map(target.Number);
                if (to is null)
                    Lost++;
                return target with { Number = to ?? 0 };
            })];
        }
    }

    // The parts as they come, without translating what names lights.
    private static ProjectContent TakeParts(ProjectContent open, ProjectContent from, IReadOnlyCollection<string> parts)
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
            taken = taken with { Boxes = [.. from.Boxes], Outputs = [.. from.Outputs], Inputs = [.. from.Inputs] };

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
