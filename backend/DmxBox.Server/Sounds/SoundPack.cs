using System.IO.Compression;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace DmxBox.Server.Sounds;

/// <summary>
/// The ZIP of Lunet: a saved project (see <see cref="ProjectZip"/>), a file of Export, and a backup. It holds each
/// part on its own, as JSON, and the sound files of the project:
/// <code>
/// lumenet-export.json   what it holds: the name of the project and its parts
/// project.json          the frame of the project, for a whole project (see ProjectParts)
/// memories.json         a file for each part of the project, see ProjectParts: memories, sequences,
/// ...                   stack, stage, console, effects, sounds, notes, main, outputs
/// settings.json         the settings of the device that made it
/// keyboard.json         its keyboard shortcuts
/// midi.json             the MIDI controllers of the PC
/// sounds/thunder.mp3    the sound files of the project, when its sounds are in it
/// </code>
/// The page hands the parts over as one text of Export (version 1 of "lumenet-export": the project file, and which
/// of its parts to take) and gets that text back from a ZIP. Import still reads the ZIPs of before: of version 2
/// (until 2026-12-16), which held the whole project file as "project.json" and the stage alone as "stage.json",
/// and those of before 2026-11-26, which held that text as "Name.json" and the sounds in "Name sounds/". The sound
/// files go into the store.
/// </summary>
internal static class SoundPack
{
    /// <summary>The longest file of Export a pack holds.</summary>
    public const int MaxJsonBytes = 64 * 1024 * 1024;

    /// <summary>The most a pack can bring, its sounds and all.</summary>
    public const long MaxPackBytes = 8L * 1024 * 1024 * 1024;

    /// <summary>The file at the top of a pack that says what it holds.</summary>
    public const string ManifestName = "lumenet-export.json";

    /// <summary>The folder of the sound files in a pack.</summary>
    public const string SoundsFolder = "sounds";

    /// <summary>The file of the whole project in a pack: its frame now, the whole project file in a pack of version 2.</summary>
    public const string ProjectFileName = ProjectParts.Whole + ".json";

    // The text of Export the page reads, and the layout of the pack. Version 3 keeps each part of the project in a
    // file of its own; version 2 held the whole project file and the stage alone.
    private const string ExportFormat = "lumenet-export";
    private const int TextVersion = 1;
    private const int PackVersion = 3;
    private const int WholeFileVersion = 2;

    /// <summary>The parts of a device a pack can hold, each a JSON file of that name at its top, in this order.</summary>
    public static readonly string[] DeviceParts = ["settings", "keyboard", "midi"];

    // Indented, and letters beyond ASCII as they are: the files stay readable, notes and names too.
    private static readonly JsonSerializerOptions Indented = new()
    {
        WriteIndented = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>
    /// Writes a pack from a text of Export: the parts of its project that it asks for, each a file of its own, the
    /// parts of the device, and the file of every sound of the project that the store has, each once, when the
    /// sounds are among the parts.
    /// </summary>
    /// <param name="output">Where the ZIP goes; it stays open.</param>
    /// <param name="json">
    /// The text of Export, as the page makes it: "project" (the project file) and "projectParts" (the parts to take:
    /// "project" for all of it, else some of <see cref="ProjectParts.Names"/>; all of it when it names none), and
    /// "settings", "keyboard", "midi".
    /// </param>
    /// <param name="store">The sound files of the desk program.</param>
    /// <returns>The names of the files of sounds the store does not have: those are not in the pack.</returns>
    /// <exception cref="DeskException">The text is no JSON of Export.</exception>
    public static string[] Write(Stream output, string json, SoundStore store)
    {
        JsonObject export = ParseExport(json);
        JsonObject? project = export["project"] as JsonObject;
        (string Part, JsonNode Json)[] device = [.. DeviceParts.Where(part => export[part] is not null).Select(part => (part, export[part]!))];

        using var zip = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true);
        return WriteParts(
            zip,
            (string?)export["name"] ?? "",
            project,
            project is null ? [] : PartsAskedFor(export),
            device,
            (_, hash) => store.PathOf(hash) is { } path ? File.OpenRead(path) : null);
    }

    /// <summary>
    /// Writes a pack into a ZIP that is being made: what it holds, a file for each part of the project that is asked
    /// for and has something, the parts of the device, and the sound files of the project when its sounds are among
    /// the parts.
    /// </summary>
    /// <param name="zip">The ZIP, being made.</param>
    /// <param name="name">The name of the project.</param>
    /// <param name="project">The project file; null for none.</param>
    /// <param name="parts">The parts of the project: "project" for all of it, else some of <see cref="ProjectParts.Names"/>.</param>
    /// <param name="device">The parts of the device (settings, keyboard, midi) with their texts.</param>
    /// <param name="openSound">Opens the file of a sound, by its name and its hash; null for one there is none of.</param>
    /// <returns>The names of the sound files there were none of: those are not in the pack.</returns>
    internal static string[] WriteParts(
        ZipArchive zip,
        string name,
        JsonObject? project,
        IReadOnlyCollection<string> parts,
        IReadOnlyList<(string Part, JsonNode Json)> device,
        Func<string, string, Stream?> openSound)
    {
        List<(string File, JsonObject Json)> files = project is null ? [] : ProjectParts.Split(project, parts);
        string[] written =
        [
            .. parts.Contains(ProjectParts.Whole) && project is not null ? [ProjectParts.Whole] : Array.Empty<string>(),
            .. ProjectParts.Names.Where(part => ProjectParts.FilesOf(part).Any(file => files.Any(each => each.File == file))),
            .. device.Select(part => part.Part),
        ];
        var manifest = new JsonObject
        {
            ["format"] = ExportFormat,
            ["version"] = PackVersion,
            ["name"] = name,
            ["parts"] = new JsonArray([.. written.Select(part => (JsonNode)part)]),
        };

        WriteText(zip, ManifestName, manifest.ToJsonString(Indented));
        foreach ((string file, JsonObject json) in files)
            WriteText(zip, file + ".json", json.ToJsonString(Indented));
        foreach ((string part, JsonNode json) in device)
            WriteText(zip, part + ".json", json.ToJsonString(Indented));

        var missing = new List<string>();
        if (project is null || !written.Contains("sounds"))
            return [];

        var done = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach ((string file, string hash) in SoundsOf(project))
        {
            if (!done.Add(file))
                continue;

            using Stream? from = openSound(file, hash);
            if (from is null)
            {
                missing.Add(file);
                continue;
            }

            // sound files are packed already: stored as they are
            ZipArchiveEntry entry = zip.CreateEntry($"{SoundsFolder}/{file}", CompressionLevel.NoCompression);
            using Stream to = entry.Open();
            from.CopyTo(to);
        }

        return [.. missing];
    }

    /// <summary>
    /// Reads a pack for Import: takes every sound file in a folder of it into the store, and gives back its parts as
    /// one text of Export, as the page reads it: "project" (the parts of the project it holds, as one project file),
    /// "whole" (true when that is the whole project), the stage alone of a pack of version 2, and the parts of the
    /// device. A pack of before 2026-11-26 gives its own text.
    /// </summary>
    /// <param name="pack">The ZIP; it must be seekable, and it stays open.</param>
    /// <param name="store">The sound files of the desk program.</param>
    /// <param name="cancel">Stops it.</param>
    /// <returns>The text of Export, and the names of the files that could not be taken (no sound, too big, damaged).</returns>
    /// <exception cref="DeskException">It is no ZIP, it is damaged, holds no file of Export, or a newer Lunet made it.</exception>
    public static async Task<(string Json, string[] LeftOut)> ReadAsync(Stream pack, SoundStore store, CancellationToken cancel)
    {
        try
        {
            return await ReadWholeAsync(pack, store, cancel);
        }
        catch (InvalidDataException)
        {
            // the directory of the ZIP, or the head of one of its files: the library finds it only as it comes to it
            throw new DeskException("The ZIP is damaged and cannot be read. Export it again, or take another backup.");
        }
    }

    private static async Task<(string Json, string[] LeftOut)> ReadWholeAsync(Stream pack, SoundStore store, CancellationToken cancel)
    {
        ZipArchive zip;
        try
        {
            zip = new ZipArchive(pack, ZipArchiveMode.Read, leaveOpen: true);
        }
        catch (InvalidDataException)
        {
            throw new DeskException("The file is no ZIP of Export.");
        }

        using (zip)
        {
            string json = zip.GetEntry(ManifestName) is { } manifest
                ? TextOfParts(zip, manifest)
                : await TextOfBeforeAsync(zip, cancel);

            // What the project names for its files: a sound is filed under the sum of its bytes, so one that was damaged in
            // the ZIP would lie in the store under another one, and the project's sound would have no file, without a word.
            HashSet<string> named = ParseExport(json)["project"] is JsonObject whole ? [.. SoundsOf(whole).Select(sound => sound.Hash)] : [];
            var leftOut = new List<string>();
            foreach (ZipArchiveEntry entry in zip.Entries)
            {
                bool inFolder = entry.FullName.Contains('/', StringComparison.Ordinal) && entry.Name.Length > 0;
                if (!inFolder || !SoundStore.Endings.Contains(Path.GetExtension(entry.Name).ToLowerInvariant()))
                    continue;

                try
                {
                    await using Stream from = entry.Open();
                    await store.AddAsync(from, entry.Name, cancel, named.Count > 0 ? named : null);
                }
                catch (Exception e) when (e is DeskException or InvalidDataException)
                {
                    leftOut.Add(entry.Name);
                }
            }

            return (json, [.. leftOut]);
        }
    }

    /// <summary>
    /// The whole project a pack holds, as one project file: its frame and every part of it (a pack of now), or its
    /// project file (a pack of version 2). Null for a pack without a whole project: a file of Export of some parts,
    /// or of the settings of a device alone.
    /// </summary>
    /// <param name="zip">The pack.</param>
    /// <exception cref="DeskException">A newer Lunet made it, or a file of it is no JSON.</exception>
    public static string? WholeProjectOf(ZipArchive zip)
    {
        if (zip.GetEntry(ProjectFileName) is null)
            return null;

        int version = zip.GetEntry(ManifestName) is { } manifest ? VersionOf(ManifestOf(manifest)) : WholeFileVersion;
        JsonNode? project = version <= WholeFileVersion ? JsonOf(zip.GetEntry(ProjectFileName)!) : ProjectOf(zip, wholeOnly: true);
        return project?.ToJsonString(Indented);
    }

    /// <summary>
    /// A name for a file: without what a file name cannot have on Windows, also on Linux (which bars only
    /// "/"), so that a backup or an export made on a Raspberry Pi can be copied to any PC and to Google Drive.
    /// </summary>
    public static string SafeName(string? name)
    {
        string kept = new([.. (name ?? "").Where(letter => !char.IsControl(letter) && !BarredInNames.Contains(letter))]);
        kept = kept.Trim().TrimEnd('.');
        return kept.Length == 0 ? "Lunet" : kept;
    }

    // What Windows bars from file names, besides the control characters.
    private static readonly char[] BarredInNames = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];

    // The parts of the project a text of Export asks for: those it names, "project" among them for the whole project;
    // all of it when it names none (a page of before, a backup).
    private static string[] PartsAskedFor(JsonObject export)
    {
        if (export["projectParts"] is not JsonArray named)
            return [ProjectParts.Whole];

        return
        [
            .. named
                .Select(node => node is JsonValue value && value.TryGetValue(out string? part) ? part : "")
                .Where(part => part == ProjectParts.Whole || ProjectParts.Names.Contains(part))
                .Distinct(StringComparer.Ordinal),
        ];
    }

    // The parts of a pack with a manifest as one text of Export.
    private static string TextOfParts(ZipArchive zip, ZipArchiveEntry manifest)
    {
        JsonObject said = ManifestOf(manifest);
        var export = new JsonObject
        {
            ["format"] = ExportFormat,
            ["version"] = TextVersion,
            ["name"] = (string?)said["name"] ?? "",
        };

        if (VersionOf(said) <= WholeFileVersion)
        {
            // project.json the whole project file, stage.json the stage alone
            foreach (string part in (string[])[ProjectParts.Whole, "stage", .. DeviceParts])
            {
                if (zip.GetEntry(part + ".json") is { } entry)
                    export[part] = JsonOf(entry);
            }

            export["whole"] = export[ProjectParts.Whole] is JsonObject;
            return export.ToJsonString(Indented);
        }

        if (ProjectOf(zip, wholeOnly: false) is { } project)
        {
            export[ProjectParts.Whole] = project;
            export["whole"] = zip.GetEntry(ProjectFileName) is not null;
        }

        foreach (string part in DeviceParts)
        {
            if (zip.GetEntry(part + ".json") is { } entry)
                export[part] = JsonOf(entry);
        }

        return export.ToJsonString(Indented);
    }

    // The files of the project's parts in a pack of now, joined into one project file: the frame and every part there
    // is a file of. Null when it holds none; with "wholeOnly", when it holds no frame (project.json).
    private static JsonObject? ProjectOf(ZipArchive zip, bool wholeOnly)
    {
        if (wholeOnly && zip.GetEntry(ProjectFileName) is null)
            return null;

        var files = new List<JsonObject>();
        IEnumerable<string> names = [ProjectParts.Whole, .. ProjectParts.Names.SelectMany(ProjectParts.FilesOf)];
        foreach (string name in names)
        {
            if (zip.GetEntry(name + ".json") is not { } entry)
                continue;

            files.Add(JsonOf(entry) as JsonObject ?? throw new DeskException($"{entry.Name} in the ZIP is no project file of a part."));
        }

        return files.Count == 0 ? null : ProjectParts.Join(files);
    }

    // The manifest of a pack, checked: a file of Lunet, of a version this one reads.
    private static JsonObject ManifestOf(ZipArchiveEntry manifest)
    {
        JsonObject said = JsonOf(manifest) as JsonObject ?? throw new DeskException($"The {ManifestName} of the ZIP says nothing.");
        if ((string?)said["format"] != ExportFormat)
            throw new DeskException($"The {ManifestName} of the ZIP is no file of Lunet.");
        if (said["version"]?.GetValueKind() != JsonValueKind.Number || (int)said["version"]! > PackVersion)
            throw new DeskException("A newer Lunet made the ZIP: this one cannot read it.");

        return said;
    }

    private static int VersionOf(JsonObject manifest)
    {
        return (int)manifest["version"]!;
    }

    // A pack of before 2026-11-26: the text of Export at its top, as it was written.
    private static async Task<string> TextOfBeforeAsync(ZipArchive zip, CancellationToken cancel)
    {
        ZipArchiveEntry json = zip.Entries.FirstOrDefault(entry =>
                !entry.FullName.Contains('/', StringComparison.Ordinal) && entry.Name.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
            ?? throw new DeskException("The ZIP holds no file of Export (a .json at its top).");
        if (json.Length > MaxJsonBytes)
            throw new DeskException($"The file of Export in the ZIP is bigger than {MaxJsonBytes >> 20} MB.");

        using var reader = new StreamReader(json.Open(), Encoding.UTF8);
        return await reader.ReadToEndAsync(cancel);
    }

    private static JsonNode? JsonOf(ZipArchiveEntry entry)
    {
        if (entry.Length > MaxJsonBytes)
            throw new DeskException($"{entry.Name} in the ZIP is bigger than {MaxJsonBytes >> 20} MB.");
        try
        {
            using Stream from = entry.Open();
            return JsonNode.Parse(from);
        }
        catch (JsonException)
        {
            throw new DeskException($"{entry.Name} in the ZIP is no JSON.");
        }
    }

    private static void WriteText(ZipArchive zip, string name, string text)
    {
        ZipArchiveEntry entry = zip.CreateEntry(name, CompressionLevel.Optimal);
        using var writer = new StreamWriter(entry.Open(), new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
        writer.Write(text);
    }

    /// <summary>Whether a text of Export holds a project file of Lunet: a backup of anything else is refused.</summary>
    /// <param name="json">The text of Export.</param>
    /// <exception cref="DeskException">The text is no JSON of Export.</exception>
    public static bool HoldsProject(string json)
    {
        return ParseExport(json)["project"] is JsonObject project
            && project["format"] is JsonValue format
            && format.TryGetValue(out string? name)
            && name == ProjectFormat.FormatName;
    }

    // The text of Export as the page makes it.
    private static JsonObject ParseExport(string json)
    {
        try
        {
            return JsonNode.Parse(json) as JsonObject ?? throw new DeskException("The file of Export is no JSON object.");
        }
        catch (JsonException)
        {
            throw new DeskException("The file of Export is no JSON.");
        }
    }

    // The sounds of a project file: their files and hashes.
    private static IEnumerable<(string File, string Hash)> SoundsOf(JsonObject project)
    {
        if (project["sounds"] is not JsonArray sounds)
            yield break;

        foreach (JsonNode? sound in sounds)
        {
            if (sound?["file"]?.GetValueKind() != JsonValueKind.String || sound["hash"]?.GetValueKind() != JsonValueKind.String)
                continue;

            string file = (string)sound["file"]!;
            string hash = ((string)sound["hash"]!).Trim().ToLowerInvariant();
            if (file.Length == 0 || file.IndexOfAny(['/', '\\']) >= 0 || !SoundStore.IsHash(hash))
                continue;

            yield return (file, hash);
        }
    }
}
