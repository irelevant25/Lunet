import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '../app';
import { DeskSettings } from '../desk/desk-settings';
import { DeskStore } from '../desk/desk-store';
import { EMPTY_STAGE, StagePlan } from '../desk/desk-types';
import { deskPageHelpers, FakeConnection, LIVE, startDeskPage } from '../testing/desk-page.testing';

describe('the desk page: the Stage view', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const {
    show,
    button,
    press,
    stackStands,
    until,
    textOf,
    lenses,
    stageLight,
    planWith,
    pressLight,
  } = deskPageHelpers(() => ({ connection, fixture, page, store }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  it('the Stage view shows every light in the color its channels give it, after the master, dark in blackout', async () => {
    await planWith(
      stageLight(1, 'Pot red', 3, 'D', '#ff2000', 2, 8),
      stageLight(2, 'LED bar', 11, 'RGBRGB', null, 8, 1),
      stageLight(3, 'Spot', 5, 'D', null, 8, 5),
      stageLight(4, 'Hazer', 20, 'X', null, -1, 1),
    );
    await show('/stage');
    expect(page.querySelectorAll('lm-stage-view .light').length).toBe(4);
    expect(lenses(1)).toEqual(['0 0 0']); // dark until its channel is up

    store.setChannel(3, 255);
    store.setChannel(11, 255); // red of the first cell of the bar
    store.setChannel(16, 255); // blue of the second
    store.setChannel(20, 255);
    await fixture.whenStable();
    expect(lenses(1)).toEqual(['255 32 0']);
    expect(lenses(2)).toEqual(['255 0 0', '0 0 255']);
    expect(page.querySelector<HTMLElement>('[data-light="4"] .level')?.style.height).toBe('100%'); // the hazer gives no light

    // A memory that holds the channel lights it too: memory 2 has channel 5 at 200.
    store.setMemoryLevel(2, 255);
    await fixture.whenStable();
    expect(lenses(3)).not.toEqual(['0 0 0']);

    // The master dims what goes out; blackout darkens it all.
    store.setMaster(128);
    await fixture.whenStable();
    expect(lenses(1)).toEqual(['186 23 0']);
    connection.emit('BlackoutChanged', true);
    await fixture.whenStable();
    expect(lenses(1)).toEqual(['0 0 0']);
    expect(textOf('lm-stage-view .summary')).toContain('Blackout is on');
  });

  it('Edit lists the lights of the patch, to put on the plan as often as there are of them; a place moves and comes off, the light stays', async () => {
    await planWith(stageLight(1, 'Par', 1, 'DRGBS', null, 2, 8), {
      ...stageLight(2, 'House', 6, 'D', null, 0, 0),
      places: [],
    });
    await show('/stage');
    expect(page.querySelector('[data-light="2"]')).toBeNull(); // in the patch, not on the plan
    expect(page.querySelector('[data-action="stage.add"]')).toBeNull(); // lights come from Patch now
    await press(button('Edit the plan'));
    expect(button('Edit the plan').getAttribute('aria-pressed')).toBe('true');

    // The lights of the patch, by their channels, with how often each stands on the plan.
    const rows = () =>
      [...page.querySelectorAll('lm-stage-panel .row')].map((row) =>
        [...row.querySelectorAll('.name, .line, .count')]
          .map((part) => part.textContent?.trim())
          .join(' / '),
      );
    expect(rows()).toEqual([
      'Par / 1 to 5 (U1) · Channels DRGBS / on the plan',
      'House / 6 (U1) · Dimmer, one color / not on the plan',
    ]);

    // Chosen in the list, it comes onto the plan with a key (or by a drag): twice, two lamps on one channel.
    await press(page.querySelectorAll<HTMLButtonElement>('lm-stage-panel .row')[1]);
    await press(button('Put it on the plan'));
    await press(button('Put one more on the plan'));
    expect(store.stage().lights[1].places.length).toBe(2);
    expect(page.querySelectorAll('[data-light="2"]').length).toBe(2);
    expect(textOf('lm-stage-panel .which')).toBe('2 of 2 on the plan');
    // ‹ › choose its other places, one after the other, and the plan marks the one chosen
    await press(button('Its place before'));
    expect(textOf('lm-stage-panel .which')).toBe('1 of 2 on the plan');
    expect(page.querySelector('[data-light="2"][data-place="0"]')?.classList).toContain('selected');
    expect(page.querySelector('[data-light="2"][data-place="1"]')?.classList).not.toContain(
      'selected',
    );
    await press(button('Its next place'));
    await press(button('Its next place'));
    expect(textOf('lm-stage-panel .which')).toBe('1 of 2 on the plan'); // round from the last to the first
    await press(button('Its next place'));
    expect(textOf('lm-stage-view .summary')).toBe(
      'House is on the plan 2 times now: all of them on channel 6 (U1).',
    );
    expect(connection.last('SetStage')?.[0]).toEqual(store.stage());

    // The arrow keys move the chosen place by half a square; the other stays.
    const second = page.querySelector<HTMLElement>('[data-light="2"][data-place="1"]')!;
    const before = store.stage().lights[1].places;
    second.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect(store.stage().lights[1].places[1].x).toBe(before[1].x + 0.5);
    expect(store.stage().lights[1].places[0]).toEqual(before[0]);

    // Delete takes that place off the plan: the light stays in the patch, at its other place.
    second.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
    expect(store.stage().lights.map((light) => light.places.length)).toEqual([1, 1]);
    expect(textOf('lm-stage-view .summary')).toBe(
      'One House is off the plan; it stays at 1 place, on channel 6 (U1).',
    );

    // Take every light off the plan: the patch stays as it is.
    await press(button('Close'));
    await press(button('Take every light off the plan'));
    expect(store.stage().lights.map((light) => [light.name, light.places.length])).toEqual([
      ['Par', 0],
      ['House', 0],
    ]);
  });

  it('a click on a light shows it at the right as on Fixtures: its color, and the faders of its channels, which are those of Main', async () => {
    await planWith(
      stageLight(1, 'Par', 11, 'DRGB', null, 2, 8),
      stageLight(2, 'Spot', 5, 'D', null, 8, 5),
    );
    await show('/stage');
    // The panel is always there, so that the plan keeps its size: with nothing chosen, what a click does.
    const nothingChosen = () =>
      textOf('lm-stage-panel h3') === 'Light' && page.querySelector('lm-fixture-panel') === null;
    expect(nothingChosen()).toBe(true);

    // The panel of the Fixtures view: the light's color to pick, and Main's faders of its channels.
    await pressLight(1);
    expect(page.querySelector('lm-stage-panel')).toBeNull();
    expect(textOf('lm-fixture-panel h3')).toBe('Par');
    expect(textOf('lm-fixture-panel .facts')).toBe('RGB, dimmer first; channels 11 to 14 (U1)');
    expect(page.querySelector('lm-fixture-panel lm-color-picker')).toBeTruthy();
    expect(page.querySelector('#place-width')).toBeNull(); // out of Edit its place cannot be changed...
    expect(page.querySelectorAll('lm-fixture-panel lm-light-faders lm-fader-strip').length).toBe(4);
    const faders = [...page.querySelectorAll<HTMLElement>('lm-light-faders lm-fader')];
    expect(faders.map((fader) => fader.getAttribute('aria-label'))).toEqual([
      'Channel 11 (U1), dimmer',
      'Channel 12 (U1), red',
      'Channel 13 (U1), green',
      'Channel 14 (U1), blue',
    ]);

    // ...but its faders work: the dimmer and the red to full, and the light is red.
    for (const fader of faders.slice(0, 2))
      fader.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await fixture.whenStable();
    expect(store.channels().slice(10, 14)).toEqual([255, 255, 0, 0]);
    expect(lenses(1)).toEqual(['255 0 0']);
    await new Promise((resolve) => setTimeout(resolve, 40)); // fader moves are sent a moment later
    expect(connection.calls).toContainEqual({ method: 'SetChannel', args: [12, 255] });

    // A memory that holds a channel holds its fader up here too: memory 2 has channel 5 at 200.
    await pressLight(2);
    store.setMemoryLevel(2, 255);
    await fixture.whenStable();
    expect(page.querySelector('lm-light-faders lm-fader')?.getAttribute('aria-valuenow')).toBe(
      '200',
    );

    // A press beside the lights, or Close, lets the light go.
    page
      .querySelector('lm-stage-view .plan')!
      .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    await fixture.whenStable();
    expect(nothingChosen()).toBe(true);
    await pressLight(2);
    await press(button('Close'));
    expect(nothingChosen()).toBe(true);

    // In Edit the panel shows its place on the plan, and says where its name and channels are set.
    await press(button('Edit the plan'));
    await pressLight(1);
    expect(page.querySelector('#place-width')).toBeTruthy();
    expect(textOf('lm-stage-panel .facts')).toBe(
      'RGB, dimmer first, on channels 11 to 14 (U1) · name, kind and channels on Patch',
    );
  });

  it('several lights are chosen by Ctrl and a click or by a frame: a color for all of them, and in Edit their shape, size and turn, one more of each, a move, and off the plan', async () => {
    await planWith(
      stageLight(1, 'Par 1', 1, 'DRGB', null, 2, 2),
      stageLight(2, 'Par 2', 5, 'DRGB', null, 6, 2),
      stageLight(3, 'House', 9, 'D', null, 10, 6),
    );
    await show('/stage');
    const plan = page.querySelector<HTMLElement>('lm-stage-view .plan')!;
    const chosen = () =>
      [...page.querySelectorAll('lm-stage-view .light.selected')].map(
        (light) => `${light.getAttribute('data-light')}.${light.getAttribute('data-place')}`,
      );
    /** A press with Ctrl on a place of a light. */
    async function ctrlPress(id: number, place = 0): Promise<void> {
      page
        .querySelector(`[data-light="${id}"][data-place="${place}"]`)!
        .dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, ctrlKey: true }));
      await fixture.whenStable();
    }
    /** A frame drawn over the plan, from one point to another, in pixels of the plan. */
    async function frameFrom(
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      ctrlKey = false,
    ): Promise<void> {
      for (const [type, x, y] of [
        ['pointerdown', x1, y1],
        ['pointermove', x2, y2],
        ['pointerup', x2, y2],
      ] as const) {
        plan.dispatchEvent(
          new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y, ctrlKey }),
        );
        await fixture.whenStable();
      }
    }

    // Ctrl and a click: both pars chosen together, and a color for both of them in the panel.
    await ctrlPress(1);
    await ctrlPress(2);
    expect(chosen()).toEqual(['1.0', '2.0']);
    expect(page.querySelector('lm-fixture-panel')).toBeNull();
    expect(textOf('lm-stage-many h3')).toBe('2 lights chosen');
    expect(textOf('lm-stage-many .facts')).toBe('Par 1, Par 2');
    await press(button('Red'));
    expect(store.channels().slice(0, 8)).toEqual([255, 255, 0, 0, 255, 255, 0, 0]);
    // Ctrl and a click again takes one out: the other is chosen alone, in the panel of the Fixtures view.
    await ctrlPress(2);
    expect(chosen()).toEqual(['1.0']);
    expect(textOf('lm-fixture-panel h3')).toBe('Par 1');

    // A frame from beside the lights chooses those whose middle is in it: a square is 10 pixels here.
    plan.getBoundingClientRect = () => new DOMRect(0, 0, 200, 160);
    await frameFrom(30, 30, 90, 50);
    expect(chosen()).toEqual(['1.0', '2.0']);
    // with Ctrl the lights of the next frame join them; a press beside the lights lets all of them go
    await frameFrom(110, 70, 130, 90, true);
    expect(chosen()).toEqual(['1.0', '2.0', '3.0']);
    expect(textOf('lm-stage-many h3')).toBe('3 lights chosen');
    expect(textOf('lm-stage-many .hint')).toContain('A light with a color wheel');
    plan.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 5, clientY: 5 }),
    );
    plan.dispatchEvent(
      new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 5, clientY: 5 }),
    );
    await fixture.whenStable();
    expect(chosen()).toEqual([]);

    // In Edit: the shape, size and turn of all of them at once.
    await press(button('Edit the plan'));
    await frameFrom(30, 30, 90, 50);
    expect(chosen()).toEqual(['1.0', '2.0']);
    expect(page.querySelector('lm-stage-panel .patch')).not.toBeNull(); // the lights of the patch stay above
    await press(button('Square'));
    const width = page.querySelector<HTMLInputElement>('#many-width')!;
    width.value = '2';
    width.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    await press(button('Turn each right by 45°'));
    const placeOf = (id: number, index = 0) =>
      store.stage().lights.find((light) => light.id === id)!.places[index];
    for (const id of [1, 2])
      expect(placeOf(id)).toMatchObject({ shape: 'square', width: 2, depth: 1, angle: 45 });
    expect(placeOf(3)).toMatchObject({ shape: 'round', width: 1, angle: 0 });
    expect(textOf('lm-stage-many .pair:last-child span:last-child')).toBe('45°');

    // The arrow keys move all of them as far.
    const before = [placeOf(1), placeOf(2)];
    page
      .querySelector('[data-light="2"][data-place="0"]')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
    await fixture.whenStable();
    expect([placeOf(1).y - before[0].y, placeOf(2).y - before[1].y]).toEqual([0.5, 0.5]);
    expect(placeOf(1).x).toBe(before[0].x);

    // One more of each: the copies stand beside them in the same order, and are chosen now.
    await press(button('Put one more of each on the plan'));
    expect(store.stage().lights.map((light) => light.places.length)).toEqual([2, 2, 1]);
    expect(chosen()).toEqual(['1.1', '2.1']);
    expect(placeOf(1, 1).x).toBe(placeOf(1).x);
    expect(placeOf(2, 1).x - placeOf(1, 1).x).toBe(placeOf(2).x - placeOf(1).x);
    expect(placeOf(1, 1).y).toBeGreaterThan(placeOf(1).y);
    expect(placeOf(1, 1)).toMatchObject({ shape: 'square', width: 2, angle: 45 });
    expect(textOf('lm-stage-view .summary')).toContain('2 more places are on the plan');

    // Off the plan: the copies go, the lights stay in the patch at their first places.
    await press(button('Take them off the plan'));
    expect(store.stage().lights.map((light) => light.places.length)).toEqual([1, 1, 1]);
    expect(chosen()).toEqual([]);
    expect(textOf('lm-stage-view .summary')).toBe(
      '2 places are off the plan; their lights stay in the patch.',
    );
    // Ctrl with Enter on a light chooses it with the others, as Ctrl and a click does.
    await pressLight(1);
    page
      .querySelector('[data-light="3"][data-place="0"]')!
      .dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    await fixture.whenStable();
    expect(chosen()).toEqual(['1.0', '3.0']);
    // Delete takes all of them off the plan
    page
      .querySelector('[data-light="3"][data-place="0"]')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }),
      );
    await fixture.whenStable();
    expect(store.stage().lights.map((light) => light.places.length)).toEqual([0, 1, 0]);
  });

  it('a double click puts the faders of a light to full and back; Clear does what Clear on Main does', async () => {
    await planWith(
      stageLight(1, 'Par', 11, 'DRGBS', null, 2, 8),
      stageLight(2, 'Spot', 5, 'D', null, 8, 5),
    );
    await show('/stage');
    const twice = (id: number) =>
      page
        .querySelector(`[data-light="${id}"]`)!
        .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));

    twice(1);
    await fixture.whenStable();
    expect(store.channels().slice(10, 15)).toEqual([255, 255, 255, 255, 0]); // the strobe stays
    expect(lenses(1)).toEqual(['255 255 255']);
    twice(1);
    await fixture.whenStable();
    expect(store.channels().slice(10, 15)).toEqual([0, 0, 0, 0, 0]);

    // Clear: the key of the main view, the same action: every channel fader and memory fader to zero.
    twice(1);
    twice(2);
    store.setChannel(30, 99);
    store.setMemoryLevel(2, 120);
    await fixture.whenStable();
    const clear = page.querySelector<HTMLButtonElement>(
      'lm-stage-view [data-action="master.clear"]',
    )!;
    expect(clear.textContent?.trim()).toBe('Clear');
    await press(clear);
    expect(store.channels().slice(10, 15)).toEqual([0, 0, 0, 0, 0]);
    expect(store.channels()[4]).toBe(0);
    expect(store.channels()[29]).toBe(0); // a channel that no light uses goes down too, as on Main
    expect(store.memoryLevels()[1]).toBe(0);
    expect(connection.methods()).toContain('Clear');
  });

  it('a light that strobes flashes on the Stage view, never more than three times a second, with a mark of how fast', async () => {
    const color = (name: string, code: string) => ({ name, code, fine: null, ranges: [] });
    const strobe = {
      name: 'Strobe',
      code: 'S',
      fine: null,
      ranges: [
        { from: 0, to: 31, label: 'Closed', color: null },
        { from: 32, to: 63, label: 'Open', color: null },
        { from: 64, to: 255, label: 'Strobe, 1Hz to 20Hz', color: null },
      ],
    };
    connection.emit('StageChanged', {
      ...EMPTY_STAGE,
      lights: [
        { ...stageLight(1, 'Bar', 1, 'RGBS', null, 2, 2), type: 1 },
        stageLight(2, 'Par', 11, 'RGBS', null, 6, 2),
      ],
      types: [
        {
          id: 1,
          maker: 'Maker',
          model: 'Bar',
          mode: '4-channel',
          source: 'maker/bar',
          channels: [color('Red', 'R'), color('Green', 'G'), color('Blue', 'B'), strobe],
        },
      ],
    } satisfies StagePlan);
    await show('/stage');
    const body = (id: number) => page.querySelector<HTMLElement>(`[data-light="${id}"] .fixture`)!;
    const mark = (id: number) =>
      page.querySelector(`[data-light="${id}"] .strobe-mark`)?.textContent?.trim();

    // red with its shutter open: steady light
    store.setChannel(1, 255);
    store.setChannel(4, 40);
    await fixture.whenStable();
    expect(body(1).classList).not.toContain('strobe');
    expect(mark(1)).toBeUndefined();

    // a strobe of 20 a second: the screen flashes 3 times a second, and the mark says the 20
    store.setChannel(4, 255);
    await fixture.whenStable();
    expect(body(1).classList).toContain('strobe');
    expect(body(1).dataset['strobe']).toBe('strobe');
    expect(body(1).style.getPropertyValue('--strobe-period')).toBe('0.333s');
    expect(mark(1)).toBe('⚡ 20 Hz');
    expect(page.querySelector('[data-light="1"]')?.getAttribute('title')).toBe(
      'Bar: channels 1 to 4 (U1); strobe, 20 Hz',
    );

    // a light of letters says nothing of its strobe: above its first values it strobes, at a speed it does not say
    store.setChannel(11, 255);
    store.setChannel(14, 128);
    await fixture.whenStable();
    expect(mark(2)).toBe('⚡');

    // a light that gives no light shows no strobe
    store.setChannel(1, 0);
    await fixture.whenStable();
    expect(body(1).classList).not.toContain('strobe');
  });

  it('the faders of the main view say what the plan has on a channel where no note was typed', async () => {
    await planWith(stageLight(1, 'Spot', 1, 'PTD', null, 2, 2));
    const fields = [
      ...page.querySelectorAll<HTMLInputElement>(
        '[aria-label="Note for Channel 1 (U1)"], [aria-label="Note for Channel 1 (U1), second line"]',
      ),
    ];
    expect(fields.map((field) => field.placeholder)).toEqual(['Spot', 'Pan']);
    expect(fields.map((field) => field.value)).toEqual(['', '']);
  });

  it('a place of a light is round or square and as big as some squares; one cell lights all of it, cells divide it', async () => {
    await planWith(stageLight(1, 'Bar', 11, 'RGB', null, 3, 2));
    await show('/stage');
    await press(button('Edit the plan'));
    await pressLight(1);

    await press(button('Square'));
    const width = page.querySelector<HTMLInputElement>('#place-width')!;
    width.value = '4';
    width.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    // four squares wide and one deep, lying on the lines of the grid (from 2 to 6 across, 2 to 3 deep)
    expect(store.stage().lights[0].places[0]).toMatchObject({
      shape: 'square',
      width: 4,
      depth: 1,
      x: 4,
      y: 2.5,
    });
    await press(button('Turn right by 45°'));
    expect(store.stage().lights[0].places[0].angle).toBe(45);
    await press(button('Turn left by 45°'));
    const fixtureOf = () => page.querySelector<HTMLElement>('[data-light="1"] .fixture')!;
    expect(fixtureOf().classList).toContain('square');
    expect(fixtureOf().style.getPropertyValue('--w')).toBe('3.92');

    // One cell: red on its channel, and all of the bar is red.
    store.setChannel(11, 255);
    await fixture.whenStable();
    expect(lenses(1)).toEqual(['255 0 0']);

    // Four cells (the Patch view makes it so): they divide it, and only the first is red.
    store.setStage({
      ...store.stage(),
      lights: [{ ...store.stage().lights[0], channels: 'RGBRGBRGBRGB' }],
    });
    await fixture.whenStable();
    expect(lenses(1)).toEqual(['255 0 0', '0 0 0', '0 0 0', '0 0 0']);
  });

  it('a picture lies under the stage or under the whole plan, and shows through as brightly as set', async () => {
    await show('/stage');
    await press(button('Edit the plan'));
    expect(page.querySelector('lm-stage-view img.picture')).toBeNull();

    // Another page put a picture under the plan: the plan names it, and the page fetches it.
    connection.stagePicture = 'data:image/png;base64,iVBORw0KGgo=';
    connection.emit('StageChanged', {
      ...EMPTY_STAGE,
      pictureId: '0123456789abcdef',
    } satisfies StagePlan);
    await until(() => page.querySelector('lm-stage-view img.picture') !== null);
    const picture = () => page.querySelector<HTMLImageElement>('lm-stage-view img.picture')!;
    expect(picture().src).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(picture().style.opacity).toBe('0.6');
    expect(picture().style.left).toBe('10%'); // on the stage: 2 of the 20 squares of the plan beside it

    const over = page.querySelector<HTMLSelectElement>('#picture-over')!;
    over.value = 'plan';
    over.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetStage')?.[0]).toMatchObject({ pictureOver: 'plan' });
    expect(picture().style.left).toBe('0%');

    const opacity = page.querySelector<HTMLInputElement>('#picture-opacity')!;
    opacity.value = '30';
    opacity.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetStage')?.[0]).toMatchObject({ pictureOpacity: 0.3 });
    expect(picture().style.opacity).toBe('0.3');

    await press(button('Remove the picture'));
    expect(connection.last('SetStagePicture')).toEqual([null]);
    expect(page.querySelector('lm-stage-view img.picture')).toBeNull();
  });

  it('the stage plan cannot be changed while the stack is live', async () => {
    await show('/stage');
    await press(button('Edit the plan'));
    expect(page.querySelector('#stage-width')).toBeTruthy();

    await stackStands(LIVE);
    expect(page.querySelector('#stage-width')).toBeNull(); // Edit is over: the panel says what a click does
    expect(button('Edit the plan').disabled).toBe(true);
    expect(textOf('lm-stage-view .summary')).toContain('The stack is live');
    expect(textOf('lm-stage-view .nothing')).toBe(
      'No lights yet: Patch puts them on their channels, then they come onto the plan here.',
    );
  });

  it('the Stage view hides the stack with its key Left panel, and the plan takes its room', async () => {
    await show('/stage');
    expect(page.querySelector('lm-stage-stack')).toBeTruthy();
    await press(button('Left panel'));
    expect(page.querySelector('lm-stage-stack')).toBeNull();
    expect(page.querySelector('lm-stage-view')?.classList).toContain('no-stack');
    expect(TestBed.inject(DeskSettings).stageStack()).toBe(false);
    expect(button('Left panel').getAttribute('aria-pressed')).toBe('false');

    // both hidden: the plan alone; the stack comes back with a press
    await press(button('Right panel'));
    expect(page.querySelector('lm-stage-view')?.classList).toContain('no-panel');
    await press(button('Left panel'));
    expect(page.querySelector('lm-stage-stack')).toBeTruthy();
    expect(page.querySelector('lm-stage-view')?.classList).not.toContain('no-stack');
  });

  it('the Stage view hides the panel of the light with its key Right panel, and Edit shows it again', async () => {
    await show('/stage');
    expect(page.querySelector('lm-stage-panel')).toBeTruthy();
    await press(button('Right panel'));
    expect(page.querySelector('lm-stage-panel')).toBeNull();
    expect(page.querySelector('lm-stage-view')?.classList).toContain('no-panel');
    expect(TestBed.inject(DeskSettings).stagePanel()).toBe(false);
    await press(button('Edit the plan'));
    expect(page.querySelector('lm-stage-panel')).toBeTruthy();
    await press(button('Edit the plan'));
    await press(button('Right panel'));
    expect(page.querySelector('lm-stage-panel')).toBeTruthy();
  });
});
