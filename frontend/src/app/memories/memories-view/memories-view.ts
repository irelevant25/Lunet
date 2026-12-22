import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { ChannelMark } from '../../patch/patch';
import { CellEdit, CellEditor } from '../cell-editor/cell-editor';
import { DeskStore } from '../../desk/desk-store';
import { STRIPS_PER_LINE_PHONE, UNIVERSE_SIZE, stripNumbers } from '../../desk/desk-types';
import { heldMemory, itemWaits, memoryBlinks } from '../../desk/function-mode';
import { LampLevel } from '../../desk/lamps';
import { storedMemoryPages } from '../memory-pages';
import { splitNote } from '../../desk/notes';
import { DragScroll } from '../../shared/drag-scroll';
import { PressedInSight } from '../../shared/pressed-in-sight';
import { channelLabel, channelNumber, universeStart } from '../../desk/universes';
import { pageZoom } from '../../shared/zoom';
import { LampButton, LampTone } from '../../shared/lamp-button/lamp-button';
import { NoteLines } from '../../notes/note-lines/note-lines';
import { RecordSection } from '../../shared/record-section/record-section';

/** One cell of the table: a channel, the level the memory holds for it, and the channel's note. */
interface Cell {
  channel: number;
  /** The number in the corner: the channel's number in its universe, 1 to 512. */
  number: number;
  level: number;
  /** The lines of the channel's note, one under the other; null without a note. */
  note: string | null;
  /** What a screen reader says: "Channel 5 (U1) (Front left): 255". */
  name: string;
  /** The light of the patch that covers it, in its color; null for a free channel. */
  mark: ChannelMark | null;
}

/** A cell that is being changed: which, what it held, and where its fields lie over the table. */
interface Editing {
  readonly memory: number;
  readonly channel: number;
  /** The channels the level goes to: the one of the cell, or every channel of a range chosen. */
  readonly channels: readonly number[];
  readonly channelName: string;
  /** A digit typed on the cell, which opened the fields: the level starts with it. */
  readonly typed: string | null;
  readonly level: number;
  readonly note: string;
  /** What the stage plan says the channel is, shown dimmed where the note is empty. */
  readonly fixture: string;
  /** True for a memory that holds a sequence: only the note can be changed. */
  readonly sequence: boolean;
  readonly start: 'level' | 'note';
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The fields over a cell are at least this wide, for three digits and a few letters of a note. */
const EDITOR_MIN_WIDTH = 64;

/**
 * The Memories view: what one memory holds, as a table of all 512 channels of a universe (in a
 * project of several, a U key for each chooses which). A memory key chooses the memory to look
 * at; under each key stands the note of its memory.
 *
 * A double click changes what it shows: on the note under a memory key, that note; on a cell,
 * the level the memory gives the channel, or (under the level) the channel's note. Not while the
 * stack is live, which locks everything that is stored.
 *
 * The table is a grid as in a spreadsheet: one cell has the keyboard (the arrows, Home and End move
 * it), a digit typed or Enter opens its fields, Delete puts it at zero. A drag, Shift and a click or
 * Shift and the arrows choose a range of channels, in their order: a level typed then goes to all of
 * them, as one step of Undo, and Ctrl + C copies their levels as text.
 */
@Component({
  imports: [CellEditor, DragScroll, LampButton, NoteLines, PressedInSight, RecordSection],
  // with nothing selected the browser sends its copy to the body, not to the cell that has the focus
  host: { '(document:copy)': 'onTableCopy($event)' },
  selector: 'lm-memories-view',
  styleUrl: './memories-view.css',
  templateUrl: './memories-view.html',
})
export class MemoriesView {
  protected readonly store = inject(DeskStore);
  private readonly tableBox = viewChild.required<ElementRef<HTMLElement>>('tableBox');

  /** The cell whose fields lie over the table; null while none is changed. */
  protected readonly editing = signal<Editing | null>(null);

  /** The cell that has the keyboard (its number in the universe shown, 1 to 512), and where the range chosen began. */
  protected readonly cursor = signal(1);
  private readonly anchor = signal(1);
  /** The first and last channel of the range chosen (in the universe shown); one channel: the cursor alone. */
  private readonly range = computed(() => [Math.min(this.anchor(), this.cursor()), Math.max(this.anchor(), this.cursor())] as const);
  /** True while the range holds more than one channel: its cells are tinted. */
  protected readonly ranged = computed(() => this.range()[0] !== this.range()[1]);
  /** True while a drag of the mouse chooses a range. */
  private dragging = false;

  /** The universe chosen with the U keys; the last one there is when the project has fewer. */
  /** The universe the table shows: the desk's, which the U keys of Main and Patch choose too. */
  protected readonly universe = this.store.shownUniverse;

  /** The U keys, in a project of more than one universe: full for the one shown, half for one the memory gives a level. */
  protected readonly universeKeys = computed(() => {
    const universes = this.store.universes();
    if (universes < 2) return [];
    const look = this.look();
    return Array.from({ length: universes }, (_, index) => {
      const start = universeStart(index + 1) - 1;
      const used = !!look && look.slice(start, start + UNIVERSE_SIZE).some((level) => level > 0);
      return { universe: index + 1, shown: index + 1 === this.universe(), lamp: (index + 1 === this.universe() ? 3 : used ? 2 : 1) as LampLevel };
    });
  });

  protected showUniverse(universe: number): void {
    this.store.chooseUniverse(universe);
  }

  /**
   * The memory numbers on the page that is shown: as many as faders stand in a row on this window.
   * What Settings says about the main view does not count here.
   */
  protected readonly numbers = computed(() =>
    stripNumbers(this.store.viewFirstMemory(), this.store.viewMemoriesPerPage()).filter(
      (number) => number <= this.store.shownMemories(),
    ),
  );

  /** The page keys: full for the page that is shown, half for a page with a stored memory. */
  protected readonly pages = computed(() =>
    storedMemoryPages(
      this.store.memoryStored(),
      this.store.viewMemoriesPerPage(),
      this.store.viewFirstMemory(),
      this.store.shownMemories(),
    ),
  );

  /** The look of the memory that is looked at, or null when it holds none. */
  private readonly look = computed(
    () => this.store.memoryLooks()[this.store.inspectedMemory()] ?? null,
  );

  /** True when any channel has a note: then every cell of the table keeps room for one. */
  protected readonly withNotes = computed(() =>
    this.store.channelNames().some((note) => note.trim() !== ''),
  );

  /** As many cells in a row as memory keys stand in a line: 32, 16, or 8 on a phone. */
  private readonly perRow = computed(() => (this.store.phone() ? STRIPS_PER_LINE_PHONE : this.store.windowStripsPerRow()));

  /**
   * The rows of the table: the 512 channels of the universe shown, as many in a row as memory
   * keys stand in a line (32, 16, or 8 on a phone), each with the note of its channel.
   */
  protected readonly rows = computed(() => {
    const look = this.look();
    const notes = this.store.channelNames();
    const marks = this.store.channelMarks();
    const perRow = this.perRow();
    const start = universeStart(this.universe());
    const rows: Cell[][] = [];
    for (let first = start; first < start + UNIVERSE_SIZE; first += perRow) {
      rows.push(
        stripNumbers(first, perRow).map((channel) => {
          const level = look?.[channel - 1] ?? 0;
          const lines = splitNote(notes[channel - 1] ?? '')
            .map((line) => line.trim())
            .filter((line) => line !== '');
          const said = lines.length ? ` (${lines.join(' ')})` : '';
          return {
            channel,
            number: channelNumber(channel),
            level,
            note: lines.length ? lines.join('\n') : null,
            name: `Channel ${channelLabel(channel)}${said}: ${level}`,
            mark: marks[channel - 1] ?? null,
          };
        }),
      );
    }
    return rows;
  });

  /** One sentence about the memory that is looked at. */
  protected readonly summary = computed(() => {
    const memory = this.store.inspectedMemory();
    const look = this.look();
    if (!look) {
      if (!this.store.memoryLooksKnown()) {
        return 'The desk program is older than this page and cannot say what the memories hold. Start Lunet again.';
      }
      if (this.store.memorySequence()[memory - 1]) {
        return `Memory ${memory} holds a sequence, not a look. Its steps are in the Sequences view.`;
      }
      return this.store.live()
        ? `Memory ${memory} is empty.`
        : `Memory ${memory} is empty. A double click on a channel gives it a level and stores the memory.`;
    }

    const note = splitNote(this.store.memoryNotes()[memory - 1]).join(' ').trim();
    const name = note ? `Memory ${memory} (${note})` : `Memory ${memory}`;
    const up = look.filter((level) => level > 0).length;
    if (up === 0) return `${name} is stored, with every channel at zero.`;
    return `${name}: ${up} of ${look.length} channels ${up === 1 ? 'is' : 'are'} above zero.`;
  });

  /** True for a cell of the range chosen, while it holds more than one channel. */
  protected chosen(number: number): boolean {
    const [first, last] = this.range();
    return first !== last && number >= first && number <= last;
  }

  /**
   * A press on a cell gives it the keyboard; with Shift it ends a range at it, and a drag of the
   * mouse from it chooses the range it goes over. A finger scrolls the table, as ever.
   */
  protected onTableDown(event: PointerEvent): void {
    const number = cellNumber(event.target);
    if (number === null || event.button !== 0 || this.editing()) return;
    this.cursor.set(number);
    if (!event.shiftKey) this.anchor.set(number);
    this.dragging = event.pointerType === 'mouse';
  }

  protected onTableOver(event: PointerEvent): void {
    if (!this.dragging) return;
    if (event.buttons !== 1) {
      this.dragging = false;
      return;
    }
    const number = cellNumber(event.target);
    if (number !== null) this.cursor.set(number);
  }

  protected onTableUp(): void {
    if (!this.dragging) return;
    this.dragging = false;
    this.focusCursor();
  }

  /**
   * A double click on a cell lays the fields over it: the level, and the channel's note. The one
   * double-clicked gets the focus: the note when the click was under the level of a table that
   * shows notes.
   */
  protected onTableDouble(event: MouseEvent): void {
    const cell = (event.target as Element).closest<HTMLElement>('td[data-channel]');
    if (!cell || this.store.live() || this.editing()) return;
    const number = Number(cell.dataset['channel']);
    this.cursor.set(number);
    this.anchor.set(number);
    this.editAt(number, null, this.withNotes() && event.clientY > levelBottom(cell) ? 'note' : 'level');
  }

  /**
   * The keys of the grid: the arrows move the cell that has the keyboard (Home and End to the ends of
   * its row, with Ctrl to the first and the last channel), with Shift they choose a range; a digit,
   * Enter or F2 open the fields, Delete and Backspace put the range at zero, Escape ends the range,
   * Ctrl + A chooses all. The page's shortcuts leave these keys to the table (keyboard.ts).
   */
  protected onTableKey(event: KeyboardEvent): void {
    if (this.editing() || !(event.target instanceof HTMLElement) || !event.target.matches('td[data-channel]')) return;
    const at = this.cursor();
    const perRow = this.perRow();
    const rowStart = at - ((at - 1) % perRow);
    const control = event.ctrlKey || event.metaKey;
    let to: number;
    switch (event.key) {
      case 'ArrowLeft':
        to = at - 1;
        break;
      case 'ArrowRight':
        to = at + 1;
        break;
      case 'ArrowUp':
        to = at - perRow;
        break;
      case 'ArrowDown':
        to = at + perRow;
        break;
      case 'Home':
        to = control ? 1 : rowStart;
        break;
      case 'End':
        to = control ? UNIVERSE_SIZE : Math.min(UNIVERSE_SIZE, rowStart + perRow - 1);
        break;
      case 'Enter':
      case 'F2':
        event.preventDefault();
        if (!this.store.live()) this.editAt(at, null);
        return;
      case 'Delete':
      case 'Backspace':
        event.preventDefault();
        this.setRange(0);
        return;
      case 'Escape':
        if (this.ranged()) {
          event.preventDefault();
          this.anchor.set(at);
        }
        return;
      default:
        if (control && event.key.toLowerCase() === 'a') {
          event.preventDefault();
          this.anchor.set(1);
          this.cursor.set(UNIVERSE_SIZE);
          this.focusCursor();
        } else if (!control && !event.altKey && /^[0-9]$/.test(event.key)) {
          event.preventDefault();
          if (!this.store.live()) this.editAt(at, event.key);
        }
        return;
    }
    event.preventDefault();
    if (to < 1 || to > UNIVERSE_SIZE) return;
    this.cursor.set(to);
    if (!event.shiftKey) this.anchor.set(to);
    this.focusCursor();
  }

  /** Ctrl + C (or the browser's Copy) on the table: the levels of the range, a line for each row of it, as text. */
  protected onTableCopy(event: ClipboardEvent): void {
    const focused = document.activeElement;
    if (this.editing() || !event.clipboardData || !(focused instanceof HTMLElement) || !focused.matches('td[data-channel]')) return;
    if (!this.tableBox().nativeElement.contains(focused) || document.getSelection()?.isCollapsed === false) return;
    const [first, last] = this.range();
    const look = this.look();
    const start = universeStart(this.universe()) - 1;
    const perRow = this.perRow();
    const lines: string[] = [];
    for (let number = first; number <= last; ) {
      const end = Math.min(last, number - ((number - 1) % perRow) + perRow - 1);
      const levels: number[] = [];
      for (let each = number; each <= end; each++) levels.push(look?.[start + each - 1] ?? 0);
      lines.push(levels.join('\t'));
      number = end + 1;
    }
    event.clipboardData.setData('text/plain', lines.join('\n'));
    event.preventDefault();
  }

  /** The fields over the cell of this number: for the range chosen when the cell is in it, else for the cell alone. */
  private editAt(number: number, typed: string | null, start: 'level' | 'note' = 'level'): void {
    const box = this.tableBox().nativeElement;
    const cell = box.querySelector<HTMLElement>(`td[data-channel="${number}"]`);
    if (!cell || this.store.live() || this.editing()) return;

    const memory = this.store.inspectedMemory();
    const first = universeStart(this.universe()) - 1;
    const channel = first + number;
    const [from, to] = this.range();
    const channels =
      from !== to && number >= from && number <= to ? Array.from({ length: to - from + 1 }, (_, index) => first + from + index) : [channel];
    const zoom = pageZoom(); // the rectangles are in the window's pixels, the editor's place in the page's
    const frame = box.getBoundingClientRect();
    const place = cell.getBoundingClientRect();
    const width = Math.max(place.width / zoom, EDITOR_MIN_WIDTH);
    const sequence = this.store.memorySequence()[memory - 1];

    this.editing.set({
      memory,
      channel,
      channels,
      channelName:
        channels.length > 1
          ? `Channels ${channelNumber(channels[0])} to ${channelLabel(channels[channels.length - 1])}`
          : `Channel ${channelLabel(channel)}`,
      typed: sequence ? null : typed,
      level: this.look()?.[channel - 1] ?? 0,
      note: this.store.channelNotes()[channel - 1] ?? '',
      fixture: this.store.fixtureLabels()[channel - 1] ?? '',
      sequence,
      start,
      left: Math.max(0, Math.min((place.left - frame.left) / zoom + box.scrollLeft, box.clientWidth - width)),
      top: (place.top - frame.top) / zoom + box.scrollTop,
      width,
      height: place.height / zoom,
    });
  }

  /** The fields are left: what was typed goes to the desk, the level and the note each if it changed. */
  protected finishEdit(typed: CellEdit | null): void {
    const edit = this.editing();
    // Enter or Escape in the fields: the keyboard goes back to the cell (a press elsewhere keeps where it went)
    const keys = this.tableBox().nativeElement.contains(document.activeElement);
    this.editing.set(null);
    if (keys) this.focusCursor();
    if (!edit || !typed) return;
    if (edit.channels.length > 1) {
      if (!edit.sequence) this.store.setMemoryChannels(edit.memory, edit.channels, typed.level);
      return;
    }
    if (!edit.sequence && typed.level !== edit.level) this.store.setMemoryChannel(edit.memory, edit.channel, typed.level);
    if (typed.note !== edit.note) this.store.setChannelNote(edit.channel, typed.note);
  }

  /** The range chosen (or the cell that has the keyboard) at one level, as one step of Undo. */
  private setRange(level: number): void {
    const memory = this.store.inspectedMemory();
    if (this.store.live() || this.store.memorySequence()[memory - 1]) return;
    const first = universeStart(this.universe()) - 1;
    const [from, to] = this.range();
    const channels = Array.from({ length: to - from + 1 }, (_, index) => first + from + index);
    if (channels.length === 1) this.store.setMemoryChannel(memory, channels[0], level);
    else this.store.setMemoryChannels(memory, channels, level);
  }

  /** The cell that has the keyboard takes the focus, and comes into sight. */
  private focusCursor(): void {
    const cell = this.tableBox().nativeElement.querySelector<HTMLElement>(`td[data-channel="${this.cursor()}"]`);
    cell?.focus({ preventScroll: false });
  }

  /**
   * A memory key chooses the memory to look at; while Copy or Del waits for a memory, it is that
   * memory (Copy and Del of this view keep to looks). A copy that was made is looked at.
   */
  protected press(memory: number): void {
    const mode = this.store.mode();
    const copying = mode.kind === 'copy-target' && !mode.of && mode.from !== memory;
    if (!this.store.pressViewMemory(memory)) this.store.inspectedMemory.set(memory);
    else if (copying && this.store.mode().kind === 'idle') this.store.inspectedMemory.set(memory);
  }

  /** Full for the memory that is looked at and the one Copy copies, half for any other that holds something. */
  protected keyLamp(memory: number): LampLevel {
    if (memory === this.store.inspectedMemory() || memory === heldMemory(this.store.mode())) return 3;
    return this.store.memoryStored()[memory - 1] ? 2 : 1;
  }

  /** While Copy or Del waits: the keys it can take. */
  protected keyBlinks(memory: number): boolean {
    const mode = this.store.mode();
    return itemWaits(mode) && memoryBlinks(mode, memory, this.store.memoryContent(memory));
  }

  /** Red, or red running into yellow for a memory that holds a sequence. */
  protected keyTone(memory: number): LampTone {
    return this.store.memorySequence()[memory - 1] ? 'sequence' : 'memory';
  }
}

/** The number of the cell (1 to 512) that an event came from, or null outside the cells. */
function cellNumber(target: EventTarget | null): number | null {
  const cell = target instanceof Element ? target.closest<HTMLElement>('td[data-channel]') : null;
  return cell ? Number(cell.dataset['channel']) : null;
}

/**
 * Where the level of a cell ends, down the window: the level is the cell's text, the note is drawn
 * under it. A browser that cannot measure text has the whole cell for the level.
 */
function levelBottom(cell: HTMLElement): number {
  const text = document.createRange();
  text.selectNodeContents(cell);
  return typeof text.getBoundingClientRect === 'function' ? text.getBoundingClientRect().bottom + 1 : Infinity;
}
