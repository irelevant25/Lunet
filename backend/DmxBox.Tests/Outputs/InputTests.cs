using System.Buffers.Binary;
using System.Net;
using System.Net.Sockets;
using DmxBox.Tests.Support;
using Microsoft.Extensions.Logging.Abstractions;

namespace DmxBox.Tests.Outputs;

/// <summary>
/// The inputs (the review's O17): what another console sends by Art-Net or sACN into a universe of the project, mixed with
/// the desk's own light, highest wins; the list the project keeps (checked, also while the stack is live, and in the file
/// as version 30); the packets read; and the listening over this PC's loopback.
/// </summary>
public sealed class InputTests
{
    private readonly Desk _desk = new();

    [Fact]
    public void InputsMixHighestWinsTheirLightGoesThroughTheMasterAndBlackOutAndAParkedChannelStays()
    {
        _desk.SetInputs([new InputPlan(InputPlan.ArtNet, 0, 1)]);
        _desk.SetChannel(1, 100);
        _desk.SetChannel(2, 100);
        _desk.SetInputLevels(1, Levels(50, 200, 30));
        Assert.Equal([100, 200, 30], Out(3));

        // the master scales what comes in as it scales the desk's own light, and Black out darkens it (the owner's word)
        _desk.SetMaster(128);
        Assert.Equal([50, 100, 15], Out(3));
        _desk.SetMaster(255);
        _desk.SetBlackout(true);
        Assert.Equal([0, 0, 0], Out(3));
        _desk.SetBlackout(false);

        // a parked channel stays at its level
        _desk.SetParked(new Dictionary<int, byte> { [1] = 0 });
        Assert.Equal([100, 0, 30], Out(3));

        // nothing comes any more: the desk's own light alone
        _desk.SetInputLevels(1, null);
        Assert.Equal([100, 0, 0], Out(3));

        // a universe the project does not have is passed over
        _desk.SetInputLevels(5, Levels(255));
        Assert.Equal(Desk.UniverseSize, _desk.GetOutput().Length);
    }

    [Fact]
    public void WhereHeadsPointComesAsSentThroughBlackOutAndAShutterItClosesStaysClosed()
    {
        // a scanner of letters at 1 (pan, tilt, a shutter, a gobo), which only its shutter makes dark
        _desk.SetStage(new StagePlan(16, 10, [new StageLight(1, "Scanner", 1, "PTSX", null, 4, 4, 0)]));
        _desk.SetInputs([new InputPlan(InputPlan.Sacn, 1, 1)]);
        _desk.SetInputLevels(1, Levels(77, 88, 200, 99));
        Assert.Equal([77, 88, 200, 99], Out(4));

        // pan, tilt and the gobo as the other console sends them; the shutter that Black out closes stays closed
        _desk.SetBlackout(true);
        Assert.Equal([77, 88, 0, 99], Out(4));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void AHeadThatOnlyRestsAtItsHomeGoesWhereTheOtherConsolePointsIt(bool swapped)
    {
        // a home is where a head stands while nothing points it, and no value of the desk's that could win: another
        // console could not point such a head below it
        _desk.SetStage(new StagePlan(16, 10, [new StageLight(1, "Head", 1, "PTD", null, 4, 4, 0) { HomePan = 50, HomeTilt = 25, SwapPanTilt = swapped }]));
        _desk.SetInputs([new InputPlan(InputPlan.Sacn, 1, 1)]);
        Assert.Equal(swapped ? [64, 128, 0] : [128, 64, 0], Out(3));   // nobody points it: at home

        _desk.SetInputLevels(1, Levels(10, 20, 200));
        Assert.Equal([10, 20, 200], Out(3));                           // below its home

        _desk.SetInputLevels(1, Levels(10, 0, 200));
        Assert.Equal([10, swapped ? 128 : 64, 200], Out(3));           // an axis it sends nothing for stays at home

        _desk.SetChannel(1, 90);                                       // the desk's own hand points the pan: highest wins there
        _desk.SetInputLevels(1, Levels(10, 20, 200));
        Assert.Equal(swapped ? [10, 90, 200] : [90, 20, 200], Out(3));
        _desk.SetInputLevels(1, null);
        Assert.Equal(swapped ? [64, 90, 0] : [90, 64, 0], Out(3));
    }

    [Fact]
    public void LoadingAProjectLetsGoOfWhatAnInputOfTheProjectBeforeGave()
    {
        _desk.SetInputs([new InputPlan(InputPlan.Sacn, 3, 1)]);
        _desk.SetInputLevels(1, Levels(90));
        Assert.Equal([90], Out(1));

        _desk.ReplaceProject(new Desk().GetProject().Content);
        Assert.Empty(_desk.Inputs);
        Assert.Equal([0], Out(1));
    }

    [Fact]
    public void LevelsOfAUniverseNoInputGoesIntoAnyMoreAreLetGo()
    {
        _desk.SetUniverses(2);
        _desk.SetInputs([new InputPlan(InputPlan.Sacn, 3, 2)]);
        _desk.SetInputLevels(2, Levels(77));
        Assert.Equal(77, _desk.GetOutput()[Desk.UniverseSize]);

        _desk.SetInputs([new InputPlan(InputPlan.Sacn, 3, 1)]);
        Assert.Equal(0, _desk.GetOutput()[Desk.UniverseSize]);
    }

    [Theory]
    [InlineData("dmx", 1, 1, "comes by Art-Net or sACN")]
    [InlineData("artnet", -1, 1, "an Art-Net Port-Address is 0 to 32767")]
    [InlineData("artnet", 32768, 1, "an Art-Net Port-Address is 0 to 32767")]
    [InlineData("sacn", 0, 1, "an sACN universe is 1 to 63999")]
    [InlineData("sacn", 64000, 1, "an sACN universe is 1 to 63999")]
    [InlineData("sacn", 1, 0, "goes into a universe 1 to 16")]
    [InlineData("artnet", 1, 17, "goes into a universe 1 to 16")]
    public void InputThatCannotBeUsedIsRefused(string kind, int address, int universe, string expectedInMessage)
    {
        DeskException refusal = Assert.Throws<DeskException>(() => _desk.SetInputs([new InputPlan(kind, address, universe)]));

        Assert.StartsWith("Input 1", refusal.Message);
        Assert.Contains(expectedInMessage, refusal.Message);
    }

    [Fact]
    public void AnInputComesOnceAndAProjectHasSixteen()
    {
        Assert.Equal(
            "Art-Net 0:1:2 is in the list twice.",
            Assert.Throws<DeskException>(() => _desk.SetInputs([new(InputPlan.ArtNet, 18, 1), new(InputPlan.ArtNet, 18, 2)])).Message);
        Assert.Equal(
            "A project can have 16 inputs, not 17.",
            Assert.Throws<DeskException>(() => _desk.SetInputs([.. Enumerable.Range(1, 17).Select(number => new InputPlan(InputPlan.Sacn, number, 1))])).Message);

        // the same number by Art-Net and by sACN are two inputs
        Assert.True(_desk.SetInputs([new(InputPlan.ArtNet, 1, 1), new(InputPlan.Sacn, 1, 1)]));
        Assert.Equal(["Art-Net 0:0:1", "sACN universe 1"], _desk.Inputs.Select(input => input.Said));
        Assert.False(_desk.SetInputs([new(InputPlan.ArtNet, 1, 1), new(InputPlan.Sacn, 1, 1)]));   // nothing changed
    }

    [Fact]
    public void InputsChangeWhileTheStackIsLive()
    {
        _desk.AddStackStep(new Step(Step.Channel, 1, 255, 0, 0, 0));
        _desk.SetStackLive(true);

        Assert.True(_desk.SetInputs([new InputPlan(InputPlan.Sacn, 9, 1)]));
        Assert.True(_desk.GetPlayback().Stack.Live);
    }

    [Fact]
    public void InputsComeBackFromTheProjectFileAsVersion30()
    {
        _desk.SetUniverses(2);
        InputPlan[] inputs = [new(InputPlan.ArtNet, 0x123, 2), new(InputPlan.Sacn, 7, 1)];
        _desk.SetInputs(inputs);

        string text = ProjectFormat.WriteText(_desk.GetProject().Content);
        Assert.Contains("\"version\": 30", text, StringComparison.Ordinal);
        Assert.Equal(inputs, ProjectFormat.ReadText(text).Inputs);

        // a project without them stays at the version it was, and says nothing of them
        _desk.SetInputs([]);
        string plain = ProjectFormat.WriteText(_desk.GetProject().Content);
        Assert.DoesNotContain("\"inputs\"", plain, StringComparison.Ordinal);
        Assert.DoesNotContain("\"version\": 30", plain, StringComparison.Ordinal);
        Assert.Empty(ProjectFormat.ReadText("""{ "format": "lumenet-project", "version": 29, "memories": [] }""").Inputs);
    }

    [Fact]
    public void FileWithAnInputThatCannotBeUsedIsRefused()
    {
        InvalidDataException twice = Assert.Throws<InvalidDataException>(() => ProjectFormat.ReadText("""
            { "format": "lumenet-project", "version": 30, "memories": [],
              "inputs": [ { "kind": "sacn", "address": 4, "universe": 1 }, { "kind": "sacn", "address": 4, "universe": 1 } ] }
            """));
        Assert.Contains("sACN universe 4 is in the list twice", twice.Message, StringComparison.Ordinal);

        InvalidDataException kind = Assert.Throws<InvalidDataException>(() => ProjectFormat.ReadText("""
            { "format": "lumenet-project", "version": 30, "memories": [], "inputs": [ { "kind": "midi", "address": 4, "universe": 1 } ] }
            """));
        Assert.Contains("Input 1 of the file comes by Art-Net or sACN", kind.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void ThePartOfTheOutputsBringsTheInputsAlong()
    {
        ProjectContent open = _desk.GetProject().Content;
        ProjectContent from = open with { Inputs = [new InputPlan(InputPlan.Sacn, 12, 1)] };

        Assert.Equal(from.Inputs, ProjectParts.Take(open, from, ["outputs"]).Inputs);
        Assert.Empty(ProjectParts.Take(open, from, ["memories"]).Inputs);
    }

    [Fact]
    public void AnArtDmxPacketGivesItsPortAddressAndItsLevels()
    {
        Assert.True(InputPackets.TryArtDmx(ArtDmx(0x0123, [9, 8, 7]), out int address, out byte[] levels));
        Assert.Equal(0x0123, address);
        Assert.Equal(Desk.UniverseSize, levels.Length);
        Assert.Equal([9, 8, 7, 0], Ints(levels, 4));

        byte[] cut = ArtDmx(1, [1, 2, 3, 4]);
        Assert.False(InputPackets.TryArtDmx(cut.AsSpan(0, cut.Length - 2), out _, out _));   // shorter than it says
        Assert.False(InputPackets.TryArtDmx("Art-Net\0\0\u0020\0\u000e"u8, out _, out _));    // a poll
    }

    [Fact]
    public void AnSacnPacketGivesItsUniverseSenderPriorityAndLevels()
    {
        var sender = new SacnSender(Guid.NewGuid(), "House desk");
        Assert.True(InputPackets.TrySacn(sender.Packet(42, [1, 2, 3], 150, terminated: false), out SacnData packet));
        Assert.Equal((42, sender.Cid, "House desk", 150, false), (packet.Universe, packet.Cid, packet.Name, packet.Priority, packet.Terminated));
        Assert.Equal([1, 2, 3, 0], Ints(packet.Levels, 4));

        Assert.True(InputPackets.TrySacn(sender.Packet(42, [], 100, terminated: true), out SacnData last));
        Assert.True(last.Terminated);

        // a preview, and another start code than levels, give no light
        byte[] preview = sender.Packet(42, [5], 100, terminated: false);
        preview[112] |= 0x80;
        Assert.False(InputPackets.TrySacn(preview, out _));
        byte[] other = sender.Packet(42, [5], 100, terminated: false);
        other[125] = 0xDD;
        Assert.False(InputPackets.TrySacn(other, out _));
    }

    [Fact]
    public void ACutOrBentSacnPacketIsNoLightAndItsNameAndPriorityAreReadSafely()
    {
        var sender = new SacnSender(Guid.NewGuid(), "House");
        byte[] whole = sender.Packet(1, [5], 100, terminated: false);
        Assert.False(InputPackets.TrySacn(whole.AsSpan(0, 125), out _));   // cut before its start code
        byte[] extended = (byte[])whole.Clone();
        extended[21] = 0x08;                                                 // a discovery packet, not data
        Assert.False(InputPackets.TrySacn(extended, out _));

        // a count of slots beyond what came: the levels that came, the rest 0; a name ends at its first zero byte; a
        // priority above 200 is taken as 200
        byte[] bent = (byte[])whole.Clone();
        bent[123] = 0xFF;
        bent[124] = 0xFF;
        bent[44 + 6] = (byte)'Z';
        bent[108] = 250;
        Assert.True(InputPackets.TrySacn(bent, out SacnData read));
        Assert.Equal((Desk.UniverseSize, 5, "House", 200), (read.Levels.Length, (int)read.Levels[0], read.Name, read.Priority));
    }

    [Fact]
    public async Task ArtNetAndSacnFromOtherConsolesReachWhatGoesOutHighestWins()
    {
        using var shared = new ArtNetShared(IPAddress.Loopback, 0, NullLogger.Instance);
        Guid? own = null;
        using var inputs = new InputNetwork(_desk, new PretendPc(), shared, 0, IPAddress.Loopback, 0, () => own, NullLogger.Instance);
        TimeSpan now = TimeSpan.Zero;
        inputs.Clock = () => now;
        _desk.SetInputs([new InputPlan(InputPlan.ArtNet, 5, 1), new InputPlan(InputPlan.Sacn, 7, 1)]);
        inputs.Round();
        var artNet = new IPEndPoint(IPAddress.Loopback, shared.Open().Port);
        var sacn = new IPEndPoint(IPAddress.Loopback, inputs.SacnPort);
        _desk.SetChannel(1, 100);

        using var udp = new UdpClient(AddressFamily.InterNetwork);
        await udp.SendAsync(ArtDmx(5, [200, 10]), artNet);
        await Wait.UntilAsync(() => _desk.GetOutput()[0] == 200, "The Art-Net levels did not reach what goes out.");
        Assert.Equal(10, _desk.GetOutput()[1]);

        var house = new SacnSender(Guid.NewGuid(), "House");
        await udp.SendAsync(house.Packet(7, [0, 50, 0, 90], 100, terminated: false), sacn);
        await Wait.UntilAsync(() => _desk.GetOutput()[3] == 90, "The sACN levels did not reach what goes out.");
        Assert.Equal([200, 50, 0, 90], Out(4));   // highest wins, channel by channel

        InputView[] views = inputs.Inputs;
        Assert.Equal(new InputView(new InputPlan(InputPlan.ArtNet, 5, 1), true, "127.0.0.1", null), views[0]);
        Assert.Equal(new InputView(new InputPlan(InputPlan.Sacn, 7, 1), true, "House (127.0.0.1)", null), views[1]);

        // the desk's own sACN, heard again, is passed over; a packet after it from the house is taken
        var desk = new SacnSender(Guid.NewGuid(), "Lunet");
        own = desk.Cid;
        await udp.SendAsync(desk.Packet(7, [0, 0, 0, 0, 255], 100, terminated: false), sacn);
        await udp.SendAsync(house.Packet(7, [0, 50, 0, 91], 100, terminated: false), sacn);
        await Wait.UntilAsync(() => _desk.GetOutput()[3] == 91, "The second sACN packet did not reach what goes out.");
        Assert.Equal(0, _desk.GetOutput()[4]);

        // of two sACN senders, the one of the higher priority alone counts
        var guest = new SacnSender(Guid.NewGuid(), "Guest");
        await udp.SendAsync(guest.Packet(7, [0, 20, 0, 0, 0, 33], 150, terminated: false), sacn);
        await Wait.UntilAsync(() => _desk.GetOutput()[5] == 33, "The sender of the higher priority did not take over.");
        Assert.Equal([200, 20, 0, 0], Out(4));
        Assert.Equal("Guest (127.0.0.1) and House (127.0.0.1)", inputs.Inputs[1].From);

        // a sender that says it stops is let go at once, and its light with it
        await udp.SendAsync(guest.Packet(7, [], 150, terminated: true), sacn);
        await Wait.UntilAsync(() => _desk.GetOutput()[5] == 0, "The sender that stopped was not let go.");
        Assert.Equal([200, 50, 0, 91], Out(4));

        // an Art-Net console may repeat a look that stands still every 4 s only, more or less: it is not let go between two
        now += TimeSpan.FromSeconds(4.5);
        inputs.Round();
        Assert.Equal([200, 10, 0, 0], Out(4));

        // the senders that went quiet too long are let go: the desk's own light alone; who sent last stays shown
        now += InputNetwork.ArtNetLoss;
        inputs.Round();
        Assert.Equal([100, 0, 0, 0], Out(4));
        Assert.Equal(new InputView(new InputPlan(InputPlan.Sacn, 7, 1), false, "House (127.0.0.1)", null), inputs.Inputs[1]);
    }

    [Fact]
    public async Task ArtNetFromThisPcToAnAddressTheDeskSendsIsTheDesksOwnAndPassedOver()
    {
        using var shared = new ArtNetShared(IPAddress.Loopback, 0, NullLogger.Instance);
        using var inputs = new InputNetwork(_desk, new PretendPc(), shared, 0, IPAddress.Loopback, 0, () => null, NullLogger.Instance);
        _desk.SetUniverses(2);
        _desk.SetOutputs([new OutputPlan(OutputPlan.ArtNet, "broadcast", [new OutputPort(2, 9)])]);
        _desk.SetInputs([new InputPlan(InputPlan.ArtNet, 9, 1), new InputPlan(InputPlan.ArtNet, 10, 1)]);
        inputs.Round();
        ArtNetSocket socket = shared.Open();
        int heard = 0;
        socket.Heard += (_, _) => Interlocked.Increment(ref heard);
        var artNet = new IPEndPoint(IPAddress.Loopback, socket.Port);

        // one after the other: a filter of the network on a PC may hold the first packet to a new port, and drop those
        // right behind it until it lets the first one through
        using var udp = new UdpClient(AddressFamily.InterNetwork);
        await udp.SendAsync(ArtDmx(9, [255]), artNet);
        await Wait.UntilAsync(() => Volatile.Read(ref heard) == 1, "The first Art-Net packet was not heard.");
        await udp.SendAsync(ArtDmx(10, [0, 44]), artNet);
        await Wait.UntilAsync(() => _desk.GetOutput()[1] == 44, "The Art-Net levels did not reach what goes out.");
        Assert.Equal(0, _desk.GetOutput()[0]);
        Assert.False(inputs.Inputs[0].Receiving);
        Assert.True(inputs.Inputs[1].Receiving);
    }

    [Fact]
    public async Task AnOutputThatComesToSendToAnInputsAddressLetsTheDesksOwnFramesGoAtOnce()
    {
        using var shared = new ArtNetShared(IPAddress.Loopback, 0, NullLogger.Instance);
        using var inputs = new InputNetwork(_desk, new PretendPc(), shared, 0, IPAddress.Loopback, 0, () => null, NullLogger.Instance);
        _desk.SetInputs([new InputPlan(InputPlan.ArtNet, 9, 1)]);
        inputs.Round();
        var artNet = new IPEndPoint(IPAddress.Loopback, shared.Open().Port);

        // from this PC to 0:0:9, which no output sends yet: a sender like any other
        using var udp = new UdpClient(AddressFamily.InterNetwork);
        await udp.SendAsync(ArtDmx(9, [123]), artNet);
        await Wait.UntilAsync(() => _desk.GetOutput()[0] == 123, "The Art-Net levels did not reach what goes out.");

        // an output now sends 0:0:9: what this PC sent there is the desk's own, let go at once (as the hub refreshes)
        _desk.SetOutputs([new OutputPlan(OutputPlan.ArtNet, "broadcast", [new OutputPort(1, 9)])]);
        inputs.Refresh();
        Assert.Equal(0, _desk.GetOutput()[0]);
        Assert.False(inputs.Inputs[0].Receiving);
    }

    [Fact]
    public async Task AnSacnPacketThatComesLateIsPassedOver()
    {
        using var shared = new ArtNetShared(IPAddress.Loopback, 0, NullLogger.Instance);
        using var inputs = new InputNetwork(_desk, new PretendPc(), shared, 0, IPAddress.Loopback, 0, () => null, NullLogger.Instance);
        _desk.SetInputs([new InputPlan(InputPlan.Sacn, 3, 1)]);
        inputs.Round();
        var sacn = new IPEndPoint(IPAddress.Loopback, inputs.SacnPort);
        var house = new SacnSender(Guid.NewGuid(), "House");
        byte[] first = house.Packet(3, [10], 100, terminated: false);    // its sequence number 0
        byte[] second = house.Packet(3, [20], 100, terminated: false);   // 1

        using var udp = new UdpClient(AddressFamily.InterNetwork);
        await udp.SendAsync(second, sacn);
        await Wait.UntilAsync(() => _desk.GetOutput()[0] == 20, "The sACN levels did not reach what goes out.");

        // the first comes after the second: passed over; a packet of another sender after it shows it was read
        await udp.SendAsync(first, sacn);
        await udp.SendAsync(new SacnSender(Guid.NewGuid(), "Guest").Packet(3, [0, 1], 100, terminated: false), sacn);
        await Wait.UntilAsync(() => _desk.GetOutput()[1] == 1, "The second sender did not reach what goes out.");
        Assert.Equal(20, _desk.GetOutput()[0]);
    }

    [Fact]
    public async Task AnInputTakenOutWhileItsSenderSendsIsLetGoAtOnce()
    {
        using var shared = new ArtNetShared(IPAddress.Loopback, 0, NullLogger.Instance);
        using var inputs = new InputNetwork(_desk, new PretendPc(), shared, 0, IPAddress.Loopback, 0, () => null, NullLogger.Instance);
        _desk.SetInputs([new InputPlan(InputPlan.Sacn, 3, 1)]);
        inputs.Round();
        var sacn = new IPEndPoint(IPAddress.Loopback, inputs.SacnPort);
        var house = new SacnSender(Guid.NewGuid(), "House");
        using var udp = new UdpClient(AddressFamily.InterNetwork);
        using var stop = new CancellationTokenSource();
        Task sending = Task.Run(async () =>
        {
            while (!stop.IsCancellationRequested)
            {
                await udp.SendAsync(house.Packet(3, [66], 100, terminated: false), sacn);
                await Task.Delay(5);
            }
        });
        await Wait.UntilAsync(() => _desk.GetOutput()[0] == 66, "The sACN levels did not reach what goes out.");

        // before, the socket was closed under the lock its thread waited for with a packet: two seconds of nothing
        _desk.SetInputs([]);
        var took = System.Diagnostics.Stopwatch.StartNew();
        inputs.Round();
        took.Stop();
        await stop.CancelAsync();
        await sending;
        Assert.True(took.Elapsed < TimeSpan.FromSeconds(1), $"Taking the input out took {took.Elapsed}.");
        Assert.Equal(0, inputs.SacnPort);
        Assert.Equal(0, _desk.GetOutput()[0]);
    }

    [Fact]
    public void AnArtNetSocketThatDidNotGetThePortOfArtNetIsSaid()
    {
        using var shared = new ArtNetShared(IPAddress.Loopback, 0, NullLogger.Instance);   // any free port, as when 6454 is held
        int wanted = shared.Open().Port == 6454 ? 6455 : 6454;
        using var inputs = new InputNetwork(_desk, new PretendPc(), shared, wanted, IPAddress.Loopback, 0, () => null, NullLogger.Instance);
        _desk.SetInputs([new InputPlan(InputPlan.ArtNet, 1, 1)]);
        inputs.Round();

        Assert.Equal(
            $"UDP port {wanted} of Art-Net is held by another program alone: nothing from other consoles comes in.",
            inputs.Inputs[0].Problem);
    }

    [Fact]
    public void NothingListensWhileTheProjectHasNoInputs()
    {
        using var shared = new ArtNetShared(IPAddress.Loopback, 0, NullLogger.Instance);
        using var inputs = new InputNetwork(_desk, new PretendPc(), shared, 0, IPAddress.Loopback, 0, () => null, NullLogger.Instance);
        inputs.Round();
        Assert.Equal(0, inputs.SacnPort);
        Assert.Empty(inputs.Inputs);

        _desk.SetInputs([new InputPlan(InputPlan.Sacn, 1, 1)]);
        inputs.Round();
        Assert.NotEqual(0, inputs.SacnPort);

        _desk.SetInputs([]);
        inputs.Round();
        Assert.Equal(0, inputs.SacnPort);
    }

    // The first levels of what goes out now.
    private int[] Out(int count)
    {
        return Ints(_desk.GetOutput(), count);
    }

    private static int[] Ints(byte[] levels, int count)
    {
        return [.. levels.Take(count).Select(level => (int)level)];
    }

    // 512 levels, the first ones given.
    private static byte[] Levels(params byte[] first)
    {
        byte[] levels = new byte[Desk.UniverseSize];
        first.CopyTo(levels, 0);
        return levels;
    }

    // An ArtDmx packet as a console sends it: the Port-Address in SubUni and Net, the length high byte first.
    private static byte[] ArtDmx(int address, byte[] levels)
    {
        byte[] packet = new byte[18 + levels.Length];
        "Art-Net\0"u8.CopyTo(packet);
        packet[8] = 0x00;
        packet[9] = 0x50;   // OpDmx, low byte first
        packet[11] = 14;    // protocol version 14
        packet[14] = (byte)(address & 0xFF);
        packet[15] = (byte)(address >> 8);
        BinaryPrimitives.WriteUInt16BigEndian(packet.AsSpan(16), (ushort)levels.Length);
        levels.CopyTo(packet, 18);
        return packet;
    }
}
