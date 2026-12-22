namespace DmxBox.Server.Projects;

/// <summary>The project that is open, in the form the UI receives it.</summary>
/// <param name="Name">The project's name: its file name without ".zip" (or ".json", a file of before). "Untitled" for a new project.</param>
/// <param name="Path">The project's file; null until the project has been saved or loaded.</param>
/// <param name="Unsaved">True while a memory was changed after the last save or load.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record ProjectInfo(string Name, string? Path, bool Unsaved)
{
    /// <summary>
    /// Only in the answer to Save: the names of the sound files the desk program has none of, which are not in the
    /// file. Sent only when there are any.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public string[]? Missing { get; init; }
}
