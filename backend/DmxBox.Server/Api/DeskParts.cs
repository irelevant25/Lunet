namespace DmxBox.Server.Api;

/// <summary>
/// What of the project changed together with the desk's faders (<see cref="IDeskClient.DeskChanged"/>), for the pages:
/// each asks only for that again. A show of 200 looks on four universes is close to a megabyte, and Clear and Go to cue
/// change none of it.
/// </summary>
/// <param name="Memories">The memories whose looks are others now (stored, copied, emptied), 1-512.</param>
/// <param name="Sequences">True when a sequence or the stack is another one now.</param>
/// <remarks>Public only because the hub's messages are.</remarks>
public sealed record DeskParts(int[] Memories, bool Sequences)
{
    /// <summary>Nothing of the project: only the faders moved, and what plays (Clear, Go to cue, the stack live or off).</summary>
    public static DeskParts None { get; } = new([], false);

    /// <summary>The looks of these memories.</summary>
    /// <param name="memories">Their numbers.</param>
    public static DeskParts Looks(params int[] memories) => new(memories, false);

    /// <summary>A memory stored or emptied, or its sequence changed: its look, the sequences and the stack.</summary>
    /// <param name="memory">Its number.</param>
    public static DeskParts Memory(int memory) => new([memory], true);
}
