using System.Runtime.CompilerServices;
using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR;

namespace DmxBox.Server.Api;

// The hub's part for the backups and the updates of Lunet: both belong to the PC.
internal partial class DeskHub
{
    /// <summary>The backups: their folder, whether a save makes one, how many are kept, the newest. Only on the PC.</summary>
    public BackupView GetBackup()
    {
        RequireLocal("The backups can only be set on the PC.");
        return _backups.View;
    }

    /// <summary>The backups in the folder by project, with their sizes and times. Only on the PC.</summary>
    public BackupProjectView[] GetBackupList()
    {
        RequireLocal("The backups can only be seen on the PC.");
        return _backups.List();
    }

    /// <summary>Deletes one backup of the folder, by its file's name. Only on the PC.</summary>
    /// <param name="file">The name of the backup's file.</param>
    public BackupView DeleteBackup(string file)
    {
        RequireLocal("The backups can only be deleted on the PC.");
        return _backups.Delete(file);
    }

    /// <summary>Where the backups go, whether a save makes one and how many are kept (backup.json). Only on the PC.</summary>
    /// <param name="setup">The setup.</param>
    public BackupView SetBackup(BackupSetup setup)
    {
        RequireLocal("The backups can only be set on the PC.");
        return _backups.Set(setup);
    }

    /// <summary>
    /// The version of Lunet, and the newest release on GitHub: whether it is newer, what it brings, and
    /// whether this Lunet can update itself (Lunet.exe can; the desk of run.cmd cannot). Asked only when
    /// the About tab opens, by any page (since 2026-12-22; installing stays on the PC). GitHub may take its time:
    /// the answer comes as a stream of one,
    /// which runs beside the page's other calls (see FindArtNetNodes).
    /// </summary>
    /// <param name="cancel">The page stopped asking.</param>
    public async IAsyncEnumerable<UpdateInfo> CheckUpdate([EnumeratorCancellation] CancellationToken cancel = default)
    {
        UpdateInfo info;
        try
        {
            // asked from any page: a desk without a screen (a Raspberry Pi) has only the pages of other devices to say
            // that a newer Lunet is out; it is installed on the computer of the desk program (InstallUpdate)
            info = await _update.CheckAsync(cancel);
        }
        catch (DeskException e)
        {
            // UserErrorFilter sees only the start of a stream: the refusal is said here as it says them.
            throw new HubException(e.Message);
        }

        yield return info;
    }

    /// <summary>
    /// Updates Lunet.exe to the newest release: downloads it, puts it in place of the running one and
    /// starts it; this one ends a moment later, and the pages connect to the new one by themselves. Only on
    /// the PC. The answer is a stream: how far the download is, and at the end the version Lunet starts
    /// again as.
    /// </summary>
    /// <param name="cancel">The page went away: the download stops, and Lunet stays as it is.</param>
    public async IAsyncEnumerable<UpdateStep> InstallUpdate([EnumeratorCancellation] CancellationToken cancel = default)
    {
        try
        {
            RequireLocal("Lunet can only be updated on the PC.");
        }
        catch (DeskException e)
        {
            throw new HubException(e.Message);
        }

        var steps = Channel.CreateUnbounded<UpdateStep>(new UnboundedChannelOptions { SingleReader = true });
        Task<string> install = Task.Run(
            async () =>
            {
                try
                {
                    return await _update.InstallAsync(percent => steps.Writer.TryWrite(new UpdateStep(percent, null)), cancel);
                }
                finally
                {
                    steps.Writer.TryComplete();
                }
            },
            CancellationToken.None);

        await foreach (UpdateStep step in steps.Reader.ReadAllAsync(CancellationToken.None))
            yield return step;

        string version;
        try
        {
            version = await install;
        }
        catch (DeskException e)
        {
            throw new HubException(e.Message);
        }

        yield return new UpdateStep(100, version);
    }
}
