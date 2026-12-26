namespace DmxBox.Server.Core;

// The looks of the memories: stored, loaded, copied, emptied, and one level of one changed.
internal partial class Desk
{
    /// <summary>
    /// Stores a copy of what the channel faders show in a memory, replacing what the memory
    /// held, a sequence too. Faders that are all down make a dark look; the memory still
    /// counts as stored.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <exception cref="DeskException">The stack is live.</exception>
    public void SaveMemory(int memory)
    {
        RequireMemory(memory);

        lock (_lock)
        {
            RequireUnlocked();
            _memories[memory - 1] = Copy(_channels);
            _sequences[memory - 1] = null;
            CountLookChange();
        }
    }

    /// <summary>
    /// Stores the look on stage now in a memory, as a button of the console made "from the stage" plays it again: the
    /// light the channel faders, the memories, the stack and the sequences give (highest wins), and every light's
    /// attributes as they stand (the latest takes them, presets of the console too), before the master and Black out;
    /// without what effects give, which a look cannot hold, and without SOLO. Replaces what the memory held.
    /// </summary>
    /// <param name="memory">Memory number, 1-512.</param>
    /// <exception cref="DeskException">The stack is live.</exception>
    public void StoreLookOnStage(int memory)
    {
        RequireMemory(memory);

        lock (_lock)
        {
            RequireUnlocked();
            double now = Now;
            HashSet<Fader> none = [];
            byte[] look = FadersOutput(now, none);
            if (_roles.AttributeParts.Length > 0)
                PutAttributes(look, now, none);
            GlideCues(look, now);
            _memories[memory - 1] = Widened(look);
            _sequences[memory - 1] = null;
            CountLookChange();
        }
    }

    /// <summary>
    /// Update (the review's V9): the channel faders the hand put above zero go into the look of the memory of the cue
    /// that is on (the latest cue on that plays a memory's look), and back to zero, so that the stage stays as it is and
    /// the memory has it from now on; the memory takes its parts of the lights again (latest takes precedence). Faders
    /// that a cue or a preset of the console moved stay theirs. Also while the stack is live, which is what it is for: a
    /// run-through. Undo brings the memory and the faders back, also while it is live.
    /// </summary>
    /// <returns>The memory, and the faders it took: each channel, from 1, with its level.</returns>
    /// <exception cref="DeskException">The stack is not live, no cue that plays a look is on, or the hand put no channel fader up.</exception>
    public (int Memory, IReadOnlyDictionary<int, byte> Taken) UpdateCueMemory()
    {
        lock (_lock)
        {
            if (!_live)
                throw new DeskException("Update needs a cue that is on: take the stack live first.");

            StackEntry? cue = _on.Select(id => _stack.Find(entry => entry.Id == id))
                .LastOrDefault(entry => entry is { Step.IsMemory: true } && _sequences[entry.Step.Number - 1] is null);
            if (cue is null)
                throw new DeskException("No cue that plays a memory's look is on: Update has nothing to store into.");

            int memory = cue.Step.Number;
            byte[] look = Copy(StoredLook(memory));
            var taken = new Dictionary<int, byte>();
            for (int channel = 0; channel < Channels && channel < look.Length; channel++)
            {
                if (_channels[channel] == 0 || _movedByShow[channel])
                    continue;

                look[channel] = _channels[channel];
                taken[channel + 1] = _channels[channel];
                _channels[channel] = 0;
            }

            if (taken.Count == 0)
                throw new DeskException($"No channel fader was put up by hand: memory {memory} stays as it is.");

            _memories[memory - 1] = look;
            _memoryClaims[memory - 1] = ++_claims;   // the memory gives its parts of the lights again
            CountLookChange();
            _outputChanges++;
            return (memory, taken);
        }
    }

    /// <summary>
    /// Sets the channel faders to the look stored in a memory. That is the first half of
    /// editing a memory, so it is refused while the stack is live, like the storing.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <exception cref="DeskException">The memory is empty or holds a sequence, or the stack is live.</exception>
    public void LoadMemory(int memory)
    {
        RequireMemory(memory);

        lock (_lock)
        {
            RequireUnlocked();
            if (_sequences[memory - 1] is not null)
                throw new DeskException($"Memory {memory} holds a sequence. Change it on the Sequences page.");

            StoredLook(memory).CopyTo(_channels, 0);
            long claim = ++_claims;
            Array.Fill(_channelClaims, claim);
            _outputChanges++;
        }
    }

    /// <summary>
    /// Stores a copy of what one memory holds, a look or a sequence, in another memory,
    /// replacing what that one held.
    /// </summary>
    /// <param name="from">Number of the memory to copy, 1-128.</param>
    /// <param name="to">Number of the memory that receives the copy, 1-128.</param>
    /// <exception cref="DeskException">
    /// The memory to copy is empty, both numbers are the same, or the stack is live.
    /// </exception>
    public void CopyMemory(int from, int to)
    {
        RequireMemory(from);
        RequireMemory(to);
        if (from == to)
            throw new DeskException($"Memory {from} cannot be copied onto itself.");

        lock (_lock)
        {
            RequireUnlocked();
            if (_sequences[from - 1] is { } sequence)
            {
                _memories[to - 1] = null;
                StoreSequence(to, sequence with { Steps = Copy(sequence.Steps) });
            }
            else
            {
                _memories[to - 1] = Copy(StoredLook(from));
                _sequences[to - 1] = null;
            }

            CountLookChange();
        }
    }

    /// <summary>Empties a memory. Its fader stays where it is. An empty memory simply stays empty.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <exception cref="DeskException">The stack is live.</exception>
    public void DeleteMemory(int memory)
    {
        RequireMemory(memory);

        lock (_lock)
        {
            RequireUnlocked();
            if (_memories[memory - 1] is null && _sequences[memory - 1] is null)
                return;

            _memories[memory - 1] = null;
            _sequences[memory - 1] = null;
            CountLookChange();
        }
    }

    /// <summary>
    /// Changes the level one channel has in the look of a memory, as the table of the Memories
    /// view does. An empty memory gets a look of its own with only that channel (a level of 0
    /// leaves it empty); a memory that holds a sequence is refused.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="channel">Channel number, 1 to <see cref="ChannelCount"/>.</param>
    /// <param name="level">The level the look gives the channel, 0-255.</param>
    /// <returns>True when the memory changed.</returns>
    /// <exception cref="DeskException">The memory holds a sequence, or the stack is live.</exception>
    public bool SetMemoryChannel(int memory, int channel, int level)
    {
        RequireMemory(memory);
        RequireChannel(channel);
        RequireLevel(level);

        lock (_lock)
        {
            RequireUnlocked();
            if (_sequences[memory - 1] is not null)
                throw new DeskException($"Memory {memory} holds a sequence. Change it on the Sequences page.");

            byte[]? look = _memories[memory - 1];
            if (look is null ? level == 0 : look[channel - 1] == level)
                return false; // the level it has already: the project must not count as unsaved

            look ??= _memories[memory - 1] = new byte[MaxChannels];
            look[channel - 1] = (byte)level;
            CountLookChange();
            return true;
        }
    }

    /// <summary>
    /// Gives several channels of the look of a memory one level, as a range chosen in the table of the Memories
    /// view does: one change of the project. An empty memory gets a look with those channels (0 leaves it empty).
    /// </summary>
    /// <returns>The channels whose level changed, in order; none when each had that level already.</returns>
    public int[] SetMemoryChannels(int memory, IReadOnlyCollection<int> channels, int level)
    {
        RequireMemory(memory);
        RequireLevel(level);
        if (channels.Count == 0)
            throw new DeskException("Choose at least one channel.");
        foreach (int channel in channels)
            RequireChannel(channel);

        lock (_lock)
        {
            RequireUnlocked();
            if (_sequences[memory - 1] is not null)
                throw new DeskException($"Memory {memory} holds a sequence. Change it on the Sequences page.");

            byte[]? look = _memories[memory - 1];
            int[] changed = channels
                .Distinct()
                .Order()
                .Where(channel => look is null ? level != 0 : look[channel - 1] != level)
                .ToArray();
            if (changed.Length == 0)
                return changed; // the level each has already: the project must not count as unsaved

            look ??= _memories[memory - 1] = new byte[MaxChannels];
            foreach (int channel in changed)
                look[channel - 1] = (byte)level;
            CountLookChange();
            return changed;
        }
    }

    // Call with the lock held.
    private byte[] StoredLook(int memory)
    {
        return _memories[memory - 1] ?? throw new DeskException($"Memory {memory} is empty.");
    }

    // Call with the lock held, after a stored look changed. A stored look is part of the
    // output while its memory's fader is up, so the output counts as changed too.
    private void CountLookChange()
    {
        _projectChanges++;
        _outputChanges++;
    }
}
