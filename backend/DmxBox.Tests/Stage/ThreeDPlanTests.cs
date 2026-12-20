using DmxBox.Tests.Effects;

namespace DmxBox.Tests.Stage;

/// <summary>
/// The rig in 3D, as the plan keeps it for the 3D view of the Stage view: trusses (on chains, on towers, on the floor,
/// upright), how high the stage stands, a place's height, how it hangs, a fixed light's vertical angle, a stand and the
/// truss it is on, a light's beam and a head's reach. Their checks, and the project file (version 25 only with any).
/// </summary>
public sealed class ThreeDPlanTests
{
    private readonly Desk _desk = new(new ManualTime());

    // A PAR hanging on the front truss, pointing 40° down; a head upright on the floor with a beam and reach of its own;
    // a small upright truss on the stage, and a stage at 1 m.
    private static StagePlan Rig()
    {
        StageLight par = EffectRuleTests.Par() with
        {
            Places = [new StagePlace(4, 11, 180) { Height = 5, Hang = "Hanging", Tilt = -40, Truss = 1 }],
            Beam = 30,
        };
        StageLight head = EffectRuleTests.Head() with
        {
            Places = [new StagePlace(8, 3, 0) { Height = 1.257, Stand = true }],
            PanRange = 630,
            TiltRange = 265,
        };
        return EffectRuleTests.Plan(par, head) with
        {
            StageHeight = 1,
            Trusses =
            [
                new Truss(1, 8, 11, 0) { Name = "Front", Length = 8, Height = 5 },
                new Truss(2, 12.333, 4, 370) { Length = 2, Height = 0, Support = "Upright" },
            ],
        };
    }

    [Fact]
    public void ThePlanKeepsItsTrussesAndTheThreeDOfItsLightsCheckedAndRounded()
    {
        StagePlan plan = Rig().Checked();

        Assert.Equal(1, plan.StageHeight);
        Assert.Equal(2, plan.Trusses.Length);
        Assert.Equal(new Truss(2, 12.33, 4, 10) { Length = 2, Height = 0, Support = Truss.Upright }, plan.Trusses[1]);
        Assert.Equal("Front", plan.Trusses[0].Name);
        Assert.Equal(Truss.Chains, plan.Trusses[0].Support);

        StagePlace hung = plan.Lights[0].Places[0];
        Assert.Equal((5.0, StageLight.Hanging, -40, 1), (hung.Height, hung.Hang, hung.Tilt, hung.Truss));
        Assert.Equal(30, plan.Lights[0].Beam);

        StagePlace onStand = plan.Lights[1].Places[0];
        Assert.Equal((1.26, (string?)null, true), (onStand.Height, onStand.Hang, onStand.Stand));   // upright is how a light stands at first
        Assert.Equal((630, 265), (plan.Lights[1].PanRange, plan.Lights[1].TiltRange));
        Assert.True(plan.HasThreeD);
        Assert.True(plan.SameAs(Rig().Checked()));
        Assert.False(plan.SameAs(plan with { Trusses = [plan.Trusses[0]] }));
    }

    [Fact]
    public void APlaceOnATrussThePlanHasNoLongerHangsThereNoMore()
    {
        StagePlan plan = Rig() with { Trusses = [new Truss(2, 12, 4, 0) { Height = 0, Support = Truss.Upright }] };
        StagePlace place = plan.Checked().Lights[0].Places[0];
        Assert.Null(place.Truss);
        Assert.Equal(5, place.Height);   // where it was stays
    }

    [Fact]
    public void APlanWithoutAnyOfItHasNoThreeD()
    {
        StagePlan plan = EffectRuleTests.Plan(EffectRuleTests.Par(), EffectRuleTests.Head()).Checked();
        Assert.False(plan.HasThreeD);
        Assert.Equal(StagePlan.DefaultStageHeight, plan.StageHeight);
        Assert.Null(plan.Lights[0].Places[0].Height);
    }

    [Theory]
    [InlineData("stage", "The stage can stand 0 to 3 m over the floor of the hall")]
    [InlineData("height", "can be -3 to 20 m high")]
    [InlineData("hang", "can stand upright, hang or be fixed sideways")]
    [InlineData("tilt", "can point its beam from 90 degrees down to 90 degrees up")]
    [InlineData("beam", "can have a beam of 1 to 90 degrees")]
    [InlineData("reach", "can pan up to 720 and tilt up to 360 degrees")]
    [InlineData("truss length", "The truss \"Front\" can be 0.5 to 32 m long")]
    [InlineData("truss support", "The truss \"Front\" can hang on chains, stand on towers, lie on the floor or stand upright")]
    [InlineData("truss place", "The truss \"Front\" is not on the plan")]
    [InlineData("truss number", "Two trusses of the plan have the same number, 1")]
    public void WhatIsOutOfItsRangeIsRefused(string what, string message)
    {
        StagePlan plan = Rig();
        StageLight par = plan.Lights[0];
        StagePlace place = par.Places[0];
        Truss truss = plan.Trusses[0];
        StagePlan wrong = what switch
        {
            "stage" => plan with { StageHeight = 3.5 },
            "height" => plan with { Lights = [par with { Places = [place with { Height = 21 }] }, plan.Lights[1]] },
            "hang" => plan with { Lights = [par with { Places = [place with { Hang = "upside" }] }, plan.Lights[1]] },
            "tilt" => plan with { Lights = [par with { Places = [place with { Tilt = -91 }] }, plan.Lights[1]] },
            "beam" => plan with { Lights = [par with { Beam = 91 }, plan.Lights[1]] },
            "reach" => plan with { Lights = [par, plan.Lights[1] with { PanRange = 721 }] },
            "truss length" => plan with { Trusses = [truss with { Length = 0.4 }, plan.Trusses[1]] },
            "truss support" => plan with { Trusses = [truss with { Support = "rope" }, plan.Trusses[1]] },
            "truss place" => plan with { Trusses = [truss with { X = 40 }, plan.Trusses[1]] },
            _ => plan with { Trusses = [truss, plan.Trusses[1] with { Id = 1 }] },
        };
        Assert.Contains(message, Assert.Throws<DeskException>(() => wrong.Checked()).Message);
    }

    [Fact]
    public void TheProjectFileHoldsItAsVersion25AndReadsItBack()
    {
        StagePlan plan = Rig().Checked();
        ProjectContent project = _desk.GetProject().Content with { Stage = plan };

        string text = ProjectFormat.WriteText(project);
        Assert.Contains("\"version\": 25", text);
        Assert.Contains("\"stageHeight\": 1", text);
        Assert.Contains("\"trusses\": [", text);
        Assert.Contains("\"support\": \"upright\"", text);
        Assert.Contains("\"hang\": \"hanging\"", text);
        Assert.Contains("\"tilt\": -40", text);
        Assert.Contains("\"stand\": true", text);
        Assert.Contains("\"truss\": 1", text);   // by its place in the list of trusses
        Assert.Contains("\"beam\": 30", text);
        Assert.Contains("\"panRange\": 630", text);

        StagePlan read = ProjectFormat.ReadText(text).Stage!;
        // the plan comes back as it went (its lights numbered from 1 in the order of the file)
        Assert.Equal(plan.StageHeight, read.StageHeight);
        Assert.Equal(plan.Trusses, read.Trusses);
        Assert.Equal(plan.Lights.Select(light => (light.Beam, light.PanRange, light.TiltRange)), read.Lights.Select(light => (light.Beam, light.PanRange, light.TiltRange)));
        Assert.Equal(plan.Lights.SelectMany(light => light.Places), read.Lights.SelectMany(light => light.Places));

        // a truss numbered otherwise on the page is named by its place in the file, and comes back as that number
        StagePlan renumbered = plan with
        {
            Trusses = [plan.Trusses[0] with { Id = 7 }, plan.Trusses[1] with { Id = 3 }],
            Lights = [plan.Lights[0] with { Places = [plan.Lights[0].Places[0] with { Truss = 7 }] }, plan.Lights[1]],
        };
        StagePlan back = ProjectFormat.ReadText(ProjectFormat.WriteText(project with { Stage = renumbered.Checked() })).Stage!;
        Assert.Equal(1, back.Lights[0].Places[0].Truss);
        Assert.Equal([1, 2], back.Trusses.Select(truss => truss.Id));

        // a plan without any of it: the file says the version it said before, and nothing of 3D
        string without = ProjectFormat.WriteText(project with { Stage = EffectRuleTests.Plan(EffectRuleTests.Par()).Checked() });
        Assert.DoesNotContain("\"version\": 25", without);
        Assert.DoesNotContain("trusses", without);
        Assert.DoesNotContain("stageHeight", without);
    }

    [Fact]
    public void TheDeskKeepsThePlanWithItsTrussesAndTheSamePlanAgainChangesNothing()
    {
        Assert.True(_desk.SetStage(Rig()));
        StagePlan kept = _desk.Stage;
        Assert.Equal(2, kept.Trusses.Length);
        Assert.Equal(1, kept.Lights[0].Places[0].Truss);

        // the same plan again changes nothing
        Assert.False(_desk.SetStage(Rig()));
    }
}
