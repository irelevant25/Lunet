using System.Text.Json;
using System.Text.RegularExpressions;

namespace DmxBox.Tests.Projects;

/// <summary>
/// The example projects of the repository (examples\*.json), which the Load window lists: they
/// have to stay loadable, in the current format, with notes on how to use them, and without a step
/// or a key that points at nothing. The first ones show one thing each, the last ones all of it.
/// </summary>
public sealed class ExampleProjectTests : IDisposable
{
    /// <summary>What a note has between its two lines.</summary>
    private const char SecondLine = (char)0x2028;

    /// <summary>The memory keys of the independents a desk shows unless its settings show more.</summary>
    private const int ShownMemoryKeys = 10;

    /// <summary>The examples as the repository has them; the desk program brings them along (DmxBox.Server.csproj).</summary>
    private static readonly string Examples = Path.Combine(AppContext.BaseDirectory, "examples");

    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("lumenet-test-");
    private readonly Desk _desk = new();
    private readonly ProjectStore _store;

    /// <summary>Every test starts with a new desk, an empty projects folder, and the examples.</summary>
    public ExampleProjectTests()
    {
        _store = new ProjectStore(_desk, _folder.FullName, Examples);
    }

    /// <summary>The names of the examples, for the tests that go through each of them.</summary>
    public static TheoryData<string> Names()
    {
        var names = new TheoryData<string>();
        foreach (string file in Directory.EnumerateFiles(Examples, "*.json").Order(StringComparer.Ordinal))
            names.Add(Path.GetFileNameWithoutExtension(file));

        return names;
    }

    /// <summary>Deletes the test's projects folder.</summary>
    public void Dispose()
    {
        try
        {
            _folder.Delete(recursive: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // A leftover folder in the temp directory is harmless. It must not fail a test.
        }
    }

    [Fact]
    public void TheExamplesGoFromOneThingToAllOfItEachWithALineOnWhatItShows()
    {
        ProjectList list = _store.List();
        Assert.Equal(
            ["1 Looks and cues", "2 Chases and sequences", "3 Patch and stage", "4 Moving heads", "5 Effects", "6 Sounds and cues", "7 Cues on the music", "8 A theatre show", "9 A concert"],
            list.Examples);

        // what each shows, under its name in Load: the first sentence of the paragraph under the title of its notes
        Assert.Equal(list.Examples.Count, list.About.Count);
        Assert.All(list.About, line => Assert.True(line.Length is > 30 and < 200 && line.EndsWith('.') && !line.Contains('<'), line));
        Assert.Equal("Looks stored in memories, and the stack that plays them one after the other as the cues of a play.", list.About[0]);
        Assert.Equal("A concert played live from the Console view, without a stack: presets for the lights chosen on its Stage, moods, songs and sound to light.", list.About[8]);
        Assert.Equal("", ProjectStore.FirstSentence("<div>A title only</div>"));
        Assert.Equal("Fish & chips.", ProjectStore.FirstSentence("<div>T</div><div><b>Fish</b> &amp; chips. More.</div>"));
    }

    [Theory]
    [MemberData(nameof(Names))]
    public void ExampleOpensWithNotesAndIsInTheCurrentFormat(string name)
    {
        ProjectInfo opened = _store.OpenExample(name);
        Assert.Equal(new ProjectInfo(name, Path: null, Unsaved: false), opened);
        Assert.NotEqual("", _desk.Notes);

        // Written again, it gives the same file. If the format changes, open the example in the desk
        // and write its project file over the one in examples: an example is a project file of
        // before, one JSON, not a ZIP (ExportProject gives its text).
        string again = ProjectFormat.WriteText(_desk.GetProject().Content);
        string example = File.ReadAllText(Path.Combine(Examples, name + ".json"));
        Assert.Equal(WithoutCarriageReturns(example), WithoutCarriageReturns(again));

        // An example brings no settings or shortcuts: they belong to each device.
        Assert.DoesNotContain("\"settings\"", example, StringComparison.Ordinal);
    }

    [Theory]
    [MemberData(nameof(Names))]
    public void EveryMemoryLightAndGroupAnExampleUsesIsThere(string name)
    {
        _store.OpenExample(name);
        ProjectContent content = _desk.GetProject().Content;
        StagePlan stage = _desk.Stage;
        bool Stored(int memory) => content.Looks[memory - 1] is not null || content.Sequences[memory - 1] is not null;

        Step[] steps = [
            .. content.Sequences.OfType<Sequence>().SelectMany(sequence => sequence.Steps),
            .. _desk.GetStack().Steps.Select(step => new Step(step.Target, step.Number, step.Value, step.Up, step.Wait, step.Down)),
        ];
        foreach (Step step in steps)
        {
            switch (step.Target)
            {
                case Step.Memory:
                    Assert.True(Stored(step.Number), $"memory {step.Number} is used but empty");
                    break;
                case Step.Fixture:
                    Assert.Contains(stage.Lights, light => light.Id == step.Number);
                    break;
                case Step.Group:
                    Assert.Contains(stage.Groups, group => group.Id == step.Number && group.Lights.Length > 0);
                    break;
                case Step.EffectTarget:
                    Assert.True(content.Effects[step.Number - 1] is not null, $"effect {step.Number} is used but not there");
                    break;
            }
        }

        // Every effect works on lights that are there: a group with lights, or lights of the plan.
        foreach (Effect effect in content.Effects.OfType<Effect>())
        {
            if (effect.Group is int group)
                Assert.Contains(stage.Groups, other => other.Id == group && other.Lights.Length > 0);
            else
                Assert.All(effect.Lights, light => Assert.Contains(stage.Lights, other => other.Id == light));
        }

        // What the controls of a console drive is there too.
        foreach (ConsoleTarget target in _desk.ConsolePlan.Pages.SelectMany(page => page.Controls).SelectMany(control => control.Targets))
        {
            switch (target.Kind)
            {
                case ConsoleTarget.MemoryKind or ConsoleTarget.SequenceKind:
                    Assert.True(Stored(target.Number), $"the console uses memory {target.Number}, which is empty");
                    break;
                case ConsoleTarget.FixtureKind:
                    Assert.Contains(stage.Lights, light => light.Id == target.Number);
                    break;
                case ConsoleTarget.GroupKind:
                    Assert.Contains(stage.Groups, group => group.Id == target.Number && group.Lights.Length > 0);
                    break;
                case ConsoleTarget.EffectKind or ConsoleTarget.EffectSpeedKind or ConsoleTarget.EffectSizeKind or ConsoleTarget.EffectSpreadKind:
                    Assert.True(content.Effects[target.Number - 1] is not null, $"the console uses effect {target.Number}, which is not there");
                    break;
                case ConsoleTarget.PageKind:
                    Assert.InRange(target.Number, 1, _desk.ConsolePlan.Pages.Length);
                    break;
            }
        }

        // The memory keys of the independents the example chose (not those where a new desk has them).
        IEnumerable<int> chosen = content.MemoryIndependents.Take(ShownMemoryKeys).Where((memory, key) => memory != key + 1);
        Assert.All(chosen, memory => Assert.True(Stored(memory), $"memory key on memory {memory}, which is empty"));

        for (int memory = 1; memory <= Desk.MemoryCount; memory++)
        {
            if (Stored(memory))
                Assert.False(string.IsNullOrEmpty(content.MemoryNotes[memory - 1]), $"memory {memory} has no note");
        }
    }

    [Fact]
    public void TheTheatreShowShowsEveryKindOfThingOfMemories()
    {
        _store.OpenExample("8 A theatre show");
        ProjectContent content = _desk.GetProject().Content;
        Sequence[] sequences = content.Sequences.OfType<Sequence>().ToArray();
        StackStep[] stack = _desk.GetStack().Steps;

        Assert.True(content.Looks.Count(look => look is not null) >= 5, "a few looks");
        Assert.True(sequences.Length >= 5, "a few sequences");
        Assert.Contains(sequences, sequence => sequence.Random);
        Assert.Contains(sequences, sequence => !sequence.Loop);
        Assert.Contains(sequences, sequence => sequence.Speed > 1);
        Assert.Contains(sequences, sequence => sequence.Speed < 1);
        Assert.Contains(sequences, sequence => sequence.Steps.Any(step => step.Target == Step.Channel));
        Assert.Contains(sequences, sequence => sequence.Steps.Any(step => step.Target == Step.Memory));

        Assert.Contains(content.ChannelNotes, note => note.Contains(SecondLine));
        Assert.Contains(content.MemoryNotes, note => note.Contains(' '));   // a memory's name is one line
        Assert.NotEqual(Desk.DefaultIndependents(), content.Independents);
        Assert.NotEqual(Desk.DefaultMemoryIndependents(), content.MemoryIndependents);

        Assert.Contains(stack, step => step.Target == Step.Channel);
        Assert.Contains(stack, step => step.Target == Step.Memory);
        Assert.Contains(stack, step => step.Wait > 0); // goes on by itself
        Assert.Contains(stack, step => !step.Cue.EndsWith(".0", StringComparison.Ordinal)); // put in between
        Assert.NotNull(content.StagePicture);
    }

    [Fact]
    public void TheMovingHeadsComeFromTheFixtureLibrary()
    {
        _store.OpenExample("4 Moving heads");
        FixtureType head = Assert.Single(_desk.Stage.Types);

        Assert.Equal("american-dj/inno-pocket-spot", head.Source);
        Assert.Equal("PTXXSDXXX", string.Concat(head.Channels.Select(channel => channel.Code)));
        Assert.Equal(2, _desk.Stage.Lights.Count(light => light.Type == head.Id));
    }

    [Fact]
    public void TheConcertIsPlayedFromTheConsoleAlone()
    {
        _store.OpenExample("9 A concert");
        ConsolePage[] pages = _desk.ConsolePlan.Pages;
        ConsoleControl[] controls = [.. pages.SelectMany(page => page.Controls)];
        static string[] Sorted(IEnumerable<string> words) => [.. words.Distinct().Order(StringComparer.Ordinal)];

        // No cues: the show is played live, from pages for any song (by hand, by presets for the lights chosen, and
        // by its mood and speed), two for the heads, sound to light, the set, and the house.
        Assert.Empty(_desk.GetStack().Steps);
        Assert.Equal(["Busk", "Presets", "Moods", "Heads", "Motions", "Music", "Songs", "House"], pages.Select(page => page.Name));

        // Every kind of control, every way a button plays, every clock, and faders of the effects and the tempo.
        Assert.Equal(Sorted(ConsoleControl.Kinds), Sorted(controls.Select(control => control.Kind)));
        Assert.Equal(
            Sorted([ConsoleControl.Toggle, ConsoleControl.Flash, ConsoleControl.Solo, ConsoleControl.Beat]),
            Sorted(controls.Where(control => control.Kind == ConsoleControl.ButtonKind).Select(control => control.Mode)));
        Assert.Equal(
            Sorted([ConsoleControl.Time, ConsoleControl.Since, ConsoleControl.Countdown]),
            Sorted(controls.Where(control => control.Kind == ConsoleControl.ClockKind).Select(control => control.Show)));
        Assert.Superset(
            new HashSet<string> { ConsoleTarget.GroupKind, ConsoleTarget.MasterKind, ConsoleTarget.RateKind, ConsoleTarget.EffectSpeedKind, ConsoleTarget.EffectSizeKind, ConsoleTarget.EffectSpreadKind },
            controls.Where(control => control.Kind is ConsoleControl.SliderKind or ConsoleControl.KnobKind).SelectMany(control => control.Targets).Select(target => target.Kind).ToHashSet());

        // One look at a time in the whole console: the group of the looks reaches over five pages, its clock over four.
        Assert.Equal(5, pages.Count(page => page.Controls.Any(control => control.Kind == ConsoleControl.ButtonKind && control.Group == "Looks")));
        Assert.Equal(4, pages.Count(page => page.Controls.Any(control => control.Kind == ConsoleControl.ClockKind && control.Group == "Looks")));

        // Moods: a key for every mood and speed, a sequence played once that stays on: a whole look first, then on
        // top of it where the heads point and their movement.
        ConsoleControl[] scenes = [.. pages.Single(page => page.Name == "Moods").Controls
            .Where(control => control.Kind == ConsoleControl.ButtonKind && control.Group == "Looks")];
        Assert.Equal(12, scenes.Length);
        Dictionary<int, Sequence> sequences = _desk.GetSequences();
        Effect[] effects = _desk.GetEffects();
        foreach (ConsoleControl scene in scenes)
        {
            Sequence sequence = sequences[scene.Targets[0].Number];
            Assert.False(sequence.Loop);
            Assert.Equal(Step.Memory, sequence.Steps[0].Target);
            Assert.All(sequence.Steps.Skip(1), step => Assert.True(step.Add));
            Assert.Contains(sequence.Steps, step => step.IsEffect && effects.Single(effect => effect.Number == step.Number).IsMovement);
        }

        // Motions: the movements of the heads and their colors, each on its own. Eight movements around a center of
        // their own (so that they need no position first), one at a time; the colors one at a time with those of Heads.
        ConsoleControl[] motions = [.. pages.Single(page => page.Name == "Motions").Controls.Where(control => control.Group == "Motions")];
        Assert.Equal(8, motions.Length);
        Assert.All(motions, motion => Assert.True(effects.Single(effect => effect.Number == motion.Targets[0].Number) is { IsMovement: true, CenterPan: not null }));
        Assert.Equal(["Heads", "Motions"], pages.Where(page => page.Controls.Any(control => control.Group == "Head colors")).Select(page => page.Name));

        // Doors open starts the countdown to the show.
        ConsoleControl doors = Assert.Single(controls, control => control.Label == "Doors open");
        Assert.Contains(controls, control => control.Show == ConsoleControl.Countdown && control.Group == doors.Group);

        // Presets: a Stage to choose lights on, and keys that give the chosen lights a color, a position or an effect
        // of the project; a stop ends the effects given to them. PULSE is at hand there too.
        ConsolePage busk = pages.Single(page => page.Name == "Presets");
        Assert.Single(busk.Controls, control => control.Kind == ConsoleControl.StageKind);
        ConsolePreset[] presets = _desk.ConsolePlan.Presets;
        Assert.Equal(Sorted(ConsolePreset.Kinds), Sorted(presets.Select(preset => preset.Kind)));
        Assert.All(presets.Where(preset => preset.Kind == ConsolePreset.EffectKind), preset => Assert.Contains(effects, effect => effect.Number == preset.Effect));
        ConsoleTarget[] given = [.. busk.Controls.SelectMany(control => control.Targets).Where(target => target.Kind == ConsoleTarget.PresetKind)];
        Assert.Equal(presets.Select(preset => preset.Number), given.Select(target => target.Number).Distinct().Order());
        Assert.Contains(busk.Controls, control => control.Targets.Any(target => target.Key == "master.pulse"));

        // The heads never tilt past 95 % nor below 8 %, whatever moves them. At rest they face the stage at the singer's
        // height, so that a movement without a center of its own (Circle, Fan, Eights) goes round there, not round the
        // corner of their range (the owner found Circle cut there, 2026-12-23).
        Assert.All(_desk.GetProject().Content.Stage!.Lights.Take(4), head => Assert.Equal((8, 95), (head.TiltLow, head.TiltHigh)));
        Assert.All(_desk.GetProject().Content.Stage!.Lights.Take(4), head => Assert.Equal((50, 78), (head.HomePan, head.HomeTilt)));

        // Beat flash: an effect that lets the light of the chosen lights through for a quarter of every beat, given as
        // a preset (the owner's choice, 2026-12-23).
        ConsolePreset flash = Assert.Single(presets, preset => preset.Name == "Beat flash");
        Assert.True(effects.Single(effect => effect.Number == flash.Effect) is { Kind: Effect.IntensityKind, Shape: "pulse", Beats: 1.0, Duty: 25, Blend: Effect.MaskBlend });

        // The stage in 3D (the owner's word, 2026-12-23): its trusses, every light placed in 3D, and the positions with a
        // place of each head, aimed at the spots of the rig their names say.
        StagePlan plan = _desk.Stage;
        Assert.Equal(["Back truss", "Front truss", "Left tower", "Right tower"], plan.Trusses.Select(truss => truss.Name));
        Assert.All(plan.Lights, light => Assert.All(light.Places, place => Assert.True(place.HasThreeD, light.Name)));
        Assert.All(
            presets.Where(preset => preset.Kind == ConsolePreset.PositionKind && preset.Name != "Center"),
            preset => Assert.Equal([1, 2, 3, 4], preset.Heads.Select(head => head.Light)));

        // Music: Sound to light of the PC's default input, on any PC, and buttons that flash on every beat, every 2nd
        // and every 4th, the white ones one at a time.
        Assert.All(_desk.ConsolePlan.SoundToLights, music => Assert.Equal("", music.Input));
        ConsoleControl[] beats = [.. controls.Where(control => control.Mode == ConsoleControl.Beat)];
        Assert.Equal([1, 2, 4], beats.Select(beat => beat.Every).Distinct().Order());
        Assert.Equal(3, beats.Count(beat => beat.Group == "White"));
    }

    [Fact]
    public void TheShortcutsOfAnExampleAreForTheKeysOfItsConsole()
    {
        // A file of Export with the Keyboard part only, which Import takes: the shortcuts belong to the device, not to the project.
        string[] files = [.. Directory.EnumerateFiles(Path.Combine(Examples, "shortcuts"), "*.json")];
        Assert.NotEmpty(files);
        foreach (string file in files)
        {
            string name = Path.GetFileNameWithoutExtension(file);
            using JsonDocument document = JsonDocument.Parse(File.ReadAllText(file));
            JsonElement root = document.RootElement;
            Assert.Equal("lumenet-export", root.GetProperty("format").GetString());
            Assert.Equal(1, root.GetProperty("version").GetInt32());
            Assert.Equal(name, root.GetProperty("name").GetString());
            Assert.Equal(["format", "version", "name", "keyboard"], root.EnumerateObject().Select(property => property.Name));

            _store.OpenExample(name);
            ConsoleControl[] buttons = [.. _desk.ConsolePlan.Pages.SelectMany(page => page.Controls).Where(control => control.Kind == ConsoleControl.ButtonKind)];
            JsonProperty[] shortcuts = [.. root.GetProperty("keyboard").GetProperty("shortcuts").EnumerateObject()];
            Assert.NotEmpty(shortcuts);
            foreach (JsonProperty shortcut in shortcuts)
            {
                Match key = Regex.Match(shortcut.Name, "^console\\.([0-9]+)$");
                Assert.True(key.Success && buttons.Any(button => button.Id == int.Parse(key.Groups[1].Value)), $"{name}: {shortcut.Name} is no button of its console");
                Assert.False(string.IsNullOrEmpty(shortcut.Value.GetString()), $"{name}: {shortcut.Name} has no keys");
            }

            Assert.Equal(shortcuts.Length, shortcuts.Select(shortcut => shortcut.Value.GetString()).Distinct().Count());
        }
    }

    [Fact]
    public void ThePatchExamplePutsLightsOfBothListsOnTwoUniversesAndSomeAtSeveralPlacesOfThePlanInThreeD()
    {
        _store.OpenExample("3 Patch and stage");
        StagePlan stage = _desk.Stage;
        StageLight Light(string name) => stage.Lights.Single(light => light.Name == name);

        // Two universes, the LED bars in the second; no light covers another's channels.
        Assert.Equal(2, _desk.GetProject().Content.Universes);
        Assert.Equal([513, 525], new[] { Light("Bar left").Address, Light("Bar right").Address });
        var taken = new HashSet<int>();
        foreach (StageLight light in stage.Lights)
        {
            for (int channel = light.Address; channel < light.Address + light.Channels.Length; channel++)
                Assert.True(taken.Add(channel), $"channel {channel} is covered twice");
        }

        // Lights of both lists built into Lunet: the Open Fixture Library and QLC+.
        Assert.Contains(stage.Types, type => !type.Source.StartsWith("qlcplus:", StringComparison.Ordinal));
        Assert.Contains(stage.Types, type => type.Source.StartsWith("qlcplus:", StringComparison.Ordinal));
        Assert.All(stage.Types, type => Assert.Contains(stage.Lights, light => light.Type == type.Id));

        // Two pars on one dimmer each, four lamps of the house light on one, and a spare par in the patch only.
        Assert.Equal(2, Light("Front left").Places.Length);
        Assert.Equal(2, Light("Front right").Places.Length);
        Assert.Equal(4, Light("House light").Places.Length);
        Assert.Empty(Light("Spare par").Places);
        Assert.Equal(8, stage.Lights.Select(light => light.Mark).Distinct().Count()); // all eight colors

        // The rig in 3D: the heads and pars hang on the back truss on chains, the front lights on the front truss on
        // towers, the house light under the roof, the LED bars stand on a truss on the floor of the stage.
        Assert.Equal(["Back truss", "Front truss", "Floor truss"], stage.Trusses.Select(truss => truss.Name));
        Assert.Equal([Truss.Chains, Truss.Towers, Truss.Floor], stage.Trusses.Select(truss => truss.Support));
        Assert.All(new[] { "Head left", "Par 1", "Par 4" }, name => Assert.Equal((1, StageLight.Hanging), (Light(name).Places[0].Truss ?? 0, Light(name).Places[0].Hang)));
        Assert.All(Light("Front left").Places, place => Assert.Equal(2, place.Truss));
        Assert.All(Light("House light").Places, place => Assert.Equal((6.0, -90), (place.Height ?? 0, place.Tilt ?? 0)));
        Assert.Equal((3, (string?)null, 0.29), (Light("Bar left").Places[0].Truss ?? 0, Light("Bar left").Places[0].Hang, Light("Bar left").Places[0].Height ?? 0));
        Assert.Contains("\"version\": 25", ProjectFormat.WriteText(_desk.GetProject().Content), StringComparison.Ordinal);
    }

    [Fact]
    public void TheLayeredEffectsExampleShowsEffects2OnLightsOfCellsAndOnHeadsFromTheLibrary()
    {
        _store.OpenExample("5 Effects");
        Effect[] effects = _desk.GetEffects();
        StagePlan stage = _desk.Stage;
        Effect[] layers = [.. effects.SelectMany(effect => effect.AllLayers)];

        // Lights of cells only (no dimmer), and heads from the library with the attributes the effects move.
        Assert.Contains(stage.Lights, light => light.Channels == string.Concat(Enumerable.Repeat("RGB", 16)));
        Assert.Contains(stage.Lights, light => light.Channels == string.Concat(Enumerable.Repeat("RGBW", 8)));
        Assert.Equal("Auro Spot Z300", Assert.Single(stage.Types).Model);

        // Something of each step of Effects 2.
        Assert.True(effects.Count(effect => effect.Layers.Length > 0) >= 10);
        Assert.Contains(layers, layer => layer.Blend == Effect.MaskBlend);
        Assert.Contains(layers, layer => layer.Blend == Effect.AddBlend && layer.IsMovement);
        Assert.Contains(layers, layer => layer.Shape is "fire" or "rain" or "checker" or "spiral" or "wipe");
        Assert.Contains(effects, effect => effect.Shape == "drawn" && effect.Points.Length >= 6);
        Assert.Contains(effects, effect => effect.Run == Effect.Bounce);
        Assert.Contains(layers, layer => layer.Follows != "");
        Assert.Equal(
            ["focus", "frost", "gobo", "goborotation", "prism", "strobe", "zoom"],
            layers.Where(layer => layer.IsAttribute).Select(layer => layer.Attribute).Distinct().Order(StringComparer.Ordinal));

        // Every intensity on an attribute finds its channel on the heads.
        foreach (Effect layer in layers.Where(layer => layer.IsAttribute))
            Assert.Equal(4, EffectRig.Of(stage, layer).Targets.Count(target => target.Attribute >= 0));

        // The console plays every effect, on two pages; every effect starts and goes out again.
        int[] played = [.. _desk.ConsolePlan.Pages.SelectMany(page => page.Controls).SelectMany(control => control.Targets)
            .Where(target => target.Kind == ConsoleTarget.EffectKind).Select(target => target.Number).Distinct().Order()];
        Assert.Equal(effects.Select(effect => effect.Number), played);
        Assert.Equal(["Wall and PARs", "Heads"], _desk.ConsolePlan.Pages.Select(page => page.Name));
        foreach (Effect effect in effects)
        {
            byte[] before = _desk.GetOutput();
            _desk.SetEffectControl(effect.Number, "level", 100);
            Assert.True(_desk.GetEffectPlayback(effect.Number).Running);
            _desk.SetEffectControl(effect.Number, "level", 0);
            Assert.Equal(before, _desk.GetOutput());
        }
    }

    [Fact]
    public void TheSoundsExampleBringsItsFilesAndShowsWhatASoundCanDo()
    {
        var soundFiles = new SoundStore(Path.Combine(_folder.FullName, "store"));
        var store = new ProjectStore(_desk, _folder.FullName, Examples, soundFiles);
        store.OpenExample("6 Sounds and cues");
        Sound[] sounds = _desk.GetSounds();

        // every file comes from the folder beside the example into the desk program's sounds, and plays
        Assert.All(sounds, sound => Assert.NotNull(soundFiles.InfoOf(sound.Hash)));
        Assert.All(sounds, sound => Assert.True(sound.Seconds > 1, $"sound {sound.Number} is {sound.Seconds} s long"));
        Assert.Contains(sounds, sound => sound.Loop && sound.FadeIn > 0 && sound.FadeOut > 0);
        Assert.Contains(sounds, sound => sound.Decibels < 0);   // quieter than its file
        Assert.Contains(sounds, sound => sound.Pan != 0);
        Assert.Contains(sounds, sound => sound.Pitch != 0);
        Assert.Contains(sounds, sound => sound.Speed != 1);
        Assert.Contains(sounds, sound => sound.Echo > 0);
        Assert.Contains(sounds, sound => sound.Reverb > 0);

        // one file played two ways: the same thunder, near and far
        Assert.Contains(sounds.GroupBy(sound => sound.Hash), same => same.Count() > 1);

        // the waves of the files can be drawn
        Assert.All(sounds, sound => Assert.Contains(soundFiles.WaveOf(sound.Hash)!.Peaks, peak => peak > 100));
    }

    [Fact]
    public void TheShowOfSoundsInTheStackLetsTheRainFallThroughFourScenes()
    {
        var time = new ManualTime();
        var desk = new Desk(time);
        var soundFiles = new SoundStore(Path.Combine(_folder.FullName, "store"));
        new ProjectStore(desk, _folder.FullName, Examples, soundFiles).OpenExample("6 Sounds and cues");
        StackStep[] stack = desk.GetStack().Steps;
        Assert.All(desk.GetSounds(), sound => Assert.NotNull(soundFiles.InfoOf(sound.Hash)));
        Assert.Contains(stack, step => step.Target == Step.SoundTarget && step.Continue);
        Assert.Contains(stack, step => step.Target == Step.SoundTarget && step.Add && !step.Continue);
        Assert.Contains(stack, step => step.Target == Step.Release && stack.Any(other => other.Id == step.Number && other.Continue));
        Assert.Contains(stack, step => step.Target == Step.EffectTarget);

        bool Plays(int sound) => desk.GetSoundPlayback(sound).Playing;
        void Go(bool live = false)
        {
            if (live)
                desk.SetStackLive(true);
            else
                desk.StackNext();
            time.Pass(15);   // every fade and release of a scene is over
            desk.Tick();
        }

        Go(live: true);   // 1.0 Night, 1.1 the music
        Assert.True(Plays(1));
        Go();             // 2.0 the rain
        Go();             // 3.0 Storm, 3.1 the wind, 3.2 the lightning, 3.3 the thunder
        Assert.True(Plays(1) && Plays(2) && Plays(3) && Plays(4));
        Go();             // 4.0 the music is released
        Assert.False(Plays(1));
        Go();             // 5.0 Church, 5.1 the wind is released, 5.2 the bell
        Assert.True(Plays(2) && Plays(6));
        Assert.False(Plays(3));
        Go();             // 6.0 Morning, 6.1 the rain is released
        Assert.False(Plays(2));
        Assert.Equal(255, desk.GetOutput()[0]);   // the front of Morning at full
    }

    [Fact]
    public void TheCuesOnTheMusicComeAtItsMomentsAndTheHazeIsSkipped()
    {
        var time = new ManualTime();
        var desk = new Desk(time);
        var player = new PretendSoundPlayer();
        desk.UseSoundPlayer(player);
        var soundFiles = new SoundStore(Path.Combine(_folder.FullName, "store"));
        new ProjectStore(desk, _folder.FullName, Examples, soundFiles).OpenExample("7 Cues on the music");
        StackStep[] stack = desk.GetStack().Steps;
        Sound music = Assert.Single(desk.GetSounds());
        Assert.NotNull(soundFiles.InfoOf(music.Hash));
        Assert.Equal([8, 16, 24, 26, 27, 28, 36], stack.Where(step => step.At is not null).Select(step => step.At!.Seconds));
        Assert.All(stack.Where(step => step.At is not null), step => Assert.Equal(music.Number, step.At!.Sound));
        Assert.True(music.Seconds > 36, "the music lasts past its last moment");
        Assert.Equal("1.2", Assert.Single(stack, step => step.Disabled).Cue);

        string Current() => stack.Single(step => step.Id == desk.GetPlayback().Stack.CurrentId).Cue;
        void MusicAt(double seconds)
        {
            player.Position[music.Number - 1] = seconds;
            time.Pass(0.2);
            desk.Tick();
        }

        desk.SetStackLive(true);   // 1.0, the intro: up in 2 seconds, then it waits for GO
        time.Pass(2.5);
        desk.Tick();
        Assert.Equal("1.0", Current());
        desk.StackPlay();          // 1.1 starts the music; 1.2, the haze, is skipped
        MusicAt(0.5);
        Assert.Equal("1.1", Current());
        MusicAt(8);
        Assert.Equal("2.0", Current());
        MusicAt(16);
        MusicAt(16.2);
        MusicAt(16.4);             // 3.0, up in 0.2 seconds, and after its wait of 0.1 the chase of 3.1
        Assert.Equal("3.1", Current());
        MusicAt(26.1);             // past the break (24): straight to the flash of 26
        Assert.Equal("4.1", Current());
        MusicAt(27);
        Assert.Equal("4.2", Current());
        MusicAt(28);
        MusicAt(28.2);             // the finale, and by itself the pulse of 5.1
        Assert.Equal("5.1", Current());
        MusicAt(36);
        Assert.Equal("6.0", Current());
        MusicAt(39);               // the end of the music: 7.0 waits for GO
        Assert.Equal("6.0", Current());
    }

    private static string WithoutCarriageReturns(string text) => text.Replace("\r\n", "\n", StringComparison.Ordinal);
}
