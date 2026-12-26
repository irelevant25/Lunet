namespace DmxBox.Server.Core;

// The desk's faders and keys: channels, memories, the master, blackout, the notes under the faders, the
// independents and Clear.
internal partial class Desk
{
    /// <summary>
    /// Moves one channel fader by hand. If the stack was moving that fader, the hand wins: the
    /// stack leaves it alone from here on.
    /// </summary>
    /// <param name="channel">Channel number, 1 to <see cref="ChannelCount"/>.</param>
    /// <param name="level">The fader's new level, 0-255.</param>
    public void SetChannel(int channel, int level)
    {
        RequireChannel(channel);
        RequireLevel(level);

        lock (_lock)
        {
            _moves.Remove(new Fader(Memory: false, channel));
            LeaveCrossfade(new Fader(Memory: false, channel));
            LeaveFade(channel - 1);
            LetGoOfPresets(channel - 1, level);
            _channels[channel - 1] = (byte)level;
            _movedByShow[channel - 1] = false;
            ClaimChannel(channel);
            _outputChanges++;
        }
    }

    /// <summary>
    /// Moves the fader of one memory by hand. An empty memory has a fader too; it just adds
    /// nothing. A sequence starts when its fader leaves zero. If the stack was moving the
    /// fader, the hand wins.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="level">The fader's new level, 0-255.</param>
    public void SetMemoryLevel(int memory, int level)
    {
        RequireMemory(memory);
        RequireLevel(level);

        lock (_lock)
        {
            _moves.Remove(new Fader(Memory: true, memory));
            LeaveCrossfade(new Fader(Memory: true, memory));
            _pointingLetGo.Remove(memory - 1);
            MoveMemoryFader(memory, (byte)level);
            _outputChanges++;
        }
    }

    // The channel faders that a cue of the stack or a preset of the console moved last, and not the hand: Update leaves
    // them where they are (channel 1 at 0).
    private readonly bool[] _movedByShow = new bool[MaxChannels];

    /// <summary>The level of one fader as the desk holds it now: a channel, a memory, or the master.</summary>
    /// <param name="memory">True for a memory, false for a channel.</param>
    /// <param name="number">The channel or the memory; any for the master.</param>
    /// <param name="master">True for the master.</param>
    public int LevelOf(bool memory, int number, bool master = false)
    {
        lock (_lock)
        {
            return master ? _master
                : memory ? _memoryLevels[number - 1]
                : _channels[number - 1];
        }
    }

    /// <summary>Moves the master fader, which scales the channels that give light (not the attributes of the lights).</summary>
    /// <param name="level">The fader's new level, 0-255. The desk starts with 255.</param>
    public void SetMaster(int level)
    {
        RequireLevel(level);

        lock (_lock)
        {
            _master = (byte)level;
            _outputChanges++;
        }
    }

    /// <summary>
    /// Switches blackout on or off, over <see cref="BlackoutFade"/> seconds each way (at once with 0): the end of a
    /// play wants the light to fade out, not to snap. The faders and the memories stay as they are.
    /// </summary>
    /// <param name="on">True for dark.</param>
    public void SetBlackout(bool on)
    {
        lock (_lock)
        {
            if (_blackout == on)
                return;

            TurnBlackout(on);
        }
    }

    /// <summary>Switches blackout over: on when it was off, off when it was on. The blackout button of a box does this.</summary>
    /// <returns>True when blackout is on now.</returns>
    public bool ToggleBlackout()
    {
        lock (_lock)
        {
            TurnBlackout(!_blackout);
            return _blackout;
        }
    }

    /// <summary>How long Black out takes to go dark and to come back, in seconds; 0 for at once (the PC's start options).</summary>
    public double BlackoutFade
    {
        get
        {
            lock (_lock)
                return _blackoutFade;
        }

        set
        {
            lock (_lock)
                _blackoutFade = Math.Clamp(value, 0, 60);
        }
    }

    /// <summary>
    /// The channels held at a level of their own whatever the faders, Black out, Clear, the stack or a load do (the house
    /// lights, a work light): channel 1 at 0, as the PC keeps them (its start options). Set last of all on the output.
    /// </summary>
    /// <param name="parked">Each parked channel and its level.</param>
    public void SetParked(IReadOnlyDictionary<int, byte> parked)
    {
        lock (_lock)
        {
            _parked = parked.Where(pair => pair.Key >= 0 && pair.Key < MaxChannels).ToDictionary(pair => pair.Key, pair => pair.Value);
            _outputChanges++;
        }
    }

    // Call with the lock held. Black out on or off, from where its fade stands now.
    private void TurnBlackout(bool on)
    {
        double now = Now;
        _blackoutFrom = BlackoutFactor(now);
        _blackoutAt = now;
        _blackout = on;
        _outputChanges++;
    }

    // Call with the lock held. How much of the light Black out lets through now: 1 off, 0 on, between while it fades,
    // at one pace: a whole way takes the fade's time, a turn on its way the share left.
    private double BlackoutFactor(double now)
    {
        double target = _blackout ? 0 : 1;
        if (_blackoutFade <= 0)
            return target;

        double moved = (now - _blackoutAt) / _blackoutFade;
        return target > _blackoutFrom ? Math.Min(target, _blackoutFrom + moved) : Math.Max(target, _blackoutFrom - moved);
    }

    // Call with the lock held. True while Black out fades, one way or the other.
    private bool BlackoutFading(double now)
    {
        return BlackoutFactor(now) != (_blackout ? 0 : 1);
    }

    /// <summary>
    /// Writes the note under a channel fader. Notes are like tape labels: they stay whatever
    /// else happens on the desk, also through Clear and the memory functions.
    /// </summary>
    /// <param name="channel">Channel number, 1 to <see cref="ChannelCount"/>.</param>
    /// <param name="text">The text as typed. An empty one takes the note away.</param>
    /// <returns>The note as it is stored: the text without the spaces at its ends.</returns>
    /// <exception cref="DeskException">
    /// The text is too long for a note or has a control character in it, or the stack is live.
    /// </exception>
    public string SetChannelNote(int channel, string? text)
    {
        RequireChannel(channel);
        string note = Note.Clean(text);

        lock (_lock)
        {
            RequireUnlocked();
            StoreNote(_channelNotes, channel - 1, note);
        }

        return note;
    }

    /// <summary>
    /// Writes the name of a memory, the note under its fader: one line (<see cref="Note.OneLine"/>). It belongs to the
    /// fader, not to the look: deleting or copying the memory leaves it.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="text">The text as typed. An empty one takes the name away.</param>
    /// <returns>The name as it is stored: the text in one line, without the spaces at its ends.</returns>
    /// <exception cref="DeskException">
    /// The text is too long for a note or has a control character in it, or the stack is live.
    /// </exception>
    public string SetMemoryNote(int memory, string? text)
    {
        RequireMemory(memory);
        string note = Note.OneLine(text);

        lock (_lock)
        {
            RequireUnlocked();
            StoreNote(_memoryNotes, memory - 1, note);
        }

        return note;
    }

    /// <summary>Binds a channel key of the independents to a channel.</summary>
    /// <param name="independent">Number of the key, 1-10.</param>
    /// <param name="channel">The channel the key switches from now on, 1 to <see cref="ChannelCount"/>.</param>
    /// <exception cref="DeskException">The stack is live.</exception>
    public void SetIndependent(int independent, int channel)
    {
        RequireRange("independent", independent, 1, ChannelIndependentCount);
        RequireChannel(channel);

        lock (_lock)
        {
            Bind(_independents, independent, channel);
        }
    }

    /// <summary>Binds a memory key of the independents to a memory.</summary>
    /// <param name="independent">Number of the key, 1-10.</param>
    /// <param name="memory">The memory whose fader the key switches from now on, 1-128.</param>
    /// <exception cref="DeskException">The stack is live.</exception>
    public void SetMemoryIndependent(int independent, int memory)
    {
        RequireRange("memory independent", independent, 1, MemoryIndependentCount);
        RequireMemory(memory);

        lock (_lock)
        {
            Bind(_memoryIndependents, independent, memory);
        }
    }

    /// <summary>
    /// Brings every channel fader and every memory fader down to 0, and takes the stack off its
    /// step: no step is on, and Play starts with the first one. A stack that is live stays
    /// live. The stored looks and sequences, the steps of the stack, the notes, the bindings of
    /// the independent keys, the master and blackout stay. What it cleared is kept for
    /// <see cref="PutBackSeconds"/>: <see cref="PutBackCleared"/> puts it back.
    /// </summary>
    public void Clear()
    {
        ShowState? before = TakeShowState();
        lock (_lock)
        {
            // a second Clear within the time (a double press) clears nothing: what the first one cleared is kept
            if (AnythingToClear() || _beforeClear is null || Now - _clearedAt > PutBackSeconds)
                _beforeClear = before;
            _clearedAt = Now;
            ZeroFaders();
            StopStack();
            _outputChanges++;
        }
    }

    /// <summary>How long after Clear <see cref="PutBackCleared"/> still puts it back, in seconds.</summary>
    public const double PutBackSeconds = 10;

    // What Clear cleared, as the way back after a crash keeps a show, and when; null once put back or too old, and with
    // another project, whose lights and memories it is not from.
    private ShowState? _beforeClear;
    private double _clearedAt;

    // Call with the lock held. True while a fader is up, a cue is on, or something plays that Clear would end.
    private bool AnythingToClear()
    {
        return _currentId is not null
            || _on.Count > 0
            || _channels.AsSpan(0, Channels).ContainsAnyExcept((byte)0)
            || _memoryLevels.AsSpan().ContainsAnyExcept((byte)0)
            || _runs.Any(run => run.Running || run.Level > 0 || run.Moving)
            || _soundRuns.Any(run => run.Voice || run.Level > 0 || run.Moving)
            || _liveRuns.Count > 0
            || _gifts.Count > 0;
    }

    /// <summary>
    /// Puts back what Clear cleared, within <see cref="PutBackSeconds"/> after it: every fader, the stack where it stood
    /// with its fades and waits, the sequences and effects where they were in their cycles, the sounds where they
    /// played (coming in over half a second). One wrong press in a show had no way back: Undo keeps what is stored,
    /// not the faders. What Clear leaves alone stays as it is now: the master, Black out, the volume and MUTE, RATE and
    /// the tempo, PULSE, Learn of the stack, and the clocks and beat buttons of the console; a stack switched off since
    /// stays off.
    /// </summary>
    /// <returns>False when there is nothing to put back: too late, or put back already.</returns>
    public bool PutBackCleared()
    {
        ShowState state;
        lock (_lock)
        {
            if (_beforeClear is not { } kept || Now - _clearedAt > PutBackSeconds)
            {
                _beforeClear = null;
                return false;
            }

            state = kept;
            _beforeClear = null;
        }

        RestoreShowState(state, soundFade: 0.5, onlyCleared: true);
        return true;
    }

    // Call with the lock held. Writing the text that is there already is no change: the
    // project must not count as unsaved because of it.
    private void StoreNote(string[] notes, int index, string note)
    {
        if (notes[index] == note)
            return;

        notes[index] = note;
        _projectChanges++;
    }

    // Call with the lock held. Every channel fader, memory fader and effect fader goes to 0, so
    // every effect stops. The UIs are sent the whole desk after this, so the fader moves of the
    // stack they have not heard of yet are no news any more.
    private void ZeroFaders()
    {
        Array.Clear(_channels);
        Array.Clear(_movedByShow);
        Array.Clear(_memoryLevels);
        EndSequenceHolds();
        _fades.Clear();
        ForgetGifts();
        StopEffects();
        StopSounds();
        ForgetMoved();
        _crossfade = null;
    }

    // Call with the lock held, where every memory fader goes to zero at once rather than one by one through
    // MoveMemoryFader: the sequences stop, and with them Learn and Pause, as when a fader is taken down. Left on, a
    // Learn sent the playback 30 times a second after Clear, and refused GO for that sequence once the stack was live.
    // What a memory let go of on its way down is over with it too.
    private void EndSequenceHolds()
    {
        _pointingLetGo.Clear();
        _sequenceLearn = null;
        Array.Clear(_sequencePauses);
    }
}
