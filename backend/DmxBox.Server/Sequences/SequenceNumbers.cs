namespace DmxBox.Server.Sequences;

/// <summary>
/// The numbers of the steps of a sequence (<see cref="Step.Cue"/>), by the rules of the numbers of the stack's cues
/// (<see cref="CueNumbers"/>): a step keeps its number unless it has to give way. The steps stand in the order of
/// their numbers. A release names the step it takes down by its place in the list, and follows that step when the
/// steps change places.
/// </summary>
/// <remarks>The places that the methods here take (a step, a step to go after) count from 1, as the UIs count.</remarks>
internal static class SequenceNumbers
{
    /// <summary>
    /// The steps with their numbers: those they bring, where every step has one and they rise from step to step;
    /// else 1.0, 2.0, 3.0 ... by their places (a page or a file of before, a template).
    /// </summary>
    /// <param name="steps">The steps, in their order.</param>
    public static Step[] Numbered(Step[] steps)
    {
        var numbers = new CueNumber[steps.Length];
        bool kept = true;
        for (int index = 0; index < steps.Length && kept; index++)
            kept = CueNumber.TryParse(steps[index].Cue, out numbers[index]) && (index == 0 || numbers[index - 1] < numbers[index]);

        return [.. steps.Select((step, index) => step with { Cue = (kept ? numbers[index] : new CueNumber(index + 1, 0)).ToString() })];
    }

    /// <summary>True when every step has the number of its place, 1.0, 2.0, 3.0 ...: a file need not write them.</summary>
    /// <param name="steps">The steps, numbered.</param>
    public static bool AreThePlaces(Step[] steps)
    {
        return steps.Select((step, index) => step.Cue == new CueNumber(index + 1, 0).ToString()).All(same => same);
    }

    /// <summary>The steps with a new one at the end, which gets the next whole number.</summary>
    /// <param name="steps">The steps, numbered.</param>
    /// <param name="step">The new step.</param>
    /// <exception cref="DeskException">The numbers have reached their end.</exception>
    public static Step[] WithNew(Step[] steps, Step step)
    {
        return [.. steps, step with { Cue = CueNumbers.ForNew(Numbers(steps)).ToString() }];
    }

    /// <summary>
    /// The steps with a new one right after another: it gets that one's number with the digit after the dot one
    /// higher (after 2.0, with 3.0 behind it: 2.1), and a step that has that number already gives way.
    /// </summary>
    /// <param name="steps">The steps, numbered.</param>
    /// <param name="after">The place of the step it goes after, from 1.</param>
    /// <param name="step">The new step.</param>
    /// <exception cref="DeskException">There is no such step, or no number is free there.</exception>
    public static Step[] Inserted(Step[] steps, int after, Step step)
    {
        RequirePlace(steps, after);
        Step[] longer = WithNew(steps, step);
        return Sorted(longer, CueNumbers.Move(Numbers(longer), longer.Length, after));
    }

    /// <summary>
    /// The steps with one moved right after another (or to the top): it gets that one's number with the digit
    /// after the dot one higher, and the steps in its way give way, as on the stack.
    /// </summary>
    /// <param name="steps">The steps, numbered.</param>
    /// <param name="step">The place of the step to move, from 1.</param>
    /// <param name="after">The place of the step it goes after; null for the top, where it becomes 0.1.</param>
    /// <exception cref="DeskException">There is no such step, or no number is free there.</exception>
    public static Step[] Moved(Step[] steps, int step, int? after)
    {
        RequirePlace(steps, step);
        if (after is int place)
            RequirePlace(steps, place);

        return Sorted(steps, CueNumbers.Move(Numbers(steps), step, after));
    }

    /// <summary>
    /// The steps with the number a step's owner typed: if another step has it, that one gives way, as on the stack
    /// (for 3.0 the steps that start with 3 become 4.x; for 3.1 the one that has it moves on by a digit).
    /// </summary>
    /// <param name="steps">The steps, numbered.</param>
    /// <param name="step">The place of the step, from 1.</param>
    /// <param name="wanted">Its new number.</param>
    /// <exception cref="DeskException">There is no such step, or the others cannot give way.</exception>
    public static Step[] Renumbered(Step[] steps, int step, CueNumber wanted)
    {
        RequirePlace(steps, step);
        return Sorted(steps, CueNumbers.Renumber(Numbers(steps), step, wanted));
    }

    // The steps with their new numbers, in the order of the numbers. A release names its step by its place: it
    // follows the step to its new place.
    private static Step[] Sorted(Step[] steps, Dictionary<int, CueNumber> changes)
    {
        CueNumber[] numbers = [.. steps.Select((step, index) => changes.TryGetValue(index + 1, out CueNumber changed) ? changed : CueNumber.Parse(step.Cue))];
        int[] order = [.. Enumerable.Range(0, steps.Length).OrderBy(index => numbers[index])];
        int[] placeOf = new int[steps.Length];
        for (int place = 0; place < order.Length; place++)
            placeOf[order[place]] = place;

        return
        [
            .. order.Select(index => steps[index] with
            {
                Cue = numbers[index].ToString(),
                Number = steps[index].IsRelease && steps[index].Number > 0 ? placeOf[steps[index].Number - 1] + 1 : steps[index].Number,
            }),
        ];
    }

    // The numbers of the steps, each with its place from 1 as its name, as CueNumbers takes them.
    private static List<(int Id, CueNumber Cue)> Numbers(Step[] steps)
    {
        return [.. steps.Select((step, index) => (index + 1, CueNumber.Parse(step.Cue)))];
    }

    private static void RequirePlace(Step[] steps, int place)
    {
        if (place < 1 || place > steps.Length)
            throw new DeskException($"The sequence has no step {place}.");
    }
}
