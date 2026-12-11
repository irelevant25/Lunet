namespace DmxBox.Server.Library;

/// <summary>
/// <c>DmxBox.Server --make-lights &lt;file&gt;</c>: makes the lists of lights that Lunet carries in itself, from the
/// repositories of both libraries on GitHub as they stand now, every file read anew (about 2,500, a minute or
/// two), and writes them to the file: <c>backend/DmxBox.Server/Library/lights.json.gz</c>, which the builds of
/// the desk program and of Lunet.exe take in. A developer runs it now and then and commits the file.
/// </summary>
internal static class LightsCommand
{
    public const string Switch = "--make-lights";

    /// <summary>True for the command line of this command: the switch and a file.</summary>
    public static bool Is(string[] args) => args is [Switch, _];

    /// <summary>Makes the lists and writes them; 0 when it worked, 1 when not, with what went wrong on the error output.</summary>
    public static int Run(string path)
    {
        using var http = new HttpClient { Timeout = TimeSpan.FromMinutes(2) };
        http.DefaultRequestHeaders.UserAgent.Add(new System.Net.Http.Headers.ProductInfoHeaderValue(AppInfo.Name, AppInfo.Version));
        var update = new LightsUpdate(http);
        int shown = -1;
        try
        {
            LightsFile? file = update.FetchAsync(null, (done, total) =>
            {
                // a line now and then: every tenth part
                int part = total == 0 ? 10 : done * 10 / total;
                if (Interlocked.Exchange(ref shown, part) != part)
                    Console.WriteLine($"{done} of {total} files of lights read");
            }, CancellationToken.None).GetAwaiter().GetResult();
            if (file is null)
                throw new DeskException("Nothing to read.");

            string full = Path.GetFullPath(path);
            Directory.CreateDirectory(Path.GetDirectoryName(full)!);
            using (FileStream stream = File.Create(full))
                FixtureLibrary.Write(file, stream);
            Console.WriteLine(
                $"{file.Lights.Count(light => light.Library == LibraryLight.Ofl)} lights of the Open Fixture Library and " +
                $"{file.Lights.Count(light => light.Library == LibraryLight.Qlc)} of QLC+, {new FileInfo(full).Length / 1024} KB, in {full}");
            return 0;
        }
        catch (DeskException e)
        {
            Console.Error.WriteLine(e.Message);
            return 1;
        }
    }
}
