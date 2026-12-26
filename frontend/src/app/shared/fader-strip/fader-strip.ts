import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { LampLevel } from '../../desk/lamps';
import { MEMORY_NAME_LENGTH, NOTE_LINE_LENGTH, inTwoLines, joinNote, noteInOneLine, splitNote } from '../../desk/notes';
import { CycleBar, CycleOf } from '../cycle-bar';
import { Fader } from '../fader/fader';
import { LampButton, LampTone } from '../lamp-button/lamp-button';
import { RoleBadge } from '../role-badge/role-badge';
import type { ChannelRole } from '../../patch/channel-roles';
import type { ChannelMark } from '../../patch/patch';

/** A key that is used in no step. One shared list, so that the keys have nothing to redraw. */
const NO_STEPS: readonly number[] = [];

/** What a screen reader calls a fader of each kind, before its number. */
const KIND_NAMES = { channel: 'Channel', memory: 'Memory', effect: 'Effect', sound: 'Sound' } as const;

/**
 * One fader with its level number above it, its numbered key below it, and a note under the key.
 * The fader of an effect has the effect's name there instead, in two lines, as lettering.
 */
@Component({
  host: {
    '[class.up]': 'value() > 0',
    '[class.banded]': "kind() === 'channel'",
    '[class.badged]': 'badged()',
    '[style.--strip-lamp]': "'var(--key-' + faderTone() + ')'",
  },
  imports: [CycleBar, Fader, LampButton, RoleBadge],
  selector: 'lm-fader-strip',
  styleUrl: './fader-strip.css',
  templateUrl: './fader-strip.html',
})
export class FaderStrip {
  readonly kind = input.required<'channel' | 'memory' | 'effect' | 'sound'>();
  /** The channel, memory, effect or sound number: the key's name for the shortcuts ("channel.625"), and what it prints unless `caption` says otherwise. */
  readonly number = input.required<number>();
  /**
   * For a channel: the light of the patch that covers it, which a band in the light's color over
   * the fader shows, from the light's first channel to its last; null for a free channel.
   */
  readonly mark = input<ChannelMark | null>(null);
  /**
   * For a channel on the Patch view: a row over the level for the marker of what the channel does, on every
   * strip, so that the faders stand level; `role` is that marker, null for a channel of no light.
   */
  readonly badged = input(false);
  readonly role = input<ChannelRole | null>(null);
  /** The marker was pressed: the Patch view opens the channel's choices next to it (the marker's button, to stand by). */
  readonly markPress = output<HTMLElement>();
  /** What a screen reader says for the level, when it says more than the number: "32, Open"; null for the number. */
  readonly valueText = input<string | null>(null);
  /** What the key prints in place of the number: a channel's number in its universe, 113 for channel 625. */
  readonly caption = input<number | null>(null);
  /** For a fader that stands for several channels (the colors of a cell, on the Patch view): the last, after the caption. */
  readonly captionLast = input<number | null>(null);
  /**
   * False for a fader that is no one channel's (the colors of a cell, on the Patch view): then no shortcut and no MIDI
   * control find it by the channel's name.
   */
  readonly learnable = input(true);
  /** What screen readers and the note's field call the fader in place of "Channel 625": "Channel 113 (U2)". */
  readonly called = input<string | null>(null);
  /**
   * The level a channel is parked at (Settings, General): it goes out at that level whatever its fader does, and its
   * level above the fader says so, in yellow; null for a channel that is not parked.
   */
  readonly parked = input<number | null>(null);
  /** The level the fader shows, 0 to 255. */
  readonly value = input(0);
  /** The level the owner asks for by moving the fader. */
  readonly valueChange = output<number>();
  /**
   * The fader's own level, where a memory holds the channel higher than that. The part
   * between the two is drawn in the color of the memories.
   */
  readonly ownLevel = input<number | null>(null);
  /** An effect: its playback, for the bar along its key that shows where it is in its cycle while it runs. */
  readonly cycle = input<CycleOf | null>(null);
  /** A sound: how far it has come while it plays, 0 to 1, for the bar along its key; null while it does not play. */
  readonly played = input<number | null>(null);
  readonly lampLevel = input<LampLevel>(1);
  readonly blink = input(false);
  /** True for a memory that holds a sequence: its key is red running into yellow. */
  readonly sequence = input(false);
  protected readonly faderTone = computed<LampTone>(() => this.kind());
  protected readonly keyTone = computed<LampTone>(() => (this.sequence() ? 'sequence' : this.faderTone()));
  /**
   * An effect or a sound has its name under its key, as lettering; channels and memories a note to type, but a memory
   * on the Sequences view its name as lettering too, which chooses it (see choosable).
   */
  protected readonly named = computed(
    () => this.kind() === 'effect' || this.kind() === 'sound' || (this.kind() === 'memory' && this.choosable()),
  );
  /**
   * The key under the fader was pressed. What that does is the section's business: the fader to
   * full and back to zero, or what the lit record key wants.
   */
  readonly keyPress = output<void>();
  /**
   * The key goes down (true) and up again (false), by a pointer or by Space or Enter while it
   * has the focus: while a solo is lit the fader is at full (SOLO UP) or at zero (SOLO DOWN) while it is held.
   */
  readonly keyHold = output<boolean>();
  /**
   * While a sequence is recorded: the numbers of its steps that use this channel or memory.
   * They stand in yellow in the corner of the key. Nothing given means none.
   */
  readonly steps = input(NO_STEPS, {
    transform: (steps: readonly number[] | undefined) => steps ?? NO_STEPS,
  });
  /** A short text of the owner's, for example which light this is. Empty: nothing is shown. */
  readonly note = model('');
  /**
   * What the stage plan says this channel is, as a note of two lines ("Spot 1", "Pan"): shown
   * dimmed in a line of the note the owner left empty.
   */
  readonly fixture = input('');
  protected readonly fixtureLines = computed(() => splitNote(this.fixture()));
  /** The note, or else what the plan says, for the pointer. */
  protected readonly noteTitle = computed(() => {
    const [first, second] = this.lines()[0] || this.lines()[1] ? this.lines() : this.fixtureLines();
    return second ? `${first} ${second}` : first || null;
  });
  /** True while the note cannot be changed: the stack is live. */
  readonly locked = input(false);

  protected readonly name = computed(() => this.called() ?? `${KIND_NAMES[this.kind()]} ${this.number()}`);

  /** An effect's, a sound's or a memory's name in two lines, as it stands under its key. */
  protected readonly nameLines = computed(() =>
    inTwoLines(this.kind() === 'memory' ? this.memoryName() : this.note()),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** A memory's name: one line (a note of two lines from before 2026-12-16 joined with a space). */
  protected readonly memoryName = computed(() => noteInOneLine(this.note()));
  protected readonly nameLength = MEMORY_NAME_LENGTH;
  /** True while a memory's name is a field to type in. */
  protected readonly naming = signal(false);
  /** What a screen reader calls a memory's name: its words first, as they stand under the key. */
  protected readonly nameSaid = computed(() => {
    const words = this.memoryName();
    return words ? `${words}: name of ${this.name()}` : `Name of ${this.name()}`;
  });

  /** A press on a memory's name: a field to type it in, what it says chosen. Not while the stack is live. */
  protected startName(): void {
    if (this.locked() || this.naming()) return;
    this.naming.set(true);
    afterNextRender(
      () => {
        const field = this.host.querySelector<HTMLInputElement>('input.name-field');
        field?.focus();
        field?.select();
      },
      { injector: this.injector },
    );
  }

  /**
   * Enter, or leaving the field, keeps what was typed; Escape the name as it was. The name shows again, and after a
   * key it has the focus back.
   */
  protected endName(keep: boolean, event: Event): void {
    if (!this.naming()) return;
    const typed = (event.target as HTMLInputElement).value.trim().replace(/\s+/g, ' ');
    this.naming.set(false);
    if (keep && !this.locked() && typed !== this.memoryName()) this.note.set(typed);
    if (event.type === 'keydown') {
      event.preventDefault();
      afterNextRender(() => this.host.querySelector<HTMLButtonElement>('button.name-show')?.focus(), {
        injector: this.injector,
      });
    }
  }
  /** What a screen reader calls the chooser: "Edit Effect 3, Fire"; a memory "Work on memory 3, Chase", as its key was called. */
  protected readonly chooserName = computed(() => {
    const said = this.kind() === 'memory' ? noteInOneLine(this.note()) : this.note();
    const start = this.kind() === 'memory' ? `Work on memory ${this.number()}` : `Edit ${this.name()}`;
    return said ? `${start}, ${said}` : start;
  });
  /**
   * An effect on the Effects view, a sound on the Sounds view, a memory on the Sequences view: its name is a button
   * that chooses it for the editor.
   */
  readonly choosable = input(false);
  /** The effect or sound the editor works on. */
  readonly chosen = input(false);
  readonly choose = output<void>();

  /** True where Ctrl (⌘ on a Mac) and a click on the key choose its fader, to move with the others chosen: Main's channels. */
  readonly pickable = input(false);
  /** True for a fader chosen so: its key is framed, and moving it moves the others chosen. */
  readonly picked = input(false);
  /** Ctrl and a click on the key (false), or Shift and a click (true: the run from the one chosen last). */
  readonly keyPick = output<boolean>();

  /** What a screen reader calls the key: "Channel 5 key", and the steps it is used in. */
  protected readonly keyName = computed(() => {
    const steps = this.steps();
    const picked = this.picked() ? ', chosen' : '';
    if (steps.length === 0) return `${this.name()} key${picked}`;
    return `${this.name()} key${picked}, in ${steps.length === 1 ? 'step' : 'steps'} ${steps.join(', ')}`;
  });

  /** A click on the key presses it; with Ctrl or Shift, where faders are chosen, it chooses its fader instead. */
  protected onKeyClick(event: MouseEvent): void {
    if (this.picks(event)) this.keyPick.emit(event.shiftKey);
    else this.keyPress.emit();
  }

  private picks(event: MouseEvent): boolean {
    return this.pickable() && (event.ctrlKey || event.metaKey || event.shiftKey);
  }

  // The main button of a mouse, or a finger or a pen. The key keeps the pointer until it is
  // let go, so that a solo hold ends also when the pointer has left the key by then.
  protected onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.picks(event)) return;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    this.keyHold.emit(true);
  }

  protected onMark(event: MouseEvent): void {
    this.markPress.emit(event.currentTarget as HTMLElement);
  }

  /** The key of the keyboard that holds this one, Space or Enter; null while none does. */
  private heldBy: string | null = null;

  protected onKey(event: KeyboardEvent, down: boolean): void {
    if (down) {
      // a press that a shortcut took is not this key's: the space bar is GO also while the key clicked last has the focus
      if ((event.key !== ' ' && event.key !== 'Enter') || event.repeat || event.defaultPrevented) return;
      this.heldBy = event.key;
    } else {
      if (event.key !== this.heldBy) return; // nor is its end
      this.heldBy = null;
    }
    this.keyHold.emit(down);
  }

  /** The note's two lines, each in a field of its own. */
  protected readonly lines = computed(() => splitNote(this.note()));
  protected readonly lineLength = NOTE_LINE_LENGTH;

  /** The browser reports a changed line when the field is left or Enter is pressed. */
  protected onLineChange(line: 0 | 1, event: Event): void {
    const field = event.target as HTMLInputElement;
    const lines: [string, string] = [...this.lines()]; // a copy: the other line stays as it is
    lines[line] = field.value.trim();
    field.value = lines[line];
    this.note.set(joinNote(lines[0], lines[1]));
  }

  /** Enter finishes typing: leaving the field stores the note. */
  protected finishNote(event: Event): void {
    (event.target as HTMLInputElement).blur();
  }

  /** Escape puts the old text back. */
  protected cancelNote(line: 0 | 1, event: Event): void {
    const field = event.target as HTMLInputElement;
    field.value = this.lines()[line];
    field.blur();
  }
}
