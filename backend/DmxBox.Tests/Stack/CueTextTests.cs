using System.Text.Json;
using DmxBox.Tests.Support;

namespace DmxBox.Tests.Stack;

/// <summary>
/// The text of a cue of the stack (Step.Text): what the one who calls the show calls it on. It is kept in one line of at
/// most 200 characters, can be changed while the stack is live, goes to the pages with the stack, and the file keeps it
/// as version 28. A step of a sequence has none.
/// </summary>
public sealed class CueTextTests
{
    private readonly ManualTime _time = new();
    private readonly Desk _desk;

    public CueTextTests()
    {
        _desk = new Desk(_time);
    }

    [Fact]
    public void ATextIsKeptInOneLineWithoutSpacesAroundItAndAnEmptyOneIsNone()
    {
        Assert.Equal("On Good night", Step.CheckedText("  On Good night  "));
        Assert.Equal("When the door closes, after the bell", Step.CheckedText("When the door\r\ncloses,\tafter the bell"));
        Assert.Null(Step.CheckedText(""));
        Assert.Null(Step.CheckedText(" \n "));
        Assert.Null(Step.CheckedText(null));
        Assert.Equal(200, Step.CheckedText(new string('a', 200))!.Length);
        DeskException tooLong = Assert.Throws<DeskException>(() => Step.CheckedText(new string('a', 201)));
        Assert.Contains("200", tooLong.Message, StringComparison.Ordinal);

        // a cue checks its own as every step field
        Assert.Equal("Bell", (new Step(Step.Memory, 1, 255, 0, 0, 0) { Text = " Bell " }).Checked().Text);
    }

    [Fact]
    public void TheTextOfACueChangesAlsoWhileTheStackIsLiveAndGoesToThePages()
    {
        int first = _desk.AddStackStep(new Step(Step.Channel, 1, 255, Up: 0, Wait: 0, Down: 0));
        int second = _desk.AddStackStep(new Step(Step.Channel, 2, 255, Up: 0, Wait: 0, Down: 0) { Text = "On Good night" });
        Assert.Equal("On Good night", _desk.GetStack().Steps[1].Text);   // the pages get it with the stack
        Assert.Null(_desk.GetStack().Steps[0].Text);

        _desk.SetStackLive(true);
        Assert.True(_desk.SetStackStepText(first, "When the door closes"));   // live: it plays nothing
        Assert.False(_desk.SetStackStepText(first, " When the door closes "));  // the same, kept as it was
        Assert.True(_desk.SetStackStepText(second, ""));
        Assert.Equal(["When the door closes", null], _desk.GetStack().Steps.Select(step => step.Text));
        Assert.Throws<DeskException>(() => _desk.SetStackStepText(99, "Nobody"));

        // a whole cue from a page keeps what it sends
        _desk.SetStackLive(false);
        _desk.UpdateStackStep(second, new Step(Step.Channel, 2, 128, Up: 1, Wait: 0, Down: 0) { Text = "Blackout" });
        Assert.Equal("Blackout", _desk.GetStack().Steps[1].Text);
    }

    [Fact]
    public void OnlyACueOfTheStackHasATextAndTheFileKeepsItAsVersion28()
    {
        Assert.Throws<DeskException>(() => _desk.AddSequenceStep(3, new Step(Step.Channel, 1, 255, 0, 1, 0) { Text = "No" }));

        // a project without one stays at the version it was
        _desk.AddStackStep(new Step(Step.Channel, 1, 255, Up: 0, Wait: 0, Down: 0));
        using var before = new MemoryStream();
        ProjectFormat.Write(before, _desk.GetProject().Content);
        Assert.DoesNotContain("\"version\": 28", System.Text.Encoding.UTF8.GetString(before.ToArray()), StringComparison.Ordinal);

        _desk.AddStackStep(new Step(Step.Channel, 2, 255, Up: 0, Wait: 0, Down: 0) { Text = "On the bell" });
        using var file = new MemoryStream();
        ProjectFormat.Write(file, _desk.GetProject().Content);
        string text = System.Text.Encoding.UTF8.GetString(file.ToArray());
        Assert.Contains("\"text\": \"On the bell\"", text, StringComparison.Ordinal);
        Assert.Contains("\"version\": 28", text, StringComparison.Ordinal);
        Assert.Equal("On the bell", ProjectFormat.Read(new MemoryStream(file.ToArray())).Stack[1].Step.Text);

        // a file whose step of a sequence has one is refused
        var project = System.Text.Json.Nodes.JsonNode.Parse(text)!.AsObject();
        project["sequences"] = System.Text.Json.Nodes.JsonNode.Parse("""
            [ { "number": 3, "steps": [ { "target": "channel", "number": 1, "value": 255, "up": 0, "wait": 1, "down": 0, "text": "No" } ] } ]
            """);
        InvalidDataException refused = Assert.Throws<InvalidDataException>(() => ProjectFormat.ReadText(project.ToJsonString()));
        Assert.Contains("text of its own", refused.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task AnotherPageHearsTheTextOfACueSetWhileTheStackIsLive()
    {
        await using TestServer server = await TestServer.StartAsync();
        await using HubClient ui = await server.ConnectAsync();
        JsonElement id = await ui.InvokeAsync("AddStackStep", new { target = "channel", number = 1, value = 255, up = 0, wait = 0, down = 0 });
        await ui.InvokeAsync("SetStackLive", true);

        await ui.InvokeAsync("SetStackStepText", id.GetInt32(), "  On Good night ");
        JsonElement step = Assert.Single((await ui.InvokeAsync("GetStack")).GetProperty("steps").EnumerateArray());
        Assert.Equal("On Good night", step.GetProperty("text").GetString());

        await ui.InvokeAsync("SetStackStepText", id.GetInt32(), null);
        step = Assert.Single((await ui.InvokeAsync("GetStack")).GetProperty("steps").EnumerateArray());
        Assert.False(step.TryGetProperty("text", out _));   // sent only when it has one
    }
}
