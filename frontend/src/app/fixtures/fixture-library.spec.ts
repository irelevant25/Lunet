import { LibraryEntry, LibraryFixture, libraryFixture, libraryIndex, libraryList, searchLibrary } from './fixture-library';
import { qlcFixtureOf } from './qlc-library';

/** A bar in the newer format of QLC+: every channel says what it is (Preset). */
const BAR_QXF = `<?xml version="1.0" encoding="UTF-8"?>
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
</FixtureDefinition>`;

/** A moving head in the older format of QLC+: groups, a byte for the fine part, Colour and Color. */
const HEAD_QXF = `<?xml version="1.0" encoding="UTF-8"?>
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
</FixtureDefinition>`;

/** A moving head of the lists, as the desk program gives it with its channels. */
const SPOT: LibraryFixture = {
  library: 'ofl',
  source: 'maker/pocket-spot',
  maker: 'Maker',
  model: 'Pocket Spot',
  categories: ['Moving Head'],
  modes: [
    {
      name: '5-channel',
      channels: [
        { name: 'Pan', code: 'P', ranges: [] },
        { name: 'Tilt', code: 'T', ranges: [] },
        { name: 'Color Wheel', code: 'X', ranges: [{ from: 0, to: 9, label: 'Open' }] },
        { name: 'Shutter', code: 'S', ranges: [] },
        { name: 'Dimmer', code: 'D', ranges: [] },
      ],
    },
  ],
};

/** The desk program as the page asks it for the lists: answers from the table, and remembers what was asked. */
function deskOf(answers: Record<string, unknown>, asked: string[] = []): typeof fetch {
  return (async (url: string) => {
    asked.push(url);
    const body = answers[url];
    return {
      ok: body !== undefined,
      status: body === undefined ? 404 : 200,
      json: async () => body,
    } as Response;
  }) as typeof fetch;
}

describe('the fixture library', () => {
  const entries: LibraryEntry[] = [
    { library: 'qlcplus', source: 'qlcplus:American_DJ/American-DJ-Dotz-Bar-1.4.qxf', maker: 'American DJ', model: 'Dotz Bar 1.4' },
    { library: 'ofl', source: 'american-dj/inno-pocket-spot', maker: 'American DJ', model: 'Inno Pocket Spot' },
    { library: 'qlcplus', source: 'qlcplus:Cameo/Cameo-CLPFLATPRO-Series.qxf', maker: 'Cameo', model: 'CLPFLATPRO Series' },
    { library: 'ofl', source: 'cameo/flat-pro-18', maker: 'Cameo', model: 'Flat Pro 18' },
    { library: 'ofl', source: 'etc/fos4PD16', maker: 'ETC', model: 'Fos4PD16' },
  ];

  it('the lists come from the desk program, which carries them; the browser keeps them no more', async () => {
    localStorage.setItem('lumenet-library-qlcplus', '{"fetched":1,"entries":[]}'); // what an earlier page kept
    const info = { listed: 1765400000000, ofl: 3, qlc: 2, downloaded: false };
    const asked: string[] = [];
    const desk = deskOf({ '/api/library': { info, lights: entries } }, asked);

    const index = await libraryIndex(desk);
    expect(index.entries).toEqual(entries);
    expect(index.info).toEqual(info);
    expect(asked).toEqual(['/api/library']);
    expect(localStorage.getItem('lumenet-library-qlcplus')).toBeNull();
    expect((await libraryList('qlcplus', desk)).map((entry) => entry.model)).toEqual(['Dotz Bar 1.4', 'CLPFLATPRO Series']);

    // an older desk program carries no lists, and says so
    await expect(libraryIndex(deskOf({}))).rejects.toThrow(
      'The desk program is older than this page and carries no lists of lights: start the newest Lunet.',
    );
  });

  it('finds lights of both libraries by every word of the search', () => {
    const models = (found: LibraryEntry[]) => found.map((entry) => entry.model);
    expect(models(searchLibrary(entries, 'american SPOT'))).toEqual(['Inno Pocket Spot']);
    expect(models(searchLibrary(entries, 'flat 18'))).toEqual(['Flat Pro 18']);
    expect(searchLibrary(entries, 'cameo spot')).toEqual([]);

    // ADJ is American DJ; a word may leave out the spaces and dashes of a name
    expect(models(searchLibrary(entries, 'ADJ dotz bar 1.4'))).toEqual(['Dotz Bar 1.4']);
    expect(models(searchLibrary(entries, 'cameo flatpro'))).toEqual(['CLPFLATPRO Series', 'Flat Pro 18']);
    expect(models(searchLibrary(entries, 'flat-pro 18'))).toEqual(['Flat Pro 18']);
  });

  it('reads a light with its channels from the desk program, by where it is in its library', async () => {
    const asked: string[] = [];
    const desk = deskOf({ '/api/library/light?source=qlcplus%3ACameo%2FCameo-Studio-PAR-64-RGBWA%2BUV.qxf': SPOT }, asked);
    const light = await libraryFixture('qlcplus:Cameo/Cameo-Studio-PAR-64-RGBWA+UV.qxf', desk);
    expect(light.model).toBe('Pocket Spot');
    expect(asked).toEqual(['/api/library/light?source=qlcplus%3ACameo%2FCameo-Studio-PAR-64-RGBWA%2BUV.qxf']);
    await expect(libraryFixture('maker/gone', desk)).rejects.toThrow('"maker/gone" is no light of the lists.');

    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await expect(libraryFixture('maker/pocket-spot', offline)).rejects.toThrow('The desk program does not answer.');
  });

  it('makes a fixture file of QLC+ into channels: letters, fine channels, the order of the mode, colors and an open shutter', () => {
    const bar = qlcFixtureOf(BAR_QXF, 'qxf:American-DJ-Dotz-Bar-1.4.qxf');
    expect(bar).toMatchObject({ library: 'qlcplus', maker: 'American DJ', model: 'Dotz Bar 1.4', categories: ['LED Bar (Beams)'] });
    expect(bar.modes.map((mode) => [mode.name, mode.channels.map((channel) => channel.code).join('')])).toEqual([
      ['3 Channel', 'RGB'],
      ['10 Channel', 'DFSRGBRGBX'],
    ]);
    const full = bar.modes[1].channels;
    expect(full[1]).toEqual({ name: 'Dimmer fine', code: 'F', fine: 0, ranges: [] });
    expect(full[2].ranges).toEqual([
      { from: 0, to: 15, label: 'Open (LED on)', color: null },
      { from: 16, to: 255, label: 'Strobe slow to fast', color: null },
    ]);
    expect(full[9].ranges).toEqual([
      { from: 0, to: 127, label: 'Red', color: '#ff0000' },
      { from: 128, to: 255, label: 'Red and blue', color: null },
    ]);

    const head = qlcFixtureOf(HEAD_QXF, 'qxf:Maker-Old-Head.qxf');
    const channels = head.modes[0].channels;
    expect(channels.map((channel) => channel.code).join('')).toBe('PFTXSDRXX');
    expect(channels[1].fine).toBe(0);
    expect(channels[3].ranges).toEqual([
      { from: 0, to: 9, label: 'White', color: '#ffffff' },
      { from: 10, to: 19, label: 'Red', color: '#ff0000' },
      { from: 20, to: 29, label: 'Red / blue', color: null },
      { from: 30, to: 255, label: 'Rotation', color: null },
    ]);
    expect(channels[4].ranges?.map((range) => range.label)).toEqual(['Closed', 'Open', 'Strobe']);
    expect(channels[8]).toEqual({ name: 'Not defined', code: 'X', fine: null, ranges: [] });

    expect(() => qlcFixtureOf('<FixtureDefinition><Model>', 'qxf:Broken.qxf')).toThrow('The file of the light cannot be read.');
  });

});
