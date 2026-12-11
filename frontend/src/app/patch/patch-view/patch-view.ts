import { Component, computed, inject } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { overlapping } from '../patch';
import { PatchFaders } from '../patch-faders/patch-faders';
import { PatchLibrary } from '../patch-library/patch-library';
import { PatchLight } from '../patch-light/patch-light';
import { PatchMap } from '../patch-map/patch-map';
import { PatchState } from '../patch-state';

/**
 * Patch: the lights of the rig on their channels. At the left the lights Lunet knows (generic ones,
 * and the Open Fixture Library and the lights of QLC+, carried in the program), to drag onto an
 * address of the map, or to add at the first free channels. The map shows a universe as 512 boxes,
 * 32 to a row, each light a block in its color over the channels it covers: a light never covers
 * another, nor runs past the end of its universe. Under it the light chosen, with its name, kind,
 * address and color, and the faders of the universe's channels in the colors of their lights, which
 * scroll to the light chosen. The Stage view then puts the lights of the patch on the plan.
 */
@Component({
  imports: [LampButton, PatchFaders, PatchLibrary, PatchLight, PatchMap],
  providers: [PatchState],
  selector: 'lm-patch-view',
  styleUrl: './patch-view.css',
  templateUrl: './patch-view.html',
})
export class PatchView {
  protected readonly store = inject(DeskStore);
  private readonly state = inject(PatchState);

  constructor() {
    void this.state.loadLibrary();
  }

  /** The sentence under the title: the patch in numbers, and lights that share channels. */
  protected readonly summary = computed(() => {
    if (!this.store.stageKnown())
      return 'The desk program is older than this page and keeps no patch.';
    const lights = this.store.stage().lights;
    if (lights.length === 0)
      return 'No lights yet: drag one from the list onto an address of the map, or choose one and press Add.';
    const channels = lights.reduce((count, light) => count + light.channels.length, 0);
    const parts = [
      `${lights.length === 1 ? '1 light' : `${lights.length} lights`}, on ${channels === 1 ? '1 channel' : `${channels} channels`}.`,
    ];
    const shared = overlapping(lights).size;
    if (shared > 0)
      parts.push(
        `${shared} lights share channels: they are red. Move one of them to free channels.`,
      );
    if (this.store.live()) parts.push('The stack is live, so the patch cannot be changed.');
    return parts.join(' ');
  });
}
