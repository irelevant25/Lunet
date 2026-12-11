namespace DmxBox.Server.Projects;

// Copies of a light in a file from before version 19, joined into one light at several places.
internal static partial class ProjectFormat
{
    // Before version 19 a light stood at exactly one place of the plan, so two lamps that always do
    // the same, like two pars on one dimmer, were two lights on the same channels. Lights of the
    // same kind on the same channels, with the same color and limit, become the first of them, at
    // the places of all of them, with its name; whatever named the others (a group, an effect, a
    // step, a control of the console) names that light instead. Lights that only share some of
    // their channels stay apart: the Patch view shows them in red.
    private static ProjectContent WithCopiesJoined(ProjectContent content)
    {
        if (content.Stage is not { } stage)
            return content;

        // The light each light becomes: itself, or the first copy before it.
        var firsts = new Dictionary<(int Address, string Channels, int? Type, string? Color, int Limit), StageLight>();
        var joined = new Dictionary<int, int>();
        var places = new Dictionary<int, List<StagePlace>>();
        foreach (StageLight light in stage.Lights)
        {
            var key = (light.Address, light.Channels, light.Type, light.Color, light.Limit);
            if (firsts.TryGetValue(key, out StageLight? first))
            {
                joined[light.Id] = first.Id;
                places[first.Id].AddRange(light.Places);
            }
            else
            {
                firsts[key] = light;
                places[light.Id] = [.. light.Places];
            }
        }

        if (joined.Count == 0)
            return content;

        int Joined(int id) => joined.GetValueOrDefault(id, id);
        int[] JoinedList(int[] ids) => [.. ids.Select(Joined).Distinct()];
        Step JoinedStep(Step step) => step.Target == Step.Fixture ? step with { Number = Joined(step.Number) } : step;
        Effect? JoinedEffect(Effect? effect) => effect is null ? null : effect with
        {
            Lights = JoinedList(effect.Lights),
            Layers = [.. effect.Layers.Select(layer => layer with { Lights = JoinedList(layer.Lights) })],
        };

        StagePlan plan = stage with
        {
            Lights = [.. stage.Lights
                .Where(light => !joined.ContainsKey(light.Id))
                .Select(light => light with { Places = [.. places[light.Id].Take(StageLight.MaxPlaces)] })],
            Groups = [.. stage.Groups.Select(group => group with { Lights = JoinedList(group.Lights) })],
        };

        return content with
        {
            Stage = plan,
            Effects = [.. content.Effects.Select(JoinedEffect)],
            Stack = [.. content.Stack.Select(step => step with { Step = JoinedStep(step.Step) })],
            Sequences = [.. content.Sequences.Select(sequence => sequence is null ? null : sequence with { Steps = [.. sequence.Steps.Select(JoinedStep)] })],
            Console = content.Console is not { } console ? null : console with
            {
                Pages = [.. console.Pages.Select(page => page with
                {
                    Controls = [.. page.Controls.Select(control => control with
                    {
                        Targets = [.. control.Targets
                            .Select(target => target.Kind == ConsoleTarget.FixtureKind ? target with { Number = Joined(target.Number) } : target)
                            .Distinct()],
                    })],
                })],
            },
        };
    }
}
