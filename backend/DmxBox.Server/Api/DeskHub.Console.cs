namespace DmxBox.Server.Api;

// The hub's part for the console: its pages and controls, and its clocks.
internal partial class DeskHub
{
    /// <summary>The console of the project: its pages and their controls.</summary>
    public ConsolePlan GetConsole()
    {
        return _desk.ConsoleForPages;
    }

    /// <summary>
    /// Takes the console as the owner laid it out, whole: a control added, moved, changed or taken
    /// away, a page added or renamed. Every UI gets the console as the desk keeps it. Changes in quick
    /// succession, as while a control is dragged, are one step of the history.
    /// </summary>
    /// <param name="plan">The console as it is to be.</param>
    public async Task SetConsole(ConsolePlan plan)
    {
        bool changed;
        using (_history.Change("the console", "console"))
            changed = _desk.SetConsole(plan, Context.ConnectionId);

        if (changed)
            await Clients.All.ConsoleChanged(_desk.ConsoleForPages);

        await TellProjectAsync();
    }

    /// <summary>
    /// A button "from the stage" (the console's Edit): the look on stage now into a memory, with its name, and the
    /// console with the button that plays it, as one step of the history.
    /// </summary>
    /// <param name="memory">The memory to keep the look in, 1-512: a free one, as the page chose it.</param>
    /// <param name="name">The memory's name.</param>
    /// <param name="plan">The console with the new button.</param>
    public async Task StoreStageLook(int memory, string name, ConsolePlan plan)
    {
        bool changed;
        using (_history.Change($"the look on stage into memory {memory}"))
        {
            _desk.StoreLookOnStage(memory);
            _desk.SetMemoryNote(memory, name);
            changed = _desk.SetConsole(plan, Context.ConnectionId);
        }

        if (changed)
            await Clients.All.ConsoleChanged(_desk.ConsoleForPages);
        await TellDeskAsync(DeskParts.Looks(memory));
    }

    /// <summary>The clocks of the console that were started, each with how long it has run and whether it is paused.</summary>
    public ConsoleClock[] GetConsoleClocks()
    {
        return _desk.GetConsoleClocks();
    }

    /// <summary>
    /// A click on a clock of the console: it starts, pauses or goes on (see <see cref="Desk.PressConsoleClock"/>).
    /// Every UI hears of it.
    /// </summary>
    /// <param name="id">The number of the clock.</param>
    public async Task PressConsoleClock(int id)
    {
        if (_desk.PressConsoleClock(id))
            await Clients.All.ConsoleClocksChanged(_desk.GetConsoleClocks());
    }

    /// <summary>A clock of the console held down for a second: it goes back to its start and stays there. Every UI hears of it.</summary>
    /// <param name="id">The number of the clock.</param>
    public async Task ResetConsoleClock(int id)
    {
        if (_desk.ResetConsoleClock(id))
            await Clients.All.ConsoleClocksChanged(_desk.GetConsoleClocks());
    }

    /// <summary>The buttons of the beat that are lit, by their numbers.</summary>
    public int[] GetConsoleBeats()
    {
        return _desk.GetConsoleBeats();
    }

    /// <summary>
    /// Lights a button of the beat or puts it out (see <see cref="Desk.SetConsoleBeat"/>). Every UI hears
    /// of it.
    /// </summary>
    /// <param name="id">The number of the button.</param>
    /// <param name="on">True to light it.</param>
    public async Task SetConsoleBeat(int id, bool on)
    {
        if (_desk.SetConsoleBeat(id, on))
            await Clients.All.ConsoleBeatsChanged(_desk.GetConsoleBeats());
    }

    /// <summary>
    /// A preset of an effect given to the lights chosen on the console's Stage: a copy of the effect runs on
    /// them, live, and they leave the copy of an effect of its kind they ran. Every page hears of it.
    /// </summary>
    /// <param name="effect">The effect, by its number.</param>
    /// <param name="lights">The lights, by their numbers in the patch, in the order they were chosen.</param>
    public Task GiveLiveEffect(int effect, int[] lights)
    {
        _desk.GiveLiveEffect(effect, lights);
        return Clients.All.LiveEffectsChanged(_desk.LiveEffects);
    }

    /// <summary>
    /// A preset of a color or a position given to lights chosen on the console: they leave the effects that color
    /// or move them, and these channel faders go to these levels in that many seconds (see
    /// <see cref="Desk.GiveLights"/>). Every page hears of each move, as of the stack's, and of the copies of effects
    /// the lights left.
    /// </summary>
    /// <param name="lights">The lights, by their numbers in the patch.</param>
    /// <param name="part">"color" or "position".</param>
    /// <param name="channels">The channels of those lights that give it, from 1.</param>
    /// <param name="levels">The level of each, 0 to 255.</param>
    /// <param name="seconds">How long the way takes, 0 to 60.</param>
    /// <param name="preset">The preset that gives it, by its number: its button is lit for these lights (the clock tells
    /// every page); 0 for none.</param>
    public async Task GiveLights(int[] lights, string part, int[] channels, int[] levels, double seconds, int preset)
    {
        if (_desk.GiveLights(lights, part, channels, levels, seconds, preset))
            await Clients.All.LiveEffectsChanged(_desk.LiveEffects);
    }

    /// <summary>
    /// A preset that releases: the lights go back to the effects that ran on them, what color and position presets gave
    /// them taken away, in that many seconds (see <see cref="Desk.ReleaseLights"/>). Every page hears of the faders as
    /// the clock moves them, and of the copies of effects.
    /// </summary>
    /// <param name="lights">The lights, by their numbers in the patch.</param>
    /// <param name="seconds">How long the way back takes, 0 to 60.</param>
    public async Task ReleaseLights(int[] lights, double seconds)
    {
        if (_desk.ReleaseLights(lights, seconds))
            await Clients.All.LiveEffectsChanged(_desk.LiveEffects);
    }

    /// <summary>A preset that stops: the copies of effects given to these lights end. Every page hears of it.</summary>
    /// <param name="lights">The lights, by their numbers in the patch.</param>
    public async Task StopLiveEffects(int[] lights)
    {
        if (_desk.StopLiveEffects(lights))
            await Clients.All.LiveEffectsChanged(_desk.LiveEffects);
    }

    /// <summary>
    /// A button of a group was pressed on the console: every clock that the keys of the group start
    /// begins again from 0. Every UI hears of it.
    /// </summary>
    /// <param name="group">The name of the group.</param>
    public async Task StartConsoleClocks(string group)
    {
        if (_desk.StartConsoleClocks(group))
            await Clients.All.ConsoleClocksChanged(_desk.GetConsoleClocks());
    }
}
