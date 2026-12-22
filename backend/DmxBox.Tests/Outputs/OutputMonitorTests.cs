using Microsoft.Extensions.Logging.Abstractions;

namespace DmxBox.Tests.Outputs;

/// <summary>
/// The monitor of the Outputs tab (OutputMonitor, the review's X3): what each output sent last, by its ports, with the
/// levels as they went out and how many times a second they went; a USB interface notes its frames there.
/// </summary>
public sealed class OutputMonitorTests
{
    private TimeSpan _now = TimeSpan.FromSeconds(10);

    [Fact]
    public void EachPortHasItsLevelsAsSentAndItsFramesASecond()
    {
        var monitor = new OutputMonitor(() => _now);
        string node = OutputMonitor.KeyOf(OutputPlan.ArtNet, "192.0.2.50");
        Assert.Equal("artnet 192.0.2.50", node);
        Assert.Empty(monitor.Watch(node).Ports);   // nothing sent yet

        byte[] levels = new byte[Desk.UniverseSize];
        for (int frame = 0; frame < 80; frame++)   // 40 frames a second for two seconds, on port 2
        {
            levels[0] = (byte)frame;
            levels[511] = 255;
            monitor.Sent(node, 2, universe: 3, levels);
            _now += TimeSpan.FromMilliseconds(25);
        }

        monitor.Sent(node, 1, universe: 1, new byte[Desk.UniverseSize]);   // port 1 once, all dark
        OutputPortWatch[] ports = monitor.Watch(node).Ports;
        Assert.Equal([1, 2], ports.Select(port => port.Port));
        Assert.Equal((1, 0.5, null), (ports[0].Universe, ports[0].FramesPerSecond, ports[0].Lit));
        Assert.Equal((3, 40.0), (ports[1].Universe, ports[1].FramesPerSecond));
        Assert.Equal([1, 512], ports[1].Lit!.Channels);
        Assert.Equal([79, 255], ports[1].Lit!.Levels);
        Assert.Empty(monitor.Watch(OutputMonitor.KeyOf(OutputPlan.Sacn, "192.0.2.50")).Ports);   // another output

        // it stops: within two seconds no frame counts, and how long ago it sent says so
        _now += TimeSpan.FromSeconds(3);
        OutputPortWatch stopped = monitor.Watch(node).Ports[1];
        Assert.Equal((0.0, 3.0), (stopped.FramesPerSecond, stopped.SecondsSince));
        Assert.Equal([79, 255], stopped.Lit!.Levels);   // what it sent last stays
    }

    [Fact]
    public void ABoxsMonitorSaysHowLongItTakesToAnswer()
    {
        var monitor = new OutputMonitor(() => _now);
        Assert.Null(monitor.Watch(OutputMonitor.KeyOf("box", "198.51.100.7")).AnswerMs);
        monitor.Answered(OutputMonitor.KeyOf("box", "198.51.100.7"), 1.234);
        Assert.Equal(1.2, monitor.Watch(OutputMonitor.KeyOf("box", "198.51.100.7")).AnswerMs);
        Assert.Null(monitor.Watch(OutputMonitor.KeyOf("artnet", "192.0.2.50")).AnswerMs);   // other outputs have none
    }

    [Fact]
    public void AUsbInterfaceNotesTheFramesItSends()
    {
        var desk = new Desk();
        var device = new FakeUsbDevice();
        var monitor = new OutputMonitor(() => _now);
        using var link = new UsbLink(desk, device.Name, universe: 1, device.PortAt, device.Names, (_, _) => { }, NullLogger.Instance, monitor: monitor);
        desk.SetChannel(5, 200);

        link.Step(TimeSpan.Zero);

        OutputPortWatch port = Assert.Single(monitor.Watch(OutputMonitor.KeyOf(OutputPlan.Usb, device.Name)).Ports);
        Assert.Equal(1, port.Universe);
        Assert.Equal([5], port.Lit!.Channels);
        Assert.Equal([200], port.Lit!.Levels);
    }
}
