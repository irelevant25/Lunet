using System.Globalization;
using Microsoft.AspNetCore.SignalR;

namespace DmxBox.Server.Api;

/// <summary>
/// What a UI can ask of the server, at /hub/desk. Every method does its work on the desk or
/// the project and then tells the UIs that have to know; <see cref="IDeskClient"/> lists
/// those messages.
/// </summary>
/// <remarks>
/// <para>
/// A request that cannot be carried out ends in an exception from the desk or the project
/// store. <see cref="UserErrorFilter"/> hands its message to the UI that asked, and writes
/// the line about it in the log.
/// </para>
/// <para>
/// Every change of what the project holds runs inside the undo history, which keeps the
/// project as it was before (see <see cref="UndoHistory"/>).
/// </para>
/// </remarks>
internal sealed partial class DeskHub : Hub<IDeskClient>
{
    private readonly ILogger<DeskHub> _log;   // a refusal in a stream, which UserErrorFilter does not see
    private readonly Desk _desk;
    private readonly ProjectStore _projects;
    private readonly BoxNetwork _boxes;
    private readonly OutputNetwork _outputs;
    private readonly InputNetwork _inputs;
    private readonly LanAccess _lan;
    private readonly UndoHistory _history;
    private readonly Autosave _autosave;
    private readonly MidiControl _midi;
    private readonly OscControl _osc;
    private readonly TimecodeInput _timecode;
    private readonly SoundStore _soundFiles;
    private readonly SoundEngine _sound;
    private readonly Backups _backups;
    private readonly AppUpdate _update;
    private readonly RdmService _rdm;
    private readonly SoundToLight _light;
    private readonly StartOptionsStore _startOptions;
    private readonly ShowRecovery _recovery;
    private readonly LanReachCheck _reach;
    private readonly IProjectFileWindow _fileWindow;
    private readonly FixtureLibrary _lights;
    private readonly LightsUpdate _lightsUpdate;

    /// <summary>SignalR makes a hub for every call and fills in the parts of the server.</summary>
    /// <param name="desk">The desk.</param>
    /// <param name="projects">The projects folder and the open project.</param>
    /// <param name="boxes">The boxes, for their state and what they play.</param>
    /// <param name="outputs">The outputs besides the boxes: Art-Net, sACN and DMX USB interfaces.</param>
    /// <param name="inputs">The inputs: what other consoles send by Art-Net or sACN.</param>
    /// <param name="lan">Whether other devices in the network may use the desk.</param>
    /// <param name="history">Undo and redo for what the project holds.</param>
    /// <param name="autosave">Keeps the work that is not saved yet.</param>
    /// <param name="midi">The MIDI controllers of the PC.</param>
    /// <param name="osc">OSC from other programs.</param>
    /// <param name="timecode">The timecode from outside: where it comes from.</param>
    /// <param name="soundFiles">The sound files.</param>
    /// <param name="sound">The sound of the PC: its device.</param>
    /// <param name="backups">The backups of the PC: their folder and setup.</param>
    /// <param name="update">The updates of Lunet.</param>
    /// <param name="rdm">The lights with RDM on the lines of the boxes.</param>
    /// <param name="light">Sound to light: on or off, and what the sound inputs hear.</param>
    /// <param name="startOptions">What the desk program does as it starts, and after a crash.</param>
    /// <param name="recovery">The show the desk program kept when it stopped in the middle of it.</param>
    /// <param name="reach">Whether phones and tablets can reach this PC, as Windows has it.</param>
    /// <param name="fileWindow">Windows' Open window for a project file, on the PC.</param>
    public DeskHub(
        Desk desk,
        ProjectStore projects,
        BoxNetwork boxes,
        OutputNetwork outputs,
        InputNetwork inputs,
        LanAccess lan,
        UndoHistory history,
        Autosave autosave,
        MidiControl midi,
        OscControl osc,
        TimecodeInput timecode,
        SoundStore soundFiles,
        SoundEngine sound,
        Backups backups,
        AppUpdate update,
        RdmService rdm,
        SoundToLight light,
        StartOptionsStore startOptions,
        ShowRecovery recovery,
        LanReachCheck reach,
        IProjectFileWindow fileWindow,
        FixtureLibrary lights,
        LightsUpdate lightsUpdate,
        ILogger<DeskHub> log)
    {
        _log = log;
        _desk = desk;
        _projects = projects;
        _boxes = boxes;
        _outputs = outputs;
        _inputs = inputs;
        _lan = lan;
        _history = history;
        _autosave = autosave;
        _midi = midi;
        _osc = osc;
        _timecode = timecode;
        _soundFiles = soundFiles;
        _sound = sound;
        _backups = backups;
        _update = update;
        _rdm = rdm;
        _light = light;
        _startOptions = startOptions;
        _recovery = recovery;
        _reach = reach;
        _fileWindow = fileWindow;
        _lights = lights;
        _lightsUpdate = lightsUpdate;
    }

    // True when the UI that calls runs on this PC, not on another device in the network.
    private bool IsLocal => Context.GetHttpContext()?.Connection is { } connection
        && _lan.IsThisPc(connection.LocalIpAddress, connection.RemoteIpAddress);

    /// <summary>
    /// A UI connected. One on this PC joins the group that hears about LAN; the connection of
    /// another device is noted, so that LAN off can cut it.
    /// </summary>
    public override async Task OnConnectedAsync()
    {
        if (IsLocal)
            await Groups.AddToGroupAsync(Context.ConnectionId, LanAccess.PcGroup);
        else
            _lan.Track(Context);

        await base.OnConnectedAsync();
    }

    /// <summary>A UI went away.</summary>
    /// <param name="exception">Why, if it was not a goodbye.</param>
    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        _lan.Untrack(Context.ConnectionId);

        // A page on the PC that pressed the keys of the MIDI controllers hands that to the one used before it.
        _midi.Leave(Context.ConnectionId);

        // What a button of its console held at full for a flash goes back, as the page would have put it.
        foreach (FlashReturn back in _desk.DropFlashes(Context.ConnectionId))
            await PutFlashBackAsync(back);

        // Keys it held for a solo are let go with it: no solo stays on by itself, and the faders of the memories it held go
        // back to where they stood.
        if (_desk.DropSolo(Context.ConnectionId, out (int Memory, int Level)[] restored))
        {
            await Clients.Others.SoloChanged(_desk.Solo);
            foreach ((int memory, int level) in restored)
                await Clients.Others.MemoryLevelChanged(memory, level);
        }

        await base.OnDisconnectedAsync(exception);
    }

    /// <summary>
    /// A key of a channel or a memory is held for a solo, or let go: with SOLO UP only the faders
    /// of the held keys shine, at full; with SOLO DOWN their faders give nothing. Every UI hears
    /// which keys are held. The UI moves the fader of the key as well, to full or to zero, and
    /// back when it is let go.
    /// </summary>
    /// <param name="up">True for SOLO UP, false for SOLO DOWN.</param>
    /// <param name="target">"channel" or "memory".</param>
    /// <param name="number">The channel (1-512) or the memory (1-128).</param>
    /// <param name="held">True while it is held, false when it is let go.</param>
    public Task HoldSolo(bool up, string target, int number, bool held)
    {
        return _desk.HoldSolo(Context.ConnectionId, up, target, number, held)
            ? Clients.All.SoloChanged(_desk.Solo)
            : Task.CompletedTask;
    }

    /// <summary>
    /// A flash button of the console went down on a UI, which now puts what it plays at full: where each of those faders
    /// goes back, for the case that the UI goes away with the finger still down (a tablet out of the Wi-Fi's reach).
    /// </summary>
    /// <param name="button">The button's id.</param>
    /// <param name="back">The faders it holds up: where the flash puts each, and where it stood.</param>
    public void HoldFlash(int button, FlashReturn[] back)
    {
        _desk.HoldFlash(Context.ConnectionId, button, back);
    }

    /// <summary>The flash button came up again; the UI has put its faders back.</summary>
    /// <param name="button">The button's id.</param>
    public void LetFlashGo(int button)
    {
        _desk.LetFlashGo(Context.ConnectionId, button);
    }

    // Puts one fader back that a flash of a UI that went away held up, and the other UIs hear of it. One that another
    // hand moved since stays where that hand put it, and one that is gone (an effect deleted) is passed over.
    private async Task PutFlashBackAsync(FlashReturn back)
    {
        if (!_desk.StillFlashed(back))
            return;

        int level = (int)Math.Round(back.Before);
        switch (back.Kind)
        {
            case FlashReturn.Channel:
                await SetChannel(back.Number, level);
                break;
            case FlashReturn.Memory:
                await SetMemoryLevel(back.Number, level);
                break;
            case FlashReturn.Effect:
                await SetEffectControl(back.Number, "level", back.Before);
                break;
            default:
                await SetSoundControl(back.Number, "level", back.Before);
                break;
        }
    }

    /// <summary>The first call of a UI: everything it needs to draw itself.</summary>
    public HelloAnswer Hello()
    {
        // put back after an update that did not start: the pages that come in its first ten minutes hear it; and what
        // the start could not bring back, with where it lies
        string[] told = [.. new[] { _update.FellBack }.OfType<string>(), .. _projects.StartNotes.All];
        if (told.Length > 0)
            _ = Clients.Caller.Fault(string.Join(" ", told));

        return new HelloAnswer(AppInfo.Version, _desk.GetState(), _boxes.Boxes, _projects.Current, _outputs.Outputs)
        {
            Listen = _sound.ListenNow(),
            SoundToLight = _light.View,
        };
    }

    /// <summary>Moves one channel fader.</summary>
    /// <param name="channel">Channel number, 1-512.</param>
    /// <param name="value">The fader's new level, 0-255.</param>
    /// <returns>
    /// The level the desk holds for it now, which the page takes: its own move, unless another came in between. A
    /// page that went by the messages alone could keep the level of a fade the hand had already ended.
    /// </returns>
    public async Task<int> SetChannel(int channel, int value)
    {
        _desk.SetChannel(channel, value);
        await Clients.Others.ChannelChanged(channel, value);
        return _desk.LevelOf(memory: false, channel);
    }

    /// <summary>Moves the fader of one memory.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="value">The fader's new level, 0-255.</param>
    /// <returns>The level the desk holds for it now, which the page takes (see SetChannel).</returns>
    public async Task<int> SetMemoryLevel(int memory, int value)
    {
        _desk.SetMemoryLevel(memory, value);
        await Clients.Others.MemoryLevelChanged(memory, value);
        return _desk.LevelOf(memory: true, memory);
    }

    /// <summary>Moves the master fader.</summary>
    /// <param name="value">The fader's new level, 0-255.</param>
    /// <returns>The level the desk holds for it now, which the page takes (see SetChannel).</returns>
    public async Task<int> SetMaster(int value)
    {
        _desk.SetMaster(value);
        await Clients.Others.MasterChanged(value);
        return _desk.LevelOf(memory: false, 0, master: true);
    }

    /// <summary>Writes the note under a channel fader. An empty text takes the note away.</summary>
    /// <param name="channel">Channel number, 1-512.</param>
    /// <param name="text">The text as typed: at most 24 characters, not counting spaces at its ends.</param>
    public async Task SetChannelNote(int channel, string text)
    {
        string note;
        using (_history.Change($"the note of channel {Desk.ChannelLabel(channel)}"))
            note = _desk.SetChannelNote(channel, text);

        await Clients.Others.ChannelNoteChanged(channel, note);
        await TellProjectAsync();
    }

    /// <summary>Writes the note under the fader of a memory. An empty text takes the note away.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="text">The text as typed: at most 24 characters, not counting spaces at its ends.</param>
    public async Task SetMemoryNote(int memory, string text)
    {
        string note;
        using (_history.Change($"the note of memory {memory}"))
            note = _desk.SetMemoryNote(memory, text);

        await Clients.Others.MemoryNoteChanged(memory, note);
        await TellProjectAsync();
    }

    /// <summary>
    /// Binds a channel key of the independents to a channel. Switching that channel is the UI's
    /// business: it uses SetChannel.
    /// </summary>
    /// <param name="index">Number of the key, 1-10.</param>
    /// <param name="channel">The channel the key switches from now on, 1-512.</param>
    public async Task SetIndependent(int index, int channel)
    {
        using (_history.Change($"channel key {index} of the independents"))
            _desk.SetIndependent(index, channel);

        await Clients.Others.IndependentChanged(index, channel);
        await TellProjectAsync();
    }

    /// <summary>
    /// Binds a memory key of the independents to a memory. Switching that memory's fader is the
    /// UI's business: it uses SetMemoryLevel.
    /// </summary>
    /// <param name="index">Number of the key, 1-10.</param>
    /// <param name="memory">The memory whose fader the key switches from now on, 1-128.</param>
    public async Task SetMemoryIndependent(int index, int memory)
    {
        using (_history.Change($"memory key {index} of the independents"))
            _desk.SetMemoryIndependent(index, memory);

        await Clients.Others.MemoryIndependentChanged(index, memory);
        await TellProjectAsync();
    }

    /// <summary>Switches blackout. The box link passes it on to the box.</summary>
    /// <param name="on">True for dark.</param>
    public Task SetBlackout(bool on)
    {
        _desk.SetBlackout(on);
        return Clients.All.BlackoutChanged(on);
    }

    /// <summary>Brings all channel faders and memory faders down to 0.</summary>
    public Task Clear()
    {
        _desk.Clear();
        return TellFadersAsync();
    }

    /// <summary>
    /// Puts back what Clear cleared, within <see cref="Desk.PutBackSeconds"/> after it: the faders, the stack where it
    /// stood, the sequences, effects and sounds where they were.
    /// </summary>
    /// <returns>False when it is too late, or it was put back already.</returns>
    public async Task<bool> PutBackCleared()
    {
        if (!_desk.PutBackCleared())
            return false;

        await TellFadersAsync();
        return true;
    }

    /// <summary>Stores what the channel faders show in a memory.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    public Task SaveMemory(int memory)
    {
        using (_history.Change($"storing memory {memory}"))
            _desk.SaveMemory(memory);

        return TellDeskAsync(DeskParts.Memory(memory));
    }

    /// <summary>Sets the channel faders to the look of a memory.</summary>
    /// <param name="memory">Memory number, 1-128. The memory must hold a look.</param>
    public Task LoadMemory(int memory)
    {
        _desk.LoadMemory(memory);
        return TellFadersAsync();
    }

    /// <summary>Copies the look of one memory to another.</summary>
    /// <param name="from">Number of the memory to copy, 1-128. It must hold a look.</param>
    /// <param name="to">Number of the memory that receives the copy, 1-128, another one than <paramref name="from"/>.</param>
    public Task CopyMemory(int from, int to)
    {
        using (_history.Change($"copying memory {from} to {to}"))
            _desk.CopyMemory(from, to);

        return TellDeskAsync(DeskParts.Memory(to));
    }

    /// <summary>Empties a memory.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    public Task DeleteMemory(int memory)
    {
        using (_history.Change($"emptying memory {memory}"))
            _desk.DeleteMemory(memory);

        return TellDeskAsync(DeskParts.Memory(memory));
    }

    /// <summary>
    /// Changes the level of one channel in the look of a memory, as the table of the Memories
    /// view does. An empty memory gets a look with only that channel. Every UI hears of the one level
    /// (<see cref="IDeskClient.MemoryChannelChanged"/>): with the whole desk, each fetched every look again.
    /// </summary>
    /// <param name="memory">Memory number, 1-128. It must not hold a sequence.</param>
    /// <param name="channel">Channel number, 1 to the channels of the project's universes.</param>
    /// <param name="value">The level the look gives the channel, 0-255.</param>
    public async Task SetMemoryChannel(int memory, int channel, int value)
    {
        using (_history.Change($"channel {Desk.ChannelLabel(channel)} of memory {memory}"))
        {
            if (!_desk.SetMemoryChannel(memory, channel, value))
                return;
        }

        await Clients.All.MemoryChannelChanged(memory, channel, value);
        await TellProjectAsync();
    }

    /// <summary>
    /// Gives several channels of the look of a memory one level, as a range chosen in the table of the Memories view
    /// does: one step of the history. Every UI hears of the channels that changed
    /// (<see cref="IDeskClient.MemoryChannelsChanged"/>).
    /// </summary>
    /// <param name="memory">Memory number, 1-128. It must not hold a sequence.</param>
    /// <param name="channels">The channels, each from 1 to the channels of the project's universes.</param>
    /// <param name="value">The level the look gives them, 0-255.</param>
    public async Task SetMemoryChannels(int memory, int[] channels, int value)
    {
        int[] changed;
        using (_history.Change($"{ChannelsName(channels)} of memory {memory}"))
        {
            changed = _desk.SetMemoryChannels(memory, channels, value);
            if (changed.Length == 0)
                return;
        }

        await Clients.All.MemoryChannelsChanged(memory, changed, value);
        await TellProjectAsync();
    }

    // "channel 3 (U1)", "channels 2 to 4 (U1)", "channels 510 (U1) to 3 (U2)": for the history.
    private static string ChannelsName(int[] channels)
    {
        if (channels.Length == 0 || channels.Min() < 1)
            return "channels";
        int first = channels.Min(), last = channels.Max();
        if (first == last)
            return $"channel {Desk.ChannelLabel(first)}";
        bool oneUniverse = (first - 1) / Desk.UniverseSize == (last - 1) / Desk.UniverseSize;
        return oneUniverse
            ? $"channels {(first - 1) % Desk.UniverseSize + 1} to {Desk.ChannelLabel(last)}"
            : $"channels {Desk.ChannelLabel(first)} to {Desk.ChannelLabel(last)}";
    }

    /// <summary>
    /// What every stored memory holds. A UI asks after "Hello", and again after a
    /// <see cref="IDeskClient.DeskChanged"/> that says that any look may be another one.
    /// </summary>
    /// <returns>For each stored memory, by its number: 512 levels, channel 1 first.</returns>
    public Dictionary<int, int[]> GetMemories()
    {
        return _desk.GetMemoryLooks();
    }

    /// <summary>What some memories hold: a UI asks when it heard that only these changed.</summary>
    /// <param name="memories">Their numbers.</param>
    /// <returns>As <see cref="GetMemories"/>, of these alone; one that holds nothing is left out.</returns>
    public Dictionary<int, int[]> GetMemoriesOf(int[] memories)
    {
        return _desk.GetMemoryLooks(memories);
    }

    // True when the UI that calls runs on this PC; otherwise a refusal with the message.
    private void RequireLocal(string message)
    {
        if (!IsLocal)
            throw new DeskException(message);
    }

    // After a change that is more than one fader or one note: every UI gets the whole desk
    // again, also the UI that asked. A changed memory changes the project too. Without what
    // changed, all of the project may be another one (undo, load, import): other universes, other
    // boxes or other outputs too, which follow, and the UIs hear of it if that changes what they play.
    private async Task TellDeskAsync(DeskParts? changed = null)
    {
        if (changed is null)
        {
            _boxes.Refresh();
            _outputs.Refresh();
            _inputs.Refresh();
        }

        await Clients.All.DeskChanged(_desk.GetState(), changed);
        await TellProjectAsync();
    }

    // After Clear, Go to cue and the like, which come in the middle of a show: only faders moved, and
    // what plays. Every UI gets the desk and where the sequences and the stack stand, and asks for nothing.
    private async Task TellFadersAsync()
    {
        await TellDeskAsync(DeskParts.None);
        await TellPlaybackAsync();
    }
}
