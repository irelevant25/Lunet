import { Component, computed, inject, input } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { stripNumbers } from '../../desk/desk-types';
import { heldMemory, itemWaits, memoryBlinks } from '../../desk/function-mode';
import { LampLevel, memoryLamp, memoryPageLamp } from '../../desk/lamps';
import { DragScroll } from '../../shared/drag-scroll';
import { PressedInSight } from '../../shared/pressed-in-sight';
import { MeasuredWidth } from '../../shared/measured-width';
import { FaderStrip } from '../../shared/fader-strip/fader-strip';
import { LampButton } from '../../shared/lamp-button/lamp-button';

/**
 * The memories: one row of faders at first (or 2 or 4, as Settings says), and the keys that choose which
 * memories the rows show. Like the channels, the page keys stand in one column that scrolls when
 * needed, and the rows scroll sideways only when Settings makes them wider than the window (on
 * their own, not with the channels). The key under a fader puts it to full and back to zero, or does what the lit
 * record key wants.
 *
 * At the top of the Sequences view (choosing), as the effects stand on the Effects view: one row as long as the
 * window has room for (what Settings says about Main does not count), and the name under a key chooses the memory
 * the view works on, as the key of an empty memory does.
 */
@Component({
  imports: [DragScroll, FaderStrip, LampButton, PressedInSight, MeasuredWidth],
  selector: 'lm-memory-section',
  styleUrl: './memory-section.css',
  templateUrl: './memory-section.html',
})
export class MemorySection {
  protected readonly store = inject(DeskStore);

  /** True on the Sequences view: the names choose the memory to work on. */
  readonly choosing = input(false);

  private readonly perPage = computed(() =>
    this.choosing() ? this.store.viewMemoriesPerPage() : this.store.memoriesPerPage(),
  );
  private readonly perRow = computed(() =>
    this.choosing() ? this.store.viewMemoriesPerPage() : this.store.stripsPerRow(),
  );
  /** The first memory of the page that is shown. */
  protected readonly first = computed(() =>
    this.choosing() ? this.store.viewFirstMemory() : this.store.firstMemory(),
  );

  /** The memory numbers of the rows on the page that is shown. */
  protected readonly rows = computed(() => {
    const first = this.first();
    const perRow = this.perRow();
    const count = this.perPage() / perRow;
    const shown = this.store.shownMemories();
    return Array.from({ length: count }, (_, row) =>
      stripNumbers(first + row * perRow, perRow).filter((number) => number <= shown),
    );
  });

  /** The page keys: full for the page that is shown, half for a page that holds or plays something. */
  protected readonly pages = computed(() => {
    const levels = this.store.memoryLevels();
    const stored = this.store.memoryStored();
    const perPage = this.perPage();
    const shown = this.first();
    const count = this.store.shownMemories();
    return Array.from({ length: Math.ceil(count / perPage) }, (_, page) => {
      const first = page * perPage + 1;
      return {
        first,
        last: Math.min(count, first + perPage - 1),
        shown: first === shown,
        lamp: memoryPageLamp(levels, stored, first, perPage, first === shown),
      };
    });
  });

  protected lamp(memory: number): LampLevel {
    // The memory being edited, copied from or recorded into stays fully lit, so it is clear which one it is.
    if (heldMemory(this.store.mode()) === memory) return 3;
    return memoryLamp(this.store.memoryLevels()[memory - 1], this.store.memoryStored()[memory - 1]);
  }

  /** While a record key waits for it; on the Sequences view only Copy and Del of its own record section count. */
  protected blinks(memory: number): boolean {
    const mode = this.store.mode();
    const blinks = memoryBlinks(mode, memory, this.store.memoryContent(memory));
    return this.choosing() ? itemWaits(mode) && blinks : blinks;
  }

  /**
   * The key under a fader. On the Sequences view Copy and Del work on it first (a copy made there is chosen), the
   * key of an empty memory chooses it, and any other runs its memory, as on Main.
   */
  protected press(memory: number): void {
    if (!this.choosing()) {
      this.store.pressMemory(memory);
      return;
    }
    const mode = this.store.mode();
    const copying = mode.kind === 'copy-target' && !mode.of && mode.from !== memory;
    if (this.store.pressViewMemory(memory)) {
      if (copying && this.store.mode().kind === 'idle') this.store.inspectedMemory.set(memory);
      return;
    }
    if (this.store.memoryContent(memory) === 'nothing') this.store.inspectedMemory.set(memory);
    else this.store.pressMemory(memory);
  }

  /**
   * True for a memory that holds a sequence, and for the one a sequence is being recorded
   * into, which holds none until its first step: its key runs from red to yellow at once.
   */
  protected isSequence(memory: number): boolean {
    const mode = this.store.mode();
    return this.store.memorySequence()[memory - 1] || (mode.kind === 'recording' && mode.memory === memory);
  }

  /** The steps of the sequence being recorded that use this memory. */
  protected steps(memory: number): readonly number[] | undefined {
    return this.store.recordedSteps()?.memories.get(memory);
  }
}
