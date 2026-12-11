import { Component, computed, inject } from '@angular/core';
import { LampLevel } from '../../desk/lamps';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { DeskStore } from '../../desk/desk-store';
import { StageLight, UNIVERSE_SIZE } from '../../desk/desk-types';
import { channelSpan, universeOf, universeStart } from '../../desk/universes';
import { channelName, typeOf } from '../../fixtures/fixtures';
import { channelRange } from '../../stage/stage-lights';
import { blockerAt, inUniverse, markColor, overlapping } from '../patch';
import { PatchState } from '../patch-state';

/** Boxes in a row of the map. */
export const MAP_COLUMNS = 32;

/** A part of a light in one row of the map: a light that runs past the end of a row goes on in the next. */
interface Segment {
  readonly key: string;
  readonly light: StageLight;
  readonly row: number;
  readonly column: number;
  readonly span: number;
  /** True for its first part, which carries its name. */
  readonly first: boolean;
  /** What each of its channels in this row does, in a word: "Pan", "R", "Dim". */
  readonly codes: readonly string[];
  readonly color: string;
  readonly shared: boolean;
  readonly label: string;
}

/** Where a light dragged over the map would come, in parts like a light's, green where it fits and red where it does not. */
interface Preview {
  readonly row: number;
  readonly column: number;
  readonly span: number;
  readonly fits: boolean;
}

/**
 * The map of the Patch view: a key for each universe of the project, and the universe shown as 512
 * boxes, 32 to a row, each light a block in its color over the channels it covers. A light of the
 * list is dragged onto an address to put it there, a light of the map to move it; where it would
 * cover another light or run past the end of the universe, it shows red and does not go. A click
 * chooses a light; the arrow keys move the chosen one by a channel (up and down by a row).
 */
@Component({
  imports: [LampButton],
  selector: 'lm-patch-map',
  styleUrl: './patch-map.css',
  templateUrl: './patch-map.html',
})
export class PatchMap {
  protected readonly state = inject(PatchState);
  protected readonly store = inject(DeskStore);
  protected readonly columns = MAP_COLUMNS;

  /**
   * The U keys, in a project of more than one universe, as on Main and Memories: full for the universe
   * shown, half for one that has lights; each says how many.
   */
  protected readonly universeKeys = computed(() => {
    const universes = this.store.universes();
    if (universes < 2) return [];
    const shown = this.state.universe();
    return Array.from({ length: universes }, (_, index) => {
      const universe = index + 1;
      const count = this.state
        .lights()
        .filter((light) => universeOf(light.address) === universe).length;
      const lights = count === 0 ? 'no lights' : count === 1 ? '1 light' : `${count} lights`;
      return {
        universe,
        shown: universe === shown,
        lamp: (universe === shown ? 3 : count > 0 ? 2 : 1) as LampLevel,
        said: `Universe ${universe}, channels ${this.universeLabel(universe)}: ${lights}`,
      };
    });
  });

  /** The 512 boxes, each with its address in the universe. */
  protected readonly boxes = Array.from({ length: UNIVERSE_SIZE }, (_, index) => ({
    address: index + 1,
    row: Math.floor(index / MAP_COLUMNS) + 1,
    column: (index % MAP_COLUMNS) + 1,
  }));

  /** The lights of the universe shown, in parts by rows. */
  protected readonly segments = computed<readonly Segment[]>(() => {
    const universe = this.state.universe();
    const plan = this.store.stage();
    const shared = overlapping(plan.lights);
    const start = universeStart(universe);
    return plan.lights
      .filter((light) => universeOf(light.address) === universe)
      .flatMap((light) => {
        const type = typeOf(plan, light);
        const codes = [...light.channels].map((_, offset) =>
          shortName(channelName(light, offset, type)),
        );
        const label = `${light.name || 'A light'}, ${light.channels.length === 1 ? 'channel' : 'channels'} ${channelRange(light)}: a click chooses it, a drag moves it`;
        return rowsOf(light.address - start + 1, light.channels.length).map((part, index) => ({
          key: `${light.id}.${index}`,
          light,
          row: part.row,
          column: part.column,
          span: part.span,
          first: index === 0,
          codes: codes.slice(part.offset, part.offset + part.span),
          color: markColor(light),
          shared: shared.has(light.id),
          label,
        }));
      });
  });

  /** Where what is dragged would come, while it is over an address. */
  protected readonly previews = computed<readonly Preview[]>(() => {
    const drag = this.state.dragging();
    const hover = this.state.hover();
    if (!drag || hover === null) return [];
    const at = drag.kind === 'light' ? hover - drag.offset : hover;
    const start = universeStart(this.state.universe());
    const address = start + at - 1;
    const fits =
      at >= 1 &&
      blockerAt(
        this.state.lights(),
        address,
        drag.size,
        this.store.channelCount(),
        drag.kind === 'light' ? drag.id : null,
      ) === null;
    const first = Math.max(1, at);
    const span = Math.min(drag.size, UNIVERSE_SIZE - first + 1);
    return rowsOf(first, span).map((part) => ({ ...part, fits }));
  });

  protected isChosen(light: StageLight): boolean {
    return this.state.chosenId() === light.id;
  }

  protected choose(light: StageLight): void {
    this.state.chosenId.set(light.id);
  }

  /** A light of the map dragged: where in it it was taken, so that it moves by that much. */
  protected onDragStart(event: DragEvent, segment: Segment): void {
    if (this.state.locked()) {
      event.preventDefault();
      return;
    }
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const within =
      box.width > 0
        ? Math.min(
            segment.span - 1,
            Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * segment.span)),
          )
        : 0;
    const start = universeStart(this.state.universe());
    const offset =
      segment.column -
      1 +
      (segment.row - 1) * MAP_COLUMNS +
      1 -
      (segment.light.address - start + 1) +
      within;
    event.dataTransfer?.setData('text/plain', segment.light.name);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    this.state.chosenId.set(segment.light.id);
    this.state.dragging.set({
      kind: 'light',
      id: segment.light.id,
      size: segment.light.channels.length,
      offset,
    });
  }

  protected onDragEnd(): void {
    this.state.dragging.set(null);
    this.state.hover.set(null);
  }

  /** Something of the Patch view dragged over the map: the address under it. */
  protected onDragOver(event: DragEvent): void {
    if (!this.state.dragging()) return;
    event.preventDefault();
    if (event.dataTransfer)
      event.dataTransfer.dropEffect = this.state.dragging()?.kind === 'light' ? 'move' : 'copy';
    const address = addressAt(event);
    if (address !== null && address !== this.state.hover()) this.state.hover.set(address);
  }

  protected onDragLeave(event: DragEvent): void {
    const into = event.relatedTarget as Node | null;
    if (into && (event.currentTarget as HTMLElement).contains(into)) return;
    this.state.hover.set(null);
  }

  /** Dropped on an address: a light of the list goes in there, a light of the map moves there. */
  protected onDrop(event: DragEvent): void {
    const drag = this.state.dragging();
    const at = addressAt(event) ?? this.state.hover();
    this.state.dragging.set(null);
    this.state.hover.set(null);
    if (!drag || at === null) return;
    event.preventDefault();
    const address = universeStart(this.state.universe()) + at - 1;
    if (drag.kind === 'item') {
      void this.state.add(drag.item, drag.mode, address);
      return;
    }
    const light = this.state.lights().find((each) => each.id === drag.id);
    if (light) this.state.move(light, address - drag.offset);
  }

  /** Enter chooses; the arrow keys move the light by a channel, up and down by a row. */
  protected onKey(event: KeyboardEvent, light: StageLight): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.choose(light);
      return;
    }
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -MAP_COLUMNS,
      ArrowDown: MAP_COLUMNS,
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    this.choose(light);
    this.state.move(light, light.address + step);
  }

  /** "113" for the boxes' numbers: their address in the universe. */
  protected numberOf(address: number): number {
    return inUniverse(address);
  }

  protected universeLabel(universe: number): string {
    return channelSpan(universeStart(universe), universeStart(universe) + UNIVERSE_SIZE - 1);
  }
}

/** The parts of a run of channels from `first` (in the universe, from 1) in the rows of the map. */
export function rowsOf(
  first: number,
  count: number,
): { row: number; column: number; span: number; offset: number }[] {
  const parts: { row: number; column: number; span: number; offset: number }[] = [];
  for (let at = first; at <= first + count - 1 && at <= UNIVERSE_SIZE;) {
    const column = ((at - 1) % MAP_COLUMNS) + 1;
    const span = Math.min(MAP_COLUMNS - column + 1, first + count - at, UNIVERSE_SIZE - at + 1);
    parts.push({ row: Math.floor((at - 1) / MAP_COLUMNS) + 1, column, span, offset: at - first });
    at += span;
  }
  return parts;
}

/** What a channel does, short enough for a box of the map: "Pan", "R2", "Dim", "Col". */
export function shortName(name: string): string {
  const known: Readonly<Record<string, string>> = {
    dimmer: 'Dim',
    red: 'R',
    green: 'G',
    blue: 'B',
    white: 'W',
    amber: 'A',
    uv: 'UV',
    ultraviolet: 'UV',
    pan: 'Pan',
    tilt: 'Tilt',
    haze: 'Haze',
    fog: 'Fog',
    fan: 'Fan',
    strobe: 'Str',
    shutter: 'Shut',
    zoom: 'Zoom',
    focus: 'Foc',
    speed: 'Spd',
  };
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word !== '');
  if (words.length === 0) return '';
  const fine = words.includes('fine') ? '·f' : '';
  const number = words.find((word) => /^\d+$/.test(word)) ?? '';
  const first = words.find((word) => !/^\d+$/.test(word) && word !== 'fine') ?? '';
  const word = known[first] ?? (first.length <= 4 ? first : first.slice(0, 3));
  const shown =
    word.length > 0 && word === word.toLowerCase() ? word[0].toUpperCase() + word.slice(1) : word;
  return `${shown}${number}${fine}`;
}

// The address (in the universe, from 1) of the box under the pointer of a drag.
function addressAt(event: DragEvent): number | null {
  const target = event.target as Element | null;
  const box = target?.closest?.('[data-address]') ?? null;
  const own = box?.getAttribute('data-address');
  if (own) return Number(own);
  // over a light: the box under it
  const under =
    typeof document.elementsFromPoint === 'function'
      ? document.elementsFromPoint(event.clientX, event.clientY)
      : [];
  const found = under.find((element) => element.hasAttribute('data-address'));
  return found ? Number(found.getAttribute('data-address')) : null;
}
