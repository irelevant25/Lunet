import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { LampButton } from '../../shared/lamp-button/lamp-button';

let next = 0;

/**
 * In the console's Edit, under the settings of what is chosen: another page, and Move (the controls go there, at their
 * places where those have room, else at the first place with room for all of them) or Copy (copies go there, the
 * controls stay). The view does it (`sent`); a console of one page has nothing to send to.
 */
@Component({
  imports: [LampButton],
  selector: 'lm-to-page',
  styleUrl: './to-page.css',
  templateUrl: './to-page.html',
})
export class ToPage {
  /** The names of the console's pages, in their order. */
  readonly pages = input.required<readonly string[]>();
  /** The page shown, from 0: not one to send to. */
  readonly index = input.required<number>();
  /** Move or Copy to the page chosen, from 0. */
  readonly sent = output<{ readonly page: number; readonly copy: boolean }>();

  protected readonly id = `to-page-${++next}`;
  protected readonly others = computed(() =>
    this.pages()
      .map((name, page) => ({ name, page }))
      .filter((item) => item.page !== this.index()),
  );
  /** The page chosen: the first other one, until another is chosen. */
  protected readonly target = linkedSignal(() => this.others()[0]?.page ?? -1);

  protected onPage(event: Event): void {
    this.target.set(Number((event.target as HTMLSelectElement).value));
  }

  protected send(copy: boolean): void {
    if (this.target() >= 0) this.sent.emit({ page: this.target(), copy });
  }
}
