import { Component, computed, inject, signal } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { LIBRARY_NAMES, LibraryEntry, searchLibrary } from '../../fixtures/fixture-library';
import { GENERIC_ITEMS, PatchItem, PatchState } from '../patch-state';

/** A part of the list: generic lights, those the project has, or the lights of one maker. */
interface Section {
  readonly key: string;
  readonly title: string;
  readonly items: readonly PatchItem[];
  /** How many lights it has, for a closed one. */
  readonly count: number;
  readonly open: boolean;
}

/** The longest list of makers' lights shown at once while nothing is searched. */
const MAKER_SHOWN = 200;

/**
 * The lights Lunet knows, at the left of the Patch view: generic ones (a dimmer, RGB, a hazer…), those
 * of the project, and the lights of the Open Fixture Library and of QLC+ by their makers, which the
 * desk program carries (Look for newer lists asks the internet for newer ones). A light is dragged
 * onto an address of the map, or chosen here and put in at the first free channels with Add, as
 * many as How many says, one after another.
 */
@Component({
  selector: 'lm-patch-library',
  styleUrl: './patch-library.css',
  templateUrl: './patch-library.html',
})
export class PatchLibrary {
  protected readonly state = inject(PatchState);
  protected readonly store = inject(DeskStore);

  protected readonly search = signal('');
  /** The makers whose lights are shown while nothing is searched. */
  private readonly openMakers = signal<ReadonlySet<string>>(new Set());
  private readonly genericOpen = signal(true);

  /** Every light of the lists, by its maker, the makers in the order of the alphabet. */
  private readonly byMaker = computed(() => {
    const makers = new Map<string, LibraryEntry[]>();
    for (const entry of this.state.entries() ?? []) {
      const list = makers.get(entry.maker);
      if (list) list.push(entry);
      else makers.set(entry.maker, [entry]);
    }
    return [...makers.entries()].sort(([a], [b]) => a.localeCompare(b));
  });

  /** The parts of the list as they are shown now. */
  protected readonly sections = computed<readonly Section[]>(() => {
    const text = this.search().trim();
    const entries = this.state.entries() ?? [];
    const toItem = (entry: LibraryEntry): PatchItem => ({
      kind: 'library',
      key: `${entry.library}:${entry.source}`,
      entry,
    });

    if (text !== '') {
      const words = text.toLowerCase().split(/\s+/);
      const generic = GENERIC_ITEMS.filter((item) =>
        words.every((word) => itemName(item).toLowerCase().includes(word)),
      );
      const found = searchLibrary(entries, text);
      const groups = new Map<string, PatchItem[]>();
      for (const entry of found)
        groups.set(entry.maker, [...(groups.get(entry.maker) ?? []), toItem(entry)]);
      return [
        ...(generic.length > 0
          ? [
              {
                key: 'generic',
                title: 'Generic',
                items: generic,
                count: generic.length,
                open: true,
              },
            ]
          : []),
        ...[...groups.entries()].map(([maker, items]) => ({
          key: `maker:${maker}`,
          title: maker,
          items,
          count: items.length,
          open: true,
        })),
      ];
    }

    // The kinds of the project first: the lights of the rig are added again most often.
    const plan = this.store.stage();
    const used = new Set(plan.types.map((type) => type.source));
    const own = entries.filter((entry) => used.has(entry.source)).map(toItem);
    const open = this.openMakers();
    return [
      {
        key: 'generic',
        title: 'Generic',
        items: GENERIC_ITEMS,
        count: GENERIC_ITEMS.length,
        open: this.genericOpen(),
      },
      ...(own.length > 0
        ? [{ key: 'project', title: 'In this project', items: own, count: own.length, open: true }]
        : []),
      ...this.byMaker()
        .slice(0, MAKER_SHOWN)
        .map(([maker, list]) => ({
          key: `maker:${maker}`,
          title: maker,
          items: open.has(maker) ? list.map(toItem) : [],
          count: list.length,
          open: open.has(maker),
        })),
    ];
  });

  /** How many makers the list has, when more than are shown. */
  protected readonly makersLeft = computed(() =>
    this.search().trim() === '' ? Math.max(0, this.byMaker().length - MAKER_SHOWN) : 0,
  );

  protected toggle(section: Section): void {
    if (section.key === 'generic') {
      this.genericOpen.update((open) => !open);
      return;
    }
    if (!section.key.startsWith('maker:')) return;
    const maker = section.title;
    this.openMakers.update((open) => {
      const next = new Set(open);
      if (next.has(maker)) next.delete(maker);
      else next.add(maker);
      return next;
    });
  }

  protected nameOf(item: PatchItem): string {
    return itemName(item);
  }

  /** "9 ch", or "3 modes" for a light of several modes. */
  protected sizeOf(item: PatchItem): string {
    if (item.kind === 'generic')
      return item.letters.length === 1 ? '1 ch' : `${item.letters.length} ch`;
    const modes = item.entry.modes ?? [];
    return modes.length === 1 ? `${modes[0].channels} ch` : `${modes.length} modes`;
  }

  /** The line under a light of the list: its maker and library, or what a generic light is. */
  protected lineOf(item: PatchItem): string {
    if (item.kind === 'generic')
      return item.type === 'device'
        ? 'Generic: one channel, no light'
        : `Generic: ${[...item.letters].join(' ')}`;
    const category = item.entry.category ? `${item.entry.category} · ` : '';
    return `${category}${item.entry.maker} · ${LIBRARY_NAMES[item.entry.library].short}`;
  }

  protected pick(item: PatchItem): void {
    this.state.picked.set(item);
    this.state.pickedMode.set(
      item.kind === 'library' ? (item.entry.modes?.[0]?.name ?? null) : null,
    );
  }

  protected isPicked(item: PatchItem): boolean {
    return this.state.picked().key === item.key;
  }

  /** A light of the list dragged: the map shows where it would go. */
  protected onDragStart(event: DragEvent, item: PatchItem): void {
    if (this.state.locked()) {
      event.preventDefault();
      return;
    }
    const mode = this.state.modeOf(item);
    event.dataTransfer?.setData('text/plain', itemName(item));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
    this.state.dragging.set({
      kind: 'item',
      item,
      mode,
      size: this.state.sizeOf(item, mode),
    });
  }

  protected onDragEnd(): void {
    this.state.dragging.set(null);
    this.state.hover.set(null);
  }

  /** The modes of the light picked, for its field: "9-channel (9 channels)". */
  protected readonly pickedModes = computed(() => {
    const item = this.state.picked();
    return item.kind === 'library' ? (item.entry.modes ?? []) : [];
  });

  protected setMode(event: Event): void {
    this.state.pickedMode.set((event.target as HTMLSelectElement).value);
  }

  protected add(): void {
    const item = this.state.picked();
    void this.state.add(item, this.state.modeOf(item), null);
  }
}

// The name of a light of the list: the model, or the generic kind.
function itemName(item: PatchItem): string {
  return item.kind === 'generic' ? item.name : item.entry.model;
}
