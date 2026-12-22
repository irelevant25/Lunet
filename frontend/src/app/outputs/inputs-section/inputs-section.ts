import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { InputKind, InputPlan, InputView, MAX_INPUTS, MAX_SACN_UNIVERSE } from '../../desk/desk-types';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { NumberField } from '../../shared/number-field';
import { portAddress, portAddressParts } from '../outputs';
import { inputRemarks, inputSaid, withInput, withNewInput, withoutInput } from '../inputs';

/** How often the section asks whether levels come, while it is shown. */
const READ_EVERY_MS = 2000;

/** The most each part of a Port-Address can be. */
const PART_MAX = { net: 127, subNet: 15, universe: 15 } as const;
type Part = keyof typeof PART_MAX;

const KIND_LABELS: Readonly<Record<InputKind, string>> = { artnet: 'Art-Net', sacn: 'sACN' };

/**
 * The inputs of the project on the Outputs tab (the review's O17): what another console, a house desk or a guest's,
 * sends by Art-Net or sACN into a universe of the project, where it mixes with the desk's light, the higher level wins.
 * Each line says whether levels come and from whom; the list is the project's, one step of Undo a change.
 */
@Component({
  selector: 'lm-inputs-section',
  imports: [LampButton, NumberField],
  templateUrl: './inputs-section.html',
  styleUrl: './inputs-section.css',
})
export class InputsSection {
  protected readonly store = inject(DeskStore);

  /** True while the panel around waits for the desk program: no change meanwhile. */
  readonly locked = input(false);

  protected readonly maxInputs = MAX_INPUTS;
  protected readonly maxUniverse = MAX_SACN_UNIVERSE;

  /** The inputs as the desk program said them last. */
  protected readonly views = signal<readonly InputView[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly addKind = signal<InputKind>('artnet');

  protected readonly plans = computed(() => this.views().map((view) => view.plan));
  protected readonly full = computed(() => this.views().length >= MAX_INPUTS);
  protected readonly remarks = computed(() =>
    inputRemarks(this.plans(), this.store.outputs(), this.store.universes()),
  );

  constructor() {
    // Once the page is connected to the desk program, and again when the connection comes back; then every few
    // seconds, for whether levels come.
    effect(() => {
      if (!this.store.online()) return;
      untracked(() => void this.read());
    });
    const timer = setInterval(() => {
      if (this.store.online()) void this.read();
    }, READ_EVERY_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected kindLabel(kind: InputKind): string {
    return KIND_LABELS[kind];
  }

  protected said(plan: InputPlan): string {
    return inputSaid(plan);
  }

  /** The universes an input can go into: those of the project, and the one it goes into now if the project has fewer. */
  protected universeChoices(plan: InputPlan): number[] {
    const count = Math.max(this.store.universes(), plan.universe);
    return Array.from({ length: count }, (_, index) => index + 1);
  }

  protected part(plan: InputPlan, which: Part): number {
    return portAddressParts(plan.address)[which];
  }

  protected partMax(which: Part): number {
    return PART_MAX[which];
  }

  /** What comes, as a line says it under its lamp. */
  protected detail(view: InputView): string {
    if (view.problem) return view.problem;
    if (view.receiving) return `From ${view.from ?? 'a sender'}`;
    return view.from ? `Quiet. Last from ${view.from}` : 'Nothing has come yet.';
  }

  protected onAddKind(event: Event): void {
    this.addKind.set((event.target as HTMLSelectElement).value as InputKind);
  }

  protected add(): void {
    void this.change((plans) => withNewInput(plans, this.addKind(), this.store.universes()));
  }

  protected remove(index: number): void {
    void this.change((plans) => withoutInput(plans, index));
  }

  protected async onUniverse(index: number, event: Event): Promise<void> {
    const field = event.target as HTMLSelectElement;
    const universe = Number(field.value);
    if (!(await this.change((plans) => withInput(plans, index, { universe }))))
      field.value = String(this.plans()[index]?.universe ?? ''); // refused: what the input goes into again
  }

  /** A Net, Sub-Net or Universe of a Port-Address typed; a number out of range, or one the desk refuses, goes back. */
  protected async onPart(index: number, which: Part, event: Event): Promise<void> {
    const plan = this.plans()[index];
    const field = event.target as HTMLInputElement;
    const value = Number(field.value);
    if (field.value.trim() === '' || !Number.isInteger(value) || value < 0 || value > PART_MAX[which]) {
      if (field.value.trim() !== '')
        this.error.set(`The ${which === 'subNet' ? 'Sub-Net' : which === 'net' ? 'Net' : 'Universe'} is 0 to ${PART_MAX[which]}.`);
      field.value = String(this.part(plan, which));
      return;
    }
    const parts = { ...portAddressParts(plan.address), [which]: value };
    const address = portAddress(parts.net, parts.subNet, parts.universe);
    if (!(await this.change((plans) => withInput(plans, index, { address }))))
      field.value = String(this.part(this.plans()[index] ?? plan, which));
  }

  /** The universe an sACN input comes as: 1 to 63999; a number the desk refuses goes back. */
  protected async onSacnUniverse(index: number, event: Event): Promise<void> {
    const plan = this.plans()[index];
    const field = event.target as HTMLInputElement;
    const address = Number(field.value);
    if (field.value.trim() === '' || !Number.isInteger(address) || address < 1 || address > MAX_SACN_UNIVERSE) {
      if (field.value.trim() !== '') this.error.set(`An sACN universe is 1 to ${MAX_SACN_UNIVERSE}.`);
      field.value = String(plan.address);
      return;
    }
    if (!(await this.change((plans) => withInput(plans, index, { address }))))
      field.value = String((this.plans()[index] ?? plan).address);
  }

  private async read(): Promise<void> {
    if (this.busy()) return; // what a change sends is read after it
    const views = await this.store.fetchInputs();
    if (views) this.views.set(views); // no answer: what is shown stays
  }

  /**
   * A change of the list, made from the list the desk program has now, which must still be the one shown: another
   * device may have changed it meanwhile, and a list made from an old one would undo that. Then sent whole (the desk
   * refuses an input twice in its own words) and read back. False when nothing changed.
   */
  private async change(make: (plans: InputPlan[]) => InputPlan[]): Promise<boolean> {
    if (this.busy() || this.locked()) return false;
    this.busy.set(true);
    this.error.set('');
    let done = false;
    try {
      const now = await this.store.fetchInputs();
      if (!now) {
        this.error.set('The desk program did not answer: try again.');
      } else if (!samePlans(now.map((view) => view.plan), this.plans())) {
        this.views.set(now);
        this.error.set('Another device changed the inputs meanwhile: here they are as they are now.');
      } else {
        await this.store.setInputs(make(now.map((view) => view.plan)));
        done = true;
      }
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : String(error));
    } finally {
      this.busy.set(false);
    }
    await this.read();
    return done;
  }
}

/** True for two lists of the same inputs, in the same order. */
function samePlans(a: readonly InputPlan[], b: readonly InputPlan[]): boolean {
  return (
    a.length === b.length &&
    a.every((plan, index) => plan.kind === b[index].kind && plan.address === b[index].address && plan.universe === b[index].universe)
  );
}
