import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { DeskSettings } from './desk/desk-settings';
import { DeskStore } from './desk/desk-store';
import { IDLE } from './desk/function-mode';
import { NOTE_LINE_SEPARATOR } from './desk/notes';
import { newEffect } from './effects/effect-shapes';
import { deskPageHelpers, FakeConnection, LIVE, startDeskPage, step } from './testing/desk-page.testing';

describe('the desk page', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, buttonIn, memoryKey, press, textOf, twoUniverses } = deskPageHelpers(() => ({ connection, fixture, page, store }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  /** The key under a channel fader, if its channel is on the page that is shown. */
  function channelKey(channel: number): HTMLButtonElement | null {
    return page.querySelector<HTMLButtonElement>(`button[aria-label^="Channel ${channel} (U1) key"]`);
  }

  it('shows the name, 64 channel faders, 32 memory faders and the page buttons', () => {
    expect(page.querySelector('h1')?.textContent).toContain('Lunet');
    expect(page.querySelectorAll('lm-channel-section lm-fader-strip').length).toBe(64);
    expect(page.querySelectorAll('lm-memory-section lm-fader-strip').length).toBe(32);
    expect(page.querySelectorAll('nav[aria-label="Channel pages"] button').length).toBe(8);
    expect(page.querySelectorAll('nav[aria-label="Memory pages"] button').length).toBe(4);
    expect(button('Channels 1-64 (U1)')).toBeTruthy();
    expect(button('Memories 97-128')).toBeTruthy();
  });

  it('a playback message that changes nothing of the light keeps what the page shows as it was: nothing after it is worked out again', async () => {
    const output = store.output();
    const shown = store.shownChannels();
    connection.emit('PlaybackChanged', { ...connection.playback });
    await fixture.whenStable();
    expect(store.output()).toBe(output);
    expect(store.shownChannels()).toBe(shown);

    // a sequence lights channel 3: then the lists are new
    connection.emit('PlaybackChanged', { ...connection.playback, sequenceLevels: { channels: [3], levels: [100] } });
    await fixture.whenStable();
    expect(store.output()).not.toBe(output);
    expect(store.output()[2]).toBe(100);
  });

  it('a view that cannot be fetched (weak Wi-Fi) is said at the foot of the page, and its link works again after', async () => {
    const router = TestBed.inject(Router);
    const config = router.config;
    router.resetConfig(
      config.map((route) =>
        route.path === 'stage'
          ? { ...route, loadComponent: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')) }
          : route,
      ),
    );
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await router.navigateByUrl('/stage')).toBe(false);
      expect(store.notice()).toBe(
        'The stage view could not be loaded: the link to the desk may be weak. Press its link again.',
      );
      expect(router.url).toBe('/');
    } finally {
      quiet.mockRestore();
      router.resetConfig(config);
    }
    expect(await router.navigateByUrl('/stage')).toBe(true);
    await fixture.whenStable();
    expect(page.querySelector('lm-stage-view')).toBeTruthy();
  });

  it('a translator of the browser leaves the keys with a number alone: the key of every fader and the page keys', async () => {
    const left = (key: Element) =>
      key.getAttribute('translate') === 'no' && key.classList.contains('notranslate');
    const numbers = [...page.querySelectorAll('lm-fader-strip button.number, nav button.range')];
    expect(numbers.length).toBe(64 + 32 + 8 + 4);
    expect(numbers.filter((key) => !left(key))).toEqual([]);

    // the universe keys of a project of two universes say U1 and U2
    connection.emit('DeskChanged', twoUniverses());
    await fixture.whenStable();
    const universes = [...page.querySelectorAll('button[aria-label^="Universe "]')];
    expect(universes.map((key) => key.textContent?.trim())).toEqual(['U1', 'U2']);
    expect(universes.filter((key) => !left(key))).toEqual([]);
  });

  it('after Clear or Go to cue the page asks for nothing again, after a stored memory for its look and the sequences', async () => {
    const asked = async (changed: unknown): Promise<unknown[]> => {
      const before = connection.calls.length;
      connection.emit('DeskChanged', { ...connection.welcome.desk, master: 77 }, changed);
      await fixture.whenStable();
      return connection.calls.slice(before).map((call) => [call.method, ...call.args]);
    };
    expect(await asked({ memories: [], sequences: false })).toEqual([]);
    expect(store.master()).toBe(77); // the faders came with it

    connection.looks[3] = Array<number>(512).fill(9);
    expect(await asked({ memories: [3, 90], sequences: true })).toEqual([
      ['GetMemoriesOf', [3, 90]],
      ['GetSequences'],
      ['GetStack'],
      ['GetPlayback'],
    ]);
    expect(store.memoryLooks()[3]?.[0]).toBe(9);
    expect(store.memoryLooks()[90]).toBeUndefined(); // emptied

    // a project opened, undo: anything may be another one
    expect((await asked(null)).length).toBeGreaterThan(8);
  });

  it('a key pressed while a cue fades its fader: news of the fade on its way does not set it back, the desk answer counts', async () => {
    await press(memoryKey(1)); // to full, while the stack fades it up
    expect(store.memoryLevels()[0]).toBe(255);
    connection.emit('MemoryLevelChanged', 1, 60); // the fade's level, worked out just before the hand won
    await fixture.whenStable();
    expect(store.memoryLevels()[0]).toBe(255);

    await new Promise((resolve) => setTimeout(resolve, 200)); // later news counts again
    connection.emit('MemoryLevelChanged', 1, 90);
    expect(store.memoryLevels()[0]).toBe(90);
  });

  it('the channel faders a cue of many lights moves come in one message; a fader moved here just now keeps its level', async () => {
    store.setChannel(2, 70); // moved on this page a moment ago
    connection.emit('ChannelsChanged', [1, 2, 3], [10, 20, 30]);
    await fixture.whenStable();
    expect(store.channels().slice(0, 3)).toEqual([10, 70, 30]);
  });

  it('a file dropped where no view takes it is not opened by the browser in place of the desk', () => {
    const dropped = (type: 'dragover' | 'drop') => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { types: ['Files'], files: [], dropEffect: 'move' } });
      document.body.dispatchEvent(event);
      return event as Event & { dataTransfer: { dropEffect: string } };
    };
    const over = dropped('dragover');
    expect(over.defaultPrevented).toBe(true);
    expect(over.dataTransfer.dropEffect).toBe('none');
    expect(dropped('drop').defaultPrevented).toBe(true);
  });

  it('work of the desk program that failed in the background is said in the top bar', async () => {
    connection.emit('Fault', 'The unsaved work could not be kept in autosave.json: disk full');
    await fixture.whenStable();
    expect(page.querySelector('p.notice')?.textContent).toBe('The unsaved work could not be kept in autosave.json: disk full');
  });

  it('moving a fader changes the level at once and tells the backend', async () => {
    const fader = page.querySelector<HTMLElement>('lm-fader[aria-label="Channel 3 (U1)"]');
    fader?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();

    expect(store.channels()[2]).toBe(255);
    expect(fader?.getAttribute('aria-valuenow')).toBe('255');

    await new Promise((resolve) => setTimeout(resolve, 40)); // fader moves are sent a moment later
    expect(connection.calls).toContainEqual({ method: 'SetChannel', args: [3, 255] });
  });

  it('Ctrl and a click on channel keys choose their faders: one of them moved puts them all at its level', async () => {
    const key = (channel: number) => page.querySelector<HTMLButtonElement>(`button[aria-label^="Channel ${channel} (U1) key"]`)!;
    const click = async (channel: number, options: MouseEventInit) => {
      key(channel).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...options }));
      await fixture.whenStable();
    };
    await click(2, { ctrlKey: true });
    await click(4, { ctrlKey: true });
    await click(6, { shiftKey: true }); // the run from 4
    expect(key(2).classList.contains('picked')).toBe(true);
    expect(key(3).classList.contains('picked')).toBe(false);
    expect(key(5).getAttribute('aria-label')).toBe('Channel 5 (U1) key, chosen');
    expect(store.channels().slice(0, 6)).toEqual([0, 0, 0, 0, 0, 0]); // choosing presses no key

    const fader = (channel: number) => page.querySelector<HTMLElement>(`lm-fader[aria-label="Channel ${channel} (U1)"]`)!;
    fader(5).dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();
    expect(store.channels().slice(0, 7)).toEqual([0, 255, 0, 255, 255, 255, 0]);
    // a fader not chosen moves alone
    fader(3).dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();
    expect(store.channels().slice(0, 7)).toEqual([0, 255, 255, 255, 255, 255, 0]);

    // Esc lets them go; Ctrl and a click on a chosen one takes it out
    await click(2, { ctrlKey: true });
    expect(key(2).classList.contains('picked')).toBe(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(page.querySelectorAll('button.picked').length).toBe(0);
  });

  it('quick steps on a fader all count, also before the page has drawn the first one', async () => {
    const fader = page.querySelector<HTMLElement>('lm-fader[aria-label="Channel 4 (U1)"]');
    for (let step = 0; step < 3; step++) {
      fader?.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp' })); // 16 each, no waiting between
    }
    fader?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    await fixture.whenStable();

    expect(store.channels()[3]).toBe(47);
    expect(fader?.getAttribute('aria-valuenow')).toBe('47');
  });

  it('switching the channel page shows the next 64 channels', async () => {
    await press(button('Channels 65-128 (U1)'));
    expect(page.querySelector('lm-fader[aria-label="Channel 65 (U1)"]')).toBeTruthy();
    expect(page.querySelector('lm-fader[aria-label="Channel 1 (U1)"]')).toBeNull();
  });

  it('a key under a fader puts the fader to full, and back to zero when it is at full', async () => {
    const channel = (number: number) => store.channels()[number - 1];
    const memory = (number: number) => store.memoryLevels()[number - 1];

    await press(channelKey(5));
    expect(channel(5)).toBe(255);
    await press(channelKey(5));
    expect(channel(5)).toBe(0);

    // A fader somewhere between goes to full first.
    store.setChannel(6, 100);
    await press(channelKey(6));
    expect(channel(6)).toBe(255);

    await press(memoryKey(3));
    expect(memory(3)).toBe(255);
    await press(memoryKey(3));
    expect(memory(3)).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 40)); // fader moves are sent a moment later
    expect(connection.calls).toContainEqual({ method: 'SetChannel', args: [6, 255] });
    expect(connection.calls).toContainEqual({ method: 'SetMemoryLevel', args: [3, 255] });
    expect(connection.last('SetMemoryLevel')).toEqual([3, 0]);

    // While a record key waits for a memory, the memory keys are for that, not for their faders.
    await press(button('Save mem: save memory'));
    await press(memoryKey(3));
    expect(memory(3)).toBe(0);
    expect(connection.calls).toContainEqual({ method: 'SaveMemory', args: [3] });
    // A channel key still works its fader: a look can be built with the keys before it is saved.
    await press(button('Save mem: save memory'));
    await press(channelKey(7));
    expect(channel(7)).toBe(255);
    expect(store.mode()).toEqual({ kind: 'save' });
  });

  it('save: a press on a memory key stores the channel faders there', async () => {
    await press(button('Save mem: save memory'));
    expect(button('Save mem: save memory').getAttribute('aria-pressed')).toBe('true');

    await press(memoryKey(5));
    expect(connection.calls).toContainEqual({ method: 'SaveMemory', args: [5] });
    expect(button('Save mem: save memory').getAttribute('aria-pressed')).toBe('false');
    expect(store.memoryStored()[4]).toBe(true);
  });

  it('edit: loads the memory, and Edit again stores it back', async () => {
    await press(button('Edit mem: edit memory'));
    await press(memoryKey(7)); // empty: nothing to edit
    expect(connection.methods()).toEqual([]);

    await press(memoryKey(2));
    expect(connection.calls).toContainEqual({ method: 'LoadMemory', args: [2] });

    await press(button('Edit mem: edit memory'));
    expect(connection.calls).toContainEqual({ method: 'SaveMemory', args: [2] });
  });

  it('copy and delete act on stored memories', async () => {
    await press(button('Copy memory'));
    await press(memoryKey(2));
    await press(memoryKey(9));
    expect(connection.calls).toContainEqual({ method: 'CopyMemory', args: [2, 9] });

    await press(button('Del: delete memory'));
    await press(memoryKey(2));
    expect(connection.calls).toContainEqual({ method: 'DeleteMemory', args: [2] });
    expect(store.memoryStored()[1]).toBe(false);
    // cue 2.0 of the stack plays memory 2: the page says so, with the way back
    expect(store.notice()).toBe('Memory 2 is empty now, and cue 2.0 plays nothing of it. Undo brings it back.');
  });

  it('copy and delete work on a memory that holds a sequence too, and edit does not', async () => {
    await press(button('Copy memory'));
    await press(memoryKey(3));
    await press(memoryKey(10));
    expect(connection.calls).toContainEqual({ method: 'CopyMemory', args: [3, 10] });
    expect(memoryKey(10).className).toContain('tone-sequence'); // at once, before the desk answers

    await press(button('Edit mem: edit memory'));
    await press(memoryKey(3)); // a sequence is not edited with the faders
    expect(connection.methods()).not.toContain('LoadMemory');
    expect(store.mode()).toEqual({ kind: 'edit-pick' });
    expect(store.notice()).toContain('Memory 3 holds a sequence');

    await press(button('Del: delete memory'));
    await press(memoryKey(3));
    expect(connection.calls).toContainEqual({ method: 'DeleteMemory', args: [3] });
    expect(memoryKey(3).className).toContain('tone-memory');
    expect(memoryKey(3).className).toContain('level-1');
  });

  it('the record section has five keys: save mem, edit mem, rec seq, copy, del', () => {
    const keys = [...page.querySelectorAll('lm-record-section button')];
    expect(keys.map((key) => key.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Save mem',
      'Edit mem',
      'Rec seq',
      'Copy',
      'Del',
    ]);
    expect(keys.map((key) => key.getAttribute('aria-label'))).toEqual([
      'Save mem: save memory',
      'Edit mem: edit memory',
      'Rec seq: record sequence',
      'Copy memory',
      'Del: delete memory',
    ]);
  });

  it('rec seq: after the memory, every pressed key becomes a step of its sequence', async () => {
    await press(button('Rec seq: record sequence'));
    await press(memoryKey(2)); // holds a look: no place for a sequence
    expect(store.mode()).toEqual({ kind: 'record-pick' });
    expect(store.notice()).toContain('Memory 2 holds a look');

    await press(memoryKey(9));
    expect(store.mode()).toEqual({ kind: 'recording', memory: 9 });
    expect(memoryKey(9).className).toContain('tone-sequence');
    expect(memoryKey(9).className).toContain('level-3');
    expect(button('Rec seq: record sequence').getAttribute('aria-pressed')).toBe('true');

    await press(channelKey(7));
    await press(memoryKey(2));
    await press(channelKey(7));
    const added = connection.calls.filter((call) => call.method === 'AddSequenceStep');
    expect(added.map((call) => call.args)).toEqual([
      [9, step(7, 255)],
      [9, step(2, 255, { target: 'memory' })],
      [9, step(7, 255)],
    ]);
    // shown at once: a new sequence loops, and its steps have the usual times
    expect(store.sequences()[9]).toEqual({
      loop: true,
      steps: [step(7, 255), step(2, 255, { target: 'memory' }), step(7, 255)],
    });
    expect(store.memorySequence()[8]).toBe(true);

    // the keys carry the numbers of the steps they are in
    expect(channelKey(7)?.querySelector('.steps')?.textContent).toBe('1,3');
    expect(channelKey(7)?.getAttribute('aria-label')).toBe('Channel 7 (U1) key, in steps 1, 3');
    expect(memoryKey(2).querySelector('.steps')?.textContent).toBe('2');
    expect(memoryKey(2).getAttribute('aria-label')).toBe('Memory 2 key, in step 2');
    expect(channelKey(8)?.querySelector('.steps')).toBeNull();

    // what cannot be a step says why
    await press(memoryKey(3));
    expect(store.notice()).toContain('cannot be a step of another one');
    await press(memoryKey(20));
    expect(store.notice()).toContain('Memory 20 is empty');
    expect(connection.calls.filter((call) => call.method === 'AddSequenceStep').length).toBe(3);

    await press(button('Rec seq: record sequence')); // done
    expect(store.mode()).toEqual(IDLE);
    expect(page.querySelector('.steps')).toBeNull();
    expect(connection.methods()).not.toContain('SetSequence');
  });

  it('rec seq on a memory that holds a sequence goes on behind its last step', async () => {
    await press(button('Rec seq: record sequence'));
    await press(memoryKey(3)); // two steps already: channel 5, channel 6

    expect(channelKey(5)?.querySelector('.steps')?.textContent).toBe('1');
    expect(channelKey(6)?.querySelector('.steps')?.textContent).toBe('2');

    await press(channelKey(5));
    expect(connection.last('AddSequenceStep')).toEqual([3, step(5, 255)]);
    expect(store.sequences()[3].steps.length).toBe(3);
    expect(store.sequences()[3].loop).toBe(false); // it stays what it was
    expect(channelKey(5)?.querySelector('.steps')?.textContent).toBe('1,3');
  });

  it('clear cancels an unfinished function and brings every fader to zero', async () => {
    store.setChannel(1, 200);
    store.setMemoryLevel(2, 100);
    await press(button('Copy memory'));

    await press(button('Clear'));
    expect(store.channels()[0]).toBe(0);
    expect(store.memoryLevels()[1]).toBe(0);
    expect(button('Copy memory').getAttribute('aria-pressed')).toBe('false');
    // the fader moves went out at once, before Clear; none waits to come after it
    expect(connection.methods()).toEqual(['SetChannel', 'SetMemoryLevel', 'Clear']);

    // for ten seconds the page offers to put it back, as the desk keeps what Clear cleared
    expect(page.querySelector('.put-back')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('All faders are cleared. Put it back');
    await press(page.querySelector<HTMLButtonElement>('.put-back button'));
    expect(connection.methods()).toContain('PutBackCleared');
    expect(page.querySelector('.put-back')).toBeNull();
  });

  it('a parked channel shows its level above the fader in yellow, as Settings parks it', async () => {
    connection.emit('StartOptionsChanged', { ...connection.startOptions, parked: '5=150' });
    await fixture.whenStable();
    const readout = (channel: number) =>
      page.querySelector('lm-channel-section lm-fader-strip:nth-of-type(' + channel + ') .readout');
    const parked = [...page.querySelectorAll('lm-channel-section .readout.parked')];
    expect(parked.length).toBe(1);
    expect(parked[0].getAttribute('title')).toBe(
      'Parked at 150 (Settings, General): it goes out at that level, whatever its fader does',
    );
    expect(readout(4)?.classList.contains('parked')).toBe(false);
  });

  it('a note typed under a key is kept and sent to the backend', async () => {
    const field = page.querySelector<HTMLInputElement>('input[aria-label="Note for Channel 5 (U1)"]');
    if (!field) throw new Error('no note field for channel 5');
    expect(field.value).toBe('');

    field.value = '  Front left ';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(store.channelNotes()[4]).toBe('Front left');
    expect(field.value).toBe('Front left');
    expect(connection.calls).toContainEqual({ method: 'SetChannelNote', args: [5, 'Front left'] });

    // a memory has one name, as an effect or a sound: a press on it opens one field for it
    const nameOfTwo = () => page.querySelector<HTMLButtonElement>('button.name-show[aria-label$="ame of Memory 2"]')!;
    await press(nameOfTwo());
    const memoryField = page.querySelector<HTMLInputElement>('input[aria-label="Name of Memory 2"]');
    if (!memoryField) throw new Error('no name field for memory 2');
    expect(document.activeElement).toBe(memoryField);
    expect(memoryField.maxLength).toBe(24);
    memoryField.value = ' Blue  wash ';
    memoryField.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(connection.calls).toContainEqual({ method: 'SetMemoryNote', args: [2, 'Blue wash'] });
    expect(page.querySelector('input[aria-label="Name of Memory 2"]')).toBeNull();
    const shown = button('Blue wash: name of Memory 2');
    expect([...shown.querySelectorAll('span')].map((line) => line.textContent?.trim())).toEqual(['Blue', 'wash']);

    // Escape leaves the name as it was
    await press(shown);
    const again = page.querySelector<HTMLInputElement>('input[aria-label="Name of Memory 2"]')!;
    again.value = 'Gone';
    again.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(store.memoryNotes()[1]).toBe('Blue wash');

    // the second line is a field of its own; the two lines travel as one text
    const second = page.querySelector<HTMLInputElement>(
      'input[aria-label="Note for Channel 5 (U1), second line"]',
    );
    if (!second) throw new Error('no second note line for channel 5');
    second.value = 'PAR';
    second.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.channelNotes()[4]).toBe('Front left\u2028PAR');
    expect(field.value).toBe('Front left');
    expect(second.value).toBe('PAR');
  });

  it('a medium window shows 16 faders in a row and twice as many page keys', async () => {
    store.windowStripsPerRow.set(16);
    await fixture.whenStable();
    expect(page.querySelectorAll('lm-channel-section lm-fader-strip').length).toBe(32);
    expect(page.querySelectorAll('lm-memory-section lm-fader-strip').length).toBe(16);
    expect(page.querySelectorAll('nav[aria-label="Channel pages"] button').length).toBe(16);
    expect(page.querySelectorAll('nav[aria-label="Memory pages"] button').length).toBe(8);

    await press(button('Channels 33-64 (U1)'));
    expect(page.querySelector('lm-fader[aria-label="Channel 33 (U1)"]')).toBeTruthy();
    expect(page.querySelector('lm-fader[aria-label="Channel 1 (U1)"]')).toBeNull();

    // wide again: the page that holds channel 33 is the one from 1 to 64
    store.windowStripsPerRow.set(32);
    await fixture.whenStable();
    expect(page.querySelector('lm-fader[aria-label="Channel 1 (U1)"]')).toBeTruthy();
    expect(page.querySelector('lm-fader[aria-label="Channel 64 (U1)"]')).toBeTruthy();
  });

  it('an independent key switches its channel between zero and full', async () => {
    await press(button('Independent 3, channel 3 (U1)'));
    expect(store.channels()[2]).toBe(255);
    expect(button('Independent 3, channel 3 (U1)').getAttribute('aria-pressed')).toBe('true');

    await press(button('Independent 3, channel 3 (U1)'));
    expect(store.channels()[2]).toBe(0);
  });

  it('the independents stand at the right edge: ten keys for channels and ten for memories', () => {
    // at the right of Main: the stack across the top, under it the master section over the
    // record keys, the general section, PULSE, the sound section, and the independents last
    const side = page.querySelector('lm-main-view > .side');
    expect([...(side?.children ?? [])].map((part) => part.tagName.toLowerCase())).toEqual([
      'lm-stack-section',
      'div',
      'lm-general-section',
      'lm-pulse-section',
      'lm-sound-master',
      'lm-independents',
    ]);
    expect([...page.querySelectorAll('lm-main-view .first > *')].map((part) => part.tagName.toLowerCase())).toEqual([
      'lm-master-section',
      'lm-record-section',
    ]);

    const keys = [...page.querySelectorAll<HTMLButtonElement>('lm-independents button.number')];
    expect(keys.length).toBe(20);
    expect(keys.slice(0, 10).every((key) => key.className.includes('tone-channel'))).toBe(true);
    expect(keys.slice(10).every((key) => key.className.includes('tone-memory') || key.className.includes('tone-sequence'))).toBe(true);
    expect(keys[10].getAttribute('aria-label')).toBe('Independent 11, memory 1');
    expect(keys[12].className).toContain('tone-sequence'); // memory 3 holds a sequence
  });

  it('a memory key of the independents switches the fader of its memory between zero and full', async () => {
    await press(button('Independent 12, memory 2'));
    expect(store.memoryLevels()[1]).toBe(255);
    expect(button('Independent 12, memory 2').getAttribute('aria-pressed')).toBe('true');
    expect(button('Independent 12, memory 2').className).toContain('level-3');
    // the memory's look shows on the channel faders, as with its own fader
    expect(page.querySelector('lm-fader[aria-label="Channel 5 (U1)"]')?.getAttribute('aria-valuenow')).toBe('200');

    await press(button('Independent 12, memory 2'));
    expect(store.memoryLevels()[1]).toBe(0);
    expect(button('Independent 12, memory 2').className).toContain('level-2'); // stored, fader down
  });

  it('edit lets the memory of a memory key be changed', async () => {
    await press(button('Edit the channels, memories, effects and sounds of the independent keys'));
    const field = page.querySelector<HTMLInputElement>('input[aria-label="Memory of independent key 12"]');
    if (!field) throw new Error('no field for independent key 12');

    field.value = '129'; // there is no memory 129: the key keeps its memory
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.memoryIndependents()[1]).toBe(2);
    expect(field.value).toBe('2');

    field.value = '77';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.memoryIndependents()[1]).toBe(77);
    expect(connection.calls).toContainEqual({ method: 'SetMemoryIndependent', args: [2, 77] });

    await press(button('Edit the channels, memories, effects and sounds of the independent keys'));
    await press(button('Independent 12, memory 77'));
    expect(store.memoryLevels()[76]).toBe(255);
  });

  it('edit lets the channel of an independent key be changed', async () => {
    await press(button('Edit the channels, memories, effects and sounds of the independent keys'));
    const field = page.querySelector<HTMLInputElement>(
      'input[aria-label="Channel of independent key 2"]',
    );
    if (!field) throw new Error('no field for independent key 2');

    field.value = '600'; // there is no channel 600: the key keeps its channel
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.independents()[1]).toBe(2);
    expect(field.value).toBe('2');

    field.value = '40';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.independents()[1]).toBe(40);
    expect(connection.calls).toContainEqual({ method: 'SetIndependent', args: [2, 40] });

    await press(button('Edit the channels, memories, effects and sounds of the independent keys'));
    await press(button('Independent 2, channel 40 (U1)'));
    expect(store.channels()[39]).toBe(255);
  });

  it('Main, Memories and Patch show one universe: a U key chosen on one of them is chosen on all, and stays', async () => {
    connection.emit('DeskChanged', twoUniverses());
    await fixture.whenStable();
    const lit = () => [...page.querySelectorAll('button[aria-label^="Universe "][aria-pressed="true"]')].map((key) => key.textContent?.trim());

    // U2 on Memories: Main shows it when it comes back, at its first page, and Patch too
    await show('/memories');
    await press(button('Universe 2'));
    expect(lit()).toEqual(['U2']);
    await show('/');
    expect(lit()).toEqual(['U2']);
    expect(button('Channels 1-64 (U2)').getAttribute('aria-pressed')).toBe('true');
    await show('/patch');
    expect(lit()).toEqual(['U2']);
    expect(page.querySelector('lm-patch-faders h3')?.textContent?.trim()).toBe('Channels of U2');

    // Main on a later page of U2: a press of U2 elsewhere keeps it there; U1 on Patch takes Main to U1
    await show('/');
    await press(button('Channels 65-128 (U2)'));
    await show('/memories');
    await press(button('Universe 2'));
    await show('/');
    expect(button('Channels 65-128 (U2)').getAttribute('aria-pressed')).toBe('true');
    await show('/patch');
    await press(button('Universe 1'));
    await show('/');
    expect(lit()).toEqual(['U1']);
  });

  it('a project of two universes has a U key for each above the channel faders, and numbers the channels in each', async () => {
    expect(page.querySelector('nav[aria-label="Universes"]')).toBeNull(); // one universe: no U keys

    connection.emit('DeskChanged', twoUniverses());
    await fixture.whenStable();
    const keys = [...page.querySelectorAll('lm-channel-section nav[aria-label="Universes"] button')];
    expect(keys.map((key) => key.textContent?.trim())).toEqual(['U1', 'U2']);
    expect(button('Universe 1').getAttribute('aria-pressed')).toBe('true');

    // U2: its channels, numbered 1 to 512 in it, and its pages
    await press(button('Universe 2'));
    expect(page.querySelector('lm-fader[aria-label="Channel 1 (U2)"]')).toBeTruthy();
    expect(page.querySelector('button[data-action="channel.513"]')?.textContent?.trim()).toBe('1');
    expect(button('Channels 1-64 (U2)').getAttribute('aria-pressed')).toBe('true');
    expect(page.querySelectorAll('nav[aria-label="Channel pages"] button').length).toBe(8);
    await press(button('Channels 65-128 (U2)'));
    expect(page.querySelector('lm-fader[aria-label="Channel 65 (U2)"]')).toBeTruthy();

    // a key of the independents takes a channel of U2 as "113 U2"
    await press(button('Edit the channels, memories, effects and sounds of the independent keys'));
    const field = page.querySelector<HTMLInputElement>('input[aria-label="Channel of independent key 2"]')!;
    expect(field.value).toBe('2 U1');
    field.value = '113 U2';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetIndependent')).toEqual([2, 625]);
    expect(field.value).toBe('113 U2');
    // a number alone is in the universe the key's channel is in: now U2
    field.value = '7';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetIndependent')).toEqual([2, 519]);
    expect(field.value).toBe('7 U2');
    // a number past 512 names no channel: the key keeps its own
    field.value = '625';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.calls.filter((call) => call.method === 'SetIndependent').length).toBe(2);
    expect(field.value).toBe('7 U2');
    await press(button('Edit the channels, memories, effects and sounds of the independent keys'));

    // back to one universe: the U keys go, and the faders show U1 again
    connection.emit('DeskChanged', connection.welcome.desk);
    await fixture.whenStable();
    expect(page.querySelector('nav[aria-label="Universes"]')).toBeNull();
    expect(page.querySelector('lm-fader[aria-label="Channel 449 (U1)"]')).toBeTruthy();
  });

  it('SOLO UP: a key held lets its channel out at full and every other light out; let go, everything is back', async () => {
    // jsdom knows no PointerEvent; a MouseEvent of that name does the same here.
    const hold = (key: Element, down: boolean) =>
      key.dispatchEvent(new MouseEvent(down ? 'pointerdown' : 'pointerup', { bubbles: true, button: 0 }));
    store.setChannel(5, 40);
    store.setChannel(6, 100);

    await press(button('Solo up'));
    expect(button('Solo up').getAttribute('aria-pressed')).toBe('true');
    expect(button('Solo up').className).toContain('level-3');

    hold(channelKey(5)!, true);
    expect(store.channels()[4]).toBe(40); // a solo changes what goes out, not the channel's fader
    // The desk program lets only this one out, at full; the stage plan shows it the same way.
    expect(connection.last('HoldSolo')).toEqual([true, 'channel', 5, true]);
    expect(store.output()[4]).toBe(255);
    expect(store.output()[5]).toBe(0); // channel 6 is dark, though its fader stays at 100
    expect(store.channels()[5]).toBe(100);
    hold(channelKey(5)!, false);
    channelKey(5)!.click(); // the click after a press does not switch the fader as well
    await fixture.whenStable();
    expect(store.channels()[4]).toBe(40); // back where it was
    expect(connection.last('HoldSolo')).toEqual([true, 'channel', 5, false]);
    expect(store.output()[5]).toBe(100);

    hold(memoryKey(2), true);
    expect(store.memoryLevels()[1]).toBe(255);
    hold(memoryKey(2), false);
    expect(store.memoryLevels()[1]).toBe(0);

    const independent = page.querySelector('[data-action="ind.channel.3"]')!;
    hold(independent, true);
    expect(store.output()[2]).toBe(255);
    hold(independent, false);
    expect(store.output()[2]).toBe(0);

    // Its shortcut lets it out at full while the key of the keyboard is held.
    store.setChannel(7, 0);
    TestBed.inject(DeskSettings).setShortcuts({ ...TestBed.inject(DeskSettings).shortcuts(), 'channel.7': 'KeyJ' });
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', key: 'j', bubbles: true, cancelable: true }));
    expect(store.output()[6]).toBe(255);
    document.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyJ', key: 'j', bubbles: true }));
    expect(store.output()[6]).toBe(0);

    // The window loses the focus while the key is held (Alt + Tab): its letting go never comes, so it is let go then.
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', key: 'j', bubbles: true, cancelable: true }));
    expect(store.output()[6]).toBe(255);
    window.dispatchEvent(new Event('blur'));
    expect(store.output()[6]).toBe(0);
    expect(connection.last('HoldSolo')).toEqual([true, 'channel', 7, false]);

    // While the desk program is away, a shortcut presses nothing (it would fire once it is back).
    connection.online.set(false);
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', key: 'j', bubbles: true, cancelable: true }));
    expect(store.output()[6]).toBe(0);
    document.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyJ', key: 'j', bubbles: true }));
    connection.welcome.desk.channels[4] = 40; // the desk holds what the fader set
    connection.start(); // back, and it asks the desk anew
    await fixture.whenStable();

    // A key held while SOLO UP goes dark comes back down; then the keys switch on and off again.
    hold(channelKey(5)!, true);
    await press(button('Solo up'));
    expect(store.channels()[4]).toBe(40);
    expect(button('Solo up').className).toContain('level-1');
    await press(channelKey(5));
    expect(store.channels()[4]).toBe(255);
  });

  it('while a solo is lit the space bar is GO and no more: it holds no key clicked last, and ends no hold of a finger or of Enter', async () => {
    const type = (kind: 'keydown' | 'keyup', on: Element, code: string, key: string) =>
      on.dispatchEvent(new KeyboardEvent(kind, { code, key, bubbles: true, cancelable: true }));
    const holds = () => connection.calls.filter((call) => call.method === 'HoldSolo').map((call) => call.args);
    const plays = () => connection.calls.filter((call) => call.method === 'StackPlay').length;
    connection.emit('PlaybackChanged', { ...connection.playback, stack: { ...LIVE } });
    await press(button('Solo up'));

    // the key of a channel, of a memory and of the independents, each clicked last
    const independent = (kind: string) => page.querySelector(`[data-action="ind.${kind}.3"]`)!;
    const keys = [channelKey(3)!, memoryKey(2), independent('channel'), independent('memory')];
    for (const key of keys) {
      type('keydown', key, 'Space', ' ');
      type('keyup', key, 'Space', ' ');
    }
    expect(plays()).toBe(4);
    expect(holds()).toEqual([]);
    expect(store.memoryLevels()[1]).toBe(0);

    // Enter is no shortcut: it holds the key, and the space bar plays on beside it
    for (const [key, kind] of [[keys[0], 'channel'], [keys[2], 'channel'], [keys[3], 'memory']] as const) {
      const before = holds().length;
      type('keydown', key, 'Enter', 'Enter');
      expect(holds().slice(before)).toEqual([[true, kind, 3, true]]);
      type('keydown', key, 'Space', ' ');
      type('keyup', key, 'Space', ' ');
      expect(holds().length).toBe(before + 1);
      type('keyup', key, 'Enter', 'Enter');
      expect(holds().slice(before + 1)).toEqual([[true, kind, 3, false]]);
    }
    // and so with a finger on it
    const before = holds().length;
    keys[0].dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    type('keydown', keys[0], 'Space', ' ');
    type('keyup', keys[0], 'Space', ' ');
    expect(holds().length).toBe(before + 1);
    keys[0].dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }));
    expect(holds().at(-1)).toEqual([true, 'channel', 3, false]);

    // without its shortcut the space bar holds the key that has the focus, as Enter does
    TestBed.inject(DeskSettings).setShortcuts({ 'stack.play': '' });
    type('keydown', keys[0], 'Space', ' ');
    expect(holds().at(-1)).toEqual([true, 'channel', 3, true]);
    type('keyup', keys[0], 'Space', ' ');
    expect(holds().at(-1)).toEqual([true, 'channel', 3, false]);
  });

  it('a shortcut on a key that moves faders too (Page Down of a presenter as GO) leaves the fader moved last where it is', async () => {
    connection.emit('PlaybackChanged', { ...connection.playback, stack: { ...LIVE } });
    TestBed.inject(DeskSettings).setShortcuts({ 'stack.play': 'PageDown' });
    store.setChannel(5, 100);
    await fixture.whenStable();
    const type = (key: string) =>
      page
        .querySelector('lm-fader[aria-label="Channel 5 (U1)"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { code: key, key, bubbles: true, cancelable: true }));
    type('PageDown');
    expect(connection.methods()).toContain('StackPlay');
    expect(store.channels()[4]).toBe(100);
    type('PageUp'); // no shortcut: it moves the fader, as ever
    expect(store.channels()[4]).toBe(116);
  });

  it('SOLO DOWN: a key held takes only its own fader down; let go, it is back; the two solos exclude each other', async () => {
    const hold = (key: Element, down: boolean) =>
      key.dispatchEvent(new MouseEvent(down ? 'pointerdown' : 'pointerup', { bubbles: true, button: 0 }));
    store.setChannel(5, 40);
    store.setChannel(6, 100);
    store.setMemoryLevel(2, 255); // memory 2 holds channel 5 at 200

    await press(button('Solo up'));
    await press(button('Solo down'));
    expect(button('Solo down').getAttribute('aria-pressed')).toBe('true');
    expect(button('Solo up').getAttribute('aria-pressed')).toBe('false');

    // A channel: its light dark, also where a memory holds it, its fader where it is; the rest stays.
    hold(channelKey(5)!, true);
    expect(store.channels()[4]).toBe(40);
    expect(connection.last('HoldSolo')).toEqual([false, 'channel', 5, true]);
    expect(store.output()[4]).toBe(0);
    expect(store.output()[5]).toBe(100);
    hold(channelKey(5)!, false);
    expect(store.channels()[4]).toBe(40);
    expect(store.output()[4]).toBe(200);

    // A memory: its fader to zero while held, and back.
    hold(memoryKey(2), true);
    expect(store.memoryLevels()[1]).toBe(0);
    hold(memoryKey(2), false);
    expect(store.memoryLevels()[1]).toBe(255);

    // What another page holds counts here too.
    connection.emit('SoloChanged', { up: [{ target: 'channel', number: 6 }], down: [] });
    expect(store.output()[5]).toBe(255);
    expect(store.output()[4]).toBe(0);
  });

  it('at the right of Main: STACK across the top, under it MASTER over RECORD, GENERAL (CLEAR, SOLO UP, SOLO DOWN, RATE), PULSE, SOUND (MUTE), then IND; SOLO and PAUSE are white', async () => {
    const side = [...(page.querySelector('lm-main-view > .side')?.children ?? [])].map((child) => child.localName);
    expect(side).toEqual([
      'lm-stack-section',
      'div',
      'lm-general-section',
      'lm-pulse-section',
      'lm-sound-master',
      'lm-independents',
    ]);
    expect([...page.querySelectorAll('lm-main-view .first > *')].map((child) => child.localName)).toEqual([
      'lm-master-section',
      'lm-record-section',
    ]);
    // the stack's keys in its first column, the wheel over the other two (a subgrid of the side's columns)
    expect([...page.querySelectorAll('lm-stack-section > *')].map((child) => child.localName + '.' + child.className)).toEqual([
      'h2.',
      'div.keys',
      'div.wheel',
    ]);

    const keys = (section: string) => [...page.querySelectorAll(`${section} button`)];
    expect(keys('lm-master-section').map((key) => key.getAttribute('aria-label'))).toEqual(['Black out']);
    expect(keys('lm-general-section').map((key) => key.getAttribute('aria-label') ?? key.textContent?.trim())).toEqual([
      'Clear',
      'Solo up',
      'Solo down',
      'Rate',
      'Tempo',
    ]);
    expect(keys('lm-general-section').map((key) => /tone-(\S+)/.exec(key.className)?.[1])).toEqual(['clear', 'solo', 'solo-down', 'rate', 'tempo']);
    // the tempo stands on top of its fader, and Tempo under it, at the bottom of the section
    const parts = [...page.querySelectorAll('lm-general-section > *')].map((part) =>
      part.classList.contains('readout') ? 'tempo shown' : part.classList.contains('tempo') ? 'Tempo' : part.localName,
    );
    expect(parts.slice(-3)).toEqual(['tempo shown', 'lm-fader', 'Tempo']);

    // White, as CLEAR is: SOLO, and PAUSE on Main and in the Stack view.
    expect(button('Pause').className).toContain('tone-pause');
    await show('/stack');
    expect(button('Pause').className).toContain('tone-pause');
  });

  it('RATE lit makes its fader a tempo for every sequence, in beats per minute, and TEMPO taps it; dark, each plays its own times', async () => {
    const fader = page.querySelector<HTMLElement>('lm-general-section lm-fader')!;
    const shown = () => `${textOf('lm-general-section .readout .number')} ${textOf('lm-general-section .readout .unit')}`;
    const key = (name: string) => fader.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
    const sent = async () => {
      await new Promise((resolve) => setTimeout(resolve, 40)); // the rate is sent a moment later, as fader moves are
      return connection.last('SetRate');
    };

    expect(button('Rate').getAttribute('aria-pressed')).toBe('false');
    expect(button('Rate').className).toContain('level-1');
    expect(shown()).toBe('120 BPM');
    expect(fader.getAttribute('aria-valuenow')).toBe('90'); // 120 is 90 beats above the bottom, 30
    expect(fader.getAttribute('aria-valuetext')).toBe('120 beats per minute');
    expect(fader.classList).toContain('off'); // dim while RATE is dark
    expect(button('Tempo').disabled).toBe(true); // Tempo only while RATE is lit

    await press(button('Rate'));
    expect(button('Rate').className).toContain('level-3');
    expect(fader.classList).not.toContain('off');
    expect(button('Tempo').disabled).toBe(false);

    // In whole beats per minute, from 30 at the bottom to 300 at the top.
    key('ArrowUp');
    await fixture.whenStable();
    expect(store.bpm()).toBe(121);
    expect(shown()).toBe('121 BPM');
    key('End');
    await fixture.whenStable();
    expect(store.bpm()).toBe(300);
    key('Home');
    await fixture.whenStable();
    expect(store.bpm()).toBe(30);
    expect(await sent()).toEqual([true, 30]);

    // A double click puts it back to 120.
    fader.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await fixture.whenStable();
    expect(shown()).toBe('120 BPM');

    // Tempo, tapped in time: from the second tap on, the beat of the taps (0.4 s: 150 beats a minute).
    // Every tap goes to the desk program at once (it falls on a beat); the first after a pause says so.
    store.tapTempo(1000);
    expect(store.bpm()).toBe(120);
    expect(connection.last('TapTempo')).toEqual([null, true]);
    store.tapTempo(1400);
    store.tapTempo(1800);
    await fixture.whenStable();
    expect(shown()).toBe('150 BPM');
    expect(connection.last('TapTempo')).toEqual([150, false]);
    store.tapTempo(9000); // after a pause it counts afresh: one tap says nothing yet
    expect(store.bpm()).toBe(150);
    expect(connection.last('TapTempo')).toEqual([null, true]);
    store.tapTempo(9500);
    expect(store.bpm()).toBe(120);
    expect(connection.last('TapTempo')).toEqual([120, false]);
    // the key on the page taps (and its shortcut does)
    const taps = vi.spyOn(store, 'tapTempo');
    await press(button('Tempo'));
    expect(taps).toHaveBeenCalledTimes(1);
    taps.mockRestore();

    // Dark again: the sequences play their own times, Tempo is dark; the fader can be set for the next time.
    await press(button('Rate'));
    expect(button('Tempo').disabled).toBe(true);
    store.tapTempo(20000);
    store.tapTempo(20250);
    expect(store.bpm()).not.toBe(240);
    key('ArrowUp');
    await fixture.whenStable();
    expect(await sent()).toEqual([false, store.bpm()]);
    expect(page.querySelector('lm-general-section .readout')?.classList).not.toContain('up');

    // What another page does reaches this one, as a fader does.
    connection.emit('RateChanged', true, 90);
    await fixture.whenStable();
    expect(button('Rate').getAttribute('aria-pressed')).toBe('true');
    expect(shown()).toBe('90 BPM');
    expect(fader.getAttribute('aria-valuenow')).toBe('60');
  });

  it('PULSE flashes whenever the music rises above the level of its fader, whose slot shows how loud the music is', async () => {
    const fader = page.querySelector<HTMLElement>('lm-pulse-section lm-fader')!;
    const key = () => page.querySelector<HTMLButtonElement>('lm-pulse-section [data-action="master.pulse"]')!;
    const shown = () => textOf('lm-pulse-section .readout .number');
    const heard = (pulses: number, level: number) =>
      connection.emit('SoundToLightChanged', {
        inputs: [],
        pulse: {
          input: '',
          name: 'Microphone',
          on: true,
          state: 'listening',
          problem: null,
          level,
          bass: 0,
          mid: 0,
          treble: 0,
          bands: [],
          beats: 0,
          bpm: null,
          pulses,
        },
      });

    // off at first: faint, the fader dim at 50 %, nothing in its slot
    expect(key().getAttribute('aria-pressed')).toBe('false');
    expect(key().className).toContain('level-1');
    expect(shown()).toBe('50');
    expect(fader.classList).toContain('off');
    expect(fader.getAttribute('aria-valuetext')).toBe('50 per cent');

    // on: the desk program hears the music; half lit
    await press(key());
    expect(connection.last('SetPulse')).toEqual([true]);
    expect(key().className).toContain('level-2');
    expect(fader.classList).not.toContain('off');

    // the music: the slot shows how loud it is; a pulse lights the key full for a moment
    heard(0, 0.4);
    await fixture.whenStable();
    expect(fader.style.getPropertyValue('--meter')).toBe('0.4');
    expect(key().className).toContain('level-2');
    heard(1, 0.8);
    await fixture.whenStable();
    expect(key().className).toContain('level-3');
    await new Promise((resolve) => setTimeout(resolve, 150));
    await fixture.whenStable();
    expect(key().className).toContain('level-2');

    // the fader sets the level, in whole per cent, a moment later as every fader
    fader.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    await fixture.whenStable();
    expect(shown()).toBe('51');
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(connection.last('SetPulseLevel')).toEqual([51]);
    fader.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await fixture.whenStable();
    expect(shown()).toBe('50');

    // another page switches it off, sets it and chooses what it hears: this one shows it
    connection.emit('PulseChanged', false, 80, 'Line In');
    await fixture.whenStable();
    expect(key().getAttribute('aria-pressed')).toBe('false');
    expect(shown()).toBe('80');
    expect(fader.getAttribute('aria-valuenow')).toBe('80');
    expect(store.pulseInput()).toBe('Line In');

    // what it hears is chosen in Settings, Sound, from any page
    await show('/settings#sound');
    expect(page.querySelector('lm-pulse-source select#pulse-source')).not.toBeNull();
    store.setPulseInput('');
    expect(connection.last('SetPulseInput')).toEqual(['']);

    // TEMPO no longer pulses: it has nothing but its word
    expect(page.querySelector('lm-general-section [data-action="master.tempo"] *')).toBeNull();
  });

  it('a running effect shows where it is in its cycle, by a bar along the bottom of its key', async () => {
    // the page's animations, as the browser would run them (jsdom has none)
    interface Made {
      element: Element;
      duration: number;
      currentTime: number;
      cancelled: boolean;
    }
    const made: Made[] = [];
    const real = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, _frames, options) {
      const one: Made = {
        element: this,
        duration: Number((options as KeyframeAnimationOptions).duration),
        currentTime: 0,
        cancelled: false,
      };
      made.push(one);
      return Object.assign(one, { cancel: () => (one.cancelled = true) }) as unknown as Animation;
    };
    const running = (selector: string) =>
      made.filter((one) => !one.cancelled && one.element.matches(selector));
    try {
      // an effect that runs: its key fills a bar in each cycle, from where the desk program says it is
      await show('/effects');
      connection.emit('EffectsChanged', [newEffect(1, 'intensity', { lights: [], types: [] })]);
      connection.emit('EffectPlaybackChanged', {
        number: 1,
        running: true,
        level: 255,
        speed: 30,
        beats: null,
        size: 100,
        spread: 100,
        played: 0,
        fading: false,
        phase: 2.25,
        bpm: 30,
        changed: false,
      });
      await fixture.whenStable();
      const [cycle] = running('lm-effect-section .cycle');
      expect(cycle.duration).toBe(2000);
      expect(cycle.currentTime).toBe(500);
      expect((cycle.element as HTMLElement).style.visibility).toBe('visible');
    } finally {
      Element.prototype.animate = real;
    }
  });

  it('a window closes with its ✕, and with a press outside it, but not with a drag that ends outside', async () => {
    const dialog = () => page.querySelector<HTMLDialogElement>('lm-project-dialog dialog')!;
    const at = (x: number) => ({ bubbles: true, clientX: x, clientY: x });

    await press(button('Load project'));
    expect(dialog().open).toBe(true);
    await press(buttonIn('lm-project-dialog', 'Close the window'));
    expect(dialog().open).toBe(false);

    // a press on the backdrop: the dialog itself is its target, outside the window's box
    await press(button('Load project'));
    dialog().dispatchEvent(new MouseEvent('pointerdown', at(900)));
    dialog().dispatchEvent(new MouseEvent('click', at(900)));
    await fixture.whenStable();
    expect(dialog().open).toBe(false);

    // a drag that began inside the window and ends outside it
    await press(button('Load project'));
    dialog().querySelector('h2')!.dispatchEvent(new MouseEvent('pointerdown', at(0)));
    dialog().dispatchEvent(new MouseEvent('click', at(900)));
    await fixture.whenStable();
    expect(dialog().open).toBe(true);
    await press(buttonIn('lm-project-dialog', 'Close the window'));
  });

  it('blackout is switched on and off', async () => {
    await press(button('Black out'));
    expect(connection.calls).toContainEqual({ method: 'SetBlackout', args: [true] });
    expect(button('Black out').getAttribute('aria-pressed')).toBe('true');

    await press(button('Black out'));
    expect(connection.calls).toContainEqual({ method: 'SetBlackout', args: [false] });
  });

  it('a note typed only into the second line stays there and leaves the first line empty', async () => {
    const first = page.querySelector<HTMLInputElement>('input[aria-label="Note for Channel 7 (U1)"]');
    const second = page.querySelector<HTMLInputElement>(
      'input[aria-label="Note for Channel 7 (U1), second line"]',
    );
    if (!first || !second) throw new Error('no note fields for channel 7');

    second.value = ' Dimmer ';
    second.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(store.channelNotes()[6]).toBe(NOTE_LINE_SEPARATOR + 'Dimmer');
    expect(connection.calls).toContainEqual({
      method: 'SetChannelNote',
      args: [7, NOTE_LINE_SEPARATOR + 'Dimmer'],
    });
    expect(first.value).toBe('');
    expect(second.value).toBe('Dimmer');

    // the first line can be filled in afterwards without touching the second
    first.value = 'Front';
    first.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.channelNotes()[6]).toBe('Front' + NOTE_LINE_SEPARATOR + 'Dimmer');
    expect(second.value).toBe('Dimmer');
  });

  it('a memory fader moves the faders of the channels the memory holds', async () => {
    const channel5 = page.querySelector<HTMLElement>('lm-fader[aria-label="Channel 5 (U1)"]');
    const memory2 = page.querySelector<HTMLElement>('lm-fader[aria-label="Memory 2"]');
    if (!channel5 || !memory2) throw new Error('faders missing');
    expect(channel5.getAttribute('aria-valuenow')).toBe('0');

    memory2.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();
    expect(channel5.getAttribute('aria-valuenow')).toBe('200'); // what the memory holds
    expect(store.channels()[4]).toBe(0); // the channel's own level is untouched
    expect(page.querySelector('lm-fader[aria-label="Channel 6 (U1)"]')?.getAttribute('aria-valuenow')).toBe('0');
    // channel 70 is on another page: its page key is half lit now
    expect(button('Channels 65-128 (U1)').className).toContain('level-2');

    store.setMemoryLevel(2, 128); // half way: 200 x 128 / 255
    await fixture.whenStable();
    expect(channel5.getAttribute('aria-valuenow')).toBe('100');

    // the owner's own fader wins as soon as it is higher
    store.setChannel(5, 150);
    await fixture.whenStable();
    expect(channel5.getAttribute('aria-valuenow')).toBe('150');

    store.setMemoryLevel(2, 0);
    store.setChannel(5, 0);
    await fixture.whenStable();
    expect(channel5.getAttribute('aria-valuenow')).toBe('0');
  });

  it('a fader held up by a memory still takes the level its owner asks for', async () => {
    const channel5 = page.querySelector<HTMLElement>('lm-fader[aria-label="Channel 5 (U1)"]');
    if (!channel5) throw new Error('no fader for channel 5');
    store.setChannel(5, 40);
    store.setMemoryLevel(2, 255);
    await fixture.whenStable();
    expect(channel5.getAttribute('aria-valuenow')).toBe('200');

    // one step down goes from the owner's 40, not from the 200 the cap is held at
    channel5.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    await fixture.whenStable();
    expect(store.channels()[4]).toBe(39);
    expect(channel5.getAttribute('aria-valuenow')).toBe('200');

    channel5.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();
    expect(store.channels()[4]).toBe(255);
    expect(channel5.getAttribute('aria-valuenow')).toBe('255');
  });

  it('blackout and the master fader stand in the master section of the main view, clear in the general section', async () => {
    const inMaster = (selector: string) => page.querySelector(`lm-main-view lm-master-section ${selector}`);
    expect(inMaster('lm-fader[aria-label="Master"]')).toBeTruthy();
    expect(inMaster('button[aria-label="Black out"]')).toBeTruthy();
    expect(button('Clear').closest('lm-general-section')).toBeTruthy();
    expect(page.querySelector('lm-top-bar lm-fader')).toBeNull();

    // from the top: Blackout, the level, the fader (the level above its fader, as on every strip)
    const order = [...(page.querySelector('lm-master-section')?.children ?? [])].map(
      (part) => part.getAttribute('aria-label') ?? part.className.split(' ')[0] ?? part.tagName,
    );
    expect(order.indexOf('readout')).toBeGreaterThan(order.indexOf('Blackout'));
    expect(order.indexOf('readout')).toBeLessThan(order.indexOf('Master'));
    expect(page.querySelector('lm-master-section .readout')?.textContent?.trim()).toBe('255');

    // the memories view is for looking only: it has no master section
    await show('/memories');
    expect(page.querySelector('lm-master-section')).toBeNull();
    expect(page.querySelector('lm-fader[aria-label="Master"]')).toBeNull();
  });

  it('the top bar links to the views and marks the one that is shown', async () => {
    const links = [...page.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Views"] a')];
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      'Main',
      'Console',
      'Memories',
      'Sequences',
      'Stack',
      'Patch',
      'Stage',
      'Fixtures',
      'Effects',
      'Sounds',
      'Settings',
    ]); // Notes only when Settings shows it: it is left out at first
    expect(links[0].getAttribute('aria-current')).toBe('page');
    expect(links[2].getAttribute('aria-current')).toBeNull();
    expect(page.querySelector('lm-main-view')).toBeTruthy();

    await show('/memories');
    expect(links[0].getAttribute('aria-current')).toBeNull();
    expect(links[2].getAttribute('aria-current')).toBe('page');
    expect(page.querySelector('lm-main-view')).toBeNull();
    expect(page.querySelector('lm-memories-view')).toBeTruthy();
  });
});
