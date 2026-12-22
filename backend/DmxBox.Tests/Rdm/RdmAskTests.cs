using DmxBox.Server.Rdm;

namespace DmxBox.Tests.Rdm;

/// <summary>How the RDM tab asks a light: again after a spoiled answer, and for its queued answer after a "wait".</summary>
public sealed class RdmAskTests
{
    private static RdmResponse Response(RdmResponseType type, ushort parameter, params byte[] data) =>
        new(type, (byte)RdmCommandClass.Set + 1, parameter, data);

    [Fact]
    public void ALightThatSaysWaitIsAskedForTheAnswerItKeptBackNotTheSameAgain()
    {
        var asked = new List<(RdmCommandClass, ushort)>();
        var waits = new List<TimeSpan>();
        int queuedAsks = 0;
        RdmResponse Light(RdmCommandClass cc, ushort pid, byte[]? data)
        {
            asked.Add((cc, pid));
            if (pid == RdmParameter.DeviceLabel)
                return Response(RdmResponseType.AckTimer, pid, 0x00, 0x03);   // wait 0.3 s
            // GET QUEUED_MESSAGE: nothing ready the first time, then the answer to the label
            return ++queuedAsks == 1
                ? Response(RdmResponseType.Ack, RdmParameter.StatusMessages)
                : Response(RdmResponseType.Ack, RdmParameter.DeviceLabel);
        }

        RdmResponse answer = RdmService.Ask(Light, RdmCommandClass.Set, RdmParameter.DeviceLabel, [65], waits.Add);
        Assert.Equal((RdmResponseType.Ack, RdmParameter.DeviceLabel), (answer.Type, answer.Parameter));
        Assert.Equal(
            [(RdmCommandClass.Set, RdmParameter.DeviceLabel), (RdmCommandClass.Get, RdmParameter.QueuedMessage), (RdmCommandClass.Get, RdmParameter.QueuedMessage)],
            asked);
        Assert.Equal(TimeSpan.FromMilliseconds(300), waits[0]);
    }

    [Fact]
    public void ALightThatKeepsSayingWaitGivesItsWaitBackWhichIsNoDoneChange()
    {
        int asks = 0;
        RdmResponse Light(RdmCommandClass cc, ushort pid, byte[]? data)
        {
            asks++;
            return Response(RdmResponseType.AckTimer, pid == RdmParameter.QueuedMessage ? RdmParameter.DeviceLabel : pid, 0x00, 0x01);
        }

        RdmResponse answer = RdmService.Ask(Light, RdmCommandClass.Set, RdmParameter.DeviceLabel, [65], _ => { });
        Assert.Equal(RdmResponseType.AckTimer, answer.Type);
        Assert.Equal(5, asks);   // the request, then four times its queued answer: then it stops
    }

    [Fact]
    public void ASpoiledAnswerOrABusyBoxIsAskedAgainUpToThreeTimes()
    {
        int asks = 0;
        RdmResponse Light(RdmCommandClass cc, ushort pid, byte[]? data) =>
            ++asks < 3 ? throw new DmxBoxException(7) : Response(RdmResponseType.Ack, pid);

        Assert.Equal(RdmResponseType.Ack, RdmService.Ask(Light, RdmCommandClass.Get, RdmParameter.DeviceInfo, null, _ => { }).Type);
        asks = -5;
        Assert.Throws<DmxBoxException>(() => RdmService.Ask(Light, RdmCommandClass.Get, RdmParameter.DeviceInfo, null, _ => { }));
    }
}
