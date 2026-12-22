namespace DmxBox.Server.Update;

/// <summary>
/// The watcher of an update of Lunet.exe (see SelfReplace in Lunet): it runs from the file of the Lunet before
/// ("Lunet.exe.old") while the new one starts, and waits for the new one's word that it runs (its desk has the port).
/// Without that word within <see cref="ReadyLimit"/>, or when the new one ends before it, the new one goes and the
/// one before takes its place again, started, and says so. A new Lunet that started and then stopped left no desk,
/// and a Lunet.exe.old to rename by hand, perhaps an hour before a show.
/// </summary>
internal static class UpdateWatch
{
    /// <summary>How long a new Lunet has to say that it runs: it waits for the one before to end, then starts its desk.</summary>
    public static readonly TimeSpan ReadyLimit = TimeSpan.FromMinutes(2);

    /// <summary>How often the watcher looks whether the new one has said it, or ended.</summary>
    public static readonly TimeSpan LookEvery = TimeSpan.FromMilliseconds(250);

    /// <summary>The name of the word a new Lunet gives once it runs: a signal of Windows, of its process.</summary>
    /// <param name="processId">The new Lunet's process.</param>
    public static string ReadyName(int processId) => $@"Local\Lunet.Ready.{processId}";

    /// <summary>The message the Lunet put back gives, in the log and to the pages.</summary>
    /// <param name="version">The version that did not start; empty when it is not known.</param>
    /// <param name="current">The version that runs again.</param>
    public static string FellBackMessage(string version, string current)
    {
        string which = version.Length > 0 ? $"Lunet {version}" : "The new Lunet";
        return $"{which} did not start after the update, so Lunet {current} is back. Try the update again later, or tell its maker.";
    }

    /// <summary>
    /// Waits for the word of the new Lunet.
    /// </summary>
    /// <param name="said">True once the new one said that it runs.</param>
    /// <param name="ended">True once the new one has ended.</param>
    /// <param name="limit">How long it may take.</param>
    /// <param name="elapsed">How long the watcher has waited so far.</param>
    /// <param name="sleep">Waits a moment.</param>
    /// <returns>True when the word came; false when the new one ended first or the time ran out.</returns>
    public static bool WaitForWord(Func<bool> said, Func<bool> ended, TimeSpan limit, Func<TimeSpan> elapsed, Action<TimeSpan> sleep)
    {
        while (true)
        {
            if (said())
                return true;
            if (ended() || elapsed() >= limit)
                return said();   // a word that came at the very end still counts

            sleep(LookEvery);
        }
    }

    /// <summary>
    /// Puts the Lunet before back in its place: the new file goes (it may still be held for a moment by its
    /// process, which has just ended), and the old one takes the name. Windows lets the file of a running program be
    /// renamed, so the watcher can move its own.
    /// </summary>
    /// <param name="old">The file of the Lunet before, "Lunet.exe.old".</param>
    /// <param name="exe">The name it takes again, "Lunet.exe".</param>
    /// <param name="sleep">Waits a moment between tries.</param>
    /// <exception cref="IOException">The new file could not be taken away.</exception>
    public static void PutBack(string old, string exe, Action<TimeSpan> sleep)
    {
        for (int attempt = 0; ; attempt++)
        {
            try
            {
                if (File.Exists(exe))
                    File.Delete(exe);
                break;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                if (attempt >= 40)
                    throw new IOException($"The new {Path.GetFileName(exe)} could not be taken away: {e.Message}", e);
                sleep(TimeSpan.FromMilliseconds(250));
            }
        }

        File.Move(old, exe);
    }
}
