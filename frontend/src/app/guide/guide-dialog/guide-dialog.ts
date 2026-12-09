import { NgOptimizedImage } from '@angular/common';
import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { DialogDismiss } from '../../shared/dialog-dismiss';
import { TOP_BAR_GUIDE, guidePicture, guidePictureSize, guideTitle } from '../guides';
import { GuideWindow } from '../guide-window';

/**
 * The window of the guides (GuideWindow): the guide of the view shown, its picture with numbers and arrows on what it
 * has, and beside it what each number is for, under a sentence about the view. A tab beside the view's shows the
 * guide of the top bar, which every view has. On a phone the list stands under the picture. The shortcut that opens
 * it closes it too: the window names it for the keyboard (data-closing-action, see keyboard.ts).
 */
@Component({
  imports: [DialogDismiss, NgOptimizedImage],
  selector: 'lm-guide-dialog',
  styleUrl: './guide-dialog.css',
  templateUrl: './guide-dialog.html',
})
export class GuideDialog {
  protected readonly guideWindow = inject(GuideWindow);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** The view's guide and the top bar's: the tabs of the window. */
  protected readonly tabs = computed(() => {
    const guide = this.guideWindow.guide();
    return guide ? [guide, TOP_BAR_GUIDE] : [];
  });
  /** The tab shown: the view's guide, each time the window opens (and if the view changes). */
  protected readonly tab = linkedSignal({
    source: () => [this.guideWindow.open(), this.guideWindow.guide()] as const,
    computation: () => 0,
  });
  /** The guide that is shown, as a list of one: another guide is drawn anew, with a picture of its own. */
  protected readonly shown = computed(() => {
    const guide = this.tabs()[this.tab()];
    return guide ? [guide] : [];
  });
  protected readonly titleOf = guideTitle;
  protected readonly pictureOf = guidePicture;
  protected readonly sizeOf = guidePictureSize;

  constructor() {
    // the window as GuideWindow has it: open while it says so and the view has a guide
    effect(() => {
      const dialog = this.dialog().nativeElement;
      const open = this.guideWindow.open() && this.tabs().length > 0;
      if (open && !dialog.open) dialog.showModal();
      else if (!open && dialog.open) dialog.close();
    });
  }
}
