using System.Text.Encodings.Web;
using System.Text.Json;

namespace DmxBox.Server.Projects;

/// <summary>
/// Reads and writes project files: JSON that lists the memories that hold a look or a
/// sequence, the stack, the notes under the faders, and the channels of the independent keys.
/// </summary>
/// <remarks>
/// <code>
/// {
///   "format": "lumenet-project",
///   "version": 4,
///   "notes": "&lt;div&gt;Cue 1 &lt;b&gt;on the house lights out&lt;/b&gt;&lt;/div&gt;",
///   "memories": [
///     { "number": 1, "levels": { "5": 255, "6": 128 } }
///   ],
///   "channelNotes": { "5": "Front left" },
///   "memoryNotes": { "1": "Blue wash" },
///   "independents": [ 1, 2, 3, ... 32 ],
///   "memoryIndependents": [ 1, 2, 3, ... 32 ],
///   "sequences": [
///     { "number": 2, "loop": true, "random": false, "speed": 1, "steps": [
///       { "target": "channel", "number": 5, "value": 255, "up": 1, "wait": 0.5, "down": 1 } ] }
///   ],
///   "stack": [
///     { "cue": "1.0", "target": "memory", "number": 1, "value": 255, "up": 2, "wait": 0, "down": 2 }
///   ],
///   "stage": { "width": 16, "depth": 10, "lights": [
///     { "name": "LED bar", "address": 30, "channels": "RGBRGBRGBRGB", "x": 8, "y": 1, "angle": 0,
///       "shape": "square", "width": 4, "depth": 1 },
///     { "name": "Back blue 1", "address": 6, "channels": "D", "color": "#2060ff", "x": 2, "y": 1.5, "angle": 0,
///       "shape": "round", "width": 1, "depth": 1 } ],
///     "picture": "data:image/jpeg;base64,...", "pictureOpacity": 0.6, "pictureOver": "stage" }
/// }
/// </code>
/// "notes" are the notes of the project, instructions for the show, see <see cref="ProjectNotes"/>.
/// They are there only for a project that has some, and a reader that does not know them passes
/// over them, so they needed no new version. Files that earlier versions of the program wrote can
/// have "settings", the layout and the keyboard shortcuts of the UI on the PC; those belong to each
/// device now, and the reader passes over them.
/// "stage" is the stage plan, see <see cref="StagePlan"/>; it came without a new version too. A
/// file without it has an empty stage. A light without "shape", "width" and "depth" is
/// round and one square big; a plan without "picture" has none. A plan can also list "types",
/// the kinds of lights from the fixture library with the names of their channels, and "groups"
/// of lights; a light names its kind ("type") and a group its lights by their place in the
/// file's lists, counted from 1, and a light with a "limit" gives at most that many per cent.
/// A light or a group can have a "note", the one under its key on the Fixtures page.
/// All of these are written only when they are there, so files without them stay as they were.
/// A step of a sequence or of the stack can also stand for a "fixture" or a "group", named by its
/// place in those lists (0 for one that is gone), with a "color".
/// "outputs" are the outputs besides the boxes, see <see cref="OutputPlan"/>: Art-Net nodes, sACN
/// and DMX USB interfaces, each with a "kind", a "target" and its "ports" (a "universe" of the
/// project and an "address": the Port-Address of Art-Net, the universe of sACN), and a "network"
/// and a "priority" where they are not automatic and 100. They are written only for a project
/// that has some, and an older program passes over them, so they needed no new version either.
/// The notes and the independents may be missing: then there are no notes, and the keys are
/// on channels 1 to 32 and memories 1 to 32. That keeps the files from before these existed
/// readable. Version 2 added the sequences and the stack; a file of version 1 has neither, and
/// is still read. A sequence that does not say whether it loops is played in a loop, one that
/// does not say "random" in turn, and one without a speed at speed 1. Version 4 has 32 keys for
/// channels and 32 for memories among the independents; version 3 had 10 of each, versions 1
/// and 2 had 16 keys for channels and none for memories. The keys an older file does not have
/// are where they are on a new desk: key 11 on channel 11, and so on.
/// Version 6 has steps of the stack that add ("add": true) and releases ("target": "release",
/// "number": 0, "releases": "2.0", the number of the step it takes down). An older program would
/// play a step that adds as one that does not, and cannot read a release; so a file with either
/// says version 6, which an older program refuses with a clear message, and a file without them
/// still says version 5, which it reads.
/// Version 7 has "effects" (see <see cref="Effect"/>; their lights and groups named by their
/// places in the plan's lists, like the steps), the "effectIndependents" and steps of the stack
/// that play an effect ("target": "effect", "number": 3). An older program would drop the effects
/// unsaid when it saves, so a file with effects, such steps or effect keys bound otherwise than on a
/// new desk says version 7, and one without them stays version 5 or 6.
/// Version 8 has sequences whose steps add ("add": true), release ("target": "release", "number":
/// the step it takes down, counted from 1 in the sequence, 0 for none) or play an effect. Versions 6
/// and 7 have these in the stack only: a program that reads them would play such a sequence wrong
/// (a step that adds as one that does not) or refuse it with a message about the stack. So a file
/// with such a sequence says version 8, and one without stays as it was.
/// Version 9 has "sounds" (see <see cref="Sound"/>): music and sound effects, each with its "file"
/// (in the folder beside the project's file: "Show sounds" beside "Show.json") and its "hash"; and
/// steps of the stack and of sequences that play a sound ("target": "sound", "number": 3), which can
/// play on through the steps after them ("continue": true); and steps that are skipped ("disabled":
/// true), of the stack and of sequences. An older program would drop the sounds unsaid when it saves,
/// cannot read the steps of sounds and would play a skipped step, so a project with any of them says
/// version 9.
/// Version 10 has cues of the stack that come at a moment of a sound ("at": { "sound": 3, "seconds":
/// 31.25 }, see <see cref="Step.At"/>). An older program would let them wait for GO and drop the
/// moments when it saves, so a project with one says version 10, and one without stays as it was.
/// Version 11 has cues of the stack whose sound plays unheard ("muted": true, see <see cref="Step.Muted"/>).
/// An older program would play them aloud, so a project with one says version 11.
/// Version 12 has a "console" (see <see cref="ConsolePlan"/>): "pages", each with a "name" and its
/// "controls", each with its "id", "kind", place ("x", "y", "width", "height") and what it drives
/// ("targets": a "kind" and a "number", a light or a group by its place in the plan's lists as in the
/// steps, a key of the desk by its "key"), and what its kind has besides ("label", "color", "mode",
/// "group", "colors", "show", "seconds", "size"). An older program would drop the console unsaid when
/// it saves, so a project with one says version 12.
/// Version 13 has outputs of the kind "opendmx" (an Open DMX USB at a serial port, see
/// <see cref="OutputPlan.OpenDmx"/>), console controls of the kind "music" (Sound to light, see
/// <see cref="ConsoleControl.MusicKind"/>, with its "input" and "tempo"), buttons of the mode "beat" (with
/// "every" and "music") and clocks whose "click" or "hold" is false. An older program cannot read them, so a
/// project with one says version 13, and one without stays as it was.
/// Version 14 has up to 16 "universes", and memories, effects and sounds numbered up to 512 (before: 8
/// universes, 128 memories, 64 effects and 64 sounds); a project that uses more says version 14 (see
/// ProjectFormat.Limits.cs).
/// Version 15 has the effects of Effects 2: an effect that adds, masks or subtracts ("blend"), the
/// patterns "wipe", "checker", "spiral", "fire" and "rain", the movements "square", "triangle",
/// "lissajous" (with its "swings") and "drawn" (with its "points" and "smooth"), a movement's "width",
/// "height" and "rotation", any effect's "run" ("bounce"), "times" and "offset", the intensities
/// "triangle", "steps" and "smooth", an intensity on an "attribute" (like "zoom") with its "range", the
/// "layers" of an effect (each like an effect without a "number", "name" or "speed", with its
/// "speedFactor"), and an effect or a layer that follows the sound ("follows", "input", "changes",
/// "depth"). An older program would play them wrong or refuse them with a message about the effect, so a
/// project with one says version 15.
/// Version 16 has layers that are switched off ("disabled": true on a layer, or on an effect whose own layer
/// is off). An older program would play them, so a project with one says version 16.
/// Version 17 has sounds louder than their files: a "decibels" over 0, up to 10. An older program refuses
/// them, so a project with one says version 17.
/// Version 18 has effects that run on the beat of the tempo ("beats": the beats a cycle lasts). An older
/// program would run them at their speed, so a project with one says version 18.
/// Version 19 has lights at no place or at several places of the stage plan: every light of its plan has
/// "places", a list of places like the one a light had in itself before. An older program cannot read
/// them, so a project with such a light says version 19; when it reads an older file, lights of the same
/// kind on the same channels, with the same color and limit, become one light at all their places (see
/// ProjectFormat.Copies.cs).
/// Version 20 has console pages of their own size: a page's "columns" and "rows" (squares across and down)
/// when they are not 16 and 10. An older program would lay the page out on 16 by 10 and refuse controls
/// beyond it, so a project with such a page says version 20.
/// Version 21 has lights whose pan or tilt is held between limits of their own ("panLow", "panHigh", "tiltLow",
/// "tiltHigh", in per cent, written only for such a light). An older program would let a head point anywhere,
/// into the audience too, so a project with such a light says version 21. So does a console with presets
/// (its "presets": colors, positions and effects that its buttons give the lights chosen on its Stage), a
/// Stage control or a button of a preset, which an older program does not know.
/// Version 22 has a kind of light with a channel that gives light only up to a value of its own ("top" of the
/// channel: a dimmer whose brightness ends at 136, above which the light runs programs of its own). An older
/// program would send that channel to full and take the light out of its brightness, so a project with such a
/// kind of light says version 22.
/// Version 23 has a muted step of a sequence ("muted" on a step of a sound: it plays unheard, and its timing stays).
/// An older program refuses such a step, so a project with one says version 23. The numbers of a sequence's steps
/// ("cue", like "2.1", as the stack's cues have them) need no version: they are written only where they are not
/// those of their places, and an older program numbers the steps by their places, in the same order.
/// Version 24 has heads that rest at a home of their own ("homePan", "homeTilt", in per cent, written only for a
/// head whose pan or tilt rests anywhere but at 0). An older program would leave them at 0, so that a head hung to
/// face the audience in the middle of its range would turn away; a project with such a head says version 24.
/// Version 25 has the rig in 3D: trusses ("trusses" of the stage), a stage that stands higher or lower than 0.6 m
/// ("stageHeight"), a light's beam and a head's reach ("beam", "panRange", "tiltRange") and places with a height, a way
/// of hanging, a vertical angle, a stand or a truss ("height", "hang", "tilt", "stand", "truss", in the listed places).
/// An older program would drop all of it, so a project with any of it says version 25.
/// Version 26 has an effect on the beat that begins on the next beat or on its next cycle ("begin"), a preset of the
/// console that releases the lights ("kind": "release"), and a position preset with a place of its own for each head
/// ("heads": the light, and its pan and tilt in 16 bits). An older program would start such an effect at once, off the
/// beat, refuse such a preset, or point every head the same way, so a project with any of it says version 26.
/// Version 27 has a cue of the stack whose heads glide where it points them ("move", in seconds). An older program
/// would let them jump at GO, so a project with such a cue says version 27.
/// Version 28 has a cue of the stack with a text of its own ("text", what it is called on). An older program would
/// lose it at the next save, so a project with such a cue says version 28.
/// Version 29 has a moving head whose pan or tilt turns the other way round, or whose two swap ("panInvert",
/// "tiltInvert", "swapPanTilt"), a channel of a light with a curve ("curves": a switch or a floor), or a cue of the stack
/// that goes with the cue before ("with"). An older program would send them as they are, or play such a cue on a GO of
/// its own, so a project with any of it says version 29.
/// Version 30 has inputs ("inputs": what another console sends by Art-Net or sACN, each into a universe of the project,
/// where it mixes with the desk's light, highest wins). An older program would lose them at the next save, so a project
/// with any says version 30.
/// </remarks>
internal static partial class ProjectFormat
{
    /// <summary>What a project file says it is, in its "format".</summary>
    public const string FormatName = "lumenet-project";

    // The newest version this program reads, and the one it writes for a project with inputs (see the remarks). Version 29
    // has a head turned round or a channel with a curve; version 28 has a cue with a text of its own; version 27 has a cue whose heads glide; version 26 has an effect that begins on the next beat or cycle; version 25 has the rig in 3D; version 24 has a head that rests at a home of its own; version 23 has a muted step of a sequence; version 22 has a kind of light with a channel that gives light only up to a value of its own; version 21 has a light whose pan or tilt is
    // held between limits, or presets on the console. Version 20 has a console page of its own size; version 19 has a light at no place or at several of the plan; version 18 has an effect on the beat; version 17 has a sound louder than its file; version 16 has a layer of an effect that is switched off; version 15 an effect of Effects 2; version 14 more than 8 universes
    // or a memory, an effect or a sound numbered beyond 128, 64 and 64; version 13 an Open DMX USB, a console's
    // Sound to light, a button of the beat or a clock without its click or hold; version 12 a console; version 11
    // muted cues; version 10 cues at moments of sounds; version 9 sounds; version 8 sequences that add, release
    // or play effects; version 7 effects; version 6 a stack with steps that add or release; version 5 the
    // universes and the boxes.
    private const int CurrentVersion = 30;
    private const int VersionWithTurns = 29;
    private const int VersionWithTexts = 28;
    private const int VersionWithMoves = 27;
    private const int VersionWithBegins = 26;
    private const int VersionWith3D = 25;
    private const int VersionWithHomes = 24;
    private const int VersionWithMutedSequenceSteps = 23;
    private const int VersionWithTops = 22;
    private const int VersionWithLimitsAndPresets = 21;
    private const int VersionWithPageSizes = 20;
    private const int VersionWithPlaces = 19;
    private const int VersionOnTheBeat = 18;
    private const int VersionWithLouderSounds = 17;
    private const int VersionWithLayersOff = 16;
    private const int VersionWithEffects2 = 15;
    private const int VersionWithMoreRoom = 14;
    private const int VersionWithOpenDmx = 13;
    private const int VersionWithConsole = 12;
    private const int VersionWithMuted = 11;
    private const int VersionWithMoments = 10;
    private const int VersionWithSounds = 9;
    private const int VersionWithSequencesLikeTheStack = 8;
    private const int VersionWithEffects = 7;
    private const int VersionWithAddOrRelease = 6;
    private const int VersionWithoutAddOrRelease = 5;

    // The channel keys of the independents in a file of version 1 or 2, and the keys of each
    // kind in a file of version 3.
    private const int FirstIndependentCount = 16;
    private const int ThirdIndependentCount = 10;

    private static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,

        // Notes go into the file as they were typed, so that it stays readable. Without this
        // every letter beyond ASCII would be written as a six-character code instead.
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,

        // "1e999" is no number a project may hold: the file counts as damaged.
        Converters = { new FiniteNumbers() },
    };

    /// <summary>Writes a project file: UTF-8 without a byte order mark, indented.</summary>
    /// <param name="stream">Receives the file.</param>
    /// <param name="project">The looks, the notes and the independents to write.</param>
    public static void Write(Stream stream, ProjectContent project)
    {
        StepPlaces places = StepPlaces.Of(project.Stage);
        bool addsOrReleases = project.Stack.Any(step => step.Step.Add || step.Step.IsRelease);
        bool effects = project.Effects.Any(effect => effect is not null)
            || project.Stack.Any(step => step.Step.IsEffect)
            || !project.EffectIndependents.SequenceEqual(Desk.DefaultEffectIndependents());
        bool sequencesLikeTheStack = project.Sequences.Any(sequence =>
            sequence is not null && sequence.Steps.Any(step => step.Add || !step.GivesLight));
        bool sounds = project.Sounds.Any(sound => sound is not null);
        bool soundKeys = !project.SoundIndependents.SequenceEqual(Desk.DefaultSoundIndependents());
        bool soundSteps = project.Stack.Any(step => step.Step.IsSound || step.Step.Disabled)
            || project.Sequences.Any(sequence => sequence is not null && sequence.Steps.Any(step => step.IsSound || step.Disabled));
        bool moments = project.Stack.Any(step => step.Step.At is not null);
        bool muted = project.Stack.Any(step => step.Step.Muted);
        bool console = project.Console is { Pages.Length: > 0 } or { Presets.Length: > 0 };
        bool openDmx = project.Outputs.Any(output => output.Kind == OutputPlan.OpenDmx);
        bool soundToLight = project.Console?.HasVersion13Parts == true;
        bool newerEffects = project.Effects.Any(effect => effect is { IsNewer: true });
        bool layersOff = project.Effects.Any(effect => effect is { HasLayerOff: true });
        bool louder = project.Sounds.Any(sound => sound is { Decibels: > 0 });
        bool onTheBeat = project.Effects.Any(effect => effect is { OnTheBeat: true });
        bool placesApart = HasPlacesApart(project.Stage);
        bool pageSizes = project.Console?.HasVersion20Parts == true;
        bool axisLimits = project.Stage?.Lights.Any(light => light.HasAxisLimits) == true;
        bool presets = project.Console?.HasVersion21Parts == true;
        bool tops = project.Stage?.Types.Any(type => type.Channels.Any(channel => channel.Top is not null)) == true;
        bool mutedInSequences = project.Sequences.Any(sequence => sequence is not null && sequence.Steps.Any(step => step.Muted));
        bool homes = project.Stage?.Lights.Any(light => light.HasHome) == true;
        bool threeD = project.Stage?.HasThreeD == true;
        bool version26 = project.Effects.Any(effect => effect is not null && effect.Begin != Effect.BeginNow)
            || project.Console?.HasVersion26Parts == true;
        bool moves = project.Stack.Any(step => step.Step.Move is not null);
        bool texts = project.Stack.Any(step => step.Step.Text is not null);
        bool turns = project.Stage?.Lights.Any(light => light.HasAxisTurns || light.Curves.Length > 0) == true
            || project.Stack.Any(step => step.Step.With);
        bool inputs = project.Inputs.Length > 0;
        int version = inputs ? CurrentVersion
            : turns ? VersionWithTurns
            : texts ? VersionWithTexts
            : moves ? VersionWithMoves
            : version26 ? VersionWithBegins
            : threeD ? VersionWith3D
            : homes ? VersionWithHomes
            : mutedInSequences ? VersionWithMutedSequenceSteps
            : tops ? VersionWithTops
            : axisLimits || presets ? VersionWithLimitsAndPresets
            : pageSizes ? VersionWithPageSizes
            : placesApart ? VersionWithPlaces
            : onTheBeat ? VersionOnTheBeat
            : louder ? VersionWithLouderSounds
            : layersOff ? VersionWithLayersOff
            : newerEffects ? VersionWithEffects2
            : BeyondVersion13(project) ? VersionWithMoreRoom
            : openDmx || soundToLight ? VersionWithOpenDmx
            : console ? VersionWithConsole
            : muted ? VersionWithMuted
            : moments ? VersionWithMoments
            : sounds || soundSteps || soundKeys ? VersionWithSounds
            : sequencesLikeTheStack ? VersionWithSequencesLikeTheStack
            : effects ? VersionWithEffects
            : addsOrReleases ? VersionWithAddOrRelease
            : VersionWithoutAddOrRelease;
        var file = new ProjectFile
        {
            Format = FormatName,
            Version = version,
            Effects = effects ? project.Effects.OfType<Effect>().Select(effect => FileEffect(effect, places)).ToList<ProjectFileEffect?>() : null,
            EffectIndependents = effects ? [.. project.EffectIndependents] : null,
            Sounds = sounds ? project.Sounds.OfType<Sound>().Select(FileSound).ToList<ProjectFileSound?>() : null,
            SoundIndependents = soundKeys ? [.. project.SoundIndependents] : null,
            Universes = project.Universes,
            Boxes = project.Boxes.Length == 0
                ? null
                : project.Boxes.Select(box => new ProjectFileBox { Address = box.Address, Universes = [.. box.Universes] }).ToList<ProjectFileBox?>(),
            Outputs = project.Outputs.Length == 0 ? null : project.Outputs.Select(FileOutput).ToList<ProjectFileOutput?>(),
            Inputs = inputs ? project.Inputs.Select(input => new ProjectFileInput { Kind = input.Kind, Address = input.Address, Universe = input.Universe }).ToList<ProjectFileInput?>() : null,
            Notes = project.Notes.Length == 0 ? null : project.Notes,
            Memories = [],
            ChannelNotes = NotesThatAreNotEmpty(project.ChannelNotes),
            MemoryNotes = NotesThatAreNotEmpty(project.MemoryNotes),
            Independents = project.Independents.ToList(),
            MemoryIndependents = project.MemoryIndependents.ToList(),
            Sequences = [],
            Stack = project.Stack.Select(step => FileStackStep(step, places)).ToList<ProjectFileStep?>(),
            Stage = FileStage(project.Stage, project.StagePicture),
            Console = FileConsole(project.Console, places),
        };

        for (int index = 0; index < project.Looks.Length; index++)
        {
            if (project.Looks[index] is { } look)
                file.Memories.Add(new ProjectFileMemory { Number = index + 1, Levels = LevelsAboveZero(look) });
        }

        for (int index = 0; index < project.Sequences.Length; index++)
        {
            if (project.Sequences[index] is { } sequence)
            {
                file.Sequences.Add(new ProjectFileSequence
                {
                    Number = index + 1,
                    Loop = sequence.Loop,
                    Random = sequence.Random,
                    Speed = sequence.Speed,
                    // their numbers where they are not those of their places (1.0, 2.0 ...), which a file of before means
                    Steps = sequence.Steps
                        .Select(step => FileStep(step, SequenceNumbers.AreThePlaces(sequence.Steps) ? null : step.Cue, places))
                        .ToList<ProjectFileStep?>(),
                });
            }
        }

        JsonSerializer.Serialize(stream, file, Options);
    }

    /// <summary>A project file as text, as <see cref="Write"/> writes it: for Export, which hands it to the UI.</summary>
    /// <param name="project">The project.</param>
    public static string WriteText(ProjectContent project)
    {
        using var stream = new MemoryStream();
        Write(stream, project);
        return System.Text.Encoding.UTF8.GetString(stream.ToArray());
    }

    /// <summary>Reads a project file.</summary>
    /// <param name="stream">The file.</param>
    /// <param name="parts">
    /// True for a file that may hold only some parts of a project (Import of parts, see <see cref="ProjectParts"/>):
    /// what it does not hold is empty, the list of memories too. A whole project file must have that list.
    /// </param>
    /// <returns>The looks, the notes and the independents, with an entry for every memory, fader and key.</returns>
    /// <exception cref="InvalidDataException">
    /// This is not a project file the program can use. The message says why.
    /// </exception>
    public static ProjectContent Read(Stream stream, bool parts = false)
    {
        ProjectFile file = Parse(stream);
        int version = RequireFormat(file);
        int universes = UniversesOf(file);
        int channels = universes * Desk.UniverseSize;

        if (parts)
            file.Memories ??= [];

        byte[]?[] looks = LooksOf(file, channels);
        (StagePlan? stage, string? picture) = StageOf(file.Stage);
        var content = new ProjectContent(
            looks,
            NotesOf(file.ChannelNotes, channels, "channel"),
            NotesOf(file.MemoryNotes, Desk.MemoryCount, "memory"),
            IndependentsOf(file.Independents, version, channels))
        {
            Universes = universes,
            Boxes = BoxesOf(file.Boxes),
            Outputs = OutputsOf(file.Outputs),
            Inputs = InputsOf(file.Inputs),
            MemoryIndependents = MemoryIndependentsOf(file.MemoryIndependents, version),
            Sequences = SequencesOf(file.Sequences, looks),
            Effects = EffectsOf(file.Effects),
            EffectIndependents = EffectIndependentsOf(file.EffectIndependents),
            Sounds = SoundsOf(file.Sounds),
            SoundIndependents = SoundIndependentsOf(file.SoundIndependents),
            Stack = StackOf(file.Stack),
            Stage = stage,
            StagePicture = picture,
            Console = ConsoleOf(file.Console),
            Notes = ProjectNotesOf(file.Notes),
        };

        // Before version 19 a light stood at one place: copies of one stood on the same channels.
        if (version < VersionWithPlaces)
            content = WithCopiesJoined(content);

        // A step or a light beyond the project's universes: a file edited by hand.
        if (Desk.UseAbove(channels, content.Sequences, content.Stack.Select(step => (step.Cue, step.Step)), stage ?? StagePlan.Empty, content.Independents)
            is { } use)
        {
            throw Bad($"The project has {Desk.UniversesSaid(universes)}, but {use}.");
        }

        return content;
    }

    /// <summary>Reads a project file from its text, as Import hands it over.</summary>
    /// <param name="text">The project file.</param>
    /// <param name="parts">True for a file that may hold only some parts of a project, see <see cref="Read"/>.</param>
    /// <exception cref="InvalidDataException">This is not a project file the program can use. The message says why.</exception>
    public static ProjectContent ReadText(string text, bool parts = false)
    {
        using var stream = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(text));
        return Read(stream, parts);
    }

    // The same rules as for notes written on the UI.
    private static string ProjectNotesOf(string? notes)
    {
        try
        {
            return ProjectNotes.Checked(notes);
        }
        catch (DeskException e)
        {
            throw Bad($"The notes of the project in the file cannot be used. {e.Message}");
        }
    }

    private static ProjectFile Parse(Stream stream)
    {
        try
        {
            return JsonSerializer.Deserialize<ProjectFile>(stream, Options) ?? throw Bad("The file holds no project.");
        }
        catch (JsonException e)
        {
            // Not JSON at all, or for example a text where a number belongs. The JSON reader's
            // message names the place in the file.
            throw Bad($"The file is damaged: {e.Message}");
        }
    }

    // The version of the format the file has, once it is clear that this program can read it.
    private static int RequireFormat(ProjectFile file)
    {
        if (file.Format != FormatName)
            throw Bad("The file is not a Lunet project.");
        if (file.Version is not int version || version < 1)
            throw Bad("The file does not say which version of the project format it has.");
        if (version > CurrentVersion)
        {
            throw Bad(
                $"The file has version {version} of the project format, and this program reads up to " +
                $"version {CurrentVersion}. A newer Lunet wrote the file.");
        }

        return version;
    }

    private static InvalidDataException Bad(string message)
    {
        return new InvalidDataException(message);
    }
}
