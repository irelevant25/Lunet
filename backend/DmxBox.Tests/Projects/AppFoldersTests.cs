namespace DmxBox.Tests.Projects;

/// <summary>
/// The desk's folders after the rename from Lumenet to Lunet: an old folder takes the new name the first time
/// the desk asks for it, so the shows and the settings stay; a new one that is there already counts, and an old
/// one that cannot be moved is used where it is.
/// </summary>
public sealed class AppFoldersTests : IDisposable
{
    private readonly DirectoryInfo _parent = Directory.CreateTempSubdirectory("lunet-folders-");

    public void Dispose()
    {
        try
        {
            _parent.Delete(recursive: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // a file a test left open: the temporary folder stays
        }
    }

    [Fact]
    public void AnOldFolderTakesTheNewNameWithEverythingInIt()
    {
        string old = Path.Combine(_parent.FullName, "Lumenet");
        Directory.CreateDirectory(Path.Combine(old, "examples"));
        File.WriteAllText(Path.Combine(old, "autosave.json"), "{}");

        string folder = AppFolders.Named(_parent.FullName);

        Assert.Equal(Path.Combine(_parent.FullName, "Lunet"), folder);
        Assert.False(Directory.Exists(old));
        Assert.Equal("{}", File.ReadAllText(Path.Combine(folder, "autosave.json")));
        Assert.True(Directory.Exists(Path.Combine(folder, "examples")));
    }

    [Fact]
    public void ANewFolderCountsAndTheOldOneIsLeftAlone()
    {
        string old = Path.Combine(_parent.FullName, "Lumenet");
        string folder = Path.Combine(_parent.FullName, "Lunet");
        Directory.CreateDirectory(old);
        Directory.CreateDirectory(folder);

        Assert.Equal(folder, AppFolders.Named(_parent.FullName));
        Assert.True(Directory.Exists(old));

        // and with neither, the new one is the place, made by whoever writes into it first
        Directory.Delete(old);
        Directory.Delete(folder);
        Assert.Equal(folder, AppFolders.Named(_parent.FullName));
        Assert.False(Directory.Exists(folder));
    }

    [Fact]
    public void AnOldFolderThatCannotBeMovedIsUsedWhereItIs()
    {
        if (!OperatingSystem.IsWindows())
            return;   // only Windows refuses to move a folder with an open file

        string old = Path.Combine(_parent.FullName, "Lumenet");
        Directory.CreateDirectory(old);
        using (new FileStream(Path.Combine(old, "autosave.json"), FileMode.Create, FileAccess.ReadWrite, FileShare.None))
            Assert.Equal(old, AppFolders.Named(_parent.FullName));

        Assert.Equal(Path.Combine(_parent.FullName, "Lunet"), AppFolders.Named(_parent.FullName));   // free again: moved
    }
}
