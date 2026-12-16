import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { MEMORY_NAME_LENGTH, inTwoLines, noteInOneLine } from '../../desk/notes';

/**
 * The name of a memory under its key: one line, shown in two as under the faders of the main view. A line that is too
 * long for the key is cut off; the pointer on the name shows all of it.
 *
 * Where the owner may change it (editable), a double click turns it into a field: Enter, or a click anywhere else,
 * keeps what was typed; Escape leaves the name as it was. Not while it is locked (the stack is live).
 */
@Component({
  host: {
    '[attr.title]': 'title()',
    '[class.editable]': 'editable() && !locked()',
    '(dblclick)': 'startEditing()',
  },
  selector: 'lm-note-lines',
  styleUrl: './note-lines.css',
  templateUrl: './note-lines.html',
})
export class NoteLines {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** The name as the desk keeps it (a note of two lines from before 2026-12-16 is shown in one). */
  readonly note = input('');
  /** True where a double click may change the note. */
  readonly editable = input(false);
  /** True while the note cannot be changed: the stack is live. */
  readonly locked = input(false);
  /** What a screen reader calls the field, like "Name of memory 5". */
  readonly label = input('Name');
  /** The name as it was typed, when typing ends with something else than before. */
  readonly noteChange = output<string>();

  /** The name in one line. */
  protected readonly name = computed(() => noteInOneLine(this.note()));
  /** The name in the two lines it stands in under the key. */
  protected readonly lines = computed(() => inTwoLines(this.name()));
  protected readonly nameLength = MEMORY_NAME_LENGTH;
  /** True while the name is a field. */
  protected readonly editing = signal(false);

  /** The whole name, for the pointer, and what a double click does where it can. */
  protected readonly title = computed(() => {
    if (this.editing()) return null;
    const whole = this.name();
    if (!this.editable() || this.locked()) return whole || null;
    return whole ? `${whole} (double click to change it)` : 'Double click to give it a name';
  });

  protected startEditing(): void {
    if (!this.editable() || this.locked() || this.editing()) return;
    this.editing.set(true);
    afterNextRender(
      () => {
        const field = this.host.querySelector('input');
        field?.focus();
        field?.select();
      },
      { injector: this.injector },
    );
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.finish(false);
    }
  }

  /** Leaving the field keeps what was typed. */
  protected onFocusOut(): void {
    this.finish(true);
  }

  private finish(keep: boolean): void {
    if (!this.editing()) return;
    const typed = (this.host.querySelector('input')?.value ?? '').trim().replace(/\s+/g, ' ');
    this.editing.set(false);
    if (keep && !this.locked() && typed !== this.name()) this.noteChange.emit(typed);
  }
}
