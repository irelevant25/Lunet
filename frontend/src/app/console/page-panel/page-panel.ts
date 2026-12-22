import { Component, computed, input, output } from '@angular/core';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { CONTROL_KINDS, MAX_COLUMNS, MAX_LABEL, MAX_PAGES, MAX_ROWS, reachOf } from '../console';
import type { ConsolePage } from '../console';
import { NumberField } from '../../shared/number-field';

/**
 * The panel at the right of the Console view while it is laid out and no control is chosen: the
 * page shown (its name, its grid of squares across and down, its place among the pages, taking it away), a new page, and the kinds of
 * controls to add to the page. A control comes to the first place with room; a drag takes it where
 * it belongs.
 */
@Component({
  host: { role: 'complementary', 'aria-label': 'The page and new controls' },
  imports: [NumberField, LampButton],
  selector: 'lm-page-panel',
  styleUrl: './page-panel.css',
  templateUrl: './page-panel.html',
})
export class PagePanel {
  /** The page shown; null while the console has none. */
  readonly page = input<ConsolePage | null>(null);
  /** Its place among the pages, from 0. */
  readonly index = input(0);
  readonly pages = input(0);
  /** What the last try to add a control said, when there was no room for it. */
  readonly message = input('');
  readonly renamed = output<string>();
  /** The grid the page is to have: the view keeps it within what the page can be. */
  readonly sized = output<{ columns: number; rows: number }>();
  readonly moved = output<-1 | 1>();
  readonly removed = output<void>();
  /** Copy: the page with its controls, right after it. */
  readonly copiedPage = output<void>();
  readonly pageAdded = output<void>();
  readonly added = output<number>();
  /** From stage: a button that plays the look on stage now, kept in the first free memory. */
  readonly fromStage = output<void>();

  protected readonly kinds = CONTROL_KINDS;
  protected readonly maxLabel = MAX_LABEL;
  protected readonly maxPages = MAX_PAGES;
  protected readonly maxColumns = MAX_COLUMNS;
  protected readonly maxRows = MAX_ROWS;
  /** The squares its controls reach across and down: the page can be no smaller. */
  protected readonly reach = computed(() => {
    const page = this.page();
    return page ? reachOf(page) : { columns: 1, rows: 1 };
  });

  protected onName(event: Event): void {
    this.renamed.emit((event.target as HTMLInputElement).value.slice(0, MAX_LABEL));
  }

  /**
   * A number of squares across or down, once typed (Enter or leaving the field) or stepped. The field
   * shows the page's size again at once; the new one comes with the page when the view takes it.
   */
  protected onSize(event: Event, part: 'columns' | 'rows'): void {
    const page = this.page();
    if (!page) return;
    const field = event.target as HTMLInputElement;
    this.sized.emit({ columns: page.columns, rows: page.rows, [part]: Number(field.value) });
    field.value = String(page[part]);
  }
}
