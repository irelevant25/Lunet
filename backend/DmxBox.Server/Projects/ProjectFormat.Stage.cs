using System.Text.Encodings.Web;
using System.Text.Json;

namespace DmxBox.Server.Projects;

// The stage plan in a project file, with the kinds of its fixtures, and a plan read from another file.
internal static partial class ProjectFormat
{
    /// <summary>
    /// Reads a stage plan on its own, as a project file has it under "stage": what Import hands over
    /// to put the stage of another project in place of this one's.
    /// </summary>
    /// <param name="text">The plan as JSON.</param>
    /// <returns>The plan, its lights numbered from 1 in the order of the file, and its picture; null for none.</returns>
    /// <exception cref="InvalidDataException">This is no stage plan the program can use. The message says why.</exception>
    public static (StagePlan Stage, string? Picture) ReadStage(string text)
    {
        ProjectFileStage? stage;
        try
        {
            stage = JsonSerializer.Deserialize<ProjectFileStage>(text, Options);
        }
        catch (JsonException e)
        {
            throw Bad($"The stage is damaged: {e.Message}");
        }

        (StagePlan? plan, string? picture) = StageOf(stage);
        return (plan ?? throw Bad("There is no stage in it."), picture);
    }

    // The stage plan and its picture, with the same rules as for a plan made on the UI; none for
    // a file without a plan. The lights, the kinds of lights and the groups are numbered from 1
    // in the order of the file, which is how they name each other there.
    private static (StagePlan? Stage, string? Picture) StageOf(ProjectFileStage? stage)
    {
        if (stage is null)
            return (null, null);

        List<ProjectFileLight?> listed = stage.Lights ?? [];
        var lights = new StageLight[listed.Count];
        for (int index = 0; index < listed.Count; index++)
        {
            ProjectFileLight light = listed[index] ?? throw Bad($"Light {index + 1} of the stage plan in the file is empty.");
            if (light.Address is not int address || light.Channels is null)
                throw Bad($"Light {index + 1} of the stage plan in the file needs an address and its channels.");

            // Its places (version 19), or the one place it has in itself.
            StagePlace[] places = light.Places is { } listedPlaces
                ? [.. listedPlaces.Select((place, number) => place is null
                    ? throw Bad($"Place {number + 1} of light {index + 1} of the stage plan in the file is empty.")
                    : new StagePlace(place.X ?? 0, place.Y ?? 0, place.Angle ?? 0)
                    {
                        Shape = place.Shape ?? StageLight.Round,
                        Width = place.Width ?? 1,
                        Depth = place.Depth ?? 1,
                        Height = place.Height,
                        Hang = place.Hang,
                        Tilt = place.Tilt,
                        Stand = place.Stand ?? false,
                        // the file names a truss by its place in its list, which is its number here
                        Truss = place.Truss,
                    })]
                : [new StagePlace(light.X ?? 0, light.Y ?? 0, light.Angle ?? 0)
                {
                    Shape = light.Shape ?? StageLight.Round,
                    Width = light.Width ?? 1,
                    Depth = light.Depth ?? 1,
                }];
            lights[index] = new StageLight(index + 1, light.Name ?? "", address, light.Channels, light.Color ?? light.EarlierColor)
            {
                Places = places,
                Type = light.Type,
                Limit = light.Limit ?? StageLight.NoLimit,
                PanLow = light.PanLow ?? 0,
                PanHigh = light.PanHigh ?? StageLight.NoLimit,
                TiltLow = light.TiltLow ?? 0,
                TiltHigh = light.TiltHigh ?? StageLight.NoLimit,
                HomePan = light.HomePan ?? 0,
                HomeTilt = light.HomeTilt ?? 0,
                Mark = light.Mark ?? 0,
                Note = light.Note ?? "",
                Beam = light.Beam ?? 0,
                PanRange = light.PanRange ?? 0,
                TiltRange = light.TiltRange ?? 0,
                PanInvert = light.PanInvert == true,
                TiltInvert = light.TiltInvert == true,
                SwapPanTilt = light.SwapPanTilt == true,
                Curves = [.. (light.Curves ?? []).Select((curve, at) => curve is null
                    ? throw Bad($"Curve {at + 1} of light {index + 1} of the stage plan in the file is empty.")
                    : new ChannelCurve(curve.Channel ?? 0, curve.Kind ?? "", curve.Percent ?? 0))],
            };
        }

        try
        {
            string? picture = StagePicture.Checked(stage.Picture);
            StagePlan plan = new StagePlan(stage.Width ?? StagePlan.DefaultWidth, stage.Depth ?? StagePlan.DefaultDepth, lights)
            {
                PictureId = picture is null ? null : StagePicture.IdOf(picture),
                PictureOpacity = stage.PictureOpacity ?? StagePlan.DefaultPictureOpacity,
                PictureOver = stage.PictureOver ?? StagePlan.PictureOverStage,
                Types = TypesOf(stage.Types),
                Groups = [.. (stage.Groups ?? []).Select((group, index) =>
                    new LightGroup(index + 1, group?.Name ?? "", [.. group?.Lights ?? []]) { Note = group?.Note ?? "" })],
                StageHeight = stage.StageHeight ?? StagePlan.DefaultStageHeight,
                Trusses = [.. (stage.Trusses ?? []).Select((truss, index) => truss is null
                    ? throw new DeskException($"Truss {index + 1} is empty.")
                    : new Truss(index + 1, truss.X ?? 0, truss.Y ?? 0, truss.Angle ?? 0)
                    {
                        Name = truss.Name ?? "",
                        Length = truss.Length ?? 3,
                        Height = truss.Height ?? Truss.DefaultHeight,
                        Support = truss.Support ?? Truss.Chains,
                    })],
            };
            return (plan.Checked(), picture);
        }
        catch (DeskException e)
        {
            throw Bad($"The stage plan in the file cannot be used. {e.Message}");
        }
    }

    // The kinds of lights from the fixture library, numbered from 1 in the order of the file.
    private static FixtureType[] TypesOf(List<ProjectFileType?>? listed)
    {
        return [.. (listed ?? []).Select((type, index) => type is null
            ? throw new DeskException($"Kind {index + 1} of the lights is empty.")
            : new FixtureType(
                index + 1,
                type.Maker ?? "",
                type.Model ?? "",
                type.Mode ?? "",
                type.Source ?? "",
                [.. (type.Channels ?? []).Select((channel, number) => channel is null
                    ? throw new DeskException($"Kind {index + 1} of the lights: channel {number + 1} is empty.")
                    : new FixtureChannel(channel.Name ?? "", channel.Code ?? "")
                    {
                        Fine = channel.Fine,
                        Top = channel.Top,
                        Ranges = [.. (channel.Ranges ?? []).Select(range =>
                            new FixtureRange(range?.From ?? 0, range?.To ?? 0, range?.Label ?? "") { Color = range?.Color })],
                    })]))];
    }

    private static ProjectFileStage? FileStage(StagePlan? stage, string? picture)
    {
        if (stage is null)
            return null;

        // In the file the lights and the kinds are named by their place in its lists, from 1.
        Dictionary<int, int> typePlaces = stage.Types.Select((type, index) => (type.Id, Place: index + 1)).ToDictionary();
        Dictionary<int, int> lightPlaces = stage.Lights.Select((light, index) => (light.Id, Place: index + 1)).ToDictionary();

        // A plan where every light stands at one place keeps it in the light, as before version 19; a place placed in
        // 3D is listed, as only version 25 has its height and the rest.
        bool listed = HasPlacesApart(stage) || stage.Lights.Any(light => light.Places.Any(place => place.HasThreeD));
        Dictionary<int, int> trussPlaces = stage.Trusses.Select((truss, index) => (truss.Id, Place: index + 1)).ToDictionary();

        return new ProjectFileStage
        {
            Width = stage.Width,
            Depth = stage.Depth,
            Lights = stage.Lights.Select(light => new ProjectFileLight
            {
                Name = light.Name,
                Note = light.Note == "" ? null : light.Note,
                Address = light.Address,
                Channels = light.Channels,
                Color = light.Color,
                X = listed ? null : light.Places[0].X,
                Y = listed ? null : light.Places[0].Y,
                Angle = listed ? null : light.Places[0].Angle,
                Shape = listed ? null : light.Places[0].Shape,
                Width = listed ? null : light.Places[0].Width,
                Depth = listed ? null : light.Places[0].Depth,
                Places = listed
                    ? light.Places.Select(place => new ProjectFilePlace
                    {
                        X = place.X,
                        Y = place.Y,
                        Angle = place.Angle == 0 ? null : place.Angle,
                        Shape = place.Shape == StageLight.Round ? null : place.Shape,
                        Width = place.Width == 1 ? null : place.Width,
                        Depth = place.Depth == 1 ? null : place.Depth,
                        Height = place.Height,
                        Hang = place.Hang,
                        Tilt = place.Tilt,
                        Stand = place.Stand ? true : null,
                        Truss = place.Truss is int truss && trussPlaces.TryGetValue(truss, out int trussPlace) ? trussPlace : null,
                    }).ToList<ProjectFilePlace?>()
                    : null,
                Type = light.Type is int type && typePlaces.TryGetValue(type, out int place) ? place : null,
                Limit = light.Limit < StageLight.NoLimit ? light.Limit : null,
                PanLow = light.HasAxisLimits ? light.PanLow : null,
                PanHigh = light.HasAxisLimits ? light.PanHigh : null,
                TiltLow = light.HasAxisLimits ? light.TiltLow : null,
                TiltHigh = light.HasAxisLimits ? light.TiltHigh : null,
                HomePan = light.HasHome ? light.HomePan : null,
                HomeTilt = light.HasHome ? light.HomeTilt : null,
                Mark = light.Mark > 0 ? light.Mark : null,
                Beam = light.Beam > 0 ? light.Beam : null,
                PanRange = light.PanRange > 0 ? light.PanRange : null,
                TiltRange = light.TiltRange > 0 ? light.TiltRange : null,
                PanInvert = light.PanInvert ? true : null,
                TiltInvert = light.TiltInvert ? true : null,
                SwapPanTilt = light.SwapPanTilt ? true : null,
                Curves = light.Curves.Length > 0
                    ? [.. light.Curves.Select(curve => new ProjectFileCurve
                    {
                        Channel = curve.Channel,
                        Kind = curve.Kind,
                        Percent = curve.Kind == ChannelCurve.Floor ? curve.Percent : null,
                    })]
                    : null,
            }).ToList<ProjectFileLight?>(),
            // the picture and how it shows only for a plan that has one
            Picture = picture,
            PictureOpacity = picture is null ? null : stage.PictureOpacity,
            PictureOver = picture is null ? null : stage.PictureOver,
            Types = stage.Types.Length == 0 ? null : stage.Types.Select(type => new ProjectFileType
            {
                Maker = type.Maker,
                Model = type.Model,
                Mode = type.Mode,
                Source = type.Source,
                Channels = type.Channels.Select(channel => new ProjectFileTypeChannel
                {
                    Name = channel.Name,
                    Code = channel.Code,
                    Fine = channel.Fine,
                    Top = channel.Top,
                    Ranges = channel.Ranges.Length == 0
                        ? null
                        : channel.Ranges.Select(range => new ProjectFileRange
                        {
                            From = range.From,
                            To = range.To,
                            Label = range.Label,
                            Color = range.Color,
                        }).ToList<ProjectFileRange?>(),
                }).ToList<ProjectFileTypeChannel?>(),
            }).ToList<ProjectFileType?>(),
            Groups = stage.Groups.Length == 0 ? null : stage.Groups.Select(group => new ProjectFileGroup
            {
                Name = group.Name,
                Note = group.Note == "" ? null : group.Note,
                Lights = [.. group.Lights.Where(lightPlaces.ContainsKey).Select(id => lightPlaces[id])],
            }).ToList<ProjectFileGroup?>(),
            StageHeight = stage.StageHeight == StagePlan.DefaultStageHeight ? null : stage.StageHeight,
            Trusses = stage.Trusses.Length == 0 ? null : stage.Trusses.Select(truss => new ProjectFileTruss
            {
                Name = truss.Name == "" ? null : truss.Name,
                X = truss.X,
                Y = truss.Y,
                Angle = truss.Angle == 0 ? null : truss.Angle,
                Length = truss.Length,
                Height = truss.Height,
                Support = truss.Support == Truss.Chains ? null : truss.Support,
            }).ToList<ProjectFileTruss?>(),
        };
    }

    // True when a light of the plan stands at no place or at several: the file lists the places of
    // every light then, which only version 19 can read.
    private static bool HasPlacesApart(StagePlan? stage)
    {
        return stage is not null && stage.Lights.Any(light => light.Places.Length != 1);
    }
}
