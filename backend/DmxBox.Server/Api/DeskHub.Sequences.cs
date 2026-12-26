using System.Globalization;
using Microsoft.AspNetCore.SignalR;

namespace DmxBox.Server.Api;

// The hub's part for sequences: their steps, their speed and the rate.
internal partial class DeskHub
{
    /// <summary>The sequences, for each memory that holds one, by its number.</summary>
    public Dictionary<int, Sequence> GetSequences()
    {
        return _desk.GetSequences();
    }

    /// <summary>Stores a sequence in a memory that is empty or holds a sequence already.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="sequence">
    /// The sequence: "loop", "random" (a new order on every round), "speed" (0.1 to 10) and the
    /// steps, the first one first.
    /// </param>
    public Task SetSequence(int memory, Sequence sequence)
    {
        using (_history.Change($"the sequence of memory {memory}"))
            _desk.SetSequence(memory, sequence);

        return TellDeskAsync(DeskParts.Memory(memory));
    }

    /// <summary>
    /// Changes how fast the sequence of a memory is played, without starting it again. The UI
    /// moves its speed fader this way, like a fader: the other UIs hear of it, this one does not.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="speed">From 0.1 to 10.</param>
    public async Task SetSequenceSpeed(int memory, double speed)
    {
        double kept;
        using (_history.Change($"the speed of the sequence in memory {memory}", $"speed {memory}"))
            kept = _desk.SetSequenceSpeed(memory, speed);

        await Clients.Others.SequenceSpeedChanged(memory, kept);
        await TellProjectAsync();
    }

    /// <summary>
    /// Sets the rate, a tempo for all sequences (see <see cref="Desk.SetRate"/>): RATE and its
    /// fader, or the taps of TEMPO. The UI sends it like a fader: the other UIs hear of it, this
    /// one does not. It is no part of the project, so the history leaves it alone.
    /// </summary>
    /// <param name="on">True: the rate counts (RATE is lit).</param>
    /// <param name="bpm">The tempo, from 30 to 300 beats per minute.</param>
    public Task SetRate(bool on, double bpm)
    {
        _desk.SetRate(on, bpm);
        return Clients.Others.RateChanged(on, bpm);
    }

    /// <summary>
    /// A tap of TEMPO (see <see cref="Desk.TapTempo"/>): it falls on a beat, and the effects on the beat come into
    /// step with it; from the second tap on it carries the tempo, which the other UIs hear of. Sent at once, not
    /// like a fader: its moment counts.
    /// </summary>
    /// <param name="bpm">The tempo of the taps, 30 to 300 beats per minute; null before the second tap.</param>
    /// <param name="first">True for the first tap after a pause: the first beat of the count.</param>
    public Task TapTempo(double? bpm, bool first)
    {
        _desk.TapTempo(bpm, first);
        return bpm is double tempo ? Clients.Others.RateChanged(_desk.Rate.On, tempo) : Task.CompletedTask;
    }

    /// <summary>
    /// Puts one more step at the end of the sequence of a memory. An empty memory gets a new
    /// sequence, played in a loop.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="step">The step.</param>
    public Task AddSequenceStep(int memory, Step step)
    {
        using (_history.Change($"a step of the sequence in memory {memory}"))
            _desk.AddSequenceStep(memory, step);

        return TellDeskAsync(DeskParts.Memory(memory));
    }

    /// <summary>
    /// Puts a new step right after another step of a sequence (+ on its row), numbered to fit there, see
    /// <see cref="Desk.AddSequenceStepAfter"/>.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="after">The step it goes after, counted from 1.</param>
    /// <param name="step">The new step.</param>
    /// <returns>The new step's place in the sequence, from 1.</returns>
    public async Task<int> AddSequenceStepAfter(int memory, int after, Step step)
    {
        int place;
        using (_history.Change($"a step of the sequence in memory {memory}"))
            place = _desk.AddSequenceStepAfter(memory, after, step);

        await TellDeskAsync(DeskParts.Memory(memory));
        return place;
    }

    /// <summary>Moves a step of a sequence right after another one, or to the top (its grip, its arrows), see <see cref="Desk.MoveSequenceStep"/>.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="step">The step to move, counted from 1.</param>
    /// <param name="after">The step it goes after; null for the top.</param>
    public Task MoveSequenceStep(int memory, int step, int? after)
    {
        using (_history.Change($"moving a step of the sequence in memory {memory}"))
            _desk.MoveSequenceStep(memory, step, after);

        return TellDeskAsync(DeskParts.Memory(memory));
    }

    /// <summary>Gives a step of a sequence the number its owner typed, see <see cref="Desk.RenumberSequenceStep"/>.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="step">The step, counted from 1.</param>
    /// <param name="cue">The number, like "2.5".</param>
    public Task RenumberSequenceStep(int memory, int step, string cue)
    {
        using (_history.Change($"the number of a step of the sequence in memory {memory}"))
            _desk.RenumberSequenceStep(memory, step, cue);

        return TellDeskAsync(DeskParts.Memory(memory));
    }

    /// <summary>
    /// Plays a sequence from one of its steps (▶ on its row): its memory's fader goes up to full while it is down, and
    /// the sequence goes straight to that step. Nothing that is stored changes.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="step">The step, counted from 1.</param>
    public async Task PlaySequenceFrom(int memory, int step)
    {
        if (_desk.PlaySequenceFrom(memory, step))
            await Clients.All.MemoryLevelChanged(memory, Desk.MaxLevel);

        await Clients.All.PlaybackChanged(_desk.GetPlayback());
    }

    /// <summary>
    /// Switches Learn of a sequence, as on the stack: it waits for GO, and then the sequence holds each step until
    /// <see cref="SequenceGo"/>. See <see cref="Desk.LearnSequence"/>.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="on">True to learn, false to stop.</param>
    public Task LearnSequence(int memory, bool on)
    {
        _desk.LearnSequence(memory, on);
        return Clients.All.PlaybackChanged(_desk.GetPlayback());
    }

    /// <summary>
    /// GO of a sequence, as on the stack: the next step now, a paused sequence goes on, one whose fader is down starts;
    /// while Learn blinks the step that stands gets the time it stood as its wait, see <see cref="Desk.SequenceGo"/>.
    /// Learned waits in quick succession are one step of the history.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    public async Task SequenceGo(int memory)
    {
        Desk.SequenceGoResult went;
        using (_history.Change($"learning the times of the sequence in memory {memory}", $"learn {memory}"))
            went = _desk.SequenceGo(memory);

        if (went.Raised)
            await Clients.All.MemoryLevelChanged(memory, Desk.MaxLevel);
        if (went.Learned)
            await TellDeskAsync(DeskParts.Memory(memory));
        await Clients.All.PlaybackChanged(_desk.GetPlayback());
    }

    /// <summary>Pause of a sequence, as on the stack: it stands, or goes on again, see <see cref="Desk.SequencePause"/>.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    public Task SequencePause(int memory)
    {
        _desk.SequencePause(memory);
        return Clients.All.PlaybackChanged(_desk.GetPlayback());
    }

    /// <summary>Next of a sequence: the step after, at once, see <see cref="Desk.SequenceNext"/>.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    public Task SequenceNext(int memory)
    {
        _desk.SequenceNext(memory);
        return Clients.All.PlaybackChanged(_desk.GetPlayback());
    }

    /// <summary>Back of a sequence: the step before, at once, see <see cref="Desk.SequenceBack"/>.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    public Task SequenceBack(int memory)
    {
        _desk.SequenceBack(memory);
        return Clients.All.PlaybackChanged(_desk.GetPlayback());
    }

    /// <summary>
    /// Changes one step of a sequence, named by its number, without starting the sequence again, see
    /// <see cref="Desk.UpdateSequenceStep"/>.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="cue">The number of the step, like "2.1".</param>
    /// <param name="step">The step as it is to be.</param>
    public Task UpdateSequenceStep(int memory, string cue, Step step)
    {
        using (_history.Change($"step {cue} of the sequence in memory {memory}", $"sequence {memory} step {cue}"))
        {
            if (!_desk.UpdateSequenceStep(memory, cue, step))
                return Task.CompletedTask;
        }

        return TellDeskAsync(DeskParts.Memory(memory));
    }

    /// <summary>Takes one step out of a sequence, named by its number, see <see cref="Desk.DeleteSequenceStep"/>.</summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="cue">The number of the step, like "2.1".</param>
    public Task DeleteSequenceStep(int memory, string cue)
    {
        using (_history.Change($"taking step {cue} out of the sequence in memory {memory}"))
            _desk.DeleteSequenceStep(memory, cue);

        return TellDeskAsync(DeskParts.Memory(memory));
    }

    /// <summary>
    /// Skips a step of a sequence or takes it back (Disabled), also while the stack is live, see
    /// <see cref="Desk.SetSequenceStepDisabled"/>.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="step">The step, counted from 1.</param>
    /// <param name="disabled">True to skip it.</param>
    public Task SetSequenceStepDisabled(int memory, int step, bool disabled)
    {
        using (_history.Change($"{(disabled ? "skipping" : "playing")} step {step} of the sequence in memory {memory}"))
        {
            if (!_desk.SetSequenceStepDisabled(memory, step, disabled))
                return Task.CompletedTask;
        }

        return TellDeskAsync(DeskParts.Memory(memory));
    }
}
