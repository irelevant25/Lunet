import { Component, ElementRef, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { DialogDismiss } from '../../shared/dialog-dismiss';

/**
 * Go to cue (the review's V9): a small window that takes the number of a cue from the keyboard and goes straight to it,
 * as ▶ of its row does (while the stack is off, it goes live there). It opens with its shortcut on any view, or with Go
 * to… on the Stack view (DeskStore.goToCueAsked).
 */
@Component({
  imports: [DialogDismiss],
  selector: 'lm-go-to-cue',
  styleUrl: './go-to-cue.css',
  templateUrl: './go-to-cue.html',
})
export class GoToCue {
  protected readonly store = inject(DeskStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  /** Why the number goes nowhere; empty while it is fine. */
  protected readonly problem = signal('');

  constructor() {
    effect(() => {
      if (this.store.goToCueAsked() === 0) return;
      untracked(() => this.open());
    });
  }

  private open(): void {
    const dialog = this.dialog().nativeElement;
    if (dialog.open) return;
    this.problem.set('');
    this.field().nativeElement.value = '';
    dialog.showModal();
    this.field().nativeElement.focus();
  }

  protected go(event: Event): void {
    event.preventDefault();
    const typed = this.field().nativeElement.value.trim().replace(',', '.');
    const step = this.store.stack().steps.find((item) => sameCue(item.cue, typed));
    if (!step) {
      this.problem.set(typed ? `There is no cue ${typed}.` : 'Type the number of a cue.');
      return;
    }
    if (step.disabled) {
      this.problem.set(`Cue ${step.cue} is skipped (Disabled): it cannot be gone to.`);
      return;
    }
    this.close();
    this.store.goToCue(step.id);
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }
}

// "5" is cue 5.0, "5.10" is 5.1: the numbers as the desk keeps them.
function sameCue(cue: string, typed: string): boolean {
  const number = Number(typed);
  return typed !== '' && Number.isFinite(number) && Number(cue) === number;
}
