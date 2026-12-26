using System.IO.Compression;
using System.Text.Json.Nodes;

namespace DmxBox.Server.Projects;

/// <summary>
/// A saved project: one ZIP, "Show.zip", the same kind of file as Export and a backup make (see
/// <see cref="SoundPack"/>): a JSON file for each part of the project (see <see cref="ProjectParts"/>) and the
/// sound files of its sounds. A project file of before ("Show.json", with its sounds in a folder "Show sounds"
/// beside it) is still read; saving it writes the ZIP and leaves those files where they are.
/// </summary>
internal static class ProjectZip
{
    /// <summary>The ending of a saved project.</summary>
    public const string Ending = ".zip";

    /// <summary>
    /// True for a ZIP that holds a whole project ("project.json" at its top): a saved project, a backup, or a file of
    /// Export with the project in it. False for any other file, also one that cannot be read.
    /// </summary>
    /// <param name="path">The file.</param>
    public static bool HoldsProject(string path)
    {
        try
        {
            using ZipArchive zip = ZipFile.OpenRead(path);
            return zip.GetEntry(SoundPack.ProjectFileName) is not null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            return false;
        }
    }

    /// <summary>
    /// Writes a project as one ZIP: a temporary file first, which then takes the place of the old one, so the file
    /// is always whole, the old one or the new one, also when the program or the PC stops half way. A sound file the
    /// store does not have comes from the file it replaces, where that has it.
    /// </summary>
    /// <param name="path">The file, ending in ".zip".</param>
    /// <param name="name">The name of the project.</param>
    /// <param name="content">The project.</param>
    /// <param name="store">The sound files of the desk program; null for none (the tests of other parts).</param>
    /// <param name="keepOldAs">Where the old file goes as the new one takes its place (an earlier version); null: it goes.</param>
    /// <returns>The names of the sound files there were none of: those are not in the file.</returns>
    /// <exception cref="IOException">The file cannot be written.</exception>
    /// <exception cref="UnauthorizedAccessException">The file may not be written.</exception>
    public static string[] Write(string path, string name, ProjectContent content, SoundStore? store, string? keepOldAs = null)
    {
        JsonObject project = (JsonObject)JsonNode.Parse(ProjectFormat.WriteText(content))!;
        string temporary = path + ".tmp";
        string[] missing;
        Directory.CreateDirectory(Path.GetDirectoryName(path) ?? ".");
        try
        {
            using (ZipArchive? old = OpenOld(path))
            {
                using var stream = new FileStream(temporary, FileMode.Create, FileAccess.Write, FileShare.None);
                using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
                    missing = SoundPack.WriteParts(zip, name, project, [ProjectParts.Whole], [], (file, hash) => OpenSound(store, old, file, hash));

                stream.Flush(flushToDisk: true);   // on the disk for sure, before the old file goes
            }

            DiskRoom.RequireLeft(Path.GetDirectoryName(path) ?? ".", "the project");

            MoveInPlace(temporary, path, keepOldAs);
        }
        catch
        {
            // a save that failed leaves no half file the size of all the sounds beside the project
            TryDelete(temporary);
            throw;
        }

        return missing;
    }

    // The new file takes the place of the old one, which goes to "keepOldAs" in the same step where it is given: no
    // moment without the file, and no copy of it written. A cloud drive or a virus scanner that holds the old file a
    // moment is waited for: three tries, a quarter of a second apart.
    private static void MoveInPlace(string temporary, string path, string? keepOldAs)
    {
        for (int attempt = 1; ; attempt++)
        {
            try
            {
                if (keepOldAs is not null && File.Exists(path))
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(keepOldAs)!);
                    File.Replace(temporary, path, keepOldAs, ignoreMetadataErrors: true);
                }
                else
                {
                    File.Move(temporary, path, overwrite: true);
                }

                return;
            }
            catch (IOException) when (attempt < 3)
            {
                Thread.Sleep(250);
            }
        }
    }

    private static void TryDelete(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // what could not be written may not go either; the next save writes over it
        }
    }

    /// <summary>
    /// Reads a project from its ZIP, and takes its sound files into the store: each sound plays the file the ZIP has
    /// under its name (a file changed there is what it plays now), else the one the store has.
    /// </summary>
    /// <param name="path">The file.</param>
    /// <param name="store">The sound files of the desk program; null for none (the tests of other parts).</param>
    /// <returns>The project.</returns>
    /// <exception cref="InvalidDataException">The file is no ZIP, or holds no project the program can use.</exception>
    /// <exception cref="DeskException">A newer Lunet made it, or a file of it is no JSON.</exception>
    public static ProjectContent Read(string path, SoundStore? store)
    {
        using ZipArchive zip = ZipFile.OpenRead(path);
        string text = SoundPack.WholeProjectOf(zip)
            ?? throw new InvalidDataException($"It holds no project: there is no {SoundPack.ProjectFileName} in it.");
        ProjectContent content = ProjectFormat.ReadText(text);
        if (store is null || !content.Sounds.Any(sound => sound is not null))
            return content;

        Sound?[] sounds = [.. content.Sounds];
        var taken = new Dictionary<string, SoundFileInfo>(StringComparer.OrdinalIgnoreCase);
        for (int index = 0; index < sounds.Length; index++)
        {
            if (sounds[index] is not { } sound)
                continue;

            if (!taken.TryGetValue(sound.File, out SoundFileInfo? info))
            {
                if (zip.GetEntry($"{SoundPack.SoundsFolder}/{sound.File}") is not { } entry)
                    continue;   // the one the store has, if any

                // the store has it already, as the ZIP has it (the same length and checksum, which the ZIP gives without
                // reading it): taken as it is, where it was read, hashed and copied again at every load
                if (store.SameAs(sound.Hash, sound.File, entry.Length, entry.Crc32) is { } same)
                {
                    taken[sound.File] = info = same;
                    sounds[index] = sound with { Hash = info.Hash, Seconds = info.Seconds };
                    continue;
                }

                try
                {
                    using Stream from = entry.Open();
                    info = store.Add(from, sound.File);
                    taken[sound.File] = info;
                }
                catch (DeskException)
                {
                    continue;   // a file there that cannot be played: the one the store has, if any
                }
            }

            sounds[index] = sound with { Hash = info.Hash, Seconds = info.Seconds };
        }

        return content with { Sounds = sounds };
    }

    // The file a save replaces, to take sound files from that the store does not have; null for none.
    private static ZipArchive? OpenOld(string path)
    {
        if (!File.Exists(path))
            return null;

        try
        {
            return ZipFile.OpenRead(path);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidDataException)
        {
            return null;
        }
    }

    // The file of a sound: the store's, else the one in the file a save replaces.
    private static Stream? OpenSound(SoundStore? store, ZipArchive? old, string file, string hash)
    {
        if (store?.PathOf(hash) is { } path)
        {
            try
            {
                return File.OpenRead(path);
            }
            catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException)
            {
                // gone since it was found: the one in the old file, if any
            }
        }

        try
        {
            return old?.GetEntry($"{SoundPack.SoundsFolder}/{file}")?.Open();
        }
        catch (InvalidDataException)
        {
            return null;   // damaged in the old file: missing, as one there is none of; every Save failed on it before
        }
    }
}
