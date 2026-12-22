import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DeskStore } from '../../desk/desk-store';
import { NO_LIMIT, StageLight } from '../../desk/desk-types';
import { channelField, channelFromText, universeOf } from '../../desk/universes';
import { typeOf } from '../../fixtures/fixtures';
import {
  DimmerPlace,
  LIGHT_TYPES,
  LightType,
  MAX_CELLS,
  MAX_LETTERS,
  WARM_WHITE,
  channelRange,
  formOf,
  hasCells,
  lettersOf,
  usesOwnColor,
} from '../../stage/stage-lights';
import { MARK_COLORS, markOf } from '../patch';
import { PatchState } from '../patch-state';
import { NumberField } from '../../shared/number-field';

/**
 * The light chosen on the map of the Patch view, in a bar as wide as the view: its name, what it is
 * (the mode of a light of a library; the kind, dimmer and cells of a generic one), its address, its
 * color on the map, its gel and its limit, how often it stands on the plan, a copy of it after it,
 * and the key that takes it out of the patch. And what the last change did, or why it was not done.
 */
@Component({
  imports: [NumberField, RouterLink],
  selector: 'lm-patch-light',
  styleUrl: './patch-light.css',
  templateUrl: './patch-light.html',
})
export class PatchLight {
  protected readonly state = inject(PatchState);
  protected readonly store = inject(DeskStore);

  protected readonly marks = MARK_COLORS;
  protected readonly kinds = LIGHT_TYPES;
  protected readonly maxCells = MAX_CELLS;
  protected readonly maxLetters = MAX_LETTERS;
  protected readonly noLimit = NO_LIMIT;
  protected readonly warmWhite = WARM_WHITE;
  protected readonly hasCells = hasCells;

  protected readonly light = this.state.chosen;
  private readonly injector = inject(Injector);
  /** The field of the channels as letters, while it shows. */
  private readonly lettersField = viewChild<ElementRef<HTMLInputElement>>('lettersField');
  /**
   * True once "Channels as letters" is chosen for the chosen light: its field then shows also while its letters
   * make a kind of their own (RGBW), so that they can be typed over. Another light chosen starts without it.
   */
  private readonly asLetters = linkedSignal({
    source: () => this.light()?.id ?? null,
    computation: () => false,
  });
  /** The kind of light of a library the chosen light is; undefined for a generic one. */
  /** A moving head: which of its pan and tilt it has, for their limits; null for a light without either. */
  protected readonly axes = computed(() => {
    const light = this.light();
    if (!light) return null;
    const pan = light.channels.includes('P');
    const tilt = light.channels.includes('T');
    return pan || tilt ? { pan, tilt } : null;
  });

  protected readonly libraryType = computed(() => {
    const light = this.light();
    return light ? typeOf(this.store.stage(), light) : undefined;
  });
  /** The chosen light as the form of a generic light shows it. */
  protected readonly form = computed(() => {
    const light = this.light();
    if (!light) return null;
    const form = formOf(light.channels);
    return this.asLetters() ? { ...form, type: 'letters' as const } : form;
  });
  /** True when the chosen light takes its color from its gel: no color channels, but light. */
  protected readonly ownColor = computed(() => {
    const light = this.light();
    return light ? usesOwnColor(light.channels) : false;
  });

  /** The modes of the chosen light of a library, read from the lists: empty until they have come. */
  protected readonly modes = signal<
    readonly { readonly name: string; readonly channels: number }[]
  >([]);

  constructor() {
    // The modes of the chosen light of a library, read from the lists once it is chosen.
    effect(() => {
      const type = this.libraryType();
      this.modes.set(type ? [{ name: type.mode, channels: type.channels.length }] : []);
      if (!type) return;
      this.state
        .fixture(type.source)
        .then((fixture) => {
          if (this.libraryType()?.source !== type.source) return;
          this.modes.set(
            fixture.modes.map((mode) => ({ name: mode.name, channels: mode.channels.length })),
          );
        })
        .catch(() => undefined); // a light no list has any more: it keeps the one mode it has
    });
  }

  /** "30 to 41 (U1)": the channels it covers, after its address. */
  protected range(light: StageLight): string {
    return channelRange(light);
  }

  /** The address as its field shows it: "113 U2" in a project of several universes, "113" in one of one. */
  protected addressField(light: StageLight): string {
    return channelField(light.address, this.store.universes());
  }

  protected markOf(light: StageLight): number {
    return markOf(light);
  }

  /** "On the plan 2×", or "Not on the plan". */
  protected placed(light: StageLight): string {
    const count = light.places.length;
    return count === 0 ? 'Not on the plan' : count === 1 ? 'On the plan' : `On the plan ${count}×`;
  }

  protected rename(light: StageLight, event: Event): void {
    const field = event.target as HTMLInputElement;
    const name = field.value.trim().slice(0, 24);
    field.value = name;
    this.state.change(light, { name });
  }

  /** A typed address: "113 U2", or "113" in the universe the light is in. One that names no channel, or where the light does not fit, leaves it where it is. */
  protected setAddress(light: StageLight, event: Event): void {
    const field = event.target as HTMLInputElement;
    const typed = channelFromText(
      field.value,
      this.store.channelCount(),
      universeOf(light.address),
    );
    if (typed === null || !this.state.move(light, typed)) field.value = this.addressField(light);
  }

  // A choice the patch refused shows what the light has again: Mode, Kind, Dimmer and Cells kept showing it.
  protected setMode(light: StageLight, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const type = this.libraryType();
    if (!type) return;
    void this.state.remode(light, type, select.value).then((changed) => {
      if (!changed) select.value = type.mode;
    });
  }

  protected setKind(light: StageLight, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const type = select.value as LightType;
    this.asLetters.set(type === 'letters');
    if (type !== 'letters') {
      if (!this.state.regeneric(light, type)) {
        select.value = formOf(light.channels).type;
        this.asLetters.set(false);
      }
      return;
    }
    // the light keeps its channels until others are typed: the field shows them, with the cursor in it
    afterNextRender(() => this.lettersField()?.nativeElement.focus(), { injector: this.injector });
  }

  protected setDimmer(light: StageLight, event: Event): void {
    const form = formOf(light.channels);
    const select = event.target as HTMLSelectElement;
    if (!this.state.regeneric(light, form.type, select.value as DimmerPlace)) select.value = form.dimmer;
  }

  protected setCells(light: StageLight, event: Event): void {
    const field = event.target as HTMLInputElement;
    const cells = Math.min(MAX_CELLS, Math.max(1, Math.round(Number(field.value)) || 1));
    field.value = String(cells);
    if (!this.state.regeneric(light, formOf(light.channels).type, undefined, cells)) field.value = String(formOf(light.channels).cells);
  }

  protected setLetters(light: StageLight, event: Event): void {
    const field = event.target as HTMLInputElement;
    const letters = lettersOf({ type: 'letters', dimmer: 'none', cells: 1 }, field.value);
    field.value = letters || light.channels;
    if (letters && letters !== light.channels) this.state.rechannel(light, letters, null);
  }

  protected setColor(light: StageLight, event: Event): void {
    this.state.change(light, { color: (event.target as HTMLInputElement).value.toLowerCase() });
  }

  protected setLimit(light: StageLight, event: Event): void {
    const field = event.target as HTMLInputElement;
    const limit = Math.min(NO_LIMIT, Math.max(1, Math.round(Number(field.value)) || NO_LIMIT));
    field.value = String(limit);
    this.state.change(light, { limit });
  }

  /**
   * A limit of its pan or tilt, 0 to 100 per cent: a lower limit no higher than the upper one, an upper one no
   * lower than the lower one.
   */
  protected setAxis(
    light: StageLight,
    key: 'panLow' | 'panHigh' | 'tiltLow' | 'tiltHigh',
    event: Event,
  ): void {
    const field = event.target as HTMLInputElement;
    const low = key.endsWith('Low');
    const typed = Math.round(Number(field.value));
    let value = Math.min(
      NO_LIMIT,
      Math.max(0, Number.isFinite(typed) && field.value.trim() !== '' ? typed : low ? 0 : NO_LIMIT),
    );
    if (key === 'panLow') value = Math.min(value, light.panHigh ?? NO_LIMIT);
    if (key === 'panHigh') value = Math.max(value, light.panLow ?? 0);
    if (key === 'tiltLow') value = Math.min(value, light.tiltHigh ?? NO_LIMIT);
    if (key === 'tiltHigh') value = Math.max(value, light.tiltLow ?? 0);
    field.value = String(value);
    this.state.change(light, { [key]: value });
  }

  /** Where its pan or its tilt rests, 0 to 100 per cent; an empty field puts it back at 0, the edge. */
  protected setHome(light: StageLight, key: 'homePan' | 'homeTilt', event: Event): void {
    const field = event.target as HTMLInputElement;
    const typed = Math.round(Number(field.value));
    const value = Math.min(NO_LIMIT, Math.max(0, Number.isFinite(typed) && field.value.trim() !== '' ? typed : 0));
    field.value = String(value);
    this.state.change(light, { [key]: value });
  }

  /** A tick of how the head's own channels take its pan and tilt: Invert pan, Invert tilt, Swap. */
  protected setTurn(light: StageLight, key: 'panInvert' | 'tiltInvert' | 'swapPanTilt', event: Event): void {
    this.state.change(light, { [key]: (event.target as HTMLInputElement).checked || undefined });
  }

  protected setMark(light: StageLight, mark: number): void {
    this.state.change(light, { mark });
  }
}
