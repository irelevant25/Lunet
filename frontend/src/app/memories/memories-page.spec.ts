import { ComponentFixture } from '@angular/core/testing';
import { App } from '../app';
import { DeskStore } from '../desk/desk-store';
import { NOTE_LINE_SEPARATOR } from '../desk/notes';
import { deskPageHelpers, FakeConnection, startDeskPage } from '../testing/desk-page.testing';

describe('the desk page: the Memories view', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, press, stackStands } = deskPageHelpers(() => ({
    connection,
    fixture,
    page,
    store,
  }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  it('the memory keys of the memories view and the sequences view carry the names of their memories', async () => {
    connection.emit('MemoryNoteChanged', 4, 'Chase blue');
    await fixture.whenStable();

    // the Sequences view: the faders of the memories, each name under its key in two lines, which chooses it
    await show('/sequences');
    const chooser = (memory: number) =>
      [...page.querySelectorAll<HTMLButtonElement>('lm-sequences-view lm-memory-section .note.chooser')][memory - 1];
    expect(page.querySelectorAll('lm-sequences-view lm-memory-section lm-fader-strip').length).toBe(32);
    expect([...chooser(4).querySelectorAll('span')].map((line) => line.textContent?.trim())).toEqual(['Chase', 'blue']);
    expect(chooser(4).getAttribute('aria-label')).toBe('Work on memory 4, Chase blue');
    expect(chooser(1).getAttribute('aria-label')).toBe('Work on memory 1');
    await press(chooser(4));
    expect(store.inspectedMemory()).toBe(4);
    expect(chooser(4).getAttribute('aria-pressed')).toBe('true');

    for (const view of ['/memories']) {
      await show(view);
      const lines = (memory: number) =>
        [
          ...(page.querySelectorAll('lm-note-lines')[memory - 1]?.querySelectorAll('.line') ?? []),
        ].map((line) => line.textContent?.trim());
      expect(page.querySelectorAll('.keys lm-note-lines').length).toBe(32);
      expect(lines(2)).toEqual(['Wash', '']);
      expect(lines(4)).toEqual(['Chase', 'blue']);
      expect(lines(1)).toEqual(['', '']);
      expect(page.querySelectorAll('lm-note-lines')[3].getAttribute('title')).toBe(
        'Chase blue (double click to change it)',
      );
      expect(page.querySelectorAll('.keys input').length).toBe(0); // lettering, until a double click
    }
  });

  it('the name of a memory is one field on Sequences, and a double click on it on Memories changes it there', async () => {
    // the Sequences view: the Name of the memory worked on, one line as an effect's or a sound's
    connection.emit('MemoryNoteChanged', 3, 'Chase blue');
    await show('/sequences');
    await press(button('Work on memory 3, Chase blue'));
    const name = () => page.querySelector<HTMLInputElement>('input[aria-label="Name of memory 3"]')!;
    expect(name().value).toBe('Chase blue');
    expect(name().maxLength).toBe(24);
    name().value = ' Chase   green ';
    name().dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetMemoryNote')).toEqual([3, 'Chase green']);
    expect(name().value).toBe('Chase green');

    for (const view of ['/memories']) {
      await show(view);
      const note = () => page.querySelectorAll<HTMLElement>('.keys lm-note-lines')[3];
      const doubleClick = async (target: Element) => {
        target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        await fixture.whenStable();
      };

      // a double click: one field for the whole name, to type in
      await doubleClick(note().querySelectorAll('.line')[1]);
      const fields = [...note().querySelectorAll<HTMLInputElement>('input')];
      expect(fields.map((field) => field.getAttribute('aria-label'))).toEqual(['Name of memory 4']);
      expect(fields[0].maxLength).toBe(24);
      expect(document.activeElement).toBe(fields[0]);
      fields[0].value = 'Chase red';
      fields[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await fixture.whenStable();
      expect(note().querySelectorAll('input').length).toBe(0);
      expect(store.memoryNotes()[3]).toBe('Chase red');
      expect(connection.calls).toContainEqual({ method: 'SetMemoryNote', args: [4, 'Chase red'] });
      expect([...note().querySelectorAll('.line')].map((line) => line.textContent?.trim())).toEqual(['Chase', 'red']);

      // Escape leaves the note as it was
      await doubleClick(note());
      note().querySelector('input')!.value = 'Gone';
      note()
        .querySelector('input')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();
      expect(store.memoryNotes()[3]).toBe('Chase red');
    }

    // While the stack is live nothing that is stored changes: no fields
    await stackStands({ ...connection.playback.stack, live: true });
    await show('/memories');
    page
      .querySelectorAll('.keys lm-note-lines')[3]
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await fixture.whenStable();
    expect(page.querySelectorAll('.keys input').length).toBe(0);
  });

  it('the memories view shows what a memory holds, and looking changes nothing', async () => {
    await show('/memories');
    const cells = () => [...page.querySelectorAll('lm-memories-view table.matrix td')];
    const levelOf = (channel: number) => cells()[channel - 1].textContent?.trim();
    expect(cells().length).toBe(512);
    expect(page.querySelectorAll('lm-memories-view table.matrix tr').length).toBe(16); // 16 rows of 32
    expect(cells()[69].getAttribute('data-channel')).toBe('70');
    // a cell is one element: the table is light enough for the browser's developer tools
    expect(page.querySelectorAll('lm-memories-view table.matrix td *').length).toBe(0);
    expect(page.querySelectorAll('lm-memories-view .content .keys button').length).toBe(32);
    expect(page.querySelectorAll('nav[aria-label="Memory pages"] button').length).toBe(4);

    // memory 1 is looked at first, and it is empty: a double click on a channel stores it
    expect(page.querySelector('.summary')?.textContent).toContain(
      'Memory 1 is empty. A double click on a channel gives it a level and stores the memory.',
    );
    expect(levelOf(5)).toBe('0');

    await press(button('Look at memory 2'));
    expect(button('Look at memory 2').getAttribute('aria-pressed')).toBe('true');
    expect(page.querySelector('.summary')?.textContent).toContain(
      'Memory 2 (Wash): 2 of 512 channels are above zero',
    );
    expect(levelOf(5)).toBe('200');
    expect(levelOf(70)).toBe('255');
    expect(levelOf(6)).toBe('0');
    expect(cells()[4].getAttribute('aria-label')).toBe('Channel 5 (U1): 200');

    expect(connection.methods()).toEqual([]); // looking sends nothing to the desk
    expect(store.channels()[4]).toBe(0);
  });

  it('the cells of the memories view carry the notes of their channels', async () => {
    connection.emit('ChannelNoteChanged', 5, 'Front' + NOTE_LINE_SEPARATOR + 'left');
    connection.emit('ChannelNoteChanged', 6, 'Wash');
    await show('/memories');
    const cell = (channel: number) =>
      page.querySelectorAll('lm-memories-view table.matrix td')[channel - 1];

    // every cell keeps room for a note, so that all have the same size
    expect(page.querySelector('lm-memories-view table.matrix')?.classList).toContain('with-notes');
    expect(cell(5).getAttribute('data-note')).toBe('Front\nleft'); // the style sheet shows it, one line under the other
    expect(cell(5).getAttribute('aria-label')).toMatch(/^Channel 5 \(U1\) \(Front left\): \d+$/);
    expect(cell(6).getAttribute('data-note')).toBe('Wash');
    expect(cell(7).hasAttribute('data-note')).toBe(false);
    expect(cell(7).getAttribute('aria-label')).toMatch(/^Channel 7 \(U1\): \d+$/);
  });

  it('a level another page gave a look comes alone, and no look is fetched again', async () => {
    await show('/memories');
    await press(button('Look at memory 2'));
    const cell = (channel: number) =>
      page.querySelectorAll<HTMLElement>('lm-memories-view table.matrix td')[channel - 1];
    const fetches = () => connection.calls.filter((call) => call.method === 'GetMemories').length;
    const before = fetches();

    connection.emit('MemoryChannelChanged', 2, 5, 33);
    await fixture.whenStable();
    expect(cell(5).textContent?.trim()).toBe('33');

    // an empty memory gets a look with that channel
    connection.emit('MemoryChannelChanged', 9, 1, 120);
    await fixture.whenStable();
    expect(store.memoryStored()[8]).toBe(true);
    expect(store.memoryLooks()[9][0]).toBe(120);
    expect(fetches()).toBe(before);
  });

  it('a double click on a cell of the memories view changes the level the memory gives the channel, and its note', async () => {
    connection.emit('ChannelNoteChanged', 6, 'Wash');
    await show('/memories');
    await press(button('Look at memory 2'));
    const cell = (channel: number) =>
      page.querySelectorAll<HTMLElement>('lm-memories-view table.matrix td')[channel - 1];
    const editor = () => page.querySelector('lm-cell-editor');
    const fields = () => [...(editor()?.querySelectorAll<HTMLInputElement>('input') ?? [])];
    const doubleClick = async (channel: number) => {
      cell(channel).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await fixture.whenStable();
    };
    const key = async (field: HTMLInputElement, name: string) => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
      await fixture.whenStable();
    };

    // fields over the cell: the level, and the two lines of the channel's note
    await doubleClick(5);
    expect(editor()?.getAttribute('aria-label')).toBe('Channel 5 (U1) in memory 2');
    expect(fields().map((field) => field.value)).toEqual(['200', '', '']);
    expect(document.activeElement).toBe(fields()[0]);
    fields()[0].value = '90';
    fields()[1].value = 'Front';
    await key(fields()[0], 'Enter');
    expect(editor()).toBeNull();
    expect(connection.last('SetMemoryChannel')).toEqual([2, 5, 90]);
    expect(connection.last('SetChannelNote')).toEqual([5, 'Front']);
    expect(cell(5).textContent?.trim()).toBe('90'); // shown at once
    expect(store.memoryLooks()[2][4]).toBe(90);

    // Escape changes nothing
    await doubleClick(6);
    expect(fields().map((field) => field.value)).toEqual(['0', 'Wash', '']);
    fields()[0].value = '17';
    await key(fields()[0], 'Escape');
    expect(editor()).toBeNull();
    expect(connection.calls.filter((call) => call.method === 'SetMemoryChannel').length).toBe(1);

    // A memory that holds a sequence: only the note can change here.
    await press(button('Look at memory 3'));
    await doubleClick(8);
    expect(fields()[0].disabled).toBe(true);
    expect(document.activeElement).toBe(fields()[1]);
    await key(fields()[1], 'Escape');

    // An empty memory gets a look with that channel; a level beyond full is full.
    await press(button('Look at memory 9'));
    await doubleClick(1);
    fields()[0].value = '300';
    await key(fields()[0], 'Enter');
    expect(connection.last('SetMemoryChannel')).toEqual([9, 1, 255]);
    expect(store.memoryStored()[8]).toBe(true);

    // While the stack is live nothing that is stored changes: no fields.
    await stackStands({ ...connection.playback.stack, live: true });
    await doubleClick(1);
    expect(editor()).toBeNull();
  });

  it('the Memories table is a grid: arrows move, a digit types a level, a range gets one level as one step', async () => {
    await show('/memories');
    await press(button('Look at memory 2'));
    const cell = (channel: number) =>
      page.querySelectorAll<HTMLElement>('lm-memories-view table.matrix td')[channel - 1];
    const fields = () => [...(page.querySelector('lm-cell-editor')?.querySelectorAll<HTMLInputElement>('input') ?? [])];
    const key = async (target: HTMLElement, name: string, options: KeyboardEventInit = {}) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options }));
      await fixture.whenStable();
    };
    const chosen = () =>
      [...page.querySelectorAll<HTMLElement>('lm-memories-view td.chosen')].map((each) => Number(each.dataset['channel']));
    const table = page.querySelector('lm-memories-view table.matrix')!;
    expect(table.getAttribute('role')).toBe('grid');
    expect(cell(1).getAttribute('tabindex')).toBe('0'); // one cell is the stop of Tab
    expect(cell(2).getAttribute('tabindex')).toBe('-1');

    // the arrows move the keyboard from cell to cell
    cell(1).focus();
    await key(cell(1), 'ArrowRight');
    expect(document.activeElement).toBe(cell(2));
    await key(cell(2), 'End');
    await key(document.activeElement as HTMLElement, 'Home');
    expect(document.activeElement).toBe(cell(1));
    await key(cell(1), 'ArrowRight');

    // a digit opens the fields with it; Enter keeps it, and the keyboard goes back to the cell
    await key(cell(2), '7');
    expect(fields().map((field) => field.value)).toEqual(['7', '', '']);
    fields()[0].value = '75';
    await key(fields()[0], 'Enter');
    expect(connection.last('SetMemoryChannel')).toEqual([2, 2, 75]);
    expect(document.activeElement).toBe(cell(2));

    // Shift and the arrows choose a range; a level typed goes to all of it, in one call (one step of Undo)
    await key(cell(2), 'ArrowRight', { shiftKey: true });
    await key(document.activeElement as HTMLElement, 'ArrowRight', { shiftKey: true });
    expect(chosen()).toEqual([2, 3, 4]);
    expect(cell(3).getAttribute('aria-selected')).toBe('true');
    await key(cell(4), '9');
    expect(fields().length).toBe(1); // the level alone: no channel's note changes
    expect(page.querySelector('lm-cell-editor')?.getAttribute('aria-label')).toBe('Channels 2 to 4 (U1) in memory 2');
    fields()[0].value = '50%';
    await key(fields()[0], 'Enter');
    expect(connection.last('SetMemoryChannels')).toEqual([2, [2, 3, 4], 128]);
    expect(store.memoryLooks()[2].slice(1, 4)).toEqual([128, 128, 128]);

    // Delete puts the range at zero; Escape ends the range
    await key(cell(4), 'Delete');
    expect(connection.last('SetMemoryChannels')).toEqual([2, [2, 3, 4], 0]);
    await key(cell(4), 'Escape');
    expect(chosen()).toEqual([]);

    // Backspace is the table's here, not Back of the stack; while the stack is live the table changes nothing,
    // and Backspace is Back again
    const backs = () => connection.calls.filter((call) => call.method === 'StackPrevious').length;
    await key(cell(4), 'Backspace', { code: 'Backspace' }); // the shortcuts go by the place of the key
    expect(backs()).toBe(0);
    await stackStands({ ...connection.playback.stack, live: true });
    await key(cell(4), 'Backspace', { code: 'Backspace' });
    expect(backs()).toBe(1);
    await key(cell(4), '5');
    expect(fields()).toEqual([]);
  });

  it('Enter and Enter on a range changes nothing: only a level typed, or stepped with the arrows, goes to all of it', async () => {
    await show('/memories');
    const cell = (channel: number) =>
      page.querySelectorAll<HTMLElement>('lm-memories-view table.matrix td')[channel - 1];
    const field = () => page.querySelector<HTMLInputElement>('lm-cell-editor input')!;
    const key = async (target: HTMLElement, name: string, options: KeyboardEventInit = {}) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...options }));
      await fixture.whenStable();
    };
    const sent = () => connection.calls.filter((call) => call.method === 'SetMemoryChannels').map((call) => call.args);
    // channels 4, 5 and 6 of memory 2 at 0, 200 and 0, chosen from 4 to 6: the keyboard is on channel 6, at 0
    await press(button('Look at memory 2'));
    cell(1).focus();
    for (let step = 0; step < 3; step++) await key(document.activeElement as HTMLElement, 'ArrowRight');
    for (let step = 0; step < 2; step++) await key(document.activeElement as HTMLElement, 'ArrowRight', { shiftKey: true });
    const look = [...store.memoryLooks()[2]];
    expect(look.slice(3, 6)).toEqual([0, 200, 0]);

    // opened with Enter or F2 and left as it is: by Enter, by a press elsewhere
    await key(cell(6), 'Enter');
    expect(field().value).toBe('0');
    await key(field(), 'Enter');
    await key(cell(6), 'F2');
    field().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await fixture.whenStable();
    expect(page.querySelector('lm-cell-editor')).toBeNull();
    expect(sent()).toEqual([]);
    expect(store.memoryLooks()[2]).toEqual(look);

    // the same level typed over it goes to all of them
    await key(cell(6), 'Enter');
    field().value = '0';
    field().dispatchEvent(new Event('input', { bubbles: true }));
    await key(field(), 'Enter');
    expect(sent()).toEqual([[2, [4, 5, 6], 0]]);

    // so does one stepped up with an arrow, and a digit typed on the cell alone
    await key(cell(6), 'Enter');
    await key(field(), 'ArrowUp');
    await key(field(), 'Enter');
    await key(cell(6), '9');
    await key(field(), 'Enter');
    expect(sent().slice(1)).toEqual([[2, [4, 5, 6], 1], [2, [4, 5, 6], 9]]);
  });

  it('Copy and Del of the Memories view keep to looks, and those of the Sequences view to sequences', async () => {
    const record = (view: string) =>
      [...page.querySelectorAll(`${view} lm-record-section button`)].map((item) =>
        item.getAttribute('aria-label'),
      );

    // memory 2 holds a look, memory 3 a sequence
    await show('/memories');
    expect(record('lm-memories-view')).toEqual(['Copy memory', 'Del: delete memory']);
    await press(button('Copy memory'));
    await press(button('Look at memory 3'));
    expect(store.notice()).toBe(
      'Memory 3 holds a sequence: here Copy copies looks. Sequences are on the Sequences view.',
    );
    await press(button('Look at memory 2'));
    await press(button('Look at memory 3'));
    expect(store.notice()).toBe(
      'Memory 3 holds a sequence: a look is copied onto a look or an empty memory.',
    );
    await press(button('Look at memory 6'));
    expect(connection.last('CopyMemory')).toEqual([2, 6]);
    expect(store.inspectedMemory()).toBe(6); // the copy is looked at

    await press(button('Del: delete memory'));
    await press(button('Look at memory 3'));
    expect(store.notice()).toBe(
      'Memory 3 holds a sequence: here Del deletes looks. Sequences are on the Sequences view.',
    );
    await press(button('Look at memory 6'));
    expect(connection.last('DeleteMemory')).toEqual([6]);

    // without Copy or Del a key only chooses the memory to look at
    await press(button('Look at memory 2'));
    expect(store.inspectedMemory()).toBe(2);

    // the Sequences view: Copy and Del take the keys under the faders, as on the main view
    await show('/sequences');
    expect(record('lm-sequences-view')).toEqual(['Copy sequence', 'Del: delete sequence']);
    await press(button('Copy sequence'));
    await press(button('Memory 2 key'));
    expect(store.notice()).toBe(
      'Memory 2 holds a look: here Copy copies sequences. Looks are on the Memories view.',
    );
    await press(button('Memory 3 key'));
    await press(button('Memory 2 key'));
    expect(store.notice()).toBe(
      'Memory 2 holds a look: a sequence is copied onto a sequence or an empty memory.',
    );
    await press(button('Memory 8 key'));
    expect(connection.last('CopyMemory')).toEqual([3, 8]);
    expect(store.inspectedMemory()).toBe(8);

    await press(button('Del: delete sequence'));
    await press(button('Memory 2 key'));
    expect(store.notice()).toBe(
      'Memory 2 holds a look: here Del deletes sequences. Looks are on the Memories view.',
    );
    await press(button('Memory 8 key'));
    expect(connection.last('DeleteMemory')).toEqual([8]);
  });

  it('RECORD stands under the page keys of the Memories view, and beside the faders on the Sequences view', async () => {
    await show('/memories');
    expect(
      page.querySelector('lm-memories-view .side > nav.rail + lm-record-section'),
    ).toBeTruthy();
    await show('/sequences');
    expect(page.querySelector('lm-sequences-view .top > lm-memory-section + lm-record-section')).toBeTruthy();
  });
});
