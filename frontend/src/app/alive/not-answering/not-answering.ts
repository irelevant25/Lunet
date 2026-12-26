import { Component, ElementRef, afterRenderEffect, computed, inject, viewChild } from '@angular/core';
import { DeskAlive } from '../../desk/desk-alive';
import { DeskStore } from '../../desk/desk-store';
import { LampButton } from '../../shared/lamp-button/lamp-button';

/**
 * The window of a desk program that does not respond: the page is connected, but the desk program has
 * not answered for three seconds. On the PC the guard beside it counts down seven seconds and then
 * restarts it; Keep waiting gives it ten seconds more each time, Restart now restarts it at once. Another
 * device, and a desk program without a guard (run.cmd), only wait: another device says that it does not reach
 * the desk, as its Wi-Fi may be all that is wrong, and nothing of a restart, which would stop the show. It takes
 * the focus as it opens (the rest of the page is inert meanwhile) and gives it back as it closes.
 */
@Component({
  imports: [LampButton],
  selector: 'lm-not-answering',
  styleUrl: './not-answering.css',
  templateUrl: './not-answering.html',
})
export class NotAnswering {
  protected readonly alive = inject(DeskAlive);
  private readonly store = inject(DeskStore);
  /** True on another device than the PC. */
  protected readonly elsewhere = computed(() => this.store.lan()?.local === false);
  private readonly window = viewChild<ElementRef<HTMLElement>>('window');
  // What had the focus before the window opened: it gets it back.
  private focusedBefore: HTMLElement | null = null;

  constructor() {
    afterRenderEffect(() => {
      const shown = this.window()?.nativeElement;
      if (shown) {
        if (shown.contains(document.activeElement)) return;
        const before = document.activeElement;
        this.focusedBefore = before instanceof HTMLElement && before !== document.body ? before : null;
        shown.focus();
      } else if (this.focusedBefore) {
        // only while the focus went with the window, never away from where it was put meanwhile
        const lost = !document.activeElement || document.activeElement === document.body;
        if (lost && this.focusedBefore.isConnected) this.focusedBefore.focus();
        this.focusedBefore = null;
      }
    });
  }

  protected keepWaiting(): void {
    void this.alive.keepWaiting();
  }

  protected restartNow(): void {
    void this.alive.restartNow();
  }
}
