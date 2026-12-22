using System.Buffers.Binary;
using System.Text;

namespace DmxBox.Server.Outputs;

/// <summary>
/// Reads the levels out of what another console sends (see <see cref="InputNetwork"/>): an ArtDmx packet of Art-Net, or a
/// data packet of sACN (E1.31). Anything else, or a packet that is cut or bent, is no levels.
/// </summary>
internal static class InputPackets
{
    // Every Art-Net packet begins with these 8 bytes; an ArtDmx has the opcode 0x5000, low byte first.
    private static ReadOnlySpan<byte> ArtNetId => "Art-Net\0"u8;

    // The identifier of the root layer of ACN, which sACN uses.
    private static ReadOnlySpan<byte> AcnId => "ASC-E1.17\0\0\0"u8;

    /// <summary>The levels of an ArtDmx packet.</summary>
    /// <param name="datagram">What came in.</param>
    /// <param name="address">The Port-Address it is for: Net (7 bits), Sub-Net (4) and Universe (4), 0 to 32767.</param>
    /// <param name="levels">512 levels; those the packet does not carry are 0.</param>
    /// <returns>True for an ArtDmx packet.</returns>
    public static bool TryArtDmx(ReadOnlySpan<byte> datagram, out int address, out byte[] levels)
    {
        address = 0;
        levels = [];
        if (datagram.Length < 18 || !datagram[..8].SequenceEqual(ArtNetId) || BinaryPrimitives.ReadUInt16LittleEndian(datagram[8..]) != 0x5000)
            return false;

        // 12 sequence, 13 physical port, 14 SubUni (the low byte of the Port-Address), 15 Net, 16-17 the length, high byte first
        address = ((datagram[15] & 0x7F) << 8) | datagram[14];
        int length = Math.Min((int)BinaryPrimitives.ReadUInt16BigEndian(datagram[16..]), Desk.UniverseSize);
        if (length < 1 || 18 + length > datagram.Length)
            return false;

        levels = new byte[Desk.UniverseSize];
        datagram.Slice(18, length).CopyTo(levels);
        return true;
    }

    /// <summary>The levels of a data packet of sACN, and who sends them.</summary>
    /// <param name="datagram">What came in.</param>
    /// <param name="packet">What it says.</param>
    /// <returns>
    /// True for a data packet with the start code 0 (levels), or one that says its source stops sending the universe.
    /// False for anything else, and for a packet for a preview only, which E1.31 says no light is played from.
    /// </returns>
    public static bool TrySacn(ReadOnlySpan<byte> datagram, out SacnData packet)
    {
        packet = default;
        if (datagram.Length < 126 || BinaryPrimitives.ReadUInt16BigEndian(datagram) != 0x0010 || !datagram[4..16].SequenceEqual(AcnId)
            || BinaryPrimitives.ReadUInt32BigEndian(datagram[18..]) != 0x00000004   // VECTOR_ROOT_E131_DATA
            || BinaryPrimitives.ReadUInt32BigEndian(datagram[40..]) != 0x00000002   // VECTOR_E131_DATA_PACKET
            || datagram[117] != 0x02)                                                  // VECTOR_DMP_SET_PROPERTY
        {
            return false;
        }

        byte options = datagram[112];
        bool terminated = (options & 0x40) != 0;
        if ((options & 0x80) != 0 || (datagram[125] != 0 && !terminated))
            return false;   // a preview, or another start code than levels

        int universe = BinaryPrimitives.ReadUInt16BigEndian(datagram[113..]);
        int count = Math.Clamp(BinaryPrimitives.ReadUInt16BigEndian(datagram[123..]) - 1, 0, Math.Min(Desk.UniverseSize, datagram.Length - 126));
        byte[] levels = new byte[Desk.UniverseSize];
        datagram.Slice(126, count).CopyTo(levels);
        // the name ends at its first zero byte; a priority above 200 is none E1.31 knows, taken as 200
        ReadOnlySpan<byte> named = datagram.Slice(44, 64);
        int end = named.IndexOf((byte)0);
        string name = Encoding.UTF8.GetString(end < 0 ? named : named[..end]).Trim();
        int priority = Math.Min((int)datagram[108], SacnSender.MaxPriority);
        packet = new SacnData(universe, new Guid(datagram.Slice(22, 16), bigEndian: true), name, priority, datagram[111], terminated, levels);
        return true;
    }
}

/// <summary>A data packet of sACN, as <see cref="InputPackets.TrySacn"/> reads it.</summary>
/// <param name="Universe">The universe it is for.</param>
/// <param name="Cid">The sender's own number, which no other sender has.</param>
/// <param name="Name">The name the sender gives itself, "" for none.</param>
/// <param name="Priority">0 to 200: of several senders of a universe, those of the highest priority are played.</param>
/// <param name="Sequence">The packet's number, which goes up by one a packet; a late one is passed over.</param>
/// <param name="Terminated">The sender stops sending the universe.</param>
/// <param name="Levels">512 levels.</param>
internal readonly record struct SacnData(int Universe, Guid Cid, string Name, int Priority, byte Sequence, bool Terminated, byte[] Levels);
