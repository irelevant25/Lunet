import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '../app';
import { ACTION_GROUPS, actionWithId } from '../desk/desk-actions';
import { DeskSettings } from '../desk/desk-settings';
import { DeskStore } from '../desk/desk-store';
import { Sequence } from '../desk/desk-types';
import { newSound, quietPlayback, Sound, SoundSetup } from './sounds';
import { soundChoices } from '../stack/step-choices';
import { actionLamp } from '../desk/action-lamps';
import { deskPageHelpers, FakeConnection, LIVE, startDeskPage, step } from '../testing/desk-page.testing';

describe('the desk page: sounds', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, buttonIn, memoryKey, press, stackStands, until, wait, aSound, textOf } =
    deskPageHelpers(() => ({ connection, fixture, page, store }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  it('SOUND stands at the right of GENERAL: MUTE blinks while on, and the volume goes from -100 dB to 0 dB, -20 dB at first and by a double click', async () => {
    // dB over the number, which is read here in one line
    const volume = () =>
      `${textOf('lm-sound-master .readout .number')} ${textOf('lm-sound-master .readout .unit')}`;
    const mute = page.querySelector<HTMLButtonElement>(
      'lm-sound-master button[aria-label="Mute"]',
    )!;
    expect(mute.getAttribute('aria-pressed')).toBe('false');
    await press(mute);
    expect(connection.last('SetSoundMute')).toEqual([true]);
    expect(mute.getAttribute('aria-pressed')).toBe('true');
    expect(actionLamp('sound.mute', store, '/')).toEqual({ level: 1, blink: true });

    const fader = page.querySelector<HTMLElement>('lm-sound-master lm-fader')!;
    expect([fader.getAttribute('aria-valuemax'), fader.getAttribute('aria-valuenow')]).toEqual([
      '255',
      '81',
    ]);
    expect(fader.getAttribute('aria-valuetext')).toBe('-20 decibels');
    expect(volume()).toBe('-20 dB');
    fader.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }),
    );
    await wait(40);
    await fixture.whenStable();
    expect(connection.last('SetSoundVolume')).toEqual([-100]);
    expect(volume()).toBe('-∞ dB'); // nothing at all, as on a mixer
    fader.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await wait(40);
    expect(connection.last('SetSoundVolume')).toEqual([-20]);

    // what another page did: half way is -12 dB, as the gain is the place squared
    connection.emit('SoundMasterChanged', -12, false);
    await fixture.whenStable();
    expect(fader.getAttribute('aria-valuenow')).toBe('128');
    expect(volume()).toBe('-12 dB');

    // the scale of a mixer's fader: 0 dB at the top, the marks closer together further down, -∞ at the bottom
    const marks = [...fader.querySelectorAll<HTMLElement>('.mark')];
    expect(marks.map((mark) => mark.textContent?.trim())).toEqual(['0', '-5', '-10', '-20', '-30', '-∞']);
    const at = marks.map((mark) => Number(mark.style.getPropertyValue('--at')));
    expect(at[0]).toBe(1);
    expect(at[3]).toBeCloseTo(0.316, 2); // -20 dB
    expect(at[5]).toBe(0);
    expect(mute.getAttribute('aria-pressed')).toBe('false');
  });

  it('under the volume, a meter shows what goes out while a sound plays, and CLIP lights while the sum goes over full scale', async () => {
    const meter = () => page.querySelector<HTMLElement>('lm-sound-master [role="meter"]')!;
    const clip = () => page.querySelector<HTMLElement>('lm-sound-master .clip')!;
    expect(meter().getAttribute('aria-valuenow')).toBe('0');
    expect(meter().getAttribute('aria-valuetext')).toBe('nothing');
    expect(clip().classList).not.toContain('on');

    connection.emit('PlaybackChanged', { ...connection.playback, soundMeter: { peak: 0.1, clipping: false } });
    await fixture.whenStable();
    expect(meter().getAttribute('aria-valuenow')).toBe('67');   // -20 dB of the 60 the meter shows
    expect(meter().getAttribute('aria-valuetext')).toBe('-20 decibels');

    connection.emit('PlaybackChanged', { ...connection.playback, soundMeter: { peak: 1.4, clipping: true } });
    await fixture.whenStable();
    expect(meter().getAttribute('aria-valuenow')).toBe('100');
    expect(meter().getAttribute('aria-valuetext')).toBe('3 decibels, over full scale');
    expect(clip().classList).toContain('on');
  });

  it('the row of sounds on Main: a key starts and stops its sound, and Copy and Del work on sounds, a sound onto a sound', async () => {
    connection.emit('SoundsChanged', [aSound(2, { name: 'Rain' }), aSound(4, { name: 'Bell' })]);
    TestBed.inject(DeskSettings).setSoundRows(1);
    await show('/memories');
    await show('/');
    await until(() => !!page.querySelector('lm-main-view lm-sound-section'));
    await fixture.whenStable();

    const key = (number: number) =>
      page.querySelector<HTMLButtonElement>(
        `lm-sound-section button[aria-label="Sound ${number} key"]`,
      )!;
    expect(key(2).classList).toContain('tone-sound'); // every sound one color
    expect(key(3).classList).toContain('tone-sound'); // an empty number too, as the page keys
    expect(key(4).classList).toContain('tone-sound');
    await press(key(2));
    expect(connection.last('SetSoundControl')).toEqual([2, 'toggle', 0]);

    // Copy: the sound, then the number for the copy; a memory key says that a sound goes onto a sound
    await press(button('Copy memory'));
    await press(key(2));
    await press(memoryKey(1));
    expect(store.notice()).toBe('Copy puts sound 2 onto another sound: press the key of that one.');
    await press(key(5));
    expect(connection.last('CopySound')).toEqual([2, 5]);
    expect(connection.methods().filter((method) => method === 'SetSoundControl')).toEqual([
      'SetSoundControl',
    ]); // only the first press played it

    // Del: the sound to take out
    await press(button('Del: delete memory'));
    await press(key(2));
    expect(connection.last('DeleteSound')).toEqual([2]);
    expect(store.sounds().map((sound) => sound.number)).toEqual([4]);
  });

  it('the Sounds view takes a file for an empty number, and its editor changes the sound', async () => {
    await show('/sounds');
    expect(page.querySelector('lm-sounds-view .summary')?.textContent).toContain(
      'Sound 1 is empty',
    );

    // the key of an empty number chooses it
    await press(
      page.querySelector<HTMLButtonElement>('lm-sounds-view button[aria-label="Sound 3 key"]'),
    );
    expect(page.querySelector('lm-sounds-view .summary')?.textContent).toContain(
      'Sound 3 is empty',
    );
    expect(page.querySelector('lm-sounds-view .make p')?.textContent).toContain(
      'Add a file to sound 3',
    );
    expect(connection.methods()).not.toContain('SetSoundControl');

    // Copy and Del of the view, and MUTE with the volume
    const record = [...page.querySelectorAll('lm-sounds-view lm-record-section button')].map(
      (item) => item.getAttribute('aria-label'),
    );
    expect(record).toEqual(['Copy sound', 'Del: delete sound']);
    expect(
      page.querySelector('lm-sounds-view lm-sound-master button[aria-label="Mute"]'),
    ).toBeTruthy();
    // a page that is not on the PC is told where the device is chosen
    expect(page.querySelector('lm-sound-output')).toBeNull(); // the device is set up in Settings

    // a file goes to the desk program, and becomes sound 3
    const sent: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      sent.push(url);
      const info = {
        hash: 'b'.repeat(32),
        name: 'thunder.mp3',
        seconds: 3.5,
        channels: 2,
        rate: 44100,
      };
      return new Response(JSON.stringify(info), { status: 200 });
    }) as typeof fetch;
    try {
      const picker = page.querySelector<HTMLInputElement>('lm-sounds-view input[type="file"]')!;
      Object.defineProperty(picker, 'files', {
        value: [new File(['x'], 'thunder.mp3')],
        configurable: true,
      });
      picker.dispatchEvent(new Event('change'));
      await until(() => store.sounds().length === 1);
      await until(() => sent.includes(`/api/sounds/${'b'.repeat(32)}/wave`));
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(sent.filter((url) => !url.endsWith('/wave'))).toEqual(['/api/sounds?name=thunder.mp3']);
    expect(
      [...page.querySelectorAll('lm-sound-wave .time')].map((item) => item.textContent?.trim()),
    ).toEqual(['0.0 s', '3.5 s']);
    await wait(200);
    expect(connection.last('SetSound')?.[0]).toMatchObject({
      number: 3,
      name: 'thunder',
      file: 'thunder.mp3',
      hash: 'b'.repeat(32),
      decibels: 0,
    });
    expect(connection.last('SetSound')?.[0]).not.toHaveProperty('category');
    expect(page.querySelector('lm-sounds-view .summary')?.textContent).toContain(
      'Sound 3, thunder: thunder.mp3, 3.5 s, quiet.',
    );

    // the editor: a number within its range is taken, one out of it put back
    const level = page.querySelector<HTMLInputElement>('#sound-level')!;
    level.value = '-12.34';
    level.dispatchEvent(new Event('change'));
    await wait(200);
    expect((connection.last('SetSound')?.[0] as Sound).decibels).toBe(-12.3);
    level.value = '10.5'; // over 10 dB: put back
    level.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(level.value).toBe('-12.3');

    expect(page.querySelector('#sound-category')).toBeNull(); // no kinds: every sound is a sound
    expect(
      page.querySelector('lm-sounds-view button[aria-label="Sound 3 key"]')?.classList,
    ).toContain('tone-sound');

    // Copy of the view: the sound, then an empty number, which the editor shows then
    await press(button('Copy sound'));
    await press(
      page.querySelector<HTMLButtonElement>('lm-sounds-view button[aria-label="Sound 3 key"]'),
    );
    await press(
      page.querySelector<HTMLButtonElement>('lm-sounds-view button[aria-label="Sound 7 key"]'),
    );
    expect(connection.last('CopySound')).toEqual([3, 7]);
    expect(store.chosenSound()).toBe(7);
  });

  // The desk program as it takes files (POST /api/sounds?name=...): each file a hash of its own; the waves are not
  // known. What was sent is noted; `meanwhile` happens while a file is on its way.
  function takeFiles(sent: string[], meanwhile: (name: string) => void = () => undefined): () => void {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      sent.push(url);
      const name = decodeURIComponent(/[?&]name=([^&]*)/.exec(url)?.[1] ?? '');
      if (!name) return new Response('{}', { status: 404 });
      meanwhile(name);
      const hash = [...name].reduce((sum, letter) => sum + letter.charCodeAt(0), 0);
      return new Response(
        JSON.stringify({
          hash: String(hash).padStart(32, '0'),
          name,
          seconds: 4,
          channels: 2,
          rate: 48000,
        }),
        { status: 200 },
      );
    }) as typeof fetch;
    return () => (globalThis.fetch = realFetch);
  }

  // Files chosen in the window of files of Choose files… (of an empty sound) of the Sounds view.
  async function addFiles(names: string[]): Promise<void> {
    const picker = page.querySelector<HTMLInputElement>('lm-sounds-view header input[type="file"]');
    if (!picker) throw new Error('no window of files for Choose files…');
    expect(picker.multiple).toBe(true);
    Object.defineProperty(picker, 'files', {
      value: names.map((name) => new File(['x'], name)),
      configurable: true,
    });
    picker.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  it('Stop beside the file on its way stops it and the files after it; files added meanwhile are not left out without a word', async () => {
    await show('/sounds');
    store.chosenSound.set(3);
    await fixture.whenStable();

    // the desk program takes its time: a file stays on its way until it is stopped
    const sent: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((url: string, init?: RequestInit) => {
      sent.push(url);
      return new Promise<Response>((_, reject) =>
        init?.signal?.addEventListener('abort', () =>
          reject(new DOMException('The sending was stopped.', 'AbortError')),
        ),
      );
    }) as typeof fetch;
    try {
      await addFiles(['b.mp3', 'a.wav']);
      await until(() => page.querySelector('lm-sounds-view .stop-sending') !== null);
      expect(textOf('lm-sounds-view .make [role="status"]')).toContain('Sending a.wav, 1 KB (1 of 2)…');
      expect(buttonIn('lm-sounds-view .make', 'Choose files…').disabled).toBe(true);

      // files dropped meanwhile: none of them is sent, and the page says why
      await addFiles(['c.mp3']);
      expect(store.notice()).toBe(
        'A file is on its way to the desk program: wait until it is in, or stop it, then add these.',
      );

      await press(page.querySelector<HTMLButtonElement>('lm-sounds-view .stop-sending'));
      await until(() => page.querySelector('lm-sounds-view .stop-sending') === null);
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(sent).toEqual(['/api/sounds?name=a.wav']);
    expect(store.sounds()).toEqual([]);
    expect(store.notice()).toBe('a.wav was stopped on its way, and the files after it were not sent.');
    expect(buttonIn('lm-sounds-view .make', 'Choose files…').disabled).toBe(false);
  });

  it('Choose files… of an empty sound puts several files into it and the next empty sounds, in the order of their names; no sound is replaced', async () => {
    connection.emit('SoundsChanged', [aSound(2, { name: 'Rain' }), aSound(4, { name: 'Bell' })]);
    await show('/sounds');
    store.chosenSound.set(3);
    await fixture.whenStable();
    expect(page.querySelector('lm-sounds-view header button')).toBeNull(); // no key for files in the title's line
    const choose = buttonIn('lm-sounds-view .make', 'Choose files…');
    expect(choose.disabled).toBe(false);

    const sent: string[] = [];
    const restore = takeFiles(sent);
    try {
      await addFiles(['b 10.mp3', 'a.wav', 'b 2.mp3']);
      await until(() => store.sounds().length === 5);
    } finally {
      restore();
    }
    // 3 first, then 5 and 6, past 4, in the order of their names (2 before 10)
    expect(sent.filter((url) => !url.endsWith('/wave'))).toEqual([
      '/api/sounds?name=a.wav',
      '/api/sounds?name=b%202.mp3',
      '/api/sounds?name=b%2010.mp3',
    ]);
    const named = new Map(store.sounds().map((sound) => [sound.number, sound.name]));
    expect([...named.entries()].sort(([a], [b]) => a - b)).toEqual([
      [2, 'Rain'],
      [3, 'a'],
      [4, 'Bell'],
      [5, 'b 2'],
      [6, 'b 10'],
    ]);
    expect(store.notice()).toBe('The 3 files are sounds 3, 5 and 6 now.');
    expect(store.chosenSound()).toBe(3); // the editor stays where it was, with the first file

    // the device shows 8 sounds: what does not fit any more is left out, and the page says so
    TestBed.inject(DeskSettings).setSoundCount(8);
    connection.emit(
      'SoundsChanged',
      [1, 2, 3, 4, 5, 6, 7].map((number) => aSound(number)),
    );
    await fixture.whenStable();
    store.chosenSound.set(8);
    sent.length = 0;
    const again = takeFiles(sent);
    try {
      await addFiles(['one.mp3', 'two.mp3', 'three.mp3']);
      await until(() => store.sounds().length === 8);
    } finally {
      again();
    }
    expect(store.sounds().find((sound) => sound.number === 8)?.name).toBe('one');
    expect(store.notice()).toBe(
      'The file is sound 8 now. Every sound shown has a file now: 2 files were left out.',
    );

    // the number got a sound meanwhile (from another device, while the window of files was open), and every
    // sound shown has a file: nothing is sent, nothing is replaced
    sent.length = 0;
    const full = takeFiles(sent);
    try {
      await addFiles(['four.mp3']);
    } finally {
      full();
    }
    expect(sent).toEqual([]);
    expect(store.notice()).toBe(
      'Every sound this device shows has a file: Settings, General can show more sounds.',
    );

    // while the stack is live nothing can be added
    TestBed.inject(DeskSettings).setSoundCount(16);
    store.chosenSound.set(9);
    await fixture.whenStable();
    const empty = buttonIn('lm-sounds-view .make', 'Choose files…');
    expect(empty.disabled).toBe(false);
    await stackStands({
      currentId: null,
      nextId: 11,
      state: 'holding',
      paused: false,
      remaining: 0,
      live: true,
    });
    expect(empty.disabled).toBe(true);
    expect(textOf('lm-sounds-view .make .hint')).toContain('The stack is live');
  });

  it('a sound that comes to the number of a file on its way is not replaced: the file takes the next empty number', async () => {
    const named = () => store.sounds().map((sound) => [sound.number, sound.name]);
    connection.emit('SoundsChanged', [aSound(2, { name: 'Rain' })]);
    await show('/sounds');
    store.chosenSound.set(3);
    await fixture.whenStable();

    // while the first file is on its way, another device adds two sounds, one of them where the file was to go
    const others = [aSound(2, { name: 'Rain' }), aSound(3, { name: 'Bell' }), aSound(5, { name: 'Horn' })];
    let restore = takeFiles([], (name) => name === 'a.wav' && connection.emit('SoundsChanged', others));
    try {
      await addFiles(['a.wav', 'b.wav']);
      await until(() => store.sounds().length === 5);
    } finally {
      restore();
    }
    expect(named()).toEqual([
      [2, 'Rain'],
      [3, 'Bell'],
      [4, 'a'],
      [5, 'Horn'],
      [6, 'b'],
    ]);
    expect(store.notice()).toBe('The 2 files are sounds 4 and 6 now.');
    await wait(200);

    // no number is empty any more when the file is in: it is left out, with those after it, and the page says so
    TestBed.inject(DeskSettings).setSoundCount(8);
    const seven = [1, 2, 3, 4, 5, 6, 7].map((number) => aSound(number));
    connection.emit('SoundsChanged', seven);
    store.chosenSound.set(8);
    await fixture.whenStable();
    restore = takeFiles([], () => connection.emit('SoundsChanged', [...seven, aSound(8, { name: 'Bell' })]));
    try {
      await addFiles(['c.wav', 'd.wav']);
      await until(() => store.notice().includes('left out'));
    } finally {
      restore();
    }
    expect(store.notice()).toBe('Every sound shown has a file now: 2 files were left out.');
    expect(named().at(-1)).toEqual([8, 'Bell']);
  });

  it('Another file… goes into the sound it was sent for, whatever is chosen when it is in; without that sound it is left out, and the page says so', async () => {
    const [rain, bell] = [aSound(1, { name: 'Rain' }), aSound(2, { name: 'Bell', hash: 'c'.repeat(32) })];
    const another = async (meanwhile: () => void) => {
      connection.emit('SoundsChanged', [rain, bell]);
      store.chosenSound.set(1);
      store.notice.set('');
      await fixture.whenStable();
      const restore = takeFiles([], meanwhile);
      try {
        const picker = page.querySelector<HTMLInputElement>('lm-sound-editor input[type="file"]')!;
        Object.defineProperty(picker, 'files', { value: [new File(['x'], 'storm.mp3')], configurable: true });
        picker.dispatchEvent(new Event('change'));
        await until(() => store.notice() !== '' || store.sounds().some((sound) => sound.file === 'storm.mp3'));
      } finally {
        restore();
      }
      await wait(100); // past the moment a change of a sound waits for
      return store.sounds().map((sound) => [sound.number, sound.name, sound.file]);
    };
    await show('/sounds');

    // another sound chosen meanwhile, and an empty number, where there is no editor any more
    for (const chosen of [2, 7]) {
      expect(await another(() => store.chosenSound.set(chosen))).toEqual([
        [1, 'storm', 'storm.mp3'],
        [2, 'Bell', 'rain.wav'],
      ]);
      expect(connection.last('SetSound')?.[0]).toMatchObject({ number: 1, file: 'storm.mp3' });
    }

    // its sound is gone, or another one by now (another project was loaded); the stack went live
    const before = connection.methods().length;
    expect(await another(() => connection.emit('SoundsChanged', [bell]))).toEqual([[2, 'Bell', 'rain.wav']]);
    expect(store.notice()).toBe('Sound 1 is gone: storm.mp3 was left out.');
    await another(() => connection.emit('SoundsChanged', [{ ...rain, name: 'Horn', hash: 'd'.repeat(32) }]));
    expect(store.notice()).toBe('Sound 1 has another file now: storm.mp3 was left out.');
    expect(store.sounds()[0].name).toBe('Horn');
    await another(() => connection.emit('PlaybackChanged', { ...connection.playback, stack: { ...LIVE } }));
    expect(store.notice()).toBe('The stack is live: storm.mp3 was left out.');
    expect(connection.methods().slice(before)).toEqual([]);
  });

  it('Another file… gives a sound the name of its new file too', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain', start: 1 })]);
    await show('/sounds');
    const sent: string[] = [];
    const restore = takeFiles(sent);
    try {
      const picker = page.querySelector<HTMLInputElement>('lm-sound-editor input[type="file"]');
      if (!picker) throw new Error('no window of files for Another file…');
      Object.defineProperty(picker, 'files', {
        value: [new File(['x'], 'storm at night.mp3')],
        configurable: true,
      });
      picker.dispatchEvent(new Event('change'));
      await until(() => store.sounds()[0]?.file === 'storm at night.mp3');
    } finally {
      restore();
    }
    await wait(200);
    expect(connection.last('SetSound')?.[0]).toMatchObject({
      number: 1,
      name: 'storm at night',
      file: 'storm at night.mp3',
      start: 1, // the rest stays as far as the new file is long enough
    });
  });

  it('the sliders of the editor work while they move; speed, pitch, echo and reverb are sliders too', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain' })]);
    await show('/sounds');
    await until(() => !!page.querySelector('lm-sound-editor'));
    // the lying faders of the desk, as on the Effects view: keys, the wheel and a drag move them
    const slider = (label: string) =>
      page.querySelector<HTMLElement>(`lm-sound-editor lm-fader[aria-label^="${label}"]`)!;
    const keyOn = (label: string, name: string) =>
      slider(label).dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
      );
    const pressOn = async (label: string, name: string, times = 1) => {
      for (let time = 0; time < times; time++) keyOn(label, name);
      await wait(100);
    };
    const turn = async (label: string, notches: number) => {
      for (let notch = 0; notch < Math.abs(notches); notch++)
        slider(label).dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: notches > 0 ? -100 : 100,
            bubbles: true,
            cancelable: true,
          }),
        );
      await wait(100);
    };
    expect(page.querySelector('lm-sound-editor input[type="range"]')).toBeNull(); // no slider of the browser's own
    const last = () => connection.last('SetSound')?.[0] as Sound;
    const sends = () => connection.methods().filter((method) => method === 'SetSound').length;

    // the first move goes out at once, the newest of the next ones a moment later: a sound that plays follows
    // the level: 255 places as on a mixer's fader, 0 dB at 195 (194 is -0.1 dB, 190 -0.7 dB), +10 dB at the end
    expect(slider('Level').getAttribute('aria-valuenow')).toBe('195'); // 0 dB, its file as it is
    for (let time = 0; time < 5; time++) keyOn('Level', 'ArrowLeft');
    expect(sends()).toBe(1);
    expect(last().decibels).toBe(-0.1);
    await until(() => sends() === 2); // a moment later (SOUND_SEND_MS)
    expect(last().decibels).toBe(-0.7);
    // What the desk program says of a change before does not move the fader back. It comes while the
    // newest is sent: right after it, not after a time a slow machine may overrun.
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain', decibels: -0.1 })]);
    await fixture.whenStable();
    expect(store.soundsByNumber().get(1)?.decibels).toBe(-0.7);
    expect(page.querySelector<HTMLInputElement>('#sound-level')?.value).toBe('-0.7');
    expect(slider('Level').getAttribute('aria-valuetext')).toBe('-0.7 decibels');
    // the wheel: a notch down is 5 places
    await turn('Level', -1);
    expect(last().decibels).toBe(-1.5);
    // at its end 10 dB over its file, for a file that is too quiet
    await pressOn('Level', 'End');
    expect(last().decibels).toBe(10);

    // speed: half as fast at the left, 1x in the middle, twice as fast at the right
    await pressOn('Speed', 'End');
    expect(last().speed).toBe(2);
    await pressOn('Speed', 'Home');
    expect(last().speed).toBe(0.5);
    slider('Speed').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await wait(100);
    expect(last().speed).toBe(1);
    // pitch: a key or a notch of the wheel is a semitone
    await pressOn('Pitch', 'Home');
    expect(last().pitch).toBe(-12);
    await turn('Pitch', 7);
    expect(last().pitch).toBe(-5);
    await turn('Echo', 8);
    expect(last().echo).toBe(40);
    expect(
      page.querySelector('lm-sound-editor input[aria-label^="Seconds between the repeats"]'),
    ).toBeTruthy();
    await turn('Reverb', 6);
    expect(last().reverb).toBe(30);
    expect(page.querySelector('#sound-room')).toBeTruthy();
    await pressOn('Pan', 'ArrowLeft', 3);
    expect(last().pan).toBe(-3);

    // Loop is a box, without a sentence
    expect(page.querySelector('label[for="sound-room"]')?.textContent?.trim()).toBe(
      'Room size (%)',
    ); // of the reverb
    expect(page.querySelector('label[for="sound-loop"]')?.textContent?.trim()).toBe('Loop');
    expect(page.querySelector('lm-sound-editor')?.textContent).not.toContain('After its end');
  });

  it('Match beside the level sets it so that the sound sounds as loud as the others, as the desk program measures their files', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain' }), aSound(2, { name: 'Bell', decibels: -3 })]);
    connection.soundMatch = aSound(1, { name: 'Rain', decibels: -4.5 });
    await show('/sounds');
    await until(() => !!page.querySelector('lm-sound-editor'));

    const match = buttonIn('lm-sound-editor .level', 'Match');
    expect(match.title).toContain('as loud as the other sounds of the project');
    match.click();
    await until(() => page.querySelector<HTMLInputElement>('#sound-level')?.value === '-4.5');
    expect(connection.last('MatchSoundLevel')).toEqual([1]);
    expect(store.soundsByNumber().get(1)?.decibels).toBe(-4.5);
  });

  it('the editor of a sound stands in two columns, what plays and how it sounds, and every field says what it is for', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain', echo: 30, reverb: 40 })]);
    await show('/sounds');
    await until(() => !!page.querySelector('lm-sound-editor'));
    // its level over both columns: from nothing through 0 dB, three quarters of the way, to +10 dB at the end
    const level = page.querySelector('lm-sound-editor > .level + .columns')?.previousElementSibling;
    expect(level?.querySelector('label')?.textContent?.trim()).toBe('Level (dB)');
    const marks = [...(level?.querySelectorAll<HTMLElement>('lm-fader .mark') ?? [])];
    expect(marks.map((mark) => mark.textContent?.trim())).toEqual([
      '+10',
      '+5',
      '0',
      '-5',
      '-10',
      '-20',
      '-30',
      '-∞',
    ]);
    const zero = Number(marks[2].style.getPropertyValue('--at'));
    expect(zero).toBeGreaterThan(0.75);
    expect(zero).toBeLessThan(0.78);

    const parts = [...page.querySelectorAll('lm-sound-editor .columns > .part')];
    const names = parts.map((part) =>
      [...part.querySelectorAll(':scope > label, :scope > .label')].map((name) =>
        name.textContent?.trim(),
      ),
    );
    expect(names).toEqual([
      ['Name', 'File', 'Plays (s)', 'Loop', 'Fade (s)'],
      [
        'Pan',
        'Speed (×)',
        'Pitch (semitones)',
        'Echo (%)',
        'Its repeats',
        'Reverb (%)',
        'Room size (%)',
      ],
    ]);
    // a tooltip on every name, on the fields that share a row, and on every slider and number
    for (const name of page.querySelectorAll(
      'lm-sound-editor .part > label, lm-sound-editor .label, lm-sound-editor .pair > label, lm-sound-editor .level > label',
    ))
      expect(name.getAttribute('title'), name.textContent ?? '').toBeTruthy();
    for (const field of page.querySelectorAll(
      'lm-sound-editor .part > [id], lm-sound-editor lm-fader, lm-sound-editor .pair > input[id], lm-sound-editor .level > input',
    ))
      expect(
        field.getAttribute('title'),
        field.id || (field.getAttribute('aria-label') ?? ''),
      ).toBeTruthy();
    expect(page.querySelector('#sound-pan')?.getAttribute('title')).toContain('all left');
    expect(page.querySelector('#sound-room')?.getAttribute('title')).toContain('a big hall');
    // the hints stand in the tooltips now, not beside the fields
    const words = page.querySelector('lm-sound-editor')?.textContent ?? '';
    expect(words).not.toContain('-100 left, 100 right');
    expect(words).not.toContain('0 a small room');
  });

  it('the wave of the Sounds view: where the sound is on the left, how long its file is on the right', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain', start: 2.5 })]);
    await show('/sounds');
    await until(() => !!page.querySelector('lm-sound-wave'));
    const times = () =>
      [...page.querySelectorAll('lm-sound-wave .time')].map((item) => item.textContent?.trim());
    expect(times()).toEqual(['2.5 s', '12.5 s']); // quiet: where it starts
    connection.emit('SoundPlaybackChanged', {
      ...quietPlayback(1),
      playing: true,
      level: 255,
      position: 7.25,
    });
    await fixture.whenStable();
    expect(times()).toEqual(['7.3 s', '12.5 s']);
    expect(page.querySelector('lm-sound-wave')?.getAttribute('aria-label')).toBe(
      'Sound 1 plays, at 7.3 s of 12.5 s',
    );
  });

  it('a playing sound shows how far it has come, by a bar along the bottom of its key, as an effect its cycle', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain', start: 2.5 }), aSound(2, { name: 'Bell' })]);
    await show('/sounds');
    await until(() => page.querySelectorAll('lm-sound-section lm-fader-strip').length >= 2);
    const bar = (number: number) =>
      page.querySelectorAll('lm-sound-section lm-fader-strip')[number - 1].querySelector<HTMLElement>('.played');
    expect(bar(1)).toBeNull(); // quiet: none

    // from where it starts (2.5 s) to the end of its file (12.5 s): half way at 7.5 s
    connection.emit('SoundPlaybackChanged', { ...quietPlayback(1), playing: true, level: 255, position: 7.5 });
    await fixture.whenStable();
    expect(bar(1)?.style.transform).toBe('scaleX(0.5)');
    expect(bar(1)?.getAttribute('aria-hidden')).toBe('true');
    expect(bar(2)).toBeNull();

    connection.emit('SoundPlaybackChanged', quietPlayback(1));
    await fixture.whenStable();
    expect(bar(1)).toBeNull();
  });

  it('Play and Pause in one key, and Stop, stand before the wave of the Sounds view', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain' })]);
    await show('/sounds');
    await until(() => !!page.querySelector('lm-sounds-view .transport'));
    const play = () => page.querySelector<HTMLButtonElement>('lm-sounds-view .transport .play')!;
    const stop = () => page.querySelector<HTMLButtonElement>('lm-sounds-view .transport .stop')!;
    expect([play().getAttribute('aria-label'), stop().disabled]).toEqual(['Play', true]);

    await press(play()); // as its key starts it
    expect(connection.last('SetSoundControl')).toEqual([1, 'go', 1]);

    connection.emit('SoundPlaybackChanged', {
      ...quietPlayback(1),
      playing: true,
      level: 255,
      position: 3,
    });
    await fixture.whenStable();
    expect([play().getAttribute('aria-label'), stop().disabled]).toEqual(['Pause', false]);
    await press(play());
    expect(connection.last('SetSoundControl')).toEqual([1, 'pause', 1]);

    // held where it is: Play goes on from there
    connection.emit('SoundPlaybackChanged', {
      ...quietPlayback(1),
      playing: true,
      paused: true,
      level: 255,
      position: 3,
    });
    await fixture.whenStable();
    expect(play().getAttribute('aria-label')).toBe('Play');
    await press(play());
    expect(connection.last('SetSoundControl')).toEqual([1, 'pause', 0]);

    await press(stop());
    expect(connection.last('SetSoundControl')).toEqual([1, 'stop', 0]);
  });

  it('a step of a sequence plays a sound, and Continue is a box of the steps of sounds only', async () => {
    connection.emit('SoundsChanged', [aSound(2, { name: 'Rain' })]);
    await show('/sequences');
    await press(button('Work on memory 3'));
    const row = (index: number) =>
      page.querySelectorAll('lm-sequences-view table.steps tbody tr')[index];
    expect(row(0).querySelector('td.continues input')).toBeNull(); // a channel plays on nothing

    const kind = row(0).querySelector<HTMLSelectElement>(
      'select[aria-label="Step 1.0, channel, memory, fixture, group, effect, sound or release"]',
    )!;
    kind.value = 'sound';
    kind.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const sent = () => (connection.last('SetSequence')?.[1] as Sequence).steps[0];
    expect(sent()).toMatchObject({ target: 'sound', number: 5, value: 200 }); // its number stays where it can
    expect(row(0).querySelector('td.note')?.textContent?.trim()).toBe('No such sound yet');
    const number = row(0).querySelector<HTMLSelectElement>(
      'select[aria-label="Step 1.0, number of the sound"]',
    )!;
    number.dispatchEvent(new Event('focus'));
    await fixture.whenStable();
    expect([...number.options].slice(0, 2).map((option) => option.text.trim())).toEqual([
      '1',
      '2: Rain',
    ]);
    number.value = '2';
    number.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(row(0).querySelector('td.note')?.textContent?.trim()).toBe('Rain');

    // Continue: it plays on through the steps after it
    await press(
      row(0).querySelector<HTMLInputElement>(
        'input[aria-label="Step 1.0 plays its sound on through the steps after it"]',
      ),
    );
    expect(sent()).toMatchObject({ target: 'sound', number: 2, continue: true });

    // another kind leaves Continue behind
    kind.value = 'memory';
    kind.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(sent().target).toBe('memory');
    expect(sent().continue).toBeUndefined();
  });

  it('a step of the stack plays a sound, with Continue, and its card says that it plays on', async () => {
    connection.emit('SoundsChanged', [aSound(2, { name: 'Rain' })]);
    connection.emit('StackChanged', {
      steps: [
        { id: 11, ...step(2, 255, { target: 'sound', wait: 0 }), cue: '1.0', continue: true },
        { id: 12, ...step(2, 128, { target: 'memory', wait: 3 }), cue: '2.0' },
      ],
    });
    await show('/stack');
    const headers = [...page.querySelectorAll('lm-stack-view thead th')].map((header) =>
      header.textContent?.trim(),
    );
    expect(headers.slice(1, 7)).toEqual(['Cue', 'Go', 'With', 'Add', 'Continue', 'Mute']);
    const box = page.querySelector<HTMLInputElement>(
      'input[aria-label="Cue 1.0 plays its sound on through the cues after it"]',
    )!;
    expect(box.checked).toBe(true);
    expect(
      page.querySelector(
        'input[aria-label="Cue 2.0 plays its sound on through the cues after it"]',
      ),
    ).toBeNull();
    // the note of the sound shows in the cue's text field while the cue has no text of its own
    expect(
      page.querySelectorAll('lm-stack-view tbody tr')[0].querySelector<HTMLInputElement>('td.note input.cue-text')
        ?.placeholder,
    ).toBe('Rain');

    await press(box);
    expect(connection.last('UpdateStackStep')).toEqual([
      11,
      { target: 'sound', number: 2, value: 255, up: 1, wait: 0, down: 1 },
    ]);
    await press(box);
    expect(connection.last('UpdateStackStep')).toEqual([
      11,
      { target: 'sound', number: 2, value: 255, up: 1, wait: 0, down: 1, continue: true },
    ]);

    await stackStands({
      currentId: 11,
      nextId: 12,
      state: 'holding',
      paused: false,
      remaining: 0,
      live: true,
    });
    expect(page.querySelector('lm-stack-cards .card.current .what')?.textContent).toContain(
      'Sound 2 (Rain), plays on',
    );
  });

  it('Mute of a cue of a sound plays it unheard, switched also while the stack is live; a change of the cue keeps it', async () => {
    connection.emit('SoundsChanged', [aSound(2, { name: 'Rain' })]);
    connection.emit('StackChanged', {
      steps: [
        { id: 11, ...step(2, 255, { target: 'sound', wait: 0 }), cue: '1.0' },
        { id: 12, ...step(2, 128, { target: 'memory', wait: 3 }), cue: '2.0' },
      ],
    });
    await show('/stack');
    const mute = (cue: string) =>
      page.querySelector<HTMLInputElement>(
        `input[aria-label="Cue ${cue} plays its sound unheard"]`,
      );
    expect(mute('2.0')).toBeNull(); // only a cue of a sound
    expect(mute('1.0')!.checked).toBe(false);

    // live: the box still works, for a rehearsal
    await stackStands({
      currentId: 11,
      nextId: 12,
      state: 'holding',
      paused: false,
      remaining: 0,
      live: true,
    });
    expect(mute('1.0')!.disabled).toBe(false);
    await press(mute('1.0'));
    expect(connection.last('SetStackStepMuted')).toEqual([11, true]);
    expect(mute('1.0')!.checked).toBe(true);
    expect(page.querySelector('lm-stack-cards .card.current .what')?.textContent).toContain(
      'Sound 2 (Rain), muted',
    );

    // not live: another change of the cue keeps it muted (the desk takes the cue as it is sent)
    await stackStands({
      currentId: null,
      nextId: 11,
      state: 'idle',
      paused: false,
      remaining: 0,
      live: false,
    });
    await press(
      page.querySelector<HTMLInputElement>(
        'input[aria-label="Cue 1.0 plays its sound on through the cues after it"]',
      ),
    );
    expect(connection.last('UpdateStackStep')).toEqual([
      11,
      {
        target: 'sound',
        number: 2,
        value: 255,
        up: 1,
        wait: 0,
        down: 1,
        continue: true,
        muted: true,
      },
    ]);
  });

  it('the wave tells the time where the pointer is, and stands still while Pause of the stack holds the sound', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain' })]);
    connection.emit('SoundPlaybackChanged', {
      number: 1,
      playing: true,
      level: 255,
      fading: false,
      position: 3,
      paused: true,
    });
    await show('/sounds');
    const well = page.querySelector<HTMLElement>('lm-sounds-view lm-sound-wave .well')!;
    Object.defineProperty(well, 'getBoundingClientRect', {
      value: () => ({
        left: 100,
        width: 200,
        top: 0,
        height: 56,
        right: 300,
        bottom: 56,
        x: 100,
        y: 0,
      }),
    });
    well.dispatchEvent(new MouseEvent('pointermove', { clientX: 150, bubbles: true }));
    await fixture.whenStable();
    expect(textOf('lm-sound-wave .hover')).toBe('3.1 s'); // a quarter of 12.5 s
    expect(page.querySelector<HTMLElement>('lm-sound-wave .hover')?.style.left).toBe('25%');

    well.dispatchEvent(new MouseEvent('pointerleave', { bubbles: true }));
    await fixture.whenStable();
    expect(page.querySelector('lm-sound-wave .hover')).toBeNull();
  });

  it('while the stack is live the level, pan, speed, pitch, echo and reverb of a sound (with its repeats and room) still change, and nothing else', async () => {
    connection.emit('SoundsChanged', [aSound(1, { name: 'Rain', echo: 20, reverb: 30 })]);
    await stackStands({
      currentId: null,
      nextId: 11,
      state: 'holding',
      paused: false,
      remaining: 0,
      live: true,
    });
    await show('/sounds');
    const editor = page.querySelector('lm-sound-editor')!;
    const field = (id: string) => editor.querySelector<HTMLInputElement>(`#${id}`)!;
    for (const id of [
      'sound-level',
      'sound-pan',
      'sound-speed',
      'sound-pitch',
      'sound-echo',
      'sound-reverb',
      'sound-room',
    ])
      expect(field(id).disabled, id).toBe(false);
    const repeats = editor.querySelectorAll<HTMLInputElement>('input[aria-label*="repeat"]');
    expect([...repeats].map((input) => input.disabled)).toEqual([false, false]);
    for (const id of ['sound-name', 'sound-fade-in', 'sound-fade-out', 'sound-loop'])
      expect(field(id).disabled, id).toBe(true);
    expect(editor.querySelectorAll('lm-fader.off').length).toBe(0);

    const level = field('sound-level');
    level.value = '-4.5';
    level.dispatchEvent(new Event('change'));
    await until(() => connection.methods().includes('SetSound'));
    expect(connection.last('SetSound')![0]).toMatchObject({ number: 1, decibels: -4.5 });
  });

  it('Settings, Sound says how much the sound files kept on the PC take, and Clear unused deletes those nothing uses', async () => {
    connection.soundOutput = {
      devices: [{ id: 'd1', name: 'Speakers', channels: 2 }],
      device: '',
      outputs: 1,
      state: 'playing',
      name: 'Speakers',
      channels: 2,
      listen: false,
      listenDevice: '',
      listenState: '',
      listenName: '',
    };
    await show('/settings#sound');
    await until(() => !!page.querySelector('lm-sound-output .files'));
    expect(page.querySelector('lm-sound-output .files .state')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Sound files kept on this PC: 3 files, 4 MB.',
    );

    await press([...page.querySelectorAll<HTMLButtonElement>('lm-sound-output .files button')].find((key) => key.textContent?.trim() === 'Clear unused')!);
    await until(() => connection.methods().includes('ClearUnusedSounds'));
    await until(() => (page.querySelector('lm-sound-output .files .state')?.textContent ?? '').includes('1 file,'));
    expect(store.notice()).toBe('2 sound files nothing used went: 2 MB.');
  });

  it('Settings sets the device of the sound, its outputs and the device to listen on, on the PC', async () => {
    connection.soundOutput = {
      devices: [
        { id: 'd1', name: 'Speakers', channels: 2 },
        { id: 'd2', name: 'Line out', channels: 4 },
      ],
      device: '',
      outputs: 1,
      state: 'playing',
      name: 'Line out',
      channels: 4,
      listen: false,
      listenDevice: '',
      listenState: '',
      listenName: '',
    };
    await show('/settings#sound');
    await until(() => !!page.querySelector('#sound-device'));
    const device = page.querySelector<HTMLSelectElement>('#sound-device')!;
    expect([...device.options].map((option) => option.textContent?.trim())).toEqual([
      "Windows' default device",
      'Speakers (2)',
      'Line out (4)',
    ]);
    expect(page.querySelector('lm-sound-output .state')?.textContent).toContain(
      'Plays on Line out, 4 outputs.',
    );

    // four outputs: two pairs, and the sounds on one of them
    expect(page.querySelector('#sound-music, #sound-effects')).toBeNull();
    const outputs = page.querySelector<HTMLSelectElement>('#sound-outputs')!;
    expect([...outputs.options].map((option) => option.textContent?.trim())).toEqual([
      '1 and 2 (of 4)',
      '3 and 4 (of 4)',
    ]);
    outputs.value = '2';
    outputs.dispatchEvent(new Event('change'));
    await until(() => connection.last('SetSoundOutput') !== undefined);
    expect(connection.last('SetSoundOutput')).toEqual([
      { device: '', outputs: 2, listen: false, listenDevice: '', softLimit: false },
    ]);

    device.value = 'd1';
    device.dispatchEvent(new Event('change'));
    await until(() => (connection.last('SetSoundOutput')?.[0] as SoundSetup).device === 'd1');
    expect(connection.last('SetSoundOutput')).toEqual([
      { device: 'd1', outputs: 2, listen: false, listenDevice: '', softLimit: false },
    ]);

    // over full scale: cut (CLIP lights), or rounded off softly
    const limit = page.querySelector<HTMLSelectElement>('#sound-limit')!;
    limit.value = 'on';
    limit.dispatchEvent(new Event('change'));
    await until(() => (connection.last('SetSoundOutput')?.[0] as SoundSetup).softLimit === true);
    // a device of two outputs has only 1 and 2: no field for them
    connection.emit('SoundOutputChanged', { ...connection.soundOutput!, outputs: 1, channels: 2 });
    await fixture.whenStable();
    expect(page.querySelector('#sound-outputs')).toBeNull();

    // Listen on: the device of the PC that plays what goes out as well, while LISTEN is lit (no box here)
    expect(page.querySelector('#sound-listen')).toBeNull();
    const listenOn = page.querySelector<HTMLSelectElement>('#sound-listen-device')!;
    expect([...listenOn.options].map((option) => option.textContent?.trim())).toEqual([
      "Windows' default device",
      'Speakers',
      'Line out',
    ]);
    listenOn.value = 'd2';
    listenOn.dispatchEvent(new Event('change'));
    await until(() => (connection.last('SetSoundOutput')?.[0] as SoundSetup).listenDevice === 'd2');
    connection.emit('SoundOutputChanged', {
      ...connection.soundOutput!,
      listen: true,
      listenState: 'playing',
      listenName: 'Line out',
    });
    await fixture.whenStable();
    expect(
      [...page.querySelectorAll('lm-sound-output > .state')].map((line) => line.textContent?.trim()),
    ).toEqual(['Plays on Line out, 4 outputs.', 'Listening on Line out.']);
    connection.emit('SoundOutputChanged', {
      ...connection.soundOutput!,
      listen: true,
      listenState: 'same',
      listenName: '',
    });
    await fixture.whenStable();
    expect(page.querySelectorAll('lm-sound-output .state')[1]?.textContent).toContain(
      'it plays there already',
    );
  });

  it('LISTEN in the sound section switches listening on and off, from any page', async () => {
    await show('/sounds');
    const listen = page.querySelector<HTMLButtonElement>(
      'lm-sound-master button[aria-label="Listen"]',
    )!;
    expect(listen.getAttribute('aria-pressed')).toBe('false');
    await press(listen);
    expect(connection.last('SetSoundListen')).toEqual([true]);
    expect(listen.getAttribute('aria-pressed')).toBe('true');
    connection.emit('SoundListenChanged', { listen: false, state: '' }); // another page took it back
    await fixture.whenStable();
    expect(listen.getAttribute('aria-pressed')).toBe('false');
    expect(actionWithId('sound.listen')).toBeTruthy();
    expect(page.querySelector('lm-sounds-view lm-sound-output')).toBeNull(); // the device is in Settings
  });

  it('a double click on the wave of a sound that plays plays it from there, and so do the keys on it', async () => {
    await show('/sounds');
    connection.emit('SoundsChanged', [
      newSound(1, {
        hash: 'ab'.repeat(16),
        name: 'rain.wav',
        seconds: 100,
        channels: 2,
        rate: 48000,
      }),
    ]);
    await until(() => !!page.querySelector('lm-sounds-view lm-sound-wave .well'));
    const well = page.querySelector<HTMLElement>('lm-sounds-view lm-sound-wave .well')!;
    expect(well.getAttribute('role')).toBeNull(); // quiet: nothing to move
    connection.emit('SoundPlaybackChanged', {
      ...quietPlayback(1),
      playing: true,
      level: 255,
      position: 10,
    });
    await fixture.whenStable();
    expect(well.getAttribute('role')).toBe('slider');

    well.getBoundingClientRect = () => ({
      left: 0,
      width: 200,
      top: 0,
      height: 56,
      right: 200,
      bottom: 56,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    well.dispatchEvent(new MouseEvent('dblclick', { clientX: 50, bubbles: true }));
    expect(connection.last('SeekSound')).toEqual([1, 25]); // a quarter of 100 s

    well.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(connection.last('SeekSound')).toEqual([1, 15]);
    well.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(connection.last('SeekSound')).toEqual([1, 0]);
  });

  it('once a sound played, the Stack view shows its wave over the steps', async () => {
    await show('/stack');
    connection.emit('SoundsChanged', [
      {
        ...newSound(2, {
          hash: 'cd'.repeat(16),
          name: 'Overture.mp3',
          seconds: 90,
          channels: 2,
          rate: 48000,
        }),
        category: 'music',
      },
    ]);
    await fixture.whenStable();
    expect(page.querySelector('lm-stack-view lm-sound-now')).toBeNull();
    connection.emit('SoundPlaybackChanged', {
      ...quietPlayback(2),
      playing: true,
      level: 255,
      position: 3,
    });
    await fixture.whenStable();
    expect(page.querySelector('lm-stack-view lm-sound-now .name')?.textContent?.trim()).toBe(
      'Sound 2: Overture',
    );
    expect(page.querySelector('lm-stack-view')?.classList).toContain('sounding');
  });

  it('Settings shows sound keys in the independents, which start and stop their sounds', async () => {
    TestBed.inject(DeskSettings).setSoundKeys(4);
    await show('/memories');
    await show('/');
    connection.emit('SoundsChanged', [
      newSound(3, {
        hash: 'ef'.repeat(16),
        name: 'Thunder.wav',
        seconds: 5,
        channels: 2,
        rate: 48000,
      }),
    ]);
    await until(
      () => !!page.querySelector('button[aria-label="Independent 23, sound 3, Thunder"]'),
    );
    await press(
      page.querySelector<HTMLButtonElement>(
        'button[aria-label="Independent 23, sound 3, Thunder"]',
      ),
    );
    expect(connection.last('SetSoundControl')).toEqual([3, 'toggle', 0]);
    expect(actionWithId('ind.sound.32')).toBeTruthy();

    // Edit binds a sound key to another sound
    await press(button('Edit the channels, memories, effects and sounds of the independent keys'));
    const field = page.querySelector<HTMLInputElement>(
      'input[aria-label="Sound of independent key 21"]',
    )!;
    field.value = '12';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetSoundIndependent')).toEqual([1, 12]);
  });

  it('the steps offer the sounds by number and name, and the numbers still empty', () => {
    const sounds = [
      { number: 1, name: 'Rain' },
      { number: 2, name: 'Intro' },
    ];
    expect(soundChoices(sounds, 3).map((choice) => choice.text)).toEqual([
      '1: Rain',
      '2: Intro',
      '3',
    ]);
  });

  it('MUTE is on the Stack and Stage views too, and every sound key, page and the Sounds view has a shortcut', async () => {
    await show('/stack');
    // in the sound section, lying beside the master section over the steps
    expect(
      page.querySelector('lm-stack-view .levels > lm-master-section.lying + lm-sound-master.lying'),
    ).toBeTruthy();
    expect(page.querySelector('lm-stack-keys button[aria-label="Mute"]')).toBeNull();
    await press(
      page.querySelector<HTMLButtonElement>(
        'lm-stack-view lm-sound-master button[aria-label="Mute"]',
      ),
    );
    expect(connection.last('SetSoundMute')).toEqual([true]);
    for (const id of [
      'view.sounds',
      'sound.1',
      'sound.64',
      'sound.mute',
      'page.sound.2',
      'page.sound.next',
    ]) {
      expect(actionWithId(id)).toBeTruthy();
    }
    expect(ACTION_GROUPS).toContain('Sound keys');
  });

  // ---------------------------------------------------------------- MIDI controllers
});
