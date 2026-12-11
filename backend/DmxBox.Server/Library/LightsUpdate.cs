using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace DmxBox.Server.Library;

/// <summary>
/// Reads the two fixture libraries from their repositories on GitHub: how each stands now (four questions to
/// GitHub's interface, which allows 60 an hour without a login), then the file of every light that is new or
/// changed since the lists in use were made: git names the content of each file, so an unchanged one keeps
/// its light as it is. A fresh read (no lists yet, <c>--make-lights</c>) reads all of them, about 2,500.
/// </summary>
internal sealed partial class LightsUpdate
{
    public const string OflRepository = "OpenLightingProject/open-fixture-library";
    public const string OflFolder = "fixtures";
    public const string QlcRepository = "mcallegari/qlcplus";
    public const string QlcFolder = "resources/fixtures";

    // How many files are read at once.
    private const int AtOnce = 8;

    private readonly HttpClient _http;
    private readonly ILogger? _log;
    private readonly string _api;
    private readonly string _raw;

    /// <param name="http">Asks GitHub; it should name the program (User-Agent), as GitHub asks.</param>
    /// <param name="log">Says which files could not be read.</param>
    /// <param name="api">GitHub's interface; another one only for tests.</param>
    /// <param name="raw">Where GitHub gives the files of a repository; another place only for tests.</param>
    public LightsUpdate(HttpClient http, ILogger? log = null, string api = "https://api.github.com", string raw = "https://raw.githubusercontent.com")
    {
        _http = http;
        _log = log;
        _api = api.TrimEnd('/');
        _raw = raw.TrimEnd('/');
    }

    /// <summary>
    /// The lists as the libraries have them now; null when neither repository changed since
    /// <paramref name="current"/> was made.
    /// </summary>
    /// <param name="current">The lists in use: their unchanged lights are taken over; null to read every file.</param>
    /// <param name="progress">Told the files read so far, and how many there are to read.</param>
    /// <exception cref="DeskException">GitHub cannot be reached, or asks to wait.</exception>
    public async Task<LightsFile?> FetchAsync(LightsFile? current, Action<int, int>? progress, CancellationToken cancel)
    {
        string oflCommit = await CommitAsync(OflRepository, cancel);
        string qlcCommit = await CommitAsync(QlcRepository, cancel);
        if (current is not null && current.Lights.Length > 0
            && current.Commits.GetValueOrDefault(LibraryLight.Ofl) == oflCommit && current.Commits.GetValueOrDefault(LibraryLight.Qlc) == qlcCommit)
        {
            return null;
        }

        TreeEntry[] oflTree = await TreeAsync(OflRepository, oflCommit, OflFolder, cancel);
        TreeEntry[] qlcTree = await TreeAsync(QlcRepository, qlcCommit, QlcFolder, cancel);
        Dictionary<string, string> makers = await MakersAsync(oflCommit, cancel);

        var known = new Dictionary<string, LibraryLight>(StringComparer.Ordinal);
        foreach (LibraryLight light in current?.Lights ?? [])
            known.TryAdd(light.Source, light);

        var jobs = new List<(string Source, string Sha, string Address, Func<string, LibraryLight?> Make)>();
        var kept = new List<LibraryLight>();
        foreach (TreeEntry entry in oflTree.Where(entry => entry.Type == "blob" && OflFile().IsMatch(entry.Path)))
        {
            string source = entry.Path[..^".json".Length];
            string folder = source.Split('/')[0];
            string maker = makers.GetValueOrDefault(folder) ?? LibraryText.Words(folder);
            if (known.TryGetValue(source, out LibraryLight? same) && same.Sha == entry.Sha)
            {
                kept.Add(same);
                continue;
            }

            jobs.Add((source, entry.Sha, $"{_raw}/{OflRepository}/{oflCommit}/{OflFolder}/{entry.Path}", text =>
            {
                using JsonDocument document = JsonDocument.Parse(text);
                // a light that moved, or is sold under another name, is listed under the name it has now
                return OflReader.RedirectOf(document.RootElement) is null ? OflReader.Read(document.RootElement, source, maker) : null;
            }));
        }

        foreach (TreeEntry entry in qlcTree.Where(entry => entry.Type == "blob" && QlcFile().IsMatch(entry.Path)))
        {
            string source = LibraryLight.QlcPrefix + entry.Path;
            if (known.TryGetValue(source, out LibraryLight? same) && same.Sha == entry.Sha)
            {
                kept.Add(same);
                continue;
            }

            string[] parts = entry.Path.Split('/');
            string address = $"{_raw}/{QlcRepository}/{qlcCommit}/{QlcFolder}/{Uri.EscapeDataString(parts[0])}/{Uri.EscapeDataString(parts[1])}";
            jobs.Add((source, entry.Sha, address, text => QlcReader.Read(text, source)));
        }

        int done = 0;
        int unread = 0;
        progress?.Invoke(0, jobs.Count);
        var made = new System.Collections.Concurrent.ConcurrentBag<LibraryLight>();
        await Parallel.ForEachAsync(jobs, new ParallelOptions { MaxDegreeOfParallelism = AtOnce, CancellationToken = cancel }, async (job, token) =>
        {
            string? text = null;
            try
            {
                text = await TextAsync(job.Address, token);
            }
            catch (DeskException e)
            {
                // GitHub did not give the file: the lists would miss it, so they are not taken (see below)
                Interlocked.Increment(ref unread);
                _log?.LogInformation("The light {Source} of the libraries could not be fetched: {Message}", job.Source, e.Message);
            }

            if (text is not null)
            {
                try
                {
                    if (job.Make(text) is { Modes.Length: > 0 } light)
                        made.Add(light with { Sha = job.Sha });
                }
                catch (Exception e) when (e is JsonException or DeskException or InvalidOperationException or ArgumentException or KeyNotFoundException)
                {
                    // a file that cannot be made into a light is left out, as the page left it out
                    _log?.LogInformation("The light {Source} of the libraries cannot be read: {Message}", job.Source, e.Message);
                }
            }

            progress?.Invoke(Interlocked.Increment(ref done), jobs.Count);
        });
        if (unread > 0)
            throw new DeskException($"GitHub did not give {unread} of the {jobs.Count} files of lights: the lists stay as they were. Try again later.");

        LibraryLight[] lights = kept.Concat(made)
            .OrderBy(light => light.Maker, StringComparer.OrdinalIgnoreCase)
            .ThenBy(light => light.Model, StringComparer.OrdinalIgnoreCase)
            .ThenBy(light => light.Library, StringComparer.Ordinal)
            .ThenBy(light => light.Source, StringComparer.Ordinal)
            .ToArray();
        return new LightsFile(
            LightsFile.ThisFormat,
            LightsFile.ThisVersion,
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            new Dictionary<string, string> { [LibraryLight.Ofl] = oflCommit, [LibraryLight.Qlc] = qlcCommit },
            lights);
    }

    /// <summary>A file of a light of the Open Fixture Library: its maker's folder, in small letters, and its file, which a few write with capitals.</summary>
    [GeneratedRegex(@"^[a-z0-9-]+/[A-Za-z0-9-]+\.json$")]
    private static partial Regex OflFile();

    /// <summary>A file of a light of QLC+: a folder (the maker) and a name, with only the signs the library uses.</summary>
    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9_.()+&,-]*/[A-Za-z0-9][A-Za-z0-9_.()+&,-]*\.qxf$")]
    private static partial Regex QlcFile();

    private sealed record TreeEntry(string Path, string Type, string Sha);

    // How the main branch of a repository stands: the name of its newest commit.
    private async Task<string> CommitAsync(string repository, CancellationToken cancel)
    {
        using JsonDocument answer = await JsonAsync($"{_api}/repos/{repository}/commits/HEAD", cancel);
        return answer.RootElement.TryGetProperty("sha", out JsonElement sha) && sha.GetString() is { Length: > 0 } name
            ? name
            : throw new DeskException("GitHub did not say how the libraries stand.");
    }

    // Every file under a folder of the repository at that commit, each with the name git gives its content.
    private async Task<TreeEntry[]> TreeAsync(string repository, string commit, string folder, CancellationToken cancel)
    {
        using JsonDocument answer = await JsonAsync($"{_api}/repos/{repository}/git/trees/{commit}:{folder}?recursive=1", cancel);
        if (!answer.RootElement.TryGetProperty("tree", out JsonElement tree) || tree.ValueKind != JsonValueKind.Array)
            throw new DeskException("GitHub did not list the files of the libraries.");
        return tree.EnumerateArray()
            .Select(item => new TreeEntry(Text(item, "path"), Text(item, "type"), Text(item, "sha")))
            .Where(item => item.Path.Length > 0 && item.Sha.Length > 0)
            .ToArray();
    }

    // The makers of the Open Fixture Library by their folders: "american-dj" is "American DJ".
    private async Task<Dictionary<string, string>> MakersAsync(string commit, CancellationToken cancel)
    {
        string text = await TextAsync($"{_raw}/{OflRepository}/{commit}/{OflFolder}/manufacturers.json", cancel);
        var makers = new Dictionary<string, string>(StringComparer.Ordinal);
        try
        {
            using JsonDocument document = JsonDocument.Parse(text);
            foreach (JsonProperty maker in document.RootElement.EnumerateObject())
            {
                if (maker.Value.ValueKind == JsonValueKind.Object && Text(maker.Value, "name") is { Length: > 0 } name)
                    makers[maker.Name] = name;
            }
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException)
        {
            // without the names the folders are said in words: "american-dj" as "American Dj"
            _log?.LogInformation("The makers of the Open Fixture Library cannot be read: {Message}", e.Message);
        }

        return makers;
    }

    private async Task<JsonDocument> JsonAsync(string address, CancellationToken cancel)
    {
        string text = await TextAsync(address, cancel);
        try
        {
            return JsonDocument.Parse(text);
        }
        catch (JsonException)
        {
            throw new DeskException("GitHub gave an answer that cannot be read.");
        }
    }

    private async Task<string> TextAsync(string address, CancellationToken cancel)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, address);
        if (address.StartsWith(_api, StringComparison.Ordinal))
            request.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        HttpResponseMessage answer;
        try
        {
            answer = await _http.SendAsync(request, cancel);
        }
        catch (HttpRequestException)
        {
            throw new DeskException("GitHub could not be reached. Is this computer on the internet?");
        }
        catch (TaskCanceledException) when (!cancel.IsCancellationRequested)
        {
            throw new DeskException("GitHub did not answer in time.");
        }

        using (answer)
        {
            if (answer.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests)
                throw new DeskException("GitHub asks to wait: try again in an hour.");
            if (!answer.IsSuccessStatusCode)
                throw new DeskException($"GitHub answered {(int)answer.StatusCode}.");
            return await answer.Content.ReadAsStringAsync(cancel);
        }
    }

    private static string Text(JsonElement element, string name)
    {
        return element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out JsonElement found) && found.ValueKind == JsonValueKind.String
            ? found.GetString() ?? ""
            : "";
    }
}
