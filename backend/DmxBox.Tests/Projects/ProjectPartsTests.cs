using System.Text.Json.Nodes;

namespace DmxBox.Tests.Projects;

/// <summary>
/// The parts of a project: split into the files of a ZIP and joined again, and taken one by one into another
/// project (Import).
/// </summary>
public sealed class ProjectPartsTests
{
    [Fact]
    public void AProjectSplitIntoItsPartsIsJoinedIntoTheSameProjectFile()
    {
        var desk = new Desk();
        desk.SetUniverses(2);
        desk.SetChannel(600, 50);
        desk.SaveMemory(1);
        desk.SetMemoryNote(1, "Warm");
        desk.SetChannelNote(513, "Hazer");
        desk.SetNotes("For the show");
        JsonObject project = Parsed(desk.GetProject().Content);
        project["fromANewerVersion"] = 7;   // what no part names stays with the frame

        List<(string File, JsonObject Json)> files = ProjectParts.Split(project, [ProjectParts.Whole]);

        Assert.Equal(["project", "memories", "sequences", "stack", "stage", "notes", "main"], files.Select(file => file.File));
        Assert.Equal(7, (int?)files[0].Json["fromANewerVersion"]);
        Assert.All(files, file => Assert.Equal(2, (int?)file.Json["universes"]));
        Assert.True(JsonNode.DeepEquals(project, ProjectParts.Join(files.Select(file => file.Json))));
    }

    [Fact]
    public void SomePartsAloneAreSplitWithoutTheFrameOfAWholeProject()
    {
        var desk = new Desk();
        desk.SetNotes("For the show");
        JsonObject project = Parsed(desk.GetProject().Content);

        List<(string File, JsonObject Json)> files = ProjectParts.Split(project, ["notes", "console"]);

        (string file, JsonObject json) = Assert.Single(files);   // the project has no console
        Assert.Equal("notes", file);
        Assert.Equal(["format", "version", "universes", "notes"], json.Select(pair => pair.Key));
    }

    [Fact]
    public void PartsTakenFromAnotherProjectReplaceThoseOfTheOpenOneAndGetTheUniversesTheyNeed()
    {
        var other = new Desk();
        other.SetUniverses(2);
        other.SetChannel(600, 50);
        other.SaveMemory(4);
        other.SetMemoryNote(4, "Back");
        other.SetNotes("Their notes");
        ProjectContent from = other.GetProject().Content;

        var open = new Desk();
        open.SetChannel(1, 10);
        open.SaveMemory(1);
        open.SetNotes("Our notes");
        ProjectContent mine = open.GetProject().Content;

        // the notes alone: one universe stays, the memories stay
        ProjectContent notes = ProjectParts.Take(mine, from, ["notes"]);
        Assert.Equal(("Their notes", 1), (notes.Notes, notes.Universes));
        Assert.Equal(10, notes.Looks[0]![0]);

        // the memories: theirs in place of ours, and a second universe for their channel 600
        ProjectContent memories = ProjectParts.Take(mine, from, ["memories"]);
        Assert.Equal(2, memories.Universes);
        Assert.Null(memories.Looks[0]);
        Assert.Equal(50, memories.Looks[3]![599]);
        Assert.Equal("Back", memories.MemoryNotes[3]);
        Assert.Equal(1024, memories.ChannelNotes.Length);
        Assert.Equal("Our notes", memories.Notes);
        open.RestoreProject(memories);   // a whole project, as the desk takes it
        Assert.Equal(2, open.Universes);

        Assert.Equal("the memories, the console, and Main's notes and keys", ProjectParts.Words(["main", "console", "memories"]));
        Assert.Equal("the patch and the stage, and the notes", ProjectParts.Words(["notes", "stage"]));
        Assert.Equal("the stack and the notes", ProjectParts.Words(["notes", "stack"]));
    }

    [Fact]
    public void EveryPartExportedAloneComesBackAloneAsItWas()
    {
        // Each part alone was refused until the memories came with it ("The file has no list of memories"), and a
        // part that came alone named the lights by their places in the file as if they were the open patch's
        // numbers, which have a gap once a light was taken out.
        Desk desk = RigWithAGap();
        ProjectContent open = desk.GetProject().Content;
        JsonObject project = Parsed(open);
        string written = ProjectFormat.WriteText(open);
        foreach (string part in ProjectParts.Names)
        {
            List<(string File, JsonObject Json)> files = ProjectParts.Split(project, [part]);
            if (files.Count == 0)
                continue;   // the project has nothing of it

            string text = ProjectParts.Join(files.Select(file => file.Json)).ToJsonString();
            var said = new List<string>();
            ProjectContent taken = ProjectParts.Take(open, ProjectFormat.ReadText(text, parts: true), [part], said);

            Assert.Equal(written, ProjectFormat.WriteText(taken));   // the same project, every light where it was
            Assert.Empty(said);
        }

        Assert.Throws<InvalidDataException>(() => ProjectFormat.ReadText("""{ "format": "lumenet-project", "version": 25, "notes": "x" }"""));
    }

    [Fact]
    public void ThePatchTakenAloneKeepsWhatTheProjectNamesAtItsPlaces()
    {
        // The new patch numbers its lights 1, 2 and 3 by their places; what the project keeps named lights 1, 3 and 4.
        ProjectContent open = RigWithAGap().GetProject().Content;
        var other = new Desk();
        other.SetStage(new StagePlan(16, 10, [Light(1, "A", 1), Light(2, "B", 2)]));
        string twoLights = ProjectFormat.WriteText(other.GetProject().Content);

        var said = new List<string>();
        ProjectContent taken = ProjectParts.Take(open, ProjectFormat.ReadText(twoLights, parts: true), ["stage"], said);

        // light 4 was the third of the patch: the new one has two, so it is gone; light 3 was the second
        Assert.Equal([2], taken.Effects[0]!.Lights);
        Assert.Equal([0, 0], taken.Stack.Select(step => step.Step.Number));   // light 4, and the group the new patch has not
        Assert.Equal([0, 0], taken.Console!.Pages[0].Controls.Select(control => control.Targets[0].Number));
        Assert.Equal(
            [
                "The stack named 2 lights or groups the patch does not have: those steps play nothing.",
                "The console named 2 lights or groups the patch does not have: those buttons play nothing.",
                "The effects named 1 light or group the patch does not have: they are left out.",
            ],
            said);
    }

    // A patch whose light 2 was taken out since the project was loaded: its numbers 1, 3 and 4 have a gap. A button
    // of the console, an effect and the cues name light 4, the third of the patch, and group 2 of lights 3 and 4.
    private static Desk RigWithAGap()
    {
        var desk = new Desk();
        desk.SetStage(new StagePlan(16, 10, [Light(1, "Left", 1), Light(3, "Middle", 2), Light(4, "Right", 3)])
        {
            Groups = [new LightGroup(2, "Back", [3, 4])],
        });
        desk.SetConsole(new ConsolePlan([new ConsolePage("Show",
        [
            new ConsoleControl(1, ConsoleControl.ButtonKind, 1, 1, 1, 1) { Targets = [new ConsoleTarget(ConsoleTarget.FixtureKind, 4)] },
            new ConsoleControl(2, ConsoleControl.ButtonKind, 2, 1, 1, 1) { Targets = [new ConsoleTarget(ConsoleTarget.GroupKind, 2)] },
        ])]));
        desk.SetEffect(new Effect(1, "Chase", Effect.IntensityKind, "sine") { Lights = [3, 4] });
        desk.AddStackStep(new Step(Step.Fixture, 4, 255, 0, 0, 0));
        desk.AddStackStep(new Step(Step.Group, 2, 255, 0, 0, 0));
        desk.SetNotes("For the show");
        desk.SetChannelNote(1, "Left");
        desk.SetInputs([new InputPlan(InputPlan.Sacn, 7, 1)]);   // in the outputs part, with the boxes and the outputs
        return desk;
    }

    private static StageLight Light(int id, string name, int address) => new(id, name, address, "D", null, 2 * id, 2, 0);

    private static JsonObject Parsed(ProjectContent content)
    {
        return JsonNode.Parse(ProjectFormat.WriteText(content))!.AsObject();
    }
}
