import { ComponentFixture } from '@angular/core/testing';
import { App } from '../app';
import { DeskStore } from '../desk/desk-store';
import { EMPTY_STAGE, FixtureType, StageLight, StagePlan, TimedStep, UNIVERSE_SIZE } from '../desk/desk-types';
import { NOTE_LINE_SEPARATOR } from '../desk/notes';
import { deskPageHelpers, FakeConnection, startDeskPage, step } from '../testing/desk-page.testing';

describe('the desk page: fixtures', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, press, stackStands, textOf, stageLight, planWith } =
    deskPageHelpers(() => ({ connection, fixture, page, store }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  /** The desk program sends a plan with these lights and one group, "Pars", of the first light. */
  async function planWithGroup(...lights: StageLight[]): Promise<void> {
    connection.emit('StageChanged', {
      ...EMPTY_STAGE,
      lights,
      groups: [{ id: 1, name: 'Pars', lights: [lights[0].id] }],
    } satisfies StagePlan);
    await fixture.whenStable();
  }

  it('the Fixtures view plays the lights of the plan: a fader each, a color, and groups that move all their lights', async () => {
    await planWith(
      stageLight(1, 'Par', 11, 'RGB', null, 2, 8),
      stageLight(2, 'Front', 5, 'D', null, 8, 5),
    );
    await show('/fixtures');
    const strip = (name: string) =>
      [...page.querySelectorAll('lm-fixture-strip')].find(
        (item) =>
          item.querySelector('.swatch')?.getAttribute('aria-label') ===
          `${name}: color and settings`,
      )!;
    // under each key the note, as under a channel fader: where nothing was typed, the name from the stage, dimmed
    const notes = () => [
      ...page.querySelectorAll<HTMLInputElement>('lm-fixture-strip .note input:first-child'),
    ];
    expect(notes().map((field) => [field.placeholder, field.value])).toEqual([
      ['Front', ''],
      ['Par', ''],
    ]);

    // a fixture without a dimmer comes up in white from dark, and its fader keeps its colors' mix
    strip('Par')
      .querySelector('lm-fader')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();
    expect(store.channels().slice(10, 13)).toEqual([255, 255, 255]);
    await press(strip('Front').querySelector<HTMLButtonElement>('button[lmLamp]'));
    expect(store.channels()[4]).toBe(255);

    // its color on top shows it in the panel, with colors to press
    await press(button('Par: color and settings'));
    expect(page.querySelector('lm-fixture-panel h3')?.textContent?.trim()).toBe('Par');
    await press(button('Red'));
    expect(store.channels().slice(10, 13)).toEqual([255, 0, 0]);
    expect(
      strip('Par').querySelector<HTMLElement>('.swatch')!.style.getPropertyValue('--swatch'),
    ).toBe('#ff0000');

    // a new group takes the fixture chosen; its fader moves all its lights, each in its own color
    await press(button('New group'));
    expect(connection.stagePlan.groups).toEqual([{ id: 1, name: 'Group 1', lights: [1] }]);
    const front = page.querySelector<HTMLInputElement>(
      'lm-fixture-panel .members li:first-child input',
    )!;
    front.click(); // Front, the first by its address, joins the group
    await fixture.whenStable();
    expect(connection.stagePlan.groups[0].lights).toEqual([1, 2]);
    strip('Group 1')
      .querySelector('lm-fader')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Home' }));
    await fixture.whenStable();
    expect(store.channels()[4]).toBe(0);
    expect(store.channels().slice(10, 13)).toEqual([0, 0, 0]);
    strip('Group 1')
      .querySelector('lm-fader')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();
    expect(store.channels()[4]).toBe(255);
    expect(store.channels().slice(10, 13)).toEqual([255, 0, 0]); // red again, as it was

    // A note typed under a key belongs to that fixture or group, with the stage plan; the name stays.
    const write = async (name: string, line: 0 | 1, text: string) => {
      const field = strip(name).querySelectorAll<HTMLInputElement>('.note input')[line];
      field.value = text;
      field.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    await write('Par', 1, 'stage left');
    await write('Group 1', 0, 'All');
    expect(connection.stagePlan.lights.find((light) => light.id === 1)).toMatchObject({
      name: 'Par',
      note: NOTE_LINE_SEPARATOR + 'stage left',
    });
    expect(connection.stagePlan.groups[0]).toMatchObject({ name: 'Group 1', note: 'All' });
    expect(
      [...strip('Par').querySelectorAll<HTMLInputElement>('.note input')].map(
        (field) => field.value,
      ),
    ).toEqual(['', 'stage left']);
    expect(strip('Par').querySelector('.note')?.getAttribute('title')).toBe('stage left');

    // While the stack is live a note is lettering only.
    await stackStands({ ...connection.playback.stack, live: true });
    expect(notes().every((field) => field.readOnly)).toBe(true);
  });

  it('a light a memory holds up: its key and its fader go by its own level, as a channel on Main', async () => {
    await planWith(stageLight(2, 'Front', 5, 'D', null, 8, 5));
    connection.emit('MemoryLevelChanged', 1, 255);
    store.memoryLooks.set({ ...store.memoryLooks(), 1: [0, 0, 0, 0, 200, ...Array(507).fill(0)] });
    await show('/fixtures');
    const strip = page.querySelector('lm-fixture-strip')!;
    expect(strip.querySelector('.readout')?.textContent?.trim()).toBe('200'); // what goes out
    expect(store.channels()[4]).toBe(0); // its own dimmer

    // the key asks for full: its own level is 0 (it asked for zero, which the light had already)
    await press(strip.querySelector<HTMLButtonElement>('button[lmLamp]')!);
    expect(store.channels()[4]).toBe(255);
    await press(strip.querySelector<HTMLButtonElement>('button[lmLamp]')!);
    expect(store.channels()[4]).toBe(0);

    // a step of its fader starts from its own level, not from the 200 shown
    strip.querySelector('lm-fader')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    await fixture.whenStable();
    expect(store.channels()[4]).toBeLessThan(30);
  });

  it('the panel of a fixture says what its channels do at their values: in its lists, under its faders and on them', async () => {
    const strobe = {
      name: 'Strobe',
      code: 'S',
      fine: null,
      ranges: [
        { from: 0, to: 31, label: 'Closed', color: null },
        { from: 32, to: 63, label: 'Open', color: null },
        { from: 64, to: 95, label: 'Strobe, slow to fast', color: null },
        { from: 96, to: 255, label: 'Open', color: null },
      ],
    };
    connection.emit('StageChanged', {
      ...EMPTY_STAGE,
      lights: [{ ...stageLight(1, 'Hex bar', 1, 'RGBS', null, 2, 8), type: 1 }],
      types: [
        {
          id: 1,
          maker: 'American DJ',
          model: 'Ultra Hex Bar 12',
          mode: '4-channel',
          source: 'american-dj/ultra-hex-bar-12',
          channels: [
            { name: 'Red', code: 'R', fine: null, ranges: [] },
            { name: 'Green', code: 'G', fine: null, ranges: [] },
            { name: 'Blue', code: 'B', fine: null, ranges: [] },
            strobe,
          ],
        },
      ],
    } satisfies StagePlan);
    await fixture.whenStable();
    await show('/fixtures');
    await press(button('Hex bar: color and settings'));

    // the list of the strobe: every choice with its values, so the two Opens are told apart
    const list = page.querySelector<HTMLSelectElement>('lm-fixture-panel .form select')!;
    expect([...list.options].map((option) => option.text.trim())).toEqual([
      'Closed (0 to 31)',
      'Open (32 to 63)',
      'Strobe, slow to fast (64 to 95)',
      'Open (96 to 255)',
    ]);

    // under the faders: what the fader moved last does at its value
    const said = () =>
      page.querySelector('lm-fixture-panel lm-light-faders .said')?.textContent?.trim();
    expect(said()).toBe(
      'Move a fader to see here what its value does; the pointer on a fader shows all its values.',
    );
    const fader = page.querySelectorAll<HTMLElement>(
      'lm-fixture-panel lm-light-faders lm-fader',
    )[3];
    for (const press of [1, 2])
      fader.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true, detail: press }),
      );
    await fixture.whenStable();
    expect(store.channels()[3]).toBe(32);
    expect(said()).toBe('S (4) at 32: Open (32 to 63)');
    expect(fader.getAttribute('aria-valuetext')).toBe('32, Open');
    expect(list.selectedOptions[0].text.trim()).toBe('Open (32 to 63)');

    // the pointer on a fader: all its values
    const strips = page.querySelectorAll<HTMLElement>('lm-fixture-panel lm-light-faders lm-fader-strip');
    expect(strips[3].title).toBe(
      'Strobe\n0 to 31: Closed\n32 to 63: Open\n64 to 95: Strobe, slow to fast\n96 to 255: Open',
    );
    expect(strips[0].title).toBe('Red');
  });

  it('Clear on the Fixtures view does what Clear on Main does: every channel fader and memory fader to zero', async () => {
    await planWith(stageLight(1, 'Par', 11, 'DRGB', null, 2, 8));
    await show('/fixtures');
    store.setChannel(11, 255);
    store.setChannel(30, 99);
    store.setMemoryLevel(2, 120);
    await fixture.whenStable();
    const clear = page.querySelector<HTMLButtonElement>('lm-fixtures-view [data-action="master.clear"]')!;
    expect(clear.textContent?.trim()).toBe('Clear');
    await press(clear);
    expect(store.channels()[10]).toBe(0);
    expect(store.channels()[29]).toBe(0);
    expect(store.memoryLevels()[1]).toBe(0);
    expect(connection.methods()).toContain('Clear');
  });

  it('a light that mixes its color shows the colors to mix, not the presets of its color macro; a head shows its wheel', async () => {
    const plain = (name: string, code: string) => ({ name, code, fine: null, ranges: [] });
    const presets = {
      name: 'Color Macro',
      code: 'X',
      fine: null,
      ranges: [
        { from: 0, to: 4, label: 'No function', color: null },
        { from: 5, to: 10, label: 'Red', color: '#ff0000' },
        { from: 11, to: 15, label: 'Green', color: '#00ff00' },
      ],
    };
    connection.emit('StageChanged', {
      ...EMPTY_STAGE,
      lights: [
        { ...stageLight(1, 'Par', 1, 'RGBX', null, 2, 2), type: 1 },
        { ...stageLight(2, 'Head', 5, 'PTXD', null, 6, 2), type: 2 },
      ],
      types: [
        { id: 1, maker: 'Maker', model: 'Par', mode: '4-channel', source: 'maker/par', channels: [plain('Red', 'R'), plain('Green', 'G'), plain('Blue', 'B'), presets] },
        { id: 2, maker: 'Maker', model: 'Head', mode: '4-channel', source: 'maker/head', channels: [plain('Pan', 'P'), plain('Tilt', 'T'), { ...presets, name: 'Color Wheel' }, plain('Dimmer', 'D')] },
      ],
    } satisfies StagePlan);
    await show('/fixtures');
    const groups = () => [...page.querySelectorAll('lm-fixture-panel lm-color-picker [role="group"]')].map((group) => group.getAttribute('aria-label'));

    await press(button('Par: color and settings'));
    expect(groups()).toEqual(['Colors']); // its macro stays in the list of Settings
    expect(page.querySelector('lm-fixture-panel .form select')).toBeTruthy();

    await press(button('Head: color and settings'));
    expect(groups()).toEqual(['Color wheel']);
  });

  it('a moving head takes its place from the memory raised last; the master and blackout leave it where it is', async () => {
    await planWith(stageLight(1, 'Head', 1, 'PTD', null, 2, 2));
    const look = (pan: number, tilt: number) => [
      pan,
      tilt,
      255,
      ...new Array<number>(UNIVERSE_SIZE - 3).fill(0),
    ];
    store.memoryLooks.set({ 4: look(10, 20), 5: look(200, 220) });

    store.setMemoryLevel(4, 128);
    expect(store.shownChannels().slice(0, 3)).toEqual([10, 20, 128]); // the place as stored, the dimmer at half
    store.setMemoryLevel(5, 255);
    expect(store.shownChannels().slice(0, 3)).toEqual([200, 220, 255]);
    store.setChannel(1, 99); // a fader moved later takes its own channel
    expect(store.shownChannels().slice(0, 3)).toEqual([99, 220, 255]);
    store.setMemoryLevel(5, 0);
    expect(store.shownChannels().slice(0, 3)).toEqual([99, 20, 128]);

    store.setMaster(128);
    expect(store.output().slice(0, 3)).toEqual([99, 20, 64]);
    connection.emit('BlackoutChanged', true);
    expect(store.output().slice(0, 3)).toEqual([99, 20, 0]);
  });

  it('a moving head takes where it points, its color wheel and the rest each from the fader that took it last', async () => {
    const head: FixtureType = {
      id: 1,
      maker: 'Maker',
      model: 'Head',
      mode: '5-channel',
      source: 'maker/head',
      channels: [
        { name: 'Pan', code: 'P' },
        { name: 'Tilt', code: 'T' },
        {
          name: 'Color Wheel',
          code: 'X',
          ranges: [
            { from: 0, to: 7, label: 'Open', color: '#ffffff' },
            { from: 8, to: 14, label: 'Red', color: '#ff0000' },
          ],
        },
        {
          name: 'Shutter',
          code: 'S',
          ranges: [
            { from: 0, to: 7, label: 'Closed' },
            { from: 8, to: 255, label: 'Open' },
          ],
        },
        { name: 'Dimmer', code: 'D' },
      ],
    };
    connection.emit('StageChanged', {
      ...EMPTY_STAGE,
      types: [head],
      lights: [{ ...stageLight(1, 'Head', 1, 'PTXSD', null, 2, 2), type: 1 }],
    } satisfies StagePlan);
    await fixture.whenStable();
    const look = (...values: number[]) => [
      ...values,
      ...new Array<number>(UNIVERSE_SIZE - values.length).fill(0),
    ];
    store.memoryLooks.set({ 1: look(10, 20), 2: look(0, 0, 11), 3: look(200, 220, 3, 8, 255) });
    store.setChannel(4, 8); // the shutter open and the dimmer up by hand
    store.setChannel(5, 255);

    store.setMemoryLevel(1, 255);
    expect(store.shownChannels().slice(0, 5)).toEqual([10, 20, 0, 8, 255]);
    store.setMemoryLevel(2, 255); // the color comes, the head keeps pointing where it did
    expect(store.shownChannels().slice(0, 5)).toEqual([10, 20, 11, 8, 255]);
    store.setMemoryLevel(3, 255); // a whole look takes every part
    expect(store.shownChannels().slice(0, 5)).toEqual([200, 220, 3, 8, 255]);
    store.setMemoryLevel(3, 0); // each part back to the one that took it before
    expect(store.shownChannels().slice(0, 5)).toEqual([10, 20, 11, 8, 255]);

    // a sequence with a step of the head holds its color and its shutter, not where it points
    store.sequences.set({ 6: { loop: false, steps: [step(1, 255, { target: 'fixture', color: '#ff0000' })] } });
    store.setMemoryLevel(6, 255);
    connection.emit('PlaybackChanged', {
      ...connection.playback,
      sequenceLevels: { channels: [3, 4, 5], levels: [8, 30, 255] },
      sequenceAttributes: [3, 4],
    });
    await fixture.whenStable();
    expect(store.shownChannels().slice(0, 5)).toEqual([10, 20, 8, 30, 255]);

    // of a part it holds, what it does not give goes out at its own fader's level, as the desk program sends it
    connection.emit('PlaybackChanged', {
      ...connection.playback,
      sequenceLevels: { channels: [3, 5], levels: [8, 255] },
      sequenceAttributes: [3],
    });
    await fixture.whenStable();
    expect(store.shownChannels().slice(0, 5)).toEqual([10, 20, 8, 8, 255]); // the shutter at its own 8, not 0
  });

  it('the attributes memories hold show what the desk gives them; right after its own move a page works them out itself', async () => {
    connection.emit('StageChanged', { ...EMPTY_STAGE, lights: [stageLight(1, 'Head', 1, 'PTD', null, 2, 2)] } satisfies StagePlan);
    await fixture.whenStable();
    const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);

    // the desk says memory 3 holds where the head points, at 30 and 40: shown so, though this page has no look of it
    connection.emit('PlaybackChanged', { ...connection.playback, attributes: { channels: [1, 2], levels: [30, 40], memories: [3, 3] } });
    await fixture.whenStable();
    expect(store.shownChannels().slice(0, 3)).toEqual([30, 40, 0]);
    // a message of a lighter round without them: as they were
    connection.emit('PlaybackChanged', { ...connection.playback, partial: true });
    await fixture.whenStable();
    expect(store.shownChannels().slice(0, 2)).toEqual([30, 40]);

    // this page moves the tilt: until the desk can have had it, its own working out (its fader took the tilt)
    store.setChannel(2, 90);
    expect(store.shownChannels().slice(0, 2)).toEqual([0, 90]);
    // a while later the desk's word again: the tilt its own, the pan still the memory's
    now.mockReturnValue(10_500);
    connection.emit('PlaybackChanged', { ...connection.playback, attributes: { channels: [1], levels: [30], memories: [3] } });
    await fixture.whenStable();
    expect(store.shownChannels().slice(0, 2)).toEqual([30, 90]);

    // another device moves the pan's fader: no playback comes while nothing moves, so the desk's word is older than
    // what the page knows, and the page works it out itself, as before (its fader took the pan)
    connection.emit('ChannelChanged', 1, 50);
    await fixture.whenStable();
    expect(store.shownChannels().slice(0, 2)).toEqual([50, 90]);
    now.mockRestore();
  });

  it('a step of a sequence can be a fixture or a group, in a color', async () => {
    await planWithGroup(
      stageLight(1, 'Par', 11, 'RGB', null, 2, 8),
      stageLight(2, 'Front', 5, 'D', null, 8, 5),
    );
    await show('/sequences');
    await press(button('Work on memory 3'));
    const kind = page.querySelector<HTMLSelectElement>(
      'select[aria-label="Step 1.0, channel, memory, fixture, group, effect, sound or release"]',
    )!;
    expect([...kind.options].map((option) => option.text.trim())).toEqual([
      'Channel (U1)',
      'Memory',
      'Fixture',
      'Group',
      'Effect',
      'Sound',
      'Release',
    ]);

    // a fixture: the first by its address, which the closed field shows; its name is the note
    kind.value = 'fixture';
    kind.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetSequence')?.[1]).toMatchObject({
      steps: [
        { ...step(5, 200), target: 'fixture', number: 2, color: null },
        step(6, 100, { wait: 0 }),
      ],
    });
    const first = page.querySelectorAll('lm-sequences-view table.steps tbody tr')[0];
    expect(
      first.querySelector<HTMLSelectElement>('td.number select')!.selectedOptions[0].text.trim(),
    ).toBe('5 (U1)');
    expect(first.querySelector('td.note')?.textContent?.trim()).toBe('Front');

    // its color: the colors of the Fixtures page. A press only chooses, the window shows it; Use gives it to the step.
    const colorWindow = page.querySelector<HTMLDialogElement>('lm-step-color-dialog dialog')!;
    const sent = connection.calls.length;
    await press(button('Step 1.0, color'));
    await press(
      page.querySelector<HTMLButtonElement>('lm-step-color-dialog button[aria-label="Blue"]'),
    );
    await press(
      page.querySelector<HTMLButtonElement>('lm-step-color-dialog button[aria-label="Red"]'),
    );
    expect(colorWindow.open).toBe(true);
    expect(textOf('lm-step-color-dialog .chosen')).toBe('Chosen: #ff0000');
    expect(connection.calls.slice(sent).map((call) => call.method)).not.toContain('SetSequence');
    await press(button('Use this color'));
    expect(colorWindow.open).toBe(false);
    expect(connection.last('SetSequence')?.[1]).toMatchObject({
      steps: [{ target: 'fixture', number: 2, color: '#ff0000' }, step(6, 100, { wait: 0 })],
    });

    // Cancel leaves the step as it was
    const before = connection.calls.length;
    await press(button('Step 1.0, color'));
    expect(textOf('lm-step-color-dialog .chosen')).toBe('Chosen: #ff0000'); // it opens on the step's color
    await press(button('White, no color'));
    expect(textOf('lm-step-color-dialog .chosen')).toBe('Chosen: white, no color');
    await press(
      page.querySelector<HTMLButtonElement>('lm-step-color-dialog .actions button:nth-child(2)'),
    ); // Cancel
    expect(colorWindow.open).toBe(false);
    expect(connection.calls.slice(before).map((call) => call.method)).not.toContain('SetSequence');

    // a group: its name is the note, "G1" the closed field
    kind.value = 'group';
    kind.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetSequence')?.[1]).toMatchObject({
      steps: [{ target: 'group', number: 1, color: '#ff0000' }, step(6, 100, { wait: 0 })],
    });
    expect(
      first.querySelector<HTMLSelectElement>('td.number select')!.selectedOptions[0].text.trim(),
    ).toBe('G1');
    expect(first.querySelector('td.note')?.textContent?.trim()).toBe('Pars');
  });

  it('Rec seq takes steps of fixtures and groups from the Fixtures page, in the color they show', async () => {
    await planWithGroup(
      stageLight(1, 'Par', 11, 'RGB', null, 2, 8),
      stageLight(2, 'Front', 5, 'D', null, 8, 5),
    );
    store.setChannel(11, 255); // the par is red
    store.pressFunction('record');
    store.pressMemory(9);
    await show('/fixtures');
    const key = (name: string) =>
      [...page.querySelectorAll('lm-fixture-strip')]
        .find(
          (item) =>
            item.querySelector('.swatch')?.getAttribute('aria-label') ===
            `${name}: color and settings`,
        )!
        .querySelector<HTMLButtonElement>('button[lmLamp]')!;

    await press(key('Par'));
    expect(connection.last('AddSequenceStep')).toEqual([
      9,
      { ...step(1, 255), target: 'fixture', color: '#ff0000' },
    ]);
    await press(key('Pars'));
    expect(connection.last('AddSequenceStep')).toEqual([
      9,
      { ...step(1, 255), target: 'group', color: '#ff0000' },
    ]);
    expect(store.channels()[10]).toBe(255); // the key put in a step and did not switch the par
    expect(key('Par').querySelector('.steps')?.textContent?.trim()).toBe('1');
  });

  it('a template runs over the fixtures of a group, in a color', async () => {
    connection.emit('StageChanged', {
      ...EMPTY_STAGE,
      lights: [
        stageLight(4, 'Right', 30, 'RGB', null, 2, 8),
        stageLight(3, 'Left', 20, 'RGB', null, 8, 5),
      ],
      groups: [{ id: 1, name: 'Pars', lights: [4, 3] }],
    } satisfies StagePlan);
    await fixture.whenStable();
    await show('/sequences');
    await press(button('Work on memory 3'));
    await press(button('Make the steps from a template'));
    await press(button('Chase'));
    const target = page.querySelector<HTMLSelectElement>('#template-target')!;
    target.value = 'group';
    target.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await press(
      page.querySelector<HTMLButtonElement>('lm-template-dialog button[aria-label="Blue"]'),
    );
    await press(button('Make the steps'));

    const steps = (connection.last('SetSequence')?.[1] as { steps: TimedStep[] }).steps;
    // the lights of the group by their address: Left (20), then Right (30)
    expect(steps.map((made) => [made.target, made.number, made.color])).toEqual([
      ['fixture', 3, '#0000ff'],
      ['fixture', 4, '#0000ff'],
    ]);
  });
});
