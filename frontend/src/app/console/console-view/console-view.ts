import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { ConfirmDialog } from '../../shared/confirm-dialog/confirm-dialog';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { MeasuredWidth } from '../../shared/measured-width';
import { ConsoleButton } from '../console-button/console-button';
import { ConsoleClock } from '../console-clock/console-clock';
import { ConsoleMusic } from '../console-music/console-music';
import { ConsoleStage } from '../console-stage/console-stage';
import { ConsoleKnob } from '../console-knob/console-knob';
import { ConsoleMatrix } from '../console-matrix/console-matrix';
import { ConsolePad } from '../console-pad/console-pad';
import { ConsoleSlider } from '../console-slider/console-slider';
import { ControlPanel } from '../control-panel/control-panel';
import { GroupsDialog } from '../groups-dialog/groups-dialog';
import { PresetsDialog } from '../presets-dialog/presets-dialog';
import { NewGroupDialog } from '../new-group-dialog/new-group-dialog';
import { PagePanel } from '../page-panel/page-panel';
import { SeveralPanel } from '../several-panel/several-panel';
import {
  CONTROL_KINDS,
  DEFAULT_COLUMNS,
  DEFAULT_ROWS,
  MAX_COLUMNS,
  MAX_PAGES,
  MAX_ROWS,
  fits,
  fitsAll,
  freeSpot,
  groupNameProblem,
  groupSpot,
  groupsOf,
  newControl,
  nextControlId,
  reachOf,
  shifted,
  target,
  withAdded,
  withControl,
  withControlsOnPage,
  withGroup,
  withPageCopied,
  withoutControl,
} from '../console';
import type { ConsoleControl, ConsolePlan, Place } from '../console';

/** How far a pointer goes before a press on a control becomes a drag. */
const DRAG_PX = 4;
/** The room left under the grid, in pixels. */
const BOTTOM_PX = 10;

/** A control being dragged or resized while the console is laid out. */
interface Drag {
  readonly id: number;
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  /** The square of the control that the pointer took, from its top left square. */
  readonly within: { readonly x: number; readonly y: number };
  /** The square the pointer took, for several controls moved together. */
  readonly start: { readonly x: number; readonly y: number };
  readonly resize: boolean;
  /** Ctrl or Shift was held: a click chooses one more control, or one less. */
  readonly adds: boolean;
  /** The controls that move with it, when several are chosen and it is one of them. */
  readonly together: readonly number[] | null;
  moved: boolean;
}

/**
 * The Console view: pages of controls on a grid of squares (16 by 10 unless the page has its own size,
 * set in the panel of the page), laid out by the owner for playing a show live (see console.ts and DeskStore's console layer). The page keys show the pages. Clear is
 * the desk's Clear; Groups names the groups of buttons, makes them and takes them away. EDIT lays
 * the console out: the grid shows its squares, a control is dragged to another place or by its corner
 * to another size, a click shows its settings in the panel at the right, and with no control chosen
 * the panel has the page and the kinds of controls to add. A page with controls is deleted only after
 * a question. The grid fits the window on a PC and a tablet; on a phone its squares stay big enough
 * for a finger, and it scrolls sideways.
 */
@Component({
  host: {
    // What the console says is what its owner wrote (pages, controls, groups): a translator of the browser
    // leaves all of it as it is (translate for the browsers, notranslate for Google's translator).
    translate: 'no',
    class: 'notranslate',
    '[class.editing]': 'editing()',
    '[class.phone]': 'store.phone()',
    '[class.mobile]': 'store.mobile()',
  },
  imports: [
    ConfirmDialog,
    ConsoleButton,
    ConsoleClock,
    ConsoleMusic,
    ConsoleStage,
    ConsoleKnob,
    ConsoleMatrix,
    ConsolePad,
    ConsoleSlider,
    ControlPanel,
    GroupsDialog,
    PresetsDialog,
    LampButton,
    MeasuredWidth,
    NewGroupDialog,
    PagePanel,
    SeveralPanel,
  ],
  selector: 'lm-console-view',
  styleUrl: './console-view.css',
  templateUrl: './console-view.html',
})
export class ConsoleView {
  protected readonly store = inject(DeskStore);

  /**
   * Edit as pressed; it counts only while it may be used (see `editing`), and a stack that goes live ends it for good:
   * after the scene the buttons play, and none moves under a finger, until Edit is pressed again.
   */
  private readonly editMode = linkedSignal({ source: this.store.live, computation: () => false });
  /**
   * Edit counts only while the console can be changed, as on the Stage view: a stack that goes live (on this device
   * or another) ends it, and the controls play again at once instead of waiting under a lit Edit that cannot be
   * pressed.
   */
  protected readonly editing = computed(() => this.editMode() && this.canEdit());
  protected readonly selected = signal<number | null>(null);
  /** The controls chosen together with Ctrl or Shift and a click, the one whose settings show among them; empty for one. */
  private readonly group = signal<ReadonlySet<number>>(new Set());
  /** The numbers of the controls chosen: several, or the one whose settings show, or none. */
  protected readonly chosenIds = computed<ReadonlySet<number>>(() => {
    const group = this.group();
    if (group.size > 1) return group;
    const one = this.selected();
    return one === null ? new Set() : new Set([one]);
  });
  protected readonly several = computed(() => this.chosenIds().size > 1);
  /** What the last try to add or change a control said, when there was no room. */
  protected readonly message = signal('');
  /** The places controls are dragged or resized to, by their numbers, before they are put there. */
  protected readonly moving = signal<ReadonlyMap<number, Place> | null>(null);
  /** The height the grid may have, in pixels: what the window has under the view's keys. */
  protected readonly roomHeight = signal<number | null>(null);

  protected readonly plan = this.store.consolePlan;
  protected readonly pageIndex = this.store.shownConsolePage;
  protected readonly page = computed(() => this.plan().pages[this.pageIndex()] ?? null);
  protected readonly controls = computed(() => this.page()?.controls ?? []);
  protected readonly chosen = computed(
    () => this.controls().find((control) => control.id === this.selected()) ?? null,
  );
  /** The names of the groups of buttons and clocks, for their settings. */
  protected readonly groups = computed<readonly string[]>(() => groupsOf(this.plan()));
  /** The names of the pages, for Move and Copy to another page. */
  protected readonly pageNames = computed(() => this.plan().pages.map((_, index) => this.pageName(index)));
  /** The Sound to light controls of the console, for a button of the beat to follow: by label and page. */
  protected readonly soundToLights = computed(() =>
    this.plan().pages.flatMap((page, index) =>
      page.controls
        .filter((control) => control.kind === 'music')
        .map((control) => ({
          id: control.id,
          name: `${control.label || 'Sound to light'} (${page.name || `page ${index + 1}`})`,
        })),
    ),
  );
  protected readonly canEdit = computed(() => this.store.consoleKnown() && !this.store.live());
  /** The squares of the page's grid, each in its place: the controls lie over them. */
  protected readonly squares = computed(() => {
    const page = this.page();
    if (!page) return [];
    return Array.from({ length: page.columns * page.rows }, (_, index) => ({
      row: Math.floor(index / page.columns) + 1,
      column: (index % page.columns) + 1,
    }));
  });
  protected readonly maxPages = MAX_PAGES;

  protected readonly groupsDialog = viewChild.required(GroupsDialog);
  protected readonly presetsDialog = viewChild.required(PresetsDialog);
  private readonly newGroupDialog = viewChild.required(NewGroupDialog);
  private readonly confirmDialog = viewChild.required(ConfirmDialog);
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly room = viewChild<ElementRef<HTMLElement>>('room');
  private readonly destroy = inject(DestroyRef);
  private drag: Drag | null = null;

  constructor() {
    const measure = () => this.measure();
    afterNextRender(() => {
      measure();
      window.addEventListener('resize', measure);
      const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
      const host = this.room()?.nativeElement.parentElement;
      if (host) observer?.observe(host);
      this.destroy.onDestroy(() => {
        window.removeEventListener('resize', measure);
        observer?.disconnect();
      });
    });
  }

  /** Where a control stands now: where it is being dragged to, or where it is. */
  protected placeOf(control: ConsoleControl): Place {
    return this.moving()?.get(control.id) ?? control;
  }

  protected area(control: ConsoleControl): string {
    const place = this.placeOf(control);
    return `${place.y} / ${place.x} / span ${place.height} / span ${place.width}`;
  }

  protected pageName(index: number): string {
    return this.plan().pages[index]?.name || `Page ${index + 1}`;
  }

  protected toggleEdit(): void {
    this.editMode.set(!this.editing());
    this.closeChosen();
  }

  protected showPage(index: number): void {
    this.store.showConsolePage(index);
    this.closeChosen();
  }

  /** None chosen: the panel shows the page. */
  protected closeChosen(): void {
    this.selected.set(null);
    this.group.set(new Set());
    this.message.set('');
  }

  /** These controls chosen together, the last one's settings shown while it is alone. */
  private choose(ids: readonly number[]): void {
    this.group.set(ids.length > 1 ? new Set(ids) : new Set());
    this.selected.set(ids.at(-1) ?? null);
  }

  /** Ctrl or Shift and a click: one more control chosen, or one less. */
  private toggleChosen(id: number): void {
    const ids = [...this.chosenIds()];
    this.choose(ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id]);
  }

  // ---------------------------------------------------------------- the pages

  /** A new page at the end, with the grid of the page shown (16 by 10 for the first). */
  protected addPage(): void {
    const plan = this.plan();
    if (plan.pages.length >= MAX_PAGES) return;
    const shown = this.page();
    const columns = shown?.columns ?? DEFAULT_COLUMNS;
    const rows = shown?.rows ?? DEFAULT_ROWS;
    this.put({ ...plan, pages: [...plan.pages, { name: '', controls: [], columns, rows }] });
    this.showPage(plan.pages.length);
  }

  protected renamePage(name: string): void {
    const index = this.pageIndex();
    const plan = this.plan();
    this.put({
      ...plan,
      pages: plan.pages.map((page, at) => (at === index ? { ...page, name } : page)),
    });
  }

  /**
   * The grid of the page shown, from its panel: no smaller than its controls reach (they would be off the
   * page), and no bigger than a page can be. A size the page cannot have says why.
   */
  protected sizePage(size: { columns: number; rows: number }): void {
    const page = this.page();
    if (!page) return;
    const reach = reachOf(page);
    const wanted = {
      columns: Number.isFinite(size.columns) ? Math.round(size.columns) : page.columns,
      rows: Number.isFinite(size.rows) ? Math.round(size.rows) : page.rows,
    };
    const columns = Math.min(MAX_COLUMNS, Math.max(reach.columns, wanted.columns));
    const rows = Math.min(MAX_ROWS, Math.max(reach.rows, wanted.rows));
    this.message.set(
      wanted.columns < reach.columns
        ? `The controls reach square ${reach.columns} across: move them to the left first to make the page narrower.`
        : wanted.rows < reach.rows
          ? `The controls reach square ${reach.rows} down: move them up first to make the page lower.`
          : wanted.columns > MAX_COLUMNS || wanted.rows > MAX_ROWS
            ? `A page can be ${MAX_COLUMNS} squares across and ${MAX_ROWS} down at most.`
            : '',
    );
    if (columns === page.columns && rows === page.rows) return;
    const index = this.pageIndex();
    const plan = this.plan();
    this.put({
      ...plan,
      pages: plan.pages.map((item, at) => (at === index ? { ...item, columns, rows } : item)),
    });
  }

  /** A copy of the page shown right after it, with its grid and controls, and shown. */
  protected copyPage(): void {
    const plan = this.plan();
    if (!this.page()) return;
    if (plan.pages.length >= MAX_PAGES) {
      this.message.set(`A console has ${MAX_PAGES} pages at most.`);
      return;
    }
    const index = this.pageIndex();
    this.put(withPageCopied(plan, index));
    this.showPage(index + 1);
  }

  protected movePage(step: -1 | 1): void {
    const index = this.pageIndex();
    const plan = this.plan();
    const pages = [...plan.pages];
    const to = index + step;
    if (to < 0 || to >= pages.length) return;
    [pages[index], pages[to]] = [pages[to], pages[index]];
    this.put({ ...plan, pages });
    this.showPage(to);
  }

  /** Del of the page: one with controls only after a question; Undo brings it back either way. */
  protected askRemovePage(): void {
    const page = this.page();
    if (!page) return;
    const count = page.controls.length;
    if (count === 0) {
      this.removePage();
      return;
    }
    this.confirmDialog().open(
      `Delete the page ${this.pageName(this.pageIndex())}?`,
      `Its ${count === 1 ? 'control goes' : `${count} controls go`} with it. Undo brings the page back.`,
      'Delete',
      () => this.removePage(),
    );
  }

  private removePage(): void {
    const index = this.pageIndex();
    const plan = this.plan();
    this.put({ ...plan, pages: plan.pages.filter((_, at) => at !== index) });
    this.showPage(Math.max(0, index - 1));
  }

  // ---------------------------------------------------------------- groups

  /** The + beside the group of the chosen control: a new group by its name, and the control in it. */
  protected askGroup(): void {
    this.newGroupDialog().open(
      (name) => groupNameProblem(this.plan(), name),
      (name) => {
        const plan = withGroup(this.plan(), name);
        const control = this.chosen();
        this.put(control ? withControl(plan, { ...control, group: name }) : plan);
      },
    );
  }

  // ---------------------------------------------------------------- the controls

  /** A control of a kind (CONTROL_KINDS) to the first place with room on the page shown. */
  protected add(kindIndex: number): void {
    const kind = CONTROL_KINDS[kindIndex];
    const page = this.page();
    if (!kind || !page) return;
    const spot = freeSpot(page, kind.width, kind.height);
    if (!spot) {
      this.message.set(
        `No room for a ${kind.name.toLowerCase()} (${kind.width} by ${kind.height} squares) on this page. Move or take away a control, or use another page.`,
      );
      return;
    }
    const plan = this.plan();
    const control = newControl(
      kind.kind,
      nextControlId(plan),
      { ...spot, width: kind.width, height: kind.height },
      this.store.stage(),
    );
    this.message.set('');
    this.put(withAdded(plan, this.pageIndex(), control));
    this.selected.set(control.id);
  }

  /**
   * A button from the stage: the look on stage now goes into the first free memory, named "Stage look" and its number,
   * and a button that plays it comes to the first place with room on the page shown, as one step of Undo.
   */
  protected addFromStage(): void {
    const page = this.page();
    if (!page) return;
    const memory = this.store.memoryStored().slice(0, this.store.shownMemories()).findIndex((stored) => !stored) + 1;
    if (memory === 0) {
      this.message.set('Every memory holds something: empty one first (Memories, Del) for the look on stage.');
      return;
    }
    const spot = freeSpot(page, 1, 1);
    if (!spot) {
      this.message.set('No room for a button on this page. Move or take away a control, or use another page.');
      return;
    }
    const plan = this.plan();
    const control: ConsoleControl = {
      ...newControl('button', nextControlId(plan), { ...spot, width: 1, height: 1 }, this.store.stage()),
      targets: [target('memory', memory)],
    };
    this.store.storeStageLook(memory, `Stage look ${memory}`, withAdded(plan, this.pageIndex(), control));
    this.choose([control.id]);
    this.message.set(`The look on stage is in memory ${memory} now; this button plays it.`);
  }

  /** A change from the settings of the chosen control, into the control as the console has it now. */
  protected change(change: Partial<ConsoleControl>): void {
    const current = this.chosen();
    if (current) this.replace({ ...current, ...change });
  }

  /** A control as its settings changed it; one that grew where there is no room stays as it was. */
  protected replace(control: ConsoleControl): void {
    const page = this.page();
    if (!page) return;
    if (!fits(page, control, control.id)) {
      this.message.set(
        'There is no room for that where it stands: move it first, or make room beside it.',
      );
      return;
    }
    this.message.set('');
    this.put(withControl(this.plan(), control));
  }

  protected copy(control: ConsoleControl): void {
    const page = this.page();
    if (!page) return;
    const spot = freeSpot(page, control.width, control.height);
    if (!spot) {
      this.message.set('No room on this page for another one like it.');
      return;
    }
    const plan = this.plan();
    const twin = { ...control, ...spot, id: nextControlId(plan) };
    this.put(withAdded(plan, this.pageIndex(), twin));
    this.selected.set(twin.id);
  }

  protected remove(control: ConsoleControl): void {
    this.put(withoutControl(this.plan(), control.id));
    this.selected.set(null);
  }

  /** Copies of the controls chosen, as they lie to each other, at the first place on the page with room for all. */
  protected copyChosen(): void {
    const page = this.page();
    const controls = this.controls().filter((control) => this.chosenIds().has(control.id));
    if (!page || controls.length === 0) return;
    const places = groupSpot(page, controls, false);
    if (!places) {
      this.message.set('No room on this page for copies of all of them.');
      return;
    }
    const done = withControlsOnPage(this.plan(), [...places.keys()], this.pageIndex(), places, true);
    this.message.set('');
    this.put(done.plan);
    this.choose(done.ids);
  }

  /** Del of several controls: all of them, as one step of Undo. */
  protected removeChosen(): void {
    const ids = this.chosenIds();
    let plan = this.plan();
    for (const id of ids) plan = withoutControl(plan, id);
    this.put(plan);
    this.closeChosen();
  }

  /**
   * The controls chosen to another page: where they stand, when there is room there, else where there is room for all
   * of them, as they lie to each other. Moved, the page they went to shows, with them chosen; copied, this one stays.
   */
  protected sendToPage(sent: { readonly page: number; readonly copy: boolean }): void {
    const to = this.plan().pages[sent.page];
    const controls = this.controls().filter((control) => this.chosenIds().has(control.id));
    if (!to || sent.page === this.pageIndex() || controls.length === 0) return;
    const places = groupSpot(to, controls, true);
    const name = this.pageName(sent.page);
    if (!places) {
      this.message.set(`No room on ${name} for ${controls.length === 1 ? 'it' : 'all of them'}: make room there first.`);
      return;
    }
    const done = withControlsOnPage(this.plan(), [...places.keys()], sent.page, places, sent.copy);
    this.put(done.plan);
    if (sent.copy) {
      this.message.set(`${controls.length === 1 ? 'A copy is' : 'Copies are'} on ${name} now.`);
      return;
    }
    this.showPage(sent.page);
    this.choose(done.ids);
  }

  private put(plan: ConsolePlan): void {
    this.store.setConsole(plan);
  }

  // ---------------------------------------------------------------- dragging while laid out

  protected onControlDown(event: PointerEvent, control: ConsoleControl, resize = false): void {
    if (!this.editing() || event.button !== 0 || this.drag) return;
    event.preventDefault();
    event.stopPropagation();
    const square = this.squareAt(event.clientX, event.clientY);
    this.grid()?.nativeElement.setPointerCapture?.(event.pointerId);
    const adds = event.ctrlKey || event.metaKey || event.shiftKey;
    this.drag = {
      id: control.id,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      within: { x: square.x - control.x, y: square.y - control.y },
      start: square,
      resize,
      adds,
      together: !resize && !adds && this.several() && this.chosenIds().has(control.id) ? [...this.chosenIds()] : null,
      moved: false,
    };
  }

  protected onGridDown(event: PointerEvent): void {
    // a press on the grid beside the controls: none is chosen, the panel shows the page
    if (this.editing() && event.target === event.currentTarget) this.closeChosen();
  }

  protected onGridMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_PX) return;
    drag.moved = true;
    const control = this.controls().find((item) => item.id === drag.id);
    const page = this.page();
    if (!control || !page) return;

    const square = this.squareAt(event.clientX, event.clientY);
    if (drag.together) {
      // several chosen: all of them by as many squares, where all have room
      const moved = this.controls().filter((item) => drag.together!.includes(item.id));
      const places = shifted(moved, square.x - drag.start.x, square.y - drag.start.y);
      if (fitsAll(page, places)) this.moving.set(places);
      return;
    }
    const place: Place = drag.resize
      ? {
          x: control.x,
          y: control.y,
          width: Math.min(page.columns - control.x + 1, Math.max(1, square.x - control.x + 1)),
          height: Math.min(page.rows - control.y + 1, Math.max(1, square.y - control.y + 1)),
        }
      : {
          x: Math.min(page.columns - control.width + 1, Math.max(1, square.x - drag.within.x)),
          y: Math.min(page.rows - control.height + 1, Math.max(1, square.y - drag.within.y)),
          width: control.width,
          height: control.height,
        };
    if (fits(page, place, control.id)) this.moving.set(new Map([[control.id, place]]));
  }

  protected onGridUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    this.drag = null;
    const moving = this.moving();
    this.moving.set(null);
    const control = this.controls().find((item) => item.id === drag.id);
    if (!control) return;
    if (drag.moved && moving) {
      const changed = this.controls().filter((item) => {
        const place = moving.get(item.id);
        return !!place && (place.x !== item.x || place.y !== item.y || place.width !== item.width || place.height !== item.height);
      });
      if (changed.length > 0) this.put(this.withPlaces(changed, moving));
    }
    if (!drag.moved && drag.adds) this.toggleChosen(control.id);
    else if (!drag.together && (!drag.moved || !drag.resize)) this.choose([control.id]);
  }

  // the plan with these controls at their places
  private withPlaces(controls: readonly ConsoleControl[], places: ReadonlyMap<number, Place>): ConsolePlan {
    let plan = this.plan();
    for (const control of controls) {
      const place = places.get(control.id);
      if (place) plan = withControl(plan, { ...control, ...place });
    }
    return plan;
  }

  /** The arrow keys move the chosen control a square; Enter chooses one. */
  protected onControlKey(event: KeyboardEvent, control: ConsoleControl): void {
    if (!this.editing()) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey || event.shiftKey) this.toggleChosen(control.id);
      else this.choose([control.id]);
      return;
    }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      event.key
    ];
    const page = this.page();
    if (!step || !page) return;
    event.preventDefault();
    if (this.several() && this.chosenIds().has(control.id)) {
      const moved = this.controls().filter((item) => this.chosenIds().has(item.id));
      const places = shifted(moved, step[0], step[1]);
      if (fitsAll(page, places)) this.put(this.withPlaces(moved, places));
      return;
    }
    const place = {
      x: control.x + step[0],
      y: control.y + step[1],
      width: control.width,
      height: control.height,
    };
    if (fits(page, place, control.id)) this.put(withControl(this.plan(), { ...control, ...place }));
  }

  // The square of the grid under a point of the window, from 1, kept on the page.
  private squareAt(clientX: number, clientY: number): { x: number; y: number } {
    const box = this.grid()?.nativeElement.getBoundingClientRect();
    const page = this.page();
    if (!box || !page || box.width <= 0 || box.height <= 0) return { x: 1, y: 1 };
    const { columns, rows } = page;
    return {
      x: Math.min(
        columns,
        Math.max(1, Math.floor(((clientX - box.left) / box.width) * columns) + 1),
      ),
      y: Math.min(rows, Math.max(1, Math.floor(((clientY - box.top) / box.height) * rows) + 1)),
    };
  }

  // The window's height under the top of the grid's room, in the page's own pixels (the zoom of
  // Settings taken out): the grid is no higher, so that the page does not scroll.
  private measure(): void {
    const room = this.room()?.nativeElement;
    if (!room) return;
    const zoom =
      Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
    const top = room.getBoundingClientRect().top;
    this.roomHeight.set(Math.max(120, (window.innerHeight - top) / zoom - BOTTOM_PX));
  }
}
