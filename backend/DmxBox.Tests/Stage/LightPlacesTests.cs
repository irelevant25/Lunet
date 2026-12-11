namespace DmxBox.Tests.Stage;

/// <summary>
/// A light at no place, one or several places of the stage plan: a light of the patch stands where
/// its lamps hang, and copies of a light in an older file become one light at all their places.
/// </summary>
public sealed class LightPlacesTests
{
    private readonly Desk _desk = new(new ManualTime());

    // A light of one dimmer at its places.
    private static StageLight Dimmer(int id, string name, int address, params StagePlace[] places) =>
        new(id, name, address, "D", null) { Places = places };

    [Fact]
    public void ALightStandsAtNoPlaceOrAtSeveralEachCheckedAsALightWas()
    {
        StagePlan plan = new StagePlan(16, 10,
        [
            Dimmer(1, "Pars", 1, new StagePlace(2.123, 1, -90), new StagePlace(6, 1, 0) { Shape = "SQUARE", Width = 2 }),
            Dimmer(2, "Hazer", 2),
        ]).Checked();

        Assert.Equal([new StagePlace(2.12, 1, 270), new StagePlace(6, 1, 0) { Shape = "square", Width = 2 }], plan.Lights[0].Places);
        Assert.Empty(plan.Lights[1].Places);

        // A light at several places names the place that is wrong; at one place it reads as before.
        Assert.Equal(
            "Light 1 of the plan, at place 2, is not on the plan.",
            Assert.Throws<DeskException>(() => new StagePlan(16, 10, [Dimmer(1, "Pars", 1, new StagePlace(2, 1, 0), new StagePlace(30, 1, 0))]).Checked()).Message);
        Assert.Equal(
            "Light 1 of the plan, at place 1, can be round or square, not \"star\".",
            Assert.Throws<DeskException>(() => new StagePlan(16, 10, [Dimmer(1, "Pars", 1, new StagePlace(2, 1, 0) { Shape = "star" }, new StagePlace(3, 1, 0))]).Checked()).Message);
        Assert.Equal(
            "Light 1 of the plan is not on the plan.",
            Assert.Throws<DeskException>(() => new StagePlan(16, 10, [Dimmer(1, "Pars", 1, new StagePlace(30, 1, 0))]).Checked()).Message);
        Assert.Equal(
            "Light 1 of the plan can have color 1 to 8 on the Patch view, or 0 for the one its number gives, not 9.",
            Assert.Throws<DeskException>(() => new StagePlan(16, 10, [Dimmer(1, "Pars", 1) with { Mark = 9 }]).Checked()).Message);
        Assert.Equal(
            "Light 1 of the plan stands at 65 places of the plan; a light can stand at 64.",
            Assert.Throws<DeskException>(() => new StagePlan(16, 10, [Dimmer(1, "Pars", 1, [.. Enumerable.Repeat(new StagePlace(1, 1, 0), 65)])]).Checked()).Message);
    }

    [Fact]
    public void APlanWithALightAtNoPlaceOrAtSeveralIsAFileOfVersion19()
    {
        _desk.SetStage(new StagePlan(16, 10,
        [
            Dimmer(1, "Pars", 1, new StagePlace(2, 1, 0), new StagePlace(6, 1, 90) { Shape = StageLight.Square, Width = 2, Depth = 3 }),
            Dimmer(2, "Hazer", 2) with { Mark = 3 },
            Dimmer(3, "Front", 3, new StagePlace(4, 9, 0)),
        ]));

        string file = Write(_desk.GetProject().Content);
        Assert.Contains("\"version\": 19", file);
        Assert.Contains("\"places\": []", file);
        Assert.DoesNotContain("\"x\": 2,\n      \"y\"", file.Replace("\r\n", "\n"));   // no place in a light itself

        StagePlan back = Read(file).Stage!;
        Assert.Equal(_desk.Stage.Lights, back.Lights);
    }

    [Fact]
    public void APlanWhereEveryLightStandsAtOnePlaceIsWrittenAsBefore()
    {
        _desk.SetStage(new StagePlan(16, 10, [Dimmer(1, "Pars", 1, new StagePlace(2, 1, 0)), Dimmer(2, "Front", 2, new StagePlace(4, 9, 0))]));

        string file = Write(_desk.GetProject().Content);
        Assert.Contains("\"version\": 5", file);
        Assert.DoesNotContain("\"places\"", file);
        Assert.Contains("\"x\": 2", file);
        Assert.Equal(_desk.Stage.Lights, Read(file).Stage!.Lights);
    }

    [Fact]
    public void CopiesOfALightInAnOlderFileBecomeOneLightAtAllTheirPlaces()
    {
        // Before version 19 two pars on one dimmer were two lights on the same channel. A third light
        // there with another color and one that only overlaps them stay apart.
        _desk.SetStage(new StagePlan(16, 10,
        [
            new StageLight(1, "Par left", 1, "D", null, 2, 1, 0),
            new StageLight(2, "Par right", 1, "D", null, 6, 1, 0) { Note = "R" },
            new StageLight(3, "Red par", 1, "D", "#ff0000", 8, 1, 0),
            new StageLight(4, "Wash", 1, "RGB", null, 10, 1, 0),
            new StageLight(5, "Par back", 1, "D", null) { Places = [new StagePlace(4, 3, 45) { Shape = StageLight.Square }] },
        ])
        {
            Groups = [new LightGroup(1, "Pars", [2, 3, 5])],
        });
        _desk.SetEffect(new Effect(1, "Pulse", Effect.IntensityKind, "sine") { Lights = [5, 4, 2] });
        _desk.SetSequence(2, loop: true, [new Step(Step.Fixture, 5, 255, 0, 1, 0), new Step(Step.Channel, 7, 255, 0, 1, 0)]);
        _desk.SetConsole(new ConsolePlan(
        [
            new ConsolePage("Page 1",
            [
                new ConsoleControl(1, ConsoleControl.ButtonKind, 1, 1, 1, 1) { Targets = [new ConsoleTarget(ConsoleTarget.FixtureKind, 2)] },
            ]),
        ]));

        ProjectContent back = Read(Write(_desk.GetProject().Content));
        StagePlan stage = back.Stage!;

        Assert.Equal(["Par left", "Red par", "Wash"], stage.Lights.Select(light => light.Name));
        StageLight pars = stage.Lights[0];
        Assert.Equal((1, ""), (pars.Id, pars.Note));
        Assert.Equal(
            [new StagePlace(2, 1, 0), new StagePlace(6, 1, 0), new StagePlace(4, 3, 45) { Shape = StageLight.Square }],
            pars.Places);

        // What named a copy names the light now, once.
        Assert.Equal([1, 3], stage.Groups[0].Lights);
        Assert.Equal([1, 4], back.Effects[0]!.Lights);
        Assert.Equal([1, 7], back.Sequences[1]!.Steps.Select(step => step.Number));
        Assert.Equal(new ConsoleTarget(ConsoleTarget.FixtureKind, 1), back.Console!.Pages[0].Controls[0].Targets.Single());

        // Written again it is a file of version 19, and it stays as it is, its lights numbered from 1 again.
        string again = Write(back);
        Assert.Contains("\"version\": 19", again);
        StagePlan read = Read(again).Stage!;
        Assert.Equal(stage.Lights.Select((light, index) => light with { Id = index + 1 }), read.Lights);
        Assert.Equal([1, 2], read.Groups[0].Lights);
    }

    [Fact]
    public void EffectsTakeALightToBeAtItsFirstPlaceOrInTheMiddleOfTheStage()
    {
        var plan = new StagePlan(16, 10,
        [
            new StageLight(1, "Pars", 1, "DRGB", null) { Places = [new StagePlace(3, 2, 0), new StagePlace(12, 2, 0)] },
            new StageLight(2, "Spare", 5, "DRGB", null),
        ]);
        EffectRig rig = EffectRig.Of(plan, new Effect(1, "Sweep", Effect.IntensityKind, "sine") { Lights = [1, 2], Order = Effect.LeftToRight });

        Assert.Equal([(3.0, 2.0), (8.0, 5.0)], rig.Targets.Select(target => (target.X, target.Y)));
    }

    private static string Write(ProjectContent project)
    {
        using var stream = new MemoryStream();
        ProjectFormat.Write(stream, project);
        return System.Text.Encoding.UTF8.GetString(stream.ToArray());
    }

    private static ProjectContent Read(string text)
    {
        using var stream = new MemoryStream(System.Text.Encoding.UTF8.GetBytes(text));
        return ProjectFormat.Read(stream);
    }
}
