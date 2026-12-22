using System.Globalization;
using Microsoft.AspNetCore.SignalR;

namespace DmxBox.Server.Api;

// The hub's part for the outputs: the universes, the boxes, and Art-Net, sACN and the DMX USB interfaces.
internal partial class DeskHub
{
    /// <summary>
    /// What an output sent last, for the monitor of the Outputs tab: for each of its ports the universe, the levels as
    /// they went out and how many times a second they went. The page asks again while its monitor is open.
    /// </summary>
    /// <param name="kind">The kind of the output ("artnet", "sacn", "usb", "opendmx"), or "box".</param>
    /// <param name="target">Where it goes, as the output lists it, or the box's address.</param>
    public OutputWatch WatchOutput(string kind, string target)
    {
        return _outputs.Monitor.Watch(OutputMonitor.KeyOf(kind, target));
    }

    /// <summary>
    /// Changes how many universes the project has, 1 to 16 (see <see cref="Desk.SetUniverses"/>).
    /// Every UI gets the whole desk again: it has more channels, or fewer.
    /// </summary>
    /// <param name="universes">1 to 16.</param>
    public async Task SetUniverses(int universes)
    {
        using (_history.Change("the universes"))
            _desk.SetUniverses(universes);

        await TellDeskAsync();
    }

    /// <summary>The boxes as the Boxes window shows them, see <see cref="BoxNetwork.Boxes"/>.</summary>
    public BoxView[] GetBoxes()
    {
        return _boxes.Boxes;
    }

    /// <summary>
    /// Takes the project's list of boxes as the Boxes window changed it (see <see cref="Desk.SetBoxes"/>):
    /// a box added by hand, an output given another universe, a box taken out, or an empty list for
    /// automatic. The desk starts looking for a box that was added; every UI gets the boxes.
    /// </summary>
    /// <param name="boxes">The whole list as it is to be.</param>
    public async Task SetBoxes(BoxPlan[] boxes)
    {
        bool changed;
        using (_history.Change("the boxes"))
            changed = _desk.SetBoxes(boxes);

        if (changed)
            _boxes.Refresh();

        await TellProjectAsync();
    }

    /// <summary>
    /// A box's settings of its own (firmware 3.3 and later): what it does when the desk is quiet, and the RDM search at
    /// power-up. They go to the box, which stores them; its next ping says them back to every UI (BoxesChanged). They
    /// are the box's, not the project's: no step of the history.
    /// </summary>
    /// <param name="address">The box's address, as <see cref="GetBoxes"/> gives it.</param>
    /// <param name="settings">The settings.</param>
    public void SetBoxSettings(string address, BoxSettingsView settings)
    {
        RequireLocal("A box's own settings change on the PC only.");
        BoxSettings forBox = settings?.ForBox()
            ?? throw new HubException("A box's quiet time is 1 to 3600 seconds, its preset 1 to 16, and it holds, goes dark or to a preset.");
        if (!_boxes.SendSettings(address, forBox))
            throw new HubException($"No box is looked for at {address}.");
    }

    /// <summary>
    /// The look a box sends now goes into its preset 1, which its settings can go to when the desk is quiet. Stored in the
    /// box: no step of the history.
    /// </summary>
    /// <param name="address">The box's address, as <see cref="GetBoxes"/> gives it.</param>
    public void StoreBoxLook(string address)
    {
        RequireLocal("A box's own look is stored on the PC only.");
        if (!_boxes.StoreLook(address))
            throw new HubException($"No box is looked for at {address}.");
    }

    /// <summary>
    /// What the PC's network adapters say of the boxes (see <see cref="BoxNetwork.NotesOn"/>): two boxes at one number,
    /// a box's cable without an address. The Outputs tab asks every few seconds while it is open.
    /// </summary>
    public string[] GetBoxNotes()
    {
        return _boxes.Notes();
    }

    /// <summary>The outputs besides the boxes as the Outputs window shows them, see <see cref="OutputNetwork.Outputs"/>.</summary>
    public OutputView[] GetOutputs()
    {
        return _outputs.Outputs;
    }

    /// <summary>
    /// Takes the project's outputs besides the boxes as the Outputs window changed them (see
    /// <see cref="Desk.SetOutputs"/>): an Art-Net node, sACN or a USB interface added, a port given
    /// another universe or address, an output taken out. An Art-Net output to the address of a
    /// dmxbox is refused: the desk plays the box with its own protocol already. Every UI gets the
    /// outputs.
    /// </summary>
    /// <param name="outputs">The whole list as it is to be.</param>
    public async Task SetOutputs(OutputPlan[] outputs)
    {
        foreach (OutputPlan output in outputs ?? [])
        {
            string target = output?.Target?.Trim() ?? "";
            if (output?.Kind == OutputPlan.ArtNet && _boxes.IsBoxAddress(target))
            {
                throw new DeskException(
                    $"{target} is a dmxbox, which the desk plays with its own protocol already. Give it its universes in the dmxbox section.");
            }
        }

        bool changed;
        using (_history.Change("the outputs"))
            changed = _desk.SetOutputs(outputs);

        if (changed)
        {
            _outputs.Refresh();
            _inputs.Refresh();   // an output that now sends to an input's Port-Address: the desk's own frames let go at once
        }

        await TellProjectAsync();
    }

    /// <summary>
    /// The project's inputs as the Outputs tab shows them (see <see cref="InputNetwork.Inputs"/>): what other consoles send
    /// by Art-Net or sACN, whether it comes, and from whom. The tab reads them every two seconds while it is open.
    /// </summary>
    public InputView[] GetInputs()
    {
        return _inputs.Inputs;
    }

    /// <summary>
    /// Takes the project's inputs as the Outputs tab changed them (see <see cref="Desk.SetInputs"/>): an input added, given
    /// another address or universe, or taken out. They are wiring, as the outputs are: they change while the stack is live
    /// too.
    /// </summary>
    /// <param name="inputs">The whole list as it is to be.</param>
    public async Task SetInputs(InputPlan[] inputs)
    {
        bool changed;
        using (_history.Change("the inputs"))
            changed = _desk.SetInputs(inputs);

        if (changed)
            _inputs.Refresh();

        await TellProjectAsync();
    }

    /// <summary>
    /// Asks every Art-Net node on the networks of this PC to answer, and gives those that did, for
    /// the Outputs panel to add. It takes a second and a half, so it answers as a stream of one:
    /// SignalR takes one call of a page at a time, and a call this long would hold up that page's
    /// faders and keys meanwhile (and the keys of a MIDI controller it presses); a stream runs
    /// beside them.
    /// </summary>
    public async IAsyncEnumerable<FoundNode[]> FindArtNetNodes()
    {
        FoundNode[] found;
        try
        {
            found = await _outputs.FindArtNetNodesAsync();
        }
        catch (DeskException e)
        {
            // UserErrorFilter sees only the start of a stream: the refusal is said here as it says them.
            throw new HubException(e.Message);
        }

        yield return found;
    }

    /// <summary>The serial ports of the PC, for a DMX USB interface: "COM3", "/dev/ttyUSB0".</summary>
    public string[] GetSerialPorts()
    {
        return _outputs.SerialPorts();
    }

    /// <summary>The networks of the PC a broadcast or a multicast can go out on, for the Outputs window.</summary>
    public NetworkChoice[] GetNetworks()
    {
        return _outputs.Networks();
    }
}
