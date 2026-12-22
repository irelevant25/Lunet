namespace DmxBox.Server.Core;

// The part of the desk for the steps of a sequence, as the stack has them for its cues: their numbers (a step put after
// another, moved, or given a number of its own; see SequenceNumbers), playing a sequence from one of its steps, its
// keys Back, GO, Pause and Next, and Learn: the first GO starts the sequence at its first step, which then holds each
// step until GO, and its wait becomes the time the step stood.
internal sealed partial class Desk
{
    // The sequence that is being learned, with the step that stands, if any (Step -1: Learn waits for the first GO).
    // Learn holds the sequence at the end of that step (HoldAt, in the time of the sequence) until GO.
    private SequenceLearn? _sequenceLearn;

    // How far before the end of its step Learn holds a sequence: the next step does not start.
    private const double HeldBefore = 0.001;

    /// <summary>
    /// A sequence that is being learned: its memory (1-128), the step that stands by its place in the list (from 0),
    /// when that step started in the time of the sequence (round 0: Learn starts the sequence's rounds anew), and where
    /// Learn holds the sequence until GO.
    /// </summary>
    private sealed record SequenceLearn(int Memory, int Step, double StepStart, double HoldAt);

    /// <summary>
    /// What a GO of a sequence did: whether the fader of its memory went up for it (the caller tells the UIs), and
    /// whether a step got a learned wait (a change of the project).
    /// </summary>
    public readonly record struct SequenceGoResult(bool Raised, bool Learned);

    /// <summary>
    /// The memory whose sequence is being learned, and its step that stands, from 1 (0 while Learn waits for the first
    /// GO); null while none is.
    /// </summary>
    public (int Memory, int Step)? SequenceLearning
    {
        get
        {
            lock (_lock)
            {
                return _sequenceLearn is { } learn ? (learn.Memory, learn.Step + 1) : null;
            }
        }
    }

    /// <summary>
    /// Puts a new step right after another step of a sequence, as + on its row does: it gets that step's number with
    /// the digit after the dot one higher (after 2.0, with 3.0 behind it, it becomes 2.1), and a step that has that
    /// number already gives way. A sequence whose memory's fader is up starts from its first step.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="after">The step it goes after, counted from 1.</param>
    /// <param name="step">The new step.</param>
    /// <returns>The new step's place in the sequence, from 1.</returns>
    /// <exception cref="DeskException">There is no such sequence or step, it is full, the step cannot be used, or the stack is live.</exception>
    public int AddSequenceStepAfter(int memory, int after, Step? step)
    {
        RequireMemory(memory);
        Step checkedStep = AsSequenceStep((step ?? throw new DeskException("A step is missing.")).Checked());

        lock (_lock)
        {
            RequireUnlocked();
            Sequence sequence = SequenceOf(memory);
            RequireStepFits(checkedStep);
            if (sequence.Steps.Length >= Sequence.MaxSteps)
                throw TooManySteps();

            Step[] steps = SequenceNumbers.Inserted(sequence.Steps, after, checkedStep);
            RequireReleasesFit(steps);
            StoreSequence(memory, sequence with { Steps = steps });
            CountLookChange();
            return after + 1;   // right after that step: the steps that gave way stand behind it
        }
    }

    /// <summary>
    /// Changes one step of a sequence, named by its number (like "2.1": it stays with the step while others come, go or
    /// move, so that a change from a page never lands on another step), keeping that number. A sequence that runs goes
    /// on: the step that plays keeps its place, and Learn goes on. (Storing the whole sequence for a change of one field
    /// started it again from its first step, ended Learn, and wrote over what another page had changed meanwhile.)
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="cue">The number of the step, like "2.1".</param>
    /// <param name="step">The step as it is to be; a number of its own is not used.</param>
    /// <returns>True when the step changed.</returns>
    /// <exception cref="DeskException">There is no such sequence or step, the step cannot be used, or the stack is live.</exception>
    public bool UpdateSequenceStep(int memory, string? cue, Step? step)
    {
        RequireMemory(memory);
        Step checkedStep = AsSequenceStep((step ?? throw new DeskException("A step is missing.")).Checked());
        lock (_lock)
        {
            RequireUnlocked();
            Sequence sequence = SequenceOf(memory);
            int index = StepNumbered(sequence, memory, cue);
            Step changed = checkedStep with { Cue = sequence.Steps[index].Cue };
            if (changed == sequence.Steps[index])
                return false;

            RequireStepFits(changed);
            Step[] steps = [.. sequence.Steps];
            steps[index] = changed;
            RequireReleasesFit(steps);
            ChangeSequenceKeepingPlace(memory, sequence with { Steps = steps }, at => at);
            CountLookChange();
            return true;
        }
    }

    /// <summary>
    /// Takes one step out of a sequence, named by its number. A release of it releases nothing from then on; one of a
    /// step after it goes on taking that step down. A sequence that runs goes on, the step that plays in its place;
    /// when that step is the one taken out, the sequence starts again.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="cue">The number of the step, like "2.1".</param>
    /// <exception cref="DeskException">There is no such sequence or step, or the stack is live.</exception>
    public void DeleteSequenceStep(int memory, string? cue)
    {
        RequireMemory(memory);
        lock (_lock)
        {
            RequireUnlocked();
            Sequence sequence = SequenceOf(memory);
            int gone = StepNumbered(sequence, memory, cue);

            // a release names a step by its place, from 1: 0 for the one gone, one less for those after it
            int Renumbered(int number) => number == gone + 1 ? 0 : number > gone + 1 ? number - 1 : number;
            Step[] steps = [.. sequence.Steps
                .Where((_, at) => at != gone)
                .Select(step => step.IsRelease ? step with { Number = Renumbered(step.Number) } : step)];
            ChangeSequenceKeepingPlace(memory, sequence with { Steps = steps }, at => at == gone ? null : at > gone ? at - 1 : at);
            CountLookChange();
        }
    }

    // Call with the lock held. The place, from 0, of the step of a sequence with this number.
    private static int StepNumbered(Sequence sequence, int memory, string? cue)
    {
        if (!CueNumber.TryParse(cue, out CueNumber wanted))
            throw new DeskException($"\"{cue}\" is no number of a step.");

        for (int index = 0; index < sequence.Steps.Length; index++)
        {
            if (CueNumber.TryParse(sequence.Steps[index].Cue, out CueNumber number) && number == wanted)
                return index;
        }

        throw new DeskException($"The sequence of memory {memory} has no step {cue} (any more).");
    }

    /// <summary>
    /// Moves a step of a sequence right after another one, or to the top, as its grip and its arrows do: it gets the
    /// number of the step it now follows with the digit after the dot one higher, and the steps in its way give way.
    /// A release keeps the step it takes down. A sequence whose memory's fader is up starts from its first step.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="step">The step to move, counted from 1.</param>
    /// <param name="after">The step it goes after; null for the top.</param>
    /// <exception cref="DeskException">There is no such sequence or step, no number is free there, or the stack is live.</exception>
    public void MoveSequenceStep(int memory, int step, int? after)
    {
        RequireMemory(memory);
        lock (_lock)
        {
            RequireUnlocked();
            Sequence sequence = SequenceOf(memory);
            Step[] steps = SequenceNumbers.Moved(sequence.Steps, step, after);
            if (steps.SequenceEqual(sequence.Steps))
                return;

            StoreSequence(memory, sequence with { Steps = steps });
            CountLookChange();
        }
    }

    /// <summary>
    /// Gives a step of a sequence the number its owner typed, as on the stack: if another step has it, that one gives
    /// way (for 3.0 every step that starts with 3 becomes 4.x; for 3.1 the step that has it moves on by a digit). The
    /// steps stand in the order of their numbers; a release keeps the step it takes down.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="step">The step, counted from 1.</param>
    /// <param name="cue">The number, like "2.5".</param>
    /// <exception cref="DeskException">There is no such sequence or step, the number cannot be used, or the stack is live.</exception>
    public void RenumberSequenceStep(int memory, int step, string? cue)
    {
        RequireMemory(memory);
        CueNumber wanted = CueNumber.Parse(cue);
        lock (_lock)
        {
            RequireUnlocked();
            Sequence sequence = SequenceOf(memory);
            Step[] steps = SequenceNumbers.Renumbered(sequence.Steps, step, wanted);
            if (steps.SequenceEqual(sequence.Steps))
                return;

            StoreSequence(memory, sequence with { Steps = steps });
            CountLookChange();
        }
    }

    /// <summary>
    /// Plays a sequence from one of its steps, as ▶ on its row does: the sequence goes straight to the moment that
    /// step starts, with what is on there when the sequence comes to it from its first step. While the memory's fader
    /// is down, the sequence is not running: the fader goes up to full first (the caller tells the UIs).
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="step">The step, counted from 1.</param>
    /// <returns>True when the fader of the memory went up for it.</returns>
    /// <exception cref="DeskException">There is no such sequence or step, or the step is skipped.</exception>
    public bool PlaySequenceFrom(int memory, int step)
    {
        RequireMemory(memory);
        lock (_lock)
        {
            Sequence sequence = SequenceOf(memory);
            if (step < 1 || step > sequence.Steps.Length)
                throw new DeskException($"The sequence of memory {memory} has no step {step}.");
            if (sequence.Steps[step - 1].Disabled)
                throw new DeskException($"Step {sequence.Steps[step - 1].Cue} of the sequence in memory {memory} is skipped: it cannot be gone to.");

            int index = memory - 1;
            double now = Now;
            bool raised = _memoryLevels[index] == 0;
            if (raised)
            {
                _moves.Remove(new Fader(Memory: true, memory));
                LeaveCrossfade(new Fader(Memory: true, memory));
                MoveMemoryFader(memory, MaxLevel);   // starts the sequence
            }
            else
            {
                StartSequence(index);   // a new start: its sounds play again, and a sequence at random gets new orders
            }

            double start = SequenceTimeline.StartOf(sequence, step - 1, _sequenceSeeds[index]);
            _sequenceStarts[index] = now - start / SpeedOf(index);
            if (_sequenceLearn is { } learn && learn.Memory == memory)
                _sequenceLearn = HeldAt(memory, sequence, step - 1, start);

            _outputChanges++;
            return raised;
        }
    }

    /// <summary>
    /// Switches Learn of a sequence, as on the stack: pressed, it changes nothing and waits for GO. The first
    /// <see cref="SequenceGo"/> starts the sequence at its first step (its fader to full, when it is down), which then
    /// holds each step until the next GO; that GO makes the step's wait the time it stood and starts the next one. Learn
    /// goes off by itself after the last step, when the fader goes down, when the sequence is changed otherwise, and when
    /// another sequence is learned. While it is on, the beat (Rate) does not time that sequence.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <param name="on">True to learn, false to stop: the sequence goes on from where it stands, by its times.</param>
    /// <exception cref="DeskException">
    /// There is no such sequence, it plays at random (it has no order to learn in), it has no step that is played, or
    /// the stack is live.
    /// </exception>
    public void LearnSequence(int memory, bool on)
    {
        RequireMemory(memory);
        lock (_lock)
        {
            double now = Now;
            if (!on)
            {
                if (_sequenceLearn?.Memory == memory)
                    EndLearning(now);
                return;
            }

            RequireUnlocked();
            Sequence sequence = SequenceOf(memory);
            if (sequence.Random)
                throw new DeskException("A sequence played at random has no order to learn its times in: play it once or in a loop.");
            if (sequence.Steps.All(step => step.Disabled))
                throw new DeskException($"The sequence of memory {memory} has no step that is played.");

            if (_sequenceLearn is not null)
                EndLearning(now);

            // Nothing moves until the first GO; from here the sequence's own speed times it, so nothing jumps.
            int index = memory - 1;
            double time = SequenceTime(index, now);
            _sequenceLearn = new SequenceLearn(memory, Step: -1, StepStart: 0, HoldAt: double.PositiveInfinity);
            _sequenceStarts[index] = now - time / SpeedOf(index);
            _outputChanges++;
        }
    }

    /// <summary>
    /// GO of a sequence, as on the stack. While Learn blinks: the first GO starts the sequence at its first step (its
    /// fader to full, when it is down), and every GO after it gives the step that stands as its wait the time it stood
    /// (less the time it took to come in; 0 for one that had not come all the way in) and starts the next one; after the
    /// last step Learn goes off, and the sequence goes on by its times. Otherwise: a sequence whose fader is down starts
    /// at its first step, its fader going to full; a paused one goes on; a running one goes to its next step now, in
    /// that step's own times (played once, after its last step it starts again).
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <returns>Whether the fader went up for it, and whether a step got a learned wait (one step of the history).</returns>
    /// <exception cref="DeskException">There is no such sequence, it has no step that is played, or it is learned while the stack is live.</exception>
    public SequenceGoResult SequenceGo(int memory)
    {
        RequireMemory(memory);
        lock (_lock)
        {
            Sequence sequence = SequenceOf(memory);
            RequirePlayed(memory, sequence);
            int index = memory - 1;
            double now = Now;
            if (_sequenceLearn is not { } learn || learn.Memory != memory)
                return new SequenceGoResult(GoOn(memory, sequence, now), Learned: false);

            RequireUnlocked();
            if (learn.Step < 0)
            {
                bool raised = StartAnew(memory);
                _sequenceLearn = HeldAt(memory, sequence, SequenceTimeline.TurnAt(sequence, 0, _sequenceSeeds[index]).Step, 0);
                return new SequenceGoResult(raised, Learned: false);
            }

            Step stood = sequence.Steps[learn.Step];
            double wait = Math.Clamp(TimeSinceStart(index, now) - learn.StepStart - SequenceTimeline.ComeIn(stood), 0, Step.MaxSeconds);
            Step[] steps = [.. sequence.Steps];
            steps[learn.Step] = stood with { Wait = Math.Round(wait, 1, MidpointRounding.AwayFromZero) };
            Sequence learned = sequence with { Steps = steps };
            _sequences[index] = learned;

            // the next step starts now: the time of the sequence stands at its start
            double next = learn.StepStart + SequenceTimeline.LengthOf(steps[learn.Step]);
            int[] played = [.. Enumerable.Range(0, steps.Length).Where(at => !steps[at].Disabled)];
            int place = Array.IndexOf(played, learn.Step);
            _sequenceLearn = place + 1 < played.Length ? HeldAt(memory, learned, played[place + 1], next) : null;
            _sequenceStarts[index] = now - next / SpeedOf(index);
            CountLookChange();
            return new SequenceGoResult(Raised: false, Learned: true);
        }
    }

    /// <summary>
    /// Pause of a sequence, as on the stack: the sequence stands where it is, its steps as they are, until Pause or GO
    /// lets it go on. Its sounds play on. Not while it is learned (GO times it then).
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <exception cref="DeskException">There is no such sequence, it does not run (its fader is down), or it is learned.</exception>
    public void SequencePause(int memory)
    {
        RequireMemory(memory);
        lock (_lock)
        {
            int index = memory - 1;
            RequireRunning(memory, SequenceOf(memory));
            double now = Now;
            if (_sequencePauses[index] is double held)
            {
                _sequencePauses[index] = null;
                _sequenceStarts[index] = now - held / SpeedOf(index);
            }
            else
            {
                _sequencePauses[index] = SequenceTime(index, now);
            }

            _outputChanges++;
        }
    }

    /// <summary>
    /// Next of a sequence, as on the stack: the step after the one that stands, at once: there without its time to come
    /// in, and what was on and is no more is gone at once, not on its way down. Played once, after its last step it
    /// starts again. A paused sequence stays paused, at that step.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <exception cref="DeskException">There is no such sequence, it does not run (its fader is down), or it is learned.</exception>
    public void SequenceNext(int memory)
    {
        RequireMemory(memory);
        lock (_lock)
        {
            int index = memory - 1;
            Sequence sequence = SequenceOf(memory);
            RequireRunning(memory, sequence);
            double now = Now;
            (_, _, double end) = SequenceTimeline.TurnAt(sequence, SequenceTime(index, now), _sequenceSeeds[index]);
            if (!sequence.Loops && end >= SequenceTimeline.RoundLength(sequence))
                GoAtOnce(index, sequence, 0, anew: true);
            else
                GoAtOnce(index, sequence, end, anew: false);
        }
    }

    /// <summary>
    /// Back of a sequence, as on the stack: the step before the one that stands, at once (see <see cref="SequenceNext"/>).
    /// From its first step it goes round to its last. The sequence goes on from there by its times; a paused one stays
    /// paused.
    /// </summary>
    /// <param name="memory">Memory number, 1-128.</param>
    /// <exception cref="DeskException">There is no such sequence, it does not run (its fader is down), or it is learned.</exception>
    public void SequenceBack(int memory)
    {
        RequireMemory(memory);
        lock (_lock)
        {
            int index = memory - 1;
            Sequence sequence = SequenceOf(memory);
            RequireRunning(memory, sequence);
            double now = Now;
            int seed = _sequenceSeeds[index];
            (_, double start, _) = SequenceTimeline.TurnAt(sequence, SequenceTime(index, now), seed);
            double before = start > 0
                ? SequenceTimeline.TurnAt(sequence, start - TurnApart, seed).Start
                : SequenceTimeline.TurnAt(sequence, SequenceTimeline.RoundLength(sequence) - TurnApart, seed).Start;
            GoAtOnce(index, sequence, before, anew: false);
        }
    }

    // A time far shorter than any turn (a step lasts 0.05 s at least): a jump lands this far inside the turn it goes to,
    // so that the sums of times, which are not exact, never put it into the turn before.
    private const double TurnApart = 1e-6;

    // Call with the lock held. A GO that is no Learn: a sequence whose fader is down starts at its first step, a paused
    // one goes on, a running one goes to its next step now (played once, after its last step it starts again). True
    // when the fader went up for it.
    private bool GoOn(int memory, Sequence sequence, double now)
    {
        int index = memory - 1;
        if (_memoryLevels[index] == 0)
            return StartAnew(memory);

        if (_sequencePauses[index] is double held)
        {
            _sequencePauses[index] = null;
            _sequenceStarts[index] = now - held / SpeedOf(index);
        }
        else
        {
            (_, _, double end) = SequenceTimeline.TurnAt(sequence, SequenceTime(index, now), _sequenceSeeds[index]);
            if (!sequence.Loops && end >= SequenceTimeline.RoundLength(sequence))
                StartSequence(index);
            else
                _sequenceStarts[index] = now - (end + TurnApart) / SpeedOf(index);   // just inside the next turn
            _sequenceCuts[index] = null;
        }

        _outputChanges++;
        return false;
    }

    // Call with the lock held. The sequence starts anew at its first step: its fader goes up to full when it is down
    // (which starts it), else it starts again. True when the fader went up for it.
    private bool StartAnew(int memory)
    {
        int index = memory - 1;
        bool raised = _memoryLevels[index] == 0;
        if (raised)
        {
            _moves.Remove(new Fader(Memory: true, memory));
            LeaveCrossfade(new Fader(Memory: true, memory));
            MoveMemoryFader(memory, MaxLevel);   // starts the sequence at its first step
        }
        else
        {
            StartSequence(index);
        }

        _outputChanges++;
        return raised;
    }

    // Call with the lock held. The sequence at "index" goes at once to the turn that starts at "start" (in its seconds):
    // the step is all the way in, and what went down by then is gone. "anew": it starts again, at its first step.
    private void GoAtOnce(int index, Sequence sequence, double start, bool anew)
    {
        double now = Now;
        bool paused = _sequencePauses[index] is not null;
        if (anew)
            StartSequence(index);

        int step = SequenceTimeline.TurnAt(sequence, start + TurnApart, _sequenceSeeds[index]).Step;
        double length = SequenceTimeline.LengthOf(sequence.Steps[step]);
        double there = start + Math.Clamp(SequenceTimeline.ComeIn(sequence.Steps[step]), TurnApart, length - TurnApart);
        _sequenceCuts[index] = start + TurnApart;
        if (paused)
            _sequencePauses[index] = there;
        else
            _sequenceStarts[index] = now - there / SpeedOf(index);

        _outputChanges++;
    }

    // Call with the lock held. A sequence that has steps to play.
    private static void RequirePlayed(int memory, Sequence sequence)
    {
        if (sequence.Steps.All(step => step.Disabled))
            throw new DeskException($"The sequence of memory {memory} has no step that is played.");
    }

    // Call with the lock held. A sequence that runs, for Back, Pause and Next: its fader is up, and it is not learned.
    private void RequireRunning(int memory, Sequence sequence)
    {
        RequirePlayed(memory, sequence);
        if (_memoryLevels[memory - 1] == 0)
            throw new DeskException($"The sequence of memory {memory} does not run: its fader is down.");
        if (_sequenceLearn?.Memory == memory)
            throw new DeskException($"The sequence of memory {memory} is being learned: GO goes through it.");
    }

    /// <summary>The memories whose sequences are paused, for the UIs.</summary>
    private int[] PausedSequencesNow()
    {
        return [.. Enumerable.Range(0, MemoryCount).Where(index => _sequencePauses[index] is not null).Select(index => index + 1)];
    }

    // Call with the lock held. Learn ends: the sequence goes on from where it stands, by its times (and the beat, while
    // Rate is lit).
    private void EndLearning(double now)
    {
        if (_sequenceLearn is not { } learn)
            return;

        int index = learn.Memory - 1;
        double time = SequenceTime(index, now);
        _sequenceLearn = null;
        _sequenceStarts[index] = now - time / SpeedOf(index);
        _outputChanges++;
    }

    // Learn holding a sequence at the end of one of its steps.
    private static SequenceLearn HeldAt(int memory, Sequence sequence, int step, double start)
    {
        return new SequenceLearn(memory, step, start, start + SequenceTimeline.LengthOf(sequence.Steps[step]) - HeldBefore);
    }

    // Call with the lock held. The sequence of a memory, which must have one.
    private Sequence SequenceOf(int memory)
    {
        return _sequences[memory - 1] ?? throw new DeskException($"Memory {memory} holds no sequence.");
    }

    // Call with the lock held. For the UIs: how far into its round each running sequence is, in its seconds; one that
    // is being learned counts from where Learn started its round, past where Learn holds it.
    private Dictionary<int, double> SequenceTimesNow(double now)
    {
        var times = new Dictionary<int, double>();
        for (int index = 0; index < MemoryCount; index++)
        {
            if (_memoryLevels[index] == 0 || _sequences[index] is not { Steps.Length: > 0 } sequence)
                continue;

            double time = _sequenceLearn is { Step: >= 0 } learn && learn.Memory == index + 1
                ? TimeSinceStart(index, now)
                : SequenceTimeline.InRound(sequence, SequenceTime(index, now));
            times[index + 1] = Math.Round(time, 2);
        }

        return times;
    }
}
