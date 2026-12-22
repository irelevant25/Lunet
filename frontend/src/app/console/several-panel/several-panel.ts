import { Component, input, output } from '@angular/core';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { ToPage } from '../to-page/to-page';

/**
 * The panel at the right of the Console view while several controls are chosen in Edit (Ctrl or Shift and a click):
 * how many, Move or Copy to another page, Copy here and Del for all of them. A drag of one of them, or the arrow keys,
 * move them all; ✕ chooses none.
 */
@Component({
  host: { role: 'complementary', 'aria-label': 'The controls chosen' },
  imports: [LampButton, ToPage],
  selector: 'lm-several-panel',
  styleUrl: './several-panel.css',
  templateUrl: './several-panel.html',
})
export class SeveralPanel {
  /** How many controls are chosen. */
  readonly count = input.required<number>();
  /** The names of the console's pages, and the one shown (from 0). */
  readonly pages = input.required<readonly string[]>();
  readonly index = input.required<number>();
  /** What the last try said, when there was no room. */
  readonly message = input('');
  readonly copied = output<void>();
  readonly removed = output<void>();
  readonly sent = output<{ readonly page: number; readonly copy: boolean }>();
  readonly closed = output<void>();
}
