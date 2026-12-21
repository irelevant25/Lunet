namespace DmxBox.Server.Core;

/// <summary>
/// The stage plan of the project: the lights of the rig and where they hang, and a picture under
/// them, see <see cref="StagePlan"/>.
/// </summary>
internal sealed partial class Desk
{
    // The stage plan of the project. A new project, and one without a plan, has an empty stage.
    private StagePlan _stage = StagePlan.Empty;

    // The picture under the plan, as a data URL; null without one. The plan names it by its PictureId.
    private string? _stagePicture;

    /// <summary>The plan as the pages get it: with the count of its changes, which a page sends back with a change.</summary>
    public StagePlan StageForPages
    {
        get
        {
            lock (_lock)
                return _stage with { Revision = _stageRevision };
        }
    }

    /// <summary>The stage plan of the project.</summary>
    public StagePlan Stage
    {
        get
        {
            lock (_lock)
            {
                return _stage;
            }
        }
    }

    /// <summary>The picture under the plan, as a data URL; null without one.</summary>
    public string? StagePicture
    {
        get
        {
            lock (_lock)
            {
                return _stagePicture;
            }
        }
    }

    /// <summary>
    /// Takes the stage plan as the owner changed it. It belongs to the project, which then has
    /// something to save; like everything that is stored, it cannot change while the stack is live.
    /// The picture stays as it is: only <see cref="SetStagePicture"/> changes it.
    /// </summary>
    /// <param name="plan">The whole plan as it is to be.</param>
    /// <returns>True if it differs from the plan the desk had.</returns>
    /// <exception cref="DeskException">Something in the plan cannot be used, or the stack is live.</exception>
    public bool SetStage(StagePlan? plan, string? by = null)
    {
        StagePlan kept = (plan ?? throw new DeskException("The plan is missing.")).Checked();

        lock (_lock)
        {
            RequireUnlocked();
            RequirePlanFits(kept);
            if (by is not null)
            {
                RequireFresh(_stageEdits, kept.Revision, by, "The stage plan was changed on another device meanwhile");
                RequireNoNewOverlap(kept);
            }

            kept = kept with { PictureId = _stage.PictureId };
            if (kept.SameAs(_stage))
                return false;

            PutStage(kept, by ?? "");
            _projectChanges++;
            return true;
        }
    }

    /// <summary>
    /// Puts a whole plan from elsewhere in place of the project's, with its picture: what importing
    /// a stage does. Its lights and groups keep the numbers they have in their file, from 1 in the
    /// order of its lists, so a step that played light 3 of the old plan plays light 3 of the new
    /// one, and one whose light or group the new plan does not have plays nothing.
    /// </summary>
    /// <param name="plan">The plan, as <see cref="ProjectFormat.ReadStage"/> made it.</param>
    /// <param name="picture">Its picture as a data URL; null for none.</param>
    /// <returns>True if the plan or the picture differs from what the desk had.</returns>
    /// <exception cref="DeskException">Something in the plan cannot be used, or the stack is live.</exception>
    public bool ReplaceStage(StagePlan plan, string? picture)
    {
        string? keptPicture = DmxBox.Server.Stage.StagePicture.Checked(picture);
        StagePlan kept = plan.Checked() with
        {
            PictureId = keptPicture is null ? null : DmxBox.Server.Stage.StagePicture.IdOf(keptPicture),
        };

        lock (_lock)
        {
            RequireUnlocked();
            RequirePlanFits(kept);
            if (kept.SameAs(_stage) && keptPicture == _stagePicture)
                return false;

            PutStage(kept);
            _stagePicture = keptPicture;
            _projectChanges++;
            return true;
        }
    }

    // Call with the lock held: every light of a plan must be on channels of the project's universes.
    private void RequirePlanFits(StagePlan plan)
    {
        foreach (StageLight light in plan.Lights)
        {
            int last = light.Address + light.Channels.Length - 1;
            if (last > Channels)
            {
                string which = light.Name.Length > 0 ? $"The light \"{light.Name}\"" : "A light";
                throw new DeskException(
                    $"{which} ends on channel {ChannelLabel(last)}, and the project has {UniversesSaid(_universes)}. " +
                    "Add universes in Settings first.");
            }
        }
    }

    /// <summary>
    /// Puts a picture under the plan, a photo or a drawing of the stage, or takes it away. It
    /// belongs to the project, like the plan.
    /// </summary>
    /// <param name="picture">The picture as a data URL of a JPEG, PNG or WebP image; null or empty for none.</param>
    /// <returns>True if it differs from the picture the desk had.</returns>
    /// <exception cref="DeskException">It is no such picture, it is too big, or the stack is live.</exception>
    // The changes of the plan and of the console, the newest last: each revision and who made it (a page's connection;
    // "" for the desk program itself: a project opened, an import, undo). A page's change made from an older revision is
    // refused only when someone else changed it since; its own quick changes in a row, made before the news of the one
    // before came back, go through.
    private long _stageRevision;
    private long _consoleRevision;
    private readonly List<(long Revision, string By)> _stageEdits = [];
    private readonly List<(long Revision, string By)> _consoleEdits = [];
    private const int EditsKept = 200;

    private static void Edited(List<(long Revision, string By)> edits, long revision, string by)
    {
        edits.Add((revision, by));
        if (edits.Count > EditsKept)
            edits.RemoveRange(0, edits.Count - EditsKept);
    }

    // Call with the lock held. A page's change made from "revision" (0: from a page that does not say) goes through
    // unless another changed it since.
    private static void RequireFresh(List<(long Revision, string By)> edits, long revision, string? by, string changed)
    {
        if (by is null || revision <= 0)
            return;

        bool forgotten = edits.Count > 0 && edits[0].Revision > revision + 1;
        if (forgotten || edits.Any(edit => edit.Revision > revision && edit.By != by))
            throw new DeskException($"{changed}: it shows as it is now. Make your change again.");
    }

    // Call with the lock held. The Patch view never puts a light on another's channels; a page or a message that does
    // is refused here too. Lights that shared channels before (a project from before the patch) may go on doing so.
    private void RequireNoNewOverlap(StagePlan plan)
    {
        HashSet<(int, int)> before = [.. OverlappingPairs(_stage)];
        foreach ((int first, int second) in OverlappingPairs(plan))
        {
            if (before.Contains((first, second)))
                continue;

            string Name(int id) => plan.Lights.First(light => light.Id == id) is { } light ? (light.Name.Length > 0 ? $"{light.Name} ({light.Id})" : $"light {light.Id}") : $"light {id}";
            throw new DeskException($"{Name(second)} would take channels of {Name(first)}: each light needs channels of its own. Choose another address.");
        }
    }

    // The pairs of lights that share a channel, the lower number first.
    private static IEnumerable<(int, int)> OverlappingPairs(StagePlan plan)
    {
        StageLight[] sorted = [.. plan.Lights.OrderBy(light => light.Address).ThenBy(light => light.Id)];
        for (int at = 0; at < sorted.Length; at++)
        {
            int last = sorted[at].Address + sorted[at].Channels.Length - 1;
            for (int next = at + 1; next < sorted.Length && sorted[next].Address <= last; next++)
                yield return (Math.Min(sorted[at].Id, sorted[next].Id), Math.Max(sorted[at].Id, sorted[next].Id));
        }
    }

    public bool SetStagePicture(string? picture, string by = "")
    {
        string? kept = DmxBox.Server.Stage.StagePicture.Checked(picture);

        lock (_lock)
        {
            RequireUnlocked();
            if (kept == _stagePicture)
                return false;

            _stagePicture = kept;
            _stage = _stage with { PictureId = kept is null ? null : DmxBox.Server.Stage.StagePicture.IdOf(kept) };
            Edited(_stageEdits, ++_stageRevision, by);
            _projectChanges++;
            return true;
        }
    }
}
