import { Service, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, UrlTree } from '@angular/router';
import { filter, map } from 'rxjs';
import { tabOf } from '../settings/settings-tabs';
import { Guide, guideOf } from './guides';

/**
 * The window of the guides: whether it is open, and the guide it shows, that of the view shown (on Settings, that of
 * the tab shown). The ? key in the corner opens it, and so does the shortcut of that key (H at first), also when
 * Settings hides the key; the shortcut again, the ✕, Esc and a press beside the window close it.
 */
@Service()
export class GuideWindow {
  private readonly router = inject(Router);

  /** The address shown, as the router has it ("/settings#lan"). */
  private readonly address = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.parseUrl(this.router.url)),
    ),
    { initialValue: this.router.parseUrl(this.router.url) },
  );

  /** The guide of the view shown, or of the tab shown on Settings; undefined on a page without one (the cue sheet). */
  readonly guide = computed(() => guideAt(this.address()));

  /** True while the window is open. */
  readonly open = signal(false);

  /** Opens the window, on the guide of the view shown; a page without a guide has none to open. */
  show(): void {
    if (this.guide()) this.open.set(true);
  }

  close(): void {
    this.open.set(false);
  }

  /** Opens the window, or closes it when it is open: what the shortcut of the ? key does. */
  toggle(): void {
    if (this.open()) this.close();
    else this.show();
  }
}

/** The guide of an address: /sequences that of Sequences, /settings#lan that of the LAN tab, /settings that of General. */
function guideAt(address: UrlTree): Guide | undefined {
  const path = address.root.children['primary']?.segments[0]?.path ?? '';
  return path === 'settings' ? guideOf(path, tabOf(address.fragment)) : guideOf(path);
}
