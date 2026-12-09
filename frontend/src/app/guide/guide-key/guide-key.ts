import { Component, inject } from '@angular/core';
import { DeskSettings } from '../../desk/desk-settings';
import { GuideDialog } from '../guide-dialog/guide-dialog';
import { guideLabel } from '../guides';
import { GuideWindow } from '../guide-window';

/**
 * The ? key in the bottom right corner of the page: it opens the guide of the view that is shown (on Settings, of
 * the tab shown), a picture of it with numbers and what each number is for. A view without a guide has no key, and
 * Settings can hide it; its shortcut (H at first) opens the guide all the same, see GuideWindow.
 */
@Component({
  imports: [GuideDialog],
  selector: 'lm-guide-key',
  styleUrl: './guide-key.css',
  templateUrl: './guide-key.html',
})
export class GuideKey {
  protected readonly guideWindow = inject(GuideWindow);
  protected readonly settings = inject(DeskSettings);
  protected readonly labelOf = guideLabel;
}
