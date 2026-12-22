namespace DmxBox.Server.Sounds;

/// <summary>
/// The room a file coming in (a sound, a ZIP to import) must leave free on its disk: <see cref="KeepFree"/>, for the
/// autosave, the kept show and Save, which a full disk stopped. The room is read again as the file comes, every
/// <see cref="ReadAgainEvery"/>, so that what other files coming in at the same time wrote is counted: two uploads
/// that both read the room at their start filled the disk together (the review of batch 8d). At most two files come in
/// at once; others wait their turn.
/// </summary>
internal static class DiskRoom
{
    /// <summary>How much of the disk a file coming in must leave free: 1 GB.</summary>
    public const long KeepFree = 1L << 30;

    /// <summary>How often the room is read again while a file comes in.</summary>
    public const long ReadAgainEvery = 16L << 20;

    private static readonly SemaphoreSlim AtOnce = new(2);

    /// <summary>The room left on the disk of a folder, in bytes; null where it cannot be told (a share of the network).</summary>
    /// <param name="folder">The folder, which exists.</param>
    public static long? Of(string folder)
    {
        try
        {
            // Windows names a disk by its root; elsewhere any folder on it will do
            string full = Path.GetFullPath(folder);
            string drive = OperatingSystem.IsWindows() ? Path.GetPathRoot(full) ?? full : full;
            return new DriveInfo(drive).AvailableFreeSpace;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return null;
        }
    }

    /// <summary>Copies a file coming in to where it is written, keeping the room and its size.</summary>
    /// <param name="from">The file as it comes; read to its end.</param>
    /// <param name="to">Where it is written.</param>
    /// <param name="folder">The folder it is written in: the disk whose room counts.</param>
    /// <param name="most">The most bytes it may have.</param>
    /// <param name="what">What it is, for the messages: "\"thunder.mp3\"", "the ZIP".</param>
    /// <param name="room">The room of the disk; the disk's own unless a test gives another.</param>
    /// <param name="seen">Each piece as it comes (to hash it); null for none.</param>
    /// <param name="cancel">Stops the copy.</param>
    /// <returns>How many bytes it had.</returns>
    /// <exception cref="DeskException">It is bigger than "most", or would leave less than <see cref="KeepFree"/> on the disk.</exception>
    public static async Task<long> CopyAsync(
        Stream from, Stream to, string folder, long most, string what, Func<long?>? room, Action<byte[], int>? seen, CancellationToken cancel)
    {
        Func<long?> roomOf = room ?? (() => Of(folder));
        await AtOnce.WaitAsync(cancel);
        try
        {
            byte[] buffer = new byte[81920];
            long total = 0;
            long readAt = 0;
            long? limit = null;   // how far the file may go: what it wrote before the room was read, and that room less KeepFree
            bool asked = false;
            int read;
            while ((read = await from.ReadAsync(buffer, cancel)) > 0)
            {
                if (!asked || total - readAt >= ReadAgainEvery)
                {
                    long? free = roomOf();
                    limit = free is long left ? total + left - KeepFree : null;
                    readAt = total;
                    asked = true;
                }

                total += read;
                if (total > most)
                    throw new DeskException($"{Capital(what)} is bigger than {most >> 20} MB.");
                if (limit is long upTo && total > upTo)
                {
                    throw new DeskException(
                        $"The disk has too little room for {what}: Lunet keeps {KeepFree >> 30} GB of it free for the autosave and the show it keeps. Clear the sound files nothing uses (Settings, Sound) or make room on the disk.");
                }

                seen?.Invoke(buffer, read);
                await to.WriteAsync(buffer.AsMemory(0, read), cancel);
            }

            return total;
        }
        finally
        {
            AtOnce.Release();
        }
    }

    private static string Capital(string what) => what.Length > 0 && char.IsLower(what[0]) ? char.ToUpperInvariant(what[0]) + what[1..] : what;
}
