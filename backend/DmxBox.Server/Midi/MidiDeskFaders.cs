namespace DmxBox.Server.Midi;

/// <summary>
/// The desk's faders for MIDI and OSC (<see cref="IMidiDesk"/>): read from the desk, and moved on the desk
/// as a page moves them, with the same refusals (the speed of a sequence is part of the project
/// and waits while the stack is live). Every page hears of a move: it is no page's own. The keys of the
/// show too (GO, Back, Pause, Next, Black out, the keys of the faders): the desk presses them itself, so
/// that a controller plays also with no page open on the PC, or one that the browser holds back.
/// </summary>
/// <remarks>Not thread-safe: <see cref="MidiControl"/> holds its lock around it.</remarks>
internal sealed class MidiDeskFaders : IMidiDesk
{
    private readonly Desk _desk;
    private readonly ProjectStore _projects;
    private readonly UndoHistory _history;
    private readonly IDeskClient _pages;
    private readonly ILogger _log;

    // The desk as read last: once for each message and each round of feedback (see Refresh).
    private Snapshot? _snapshot;

    // Where a control last put the speed fader of an effect on the beat, by the effect's number. While that place
    // still stands for the effect's beats the fader stays there, so that an endless encoder (2 a click) gets from
    // one choice of beats to the next instead of falling back to the middle of its choice at every click.
    private readonly Dictionary<int, int> _beatPositions = [];

    /// <summary>Puts the parts together.</summary>
    /// <param name="desk">The desk.</param>
    /// <param name="projects">The open project: a sequence's speed changes it.</param>
    /// <param name="history">Undo and redo: a sequence's speed is a step of it.</param>
    /// <param name="pages">Every page.</param>
    /// <param name="log">Where a page that could not be told is written.</param>
    public MidiDeskFaders(Desk desk, ProjectStore projects, UndoHistory history, IDeskClient pages, ILogger log)
    {
        _desk = desk;
        _projects = projects;
        _history = history;
        _pages = pages;
        _log = log;
    }

    /// <inheritdoc />
    public MidiPages Pages { get; set; } = MidiPages.First;

    /// <inheritdoc />
    public int ChannelCount => _desk.ChannelCount;

    /// <inheritdoc />
    public void Refresh()
    {
        _snapshot = null;
    }

    /// <inheritdoc />
    public DeskFader? ConsoleFader(int control, int part)
    {
        if (Read().Console.Find(control) is not { Control: var found } || part < 1)
            return null;
        if (found.Kind == ConsoleControl.PadKind)
            return part <= 2 ? new DeskFader(FaderKind.Console, control, part) : null;
        if (found.Kind is not (ConsoleControl.SliderKind or ConsoleControl.KnobKind) || part > found.Targets.Length)
            return null;

        ConsoleTarget target = found.Targets[part - 1];
        FaderKind? kind = target.Kind switch
        {
            ConsoleTarget.ChannelKind => FaderKind.Channel,
            ConsoleTarget.MemoryKind => FaderKind.Memory,
            ConsoleTarget.MasterKind => FaderKind.Master,
            ConsoleTarget.RateKind => FaderKind.Rate,
            ConsoleTarget.SequenceKind => FaderKind.Sequence,
            ConsoleTarget.EffectKind => FaderKind.Effect,
            ConsoleTarget.EffectSpeedKind => FaderKind.EffectSpeed,
            ConsoleTarget.EffectSizeKind => FaderKind.EffectSize,
            ConsoleTarget.EffectSpreadKind => FaderKind.EffectSpread,
            ConsoleTarget.SoundKind => FaderKind.Sound,
            ConsoleTarget.SoundVolumeKind => FaderKind.SoundVolume,
            _ => null,   // a group of lights or a light: the page moves it
        };
        return kind is { } desk ? new DeskFader(desk, target.Number) : new DeskFader(FaderKind.Console, control, part);
    }

    /// <inheritdoc />
    public int? PositionOf(DeskFader fader)
    {
        Snapshot now = Read();
        int number = fader.Number;
        switch (fader.Kind)
        {
            case FaderKind.Console:
                return null;   // the page moves it, and knows where it stands (MidiPageFaders)
            case FaderKind.Channel:
                return number >= 1 && number <= now.State.Channels.Length ? now.State.Channels[number - 1] : null;
            case FaderKind.Memory:
                return number >= 1 && number <= now.State.MemoryLevels.Length ? now.State.MemoryLevels[number - 1] : null;
            case FaderKind.Master:
                return now.State.Master;
            case FaderKind.Rate:
                return FaderScale.PositionOf(FaderKind.Rate, now.State.Bpm);
            case FaderKind.Sequence:
                return now.Sequences.TryGetValue(number, out Sequence? sequence) ? FaderScale.PositionOf(FaderKind.Sequence, sequence.Speed) : null;
            case FaderKind.SoundVolume:
                return FaderScale.PositionOf(FaderKind.SoundVolume, now.State.SoundDecibels);
            case FaderKind.Sound:
                // no sound under that number: its fader moves nothing
                return now.Sounds.Contains(number) ? _desk.GetSoundPlayback(number).Level : null;
        }

        if (!now.Effects.Contains(number))
            return null;   // no effect under that number: its fader moves nothing

        EffectPlayback playback = now.Playback(number, _desk);
        return fader.Kind switch
        {
            FaderKind.Effect => playback.Level,
            FaderKind.EffectSpeed => playback.Beats is double beats
                ? BeatPosition(number, beats)
                : FaderScale.PositionOf(FaderKind.EffectSpeed, playback.Speed),
            FaderKind.EffectSize => FaderScale.PositionOf(FaderKind.EffectSize, playback.Size),
            _ => FaderScale.PositionOf(FaderKind.EffectSpread, playback.Spread),
        };
    }

    /// <inheritdoc />
    public FaderMove Move(DeskFader fader, int position)
    {
        int number = fader.Number;
        if (fader.Kind == FaderKind.Console)
            return new FaderMove(null, "The page moves the faders of the console.");

        double value = FaderScale.ValueAt(fader.Kind, position);
        try
        {
            switch (fader.Kind)
            {
                case FaderKind.Channel:
                    _desk.SetChannel(number, position);
                    Tell(_pages.ChannelChanged(number, position));
                    break;
                case FaderKind.Memory:
                    _desk.SetMemoryLevel(number, position);
                    Tell(_pages.MemoryLevelChanged(number, position));
                    break;
                case FaderKind.Master:
                    _desk.SetMaster(position);
                    Tell(_pages.MasterChanged(position));
                    break;
                case FaderKind.Rate:
                    bool on = Read().State.RateOn;
                    _desk.SetRate(on, value);
                    Tell(_pages.RateChanged(on, value));
                    break;
                case FaderKind.Sequence:
                    double kept;
                    using (_history.Change($"the speed of the sequence in memory {number}", $"speed {number}"))
                        kept = _desk.SetSequenceSpeed(number, value);
                    Tell(_pages.SequenceSpeedChanged(number, kept));
                    TellProject();
                    break;
                case FaderKind.Sound:
                    if (!Read().Sounds.Contains(number))
                        throw new DeskException($"There is no sound {number}.");
                    Tell(_pages.SoundPlaybackChanged(_desk.SetSoundControl(number, "level", value)));
                    break;
                case FaderKind.SoundVolume:
                    _desk.SetSoundVolume(value);
                    (double decibels, bool mute) = _desk.SoundMaster;
                    Tell(_pages.SoundMasterChanged(decibels, mute));
                    break;
                case FaderKind.EffectSpeed when OnTheBeat(number):
                {
                    // an effect on the beat: the fader goes through its beats, as on the page
                    int place = Math.Clamp(position, 0, FaderScale.Top);
                    _beatPositions[number] = place;
                    double beats = FaderScale.BeatsAt(place);
                    if (beats != Read().Playback(number, _desk).Beats)
                        Tell(_pages.EffectPlaybackChanged(_desk.SetEffectControl(number, "beats", beats)));
                    break;
                }
                default:
                    string control = fader.Kind switch
                    {
                        FaderKind.Effect => "level",
                        FaderKind.EffectSpeed => "speed",
                        FaderKind.EffectSize => "size",
                        _ => "spread",
                    };
                    Tell(_pages.EffectPlaybackChanged(_desk.SetEffectControl(number, control, value)));
                    break;
            }
        }
        catch (DeskException e)
        {
            return new FaderMove(null, e.Message);
        }

        _snapshot = null;   // read again: the move changed it
        return new FaderMove(PositionOf(fader) ?? position, null);
    }

    /// <inheritdoc />
    public string? PressKey(string key, DeskFader? fader)
    {
        try
        {
            switch (key)
            {
                case "stack.play":
                    RequireLive();
                    if (_desk.StackLearning)
                    {
                        // While Learn is on, the cue GO goes to takes the moment of the sound that plays: a step of the
                        // history, and the stack changes for every page, as when a page presses GO.
                        using (_history.Change("the moment GO learned"))
                            _desk.StackPlay();
                        Tell(_pages.StackChanged(_desk.GetStack()));
                        TellProject();
                    }
                    else
                    {
                        _desk.StackPlay();
                    }

                    Tell(_pages.PlaybackChanged(_desk.GetPlayback()));
                    break;
                case "stack.previous":
                    RequireLive();
                    _desk.StackPrevious();
                    Tell(_pages.PlaybackChanged(_desk.GetPlayback()));
                    break;
                case "stack.pause":
                    RequireLive();
                    _desk.StackPause();
                    Tell(_pages.PlaybackChanged(_desk.GetPlayback()));
                    break;
                case "stack.next":
                    RequireLive();
                    _desk.StackNext();
                    Tell(_pages.PlaybackChanged(_desk.GetPlayback()));
                    break;
                case "master.blackout":
                    bool on = !_desk.GetState().Blackout;
                    _desk.SetBlackout(on);
                    Tell(_pages.BlackoutChanged(on));
                    break;
                default:
                    PressFaderKey(fader ?? throw new DeskException($"The desk presses no key \"{key}\" itself."));
                    break;
            }
        }
        catch (DeskException e)
        {
            return e.Message;
        }
        finally
        {
            _snapshot = null;   // read again: the key changed the desk
        }

        return null;
    }

    // The key of a fader, as the page presses it while no solo and no record key wants it: the fader of a channel or a
    // memory to full, or back to zero from full (its own level counts, not what a memory gives the channel); an effect
    // or a sound starts or stops in its fade times.
    private void PressFaderKey(DeskFader fader)
    {
        int number = fader.Number;
        switch (fader.Kind)
        {
            case FaderKind.Channel:
            {
                int level = _desk.LevelOf(memory: false, number) == Desk.MaxLevel ? 0 : Desk.MaxLevel;
                _desk.SetChannel(number, level);
                Tell(_pages.ChannelChanged(number, level));
                break;
            }

            case FaderKind.Memory:
            {
                int level = _desk.LevelOf(memory: true, number) == Desk.MaxLevel ? 0 : Desk.MaxLevel;
                _desk.SetMemoryLevel(number, level);
                Tell(_pages.MemoryLevelChanged(number, level));
                break;
            }

            case FaderKind.Effect:
                if (!Read().Effects.Contains(number))
                    throw new DeskException($"There is no effect {number}.");
                Tell(_pages.EffectPlaybackChanged(_desk.SetEffectControl(number, "toggle", 0)));
                break;
            case FaderKind.Sound:
                if (!Read().Sounds.Contains(number))
                    throw new DeskException($"There is no sound {number}.");
                Tell(_pages.SoundPlaybackChanged(_desk.SetSoundControl(number, "toggle", 0)));
                break;
            default:
                throw new DeskException("Only the key of a channel, a memory, an effect or a sound works its fader.");
        }
    }

    private void RequireLive()
    {
        if (!_desk.GetPlayback().Stack.Live)
            throw new DeskException("The stack is not live. Press Stack first.");
    }

    // The project and undo changed with a sequence's speed: the pages hear of it as after a page's change.
    private void TellProject()
    {
        if (_projects.TakeChange() is { } project)
            Tell(_pages.ProjectChanged(project));
        if (_history.TakeChange() is { } history)
            Tell(_pages.HistoryChanged(history));
    }

    // An effect on the beat of the tempo: its live speed fader goes through its beats, not BPM.
    private bool OnTheBeat(int number)
    {
        Snapshot now = Read();
        return now.Effects.Contains(number) && now.Playback(number, _desk).Beats is not null;
    }

    // The speed fader of an effect on the beat: where a control left it while that still stands for its beats,
    // else the middle of the place of its beats.
    private int BeatPosition(int number, double beats)
    {
        return _beatPositions.TryGetValue(number, out int kept) && FaderScale.BeatsAt(kept) == beats
            ? kept
            : FaderScale.PositionOfBeats(beats);
    }

    // The pages are told on their own time; a page that cannot be reached is written down.
    private void Tell(Task telling)
    {
        telling.ContinueWith(
            done => _log.LogWarning(done.Exception?.GetBaseException(), "A page could not hear of a fader a MIDI controller moved."),
            CancellationToken.None,
            TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously,
            TaskScheduler.Default);
    }

    private Snapshot Read()
    {
        return _snapshot ??= new Snapshot(
            _desk.GetState(),
            _desk.GetSequences(),
            [.. _desk.GetEffects().Select(effect => effect.Number)],
            [.. _desk.GetSounds().Select(sound => sound.Number)],
            _desk.ConsolePlan);
    }

    // The desk as read once: the playbacks of the effects are asked for when needed.
    private sealed class Snapshot(DeskState state, Dictionary<int, Sequence> sequences, HashSet<int> effects, HashSet<int> sounds, ConsolePlan console)
    {
        private readonly Dictionary<int, EffectPlayback> _playbacks = [];

        public DeskState State => state;

        public ConsolePlan Console => console;

        public Dictionary<int, Sequence> Sequences => sequences;

        public HashSet<int> Effects => effects;

        public HashSet<int> Sounds => sounds;

        public EffectPlayback Playback(int number, Desk desk)
        {
            if (!_playbacks.TryGetValue(number, out EffectPlayback? playback))
            {
                playback = desk.GetEffectPlayback(number);
                _playbacks[number] = playback;
            }

            return playback;
        }
    }
}
