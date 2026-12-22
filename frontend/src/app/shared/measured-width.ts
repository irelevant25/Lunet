import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/**
 * Tells an element's own style sheet, and what is in it, how wide the element is: the variable named
 * by its value (`lmMeasuredWidth="--rows-w"`) on the element, in the page's pixels. A watcher of sizes
 * sets it, which the browser calls after it laid the page out and before it shows it, and only when
 * the width changed. The rows of faders fit their strips to it (styles.css), the console its grid.
 *
 * Instead of a size container (100cqw): with one, the browser worked out the style of everything in
 * it again, several times on every frame of a fader that moves; a drag on Main went at 17 frames a
 * second. The element keeps the containment a container had (`contain: inline-size layout style`), so
 * its width never follows what is in it, and the watcher never sees a change of its own making.
 *
 * Its height too, in a second variable (`lmMeasuredHeight="--room-h"`), for an element that keeps the
 * containment of a container of both (`contain: size layout style`): the plan of the Stage view.
 */
@Directive({ selector: '[lmMeasuredWidth]' })
export class MeasuredWidth {
  readonly variable = input.required<string>({ alias: 'lmMeasuredWidth' });
  /** The variable of its height, if it has one. */
  readonly lmMeasuredHeight = input('');

  constructor() {
    if (typeof ResizeObserver === 'undefined') return; // not in a browser, for example in the tests

    // the width goes into the next frame, the newest only: set in the watcher's own call, the layout it changed was
    // watched again within the same frame (see key-columns.ts)
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        element.style.setProperty(this.variable(), `${width}px`);
        const high = this.lmMeasuredHeight();
        if (high) element.style.setProperty(high, `${height}px`);
      });
    });
    observer.observe(element);
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    });
  }
}
