namespace DmxBox.Server;

/// <summary>
/// The desk's own folders among the user's: "Lunet" in the local application data (the LAN password, the
/// autosave, the sounds, the examples of Lunet.exe) and in the documents (the projects). Lunet was called
/// Lumenet until December 2026, so the first time one of them is asked for, an old "Lumenet" folder beside it
/// takes the new name, and the shows and the settings stay where the desk looks for them.
/// </summary>
/// <remarks>
/// Only a folder the desk really uses is moved: the settings that name folders of their own (a test desk's)
/// never ask for these, so a test desk leaves the folders of the desk on the same PC alone.
/// </remarks>
internal static class AppFolders
{
    /// <summary>The name the folders had before.</summary>
    public const string OldName = "Lumenet";

    private static readonly Lazy<string> LocalFolder = new(() => Named(UserFolder(Environment.SpecialFolder.LocalApplicationData)));
    private static readonly Lazy<string> DocumentsFolder = new(() => Named(UserFolder(Environment.SpecialFolder.MyDocuments)));

    /// <summary>%LOCALAPPDATA%\Lunet (~/.local/share/Lunet on Linux), the old folder moved to it first.</summary>
    public static string Local => LocalFolder.Value;

    /// <summary>Lunet in the documents, the old folder moved to it first.</summary>
    public static string Documents => DocumentsFolder.Value;

    /// <summary>
    /// The folder named after the program in <paramref name="parent"/>. When only the old one is there, it takes
    /// the new name; when the move fails (a file of it open in another program) it stays where it is, and this run
    /// uses it there. When both are there, the new one counts and the old one is left alone.
    /// </summary>
    /// <param name="parent">A folder of the user, such as the documents.</param>
    public static string Named(string parent)
    {
        string folder = Path.Combine(parent, AppInfo.Name);
        string old = Path.Combine(parent, OldName);
        if (Directory.Exists(folder) || !Directory.Exists(old))
            return folder;

        try
        {
            Directory.Move(old, folder);
            return folder;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return old;
        }
    }

    // The folders of the user, also before they exist: on Linux a new user (the service of the Raspberry Pi)
    // has no ~/.local/share yet, and .NET would give an empty path for it, the program's own folder then.
    private static string UserFolder(Environment.SpecialFolder folder)
    {
        return Environment.GetFolderPath(folder, Environment.SpecialFolderOption.DoNotVerify);
    }
}
