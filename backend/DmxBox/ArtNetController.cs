using System.Buffers.Binary;
using System.Net;
using System.Text;

namespace DmxBox;

/// <summary>
/// What a desk answers to an ArtPoll: an ArtPollReply of a controller (style StController) without ports of its own,
/// so that other consoles and test programs list it among the Art-Net devices of the network.
/// </summary>
public static class ArtNetController
{
    /// <summary>The length of an ArtPollReply of Art-Net 4.</summary>
    public const int ReplyLength = 239;

    /// <summary>True for an ArtPoll.</summary>
    /// <param name="datagram">A datagram that came to the Art-Net port.</param>
    public static bool IsPoll(ReadOnlySpan<byte> datagram) => ArtNetPacket.HasOpCode(datagram, ArtNetPacket.OpPoll);

    /// <summary>The ArtPollReply of a controller at that address.</summary>
    /// <param name="address">The desk's address on the network the poll came from.</param>
    /// <param name="shortName">Up to 17 letters: "Lunet".</param>
    /// <param name="longName">Up to 63 letters: "Lunet 0.1.60".</param>
    public static byte[] PollReply(IPAddress address, string shortName, string longName)
    {
        byte[] reply = new byte[ReplyLength];
        Span<byte> span = reply;
        ArtNetPacket.WriteHeader(span, ArtNetPacket.OpPollReply);
        address.MapToIPv4().GetAddressBytes().CopyTo(span[10..]);
        BinaryPrimitives.WriteUInt16LittleEndian(span[14..], 6454);
        BinaryPrimitives.WriteUInt16BigEndian(span[20..], 0x00FF);    // OEM: none of its own
        Text(span.Slice(26, 18), shortName);
        Text(span.Slice(44, 64), longName);
        Text(span.Slice(108, 64), "#0001 [0000] Ready");                // the node report
        reply[200] = 0x01;                                              // StController: a console, no ports of its own
        address.MapToIPv4().GetAddressBytes().CopyTo(span[207..]);      // bound to itself
        reply[211] = 1;
        reply[212] = 0x08;                                              // Port-Addresses of 15 bits
        return reply;
    }

    // ASCII, cut to leave its 0 at the end.
    private static void Text(Span<byte> field, string text)
    {
        byte[] bytes = Encoding.ASCII.GetBytes(text);
        bytes.AsSpan(0, Math.Min(bytes.Length, field.Length - 1)).CopyTo(field);
    }
}
