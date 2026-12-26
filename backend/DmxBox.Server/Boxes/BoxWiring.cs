using System.Net;

namespace DmxBox.Server.Boxes;

/// <summary>
/// Which universe every output of every box plays. While the project lists no boxes, every box
/// that answers plays universes by itself: the boxes in their order (<see cref="Compare"/>), each
/// output the next universe, U1, U2 and on, as far as the project has universes; outputs beyond
/// that play none. Once the project lists boxes (the owner changed something in the Boxes window,
/// or added a box by hand), only those play, as the list says; a box that answers without being
/// listed is "new" and plays nothing until it is added.
/// </summary>
internal static class BoxWiring
{
    /// <summary>The <see cref="BoxView.Kind"/> of a box while the project lists none.</summary>
    public const string Automatic = "automatic";

    /// <summary>The <see cref="BoxView.Kind"/> of a box of the project's list.</summary>
    public const string Listed = "listed";

    /// <summary>The <see cref="BoxView.Kind"/> of a box that answers but is not on the project's list.</summary>
    public const string New = "new";

    // The box with the Pico, which has no switch, comes first.
    private const string PicoBox = "192.168.7.1";

    /// <summary>
    /// The order of boxes for the automatic wiring: the box with the Pico first, then the others by
    /// their addresses as numbers (10.1.2.1 before 10.1.10.1), so the numbers on their switches
    /// decide; names last, in alphabetical order.
    /// </summary>
    public static int Compare(string a, string b)
    {
        return Key(a).CompareTo(Key(b));
    }

    // The Pico box; then addresses by their four numbers and the port; then names.
    private static (int Group, long Number, int Port, string Name) Key(string address)
    {
        int colon = address.IndexOf(':', StringComparison.Ordinal);
        string host = colon < 0 ? address : address[..colon];
        int port = colon < 0 ? BoxPlan.DefaultPort : int.Parse(address[(colon + 1)..], System.Globalization.CultureInfo.InvariantCulture);
        if (host == PicoBox)
            return (0, 0, port, "");
        if (IPAddress.TryParse(host, out IPAddress? ip) && ip.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
        {
            byte[] bytes = ip.GetAddressBytes();
            return (1, ((long)bytes[0] << 24) | ((long)bytes[1] << 16) | ((long)bytes[2] << 8) | bytes[3], port, "");
        }

        return (2, 0, port, host);
    }

    /// <summary>
    /// The boxes as the Boxes window shows them, with what each output plays: the project's boxes
    /// in the project's order, then the new ones; or, while the project lists none, every box that
    /// answers in the automatic order.
    /// </summary>
    /// <param name="listed">The boxes the project lists; empty for none.</param>
    /// <param name="links">What the links know of every box they look for, by its address.</param>
    /// <param name="universes">How many universes the project has.</param>
    /// <param name="seen">
    /// While the project lists none: the boxes that answered since the project was opened, by address, with their
    /// outputs. One of them that is missing now keeps its place, as a gap: the boxes after it do not move up and
    /// play its universes (with two boxes, a touched cable once made the second play U1 on the lights of U2). A box
    /// that would play nothing takes the universes of one that is missing: a spare one plugged in for it played nothing.
    /// When the missing one is back, they are its own again.
    /// </param>
    public static BoxView[] Views(
        IReadOnlyList<BoxPlan> listed, IReadOnlyList<BoxStatus> links, int universes, IReadOnlyDictionary<string, int>? seen = null)
    {
        Dictionary<string, BoxStatus> byAddress = links.GroupBy(link => link.Host).ToDictionary(group => group.Key, group => group.First());
        if (listed.Count == 0)
        {
            int next = 1;
            Dictionary<string, BoxStatus> connected = links.Where(link => link.Connected)
                .GroupBy(link => link.Host).ToDictionary(group => group.Key, group => group.First(), StringComparer.Ordinal);
            BoxView[] automatic = [.. connected.Keys.Union(seen?.Keys ?? [], StringComparer.Ordinal)
                .OrderBy(host => host, Comparer<string>.Create(Compare))
                .Select(host =>
                {
                    connected.TryGetValue(host, out BoxStatus? link);
                    int outputs = link?.Outputs ?? seen![host];
                    int[] plays = new int[outputs];
                    for (int output = 0; output < plays.Length; output++)
                        plays[output] = next <= universes ? next++ : 0;
                    return link is null
                        ? new BoxView(host, false, null, outputs, plays, Automatic, byAddress.GetValueOrDefault(host)?.Model)
                        {
                            Failure = byAddress.GetValueOrDefault(host)?.Failure,
                        }
                        : new BoxView(host, true, link.Firmware, link.Outputs, plays, Automatic, link.Model) { Settings = link.Settings };
                })];

            for (int spare = 0; spare < automatic.Length; spare++)
            {
                BoxView box = automatic[spare];
                if (!box.Connected || box.Universes.Any(universe => universe > 0))
                    continue;

                int gone = Array.FindIndex(automatic, other => !other.Connected && other.Outputs == box.Outputs && other.Universes.Any(universe => universe > 0));
                if (gone >= 0)
                    (automatic[spare], automatic[gone]) = (box with { Universes = automatic[gone].Universes }, automatic[gone] with { Universes = box.Universes });
            }

            return automatic;
        }

        var views = new List<BoxView>();
        foreach (BoxPlan plan in listed)
        {
            byAddress.TryGetValue(plan.Address, out BoxStatus? link);
            bool connected = link?.Connected == true;
            int outputs = connected ? link!.Outputs : plan.Universes.Length;
            int[] plays = new int[outputs];
            Array.Copy(plan.Universes, plays, Math.Min(outputs, plan.Universes.Length));
            views.Add(new BoxView(plan.Address, connected, connected ? link!.Firmware : null, outputs, plays, Listed, link?.Model)
            {
                Settings = connected ? link!.Settings : null,
                Failure = connected ? null : link?.Failure,
            });
        }

        views.AddRange(links
            .Where(link => link.Connected && !listed.Any(plan => plan.Address == link.Host))
            .OrderBy(link => link.Host, Comparer<string>.Create(Compare))
            .Select(link => new BoxView(link.Host, true, link.Firmware, link.Outputs, new int[link.Outputs], New, link.Model) { Settings = link.Settings }));
        return [.. views];
    }
}
