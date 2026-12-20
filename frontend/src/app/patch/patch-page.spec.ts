import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from '../app';
import { DeskStore } from '../desk/desk-store';
import { EMPTY_STAGE, StageLight, StagePlan } from '../desk/desk-types';
import { deskPageHelpers, FakeConnection, LIVE, startDeskPage } from '../testing/desk-page.testing';

/** The desk program's lists of lights, as a pretend one answers: one moving head of two modes. */
const LISTS: Record<string, unknown> = {
  '/api/library': {
    info: { listed: 1765400000000, ofl: 1, qlc: 0, downloaded: false },
    lights: [
      {
        library: 'ofl',
        source: 'maker/head',
        maker: 'Maker',
        model: 'Head',
        category: 'Moving Head',
        modes: [
          { name: '3-channel', channels: 3 },
          { name: '5-channel', channels: 5 },
        ],
      },
    ],
  },
  '/api/library/light?source=maker%2Fhead': {
    library: 'ofl',
    source: 'maker/head',
    maker: 'Maker',
    model: 'Head',
    categories: ['Moving Head'],
    modes: [
      {
        name: '3-channel',
        channels: [
          { name: 'Pan', code: 'P', ranges: [] },
          { name: 'Tilt', code: 'T', ranges: [] },
          { name: 'Dimmer', code: 'D', ranges: [] },
        ],
      },
      {
        name: '5-channel',
        channels: [
          { name: 'Pan', code: 'P', ranges: [] },
          { name: 'Pan fine', code: 'F', fine: 0, ranges: [] },
          { name: 'Tilt', code: 'T', ranges: [] },
          { name: 'Tilt fine', code: 'F', fine: 2, ranges: [] },
          { name: 'Dimmer', code: 'D', ranges: [] },
        ],
      },
    ],
  },
};

describe('the desk page: the Patch view', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, press, stackStands, until, textOf, stageLight } = deskPageHelpers(() => ({
    connection,
    fixture,
    page,
    store,
  }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
    vi.stubGlobal('fetch', async (url: string) => ({
      ok: url in LISTS,
      status: url in LISTS ? 200 : 404,
      json: async () => LISTS[url],
    }));
  });

  afterEach(() => vi.unstubAllGlobals());

  /** The lights of the plan, without places: lights of the patch. */
  async function patchWith(...lights: StageLight[]): Promise<void> {
    connection.emit('StageChanged', { ...EMPTY_STAGE, lights } satisfies StagePlan);
    await fixture.whenStable();
  }

  const blocks = () =>
    [...page.querySelectorAll<HTMLElement>('lm-patch-map .light.first')].map(
      (block) =>
        `${block.querySelector('.name')?.textContent?.trim()}@${block.style.gridRow}/${block.style.gridColumn}`,
    );
  const said = () => textOf('lm-patch-light .message');

  /** Types into a field of the bar of the chosen light, as a person does. */
  async function type(selector: string, text: string): Promise<void> {
    const field = page.querySelector<HTMLInputElement>(selector)!;
    field.value = text;
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  it('shows each light of the patch as a block in its color over its channels, and the faders of the universe', async () => {
    await patchWith(
      stageLight(1, 'Spot', 1, 'PTD', null, 2, 2),
      stageLight(2, 'LED bar', 31, 'RGBRGB', null, 4, 1),
    );
    await show('/patch');
    expect(
      [...page.querySelectorAll('nav[aria-label="Views"] a')].map((link) =>
        link.textContent?.trim(),
      ),
    ).toContain('Patch');
    expect(textOf('lm-patch-view .summary')).toBe('2 lights, on 9 channels.');

    // The bar runs past the end of the first row (32 boxes): it goes on in the next.
    expect(blocks()).toEqual(['Spot@1/1 / span 3', 'LED bar@1/31 / span 2']);
    expect(page.querySelectorAll('lm-patch-map .light[data-light="2"]').length).toBe(2);
    expect(
      [...page.querySelectorAll('lm-patch-map .light[data-light="1"] .codes span')].map((code) =>
        code.textContent?.trim(),
      ),
    ).toEqual(['Pan', 'Tilt', 'Dim']);
    expect(page.querySelectorAll('lm-patch-map .box').length).toBe(512);

    // The faders of U1: the 512 strips of Main, each under the band of its light's color, its note
    // saying the light and what the channel does there.
    // Only those in sight are drawn (and a few beside them), room standing in for the rest, so that the
    // view opens fast: jsdom sees no window, so as many as a window of 1600 pixels shows.
    const drawn = [...page.querySelectorAll<HTMLElement>('lm-patch-faders lm-fader-strip')];
    expect(drawn.length).toBeLessThan(60);
    expect(drawn[0].dataset['channel']).toBe('1');
    expect(page.querySelector<HTMLElement>('lm-patch-faders .room')?.style.width).toBe(
      `${(512 - drawn.length) * 64 - 4}px`,
    );
    expect(page.querySelector('lm-patch-faders [data-channel="1"] .band')?.classList).toContain(
      'from',
    );
    expect(
      [
        ...page.querySelectorAll<HTMLInputElement>(
          'lm-patch-faders [data-channel="2"] .note input',
        ),
      ].map((field) => field.placeholder),
    ).toEqual(['Spot', 'Tilt']);

    // Under the band, a mark of what each channel does (as myDMX marks its faders): a square with a picture,
    // a circle in its color of light; a free channel has the row and no mark, so that the faders stand level.
    const role = (channel: number) =>
      page.querySelector<HTMLElement>(`lm-patch-faders [data-channel="${channel}"] lm-role-badge`);
    expect([1, 2, 3].map((channel) => role(channel)?.getAttribute('title'))).toEqual(['Pan', 'Tilt', 'Dimmer']);
    expect(role(1)?.classList).not.toContain('circle');
    expect(role(1)?.querySelector('svg path')).toBeTruthy();
    expect(role(31)?.getAttribute('title')).toBe('Red 1');
    expect(role(31)?.classList).toContain('circle');
    expect(role(31)?.style.getPropertyValue('--fill')).toBe('#ff3b30');
    expect(role(31)?.getAttribute('aria-hidden')).toBe('true'); // the note says it in words
    expect(page.querySelector('lm-patch-faders [data-channel="4"] .role')).toBeTruthy();
    expect(role(4)).toBeNull();

    expect(
      page
        .querySelector('lm-patch-faders [data-channel="31"] lm-fader')
        ?.getAttribute('aria-label'),
    ).toBe('Channel 31 (U1)');

    // A click chooses a light: its bar under the map, and its faders are lit.
    expect(textOf('lm-patch-light .none')).toBe(
      'No light chosen: a click on one in the map chooses it.',
    );
    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="2"]'));
    expect(page.querySelector<HTMLInputElement>('lm-patch-light input.name')?.value).toBe(
      'LED bar',
    );
    expect(textOf('lm-patch-light .range')).toBe('31 to 36 (U1)');
    expect(textOf('lm-patch-light .placed')).toBe('On the plan');
    expect(page.querySelector('lm-patch-light .placed')?.getAttribute('href')).toBe(
      '/stage?light=2',
    );
    // (of its channels 31 to 36, those drawn: jsdom does not scroll to the rest)
    const lit = [...page.querySelectorAll<HTMLElement>('lm-patch-faders lm-fader-strip')]
      .filter((strip) => strip.classList.contains('chosen'))
      .map((strip) => Number(strip.dataset['channel']));
    expect(lit.length).toBeGreaterThan(0);
    expect(lit.every((channel) => channel >= 31 && channel <= 36)).toBe(true);
    expect(page.querySelector('lm-patch-faders [data-channel="30"]')?.classList).not.toContain(
      'chosen',
    );

    // Its faders work as those of Main.
    page
      .querySelector('lm-patch-faders [data-channel="31"] lm-fader')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await fixture.whenStable();
    expect(store.channels()[30]).toBe(255);

    // The marks are the Patch view's: Main's faders have none.
    await show('/');
    expect(page.querySelector('lm-main-view lm-fader-strip')).toBeTruthy();
    expect(page.querySelector('lm-main-view lm-fader-strip .role')).toBeNull();
  });

  it('Add puts a light of the list on the first free channels; a light never covers another', async () => {
    await patchWith(stageLight(1, 'Spot', 1, 'PTD', null, 2, 2));
    await show('/patch');

    // RGB, three of them: after the spot, one after another, numbered, not on the plan yet.
    await press(
      [...page.querySelectorAll<HTMLButtonElement>('lm-patch-library .item')].find(
        (item) => item.querySelector('.name')?.textContent?.trim() === 'RGB',
      )!,
    );
    await press(button('Add'));
    expect(said()).toBe('RGB 1 is on channels 4 to 6 (U1).');
    await press(button('Add'));
    await press(button('Add'));
    expect(
      store
        .stage()
        .lights.slice(1)
        .map((light) => [light.name, light.address, light.channels, light.places.length]),
    ).toEqual([
      ['RGB 1', 4, 'RGB', 0],
      ['RGB 2', 7, 'RGB', 0],
      ['RGB 3', 10, 'RGB', 0],
    ]);
    expect(page.querySelector<HTMLInputElement>('lm-patch-light input.name')?.value).toBe('RGB 3'); // the new one is chosen
    expect(new Set(store.stage().lights.map((light) => light.mark)).size).toBe(4); // each its own color
    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="2"]'));

    // The address field moves the chosen light where it fits, and says why not where another light is.
    await type('lm-patch-light input.address', '2');
    expect(said()).toBe('RGB 1 cannot go to 2 (U1): Spot has channels 1 to 3 (U1).');
    expect(page.querySelector<HTMLInputElement>('lm-patch-light input.address')?.value).toBe('4');
    await type('lm-patch-light input.address', '511');
    expect(said()).toBe(
      'RGB 1 cannot go to 511 (U1): it needs 3 channels, and the universe ends at 512 (U1).',
    );
    await type('lm-patch-light input.address', '100');
    expect(store.stage().lights[1].address).toBe(100);
    expect(said()).toBe('RGB 1 is on channels 100 to 102 (U1).');

    // More cells: where they do not fit, the light moves on to free channels.
    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="3"]'));
    await type('lm-patch-light input.number[max="16"]', '4');
    expect(store.stage().lights[2]).toMatchObject({
      name: 'RGB 2',
      channels: 'RGBRGBRGBRGB',
      address: 13,
    });
    expect(said()).toBe(
      'RGB 2 moved to channels 13 to 24 (U1): its 12 channels did not fit at 7 (U1).',
    );
  });

  it('Channels as letters shows the field of the letters for any generic light, RGBW too, with the cursor in it', async () => {
    await patchWith(stageLight(1, 'xBrick', 20, 'RGBW', null, 2, 2));
    await show('/patch');
    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="1"]'));
    const kind = () =>
      [...page.querySelectorAll<HTMLSelectElement>('lm-patch-light select')].find((select) =>
        [...select.options].some((option) => option.value === 'letters'),
      )!;
    const letters = () => page.querySelector<HTMLInputElement>('lm-patch-light input.letters');
    expect(kind().value).toBe('rgbw');
    expect(letters()).toBeNull();

    // the light keeps its channels until others are typed; the field shows them, and has the cursor
    kind().value = 'letters';
    kind().dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(kind().value).toBe('letters');
    expect(letters()?.value).toBe('RGBW');
    expect(store.stage().lights[0].channels).toBe('RGBW');
    await until(() => document.activeElement === letters());

    await type('lm-patch-light input.letters', 'drgbws');
    expect(store.stage().lights[0]).toMatchObject({ channels: 'DRGBWS', address: 20 });
    expect(textOf('lm-patch-light .range')).toBe('20 to 25 (U1)');
  });

  it('a light of Jahoda, Lunet\'s own list, is found and added with a dimmer that gives light only up to its top', async () => {
    const xbrick = {
      library: 'jahoda',
      source: 'jahoda:stairville/novaled-xbrick-rgbw',
      maker: 'Stairville',
      model: 'novaLED xBrick RGBW',
    };
    const channels = [
      { name: 'Dimmer', code: 'D', top: 136, ranges: [{ from: 0, to: 136, label: 'Brightness' }] },
      { name: 'Red', code: 'R', ranges: [] },
      { name: 'Green', code: 'G', ranges: [] },
      { name: 'Blue', code: 'B', ranges: [] },
      { name: 'White', code: 'W', ranges: [] },
      { name: 'Flash', code: 'S', ranges: [] },
    ];
    const index = LISTS['/api/library'] as { info: unknown; lights: unknown[] };
    const lists: Record<string, unknown> = {
      ...LISTS,
      '/api/library': {
        ...index,
        lights: [...index.lights, { ...xbrick, category: 'Color Changer', modes: [{ name: '6-channel', channels: 6 }] }],
      },
      '/api/library/light?source=jahoda%3Astairville%2Fnovaled-xbrick-rgbw': {
        ...xbrick,
        categories: ['Color Changer'],
        modes: [{ name: '6-channel', channels }],
      },
    };
    vi.stubGlobal('fetch', async (url: string) => ({
      ok: url in lists,
      status: url in lists ? 200 : 404,
      json: async () => lists[url],
    }));
    await show('/patch');
    const search = page.querySelector<HTMLInputElement>('lm-patch-library input[type="search"]')!;
    await until(() => !!page.querySelector('lm-patch-library .item'));
    search.value = 'xbrick';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    const item = () => page.querySelector<HTMLButtonElement>('lm-patch-library .item');
    expect(item()?.querySelector('.name')?.textContent?.trim()).toBe('novaLED xBrick RGBW');
    expect(item()?.querySelector('.line')?.textContent?.trim()).toBe('Color Changer · Stairville · Jahoda');

    await press(item());
    await press(button('Add'));
    await until(() => store.stage().lights.length === 1);
    expect(store.stage().lights[0]).toMatchObject({ channels: 'DRGBWS', address: 1 });
    expect(store.stage().types[0].channels[0]).toMatchObject({ code: 'D', top: 136 });
  });

  it('a light of the library is added in its mode, and changes mode; copied after itself; taken out', async () => {
    await show('/patch');
    await until(() =>
      [...page.querySelectorAll('lm-patch-library .section .title')].some(
        (title) => title.textContent?.trim() === 'Maker',
      ),
    );

    // Found by searching, chosen, its second mode, added.
    const search = page.querySelector<HTMLInputElement>('lm-patch-library input[type="search"]')!;
    search.value = 'maker head';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await press(page.querySelector<HTMLButtonElement>('lm-patch-library .item'));
    const mode = page.querySelector<HTMLSelectElement>('lm-patch-library select')!;
    mode.value = '5-channel';
    mode.dispatchEvent(new Event('change'));
    await press(button('Add'));
    await until(() => store.stage().lights.length === 1);
    expect(store.stage().types).toEqual([
      expect.objectContaining({ id: 1, model: 'Head', mode: '5-channel', source: 'maker/head' }),
    ]);
    expect(store.stage().lights[0]).toMatchObject({
      name: 'Head 1',
      address: 1,
      channels: 'PFTFD',
      type: 1,
      homePan: 50, // a new head rests in the middle of its range
      homeTilt: 50,
    });
    expect(said()).toBe('Head 1 is on channels 1 to 5 (U1).');

    // Its modes in the bar; the 3-channel one makes it shorter.
    await until(() => page.querySelectorAll('lm-patch-light select option').length === 2);
    const own = page.querySelector<HTMLSelectElement>('lm-patch-light select')!;
    own.value = '3-channel';
    own.dispatchEvent(new Event('change'));
    await until(() => store.stage().lights[0].channels === 'PTD');
    expect(store.stage().types.map((type) => type.mode)).toEqual(['3-channel']); // a kind no light is goes

    // A copy after it, and its color.
    await press(button('Copy after it'));
    expect(store.stage().lights[1]).toMatchObject({
      name: 'Head 2',
      address: 4,
      channels: 'PTD',
      type: store.stage().lights[0].type,
      places: [],
      homePan: 50,
    });
    await press(button('Violet'));
    expect(store.stage().lights[1].mark).toBe(4);

    // Taken out of the patch: Undo brings it back.
    await press(button('Take out'));
    expect(store.stage().lights.map((light) => light.name)).toEqual(['Head 1']);
    expect(said()).toBe('Head 2 is out of the patch; Undo brings it back.');
  });

  it('lights that share channels (a project from before the patch) are red, and the view says so', async () => {
    await patchWith(
      stageLight(1, 'Par left', 1, 'RGB', null, 2, 2),
      stageLight(2, 'Wash', 3, 'RGBW', null, 4, 2),
      stageLight(3, 'Front', 20, 'D', null, 6, 2),
    );
    await show('/patch');
    expect(
      [...page.querySelectorAll('lm-patch-map .light.shared')].map((block) =>
        block.getAttribute('data-light'),
      ),
    ).toEqual(['1', '2']);
    expect(textOf('lm-patch-view .summary')).toBe(
      '3 lights, on 8 channels. 2 lights share channels: they are red. Move one of them to free channels.',
    );
  });

  it('Clear on the Patch view does what Clear on Main does: every channel fader and memory fader to zero', async () => {
    await patchWith(stageLight(1, 'Spot', 1, 'PTD', null, 2, 2));
    await show('/patch');
    store.setChannel(3, 255);
    store.setChannel(40, 99);
    store.setMemoryLevel(2, 120);
    await fixture.whenStable();
    const clear = page.querySelector<HTMLButtonElement>(
      'lm-patch-view [data-action="master.clear"]',
    )!;
    expect(clear.textContent?.trim()).toBe('Clear');
    await press(clear);
    expect(store.channels()[2]).toBe(0);
    expect(store.channels()[39]).toBe(0);
    expect(store.memoryLevels()[1]).toBe(0);
    expect(connection.methods()).toContain('Clear');
  });

  it('On the plan opens the Stage view with the light chosen; a light not on the plan opens it in Edit, to put it there', async () => {
    await patchWith(stageLight(1, 'Spot', 1, 'PTD', null, 2, 2), {
      ...stageLight(2, 'Spare', 10, 'D', null, 0, 0),
      places: [],
    });
    await show('/patch');

    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="1"]'));
    await press(page.querySelector<HTMLAnchorElement>('lm-patch-light .placed'));
    await until(() => page.querySelector('lm-stage-view') !== null);
    expect(textOf('lm-fixture-panel h3')).toBe('Spot');
    expect(page.querySelector('lm-stage-view [data-light="1"]')?.classList).toContain('selected');
    await until(() => !TestBed.inject(Router).url.includes('?')); // the address loses what it asked for

    await show('/patch');
    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="2"]'));
    expect(textOf('lm-patch-light .placed')).toBe('Not on the plan');
    await press(page.querySelector<HTMLAnchorElement>('lm-patch-light .placed'));
    await until(() => page.querySelector('lm-stage-view') !== null);
    expect(button('Edit the plan').getAttribute('aria-pressed')).toBe('true');
    expect(textOf('lm-stage-panel .chosen h3')).toBe('Spare');
    await press(button('Put it on the plan'));
    expect(store.stage().lights[1].places.length).toBe(1);
  });

  it('a moving head has limits of its pan and tilt: the head never points past them, and the pad of Fixtures frames them', async () => {
    await patchWith(
      stageLight(1, 'Spot', 1, 'PTD', null, 2, 2),
      stageLight(2, 'Par', 4, 'RGB', null, 4, 2),
    );
    await show('/patch');
    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="2"]'));
    expect(page.querySelector('lm-patch-light .axes')).toBeNull(); // a light without pan and tilt has none

    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="1"]'));
    const field = (name: string) => `lm-patch-light input[aria-label="${name}, in per cent"]`;
    expect(page.querySelector<HTMLInputElement>(field('Highest tilt'))!.value).toBe('100');
    await type(field('Lowest tilt'), '10');
    await type(field('Highest tilt'), '60');
    await type(field('Highest pan'), '50');
    // a lower limit over the upper one stops at it
    await type(field('Lowest pan'), '80');
    expect(page.querySelector<HTMLInputElement>(field('Lowest pan'))!.value).toBe('50');
    const spot = () => store.stage().lights.find((light) => light.id === 1)!;
    expect([spot().panLow, spot().panHigh, spot().tiltLow, spot().tiltHigh]).toEqual([
      50, 50, 10, 60,
    ]);
    expect((connection.last('SetStage')?.[0] as StagePlan).lights[0]).toMatchObject({
      tiltLow: 10,
      tiltHigh: 60,
    });

    // what goes out: the tilt at least 10 % and at most 60 %, the pan at 50 % (8 bits: levels 26 and 153, 127)
    await type(field('Lowest pan'), '0');
    store.setChannel(1, 255);
    store.setChannel(2, 0);
    await fixture.whenStable();
    expect(store.output().slice(0, 2)).toEqual([127, 26]);
    store.setChannel(2, 255);
    await fixture.whenStable();
    expect(store.output()[1]).toBe(153);

    // the pad of the Fixtures view frames where it may point
    await show('/fixtures');
    await press(button('Spot: color and settings'));
    const frame = page.querySelector<HTMLElement>('lm-position-pad .allowed');
    expect([frame?.style.left, frame?.style.width, frame?.style.top, frame?.style.height]).toEqual([
      '0%',
      '50%',
      '10%',
      '50%',
    ]);
  });

  it('a moving head rests at a home of its own: the Home fields set it, and a fader that gives the pan something takes it', async () => {
    await patchWith(stageLight(1, 'Spot', 1, 'PTD', null, 2, 2));
    await show('/patch');
    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="1"]'));
    const field = (name: string) => `lm-patch-light input[aria-label="${name}, in per cent"]`;
    // a head of a project from before rests at 0, as it did
    expect(page.querySelector<HTMLInputElement>(field('Pan at rest'))!.value).toBe('0');
    expect(store.output().slice(0, 2)).toEqual([0, 0]);

    await type(field('Pan at rest'), '50');
    await type(field('Tilt at rest'), '25');
    const spot = () => store.stage().lights.find((light) => light.id === 1)!;
    expect([spot().homePan, spot().homeTilt]).toEqual([50, 25]);
    expect((connection.last('SetStage')?.[0] as StagePlan).lights[0]).toMatchObject({
      homePan: 50,
      homeTilt: 25,
    });

    // what goes out: at its home while nothing gives it anything (8 bits: levels 128 and 64)
    await fixture.whenStable();
    expect(store.output().slice(0, 2)).toEqual([128, 64]);
    // a fader that gives the pan something takes it; the tilt stays at home
    store.setChannel(1, 200);
    await fixture.whenStable();
    expect(store.output().slice(0, 2)).toEqual([200, 64]);

    // beyond 100: 100
    await type(field('Pan at rest'), '150');
    expect(page.querySelector<HTMLInputElement>(field('Pan at rest'))!.value).toBe('100');
  });

  it('the patch cannot be changed while the stack is live', async () => {
    await patchWith(stageLight(1, 'Spot', 1, 'PTD', null, 2, 2));
    await show('/patch');
    await stackStands(LIVE);
    expect(textOf('lm-patch-view .summary')).toContain(
      'The stack is live, so the patch cannot be changed.',
    );
    expect(button('Add').disabled).toBe(true);
    await press(page.querySelector<HTMLButtonElement>('lm-patch-map .light[data-light="1"]'));
    expect(button('Take out').disabled).toBe(true);
  });
});
