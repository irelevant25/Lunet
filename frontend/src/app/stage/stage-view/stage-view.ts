import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DeskSettings } from '../../desk/desk-settings';
import { DeskStore } from '../../desk/desk-store';
import { FixtureType, LIGHT_MAX_PLACES, MAX_LEVEL, STAGE_BACK_ROOM, STAGE_FRONT_ROOM, STAGE_SIDE_ROOM, StageLight, StagePlace } from '../../desk/desk-types';
import {
  LightZone,
  PlaceRef,
  SNAP,
  channelRange,
  cursorOf,
  keptOn,
  lightChannels,
  lookOf,
  newPlace,
  offSentence,
  placeCount,
  placedSentence,
  resizedPlace,
  withPlace,
  withPlaceAdded,
  withoutPlace,
  zoneAt,
} from '../stage-lights';
import { StageChoice, lightOfDragType } from '../stage-panel/stage-panel';
import { FixtureChoice, FixturePanel } from '../../fixtures/fixture-panel/fixture-panel';
import {
  MAX_SHOWN_FLASHES,
  panTiltOf,
  positionOf,
  shownFlashes,
  shutterClosed,
  strobeOf,
  typeOf,
  wheelColorOf,
} from '../../fixtures/fixtures';
import { effectLights, flashesPerSecond } from '../../effects/effect-shapes';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { StagePanel } from '../stage-panel/stage-panel';
import { StageStack } from '../stage-stack/stage-stack';

/** A round light is a little smaller than its squares, a square one a hair, so that the grid shows between lights. */
const ROUND_INSET = 0.1;
const SQUARE_INSET = 0.08;

/** How near to the edge of a light the pointer resizes it instead of moving it, in pixels (at most a quarter of the light). */
const EDGE_PIXELS = 9;

/**
 * A light in a running effect changes its look on the screen at most this often (6 times a second),
 * so that it never flashes more than 3 times a second there, whatever the effect does.
 */
const EFFECT_LOOK_MS = 167;

/** A place of a light as the plan draws it. */
interface ShownLight {
  readonly light: StageLight;
  /** Which of the light's places it is: 0 for its first. */
  readonly index: number;
  /** Its key among all of them: the light's id and the place. */
  readonly key: string;
  readonly angle: number;
  readonly square: boolean;
  /** Its middle, in per cent of the plan's width and height. */
  readonly left: number;
  readonly top: number;
  /** Its size in squares as it is drawn, before it is turned: across and from back to front. */
  readonly width: number;
  readonly depth: number;
  readonly device: boolean;
  /** True when its cells lie one under the other: it is deeper than wide. */
  readonly vertical: boolean;
  /** For a device: the level of its first channel, in per cent. */
  readonly level: number;
  /** Its cells: the color of each lens and of its glow, how bright it is, and where its middle is, in per cent of the light. */
  readonly cells: readonly { lens: string; glow: string; brightness: number; x: number; y: number }[];
  /** How big the glow of a cell is, in squares: across and from back to front. */
  readonly glowWidth: number;
  readonly glowDepth: number;
  /** From the middle of the light to its name under it, in squares. */
  readonly below: number;
  /**
   * While it gives light and strobes: how its cells flash ("strobe", "pulse", "ramp-up",
   * "ramp-down", "random"), the time between two flashes on the screen, and the mark over it
   * ("⚡ 12 Hz"); null for steady light.
   */
  readonly strobe: { readonly kind: string; readonly period: string; readonly mark: string } | null;
  /**
   * For a light with pan and tilt (a moving head): a beam that sketches where it points, turned by
   * its pan and longer the more it tilts, in its color; dashed while it gives no light. Null for
   * others.
   */
  readonly beam: { readonly turn: number; readonly length: number; readonly color: string; readonly dark: boolean } | null;
  readonly title: string;
}

/**
 * The beam of a moving head on the plan, a sketch: the plan does not know the head's real angles,
 * so the pan turns it through a usual 540 degrees, the middle of the pan pointing at the audience,
 * and the tilt makes it longer, from 0.6 squares to 3.
 */
const BEAM_PAN_DEGREES = 540;
const BEAM_SHORTEST = 0.6;
const BEAM_LONGEST = 3;

/** A place of a light being dragged: where it is and how big, until it is let go. */
interface Dragged extends PlaceRef {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly depth: number;
}

/**
 * Stage: the stage seen from above, a grid of squares with the audience at the bottom, and the
 * lights of the rig on it, each in the color its channels give it at this moment (after the
 * master; dark in blackout), over a picture of the stage if the plan has one. For programming
 * without the rig: open it in a second window or on a tablet, and every change on the desk
 * shows at once. The colors come from stage-lights.ts.
 *
 * A light of the patch (the Patch view) stands at its places: a light at several places is drawn
 * at each, in the same color, as lamps on the same channels always are. The panel at the right
 * (under the plan on a small screen) is always there: a click on a light shows it there, with the
 * faders of its channels; a double click puts its faders to full, and the next one back to zero;
 * Clear puts the faders of every light on the plan to zero. Edit places the lights: the panel
 * lists the lights of the patch, to drag onto the plan as often as there are of them; on the plan
 * a place is dragged by its middle to move it, by an edge or a corner to make it bigger or smaller
 * (the arrow keys move the chosen one, Delete takes it off the plan). The plan belongs to the
 * project; like everything stored, it cannot change while the stack is live.
 */
@Component({
  host: {
    '[class.editing]': 'editing()',
    '[class.no-panel]': '!panelShown()',
    '[class.no-stack]': '!settings.stageStack()',
  },
  imports: [FixturePanel, LampButton, StagePanel, StageStack],
  selector: 'lm-stage-view',
  styleUrl: './stage-view.css',
  templateUrl: './stage-view.html',
})
export class StageView {
  protected readonly store = inject(DeskStore);
  protected readonly settings = inject(DeskSettings);
  private readonly planBox = viewChild.required<ElementRef<HTMLElement>>('plan');

  private readonly editMode = signal(false);

  constructor() {
    // Opened from Patch (On the plan): the light it names is chosen, at its first place; Edit is on when it is
    // asked for, to put a light there that is not on the plan yet. The address loses them again.
    const asked = inject(ActivatedRoute).snapshot.queryParamMap;
    const id = Number(asked.get('light'));
    const light = this.store.stage().lights.find((each) => each.id === id);
    if (light) this.chosen.set({ id, index: light.places.length > 0 ? 0 : null });
    if (asked.has('edit') && this.canEdit()) this.editMode.set(true);
    if (asked.has('light') || asked.has('edit')) void inject(Router).navigate([], { queryParams: {}, replaceUrl: true });
  }

  /** True while the plan is edited: never while the stack is live. */
  protected readonly editing = computed(() => this.editMode() && !this.store.live());
  /** True when the plan can be edited now. */
  protected readonly canEdit = computed(() => this.store.stageKnown() && !this.store.live());

  /** The light panel at the right: as the key Light says, and always while Edit is lit (Edit works in it). */
  protected readonly panelShown = computed(() => this.settings.stagePanel() || this.editing());

  /** The light that is chosen, and the place of it chosen on the plan; null for none. */
  protected readonly chosen = signal<StageChoice | null>(null);

  /** The light chosen, out of Edit shown in the panel of the Fixtures view; null for none. */
  protected readonly chosenLight = computed(() => {
    const chosen = this.chosen();
    return chosen ? (this.store.stage().lights.find((light) => light.id === chosen.id) ?? null) : null;
  });

  /** The panel of the Fixtures view closed (or another light chosen there). */
  protected onFixtureChoice(choice: FixtureChoice | null): void {
    this.chosen.set(choice?.kind === 'light' ? { id: choice.id, index: null } : null);
  }

  /** What a change on the plan says, in the sentence under the title, until the next one. */
  private readonly told = signal('');

  // A place being dragged, by its middle or by an edge or a corner: the plan gets it once it is let go.
  private readonly dragged = signal<Dragged | null>(null);
  private drag: { pointer: number; startX: number; startY: number; light: StageLight; index: number; zone: LightZone } | null = null;

  /** Where a light dragged from the panel would come: the outline of its new place; null while none is dragged over the plan. */
  protected readonly landing = signal<{ left: number; top: number; width: number; depth: number } | null>(null);

  /** The cursor over a light in Edit: where the pointer is on it, see cursorOf. */
  private readonly hover = signal<{ key: string; cursor: string } | null>(null);

  /** The whole plan in squares: the stage and the room around it. */
  protected readonly totalWidth = computed(() => this.store.stage().width + 2 * STAGE_SIDE_ROOM);
  protected readonly totalDepth = computed(() => this.store.stage().depth + STAGE_BACK_ROOM + STAGE_FRONT_ROOM);

  /** Where the stage itself is on the plan, in per cent. */
  protected readonly stageBox = computed(() => ({
    left: (STAGE_SIDE_ROOM / this.totalWidth()) * 100,
    top: (STAGE_BACK_ROOM / this.totalDepth()) * 100,
    width: (this.store.stage().width / this.totalWidth()) * 100,
    height: (this.store.stage().depth / this.totalDepth()) * 100,
  }));

  /** Where the picture lies, in per cent: on the stage, or over the whole plan. */
  protected readonly pictureBox = computed(() =>
    this.store.stage().pictureOver === 'plan' ? { left: 0, top: 0, width: 100, height: 100 } : this.stageBox(),
  );

  /**
   * The lights in a running effect that can flash them, with how many times a second it can: the
   * screen must not show more than 3 flashes a second (WCAG 2.3.1), see `shown`.
   */
  private readonly effectFlashes = computed(() => {
    const flashing = new Map<number, number>();
    const plan = this.store.stage();
    const playbacks = this.store.effectPlaybacks();
    for (const effect of this.store.effects()) {
      const playback = playbacks.get(effect.number);
      if (!playback?.running) continue;
      const hertz = flashesPerSecond(effect, playback.bpm);
      if (hertz <= 0) continue;
      for (const light of effectLights(effect, plan)) flashing.set(light.id, Math.max(hertz, flashing.get(light.id) ?? 0));
    }
    return flashing;
  });

  // The look each light in a flashing effect shows, and since when: it changes at most every
  // EFFECT_LOOK_MS, or every second while its effect flashes faster than the screen may.
  private readonly heldLooks = new Map<number, { look: ReturnType<typeof lookOf>; at: number }>();

  /** The places of the lights as the plan draws them: every place of every light, in the order of the lights. */
  protected readonly shown = computed<readonly ShownLight[]>(() => {
    const output = this.store.output();
    const dragged = this.dragged();
    const plan = this.store.stage();
    const flashing = this.effectFlashes();
    const now = performance.now();
    for (const id of this.heldLooks.keys()) if (!flashing.has(id)) this.heldLooks.delete(id);
    return plan.lights.flatMap((light) => {
      if (light.places.length === 0) return [];
      const type = typeOf(plan, light);
      const lookNow = () => lookOf(light, output, type ? { color: wheelColorOf(light, type, output), dark: shutterClosed(light, type, output) } : {});
      const effectHertz = flashing.get(light.id);
      const fast = effectHertz !== undefined && effectHertz > MAX_SHOWN_FLASHES;
      const look = effectHertz === undefined ? lookNow() : this.heldLook(light.id, now, fast ? 1000 : EFFECT_LOOK_MS, lookNow);
      // A strobe shows while the light gives light: at most three flashes a second on the screen.
      const lit = look.cells.some((cell) => cell.brightness > 0);
      const channelStrobe = lit ? strobeOf(light, type, output) : null;
      const strobe =
        channelStrobe ?? (fast && lit ? { kind: 'pulse' as const, random: false, hertz: Math.round(effectHertz * 10) / 10, pace: 1, label: 'Effect' } : null);
      const hertz = strobe?.hertz ?? null;
      const beam = beamOf(light, type, output, look.cells[0]?.glow, lit);
      const count = Math.max(1, look.cells.length);
      const copies = light.places.length;
      const title =
        `${light.name || 'A light'}: ${light.channels.length === 1 ? 'channel' : 'channels'} ${channelRange(light)}` +
        (strobe ? `; ${strobe.label.toLowerCase()}${hertz === null ? '' : `, ${hertz} Hz`}` : '');

      return light.places.map((own, index): ShownLight => {
        const at: StagePlace = dragged?.id === light.id && dragged.index === index ? { ...own, ...dragged } : own;
        const square = at.shape === 'square';
        const width = at.width - (square ? SQUARE_INSET : ROUND_INSET);
        const depth = at.depth - (square ? SQUARE_INSET : ROUND_INSET);
        const vertical = at.depth > at.width;
        const turn = (at.angle * Math.PI) / 180;
        const halfHeight = (Math.abs(Math.sin(turn)) * width + Math.abs(Math.cos(turn)) * depth) / 2;
        return {
          light,
          index,
          key: `${light.id}.${index}`,
          angle: at.angle,
          square,
          left: ((at.x + STAGE_SIDE_ROOM) / this.totalWidth()) * 100,
          top: ((at.y + STAGE_BACK_ROOM) / this.totalDepth()) * 100,
          width,
          depth,
          device: look.device,
          vertical,
          level: Math.round((look.level / 255) * 100),
          cells: look.cells.map((cell, cellIndex) => {
            const along = ((cellIndex + 0.5) / count) * 100;
            return { ...cell, x: vertical ? 50 : along, y: vertical ? along : 50 };
          }),
          glowWidth: (vertical ? width : width / count) + 2,
          glowDepth: (vertical ? depth / count : depth) + 2,
          below: halfHeight + 0.12,
          strobe: strobe && {
            kind: strobe.random ? 'random' : strobe.kind,
            // an effect flashes on the screen twice a second at most: its look changes too, once a second
            period: `${(1 / (channelStrobe ? shownFlashes(strobe) : 2)).toFixed(3)}s`,
            mark: hertz === null ? '⚡' : `⚡ ${hertz} Hz`,
          },
          beam,
          title: copies > 1 ? `${title} (${index + 1} of ${copies} on the plan)` : title,
        };
      });
    });
  });

  // The look a light shows: a new one at once, and then for `hold` milliseconds whatever comes in
  // between. The time starts when the look changes, not every `hold` milliseconds: a short flash
  // of an effect then always shows, as long as it comes `hold` after the one before.
  private heldLook(id: number, now: number, hold: number, lookNow: () => ReturnType<typeof lookOf>): ReturnType<typeof lookOf> {
    const held = this.heldLooks.get(id);
    if (held && now - held.at < hold) return held.look;
    const look = lookNow();
    if (!held || !sameLook(held.look, look)) this.heldLooks.set(id, { look, at: now });
    return look;
  }

  /** What the plan says about itself, for screen readers. */
  protected readonly planLabel = computed(() => {
    const count = placeCount(this.store.stage());
    const lights = count === 1 ? '1 light' : `${count} lights`;
    return this.editing()
      ? `Stage plan with ${lights}: drag a light to move it, by an edge to make it bigger, click it to change it`
      : `Stage plan with ${lights}: click a light to see it and its faders`;
  });

  /** The sentence under the title. */
  protected readonly summary = computed(() => {
    if (!this.store.stageKnown()) return 'The desk program is older than this page and keeps no stage plan.';
    const told = this.told();
    if (told && this.editing()) return told;
    const parts = ['Every light shows what its channels give it now, after the master.'];
    if (this.store.blackout()) parts.push('Blackout is on: the rig is dark.');
    if (this.store.live()) parts.push('The stack is live, so the plan cannot be changed.');
    else if (this.editing()) parts.push('Drag the lights of the patch onto the plan; drag one there to move it, an edge or a corner to size it.');
    else parts.push('Click a light for its faders, double click for all of them up or down.');
    return parts.join(' ');
  });

  /** The cursor over a light: in Edit, as the pointer stands on it; otherwise a hand that chooses. */
  protected cursorOver(item: ShownLight): string {
    if (!this.editing()) return 'pointer';
    const hover = this.hover();
    return hover?.key === item.key ? hover.cursor : 'move';
  }

  /** True when the place is the chosen one; while no place is chosen, every place of the chosen light. */
  protected isChosen(item: ShownLight): boolean {
    const chosen = this.chosen();
    return chosen?.id === item.light.id && (chosen.index === null || chosen.index === item.index);
  }

  protected toggleEdit(): void {
    if (!this.canEdit()) return;
    this.editMode.update((on) => !on);
    this.told.set('');
  }

  /** What the panel did on the plan, said under the title. */
  protected onTold(sentence: string): void {
    this.told.set(sentence);
  }

  /** A press on the plan outside every light: no light is chosen any more. */
  protected onPlanDown(event: PointerEvent): void {
    if (!(event.target as Element).closest('.light')) this.chosen.set(null);
  }

  // ---------------------------------------------------------------- a light from the panel, dropped on the plan

  /** A light of the patch dragged over the plan: where its new place would be. */
  protected onPlanDragOver(event: DragEvent): void {
    const id = this.draggedLight(event);
    if (id === null || !this.editing()) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    const light = this.store.stage().lights.find((each) => each.id === id);
    const spot = light && this.spotAt(event, light);
    if (!light || !spot) return;
    const place = newPlace(light, spot.x, spot.y);
    const next = {
      left: ((place.x - place.width / 2 + STAGE_SIDE_ROOM) / this.totalWidth()) * 100,
      top: ((place.y - place.depth / 2 + STAGE_BACK_ROOM) / this.totalDepth()) * 100,
      width: (place.width / this.totalWidth()) * 100,
      depth: (place.depth / this.totalDepth()) * 100,
    };
    const now = this.landing();
    if (now?.left !== next.left || now?.top !== next.top) this.landing.set(next);
  }

  protected onPlanDragLeave(event: DragEvent): void {
    const into = event.relatedTarget as Node | null;
    if (into && this.planBox().nativeElement.contains(into)) return;
    this.landing.set(null);
  }

  /** A light of the patch dropped on the plan: it stands there too, and that place is chosen. */
  protected onPlanDrop(event: DragEvent): void {
    this.landing.set(null);
    const id = this.draggedLight(event);
    if (id === null || !this.editing()) return;
    event.preventDefault();
    const plan = this.store.stage();
    const light = plan.lights.find((each) => each.id === id);
    const spot = light && this.spotAt(event, light);
    if (!light || !spot) return;
    if (light.places.length >= LIGHT_MAX_PLACES) {
      this.told.set(`${light.name || 'The light'} stands at ${LIGHT_MAX_PLACES} places already: a light can stand at no more.`);
      return;
    }
    this.store.setStage(withPlaceAdded(plan, id, newPlace(light, spot.x, spot.y)));
    this.chosen.set({ id, index: light.places.length });
    this.told.set(placedSentence(light, light.places.length + 1));
  }

  // The light a drag from the panel carries; null for any other drag. While it is dragged over, the
  // browser tells only the kinds of what it carries, so the kind names the light (see lightDragType).
  private draggedLight(event: DragEvent): number | null {
    for (const type of Array.from(event.dataTransfer?.types ?? [])) {
      const id = lightOfDragType(type);
      if (id !== null) return id;
    }
    return null;
  }

  // The spot of the plan under the pointer for a new place of a light, kept on the grid of its shape.
  private spotAt(event: DragEvent, light: StageLight): { x: number; y: number } | null {
    const box = this.planBox().nativeElement.getBoundingClientRect();
    if (!(box.width > 0)) return null;
    const square = box.width / this.totalWidth();
    const x = (event.clientX - box.left) / square - STAGE_SIDE_ROOM;
    const y = (event.clientY - box.top) / square - STAGE_BACK_ROOM;
    const place = newPlace(light, x, y);
    return keptOn(this.store.stage(), x, y, place);
  }

  // ---------------------------------------------------------------- a place on the plan

  /** A light is chosen by a press on it; while Edit is lit, the place is dragged by its middle, or sized by an edge. */
  protected onLightDown(event: PointerEvent, item: ShownLight): void {
    if (event.button !== 0) return;
    this.chosen.set({ id: item.light.id, index: item.index });
    if (!this.editing()) return;

    event.preventDefault();
    const element = event.currentTarget as HTMLElement;
    element.setPointerCapture?.(event.pointerId);
    element.focus({ preventScroll: true });
    this.drag = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      light: item.light,
      index: item.index,
      zone: this.zoneOf(event, item.light.places[item.index]),
    };
  }

  protected onLightMove(event: PointerEvent, item: ShownLight): void {
    const drag = this.drag;
    if (!drag) {
      // Over a light in Edit: the cursor says what a press would do there.
      const place = item.light.places[item.index];
      if (this.editing() && place) this.hover.set({ key: item.key, cursor: cursorOf(this.zoneOf(event, place), place.angle) });
      return;
    }
    if (event.pointerId !== drag.pointer) return;

    const square = this.square();
    if (!(square > 0)) return;
    const dx = (event.clientX - drag.startX) / square;
    const dy = (event.clientY - drag.startY) / square;
    const from = drag.light.places[drag.index];
    if (!from) return;
    const moved =
      drag.zone.x === 0 && drag.zone.y === 0
        ? { ...keptOn(this.store.stage(), from.x + dx, from.y + dy, from), width: from.width, depth: from.depth }
        : this.sized(from, resizedPlace(from, drag.zone, dx, dy));
    const now = this.dragged();
    if (now?.x !== moved.x || now?.y !== moved.y || now?.width !== moved.width || now?.depth !== moved.depth) {
      this.dragged.set({ id: drag.light.id, index: drag.index, ...moved });
    }
  }

  protected onLightUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    this.drag = null;
    const done = this.dragged();
    this.dragged.set(null);
    const from = drag.light.places[drag.index];
    if (from && done && (done.x !== from.x || done.y !== from.y || done.width !== from.width || done.depth !== from.depth)) {
      this.store.setStage(withPlace(this.store.stage(), done, { x: done.x, y: done.y, width: done.width, depth: done.depth }));
    }
  }

  /** A double click on a light: its faders to full; when they are at full already, back to zero. */
  protected onLightDouble(light: StageLight): void {
    const channels = lightChannels(light);
    const own = this.store.channels();
    const level = channels.every((channel) => own[channel - 1] === MAX_LEVEL) ? 0 : MAX_LEVEL;
    for (const channel of channels) this.store.setChannel(channel, level);
  }

  /**
   * Enter or Space chooses the light, Esc lets it go. While Edit is lit the arrow keys move the place
   * by half a square (with Shift two), and Delete takes it off the plan (the light stays in the patch).
   */
  protected onLightKey(event: KeyboardEvent, item: ShownLight): void {
    const at = { id: item.light.id, index: item.index };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.chosen.set(at);
      return;
    }
    if (event.key === 'Escape') {
      this.chosen.set(null);
      return;
    }
    if (!this.editing()) return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.store.setStage(withoutPlace(this.store.stage(), at));
      this.chosen.set({ id: item.light.id, index: null });
      this.told.set(offSentence(item.light, item.light.places.length - 1));
      return;
    }

    const place = item.light.places[item.index];
    const step = event.shiftKey ? 4 * SNAP : SNAP;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (!move || !place) return;
    event.preventDefault();
    this.chosen.set(at);
    // a square light moves by whole squares, staying on the lines of the grid
    const grid = place.shape === 'square' && place.angle % 90 === 0 ? 2 : 1;
    const spot = keptOn(this.store.stage(), place.x + move[0] * grid, place.y + move[1] * grid, place);
    this.store.setStage(withPlace(this.store.stage(), at, spot));
  }

  /** One square of the plan, in pixels as it is drawn now. */
  private square(): number {
    return this.planBox().nativeElement.getBoundingClientRect().width / this.totalWidth();
  }

  // Where on the place the pointer is: on an edge, on a corner or in the middle.
  private zoneOf(event: PointerEvent, place: StagePlace): LightZone {
    const fixture = (event.currentTarget as HTMLElement).querySelector('.fixture');
    const square = this.square();
    if (!fixture || !(square > 0)) return { x: 0, y: 0 };
    const box = fixture.getBoundingClientRect();
    const inset = place.shape === 'square' ? SQUARE_INSET : ROUND_INSET;
    return zoneAt(
      place.angle,
      place.width - inset,
      place.depth - inset,
      (event.clientX - (box.left + box.width / 2)) / square,
      (event.clientY - (box.top + box.height / 2)) / square,
      EDGE_PIXELS / square,
    );
  }

  // A place at its new size, kept on the plan by the rules of its shape.
  private sized(place: StagePlace, size: Pick<StagePlace, 'x' | 'y' | 'width' | 'depth'>): Omit<Dragged, 'id' | 'index'> {
    return { ...keptOn(this.store.stage(), size.x, size.y, { ...place, ...size }), width: size.width, depth: size.depth };
  }
}

/** True when two looks of a light show the same on the plan. */
function sameLook(a: ReturnType<typeof lookOf>, b: ReturnType<typeof lookOf>): boolean {
  return (
    a.level === b.level &&
    a.cells.length === b.cells.length &&
    a.cells.every((cell, index) => {
      const other = b.cells[index];
      return cell.brightness === other.brightness && cell.glow === other.glow && cell.lens === other.lens;
    })
  );
}

/** The beam of a light with pan and tilt (see ShownLight.beam); null for a light without. */
function beamOf(
  light: StageLight,
  type: FixtureType | undefined,
  output: readonly number[],
  glow: string | undefined,
  lit: boolean,
): ShownLight['beam'] {
  const axes = panTiltOf(light, type);
  if (!axes) return null;
  const { x: pan, y: tilt } = positionOf(axes, output);
  return {
    turn: 90 + (pan - 0.5) * BEAM_PAN_DEGREES,
    length: BEAM_SHORTEST + tilt * (BEAM_LONGEST - BEAM_SHORTEST),
    color: lit && glow ? glow : '160 168 180',
    dark: !lit,
  };
}
