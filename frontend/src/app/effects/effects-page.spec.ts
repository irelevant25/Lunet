import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '../app';
import { ACTION_GROUPS, actionWithId } from '../desk/desk-actions';
import { DeskSettings } from '../desk/desk-settings';
import { DeskStore } from '../desk/desk-store';
import { Effect } from './effects';
import { deskPageHelpers, FakeConnection, startDeskPage } from '../testing/desk-page.testing';

describe('the desk page: effects', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, press, until, lenses, stageLight, planWith, wait } = deskPageHelpers(
    () => ({ connection, fixture, page, store }),
  );

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  /** An effect of the project, as the desk program keeps it. */
  function anEffect(number: number, more: Partial<Effect> = {}): Effect {
    return {
      number,
      name: `Effect ${number}`,
      kind: 'intensity',
      shape: 'sine',
      group: null,
      lights: [],
      speed: 60,
      size: 100,
      spread: 100,
      direction: 'forward',
      order: 'address',
      blocks: 1,
      wings: 1,
      fadeIn: 0,
      fadeOut: 0,
      duty: 50,
      colors: [],
      angle: 0,
      seed: 0,
      ...more,
    };
  }

  /** The keys of a row of the editor, by the row's id ("effect-kind"). */
  function rowKeys(row: string): HTMLButtonElement[] {
    return [...page.querySelectorAll<HTMLButtonElement>(`#${row} button`)];
  }

  /** A key of a row of the editor by what it says. */
  function rowKey(row: string, words: string): HTMLButtonElement {
    const found = rowKeys(row).find((key) => key.textContent?.trim() === words);
    if (!found) throw new Error(`no key "${words}" in #${row}`);
    return found;
  }

  /** The effect the page sent last. */
  function sent(): Effect {
    return connection.last('SetEffect')?.[0] as Effect;
  }

  /** A key of the keyboard on a fader or a knob, and the time the store takes to send the change. */
  async function keyOn(target: Element | null, key: string): Promise<void> {
    target!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await wait(200);
  }

  /** The rows of the list of layers, and the key of each that chooses it. */
  function layerRows(): HTMLElement[] {
    return [...page.querySelectorAll<HTMLElement>('lm-effect-layers .row')];
  }

  function layerKeys(): HTMLButtonElement[] {
    return [...page.querySelectorAll<HTMLButtonElement>('lm-effect-layers button.layer')];
  }

  /** A tab of the layer's fields: Shape (what it is) or Timing (how it runs). */
  async function showTab(tab: 'shape' | 'timing'): Promise<void> {
    await press(page.querySelector<HTMLButtonElement>(`#effect-tab-${tab}`));
  }

  it('the Effects view makes an effect of a kind, and its editor changes it', async () => {
    await show('/effects');
    expect(page.querySelector('lm-effects-view .summary')?.textContent).toContain(
      'Effect 1 is empty',
    );

    // the key of an empty number chooses it, and the kinds to make it are offered
    await press(page.querySelector<HTMLButtonElement>('button[aria-label="Effect 3 key"]'));
    expect(page.querySelector('lm-effects-view .summary')?.textContent).toContain(
      'Effect 3 is empty',
    );
    expect(connection.methods()).not.toContain('SetEffectControl');
    await press(page.querySelector<HTMLButtonElement>('button[aria-label="Effect 1 key"]'));

    await press(button('Intensity'));
    expect(store.effects().map((effect) => effect.number)).toEqual([1]);
    await wait(200);
    const made = connection.last('SetEffect')?.[0] as Effect;
    expect(made).toMatchObject({ number: 1, kind: 'intensity', shape: 'sine', name: 'Sine' });

    const speed = page.querySelector<HTMLInputElement>('#effect-speed')!;
    speed.value = '128';
    speed.dispatchEvent(new Event('change'));
    await wait(200);
    expect((connection.last('SetEffect')?.[0] as Effect).speed).toBe(128);

    // a number out of range is put back as it was
    speed.value = '9000';
    speed.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(speed.value).toBe('128');
  });

  it('a change of an effect goes out at once and the newest a moment later, so that a running effect follows the hand; what the desk tells of one before does not put it back', async () => {
    connection.emit('EffectsChanged', [anEffect(1)]);
    await show('/effects');
    const sends = () => connection.methods().filter((method) => method === 'SetEffect').length;
    const before = sends();
    for (const speed of [100, 110, 120, 130]) store.setEffect({ ...store.effectsByNumber().get(1)!, speed });
    expect(sends()).toBe(before + 1);
    expect(sent().speed).toBe(100);
    // the desk tells the first change back while the newest waits: the page keeps its own
    connection.emit('EffectsChanged', [anEffect(1, { speed: 100 })]);
    await fixture.whenStable();
    expect(store.effectsByNumber().get(1)?.speed).toBe(130);
    await until(() => sends() === before + 2); // a moment later (EFFECT_SEND_MS)
    expect(sent().speed).toBe(130);
    // once every send is out and answered, what the desk tells counts again (another device changed it)
    await wait(150);
    connection.emit('EffectsChanged', [anEffect(1, { speed: 90 })]);
    await fixture.whenStable();
    expect(store.effectsByNumber().get(1)?.speed).toBe(90);
  });

  it('+ Color adds pure red, then pure blue, as the color window has them: a red gives a light no green', async () => {
    connection.emit('EffectsChanged', [anEffect(1, { kind: 'pixel', shape: 'gradient', colors: [], blend: '' })]);
    await show('/effects');
    await press(button('+ Color'));
    await wait(200);
    expect((connection.last('SetEffect')?.[0] as Effect).colors).toEqual(['#ff0000']);
    connection.emit('EffectsChanged', [anEffect(1, { kind: 'pixel', shape: 'gradient', colors: ['#ff0000'], blend: '' })]);
    await fixture.whenStable();
    await press(button('+ Color'));
    await wait(200);
    expect((connection.last('SetEffect')?.[0] as Effect).colors).toEqual(['#ff0000', '#0000ff']);
  });

  it('the editor chooses how an effect mixes, and rain and fire take their way at first', async () => {
    connection.emit('EffectsChanged', [
      anEffect(1, { kind: 'pixel', shape: 'gradient', colors: ['#ff2000'], blend: '' }),
    ]);
    await show('/effects');
    await showTab('timing');
    expect(rowKeys('effect-blend').map((key) => key.textContent?.trim())).toEqual([
      'As usual: paints over',
      'Adds',
      'Masks',
      'Subtracts',
    ]);
    await press(rowKey('effect-blend', 'Masks'));
    await wait(200);
    expect(sent().blend).toBe('mask');
    expect(rowKey('effect-blend', 'Masks').getAttribute('aria-pressed')).toBe('true');
    expect(page.querySelector('#effect-blend')?.getAttribute('title')).toContain(
      'white keeps, black takes out',
    );

    // a key with a picture for each shape; rain falls to the front of the stage at first, fire rises to its back
    await showTab('shape');
    expect(rowKeys('effect-shape').map((key) => key.dataset['shape'])).toContain('fire');
    expect(page.querySelectorAll('#effect-shape lm-effect-glyph').length).toBe(11);
    await press(page.querySelector<HTMLButtonElement>('#effect-shape [data-shape="rain"]'));
    await wait(200);
    expect(sent()).toMatchObject({ shape: 'rain', angle: 90, blend: 'mask' });

    // a movement cannot mask: it goes back to mixing as usual, around a center of its own
    await press(rowKey('effect-kind', 'Movement'));
    await wait(200);
    expect(sent()).toMatchObject({ kind: 'movement', blend: '', centerPan: 50, centerTilt: 50 });
  });

  it('a movement can be drawn point by point, made wider or turned, and any effect can bounce', async () => {
    connection.emit('EffectsChanged', [anEffect(1, { kind: 'movement', shape: 'circle' })]);
    await show('/effects');
    expect(page.querySelector('lm-fader#effect-width')).not.toBeNull();
    expect(page.querySelector('lm-knob#effect-rotation')).not.toBeNull();
    expect(page.querySelector('lm-effect-path')).toBeNull();

    await press(page.querySelector<HTMLButtonElement>('#effect-shape [data-shape="drawn"]'));
    await wait(200);
    expect(sent()).toMatchObject({
      shape: 'drawn',
      points: [0, -50, 50, 0, 0, 50, -50, 0], // a diamond to start from
    });
    await fixture.whenStable();
    expect(page.querySelectorAll('lm-effect-path .point').length).toBe(4);

    // a fader: Page Down takes 16 off
    await keyOn(page.querySelector('#effect-width'), 'PageDown');
    expect(sent().width).toBe(84);

    // a knob that goes round: from 0 back to 359, and a double click to 0 again
    const rotation = page.querySelector<HTMLElement>('#effect-rotation')!;
    expect(rotation.getAttribute('role')).toBe('slider');
    await keyOn(rotation, 'ArrowLeft');
    expect(sent().rotation).toBe(359);
    await fixture.whenStable();
    expect(rotation.getAttribute('aria-valuenow')).toBe('359');
    rotation.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await wait(200);
    expect(sent().rotation).toBe(0);

    await press(rowKey('effect-run', 'There and back'));
    await wait(200);
    expect(sent().run).toBe('bounce');

    const times = page.querySelector<HTMLInputElement>('#effect-times')!;
    times.value = '1000';
    times.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(times.value).toBe('0'); // beyond 999: back to what it was

    // when it begins is for an effect on the beat only
    expect(page.querySelector('#effect-begin')).toBeNull();
    connection.emit('EffectsChanged', [{ ...sent(), beats: 4 }]);
    await fixture.whenStable();
    await press(rowKey('effect-begin', 'Next cycle'));
    await wait(200);
    expect(sent().begin).toBe('cycle');
  });

  it('an intensity can move the zoom between its lowest and highest, taking over or adding', async () => {
    connection.emit('EffectsChanged', [anEffect(1, { blend: 'mask' })]);
    await show('/effects');
    expect(page.querySelector('#effect-attribute')).not.toBeNull();
    expect(page.querySelector('#effect-high')).toBeNull();

    await press(page.querySelector<HTMLButtonElement>('#effect-attribute [data-attribute="zoom"]'));
    await wait(200);
    // a mask is not for an attribute: it goes back to the usual way
    expect(sent()).toMatchObject({ attribute: 'zoom', blend: '' });
    await fixture.whenStable();
    await showTab('timing');
    expect(rowKeys('effect-blend').map((key) => key.dataset['blend'])).toEqual(['', 'add']);

    await showTab('shape');
    await keyOn(page.querySelector('#effect-high'), 'PageDown');
    expect(sent().high).toBe(84);

    // a color moves no attribute
    await press(rowKey('effect-kind', 'Color'));
    await wait(200);
    expect(sent()).toMatchObject({ kind: 'color', attribute: '' });
  });

  it('an effect gets layers of its own, each changed apart, and any of them can follow the sound', async () => {
    connection.emit('EffectsChanged', [
      anEffect(1, { kind: 'color', shape: 'fade', name: 'Wash' }),
    ]);
    await show('/effects');
    expect(layerKeys().length).toBe(1);

    await press(button('+ Layer'));
    await wait(200);
    const added = sent();
    expect(added.layers?.length).toBe(1);
    expect(added.layers?.[0]).toMatchObject({ kind: 'color', number: 1 });
    connection.emit('EffectsChanged', [added]);
    await fixture.whenStable();

    // layer 2 is chosen: the effect's own fields stay at the left, its speed is a share of the effect's
    expect(layerKeys().map((one) => one.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    expect(page.querySelector('lm-effect-layer-fields .title')?.textContent).toContain('Layer 2');
    expect(page.querySelector<HTMLInputElement>('#effect-name')?.value).toBe('Wash');
    await showTab('timing');
    await press(page.querySelector<HTMLButtonElement>('#effect-speed-factor [data-factor="2"]'));
    await wait(200);
    const faster = sent();
    expect(faster.layers?.[0].speedFactor).toBe(2);
    expect(faster.name).toBe('Wash'); // the effect itself stays as it was
    connection.emit('EffectsChanged', [faster]);
    await fixture.whenStable();
    expect(layerKeys()[1].textContent).toContain('2×');

    // it follows the bass of what the PC plays
    await press(page.querySelector<HTMLButtonElement>('#effect-follows [data-follows="bass"]'));
    await wait(200);
    const following = sent();
    expect(following.layers?.[0].follows).toBe('bass');
    connection.emit('EffectsChanged', [following]);
    await fixture.whenStable();
    expect(page.querySelector('#effect-input')).not.toBeNull();
    expect(page.querySelector('#effect-depth')).not.toBeNull();

    // ✕ on its row takes the layer out
    await press(button('Take layer 2 out'));
    await wait(200);
    expect(sent().layers).toEqual([]);
  });

  it('the eye of a layer disables it, and the effect itself while it has layers', async () => {
    const wash = anEffect(1, {
      kind: 'color',
      shape: 'fade',
      name: 'Wash',
      layers: [anEffect(1, { kind: 'pixel', shape: 'bars', name: '' })],
    });
    connection.emit('EffectsChanged', [wash]);
    await show('/effects');
    const eye = (index: number) => layerRows()[index].querySelector<HTMLButtonElement>('button.eye')!;
    expect(eye(1).getAttribute('aria-pressed')).toBe('true');

    await press(eye(1));
    await wait(200);
    const off = sent();
    expect([off.disabled ?? false, off.layers?.[0].disabled]).toEqual([false, true]);
    connection.emit('EffectsChanged', [off]);
    await fixture.whenStable();
    expect(layerRows()[1].textContent).toContain('(disabled)');
    expect(layerRows()[1].classList).toContain('off');
    expect(eye(1).getAttribute('aria-pressed')).toBe('false');

    await press(eye(1));
    await wait(200);
    expect(sent().layers?.[0].disabled).toBe(false);

    // the effect itself, its layer 1
    connection.emit('EffectsChanged', [wash]);
    await fixture.whenStable();
    await press(eye(0));
    await wait(200);
    expect(sent().disabled).toBe(true);

    // an effect alone cannot be disabled
    connection.emit('EffectsChanged', [anEffect(1, { name: 'Alone' })]);
    await fixture.whenStable();
    expect(eye(0).disabled).toBe(true);
  });

  it('▲ and ▼ move a layer, and every layer keeps how fast it runs: the first takes the effect\'s speed', async () => {
    connection.emit('EffectsChanged', [
      anEffect(1, {
        kind: 'pixel',
        shape: 'fire',
        name: 'Fire',
        speed: 30,
        layers: [
          anEffect(1, { kind: 'pixel', shape: 'sparkle', name: '', speedFactor: 2, blend: 'add' }),
        ],
      }),
    ]);
    await show('/effects');
    expect(button('Move layer 1 up').disabled).toBe(true);
    expect(button('Move layer 2 down').disabled).toBe(true);
    await press(layerKeys()[1]);
    await press(button('Move layer 2 up'));
    await wait(200);
    expect(sent()).toMatchObject({ shape: 'sparkle', name: 'Sparkle', speed: 60, blend: 'add' });
    expect(sent().layers?.[0]).toMatchObject({ shape: 'fire', speedFactor: 0.5 });
    // the layer moved stays chosen
    expect(page.querySelector('lm-effect-layer-fields .title')?.textContent).toContain(
      'Layer 1 · Pixel, sparkle',
    );
  });

  it('Take layer 1 out: the next layer takes its place, and the only layer out takes the effect out', async () => {
    connection.emit('EffectsChanged', [
      anEffect(1, {
        kind: 'color',
        shape: 'fade',
        name: 'Fade', // the name of its shape: it follows the shape of the layer that takes its place
        speed: 40,
        fadeIn: 2,
        layers: [
          anEffect(1, {
            kind: 'pixel',
            shape: 'bars',
            name: '',
            speedFactor: 2,
            colors: ['#ff0000'],
            disabled: true,
          }),
          anEffect(1, { kind: 'intensity', shape: 'sine', name: '' }),
        ],
      }),
    ]);
    await show('/effects');
    await press(button('Take layer 1 out'));
    await wait(200);
    const promoted = connection.last('SetEffect')?.[0] as Effect;
    expect(promoted).toMatchObject({
      number: 1,
      kind: 'pixel',
      shape: 'bars',
      colors: ['#ff0000'],
      name: 'Bars',
      speed: 40, // the effect's speed, fades and the rest stay
      fadeIn: 2,
      speedFactor: 1,
      disabled: true, // it was disabled, and a layer is left
    });
    expect(promoted.layers?.map((one) => one.kind)).toEqual(['intensity']);

    // a name of its own stays; the only layer out takes the effect out, as Del does
    connection.emit('EffectsChanged', [anEffect(1, { name: 'Alone' })]);
    await fixture.whenStable();
    await press(button('Take layer 1 out'));
    expect(connection.last('DeleteEffect')).toEqual([1]);
  });

  it('the editor in three columns: the effect and its layers, the preview and the live values, the layer; each field says what it is for', async () => {
    connection.emit('EffectsChanged', [
      anEffect(1, {
        kind: 'pixel',
        shape: 'bars',
        follows: 'bass',
        layers: [anEffect(1, { kind: 'movement', shape: 'line', name: '' })],
      }),
    ]);
    await show('/effects');
    expect(
      [...page.querySelectorAll('lm-effect-editor > *')].map((part) => part.classList[0]),
    ).toEqual(['general', 'middle', 'layer']);
    expect(page.querySelector('lm-effect-editor .middle lm-effect-plan + lm-effect-live')).not.toBeNull();
    expect(page.querySelector('lm-effect-live h4')?.textContent).toBe('Live');
    const names = (selector: string) =>
      [...page.querySelectorAll(selector)].map((name) => name.textContent?.trim());
    // the effect's: its name, speed, fades and how it runs, the same for every layer
    expect(names('lm-effect-editor .general .own > .row > .name')).toEqual([
      'Name',
      'Speed',
      'BPM',
      'Fade (s)',
      'Runs',
      'Times',
    ]);
    // the layer's in two tabs: Shape, its kind and shape over the whole width and what it is; Timing, how it runs
    const fields = () =>
      [...page.querySelectorAll('lm-effect-layer-fields .panel > .row > .name')].map((name) =>
        name.textContent?.trim(),
      );
    const tooltips = () => {
      // every name of a field has a tooltip, and so has every field and row of keys with an id
      for (const name of page.querySelectorAll('lm-effect-editor .row > .name'))
        expect(name.getAttribute('title'), name.textContent ?? '').toBeTruthy();
      for (const field of page.querySelectorAll(
        'lm-effect-editor .general [id]:not(h3, h4, .name), lm-effect-layer-fields [id]:not(.name, [role="tabpanel"])',
      ))
        expect(field.closest('[title]')?.getAttribute('title'), field.id).toBeTruthy(); // its own, or its holder's
    };
    expect([...page.querySelectorAll('lm-effect-layer-fields [role="tab"]')].map((tab) => tab.textContent?.trim())).toEqual([
      'Shape',
      'Timing',
    ]);
    expect(names('lm-effect-layer-fields .row.wide > .name')).toEqual(['Kind', 'Shape']);
    const what = fields();
    expect(what).toEqual(expect.arrayContaining(['Lights', 'Size', 'Bar width', 'Angle', 'Colors']));
    expect(what).not.toContain('Direction');
    tooltips();
    // Size, Kind and the width of the bars say what they do for the kind shown
    expect(page.querySelector('#effect-size')?.getAttribute('title')).toContain('pattern');
    expect(page.querySelector('#effect-kind')?.getAttribute('title')).toContain('stage plan');
    expect(page.querySelector('#effect-duty')?.getAttribute('title')).toContain('bar');
    await showTab('timing');
    const how = fields();
    expect(how).toEqual(
      expect.arrayContaining(['Speed', 'Direction', 'Mixes', 'Starts at', 'Follows', 'How much']),
    );
    expect(how).not.toContain('Kind');
    expect([...what, ...how]).not.toContain('Name');
    expect(page.querySelector('lm-effect-layer-fields')?.textContent).toContain("The effect's");
    tooltips();
    // the arrows go from tab to tab
    const timing = page.querySelector<HTMLElement>('#effect-tab-timing')!;
    timing.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await fixture.whenStable();
    expect(page.querySelector('#effect-tab-shape')?.getAttribute('aria-selected')).toBe('true');
    await showTab('timing');
    for (const live of page.querySelectorAll('lm-effect-live lm-fader, lm-effect-live button'))
      expect(live.getAttribute('title')).toBeTruthy();

    // no sentences besides the fields
    const words = page.querySelector('lm-effect-editor')?.textContent ?? '';
    expect(words).not.toContain('this run only');
    expect(words).not.toContain('A pattern lies on the stage plan');

    // a pattern has no spread for the sound to change
    expect(rowKeys('effect-changes').map((key) => key.dataset['changes'])).toEqual(['level', 'size']);

    // the movement of layer 2: its speed a share of the effect's, the angle of a line on a knob, no colors
    await press(layerKeys()[1]);
    expect(page.querySelector('#effect-speed-factor')).not.toBeNull(); // the tab stays as it was
    await showTab('shape');
    expect(page.querySelector('lm-knob#effect-angle')?.getAttribute('title')).toContain('pans only');
    expect(page.querySelector('#effect-size')?.getAttribute('title')).toContain('range');
    expect(page.querySelector('#effect-colors')).toBeNull();
  });

  it('a new movement goes around a center of its own: a press on the map moves it, its fields type it, ↺ puts it in the middle', async () => {
    await show('/effects');
    await press(button('Movement'));
    await wait(200);
    expect(sent()).toMatchObject({ kind: 'movement', centerPan: 50, centerTilt: 50 });
    await fixture.whenStable();

    // the square of the heads' range: 200 pixels, 8 from the edges of the map
    const map = page.querySelector<HTMLCanvasElement>('lm-effect-plan canvas.map')!;
    expect(map.classList).toContain('movable');
    const real = map.getBoundingClientRect.bind(map);
    map.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 216,
        bottom: 216,
        width: 216,
        height: 216,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    map.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 58, clientY: 158 }),
    );
    map.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));

    // the pointer over it, without a press: its pan and tilt, by the pointer
    map.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 108, clientY: 58 }));
    await fixture.whenStable();
    expect(page.querySelector('lm-effect-plan .aim')?.textContent?.trim()).toBe('Pan 50 %, Tilt 25 %');
    map.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 4, clientY: 4 })); // off the square
    await fixture.whenStable();
    expect(page.querySelector('lm-effect-plan .aim')).toBeNull();
    await wait(200);
    expect(sent()).toMatchObject({ kind: 'movement', centerPan: 25, centerTilt: 75 });
    await fixture.whenStable();
    expect(page.querySelector<HTMLInputElement>('#effect-center-pan')?.value).toBe('25');

    // from the middle: the middle is 0, left and up below it; this device keeps it
    await press(button('±50 %'));
    expect(TestBed.inject(DeskSettings).panTiltFromMiddle()).toBe(true);
    map.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 108, clientY: 58 }));
    await fixture.whenStable();
    expect(page.querySelector('lm-effect-plan .aim')?.textContent?.trim()).toBe('Pan 0 %, Tilt −25 %');
    const pan = page.querySelector<HTMLInputElement>('#effect-center-pan')!;
    expect(pan.value).toBe('-25');
    pan.value = '10';
    pan.dispatchEvent(new Event('change'));
    await wait(200);
    expect(sent().centerPan).toBe(60);
    await fixture.whenStable();
    pan.value = '70'; // beyond +50: back to what it was
    pan.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(pan.value).toBe('10');

    await press(button('↺ Middle'));
    await wait(200);
    expect(sent()).toMatchObject({ centerPan: 50, centerTilt: 50 });
    map.dispatchEvent(new MouseEvent('pointerleave', { bubbles: true }));
    await fixture.whenStable();
    expect(page.querySelector('lm-effect-plan .aim')).toBeNull();
    map.getBoundingClientRect = real;
  });

  it('the preview shows the whole effect on the plan as the desk program plays it, or a layer alone', async () => {
    await planWith(stageLight(1, 'Par', 1, 'RGB', null, 2, 2));
    connection.effectLights = {
      frames: 2,
      channels: [1, 2, 3],
      values: [
        [255, 0, 0],
        [0, 0, 255],
      ],
      cycles: 1,
    };
    connection.emit('EffectsChanged', [
      anEffect(1, {
        kind: 'color',
        shape: 'chase',
        lights: [1],
        speed: 60,
        layers: [anEffect(1, { kind: 'intensity', shape: 'sine', lights: [1], name: '', speedFactor: 2 })],
      }),
    ]);
    await show('/effects');
    await wait(300);
    const asked = () => connection.last('PreviewEffectLights')?.[0] as Effect;
    expect(asked().layers?.length).toBe(1); // all its layers, mixed by the desk program
    expect(page.querySelector('lm-effect-plan canvas.plan')?.getAttribute('aria-label')).toContain(
      'all its layers',
    );
    // without a head there is no map, and nothing to say under the plan
    expect(page.querySelector('lm-effect-plan canvas.map')).toBeNull();
    expect(page.querySelector('lm-effect-plan .note')).toBeNull();

    // layer 2 alone: as an effect of its own, at its share of the effect's speed
    await press(layerKeys()[1]);
    await press(button('Layer 2 alone'));
    await wait(300);
    expect(asked()).toMatchObject({ kind: 'intensity', speed: 120, layers: [] });
    expect(page.querySelector('lm-effect-plan canvas.plan')?.getAttribute('aria-label')).toContain(
      'layer 2 alone',
    );
  });

  it('an effect runs on the beat of the tempo: the editor chooses its beats, and its live speed goes through them', async () => {
    connection.emit('EffectsChanged', [anEffect(1, { name: 'Pulse', speed: 30 })]);
    await show('/effects');

    // On the beat: at first the beats nearest to how fast it ran, 30 BPM at a tempo of 120 (RATE dark)
    await press(rowKey('effect-speed-unit', 'On the beat'));
    await wait(200);
    expect(sent().beats).toBe(4);
    connection.emit('EffectsChanged', [anEffect(1, { name: 'Pulse', speed: 30, beats: 4 })]);
    await fixture.whenStable();

    expect(page.querySelector('#effect-speed')).toBeNull();
    expect(rowKeys('effect-beats').map((key) => key.getAttribute('aria-label'))).toEqual([
      'every ¼ beat',
      'every ½ beat',
      'every beat',
      'every 2 beats',
      'every 3 beats',
      'every 4 beats',
      'every 6 beats',
      'every 8 beats',
      'every 12 beats',
      'every 16 beats',
      'every 32 beats',
    ]);
    expect(
      rowKeys('effect-beats')
        .find((key) => key.getAttribute('aria-pressed') === 'true')
        ?.textContent?.trim(),
    ).toBe('4');
    await press(button('every ½ beat'));
    await wait(200);
    expect(sent().beats).toBe(0.5);

    // While it runs, its live speed fader goes through the beats, further on faster
    connection.emit('EffectPlaybackChanged', {
      number: 1,
      running: true,
      level: 255,
      speed: 30,
      beats: 4,
      size: 100,
      spread: 100,
      fading: false,
      phase: 0,
      bpm: 30,
      changed: false,
    });
    await fixture.whenStable();
    const live = page.querySelector<HTMLElement>('lm-fader[aria-label="Live speed of effect 1"]')!;
    expect(live.getAttribute('aria-valuetext')).toBe('every 4 beats');
    expect(page.querySelector('lm-effect-live .explain')?.textContent?.trim()).toBe(
      'On the beat of 120 BPM it runs at 30 BPM.',
    );
    live.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await wait(60);
    expect(connection.last('SetEffectControl')).toEqual([1, 'beats', 3]);

    // Back to a speed of its own: the speed it had is kept
    await press(rowKey('effect-speed-unit', 'BPM'));
    await wait(200);
    expect([sent().beats, sent().speed]).toEqual([null, 30]);
  });

  it('the key of an effect starts and stops it, its fader moves like a fader, and the desk tells how it runs', async () => {
    connection.emit('EffectsChanged', [anEffect(2, { name: 'Pulse' })]);
    await show('/effects');

    await press(page.querySelector<HTMLButtonElement>('button[aria-label="Effect 2 key"]'));
    expect(connection.last('SetEffectControl')).toEqual([2, 'toggle', 0]);

    store.setEffectLevel(2, 128);
    await wait(40);
    const [number, control, value] = connection.last('SetEffectControl') as [
      number,
      string,
      number,
    ];
    expect([number, control]).toEqual([2, 'level']);
    expect(value).toBeCloseTo(50.2, 1);

    connection.emit('EffectPlaybackChanged', {
      number: 2,
      running: true,
      level: 255,
      speed: 60,
      size: 100,
      spread: 100,
      fading: false,
      phase: 0.5,
      bpm: 60,
      changed: false,
    });
    await fixture.whenStable();
    expect(page.querySelector('button[aria-label="Effect 2 key"]')?.classList).toContain('level-3');
    // the fader this page moved a moment ago keeps the page's level
    expect(store.effectPlaybacks().get(2)?.level).toBe(128);
  });

  it('a playback with only the effects that changed keeps the others as they are; a whole one has them all', async () => {
    connection.emit('EffectsChanged', [anEffect(1, { name: 'One' }), anEffect(2, { name: 'Two' })]);
    const playbackOf = (number: number, phase: number) => ({
      number,
      running: true,
      level: 255,
      speed: 60,
      size: 100,
      spread: 100,
      played: 255,
      fading: false,
      phase,
      bpm: 60,
      beats: null,
      changed: false,
    });
    connection.emit('PlaybackChanged', { ...connection.playback, effects: [playbackOf(1, 0.1), playbackOf(2, 0.2)] });
    connection.emit('PlaybackChanged', { ...connection.playback, effects: [playbackOf(1, 0.4)], partial: true });
    await fixture.whenStable();
    expect(store.effectPlaybacks().get(1)?.phase).toBe(0.4);
    expect(store.effectPlaybacks().get(2)?.phase).toBe(0.2); // it did not change: the page keeps it

    connection.emit('PlaybackChanged', { ...connection.playback, effects: [playbackOf(1, 0.5)] });
    await fixture.whenStable();
    expect(store.effectPlaybacks().has(2)).toBe(false); // a whole playback has every effect that has one
  });

  it('the Effects view says when a sequence plays an effect whose fader is down, and its key is lit', async () => {
    connection.emit('EffectsChanged', [anEffect(2, { name: 'Pulse' })]);
    await show('/effects');
    store.chosenEffect.set(2);
    connection.emit('EffectPlaybackChanged', {
      number: 2,
      running: true,
      level: 0,
      played: 200,
      speed: 60,
      size: 100,
      spread: 100,
      fading: false,
      phase: 0.5,
      bpm: 60,
      changed: false,
    });
    await fixture.whenStable();
    expect(page.querySelector('lm-effects-view .summary')?.textContent).toContain(
      ', played by a sequence.',
    );
    expect(page.querySelector('button[aria-label="Effect 2 key"]')?.classList).toContain('level-3');
  });

  it('on the Stage view a light in a running effect shows a change at once and keeps it a sixth of a second', async () => {
    await planWith(stageLight(1, 'Par', 1, 'D', '#ffffff', 2, 2));
    connection.emit('EffectsChanged', [
      anEffect(1, { name: 'Pulse', shape: 'pulse', lights: [1], speed: 120 }),
    ]);
    connection.emit('EffectPlaybackChanged', {
      number: 1,
      running: true,
      level: 255,
      speed: 120,
      size: 100,
      spread: 100,
      fading: false,
      phase: 0,
      bpm: 120,
      changed: false,
    });
    await show('/stage');
    const start = performance.now() + 1000; // after the looks the plan has shown so far
    let now = start;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    // the desk program's playback at a moment, and the lens the plan shows then
    const at = async (ms: number, level: number): Promise<string> => {
      now = start + ms;
      connection.emit('PlaybackChanged', {
        ...connection.playback,
        effectLevels: { channels: [1], levels: [level] },
      });
      await fixture.whenStable();
      return lenses(1)[0];
    };
    try {
      const dark = await at(0, 0);
      expect(await at(200, 0)).toBe(dark);
      // a short flash comes: it shows at once, whenever it comes ...
      const lit = await at(300, 255);
      expect(lit).not.toBe(dark);
      // ... and stays a sixth of a second on the screen, though it is over sooner
      expect(await at(390, 0)).toBe(lit);
      expect(await at(470, 0)).toBe(dark);
      expect(await at(800, 255)).toBe(lit);
    } finally {
      clock.mockRestore();
    }
  });

  it('a key of an effect that is not there says so and sends nothing', async () => {
    store.toggleEffect(7);
    await fixture.whenStable();
    expect(store.notice()).toContain('There is no effect 7 yet');
    expect(connection.methods()).not.toContain('SetEffectControl');
  });

  it('the channels show what the running effects give, as the desk program mixes them', async () => {
    connection.emit('PlaybackChanged', {
      ...connection.playback,
      effectLevels: { channels: [1, 6], levels: [200, 90] },
    });
    await fixture.whenStable();
    expect(store.shownChannels()[0]).toBe(200);
    expect(store.shownChannels()[5]).toBe(90);
    expect(store.output()[0]).toBe(200);

    connection.emit('PlaybackChanged', { ...connection.playback, effectLevels: null });
    await fixture.whenStable();
    expect(store.shownChannels()[0]).toBe(0);
  });

  it('Settings shows effect keys in the independents and a row of effect faders on the main view', async () => {
    connection.emit('EffectsChanged', [anEffect(1, { name: 'Circle' })]);
    const settings = TestBed.inject(DeskSettings);
    settings.setEffectKeys(2);
    settings.setEffectRows(1);
    await show('/memories');
    await show('/');
    await until(() => !!page.querySelector('lm-main-view lm-effect-section'));
    await fixture.whenStable();

    const key = page.querySelector<HTMLButtonElement>(
      'button[aria-label="Independent 21, effect 1, Circle"]',
    );
    expect(key).toBeTruthy();
    await press(key);
    expect(connection.last('SetEffectControl')).toEqual([1, 'toggle', 0]);
    expect(
      page.querySelectorAll('lm-main-view lm-effect-section lm-fader-strip').length,
    ).toBeGreaterThan(0);

    // Edit binds an effect key to another effect
    await press(button('Edit the channels, memories, effects and sounds of the independent keys'));
    const field = page.querySelector<HTMLInputElement>(
      'input[aria-label="Effect of independent key 21"]',
    )!;
    field.value = '5';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetEffectIndependent')).toEqual([1, 5]);
  });

  it('every effect key, effect key of the independents and the Effects view has a shortcut', () => {
    for (const id of [
      'view.effects',
      'effect.1',
      'effect.64',
      'ind.effect.32',
      'page.effect.2',
      'effects.keep',
      'effects.reset',
    ]) {
      expect(actionWithId(id)).toBeTruthy();
    }
    expect(ACTION_GROUPS).toContain('Effect keys');
  });

  // ---------------------------------------------------------------- sounds

  it('Copy and Del work on the effects of the row on Main too', async () => {
    connection.emit('EffectsChanged', [anEffect(2, { name: 'Pulse' })]);
    TestBed.inject(DeskSettings).setEffectRows(1);
    await show('/memories');
    await show('/');
    await until(() => !!page.querySelector('lm-main-view lm-effect-section'));
    await fixture.whenStable();

    const key = (number: number) =>
      page.querySelector<HTMLButtonElement>(
        `lm-effect-section button[aria-label="Effect ${number} key"]`,
      )!;
    await press(button('Copy memory'));
    await press(key(2));
    await press(key(4));
    expect(connection.last('CopyEffect')).toEqual([2, 4]);
    await press(button('Del: delete memory'));
    await press(key(2));
    expect(connection.last('DeleteEffect')).toEqual([2]);
    expect(connection.methods()).not.toContain('SetEffectControl');
  });

  it('the Effects view has Copy and Del beside its row, General at the right, and a copy made there is chosen', async () => {
    connection.emit('EffectsChanged', [anEffect(2, { name: 'Pulse' })]);
    await show('/effects');
    await until(() => !!page.querySelector('lm-effects-view lm-record-section'));
    const keys = [...page.querySelectorAll('lm-effects-view lm-record-section button')].map(
      (item) => item.getAttribute('aria-label'),
    );
    expect(keys).toEqual(['Copy effect', 'Del: delete effect']);
    // General at the right, as on Main but without the solo keys: Clear, and Rate with its tempo, which the
    // effects run at; PULSE beside it
    expect(
      [...page.querySelectorAll('lm-effects-view .top > *')].map((part) =>
        part.tagName.toLowerCase(),
      ),
    ).toEqual(['lm-effect-section', 'lm-record-section', 'lm-general-section', 'lm-pulse-section']);
    expect(
      [...page.querySelectorAll('lm-effects-view lm-general-section button')].map((item) =>
        item.getAttribute('data-action'),
      ),
    ).toEqual(['master.clear', 'master.rate', 'master.tempo']);
    const key = (number: number) =>
      page.querySelector<HTMLButtonElement>(
        `lm-effects-view button[aria-label="Effect ${number} key"]`,
      )!;
    await press(button('Copy effect'));
    await press(key(2));
    await press(key(5));
    expect(connection.last('CopyEffect')).toEqual([2, 5]);
    expect(store.chosenEffect()).toBe(5);
    await press(button('Del: delete effect'));
    await press(key(2));
    expect(connection.last('DeleteEffect')).toEqual([2]);
    expect(connection.methods()).not.toContain('SetEffectControl');
  });
});
