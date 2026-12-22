namespace DmxBox.Server.Outputs;

/// <summary>
/// An input of the project (the review's O17): the levels another console sends by Art-Net or sACN, a house console or
/// a guest's desk, into one universe of the project, where they mix with what the desk sends, highest wins. Like the
/// outputs, the project keeps its inputs.
/// </summary>
/// <param name="Kind"><see cref="ArtNet"/> or <see cref="Sacn"/>.</param>
/// <param name="Address">The universe it comes as: an Art-Net Port-Address, 0 to 32767, or an sACN universe, 1 to 63999.</param>
/// <param name="Universe">The universe of the project it goes into, 1 to the most a project can have.</param>
/// <remarks>Public only because the hub's answers are.</remarks>
public sealed record InputPlan(string Kind, int Address, int Universe)
{
    /// <summary>Art-Net, UDP port 6454: ArtDmx packets of that Port-Address.</summary>
    public const string ArtNet = "artnet";

    /// <summary>sACN (E1.31), UDP port 5568: the multicast group of that universe, or sent to this PC.</summary>
    public const string Sacn = "sacn";

    /// <summary>The most inputs a project has.</summary>
    public const int MaxInputs = 16;

    /// <summary>How it is said: "Art-Net 0:0:1", "sACN universe 7".</summary>
    public string Said => Kind == ArtNet ? $"Art-Net {Address >> 8}:{(Address >> 4) & 0x0F}:{Address & 0x0F}" : $"sACN universe {Address}";

    /// <summary>The input as it comes: its kind and its address, which no two inputs share.</summary>
    public string Identity => $"{Kind} {Address}";

    /// <summary>Checks an input from a UI or a file.</summary>
    /// <param name="name">How it is called in a message: "Input 2".</param>
    /// <exception cref="DeskException">Something cannot be used. The message says what.</exception>
    public InputPlan Checked(string name)
    {
        if (Kind is not (ArtNet or Sacn))
            throw new DeskException($"{name} comes by Art-Net or sACN, not \"{Kind}\".");
        if (Kind == ArtNet && Address is < 0 or > 32767)
            throw new DeskException($"{name}: an Art-Net Port-Address is 0 to 32767, not {Address}.");
        if (Kind == Sacn && Address is < SacnSender.MinUniverse or > SacnSender.MaxUniverse)
            throw new DeskException($"{name}: an sACN universe is {SacnSender.MinUniverse} to {SacnSender.MaxUniverse}, not {Address}.");
        if (Universe is < 1 or > Desk.MaxUniverses)
            throw new DeskException($"{name} goes into a universe 1 to {Desk.MaxUniverses}, not {Universe}.");
        return this;
    }
}

/// <summary>An input as the Outputs tab shows it.</summary>
/// <param name="Plan">The input.</param>
/// <param name="Receiving">True while levels come (within the time a sender may be quiet: 2.5 s for sACN, 4 s for Art-Net).</param>
/// <param name="From">
/// Who sends them, or sent them last: the sender's address, for sACN with the name it gives itself ("Console (192.0.2.5)");
/// null before any came.
/// </param>
/// <param name="Problem">Why nothing can come, "UDP port 5568 of sACN cannot be used: ..."; null while it can.</param>
/// <remarks>Public only because the hub's answers are.</remarks>
public sealed record InputView(InputPlan Plan, bool Receiving, string? From, string? Problem);
