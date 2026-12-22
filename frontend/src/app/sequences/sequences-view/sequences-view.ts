import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import {
  DEFAULT_LOOP,
  MAX_SEQUENCE_STEPS,
  Sequence,
  TimedStep,
  firstStep,
  stepAfter,
} from '../../desk/desk-types';
import { MEMORY_NAME_LENGTH, noteInOneLine } from '../../desk/notes';
import { GeneralSection } from '../../main/general-section/general-section';
import { MemorySection } from '../../main/memory-section/memory-section';
import { SPEED_KEY_STEP, SPEED_POSITIONS, speedAt, speedPosition, speedText } from '../speed';
import { StepChoices, channelChoices, effectChoices, lightChoices, soundChoices, stepChoices } from '../../stack/step-choices';
import { Fader } from '../../shared/fader/fader';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { RecordSection } from '../../shared/record-section/record-section';
import { StepColorDialog } from '../../stack/step-color-dialog/step-color-dialog';
import { StepRow } from '../../stack/step-row/step-row';
import { SequenceTimeline } from '../sequence-timeline/sequence-timeline';
import { TemplateDialog } from '../template-dialog/template-dialog';

/** How a sequence is played: once, in a loop, or in a loop with a new random order every round. */
type PlayMode = 'once' | 'loop' | 'random';

/**
 * `lines` is what the key shows, a long word split so that the key keeps the size of all keys;
 * `name` is the word for screen readers.
 */
const PLAY_MODES: readonly { mode: PlayMode; lines: readonly string[]; name: string }[] = [
  { mode: 'once', lines: ['Once'], name: 'Once' },
  { mode: 'loop', lines: ['Loop'], name: 'Loop' },
  { mode: 'random', lines: ['Ran', 'dom'], name: 'Random' },
];

/**
 * The Sequences view: the steps of the sequence a memory holds. At its top, as the Effects view has its effects, the
 * faders of the memories (Main's memory section: a fader's key runs its memory, up to full and back to zero, its name
 * chooses the memory to work on, and so does the key of an empty memory), Copy and Del, and the general section
 * (Clear, Rate and the tempo). Under them the memory that is worked on: its name, how its sequence is played, its
 * speed and Template; its timeline with GO and Learn; and the table of its steps, numbered as the stack numbers its
 * cues (a grip to drag a step, ▶ to play from it, + to put one after it). Every change goes to the desk at once.
 *
 * A sequence runs while the fader of its memory is up, in the main view, and plays itself the way
 * the stack is played. Each step brings a channel, a memory, a fixture or a group up to its value
 * and stays for its wait; the next step without Add takes it down again, one with Add comes on
 * top. A release takes one step down, an effect step plays an effect. A sequence can also be
 * recorded key by key in the main view, with Rec seq, or made from a template here. Its speed
 * fader makes all its times shorter or longer.
 *
 * While the stack is live the view only shows: nothing that is stored can be changed then.
 */
@Component({
  imports: [
    Fader,
    GeneralSection,
    LampButton,
    MemorySection,
    RecordSection,
    SequenceTimeline,
    StepColorDialog,
    StepRow,
    TemplateDialog,
  ],
  selector: 'lm-sequences-view',
  styleUrl: './sequences-view.css',
  templateUrl: './sequences-view.html',
})
export class SequencesView {
  protected readonly store = inject(DeskStore);
  private readonly templateDialog = viewChild.required(TemplateDialog);
  private readonly colorDialog = viewChild.required(StepColorDialog);

  protected readonly playModes = PLAY_MODES;
  protected readonly nameLength = MEMORY_NAME_LENGTH;

  /** The step being dragged by its grip, by its place from 0; null while none is. */
  private readonly dragged = signal<number | null>(null);
  /** Where a dragged step would go: before or after the row at `index`. */
  protected readonly dropMark = signal<{ index: number; after: boolean } | null>(null);
  protected readonly speedPositions = SPEED_POSITIONS;
  protected readonly speedKeyStep = SPEED_KEY_STEP;

  /** The memory that is worked on. The Memories view looks at the same one. */
  protected readonly memory = this.store.inspectedMemory;

  /** The sequence of that memory, or null when it holds none (yet). */
  protected readonly sequence = computed(() => this.store.sequences()[this.memory()] ?? null);

  /** True when the memory holds a look: that is not turned into a sequence without being asked. */
  protected readonly holdsLook = computed(() => this.store.memoryContent(this.memory()) === 'look');

  protected readonly steps = computed<readonly TimedStep[]>(() => this.sequence()?.steps ?? []);
  protected readonly full = computed(() => this.steps().length >= MAX_SEQUENCE_STEPS);

  /** How the sequence is played. One that does not exist yet will be played in a loop. */
  protected readonly mode = computed<PlayMode>(() => {
    const sequence = this.sequence();
    if (sequence?.random) return 'random';
    return (sequence?.loop ?? DEFAULT_LOOP) ? 'loop' : 'once';
  });

  /** How fast it is played: 1 as its times say. */
  protected readonly speed = computed(() => this.sequence()?.speed ?? 1);
  protected readonly speedPosition = computed(() => speedPosition(this.speed()));
  protected readonly speedText = computed(() => speedText(this.speed()));
  protected readonly speedSaid = computed(() => `${this.speed().toFixed(2)} times`);

  /** True while nothing can be changed here: the stack is live. */
  protected readonly locked = this.store.live;

  /** The step the sequence played last, counted from 1; 0 while it does not run. */
  protected readonly runningStep = computed(
    () => this.store.playback().sequenceSteps[this.memory()] ?? 0,
  );

  /** The steps that are on while it runs, counted from 1: with steps that add, several. */
  protected readonly onSteps = computed<ReadonlySet<number>>(
    () => new Set(this.store.playback().sequenceOn?.[this.memory()] ?? []),
  );

  /**
   * What the number of a step is chosen from: every channel, the memories that hold a look, the
   * fixtures and groups of the stage plan, the effects, and for a release the other steps of the
   * sequence that are no release, "2: Channel 5 (U1) (Front left)". A memory that holds a
   * sequence is not offered, because a sequence cannot play another one; neither is an empty memory.
   */
  protected readonly choices = computed<StepChoices>(() => ({
    channel: channelChoices(this.store.channelNames()),
    memory: stepChoices(
      this.store.memoryNotes(),
      (memory) => this.store.memoryContent(memory) === 'look',
    ),
    ...lightChoices(this.store.stage()),
    effect: effectChoices(this.store.effects(), this.store.shownEffects()),
    sound: soundChoices(this.store.sounds(), this.store.shownSounds()),
    release: this.steps().flatMap((step, index) =>
      step.target === 'release'
        ? []
        : [{ number: index + 1, text: `${this.cueOf(step, index)}: ${this.store.stepWithNote(step)}`, short: this.cueOf(step, index) }],
    ),
  }));

  /** One sentence about the memory that is worked on. */
  protected readonly summary = computed(() => {
    const memory = this.memory();
    if (!this.store.playbackKnown()) {
      return 'The desk program is older than this page and knows no sequences. Start Lunet again.';
    }

    const live = this.locked() ? ' The stack is live, so nothing can be changed here.' : '';
    if (this.holdsLook()) return `Memory ${memory} holds a look, not a sequence.${live}`;
    if (!this.sequence()) {
      return this.locked()
        ? `Memory ${memory} is empty.${live}`
        : `Memory ${memory} is empty. Add step or Template starts a sequence in it.`;
    }

    const count = this.steps().length;
    const how = { once: 'once', loop: 'in a loop', random: 'in a random order' }[this.mode()];
    const speed = this.speed() === 1 ? '' : ` at ${this.speedText()} speed`;
    const what = `Memory ${memory} holds a sequence of ${count} ${count === 1 ? 'step' : 'steps'}, played ${how}${speed}.`;
    const running = this.runningStep();
    const step = this.steps()[running - 1];
    return running && step
      ? `${what} It is running: step ${this.cueOf(step, running - 1)}.${live}`
      : `${what} It runs while the fader of memory ${memory} is up.${live}`;
  });

  /** The name of the memory that is worked on: one line, under its fader in two. */
  protected readonly name = computed(() => noteInOneLine(this.store.memoryNotes()[this.memory() - 1] ?? ''));

  /** The name was changed: the browser reports it when the field is left or Enter pressed. */
  protected setName(event: Event): void {
    const field = event.target as HTMLInputElement;
    const typed = field.value.trim().replace(/\s+/g, ' ');
    field.value = typed;
    this.store.setMemoryNote(this.memory(), typed);
  }

  /** The number of a step, "2.1"; one from a desk program of before has its place's. */
  protected cueOf(step: TimedStep, index: number): string {
    return step.cue ?? `${index + 1}.0`;
  }

  /** A number typed for a step: the desk decides, and the field shows the old one until it answers. */
  protected renumber(index: number, event: Event): void {
    const field = event.target as HTMLInputElement;
    const typed = field.value.trim();
    const cue = this.cueOf(this.steps()[index], index);
    field.value = cue;
    if (typed !== '' && typed !== cue) this.store.renumberSequenceStep(this.memory(), index + 1, typed);
  }

  protected finish(event: Event): void {
    (event.target as HTMLInputElement).blur();
  }



  /**
   * The note under the fader of the step's channel or memory, the name of its fixture, group or
   * effect, or for a release the step of this sequence it takes down; in one line.
   */
  protected noteOf(step: TimedStep): string {
    if (step.target !== 'release') return this.store.stepNote(step);
    const released = this.steps()[step.number - 1];
    return released && released.target !== 'release'
      ? this.store.stepWithNote(released)
      : 'No step to take down: choose one';
  }

  /** The Add box of a step: checked, the step comes up on top of what is on and takes nothing down. */
  protected setAdd(index: number, event: Event): void {
    this.changeStep(index, { ...this.steps()[index], add: (event.target as HTMLInputElement).checked });
  }

  /** The Disabled box of a step: checked, the sequence passes over it. Also while the stack is live. */
  protected setDisabled(index: number, event: Event): void {
    this.store.setSequenceStepDisabled(this.memory(), index, (event.target as HTMLInputElement).checked);
  }

  /** The Mute box of a step of a sound: checked, its sound plays unheard, and its timing stays. */
  protected setMuted(index: number, event: Event): void {
    this.changeStep(index, { ...this.steps()[index], muted: (event.target as HTMLInputElement).checked });
  }

  /** The Continue box of a step of a sound: checked, its sound plays on through the steps after it. */
  protected setContinue(index: number, event: Event): void {
    this.changeStep(index, { ...this.steps()[index], continue: (event.target as HTMLInputElement).checked });
  }

  /** The color of a step of a fixture or a group was pressed: the window asks for another. */
  protected pickColor(index: number, step: TimedStep): void {
    this.colorDialog().open(`Color of step ${this.cueOf(step, index)}`, step.color ?? null, (color) => this.changeStep(index, { ...step, color }));
  }

  protected setMode(mode: PlayMode): void {
    if (this.sequence() && mode === this.mode()) return;
    this.save(this.steps(), mode);
  }

  /** Opens the window that fills the sequence from a template. */
  protected openTemplate(): void {
    this.templateDialog().open(this.memory());
  }

  /** The speed fader was moved: its position becomes a speed in steps of 0.05. */
  protected onSpeedPosition(position: number): void {
    this.store.setSequenceSpeed(this.memory(), speedAt(position));
  }

  /** A double click on the speed fader: back to 1x, as the faders of Main go back to where they start. */
  protected resetSpeed(): void {
    if (!this.sequence() || this.locked()) return;
    this.store.setSequenceSpeed(this.memory(), 1);
  }

  /**
   * Puts a step at the end: the first one of a new sequence, or one like the last step that is no
   * release, on the next channel or memory.
   */
  protected addStep(): void {
    const steps = this.steps();
    const pattern = steps.filter((step) => step.target !== 'release').at(-1);
    const step = pattern ? stepAfter(pattern, this.store.stage(), this.store.channelCount()) : firstStep(1);
    // a new sequence is played as the view shows; a step at the end of one gets the next whole number from the desk
    if (!this.sequence()) this.save([step]);
    else this.store.addSequenceStep(this.memory(), withoutNumber(step));
  }

  /** + on a row: a step right after it, like the step it follows (or the last before it that is no release). */
  protected addAfter(index: number): void {
    const pattern = this.steps().slice(0, index + 1).filter((step) => step.target !== 'release').at(-1);
    const step = pattern ? stepAfter(pattern, this.store.stage(), this.store.channelCount()) : firstStep(1);
    this.store.addSequenceStepAfter(this.memory(), index + 1, withoutNumber(step));
  }

  /**
   * A row hands back its step with one field changed: that step alone goes to the desk, named by its number, so that
   * a running sequence goes on where it is, Learn goes on, and what another device changed meanwhile stays.
   */
  protected changeStep(index: number, step: TimedStep): void {
    const cue = this.steps()[index]?.cue;
    if (cue) this.store.updateSequenceStep(this.memory(), cue, plain(step));
    else this.save(this.steps().map((old, at) => (at === index ? step : old))); // a desk program of before numbers none
  }

  /**
   * One place up: right after the step that stands two places above, or at the very top. The desk numbers it as the
   * stack numbers a cue that moves, and a release goes on taking down the step it named.
   */
  protected moveUp(index: number, pressed?: Event): void {
    if (index === 0) return;
    this.store.moveSequenceStep(this.memory(), index + 1, index >= 2 ? index - 1 : null);
    this.focusArrow(index - 1, 'up', pressed);
  }

  /** One place down: right after the step that follows. */
  protected moveDown(index: number, pressed?: Event): void {
    if (index >= this.steps().length - 1) return;
    this.store.moveSequenceStep(this.memory(), index + 1, index + 2);
    this.focusArrow(index + 1, 'down', pressed);
  }

  // The rows stand by their places: the focus stayed on the place, and a second press moved the other step back. It
  // goes to the arrow of the place the step went to (the other arrow where that one is at an end).
  private focusArrow(place: number, way: 'up' | 'down', pressed: Event | undefined): void {
    const table = (pressed?.target as HTMLElement | undefined)?.closest('table');
    const row = table?.querySelectorAll('tbody tr')[place];
    const key = row?.querySelector<HTMLButtonElement>(`button.${way}`);
    const other = row?.querySelector<HTMLButtonElement>(way === 'up' ? 'button.down' : 'button.up');
    const at = key && !key.disabled && !(way === 'up' && place === 0) ? key : other;
    at?.focus();
  }

  protected onDragStart(event: DragEvent, index: number): void {
    if (this.locked()) {
      event.preventDefault(); // nothing that is stored changes while the stack is live
      return;
    }

    const row = (event.target as HTMLElement).closest('tr');
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', this.cueOf(this.steps()[index], index));
      if (row) event.dataTransfer.setDragImage(row, 16, 16);
    }
    this.dragged.set(index);
  }

  /** Over the upper half of a row the step would go before it, over the lower half after it. */
  protected onDragOver(event: DragEvent, index: number): void {
    if (this.dragged() === null) return;
    event.preventDefault(); // without this the browser allows no drop here

    const row = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const after = event.clientY > row.top + row.height / 2;
    const mark = this.dropMark();
    if (mark?.index !== index || mark.after !== after) this.dropMark.set({ index, after });
  }

  protected onDrop(event: DragEvent, index: number): void {
    event.preventDefault();
    const from = this.dragged();
    const mark = this.dropMark();
    this.onDragEnd();
    if (from === null || !mark) return;

    // the place of the step it goes after, from 1; 0 is the very top
    const after = mark.after ? index + 1 : index;
    if (after !== from + 1) this.store.moveSequenceStep(this.memory(), from + 1, after === 0 ? null : after);
  }

  protected onDragEnd(): void {
    this.dragged.set(null);
    this.dropMark.set(null);
  }

  /** Takes a step out. A release of it releases nothing from then on; one of a step after it follows that step. */
  protected deleteStep(index: number): void {
    const gone = index + 1;
    const left = this.steps().filter((_, at) => at !== index);
    const following = releasesFollowing(left, (number) => (number === gone ? 0 : number > gone ? number - 1 : number));
    const cue = this.steps()[index]?.cue;
    if (cue) this.store.deleteSequenceStep(this.memory(), cue, following);
    else this.save(following);
  }

  /** Sends the sequence to the desk, played as before unless another mode is given, at its speed. */
  private save(steps: readonly TimedStep[], mode: PlayMode = this.mode()): void {
    const sequence: Sequence = {
      loop: mode !== 'once',
      random: mode === 'random',
      speed: this.speed(),
      steps: steps.map(plain),
    };
    this.store.setSequence(this.memory(), sequence);
  }
}

/** The steps with every release naming the step it named, by the number `renumbered` gives it now (0: gone). */
function releasesFollowing(steps: readonly TimedStep[], renumbered: (number: number) => number): TimedStep[] {
  return steps.map((step) =>
    step.target === 'release' && step.number > 0 ? { ...step, number: renumbered(step.number) } : step,
  );
}

/** A new step: the desk gives it its number. */
function withoutNumber(step: TimedStep): TimedStep {
  return { ...step, cue: undefined };
}

/** A step as the desk keeps it: `add` only where it is true, and never for a release. */
function plain(step: TimedStep): TimedStep {
  const { add, ...rest } = step;
  return add && step.target !== 'release' ? { ...rest, add: true } : rest;
}
