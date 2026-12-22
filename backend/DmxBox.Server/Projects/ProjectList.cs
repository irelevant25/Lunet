namespace DmxBox.Server.Projects;

/// <summary>The projects that can be loaded, in the form the UI receives it.</summary>
/// <param name="Folder">The projects folder.</param>
/// <param name="Projects">The project files in the folder, the newest first.</param>
/// <param name="Examples">The names of the example projects that come with the program, in the order of their names.</param>
/// <param name="Recent">
/// The project files opened or saved last, wherever they are, the last one first; files that are not there now
/// (a USB stick that was taken out) are left out until they are back.
/// </param>
/// <param name="CanOpenFile">True when this UI can open a file from anywhere on the PC (Windows' Open window): one on the PC, on Windows.</param>
internal sealed record ProjectList(
    string Folder,
    IReadOnlyList<ProjectEntry> Projects,
    IReadOnlyList<string> Examples,
    IReadOnlyList<ProjectEntry> Recent,
    bool CanOpenFile = false)
{
    /// <summary>
    /// What each example shows, in a line, in the order of <see cref="Examples"/>: the first sentence of the
    /// paragraph under the title of its notes; empty for one whose notes have none.
    /// </summary>
    public IReadOnlyList<string> About { get; init; } = [];

    /// <summary>
    /// The earlier versions kept of the projects of the folder and of the recent ones (ProjectStore.EarlierFolderName),
    /// the newest first: each with the name of its project, its file, and when it was saved.
    /// </summary>
    public IReadOnlyList<ProjectEntry> Earlier { get; init; } = [];
}
