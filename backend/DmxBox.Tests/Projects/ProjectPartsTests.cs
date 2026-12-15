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

    private static JsonObject Parsed(ProjectContent content)
    {
        return JsonNode.Parse(ProjectFormat.WriteText(content))!.AsObject();
    }
}
