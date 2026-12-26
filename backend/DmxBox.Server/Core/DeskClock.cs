namespace DmxBox.Server.Core;

/// <summary>
/// Makes time pass on the desk: about 30 times a second it lets the desk move what moves by
/// itself (the faders the stack is moving, the sequences), and tells the UIs what changed.
/// </summary>
/// <remarks>
/// The box link needs no word from here: it sends whenever the desk says that its output has
/// changed, and <see cref="Desk.Tick"/> says so while something moves.
/// </remarks>
internal sealed class DeskClock : BackgroundService
{
    private static readonly TimeSpan Round = TimeSpan.FromMilliseconds(33);

    // Every this many rounds the playback goes whole, with every effect and sound: a page that missed a change has it then.
    private const int WholeEvery = 30;

    private readonly Desk _desk;
    private readonly IDeskClient _everyUi;
    private readonly ILogger<DeskClock> _log;
    private readonly FineTimer _fine;
    private bool _wasMoving;

    // The playback sent last, whole, and how many went since the clock started: see Lighter.
    private Playback? _sent;
    private long _sentCount;

    // What the presets held when the pages last heard of it (Desk.GivenPresetsVersion).
    private long _presetsSent;
    private long _copiesSent;

    // When the last round was gone through, on Environment.TickCount64: /api/alive asks whether time passes.
    private long _lastRound = Environment.TickCount64;

    /// <summary>Puts the clock together; the host starts it.</summary>
    /// <param name="desk">The desk.</param>
    /// <param name="everyUi">Reaches every UI that is connected.</param>
    /// <param name="log">Gets a line when a round fails.</param>
    /// <param name="fine">Windows' 1 ms timer, asked for while something moves; a test puts in its own.</param>
    public DeskClock(Desk desk, IDeskClient everyUi, ILogger<DeskClock> log, FineTimer? fine = null)
    {
        _desk = desk;
        _everyUi = everyUi;
        _log = log;
        _fine = fine ?? new FineTimer();
    }

    /// <summary>
    /// True while time passes on the desk: a round was gone through within the last two seconds. A desk
    /// program whose clock stopped does not answer /api/alive, and its guard restarts it.
    /// </summary>
    public bool Ticking => Environment.TickCount64 - Volatile.Read(ref _lastRound) < 2000;

    /// <summary>
    /// One round: the faders the stack moved go out to the UIs, and, while something moves and
    /// once more when it has stopped, the playback state. The tests call this by hand.
    /// </summary>
    public async Task StepAsync()
    {
        // The channel faders the stack moved go in one message: a cue of a group of lights moves a fader for each of
        // their channels, and each went to every page on its own, about 30 times a second.
        IReadOnlyList<FaderMoved> news = _desk.Tick();
        FaderMoved[] channels = [.. news.Where(IsChannel)];
        if (channels.Length > 1)
            await _everyUi.ChannelsChanged([.. channels.Select(moved => moved.Number)], [.. channels.Select(moved => moved.Level)]);

        foreach (FaderMoved moved in channels.Length > 1 ? news.Where(moved => !IsChannel(moved)) : news)
        {
            await (moved.Sound
                ? _everyUi.SoundPlaybackChanged(_desk.GetSoundPlayback(moved.Number))
                : moved.Effect
                ? _everyUi.EffectPlaybackChanged(_desk.GetEffectPlayback(moved.Number))
                : moved.Memory
                    ? _everyUi.MemoryLevelChanged(moved.Number, moved.Level)
                    : _everyUi.ChannelChanged(moved.Number, moved.Level));
        }

        // On every round while something moves, about 30 times a second: the faders that sequences move
        // go as smoothly on the pages as those the stack moves (on every third round they went in steps of
        // a tenth of a second), and the Stage view shows a fast chase or effect as it runs.
        bool moving = _desk.Animating;
        if (moving || _wasMoving)
            await _everyUi.PlaybackChanged(Lighter(_desk.GetPlayback()));

        // the lights each preset of a color or a position holds, when that changed: a press, a hand, Release, Clear
        long holds = _desk.GivenPresetsVersion;
        if (holds != _presetsSent)
        {
            _presetsSent = holds;
            await _everyUi.GivenPresetsChanged(_desk.GivenPresets);
        }

        // the copies of effects given live: one that Stop faded out ends in the desk's own time, and its button goes dark
        long ends = _desk.LiveEffectsVersion;
        if (ends != _copiesSent)
        {
            _copiesSent = ends;
            await _everyUi.LiveEffectsChanged(_desk.LiveEffects);
        }

        // while something moves, the rounds come on time (Windows' 1 ms timer); when all stands still, the usual one
        _fine.Set(moving);

        _wasMoving = moving;
        Volatile.Write(ref _lastRound, Environment.TickCount64);
    }

    private static bool IsChannel(FaderMoved moved) => !moved.Memory && !moved.Effect && !moved.Sound;

    // The playback for the UIs: on all rounds but every 30th, with only the effects and the sounds whose playbacks
    // changed since the round before (Playback.Partial). A running effect changes on every round, one that stands does
    // not; a UI keeps what it has of those.
    private Playback Lighter(Playback playback)
    {
        Playback? before = _sent;
        _sent = playback;
        if (before is null || ++_sentCount % WholeEvery == 0)
            return playback;

        var effects = before.Effects.ToHashSet();
        var sounds = before.Sounds.ToHashSet();
        return playback with
        {
            Effects = [.. playback.Effects.Where(effect => !effects.Contains(effect))],
            Sounds = [.. playback.Sounds.Where(sound => !sounds.Contains(sound))],
            // the attributes memories hold, only when they changed: a UI keeps what it has
            Attributes = playback.Attributes is { } held && held.SameAs(before.Attributes) ? null : playback.Attributes,
            Partial = true,
        };
    }

    /// <inheritdoc/>
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Round);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                try
                {
                    await StepAsync();
                }
                catch (Exception e) when (e is not OperationCanceledException)
                {
                    // One failed round must not stop time on the desk for good.
                    _log.LogError(e, "A round of the desk clock failed.");
                }
            }
        }
        catch (OperationCanceledException)
        {
            // The server is shutting down.
        }
        finally
        {
            _fine.Set(false);
        }
    }

    /// <inheritdoc/>
    public override void Dispose()
    {
        _fine.Dispose();
        base.Dispose();
    }
}
