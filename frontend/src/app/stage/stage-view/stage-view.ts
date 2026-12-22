import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { DeskSettings } from '../../desk/desk-settings';
import { DeskStore } from '../../desk/desk-store';
import { FixtureType, LIGHT_MAX_PLACES, MAX_LEVEL, SQUARE_METERS, STAGE_BACK_ROOM, STAGE_FRONT_ROOM, STAGE_SIDE_ROOM, StageLight, StagePlace } from '../../desk/desk-types';
import {
  LightZone,
  PlaceRef,
  SNAP,
  channelRange,
  cursorOf,
  hasPlace,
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
  withoutPlaces,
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
import { MeasuredWidth } from '../../shared/measured-width';
import { StagePanel } from '../stage-panel/stage-panel';
import { beamWayOf } from '../stage-beam';
import { StageStack } from '../stage-stack/stage-stack';
import { Picked3d, Stage3d } from '../stage-3d/stage-3d';
import { LiveLight, linearOf } from '../three-d/rig3d';
import { placedOnTruss, slidAlong } from '../three-d/rig-edit';

/** A round light is a little smaller than its squares, a square one a hair, so that the grid shows between lights. */
const ROUND_INSET = 0.1;
const SQUARE_INSET = 0.08;

/** How near to the edge of a light the pointer resizes it instead of moving it, in pixels (at most a quarter of the light). */
const EDGE_PIXELS = 9;

/** How far a pointer goes before a press beside the lights draws a frame, or a press on one of several chosen moves them, in pixels. */
const DRAG_PIXELS = 4;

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
   * its pan as it hangs and faces here (stage-beam.ts) and longer the more it tilts, in its color;
   * dashed while it gives no light. Null for others.
   */
  readonly beam: { readonly turn: number; readonly length: number; readonly color: string; readonly dark: boolean } | null;
  readonly title: string;
}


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
 * (the arrow keys move the chosen one, Delete takes it off the plan). Several lights are chosen
 * together by Ctrl (⌘ on a Mac) and a click, which adds a light or takes it out again, or by a frame
 * drawn over the plan from beside the lights: the panel then sets a color for all of them, or in Edit
 * their shape, size and turn; a drag of one of them moves all of them, and so do the arrow keys. The
 * plan belongs to the project; like everything stored, it cannot change while the stack is live.
 */
@Component({
  host: {
    '[class.editing]': 'editing()',
    '[class.no-panel]': '!panelShown()',
    '[class.no-stack]': '!settings.stageStack()',
  },
  imports: [FixturePanel, LampButton, MeasuredWidth, Stage3d, StagePanel, StageStack],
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

  /** True while the Stage view shows the stage in 3D instead of the plan seen from above. */
  protected readonly threeD = computed(() => this.settings.stageThreeD() && this.store.stageKnown());

  /** The light panel at the right: as the key Light says, and always while Edit is lit (Edit works in it). */
  protected readonly panelShown = computed(() => this.settings.stagePanel() || this.editing());

  /** The light that is chosen, and the place of it chosen on the plan; null for none (and while several are). */
  protected readonly chosen = signal<StageChoice | null>(null);

  /** The truss chosen in Edit, by its id: the panel shows it, the 3D view outlines it; null for none. */
  protected readonly chosenTruss = signal<number | null>(null);

  /** The places chosen together, by Ctrl and a click or by a frame: two or more; empty while one or none is. */
  protected readonly many = signal<readonly PlaceRef[]>([]);

  /** The places chosen together that the plan still has: two or more, else none. */
  protected readonly manyNow = computed(() => {
    const lights = this.store.stage().lights;
    const kept = this.many().filter((ref) => (lights.find((light) => light.id === ref.id)?.places.length ?? 0) > ref.index);
    return kept.length > 1 ? kept : [];
  });

  /** The frame being drawn over the plan, in per cent of the plan; null while none is. */
  protected readonly frame = signal<{ left: number; top: number; width: number; height: number } | null>(null);
  /** The places in the frame while it is drawn (with those chosen before, when Ctrl was held); null while none is. */
  private readonly framed = signal<readonly PlaceRef[] | null>(null);
  private framing: { pointer: number; startX: number; startY: number; keep: readonly PlaceRef[]; moved: boolean } | null = null;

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

  // The places being dragged (one by its middle, an edge or a corner; several chosen together by the middle
  // of one of them): the plan gets them once they are let go.
  private readonly dragged = signal<readonly Dragged[]>([]);
  private drag: {
    pointer: number;
    startX: number;
    startY: number;
    light: StageLight;
    index: number;
    zone: LightZone;
    /** The places that move with it, it among them; empty when it moves or is sized alone. */
    group: readonly PlaceRef[];
    moved: boolean;
  } | null = null;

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

  /**
   * The trusses on the plan, under the lights: a bar of lattice as long as the truss (a square for an upright one), at its
   * middle, turned as it is; the one chosen in Edit in amber.
   */
  protected readonly trussesShown = computed(() =>
    (this.store.stage().trusses ?? []).map((truss) => ({
      id: truss.id,
      name: truss.name || `Truss ${truss.id}`,
      left: ((truss.x + STAGE_SIDE_ROOM) / this.totalWidth()) * 100,
      top: ((truss.y + STAGE_BACK_ROOM) / this.totalDepth()) * 100,
      // a truss of 29 cm: about 0.6 of a square across, its length in squares
      length: truss.support === 'upright' ? 0.6 : truss.length / SQUARE_METERS,
      angle: truss.angle,
      upright: truss.support === 'upright',
      chosen: this.editing() && this.chosenTruss() === truss.id,
    })),
  );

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

    // the copies the console's presets started run on lights of their own, as fast as their effect: they flashed on the
    // plan and in 3D at their real rate
    for (const live of this.store.liveEffects()) {
      const effect = this.store.effects().find((each) => each.number === live.effect);
      const hertz = effect ? flashesPerSecond(effect, this.store.bpm()) : 0;
      if (hertz <= 0) continue;
      for (const id of live.lights) flashing.set(id, Math.max(hertz, flashing.get(id) ?? 0));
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
    this.followWhileFlashing(flashing);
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
      const count = Math.max(1, look.cells.length);
      const copies = light.places.length;
      const title =
        `${light.name || 'A light'}: ${light.channels.length === 1 ? 'channel' : 'channels'} ${channelRange(light)}` +
        (strobe ? `; ${strobe.label.toLowerCase()}${hertz === null ? '' : `, ${hertz} Hz`}` : '');

      return light.places.map((own, index): ShownLight => {
        const moved = dragged.find((each) => each.id === light.id && each.index === index);
        const at: StagePlace = moved ? { ...own, ...moved } : own;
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
          // turned as it hangs and faces here: each place its own
          beam: beamOf(light, type, output, look.cells[0]?.glow, lit, at),
          title: copies > 1 ? `${title} (${index + 1} of ${copies} on the plan)` : title,
        };
      });
    });
  });

  /**
   * The light of each light for the 3D view, by its id: the colors of its cells, a device's level, a head's pan and tilt.
   * A light that flashes in an effect changes as on the plan, at most 3 flashes a second.
   */
  protected readonly live3d = computed<ReadonlyMap<number, LiveLight>>(() => {
    const output = this.store.output();
    const plan = this.store.stage();
    const flashing = this.effectFlashes();
    this.followWhileFlashing(flashing);
    const now = performance.now();
    const live = new Map<number, LiveLight>();
    for (const light of plan.lights) {
      if (light.places.length === 0) continue;
      const type = typeOf(plan, light);
      const lookNow = () => lookOf(light, output, type ? { color: wheelColorOf(light, type, output), dark: shutterClosed(light, type, output) } : {});
      const effectHertz = flashing.get(light.id);
      const fast = effectHertz !== undefined && effectHertz > MAX_SHOWN_FLASHES;
      const look = effectHertz === undefined ? lookNow() : this.heldLook(light.id, now, fast ? 1000 : EFFECT_LOOK_MS, lookNow);
      const axes = panTiltOf(light, type);
      const position = axes ? positionOf(axes, output) : null;
      live.set(light.id, {
        cells: look.cells.map(linearOf),
        level: look.level / 255,
        pan: position?.x ?? null,
        tilt: position?.y ?? null,
      });
    }
    return live;
  });

  /** The places chosen, for the 3D view: those chosen together, the place chosen, or every place of the light chosen. */
  protected readonly chosenPlaces = computed<readonly PlaceRef[]>(() => {
    const many = this.manyNow();
    if (many.length > 0) return many;
    const chosen = this.chosen();
    if (!chosen) return [];
    if (chosen.index !== null) return [{ id: chosen.id, index: chosen.index }];
    const light = this.store.stage().lights.find((each) => each.id === chosen.id);
    return light ? light.places.map((_, index) => ({ id: chosen.id, index })) : [];
  });

  /** A click in the 3D view: the light under it chosen alone, or added (or taken out) with Ctrl; beside the lights none. */
  protected onPicked3d(picked: Picked3d): void {
    if (picked.at === null) {
      if (!picked.add) this.select([]);
      return;
    }
    if (picked.add) this.toggle(picked.at);
    else this.select([picked.at]);
  }

  /** A light of the panel dropped in the 3D view: it stands there too (on the truss it was dropped on), and that place is chosen. */
  protected onDropped3d(drop: { readonly id: number; readonly x: number; readonly y: number; readonly truss: number | null }): void {
    const plan = this.store.stage();
    const light = plan.lights.find((each) => each.id === drop.id);
    if (!light) return;
    if (light.places.length >= LIGHT_MAX_PLACES) {
      this.told.set(`${light.name || 'The light'} stands at ${LIGHT_MAX_PLACES} places already: a light can stand at no more.`);
      return;
    }
    const place = newPlace(light, drop.x, drop.y);
    const kept = { ...place, ...keptOn(plan, drop.x, drop.y, place) };
    const truss = (plan.trusses ?? []).find((each) => each.id === drop.truss);
    this.store.setStage(withPlaceAdded(plan, drop.id, truss ? placedOnTruss(plan, kept, truss) : kept));
    this.chosen.set({ id: drop.id, index: light.places.length });
    this.told.set(placedSentence(light, light.places.length + 1));
  }

  /** A frame drawn in the 3D view: the lights in it chosen (with those chosen before, with Ctrl). */
  protected onFramed3d(framed: { readonly places: readonly PlaceRef[]; readonly add: boolean }): void {
    const keep = framed.add ? this.current() : [];
    this.select([...keep, ...framed.places.filter((place) => !hasPlace(keep, place))]);
  }

  // The look a light shows: a new one at once, and then for `hold` milliseconds whatever comes in
  // between. The time starts when the look changes, not every `hold` milliseconds: a short flash
  // of an effect then always shows, as long as it comes `hold` after the one before.
  // While a light flashes in an effect, the plan is worked out again at every playback message, also one that changes
  // nothing of what goes out (the page keeps such a list as it was): its held look must end on time.
  private followWhileFlashing(flashing: ReadonlyMap<number, number>): void {
    if (flashing.size > 0) this.store.playback();
  }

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
    else if (this.editing() && this.threeD())
      parts.push(
        'Drag a light of the patch into the view, onto the floor or a truss. A chosen light or truss has handles: drag the amber ring across to turn it, the teal ring up or down to point it, a colored arrow to move it only that way, its middle to move it freely (a light on a truss along it). Double click a light to light it or put it out. The panel has the rest.',
      );
    else if (this.editing())
      parts.push(
        'Drag the lights of the patch onto the plan; drag one there to move it, an edge or a corner to size it, double click it to light it or put it out; Ctrl and a click, or a frame, chooses several.',
      );
    else if (this.threeD())
      parts.push('Drag to turn the view, right drag to move it, the wheel to zoom; click a light for its faders, double click for all of them up or down; Ctrl and a click, or Shift and a drag, chooses several.');
    else parts.push('Click a light for its faders, double click for all of them up or down; Ctrl and a click, or a frame, chooses several.');
    return parts.join(' ');
  });

  /** The cursor over a light: in Edit, as the pointer stands on it; otherwise a hand that chooses. */
  protected cursorOver(item: ShownLight): string {
    if (!this.editing()) return 'pointer';
    const hover = this.hover();
    return hover?.key === item.key ? hover.cursor : 'move';
  }

  /** True when the place is the chosen one, or one of several chosen; while no place is chosen, every place of the chosen light. */
  protected isChosen(item: ShownLight): boolean {
    const at = { id: item.light.id, index: item.index };
    const framed = this.framed();
    if (framed) return hasPlace(framed, at);
    if (hasPlace(this.manyNow(), at)) return true;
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

  /**
   * A press on the plan beside the lights: no light is chosen any more (with Ctrl, those chosen stay), and a
   * drag from there draws a frame, which chooses the lights whose middle is in it.
   */
  protected onPlanDown(event: PointerEvent): void {
    if (event.button !== 0 || (event.target as Element).closest('.light')) return;
    const adding = event.ctrlKey || event.metaKey;
    if (!adding) this.select([]);
    this.framing = { pointer: event.pointerId, startX: event.clientX, startY: event.clientY, keep: adding ? this.current() : [], moved: false };
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
  }

  protected onPlanMove(event: PointerEvent): void {
    const framing = this.framing;
    if (!framing || event.pointerId !== framing.pointer) return;
    if (!framing.moved && Math.hypot(event.clientX - framing.startX, event.clientY - framing.startY) < DRAG_PIXELS) return;
    framing.moved = true;
    const box = this.planBox().nativeElement.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return;
    const across = (x: number) => Math.min(box.width, Math.max(0, x - box.left));
    const down = (y: number) => Math.min(box.height, Math.max(0, y - box.top));
    const left = across(Math.min(framing.startX, event.clientX));
    const right = across(Math.max(framing.startX, event.clientX));
    const top = down(Math.min(framing.startY, event.clientY));
    const bottom = down(Math.max(framing.startY, event.clientY));
    this.frame.set({
      left: (left / box.width) * 100,
      top: (top / box.height) * 100,
      width: ((right - left) / box.width) * 100,
      height: ((bottom - top) / box.height) * 100,
    });
    const square = box.width / this.totalWidth();
    const inside = this.store.stage().lights.flatMap((light) =>
      light.places.flatMap((place, index) => {
        const x = (place.x + STAGE_SIDE_ROOM) * square;
        const y = (place.y + STAGE_BACK_ROOM) * square;
        return x >= left && x <= right && y >= top && y <= bottom ? [{ id: light.id, index }] : [];
      }),
    );
    this.framed.set([...framing.keep, ...inside.filter((place) => !hasPlace(framing.keep, place))]);
  }

  /** The frame let go: the lights in it are chosen (with those chosen before, when Ctrl was held). */
  protected onPlanUp(event: PointerEvent): void {
    const framing = this.framing;
    if (!framing || event.pointerId !== framing.pointer) return;
    this.framing = null;
    const framed = this.framed();
    this.frame.set(null);
    this.framed.set(null);
    if (framing.moved && framed && event.type !== 'pointercancel') this.select(framed);
  }

  /** The panel's choice of several places, or none: kept as the plan's. */
  protected onMany(places: readonly PlaceRef[]): void {
    this.select(places);
  }

  // These places chosen: one is the chosen light, two or more are chosen together, none is nothing chosen.
  private select(places: readonly PlaceRef[]): void {
    const unique = places.filter((place, at) => places.findIndex((other) => other.id === place.id && other.index === place.index) === at);
    this.many.set(unique.length > 1 ? unique : []);
    this.chosen.set(unique.length === 1 ? { id: unique[0].id, index: unique[0].index } : null);
  }

  // The places chosen now: those chosen together, or the place of the light chosen.
  private current(): readonly PlaceRef[] {
    const many = this.manyNow();
    if (many.length > 0) return many;
    const chosen = this.chosen();
    return chosen && chosen.index !== null ? [{ id: chosen.id, index: chosen.index }] : [];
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

  /**
   * A light is chosen by a press on it; with Ctrl (⌘) it joins those chosen, or leaves them. While Edit is lit,
   * the place is dragged by its middle, or sized by an edge; one of several chosen together moves all of them
   * by its middle (a click without a drag chooses it alone).
   */
  protected onLightDown(event: PointerEvent, item: ShownLight): void {
    if (event.button !== 0) return;
    const at = { id: item.light.id, index: item.index };
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.toggle(at);
      return;
    }
    const group = hasPlace(this.manyNow(), at) ? this.manyNow() : [];
    if (!this.editing() || group.length === 0) {
      this.select([at]);
      if (!this.editing()) return;
    }

    event.preventDefault();
    const element = event.currentTarget as HTMLElement;
    element.setPointerCapture?.(event.pointerId);
    element.focus({ preventScroll: true });
    const zone = this.zoneOf(event, item.light.places[item.index]);
    // by an edge or a corner one place is sized: it alone is chosen then
    const moving = zone.x === 0 && zone.y === 0 ? group : [];
    if (group.length > 0 && moving.length === 0) this.select([at]);
    this.drag = {
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      light: item.light,
      index: item.index,
      zone,
      group: moving,
      moved: false,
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
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_PIXELS) return;
    drag.moved = true;

    const square = this.square();
    if (!(square > 0)) return;
    const dx = (event.clientX - drag.startX) / square;
    const dy = (event.clientY - drag.startY) / square;
    const plan = this.store.stage();
    let next: Dragged[];
    if (drag.group.length > 0) {
      // several chosen together: each moves as far, kept on the grid of its own shape
      next = drag.group.flatMap((ref) => {
        const from = plan.lights.find((light) => light.id === ref.id)?.places[ref.index];
        return from ? [{ ...ref, ...keptOn(plan, from.x + dx, from.y + dy, from), width: from.width, depth: from.depth }] : [];
      });
    } else {
      const from = drag.light.places[drag.index];
      if (!from) return;
      const moved =
        drag.zone.x === 0 && drag.zone.y === 0
          ? { ...keptOn(plan, from.x + dx, from.y + dy, from), width: from.width, depth: from.depth }
          : this.sized(from, resizedPlace(from, drag.zone, dx, dy));
      next = [{ id: drag.light.id, index: drag.index, ...moved }];
    }
    if (!sameDragged(this.dragged(), next)) this.dragged.set(next);
  }

  protected onLightUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    this.drag = null;
    const done = this.dragged();
    this.dragged.set([]);
    // one of several chosen, clicked without a drag: it alone is chosen
    if (drag.group.length > 0 && !drag.moved) {
      this.select([{ id: drag.light.id, index: drag.index }]);
      return;
    }
    const plan = this.store.stage();
    const changed = done.filter((each) => {
      const from = plan.lights.find((light) => light.id === each.id)?.places[each.index];
      return from && (each.x !== from.x || each.y !== from.y || each.width !== from.width || each.depth !== from.depth);
    });
    if (changed.length === 0) return;
    // all of them in one change of the plan: one step of Undo
    this.store.setStage({
      ...plan,
      lights: plan.lights.map((light) =>
        changed.some((each) => each.id === light.id)
          ? {
              ...light,
              places: light.places.map((place, index) => {
                const each = changed.find((one) => one.id === light.id && one.index === index);
                // a place on a truss slides along it, as far beside it as it was (on an upright one it stays)
                return each ? slidAlong(plan, { ...place, width: each.width, depth: each.depth }, each.x, each.y) : place;
              }),
            }
          : light,
      ),
    });
  }

  /** A double click on a light: its faders to full; when they are at full already, back to zero. */
  protected onLightDouble(light: StageLight): void {
    const channels = lightChannels(light);
    const own = this.store.channels();
    const level = channels.every((channel) => own[channel - 1] === MAX_LEVEL) ? 0 : MAX_LEVEL;
    for (const channel of channels) this.store.setChannel(channel, level);
  }

  /**
   * Enter or Space chooses the light (with Ctrl it joins those chosen, or leaves them), Esc lets them go. While
   * Edit is lit the arrow keys move the place by half a square (with Shift two), and Delete takes it off the
   * plan (the light stays in the patch); one of several chosen together moves and goes with all of them.
   */
  protected onLightKey(event: KeyboardEvent, item: ShownLight): void {
    const at = { id: item.light.id, index: item.index };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) this.toggle(at);
      else this.select([at]);
      return;
    }
    if (event.key === 'Escape') {
      this.select([]);
      return;
    }
    if (!this.editing()) return;
    const group = hasPlace(this.manyNow(), at) ? this.manyNow() : [];
    if (group.length > 0) {
      this.onGroupKey(event, group);
      return;
    }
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
    this.select([at]);
    // a square light moves by whole squares, staying on the lines of the grid
    const grid = place.shape === 'square' && place.angle % 90 === 0 ? 2 : 1;
    // any way, as the arrows of the 3D view: a place on a truss stays fixed to it, beside it as on an arm
    const spot = keptOn(this.store.stage(), place.x + move[0] * grid, place.y + move[1] * grid, place);
    this.store.setStage(withPlace(this.store.stage(), at, spot));
  }

  // The arrow keys and Delete for several places chosen together: all of them move as far, or go off the plan.
  private onGroupKey(event: KeyboardEvent, group: readonly PlaceRef[]): void {
    const plan = this.store.stage();
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.store.setStage(withoutPlaces(plan, group));
      this.select([]);
      this.told.set(`${group.length} places are off the plan; their lights stay in the patch.`);
      return;
    }
    const places = group.flatMap((ref) => {
      const place = plan.lights.find((light) => light.id === ref.id)?.places[ref.index];
      return place ? [{ ref, place }] : [];
    });
    // a square light moves by whole squares, staying on the lines of the grid: with one among them, all go so far
    const grid = places.some(({ place }) => place.shape === 'square' && place.angle % 90 === 0) ? 2 : 1;
    const step = (event.shiftKey ? 4 * SNAP : SNAP) * grid;
    const move = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[
      event.key
    ];
    if (!move) return;
    event.preventDefault();
    this.store.setStage({
      ...plan,
      lights: plan.lights.map((light) =>
        group.some((ref) => ref.id === light.id)
          ? {
              ...light,
              places: light.places.map((place, index) =>
                hasPlace(group, { id: light.id, index }) ? { ...place, ...keptOn(plan, place.x + move[0], place.y + move[1], place) } : place,
              ),
            }
          : light,
      ),
    });
  }

  // Ctrl and a click on a place: it joins those chosen, or leaves them.
  private toggle(at: PlaceRef): void {
    const now = this.current();
    this.select(hasPlace(now, at) ? now.filter((ref) => ref.id !== at.id || ref.index !== at.index) : [...now, at]);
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

/** True when two drags stand where the other stands, at the same size. */
function sameDragged(a: readonly Dragged[], b: readonly Dragged[]): boolean {
  return (
    a.length === b.length &&
    a.every((one, index) => {
      const other = b[index];
      return one.id === other.id && one.index === other.index && one.x === other.x && one.y === other.y && one.width === other.width && one.depth === other.depth;
    })
  );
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

/** The beam of a light with pan and tilt at one of its places (see ShownLight.beam); null for a light without. */
function beamOf(
  light: StageLight,
  type: FixtureType | undefined,
  output: readonly number[],
  glow: string | undefined,
  lit: boolean,
  place: StagePlace,
): ShownLight['beam'] {
  const way = beamWayOf(light, type, output, place);
  return way && { ...way, color: lit && glow ? glow : '160 168 180', dark: !lit };
}
