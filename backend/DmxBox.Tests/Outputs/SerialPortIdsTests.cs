namespace DmxBox.Tests.Outputs;

/// <summary>
/// A USB interface known by its serial number: which devices have one (the system's names for them), and where the
/// finder of a link opens: where the interface it saw went, else the port the project names.
/// </summary>
public sealed class SerialPortIdsTests
{
    private const string Ftdi = @"FTDIBUS\VID_0403+PID_6001+A10KXYZA\0000";

    [Fact]
    public void OnlyDevicesWithASerialNumberOfTheirOwnHaveALastingIdentity()
    {
        IReadOnlyList<SerialPortId> ids = SerialPortIds.Lasting(
        [
            (Ftdi, "COM3"),
            (@"USB\VID_10C4&PID_EA60\0001", "COM4"),
            (@"USB\VID_1A86&PID_7523\5&2B3C4D5E&0&2", "COM5"),   // a CH340: named by where it is plugged in
        ]);

        Assert.Equal([new SerialPortId("COM3", Ftdi), new SerialPortId("COM4", @"USB\VID_10C4&PID_EA60\0001")], ids);
    }

    [Fact]
    public void TheFinderFollowsTheInterfaceItSawAndElseTakesTheNamedPort()
    {
        string[] names = ["COM3"];
        IReadOnlyList<SerialPortId> ids = [new SerialPortId("COM3", Ftdi)];
        var finder = new SerialPortFinder("COM3", () => names, () => ids);

        Assert.Equal("COM3", finder.Find());
        finder.Opened("COM3");                         // the identity of the device there is learned

        names = ["COM3", "COM9"];                      // another device took COM3, the interface came back at COM9
        ids = [new SerialPortId("COM3", @"USB\VID_2341&PID_0043\7563"), new SerialPortId("COM9", Ftdi)];
        Assert.Equal("COM9", finder.Find());
        Assert.True(finder.There("COM9"));

        names = ["COM3"];                              // it is not there: whatever is at the named port plays
        ids = [new SerialPortId("COM3", @"USB\VID_2341&PID_0043\7563")];
        Assert.Equal("COM3", finder.Find());

        names = [];
        Assert.Null(finder.Find());
        Assert.False(finder.There("COM9"));
    }

    [Fact]
    public void AnInterfaceWithoutALastingIdentityIsKnownByItsPortAlone()
    {
        string[] names = ["COM5"];
        var finder = new SerialPortFinder("COM5", () => names, () => []);
        finder.Opened("COM5");

        names = ["COM6"];
        Assert.Null(finder.Find());
    }
}
