using System.Globalization;
using Microsoft.AspNetCore.SignalR;

namespace DmxBox.Server.Api;

// The hub's part for the sounds: the sounds, playing them, the device of the PC.
internal partial class DeskHub
{
    /// <summary>Binds a sound key of the independents to a sound.</summary>
    /// <param name="index">Number of the key, 1-32.</param>
    /// <param name="sound">The sound the key starts and stops from now on, 1-64.</param>
    public async Task SetSoundIndependent(int index, int sound)
    {
        using (_history.Change($"sound key {index} of the independents"))
            _desk.SetSoundIndependent(index, sound);

        await Clients.Others.SoundIndependentChanged(index, sound);
        await TellProjectAsync();
    }

    /// <summary>The sounds of the project, in the order of their numbers.</summary>
    public Sound[] GetSounds()
    {
        return _desk.GetSounds();
    }

    /// <summary>
    /// Sets a sound's level so that it sounds as loud as the other sounds of the project, each at its level (by the
    /// loudness of their files, measured with their waves and kept beside them); alone, as -18 dB of full scale. Every
    /// page hears of it, and it is a step of the history.
    /// </summary>
    /// <param name="number">The sound.</param>
    /// <returns>The sound as it is now.</returns>
    /// <exception cref="DeskException">There is no such sound, or its file is silent or cannot be read.</exception>
    public async Task<Sound> MatchSoundLevel(int number)
    {
        Sound[] sounds = _desk.GetSounds();
        Sound sound = sounds.FirstOrDefault(each => each.Number == number) ?? throw new DeskException($"There is no sound {number}.");
        double own = await Task.Run(() => LoudnessOf(sound)) ?? throw new DeskException($"Sound {number} is silent, or its file cannot be read.");
        var others = new List<double>();
        foreach (Sound other in sounds.Where(each => each.Number != number && each.Decibels > Sound.MinDecibels))
        {
            if (await Task.Run(() => LoudnessOf(other)) is double loudness)
                others.Add(loudness + other.Decibels);
        }

        double target = others.Count > 0 ? others.Average() : -18;
        double decibels = Math.Clamp(Math.Round(target - own, 1), Sound.MinDecibels, Sound.MaxLevelDecibels);
        return await SetSound(sound with { Decibels = decibels });
    }

    // How loud a sound's file is; null for a silent one, or one that cannot be read.
    private double? LoudnessOf(Sound sound)
    {
        try
        {
            return _soundFiles.WaveOf(sound.Hash)?.Loudness;
        }
        catch (DeskException)
        {
            return null;
        }
    }

    /// <summary>
    /// Stores a sound under its number, new or in place of the one there, as the Sounds view changes
    /// it. Its file must be one the desk program has (POST /api/sounds brings it). The length of the
    /// file comes from the file; a name of a file that another sound of the project uses for another
    /// file gets a number ("thunder (2).mp3"), as the files lie side by side when the project is saved.
    /// Changes of one sound in quick succession are one step of the history.
    /// </summary>
    /// <param name="sound">The sound as it is to be.</param>
    /// <returns>The sound as the desk keeps it.</returns>
    public async Task<Sound> SetSound(Sound sound)
    {
        if (sound is null)
            throw new DeskException("The sound is missing.");

        SoundFileInfo info = _soundFiles.InfoOf(sound.Hash?.Trim().ToLowerInvariant())
            ?? throw new DeskException($"Sound {sound.Number}: the desk program does not have its file. Add the file again.");
        Sound named = sound with { Seconds = info.Seconds, File = UniqueFileName(sound) };

        Sound kept;
        using (_history.Change($"sound {sound.Number}", $"sound {sound.Number}"))
            kept = _desk.SetSound(named);

        await TellSoundsAsync(kept.Number);
        return kept;
    }

    /// <summary>Takes a sound out of the project; it stops.</summary>
    /// <param name="number">The sound, 1-64.</param>
    public async Task DeleteSound(int number)
    {
        using (_history.Change($"taking sound {number} out"))
        {
            if (!_desk.DeleteSound(number))
                return;
        }

        await TellSoundsAsync(number);
    }

    /// <summary>Stores a copy of a sound under another number.</summary>
    /// <param name="from">The sound to copy, 1-64.</param>
    /// <param name="to">The number for the copy, 1-64.</param>
    public async Task CopySound(int from, int to)
    {
        using (_history.Change($"copying sound {from} to {to}"))
            _desk.CopySound(from, to);

        await TellSoundsAsync(to);
    }

    /// <summary>
    /// Works the playback of a sound: its key, its fader, and Play, Pause and Stop of the Sounds view, see
    /// <see cref="Desk.SetSoundControl"/>. A fader moved goes to the other UIs, like a fader; the rest to every UI.
    /// </summary>
    /// <param name="number">The sound, 1-64.</param>
    /// <param name="control">"go", "toggle", "level", "pause" or "stop".</param>
    /// <param name="value">1 or 0 for "go" and "pause", per cent for "level".</param>
    /// <returns>The playback after the change.</returns>
    public async Task<SoundPlayback> SetSoundControl(int number, string control, double value)
    {
        SoundPlayback playback = _desk.SetSoundControl(number, control, value);
        await (control == "level" ? Clients.Others : Clients.All).SoundPlaybackChanged(playback);
        return playback;
    }

    /// <summary>
    /// A sound that plays goes on from another place: a double click on its wave. No part of the
    /// project: it works while the stack is live. Every UI hears of the playback.
    /// </summary>
    /// <param name="number">The sound, 1-64.</param>
    /// <param name="seconds">The place in its file, in seconds.</param>
    public async Task<SoundPlayback> SeekSound(int number, double seconds)
    {
        SoundPlayback playback = _desk.SeekSound(number, seconds);
        await Clients.Others.SoundPlaybackChanged(playback);
        return playback;
    }

    /// <summary>The master volume of the sound, -100 dB to 0 dB. It goes to the other UIs, like a fader.</summary>
    /// <param name="decibels">The volume, in decibels.</param>
    public Task SetSoundVolume(double decibels)
    {
        _desk.SetSoundVolume(decibels);
        (double kept, bool mute) = _desk.SoundMaster;
        return Clients.Others.SoundMasterChanged(kept, mute);
    }

    /// <summary>MUTE of the sound, on or off. Every UI hears of it.</summary>
    /// <param name="mute">True for on.</param>
    public Task SetSoundMute(bool mute)
    {
        _desk.SetSoundMute(mute);
        (double decibels, bool kept) = _desk.SoundMaster;
        return Clients.All.SoundMasterChanged(decibels, kept);
    }

    /// <summary>The device of the sound and the devices of the PC. Only for a page on the PC.</summary>
    public SoundOutputView GetSoundOutput()
    {
        RequireLocal(SoundDeviceOnThePc);
        return _sound.View();
    }

    /// <summary>The sound files this PC keeps for the projects: how many and how big (Settings, Sound). Only for a page on the PC.</summary>
    public SoundStoreView GetSoundStore()
    {
        RequireLocal(SoundDeviceOnThePc);
        return _soundFiles.Size();
    }

    /// <summary>
    /// Deletes the sound files that neither the open project nor its steps of undo and redo name (Settings, Sound): the
    /// store only grew. A saved project keeps its own files in its ZIP, and gives them back when it is loaded. Only from a
    /// page on the PC.
    /// </summary>
    /// <returns>What the store keeps then.</returns>
    public SoundStoreView ClearUnusedSounds()
    {
        RequireLocal(SoundDeviceOnThePc);
        var keep = new HashSet<string>(_desk.GetProject().Content.Sounds.OfType<Sound>().Select(sound => sound.Hash), StringComparer.Ordinal);
        keep.UnionWith(_history.SoundHashes());
        return _soundFiles.ClearUnused(keep);
    }

    /// <summary>Takes another device of the sound, other outputs or another device to listen on. Only from a page on the PC.</summary>
    /// <param name="setup">The device ("" for Windows' default), the pair of outputs from 1, the device to listen on.</param>
    public SoundOutputView SetSoundOutput(SoundSetup setup)
    {
        RequireLocal(SoundDeviceOnThePc);
        return _sound.SetSetup(setup);   // the pages hear of it from the engine
    }

    /// <summary>
    /// Sound to light: the sound inputs that the console's Sound to light controls name, each with whether it
    /// plays the desk now and what it hears (the bars of the controls).
    /// </summary>
    public SoundToLightView GetSoundToLight()
    {
        return _light.View;
    }

    /// <summary>
    /// Every input of sound to light on or off: the key Sound to light, from any page. Off, the inputs are
    /// still heard and their bars move, but their beats and their tempo play nothing. Every page hears of it.
    /// </summary>
    /// <param name="on">True for on.</param>
    public SoundToLightView SetSoundToLight(bool on)
    {
        _light.SetAllOn(on);
        return _light.View;
    }

    /// <summary>One input of sound to light on or off: a press on its Sound to light, from any page. Every page hears of it.</summary>
    /// <param name="input">The input (or output) as the console names it (empty for the PC's default recording device).</param>
    /// <param name="on">True for on.</param>
    public SoundToLightView SetSoundInput(string input, bool on)
    {
        _light.SetOn(input, on);
        return _light.View;
    }

    /// <summary>
    /// PULSE on or off, from any page: while it is on, the desk hears the music for it (its input, see
    /// SetPulseInput). Every page hears of it.
    /// </summary>
    /// <param name="on">True for on.</param>
    public Task SetPulse(bool on)
    {
        _desk.SetPulse(on);
        PulseState pulse = _desk.Pulse;
        _light.Look();   // the desk hears the music, or stops, at once
        return Clients.All.PulseChanged(pulse.On, pulse.Level, pulse.Input);
    }

    /// <summary>
    /// What PULSE hears, from any page (Settings, Sound), as a Sound to light names it: empty for the PC's
    /// default recording device. The PC keeps it with its sound (sound.json). Every page hears of it.
    /// </summary>
    /// <param name="input">An input of the PC by its name, or "output:" and the name of an output.</param>
    public Task SetPulseInput(string input)
    {
        _desk.SetPulseInput(input);
        PulseState pulse = _desk.Pulse;
        _sound.KeepPulseInput(pulse.Input);
        _light.Look();
        return Clients.All.PulseChanged(pulse.On, pulse.Level, pulse.Input);
    }

    /// <summary>The level of PULSE, 0 to 100 per cent: its fader. It goes to the other pages, like a fader.</summary>
    /// <param name="level">The level the music must rise above for a pulse.</param>
    public Task SetPulseLevel(int level)
    {
        _desk.SetPulseLevel(level);
        PulseState pulse = _desk.Pulse;
        _light.Look();
        return Clients.Others.PulseChanged(pulse.On, pulse.Level, pulse.Input);
    }

    /// <summary>The sound inputs of the PC and then its outputs, for the settings of a Sound to light: their names, and which are the defaults.</summary>
    public SoundInputChoice[] GetSoundInputs()
    {
        return _light.Choices();
    }

    /// <summary>
    /// LISTEN ON on or off: the key LISTEN of the sound section, from any page (the device to listen on is
    /// chosen on the PC, in Settings). Every page hears of it.
    /// </summary>
    /// <param name="listen">True: what goes out plays on the device to listen on as well.</param>
    public ListenView SetSoundListen(bool listen)
    {
        _sound.SetListen(listen);
        return _sound.ListenNow();
    }

    private const string SoundDeviceOnThePc =
        "The device of the sound belongs to the PC the desk program runs on: only a page on that PC sets it.";

    // The name a sound's file gets in the project: its own, unless another sound of the project has
    // that name for another file; then "thunder (2).mp3", "thunder (3).mp3", ...
    private string UniqueFileName(Sound sound)
    {
        string name = SoundStore.CheckedFileName(sound.File, $"Sound {sound.Number}");
        Sound[] others = [.. _desk.GetSounds().Where(other => other.Number != sound.Number && other.Hash != sound.Hash)];
        string candidate = name;
        for (int count = 2; others.Any(other => string.Equals(other.File, candidate, StringComparison.OrdinalIgnoreCase)); count++)
            candidate = $"{Path.GetFileNameWithoutExtension(name)} ({count}){Path.GetExtension(name)}";

        return candidate;
    }

    // After a change of the sounds: every UI gets them again, and the playback of the one that
    // changed. The sounds are part of the project.
    private async Task TellSoundsAsync(int number)
    {
        await Clients.All.SoundsChanged(_desk.GetSounds());
        await Clients.All.SoundPlaybackChanged(_desk.GetSoundPlayback(number));
        await TellProjectAsync();
    }
}
