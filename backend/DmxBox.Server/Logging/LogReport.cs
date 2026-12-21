using System.Globalization;
using System.IO.Compression;
using System.Runtime.InteropServices;
using System.Text;

namespace DmxBox.Server.Logging;

/// <summary>
/// A report to send with a question or after a fault: one ZIP, made on the desk's PC from what it keeps there. The
/// log of the last days, the guard's notes of its restarts, the versions of Lunet and of the system, and the open
/// project without its sound files. Settings, About offers it; it goes nowhere by itself.
/// </summary>
internal static class LogReport
{
    /// <summary>The name of the ZIP for the browser: "Lunet report 2026-12-21 14.05.zip".</summary>
    /// <param name="now">The time of this PC.</param>
    public static string FileName(DateTime now) =>
        $"Lunet report {now.ToString("yyyy-MM-dd HH.mm", CultureInfo.InvariantCulture)}.zip";

    /// <summary>Writes the report.</summary>
    /// <param name="output">Where the ZIP goes; it stays open.</param>
    /// <param name="log">The log in files.</param>
    /// <param name="project">The open project's name.</param>
    /// <param name="projectFile">The open project as a project file.</param>
    public static void Write(Stream output, LogFile log, string project, string projectFile)
    {
        using var zip = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true);
        WriteText(zip, "about.txt", About(project));
        WriteText(zip, "project.json", projectFile);
        foreach (string file in log.Files())
            CopyShared(zip, "logs/" + Path.GetFileName(file), file);

        // The guard writes beside the folder of the log: when it started the desk program again, and why it did not.
        string? beside = Path.GetDirectoryName(log.Folder);
        if (beside is not null && File.Exists(Path.Combine(beside, "guard.log")))
            CopyShared(zip, "guard.log", Path.Combine(beside, "guard.log"));
    }

    private static string About(string project)
    {
        var about = new StringBuilder();
        about.AppendLine(CultureInfo.InvariantCulture, $"{AppInfo.Name} {AppInfo.Version}");
        about.AppendLine(CultureInfo.InvariantCulture, $"Made: {DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)}");
        about.AppendLine(CultureInfo.InvariantCulture, $"System: {RuntimeInformation.OSDescription} ({RuntimeInformation.OSArchitecture})");
        about.AppendLine(CultureInfo.InvariantCulture, $".NET: {RuntimeInformation.FrameworkDescription}");
        about.AppendLine(CultureInfo.InvariantCulture, $"Processors: {Environment.ProcessorCount}");
        try
        {
            using var self = System.Diagnostics.Process.GetCurrentProcess();
            about.AppendLine(CultureInfo.InvariantCulture, $"Running since: {self.StartTime.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture)}");
        }
        catch (Exception e) when (e is InvalidOperationException or NotSupportedException or System.ComponentModel.Win32Exception)
        {
            // the system does not say
        }

        about.AppendLine(CultureInfo.InvariantCulture, $"Project: {project}");
        return about.ToString();
    }

    private static void WriteText(ZipArchive zip, string name, string text)
    {
        using var writer = new StreamWriter(zip.CreateEntry(name, CompressionLevel.Optimal).Open(), new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
        writer.Write(text);
    }

    // A file the desk program may be writing right now: read as another program would.
    private static void CopyShared(ZipArchive zip, string name, string file)
    {
        try
        {
            using var source = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using Stream entry = zip.CreateEntry(name, CompressionLevel.Optimal).Open();
            source.CopyTo(entry);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // gone or locked just now: the report goes without it
        }
    }
}
