using System.Reflection;

namespace DmxBox.Tests.Recovery;

/// <summary>
/// Every field of the desk is either kept for a show to continue after the desk program stopped
/// (<see cref="Desk.TakeShowState"/>) or named here with why not. A new field fails this test until it is one or the
/// other: the presets, Pause and Learn of sequences came after the way back, and Continue lost them without a sign
/// (the review's F4).
/// </summary>
public sealed class ShowStateFieldsTests
{
    // The live state: in the kept show (ShowState), and put back by RestoreShowState.
    private static readonly string[] Kept =
    [
        "_channels", "_memoryLevels", "_master", "_blackout", "_bpm", "_rateOn", "_soundDecibels", "_soundMute", "_pulseOn",
        "_pulseLevel", "_claims", "_channelClaims", "_memoryClaims", "_sequenceStarts", "_sequenceSeeds", "_soundStepsSeen",
        "_sequencePauses", "_sequenceCuts", "_sequenceLearn", "_effectStarts", "_runs", "_soundStarts", "_soundRuns", "_live",
        "_currentId", "_on", "_phase", "_phaseEnd", "_paused", "_pausedAt", "_moves", "_crossfade", "_clocks", "_beatsLit",
        "_liveRuns", "_gifts", "_fades", "_movedByShow",
    ];

    private const string Project = "the project: opened from its file or the autosave";
    private const string Worked = "worked out from the project and the plan";
    private const string ForPages = "for the pages and the outputs: counts of changes, edits, the frame";
    private const string Program = "the program itself";
    private const string Passing = "a moment that passes within seconds";

    // The rest, and why not.
    private static readonly Dictionary<string, string> NotKept = new()
    {
        ["_memories"] = Project, ["_sequences"] = Project, ["_effects"] = Project, ["_sounds"] = Project, ["_stack"] = Project,
        ["_channelNotes"] = Project, ["_memoryNotes"] = Project, ["_notes"] = Project, ["_independents"] = Project,
        ["_memoryIndependents"] = Project, ["_effectIndependents"] = Project, ["_soundIndependents"] = Project,
        ["_universes"] = Project, ["_boxes"] = Project, ["_outputs"] = Project, ["_inputs"] = Project, ["_stage"] = Project, ["_stagePicture"] = Project,
        ["_console"] = Project,
        ["_lastStackId"] = "the names of the stack's cues: made anew as the project opens; the kept show names cues by their numbers",
        ["_cuePlaces"] = "the places of the sounds at the cues: a file of their own (CuePlaces)",
        ["_cuePlacesChanges"] = "the places of the sounds at the cues: a file of their own (CuePlaces)",
        ["_pulseInput"] = "a setting of the PC, put in at the start",
        ["_blackoutFade"] = "a start option of the PC, put in at the start",
        ["_parked"] = "a start option of the PC, put in at the start",
        ["_roles"] = Worked, ["_rigs"] = Worked, ["_lightLooks"] = Worked, ["_partsHeld"] = Worked, ["_partsHeldOf"] = Worked,
        ["_lookCopies"] = Worked, ["_moments"] = Worked,
        ["_projectChanges"] = ForPages, ["_projectNumber"] = ForPages, ["_presetHolds"] = ForPages, ["_liveEnds"] = ForPages, ["_outputChanges"] = ForPages, ["_outputMoving"] = ForPages, ["_stackChanges"] = ForPages,
        ["_moved"] = ForPages, ["_movedAt"] = ForPages, ["_frame"] = ForPages, ["_frameAt"] = ForPages, ["_frameChanges"] = ForPages,
        ["_consoleEdits"] = ForPages, ["_consoleRevision"] = ForPages, ["_stageEdits"] = ForPages, ["_stageRevision"] = ForPages,
        ["_lock"] = Program, ["_hearing"] = Program, ["_time"] = Program, ["_born"] = Program, ["_player"] = Program,
        ["_glides"] = Passing + ": heads gliding end where they go",
        ["_pointingLetGo"] = Passing + ": heads gliding out of a cue that a release takes down end where they go",
        ["_blackoutAt"] = Passing + ": Black out on its way comes back where it goes",
        ["_blackoutFrom"] = Passing + ": Black out on its way comes back where it goes",
        ["_comeBackStart"] = Passing + ": the light coming back in after a restart",
        ["_comeBackSeconds"] = Passing + ": the light coming back in after a restart",
        ["_exitStart"] = Passing + ": the light going out as Lunet ends",
        ["_exitSeconds"] = Passing + ": the light going out as Lunet ends",
        ["_outputHeld"] = Passing + ": a restart holds the output itself until the show continues",
        ["_lastGoAt"] = Passing + ": the guard against a double press",
        ["_beforeClear"] = Passing + ": Put it back, for ten seconds after Clear",
        ["_clearedAt"] = Passing + ": Put it back, for ten seconds after Clear",
        ["_soloHolds"] = "held by a hand on a page: let go with the page",
        ["_flashes"] = "held by a hand on a page: let go with the page",
        ["_soloReturns"] = "held by a hand on a page: let go with the page",
        ["_heard"] = "heard anew: where the sounds are",
        ["_heardSounds"] = "heard anew: where the sounds are",
        ["_inputLevels"] = "heard anew from the other consoles, which send many times a second",
        ["_timecode"] = "heard anew from its sender",
        ["_timecodeAt"] = "heard anew from its sender",
        ["_timecodeRate"] = "heard anew from its sender",
        ["_learning"] = "Learn of the stack: a rehearsal, which a restart ends",
        ["_beatAt"] = "the count of the tempo starts anew; effects on the beat keep their places in their cycles",
        ["_beatBase"] = "the count of the tempo starts anew; effects on the beat keep their places in their cycles",
    };

    [Fact]
    public void EveryFieldOfTheDeskIsKeptForAShowOrSaysWhyNot()
    {
        string[] fields = [.. typeof(Desk).GetFields(BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public).Select(field => field.Name)];

        // a field named nowhere: keep it in ShowState, or say here why a show goes on without it
        Assert.DoesNotContain(fields, field => !Kept.Contains(field) && !NotKept.ContainsKey(field));
        Assert.DoesNotContain(Kept.Concat(NotKept.Keys), name => !fields.Contains(name));
        Assert.Empty(Kept.Intersect(NotKept.Keys));
    }
}
