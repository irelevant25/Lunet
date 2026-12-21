using System.Net;
using System.Net.Sockets;

namespace DmxBox.Server.Outputs;

/// <summary>
/// The one Art-Net socket of the desk program (<see cref="ArtNetSocket"/>), shared by the outputs (the frames, the
/// polls and the nodes' answers) and the timecode (ArtTimeCode). Two sockets on one port would each get only some of
/// what is sent to this PC's own address: Windows hands such a datagram to one of them only, so either the timecode or
/// the nodes' answers went missing. Opened when it is first needed, closed with the desk program.
/// </summary>
/// <remarks>Thread-safe.</remarks>
internal sealed class ArtNetShared : IDisposable
{
    private readonly Lock _lock = new();
    private readonly IPAddress _bind;
    private readonly int _port;
    private readonly ILogger _logger;
    private ArtNetSocket? _socket;
    private bool _closed;

    /// <summary>Notes where the socket will listen; nothing is opened yet.</summary>
    /// <param name="bind">The address of this PC: any (0.0.0.0), or 127.0.0.1 for a test desk.</param>
    /// <param name="port">The port to listen at: 6454, or 0 for any free one.</param>
    /// <param name="logger">Gets a line when the port cannot be had.</param>
    public ArtNetShared(IPAddress bind, int port, ILogger logger)
    {
        _bind = bind;
        _port = port;
        _logger = logger;
    }

    /// <summary>True when the socket is the one at that address and port, so that a user who wants it there can share it.</summary>
    /// <param name="bind">The address it would listen at.</param>
    /// <param name="port">The port it would listen at.</param>
    public bool Serves(IPAddress bind, int port)
    {
        return _bind.Equals(bind) && _port == port;
    }

    /// <summary>The socket, opened if it was not yet.</summary>
    /// <exception cref="SocketException">It cannot be opened, or the desk program is ending.</exception>
    public ArtNetSocket Open()
    {
        lock (_lock)
        {
            if (_closed)
                throw new SocketException((int)SocketError.Shutdown);

            return _socket ??= new ArtNetSocket(_bind, _port, _logger);
        }
    }

    /// <summary>Closes the socket for good.</summary>
    public void Dispose()
    {
        ArtNetSocket? socket;
        lock (_lock)
        {
            _closed = true;
            socket = _socket;
            _socket = null;
        }

        socket?.Dispose();
    }
}
