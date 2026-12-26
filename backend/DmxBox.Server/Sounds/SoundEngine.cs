using System.Diagnostics;
using System.Text.Json;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace DmxBox.Server.Sounds;

/// <summary>The desk's way to the sound: it starts, levels and stops each sound, and sets the master.</summary>
internal interface ISoundPlayer
{
    /// <summary>
    /// Plays a sound in place of the sound playing under its number: from its start, or from a place of its file
    /// (Go to cue, a show that continues), which the file is set to before any of it is heard. Its gain follows
    /// <see cref="SetLevel"/>.
    /// </summary>
    /// <param name="sound">The sound.</param>
    /// <param name="from">Where in its file it starts, in seconds; null for its start.</param>
    void Start(Sound sound, double? from = null);

    /// <summary>A sound that plays changes, as far as it can while it plays (its speed, pitch, echo, reverb, end, loop, volume, pan).</summary>
    void Change(Sound sound);

    /// <summary>The level of a sound, 0 to 1: its fader and its steps. Its own volume comes on top.</summary>
    void SetLevel(int number, double level);

    /// <summary>A sound stops: it fades out in a moment and is gone.</summary>
    void Stop(int number);

    /// <summary>A sound that plays goes on from another place, in seconds of its file.</summary>
    void Seek(int number, double seconds);

    /// <summary>
    /// A sound that plays holds where it is, silent (Pause of the stack), or goes on from there. A start
    /// or a stop of the sound ends the pause.
    /// </summary>
    void Pause(int number, bool pause);

    /// <summary>The master volume as a gain, 0 to 1 (0 dB), and MUTE.</summary>
    void SetMaster(double volume, bool mute);

    /// <summary>Whether a sound plays, and where it is in its file.</summary>
    SoundVoiceState StateOf(int number);

    /// <summary>How loud what goes out peaks now, and whether its sum went over full scale in the last second.</summary>
    SoundMeter Meter => SoundMeter.Silent;
}

/// <summary>No sound at all, for a desk without the sound engine (the tests of other parts): a sound plays from its start until it is stopped.</summary>
internal sealed class NoSoundPlayer : ISoundPlayer
{
    private readonly bool[] _playing = new bool[Sound.MaxSounds];

    public void Start(Sound sound, double? from = null) => _playing[sound.Number - 1] = true;

    public void Change(Sound sound)
    {
    }

    public void SetLevel(int number, double level)
    {
    }

    public void Stop(int number) => _playing[number - 1] = false;

    public void Seek(int number, double seconds)
    {
    }

    public void Pause(int number, bool pause)
    {
    }

    public void SetMaster(double volume, bool mute)
    {
    }

    public SoundVoiceState StateOf(int number) => new(_playing[number - 1], 0, false);
}

/// <summary>
/// The sound of the desk program: the mixer (<see cref="SoundMixer"/>) played on the device of the
/// PC chosen in Settings, or on Windows' default device; with LISTEN ON once more, in stereo, on a
/// second device, to hear what goes out (<see cref="ListenTap"/>). The devices and the pair of outputs
/// of the sounds belong to the PC, kept in sound.json beside the LAN password. A device that is pulled
/// out is looked for again every 2 seconds.
/// </summary>
/// <remarks>
/// Only Windows has devices here (WASAPI). Elsewhere, and with the setting "Sound:Output" at "none"
/// (the tests, a test desk beside the real one), the mixer is read in time all the same with nothing
/// to hear, so sounds still play to their ends.
/// </remarks>
internal sealed class SoundEngine : ISoundPlayer, IHostedService, IDisposable
{
    /// <summary>The name of the PC's setup file.</summary>
    public const string SetupFileName = "sound.json";

    private const int DefaultRate = 48000;
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true };

    private readonly SoundStore _store;
    private readonly string _setupFile;
    private readonly ISoundDevices? _system;
    private readonly ILogger _log;
    private readonly Lock _lock = new();
    private readonly long[] _starts = new long[Sound.MaxSounds];
    private readonly SoundMixer _mixer = new(DefaultRate, 2);
    private SoundSetup _setup = new();
    private ISoundOutput? _output;
    private string _openName = "";
    private string _openId = "";
    private string _state = SoundOutputView.Off;

    // The device to listen on (LISTEN ON): what goes out, once more, in stereo.
    private ISoundOutput? _listenOutput;
    private string _listenName = "";
    private string _listenId = "";
    private string _listenState = "";
    private Timer? _watch;

    /// <summary>The engine of this PC.</summary>
    /// <param name="store">The sound files.</param>
    /// <param name="setupFile">Where the PC's device and outputs are kept.</param>
    /// <param name="devices">False: play to no device at all (the tests, a test desk).</param>
    /// <param name="log">Where the engine writes what happens.</param>
    public SoundEngine(SoundStore store, string setupFile, bool devices, ILogger log)
    {
        _store = store;
        _setupFile = setupFile;
        _system = devices ? SoundDevices.OfThisSystem() : null;
        _log = log;
        _setup = ReadSetup();
        _mixer.Route(_setup.Outputs - 1);
        _mixer.SoftLimit = _setup.SoftLimit;
        _mixer.Faulted = (text, error) => _log.LogError(error, "{Text}", text);
    }

    /// <summary>Tells when the device or its state changed, for the pages on the PC.</summary>
    public event Action<SoundOutputView>? Changed;

    /// <summary>The mixer, for the tests.</summary>
    internal SoundMixer Mixer => _mixer;

    public Task StartAsync(CancellationToken cancellationToken)
    {
        Open();
        _watch = new Timer(_ => Watch(), null, TimeSpan.FromSeconds(2), TimeSpan.FromSeconds(2));
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        _watch?.Dispose();
        _watch = null;
        lock (_lock)
        {
            CloseListen();
            _output?.Dispose();
            _output = null;
        }

        return Task.CompletedTask;
    }

    public void Dispose()
    {
        StopAsync(CancellationToken.None).GetAwaiter().GetResult();
    }

    public void Start(Sound sound, double? from = null)
    {
        int number = sound.Number;
        _mixer.Pause(number, false);
        long start = Interlocked.Increment(ref _starts[number - 1]);
        if (_store.PathOf(sound.Hash) is not { } path)
        {
            _mixer.MarkMissing(number);
            _mixer.Post(() => _mixer.Detach(number));
            return;
        }

        _mixer.MarkStarting(number, from ?? sound.Start);
        int rate = _mixer.WaveFormat.SampleRate;

        // Opening a file takes a moment: not on the desk's thread, nor on the output's. The file is set to its
        // place before the voice joins the mix: a place sent after the start found no voice yet, and was lost.
        _ = Task.Run(() =>
        {
            SoundVoice? made = null;
            try
            {
                made = new SoundVoice(sound, path, rate);
                if (from is { } place)
                {
                    made.Seek(place);
                    made.LevelTarget = SoundVoice.FromTheMiddle;
                }

                made.Prime();
            }
            catch (Exception e)
            {
                made?.Dispose();   // its file, and the thread that reads it ahead
                _log.LogWarning("Sound {Number} ({File}) cannot be played: {Message}", number, sound.File, e.Message);
                if (Interlocked.Read(ref _starts[number - 1]) == start)
                    _mixer.MarkMissing(number);
                return;
            }

            SoundVoice voice = made;
            _mixer.Post(() =>
            {
                // a stop or another start since: this one is too late
                if (Interlocked.Read(ref _starts[number - 1]) != start)
                {
                    voice.Dispose();
                    return;
                }

                // Another device since, at a rate of its own (a USB card pulled as the cue came): the voice goes on at that
                // one, as those that play do. Thrown away, it stayed marked as starting: silent, and shown playing for good.
                if (_mixer.WaveFormat.SampleRate != rate)
                    voice.Retarget(_mixer.WaveFormat.SampleRate);
                _mixer.Attach(number, voice);
            });
        });
    }

    public void Change(Sound sound)
    {
        _mixer.Post(() => _mixer.Apply(sound.Number, sound));
    }

    public void SetLevel(int number, double level)
    {
        _mixer.SetLevel(number, level);
    }

    public void Stop(int number)
    {
        StopVoice(number);
        _mixer.Pause(number, false);
    }

    public void Seek(int number, double seconds)
    {
        _mixer.Post(() => _mixer.Seek(number, seconds));
    }

    // A file holds in the mixer, silent.
    public void Pause(int number, bool pause)
    {
        _mixer.Pause(number, pause);
    }

    public void SetMaster(double volume, bool mute)
    {
        _mixer.SetMaster(volume, mute);
    }

    public SoundMeter Meter => _mixer.Meter;

    public SoundVoiceState StateOf(int number)
    {
        return _mixer.StateOf(number);
    }

    // The file that plays under a number stops: its voice fades out in a moment.
    private void StopVoice(int number)
    {
        Interlocked.Increment(ref _starts[number - 1]);
        _mixer.MarkStopped(number);
        _mixer.Post(() => _mixer.Detach(number));
    }

    /// <summary>The device in use, the devices there are, and the pair of outputs of the sounds, for Settings.</summary>
    public SoundOutputView View()
    {
        SoundDevice[] devices = ListDevices();
        lock (_lock)
        {
            return new SoundOutputView(devices, _setup.Device, _setup.Outputs, _state, _openName, _mixer.WaveFormat.Channels)
            {
                Listen = _setup.Listen,
                ListenDevice = _setup.ListenDevice,
                ListenState = _listenState,
                ListenName = _listenName,
                SoftLimit = _setup.SoftLimit,
            };
        }
    }

    /// <summary>What PULSE hears, as the PC keeps it (sound.json): empty for the PC's default recording device.</summary>
    public string PulseInput
    {
        get
        {
            lock (_lock)
                return _setup.PulseInput;
        }
    }

    /// <summary>Keeps what PULSE hears with the sound of the PC (sound.json), for the next start.</summary>
    /// <param name="input">As a Sound to light names it.</param>
    public void KeepPulseInput(string input)
    {
        lock (_lock)
        {
            if (_setup.PulseInput == input)
                return;

            _setup = _setup with { PulseInput = input };
            WriteSetup(_setup);
        }
    }

    /// <summary>
    /// Takes another device, other outputs or another device to listen on, keeps them in sound.json and
    /// opens what changed: the device of the sound only when it is another one, so that the sound goes on
    /// while only the outputs or the listening change.
    /// </summary>
    /// <param name="setup">The device ("" for Windows' default), the pair of outputs (from 1), the device to listen on.</param>
    /// <exception cref="DeskException">The pair is out of range.</exception>
    public SoundOutputView SetSetup(SoundSetup? setup)
    {
        SoundSetup checkedSetup = (setup ?? throw new DeskException("The device of the sound is missing.")).Checked();
        bool otherDevice;
        bool otherListening;
        lock (_lock)
        {
            otherDevice = checkedSetup.Device != _setup.Device;
            otherListening = checkedSetup.Listen != _setup.Listen || checkedSetup.ListenDevice != _setup.ListenDevice;
            checkedSetup = checkedSetup with { PulseInput = _setup.PulseInput };   // PULSE's is set apart
            _setup = checkedSetup;
            _mixer.Route(checkedSetup.Outputs - 1);
            _mixer.SoftLimit = checkedSetup.SoftLimit;
            WriteSetup(checkedSetup);
        }

        if (otherDevice)
        {
            Open();
        }
        else if (otherListening)
        {
            lock (_lock)
                OpenListen();
        }

        SoundOutputView view = View();
        Changed?.Invoke(view);
        return view;
    }

    /// <summary>LISTEN ON on or off (the key LISTEN of the sound section), on the device to listen on that the PC has chosen.</summary>
    public SoundOutputView SetListen(bool listen)
    {
        SoundSetup setup;
        lock (_lock)
            setup = _setup;
        return SetSetup(setup with { Listen = listen });
    }

    /// <summary>Whether what goes out plays on the device to listen on as well, for every page.</summary>
    public ListenView ListenNow()
    {
        lock (_lock)
            return new ListenView(_setup.Listen, _listenState);
    }

    /// <summary>
    /// Where a copy of what goes out goes as well, in one channel: sound to light on Linux ("What Lunet plays"),
    /// which has no way of its own to hear an output; null for none. From any thread.
    /// </summary>
    public void HearOwnSound(OwnSound? own)
    {
        _mixer.Hear(own);
    }

    // The devices of the PC that play: their ids, names and outputs.
    private SoundDevice[] ListDevices()
    {
        if (_system is null)
            return [];

        try
        {
            return _system.Devices();
        }
        catch (Exception e) when (e is System.Runtime.InteropServices.COMException or InvalidOperationException)
        {
            _log.LogWarning("The sound devices cannot be listed: {Message}", e.Message);
            return [];
        }
    }

    // Opens the device of the setup (or Windows' default one, followed as it changes), or none: the
    // mixer is then read in time all the same.
    private void Open()
    {
        lock (_lock)
        {
            CloseListen();   // the device may give the mixer another rate: the listening follows it
            _output?.Dispose();
            _output = null;
            _openName = "";
            _openId = "";
            string state = SoundOutputView.Off;
            if (_system is not null)
            {
                try
                {
                    if (_system.Open(_setup.Device, _mixer) is { } opened)
                    {
                        _mixer.OutputLatency = _system.Latency;
                        _output = opened.Output;
                        _openName = opened.Name;
                        _openId = opened.Id;
                        state = SoundOutputView.Playing;
                    }
                    else
                    {
                        state = _setup.Device.Length > 0 ? SoundOutputView.Missing : SoundOutputView.NoDevice;
                    }
                }
                catch (Exception e) when (e is System.Runtime.InteropServices.COMException or InvalidOperationException or ArgumentException)
                {
                    _log.LogWarning("The sound device cannot be opened: {Message}", e.Message);
                    state = SoundOutputView.Missing;
                }
            }

            if (_output is null)
            {
                _mixer.OutputLatency = 0;   // the clock alone: nothing waits to be heard
                if (_mixer.WaveFormat.Channels != 2)
                    _mixer.Reshape(DefaultRate, 2);
                _output = new TimedSoundOutput(_mixer);
            }

            _state = state;
            OpenListen();
        }

        Changed?.Invoke(View());
    }

    // Call with the lock held. Opens the device to listen on, when listening is on: a device of its
    // own, not the one of the sound (that one plays it already).
    private void OpenListen()
    {
        CloseListen();
        if (!_setup.Listen)
            return;

        string state = SoundOutputView.Off;
        if (_system is not null)
        {
            try
            {
                string id = _setup.ListenDevice.Length > 0 ? _setup.ListenDevice : _system.DefaultId();
                if (id.Length == 0)
                {
                    state = SoundOutputView.NoDevice;
                }
                else if (!_system.Has(_setup.ListenDevice))
                {
                    state = SoundOutputView.Missing;
                }
                else if (id == _openId)
                {
                    state = SoundOutputView.Same;
                }
                else
                {
                    var tap = new ListenTap(_mixer.WaveFormat.SampleRate);
                    if (_system.OpenListen(id, tap) is { } opened)
                    {
                        _listenOutput = opened.Output;
                        _listenName = opened.Name;
                        _listenId = opened.Id;
                        _mixer.Tap(tap);
                        state = SoundOutputView.Playing;
                    }
                    else
                    {
                        state = SoundOutputView.Missing;
                    }
                }
            }
            catch (Exception e) when (e is System.Runtime.InteropServices.COMException or InvalidOperationException or ArgumentException)
            {
                _log.LogWarning("The sound device to listen on cannot be opened: {Message}", e.Message);
                state = SoundOutputView.Missing;
            }
        }

        _listenState = state;
    }

    // Call with the lock held. Nothing goes to a device to listen on any more.
    private void CloseListen()
    {
        _mixer.Tap(null);
        _listenOutput?.Dispose();
        _listenOutput = null;
        _listenName = "";
        _listenId = "";
        _listenState = "";
    }

    // Every 2 seconds: a device that failed (pulled out), the chosen one that came back, or Windows'
    // default device that changed (the sound follows it while no device is chosen).
    private void Watch()
    {
        if (_system is null)
            return;

        try
        {
            bool reopen;
            bool listenAgain = false;
            lock (_lock)
            {
                reopen = _output is { Failed: true }
                    || (_state != SoundOutputView.Playing && _system.Has(_setup.Device))
                    || (_state == SoundOutputView.Playing && _setup.Device.Length == 0 && _system.DefaultId() != _openId);
                if (!reopen && _setup.Listen)
                {
                    // the device to listen on failed or came back, or Windows' default one is another now
                    string wanted = _setup.ListenDevice.Length > 0 ? _setup.ListenDevice : _system.DefaultId();
                    listenAgain = _listenOutput is { Failed: true }
                        || (_listenState is SoundOutputView.Missing or SoundOutputView.NoDevice && _system.Has(_setup.ListenDevice))
                        || (_listenState == SoundOutputView.Playing && wanted != _listenId)
                        || (_listenState == SoundOutputView.Same && wanted != _openId);
                    if (listenAgain)
                        OpenListen();
                }
            }

            if (reopen)
                Open();
            else if (listenAgain)
                Changed?.Invoke(View());
        }
        catch (Exception e) when (e is System.Runtime.InteropServices.COMException or InvalidOperationException)
        {
            _log.LogDebug("The sound devices cannot be looked at now: {Message}", e.Message);
        }
    }

    private SoundSetup ReadSetup()
    {
        try
        {
            if (File.Exists(_setupFile))
                return (JsonSerializer.Deserialize<SoundSetup>(File.ReadAllText(_setupFile), JsonOptions) ?? new SoundSetup()).Checked();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or DeskException)
        {
            _log.LogWarning("{File} cannot be used, the sound plays on Windows' default device: {Message}", _setupFile, e.Message);
        }

        return new SoundSetup();
    }

    private void WriteSetup(SoundSetup setup)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(_setupFile) ?? ".");
            File.WriteAllText(_setupFile, JsonSerializer.Serialize(setup, JsonOptions));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            throw new DeskException($"The device of the sound could not be kept in {_setupFile}. {e.Message}");
        }
    }
}

/// <summary>The devices of the system that play, the default one, and opening one: Windows' (WASAPI) or Linux's (ALSA).</summary>
internal interface ISoundDevices
{
    /// <summary>The devices that play now: their ids, names and outputs.</summary>
    SoundDevice[] Devices();

    /// <summary>True when the device with this id plays now; for "" when the system has a default device.</summary>
    bool Has(string id);

    /// <summary>The id of the system's default device; empty when it has none.</summary>
    string DefaultId();

    /// <summary>How long what the mixer gives waits in a device's buffer before it is heard, in seconds.</summary>
    double Latency => 0.06;

    /// <summary>
    /// Opens the device with this id, or for "" the system's default device; the mixer takes the device's
    /// rate and outputs. Null when the device is not there.
    /// </summary>
    (ISoundOutput Output, string Name, string Id)? Open(string id, SoundMixer mixer);

    /// <summary>Opens the device with this id to listen on: it plays what the tap gives. Null when it is not there.</summary>
    (ISoundOutput Output, string Name, string Id)? OpenListen(string id, ListenTap tap);
}

/// <summary>The devices of this system: Windows', Linux's with ALSA, or none (another system, Linux without ALSA).</summary>
internal static class SoundDevices
{
    /// <summary>The devices of this system; null where there are none to play on.</summary>
    public static ISoundDevices? OfThisSystem()
    {
        if (OperatingSystem.IsWindows())
            return new WindowsSoundDevices();
        if (AlsaPcm.Available)
            return new AlsaSoundDevices();
        return null;
    }
}

/// <summary>The devices of Windows, as <see cref="WindowsSound"/> has them.</summary>
[System.Runtime.Versioning.SupportedOSPlatform("windows")]
internal sealed class WindowsSoundDevices : ISoundDevices
{
    /// <inheritdoc />
    public SoundDevice[] Devices() => WindowsSound.Devices();

    /// <inheritdoc />
    public bool Has(string id) => WindowsSound.Has(id);

    /// <inheritdoc />
    public string DefaultId() => WindowsSound.DefaultId();

    /// <inheritdoc />
    public (ISoundOutput Output, string Name, string Id)? Open(string id, SoundMixer mixer) => WindowsSound.Open(id, mixer);

    /// <inheritdoc />
    public (ISoundOutput Output, string Name, string Id)? OpenListen(string id, ListenTap tap) => WindowsSound.OpenListen(id, tap);
}

/// <summary>Where the sound goes out.</summary>
internal interface ISoundOutput : IDisposable
{
    /// <summary>True once the device stopped with a fault: pulled out, taken by another program.</summary>
    bool Failed { get; }
}

/// <summary>The devices of Windows (WASAPI, in shared mode, so other programs can still play).</summary>
[System.Runtime.Versioning.SupportedOSPlatform("windows")]
internal static class WindowsSound
{
    /// <summary>The devices that play now: their ids, names and outputs.</summary>
    public static SoundDevice[] Devices()
    {
        using var enumerator = new MMDeviceEnumerator();
        var devices = new List<SoundDevice>();
        foreach (MMDevice device in enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
        {
            using AudioClient client = device.CreateAudioClient();
            devices.Add(new SoundDevice(device.ID, device.FriendlyName, client.MixFormat.Channels));
        }

        return [.. devices];
    }

    /// <summary>True when the device with this id plays now; for "" when Windows has a default device.</summary>
    public static bool Has(string id)
    {
        using var enumerator = new MMDeviceEnumerator();
        if (id.Length == 0)
            return enumerator.HasDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);

        try
        {
            return enumerator.GetDevice(id).State == DeviceState.Active;
        }
        catch (System.Runtime.InteropServices.COMException)
        {
            return false;
        }
    }

    /// <summary>The id of Windows' default device; empty when it has none.</summary>
    public static string DefaultId()
    {
        using var enumerator = new MMDeviceEnumerator();
        return enumerator.HasDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia)
            ? enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia).ID
            : "";
    }

    /// <summary>
    /// Opens the device with this id, or for "" Windows' default device; the mixer takes the device's
    /// rate and outputs. Null when the device is not there.
    /// </summary>
    public static (ISoundOutput Output, string Name, string Id)? Open(string id, SoundMixer mixer)
    {
        using var enumerator = new MMDeviceEnumerator();
        MMDevice? device = null;
        if (id.Length == 0)
        {
            if (enumerator.HasDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia))
                device = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
        }
        else if (Has(id))
        {
            device = enumerator.GetDevice(id);
        }

        if (device is null)
            return null;

        WasapiPlayer player = new WasapiPlayerBuilder().WithDevice(device).WithSharedMode().WithLatency(60).Build();
        WaveFormat mix = player.DeviceMixFormat;
        if (mixer.WaveFormat.SampleRate != mix.SampleRate || mixer.WaveFormat.Channels != Math.Max(2, mix.Channels))
            mixer.Reshape(mix.SampleRate, mix.Channels);

        return (new WasapiSoundOutput(player, mixer), device.FriendlyName, device.ID);
    }

    /// <summary>
    /// Opens the device with this id to listen on: it plays what the tap gives, at its own rate, on
    /// its first two outputs. Null when the device is not there.
    /// </summary>
    public static (ISoundOutput Output, string Name, string Id)? OpenListen(string id, ListenTap tap)
    {
        if (!Has(id))
            return null;

        using var enumerator = new MMDeviceEnumerator();
        MMDevice device = enumerator.GetDevice(id);
        WasapiPlayer player = new WasapiPlayerBuilder().WithDevice(device).WithSharedMode().WithLatency(60).Build();
        WaveFormat mix = player.DeviceMixFormat;
        return (new WasapiSoundOutput(player, new ListenSource(tap, mix.SampleRate, mix.Channels)), device.FriendlyName, device.ID);
    }

    /// <summary>A device playing the mixer, or what it gives to listen to.</summary>
    private sealed class WasapiSoundOutput : ISoundOutput
    {
        private readonly WasapiPlayer _player;

        public WasapiSoundOutput(WasapiPlayer player, ISampleProvider source)
        {
            _player = player;
            _player.PlaybackStopped += (_, stopped) => Failed |= stopped.Exception is not null;
            _player.Init(source.ToWaveProvider());
            _player.Play();
        }

        public bool Failed { get; private set; }

        public void Dispose()
        {
            _player.Stop();
            (_player as IDisposable)?.Dispose();
        }
    }
}

/// <summary>No device: the mixer is read in time all the same, so that sounds play to their ends.</summary>
internal sealed class TimedSoundOutput : ISoundOutput
{
    private readonly CancellationTokenSource _stop = new();
    private readonly Thread _thread;

    public TimedSoundOutput(ISampleProvider mixer)
    {
        _thread = new Thread(() => Run(mixer, _stop.Token)) { IsBackground = true, Name = "Lunet sound (no device)" };
        _thread.Start();
    }

    public bool Failed => false;

    public void Dispose()
    {
        // the mixer may be changed right after: its reader has to be gone by then
        _stop.Cancel();
        _thread.Join(500);
    }

    private static void Run(ISampleProvider mixer, CancellationToken stop)
    {
        var clock = Stopwatch.StartNew();
        long framesDone = 0;
        float[] buffer = [];
        while (!stop.IsCancellationRequested)
        {
            WaveFormat format = mixer.WaveFormat;
            long due = (long)(clock.Elapsed.TotalSeconds * format.SampleRate);
            int frames = (int)Math.Min(due - framesDone, format.SampleRate / 10);
            if (frames > 0)
            {
                int samples = frames * format.Channels;
                if (buffer.Length < samples)
                    buffer = new float[samples];
                try
                {
                    mixer.Read(buffer.AsSpan(0, samples));
                }
                catch (Exception e) when (e is not OutOfMemoryException)
                {
                    // The mixer deals with a sound that fails by itself. Anything else that left this thread would
                    // end the whole desk program: the time goes on, and the next read tries again.
                }

                framesDone += frames;
            }

            Thread.Sleep(10);
        }
    }
}

/// <summary>The device of the sound and its pair of outputs, as the PC keeps them (sound.json).</summary>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record SoundSetup
{
    /// <summary>The device, by Windows' id; empty for Windows' default device.</summary>
    public string Device { get; init; } = "";

    /// <summary>The pair of outputs the sounds play on, from 1 (outputs 1 and 2).</summary>
    public int Outputs { get; init; } = 1;

    /// <summary>
    /// True: the sum of the sounds is limited softly as it nears full scale, so that two loud songs in a crossfade or
    /// a sound over its file round off instead of cutting hard. Off at first: then the sum is cut at full scale.
    /// </summary>
    public bool SoftLimit { get; init; }

    /// <summary>
    /// The pair of outputs of music, as sound.json had it before every sound was one kind: read as
    /// <see cref="Outputs"/> where that is missing, never written.
    /// </summary>
    [System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)]
    public int? Music { get; init; }

    /// <summary>True: what goes out plays on <see cref="ListenDevice"/> as well, to listen to it there (LISTEN ON).</summary>
    public bool Listen { get; init; }

    /// <summary>The device to listen on, by Windows' id; empty for Windows' default device.</summary>
    public string ListenDevice { get; init; } = "";

    /// <summary>
    /// What PULSE hears, as a Sound to light names it: empty for the PC's default recording device. Set apart from
    /// the rest (<see cref="SoundEngine.KeepPulseInput"/>), from any page.
    /// </summary>
    public string PulseInput { get; init; } = "";

    internal SoundSetup Checked()
    {
        int outputs = Music ?? Outputs;
        if (outputs < 1 || outputs > 16)
            throw new DeskException("A pair of outputs is counted from 1 (outputs 1 and 2) to 16.");

        return this with
        {
            Device = (Device ?? "").Trim(),
            Outputs = outputs,
            Music = null,
            ListenDevice = (ListenDevice ?? "").Trim(),
            PulseInput = (PulseInput ?? "").Trim(),
        };
    }
}

/// <summary>LISTEN ON as every page hears of it: the key LISTEN of the sound section (the device belongs to the PC).</summary>
/// <param name="Listen">True while what goes out plays on the device to listen on as well.</param>
/// <param name="State">"" while it is off; else "playing", "missing", "none", "off" or "same", as <see cref="SoundOutputView.ListenState"/>.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record ListenView(bool Listen, string State);

/// <summary>A device of the PC that plays sound.</summary>
/// <param name="Id">Windows' id of it.</param>
/// <param name="Name">Its name, like "Speakers (USB Audio CODEC)".</param>
/// <param name="Channels">Its outputs.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record SoundDevice(string Id, string Name, int Channels);

/// <summary>The sound's device as the Sounds view shows it.</summary>
/// <param name="Devices">The devices of the PC that play.</param>
/// <param name="Device">The one chosen, by its id; empty for Windows' default device.</param>
/// <param name="Outputs">The pair of outputs of the sounds, from 1.</param>
/// <param name="State">"playing" (the device is open), "missing" (the chosen device is not there), "none" (the PC has no device), or "off" (no devices here: another system, or a test desk).</param>
/// <param name="Name">The device in use; empty for none.</param>
/// <param name="Channels">The outputs the sound has now.</param>
/// <remarks>Public only because <see cref="IDeskClient"/> has to be.</remarks>
public sealed record SoundOutputView(SoundDevice[] Devices, string Device, int Outputs, string State, string Name, int Channels)
{
    /// <summary>The device is open and plays.</summary>
    public const string Playing = "playing";

    /// <summary>The chosen device is not there.</summary>
    public const string Missing = "missing";

    /// <summary>The PC has no device that plays.</summary>
    public const string NoDevice = "none";

    /// <summary>No devices here: another system than Windows, or a test desk.</summary>
    public const string Off = "off";

    /// <summary>The device to listen on is the device of the sound: it plays there already.</summary>
    public const string Same = "same";

    /// <summary>True when what goes out plays on the device to listen on as well.</summary>
    public bool Listen { get; init; }

    /// <summary>The device to listen on, by its id; empty for Windows' default device.</summary>
    public string ListenDevice { get; init; } = "";

    /// <summary>The device to listen on: empty while listening is off; else as <see cref="State"/>, or <see cref="Same"/>.</summary>
    public string ListenState { get; init; } = "";

    /// <summary>The device listened on; empty for none.</summary>
    public string ListenName { get; init; } = "";

    /// <summary>True: the sum of the sounds is limited softly near full scale (see <see cref="SoundSetup.SoftLimit"/>).</summary>
    public bool SoftLimit { get; init; }
}
