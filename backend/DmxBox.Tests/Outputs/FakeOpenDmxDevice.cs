namespace DmxBox.Tests.Outputs;

/// <summary>
/// A pretend Open DMX USB at a serial port of its own: it keeps what the link did to its line, the breaks
/// and the frames, in order. A test can pull it out and plug it in, or let another program hold its port.
/// </summary>
/// <remarks>Thread-safe: the link's own thread may talk to it while the test looks.</remarks>
internal sealed class FakeOpenDmxDevice
{
    /// <summary>What the link did to the line: "break", "mark", or "frame" with the bytes.</summary>
    public sealed record LineEvent(string What, byte[] Bytes);

    private readonly Lock _lock = new();
    private readonly List<LineEvent> _line = [];
    private bool _plugged = true;
    private string _at;
    private bool _held;
    private bool _fails;
    private int _opens;

    /// <summary>Makes the interface, plugged in.</summary>
    /// <param name="name">Its port.</param>
    public FakeOpenDmxDevice(string name = "COM8")
    {
        Name = name;
        _at = name;
    }

    public string Name { get; }

    /// <summary>Its serial number, by which the system knows it at whatever port it is.</summary>
    public string Serial { get; } = @"FTDIBUS\VID_0403+PID_6001+A10KXYZA\0000";

    /// <summary>The port it is at now: where it was made, or where it came back after it was pulled out.</summary>
    public string At
    {
        get
        {
            lock (_lock)
            {
                return _at;
            }
        }
    }

    /// <summary>Every change of the line, the oldest first.</summary>
    public LineEvent[] Line
    {
        get
        {
            lock (_lock)
            {
                return [.. _line];
            }
        }
    }

    /// <summary>The frames that went out, the start code first in each.</summary>
    public byte[][] Frames => [.. Line.Where(change => change.What == "frame").Select(change => change.Bytes)];

    /// <summary>How many times its port was opened.</summary>
    public int Opens
    {
        get
        {
            lock (_lock)
            {
                return _opens;
            }
        }
    }

    /// <summary>The serial ports of the PC: its own while it is plugged in.</summary>
    public string[] Names()
    {
        lock (_lock)
        {
            return _plugged ? [_at] : [];
        }
    }

    /// <summary>The identities of the devices at the ports, as the system tells them: its own while it is plugged in.</summary>
    public IReadOnlyList<SerialPortId> Ids()
    {
        lock (_lock)
        {
            return _plugged ? [new SerialPortId(_at, Serial)] : [];
        }
    }

    /// <summary>The port, as the link makes it for its name.</summary>
    public IOpenDmxPort PortAt(string name)
    {
        Assert.Equal(At, name);
        return new Port(this);
    }

    /// <summary>Pulled out: its port is gone from the list, and an open one fails its next call.</summary>
    public void PullOut() => Set(() => (_plugged, _fails) = (false, true));

    /// <summary>Plugged in again: at its port, or at another one the system gives it this time.</summary>
    public void PlugIn(string? at = null) => Set(() => (_plugged, _fails, _at) = (true, false, at ?? _at));

    /// <summary>Another program holds the port, or lets it go.</summary>
    public void Hold(bool held) => Set(() => _held = held);

    public void Forget() => Set(_line.Clear);

    private void Set(Action change)
    {
        lock (_lock)
        {
            change();
        }
    }

    private void Open()
    {
        lock (_lock)
        {
            if (!_plugged)
                throw new IOException($"The port '{Name}' does not exist.");
            if (_held)
                throw new UnauthorizedAccessException($"Access to the port '{Name}' is denied.");

            _opens++;
            _fails = false;
        }
    }

    private void Record(string what, byte[] bytes)
    {
        lock (_lock)
        {
            if (_fails)
                throw new IOException($"The port '{Name}' is gone.");
            _line.Add(new LineEvent(what, bytes));
        }
    }

    private sealed class Port(FakeOpenDmxDevice device) : IOpenDmxPort
    {
        public void Open() => device.Open();

        public void SetBreak(bool on) => device.Record(on ? "break" : "mark", []);

        public void Write(byte[] data) => device.Record("frame", [.. data]);

        public void Dispose()
        {
        }
    }
}
