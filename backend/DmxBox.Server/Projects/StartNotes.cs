namespace DmxBox.Server.Projects;

/// <summary>
/// What the start of the desk program could not bring back, and where it lies, in a sentence each: see
/// <see cref="ProjectStore.StartNotes"/>. Kept for as long as the program runs.
/// </summary>
internal sealed class StartNotes
{
    private readonly Lock _lock = new();
    private readonly List<string> _notes = [];

    /// <summary>The notes so far, the first first.</summary>
    public string[] All
    {
        get
        {
            lock (_lock)
            {
                return [.. _notes];
            }
        }
    }

    /// <summary>Notes one thing the start could not bring back.</summary>
    /// <param name="note">A sentence for the owner: what, and where it lies.</param>
    public void Add(string note)
    {
        lock (_lock)
        {
            _notes.Add(note);
        }
    }
}
