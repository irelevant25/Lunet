using System.Text.Json;
using DmxBox.Server;
using DmxBox.Server.Library;
using DmxBox.Server.Stage;

namespace DmxBox.Tests.Library;

/// <summary>
/// The lights of the two fixture libraries made into the desk's kinds of channels: letters, fine channels,
/// wheel slots, shutters, pixels of a matrix, the modes of QLC+ in their order. The same files and the same
/// results as the page's tests had when the page read the libraries itself (fixture-library.spec.ts).
/// </summary>
public sealed class LibraryReaderTests
{
    /// <summary>A moving head as the Open Fixture Library describes one, made up for the tests.</summary>
    private const string SpotFile = """
        {
          "name": "Pocket Spot",
          "categories": ["Moving Head"],
          "wheels": {
            "Color Wheel": {
              "slots": [{ "type": "Open" }, { "type": "Color", "name": "Red", "colors": ["#FF0000"] }, { "type": "Color", "name": "Blue", "colors": ["#0000ff"] }]
            }
          },
          "availableChannels": {
            "Pan": { "fineChannelAliases": ["Pan fine"], "capability": { "type": "Pan" } },
            "Tilt": { "capability": { "type": "Tilt" } },
            "Color Wheel": {
              "capabilities": [
                { "dmxRange": [0, 9], "type": "WheelSlot", "slotNumber": 1 },
                { "dmxRange": [10, 19], "type": "WheelSlot", "slotNumber": 2 },
                { "dmxRange": [20, 29], "type": "WheelSlot", "slotNumber": 2.5 },
                { "dmxRange": [30, 255], "type": "WheelRotation" }
              ]
            },
            "Shutter": {
              "capabilities": [
                { "dmxRange": [0, 7], "type": "ShutterStrobe", "shutterEffect": "Closed" },
                { "dmxRange": [8, 255], "type": "ShutterStrobe", "shutterEffect": "Open" }
              ]
            },
            "Dimmer": { "fineChannelAliases": ["Dimmer fine"], "capability": { "type": "Intensity" } },
            "Zoom": {
              "fineChannelAliases": ["Zoom fine"],
              "capabilities": [
                { "dmxRange": [0, 32767], "type": "Zoom" },
                { "dmxRange": [32768, 65535], "type": "Zoom", "comment": "wide" }
              ]
            }
          },
          "modes": [
            { "name": "5-channel", "channels": ["Pan", "Tilt", "Color Wheel", "Shutter", "Dimmer"] },
            { "name": "8-channel", "channels": ["Pan", "Pan fine", "Tilt", "Color Wheel", "Shutter", "Dimmer", "Dimmer fine", null] },
            { "name": "Zoom", "channels": ["Zoom", "Zoom fine"] }
          ]
        }
        """;

    /// <summary>A bar of three pixels as the Open Fixture Library describes one.</summary>
    private const string BarFile = """
        {
          "name": "Pixel Bar",
          "matrix": { "pixelCount": [3, 1, 1] },
          "availableChannels": { "Dimmer": { "capability": { "type": "Intensity" } } },
          "templateChannels": {
            "Red $pixelKey": { "capability": { "type": "ColorIntensity", "color": "Red" } },
            "Green $pixelKey": { "capability": { "type": "ColorIntensity", "color": "Green" } },
            "Blue $pixelKey": { "capability": { "type": "ColorIntensity", "color": "Blue" } }
          },
          "modes": [
            {
              "name": "10-channel",
              "channels": ["Dimmer", { "insert": "matrixChannels", "repeatFor": "eachPixelXYZ", "channelOrder": "perPixel", "templateChannels": ["Red $pixelKey", "Green $pixelKey", "Blue $pixelKey"] }]
            },
            {
              "name": "Two pixels",
              "channels": [{ "insert": "matrixChannels", "repeatFor": ["3", "1"], "channelOrder": "perChannel", "templateChannels": ["Red $pixelKey", "Green $pixelKey"] }]
            }
          ]
        }
        """;

    /// <summary>A bar in the newer format of QLC+: every channel says what it is (Preset).</summary>
    private const string BarQxf = """
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE FixtureDefinition>
        <FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
         <Creator><Name>Q Light Controller Plus</Name></Creator>
         <Manufacturer>American DJ</Manufacturer>
         <Model>Dotz Bar 1.4</Model>
         <Type>LED Bar (Beams)</Type>
         <Channel Name="Red 1" Preset="IntensityRed"/>
         <Channel Name="Green 1" Preset="IntensityGreen"/>
         <Channel Name="Blue 1" Preset="IntensityBlue"/>
         <Channel Name="Red 2" Preset="IntensityRed"/>
         <Channel Name="Green 2" Preset="IntensityGreen"/>
         <Channel Name="Blue 2" Preset="IntensityBlue"/>
         <Channel Name="Dimmer" Preset="IntensityMasterDimmer"/>
         <Channel Name="Dimmer fine" Preset="IntensityMasterDimmerFine"/>
         <Channel Name="Strobe">
          <Group Byte="0">Shutter</Group>
          <Capability Min="0" Max="15" Preset="ShutterOpen">LED on</Capability>
          <Capability Min="16" Max="255" Preset="StrobeSlowToFast">Strobe slow to fast</Capability>
         </Channel>
         <Channel Name="Macros">
          <Group Byte="0">Colour</Group>
          <Capability Min="0" Max="127" Preset="ColorMacro" Res1="#FF0000">Red</Capability>
          <Capability Min="128" Max="255" Preset="ColorDoubleMacro" Res1="#ff0000" Res2="#0000ff">Red and blue</Capability>
         </Channel>
         <Mode Name="3 Channel">
          <Channel Number="0">Red 1</Channel>
          <Channel Number="1">Green 1</Channel>
          <Channel Number="2">Blue 1</Channel>
         </Mode>
         <Mode Name="10 Channel">
          <Channel Number="0">Dimmer</Channel>
          <Channel Number="1">Dimmer fine</Channel>
          <Channel Number="3">Red 1</Channel>
          <Channel Number="2">Strobe</Channel>
          <Channel Number="4">Green 1</Channel>
          <Channel Number="5">Blue 1</Channel>
          <Channel Number="6">Red 2</Channel>
          <Channel Number="7">Green 2</Channel>
          <Channel Number="8">Blue 2</Channel>
          <Channel Number="9">Macros</Channel>
          <Head><Channel>3</Channel><Channel>4</Channel><Channel>5</Channel></Head>
         </Mode>
         <Physical><Bulb Type="LED"/></Physical>
        </FixtureDefinition>
        """;

    /// <summary>A moving head in the older format of QLC+: groups, a byte for the fine part, Colour and Color.</summary>
    private const string HeadQxf = """
        <?xml version="1.0" encoding="UTF-8"?>
        <FixtureDefinition xmlns="http://qlcplus.sourceforge.net/FixtureDefinition">
         <Manufacturer>Maker</Manufacturer>
         <Model>Old Head</Model>
         <Type>Moving Head</Type>
         <Channel Name="Pan"><Group Byte="0">Pan</Group></Channel>
         <Channel Name="Pan fine"><Group Byte="1">Pan</Group></Channel>
         <Channel Name="Tilt"><Group Byte="0">Tilt</Group></Channel>
         <Channel Name="Colour wheel">
          <Group Byte="0">Colour</Group>
          <Capability Min="0" Max="9" Color="#ffffff">White</Capability>
          <Capability Min="10" Max="19" Color="#FF0000">Red</Capability>
          <Capability Min="20" Max="29" Color="#ff0000" Color2="#0000ff">Red / blue</Capability>
          <Capability Min="30" Max="255">Rotation</Capability>
         </Channel>
         <Channel Name="Shutter">
          <Group Byte="0">Shutter</Group>
          <Capability Min="0" Max="7">Closed</Capability>
          <Capability Min="8" Max="15">Shutter open</Capability>
          <Capability Min="16" Max="255">Strobe</Capability>
         </Channel>
         <Channel Name="Dimmer"><Group Byte="0">Intensity</Group></Channel>
         <Channel Name="Red"><Group Byte="0">Intensity</Group><Colour>Red</Colour></Channel>
         <Channel Name="Cyan"><Group Byte="0">Intensity</Group><Colour>Cyan</Colour></Channel>
         <Mode Name="Standard">
          <Channel Number="0">Pan</Channel>
          <Channel Number="1">Pan fine</Channel>
          <Channel Number="2">Tilt</Channel>
          <Channel Number="3">Colour wheel</Channel>
          <Channel Number="4">Shutter</Channel>
          <Channel Number="5">Dimmer</Channel>
          <Channel Number="6">Red</Channel>
          <Channel Number="7">Cyan</Channel>
          <Channel Number="8">Not defined</Channel>
         </Mode>
        </FixtureDefinition>
        """;

    private static LibraryLight Ofl(string json, string source = "maker/pocket-spot")
    {
        using var document = JsonDocument.Parse(json);
        return OflReader.Read(document.RootElement, source, "Maker");
    }

    private static string Codes(LibraryMode mode) => string.Concat(mode.Channels.Select(channel => channel.Code));

    private static (int, int, string, string?)[] Ranges(FixtureChannel channel) =>
        channel.Ranges.Select(range => (range.From, range.To, range.Label, range.Color)).ToArray();

    [Fact]
    public void TheModesOfAMovingHeadBecomeChannelsLettersFineChannelsWheelSlotsAndAShutter()
    {
        LibraryLight spot = Ofl(SpotFile);
        Assert.Equal("Pocket Spot", spot.Model);
        Assert.Equal(["Moving Head"], spot.Categories);
        Assert.Equal(["PTXSD", "PFTXSDFX", "XF"], spot.Modes.Select(Codes));

        FixtureChannel[] full = spot.Modes[1].Channels;
        Assert.Equal(("Pan fine", "F", (int?)0), (full[1].Name, full[1].Code, full[1].Fine));
        Assert.Empty(full[1].Ranges);
        Assert.Equal(5, full[6].Fine); // the fine part of the dimmer
        Assert.Equal("Unused", full[7].Name);
        Assert.Equal(
            [(0, 9, "Open", null), (10, 19, "Red", "#ff0000"), (20, 29, "Red / Blue", null), (30, 255, "Rotation", null)],
            Ranges(full[3]));
        Assert.Equal(["Closed", "Open"], full[4].Ranges.Select(range => range.Label));
    }

    [Fact]
    public void AStrobeSaysHowFastItGoesAndWhetherAtRandom()
    {
        static string Strobe(int from, int to, string effect, string more = "") =>
            $$"""{ "dmxRange": [{{from}}, {{to}}], "type": "ShutterStrobe", "shutterEffect": "{{effect}}"{{more}} }""";
        string file = $$"""
            {
              "name": "Hex Bar",
              "availableChannels": {
                "Strobe": {
                  "capabilities": [
                    {{Strobe(0, 31, "Closed")}},
                    {{Strobe(32, 63, "Open")}},
                    {{Strobe(64, 95, "Strobe", ", \"speedStart\": \"slow\", \"speedEnd\": \"fast\"")}},
                    {{Strobe(96, 127, "Open")}},
                    {{Strobe(128, 159, "Pulse", ", \"speedStart\": \"slow\", \"speedEnd\": \"fast\"")}},
                    {{Strobe(160, 191, "RampUp")}},
                    {{Strobe(192, 223, "Strobe", ", \"randomTiming\": true")}},
                    {{Strobe(224, 255, "Open")}}
                  ]
                }
              },
              "modes": [{ "name": "1-channel", "channels": ["Strobe"] }]
            }
            """;
        LibraryLight bar = Ofl(file, "maker/hex-bar");
        Assert.Equal(
            ["Closed", "Open", "Strobe, slow to fast", "Open", "Pulse, slow to fast", "Ramp up", "Random strobe", "Open"],
            bar.Modes[0].Channels[0].Ranges.Select(range => range.Label));
    }

    [Fact]
    public void TheValuesOfA16BitChannelAreThoseOfItsCoarseChannel()
    {
        FixtureChannel zoom = Ofl(SpotFile).Modes[2].Channels[0];
        Assert.Equal([(0, 127, "Zoom", null), (128, 255, "Zoom (wide)", null)], Ranges(zoom));
    }

    [Fact]
    public void ThePixelsOfABarBecomeCellsInTheOrderTheModeGivesThem()
    {
        LibraryLight bar = Ofl(BarFile, "maker/pixel-bar");
        Assert.Equal("DRGBRGBRGB", Codes(bar.Modes[0]));
        Assert.Equal(["Red 1", "Green 1", "Blue 1", "Red 2"], bar.Modes[0].Channels.Skip(1).Take(4).Select(channel => channel.Name));
        Assert.Equal(["Red 3", "Red 1", "Green 3", "Green 1"], bar.Modes[1].Channels.Select(channel => channel.Name));
    }

    [Fact]
    public void ALightOfQlcBecomesChannelsLettersFineChannelsTheOrderOfTheModeColorsAndAnOpenShutter()
    {
        LibraryLight bar = QlcReader.Read(BarQxf, "qlcplus:American_DJ/American-DJ-Dotz-Bar-1.4.qxf");
        Assert.Equal((LibraryLight.Qlc, "American DJ", "Dotz Bar 1.4"), (bar.Library, bar.Maker, bar.Model));
        Assert.Equal(["LED Bar (Beams)"], bar.Categories);
        Assert.Equal([("3 Channel", "RGB"), ("10 Channel", "DFSRGBRGBX")], bar.Modes.Select(mode => (mode.Name, Codes(mode))));

        FixtureChannel[] full = bar.Modes[1].Channels;
        Assert.Equal(("Dimmer fine", "F", (int?)0), (full[1].Name, full[1].Code, full[1].Fine));
        Assert.Equal([(0, 15, "Open (LED on)", null), (16, 255, "Strobe slow to fast", null)], Ranges(full[2]));
        Assert.Equal([(0, 127, "Red", "#ff0000"), (128, 255, "Red and blue", null)], Ranges(full[9]));

        LibraryLight head = QlcReader.Read(HeadQxf, "qlcplus:Maker/Maker-Old-Head.qxf");
        FixtureChannel[] channels = head.Modes[0].Channels;
        Assert.Equal("PFTXSDRXX", string.Concat(channels.Select(channel => channel.Code)));
        Assert.Equal(0, channels[1].Fine);
        Assert.Equal(
            [(0, 9, "White", "#ffffff"), (10, 19, "Red", "#ff0000"), (20, 29, "Red / blue", null), (30, 255, "Rotation", null)],
            Ranges(channels[3]));
        Assert.Equal(["Closed", "Open", "Strobe"], channels[4].Ranges.Select(range => range.Label));
        Assert.Equal(("Not defined", "X", (int?)null), (channels[8].Name, channels[8].Code, channels[8].Fine));
        Assert.Empty(channels[8].Ranges);

        DeskException broken = Assert.Throws<DeskException>(() => QlcReader.Read("<FixtureDefinition><Model>", "qlcplus:Maker/Broken.qxf"));
        Assert.Equal("The file of the light cannot be read.", broken.Message);
    }

    [Fact]
    public void WhatALibraryCallsALightIsCleanedForTheDeskAndTheDeskTakesEveryModeAsAKindOfLight()
    {
        // a tab or a line break in a name becomes a space; a name too long is cut
        string file = """
            {
              "name": "Long\tname",
              "availableChannels": { "Dim\nmer": { "capability": { "type": "Intensity" } } },
              "modes": [{ "name": "1 channel", "channels": ["Dim\nmer"] }]
            }
            """;
        LibraryLight light = Ofl(file, "maker/long");
        Assert.Equal("Long name", light.Model);
        Assert.Equal("Dim mer", light.Modes[0].Channels[0].Name);

        // every mode of both test lights is a kind of light the plan takes as it is
        foreach (LibraryLight each in new[] { Ofl(SpotFile), Ofl(BarFile, "maker/pixel-bar"), QlcReader.Read(BarQxf, "qlcplus:American_DJ/American-DJ-Dotz-Bar-1.4.qxf"), QlcReader.Read(HeadQxf, "qlcplus:Maker/Maker-Old-Head.qxf") })
        {
            foreach (LibraryMode mode in each.Modes)
                new FixtureType(1, each.Maker, each.Model, mode.Name, each.Source, mode.Channels).Checked($"{each.Model} {mode.Name}");
        }
    }
}
