using System.Net;

namespace DmxBox.Tests.Boxes;

/// <summary>What the PC's adapters say of the boxes on the Outputs tab.</summary>
public sealed class BoxNotesTests
{
    private static PcCard Card(string name, string description, params string[] addresses) =>
        new(name, description, Up: true, [.. addresses.Select(IPAddress.Parse)]);

    [Fact]
    public void TwoBoxesAtOneNumberAndABoxCableWithoutAnAddressAreSaid()
    {
        Assert.Empty(BoxNetwork.NotesOn([Card("Wi-Fi", "Intel", "192.0.2.5"), Card("Ethernet 3", "dmxbox 4 network adapter", "10.1.3.2")]));

        string[] notes = BoxNetwork.NotesOn([
            Card("Ethernet 3", "dmxbox 4 network adapter", "10.1.3.2"),
            Card("Ethernet 4", "dmxbox 4 network adapter", "10.1.3.2"),
            Card("Ethernet 5", "dmxbox 2 network adapter"),
            Card("Ethernet 6", "Realtek USB"),
        ]);
        Assert.Equal(
            [
                "Two boxes are set to the number 3 (Ethernet 3 and Ethernet 4): only one of them is reached. Set another number on the switch of one.",
                "The box on Ethernet 5 has no address on its cable yet. It gives one in a few seconds; if it stays so, plug it out and in again.",
            ],
            notes);
    }
}
