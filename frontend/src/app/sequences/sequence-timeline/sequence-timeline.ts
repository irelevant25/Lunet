import { Component, computed, inject, input, output, signal } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { MAX_STEP_SECONDS, TimedStep } from '../../desk/desk-types';
import { LampButton } from '../../shared/lamp-button/lamp-button';

/** A step of the timeline: one that is played, where its time starts in the round and how long it lasts. */
interface TimelineBlock {
  /** Its place in the list, from 1. */
  readonly place: number;
  /** Its number, "2.1". */
  readonly cue: string;
  /** Where it starts, in per cent of the round. */
  readonly left: number;
  /** How long it lasts, in per cent of the round. */
  readonly width: number;
  /**
   * What its tooltip says: how long it lasts as it plays, "Step 2.1: 1.5 s"; at another speed (its fader, Rate) also
   * its own time, as in the table: "Step 2.1: 2.0 s at 0.75× (1.5 s at 1×)".
   */
  readonly title: string;
  /** True while it is on. */
  readonly on: boolean;
  /** True for the step Learn holds until GO. */
  readonly held: boolean;
}

/** The shortest a step lasts, as the desk has it (SequenceTimeline.ShortestStep). */
const SHORTEST_STEP = 0.05;

/** A drag of the right edge of a step: which, the wait it had, where it began, and the seconds of a pixel then. */
interface EdgeDrag {
  readonly place: number;
  readonly from: number;
  readonly x: number;
  readonly perPixel: number;
  /** The length of the round when it began: the blocks keep that scale while the edge moves. */
  readonly scale: number;
}

/**
 * How long a step of a sequence lasts, from its start to the start of the next: its fade in (a release: its fade
 * out) and its wait, at least the shortest a step can be. As the desk program counts it.
 */
export function stepLength(step: TimedStep): number {
  return Math.max((step.target === 'release' ? step.down : step.up) + step.wait, SHORTEST_STEP);
}

/** A time in minutes and seconds to a tenth: "0:12.4", "1:05.2". */
function clockTime(value: number): string {
  const tenths = Math.round(value * 10);
  const minutes = Math.floor(tenths / 600);
  return `${minutes}:${((tenths - minutes * 600) / 10).toFixed(1).padStart(4, '0')}`;
}

/** A time of a sequence as the timeline says it: "12.4 s", from a minute on "1:05.2". */
export function timelineSeconds(value: number): string {
  return Math.round(value * 10) < 600 ? `${value.toFixed(1)} s` : clockTime(value);
}

/**
 * Where a sequence is in a round of the given length, as the timeline says it before the length: "1.3 /" in a round
 * of "4.5 s", "0:12.4 /" in one of "1:05.2".
 */
export function timelineNow(now: number, total: number): string {
  return Math.round(total * 10) < 600 ? `${now.toFixed(1)} /` : `${clockTime(now)} /`;
}

/**
 * The timeline of a sequence on the Sequences view: one round of it, each step that is played a block as long as its
 * fade in and its wait, with its number, and a line that runs along it while the sequence runs. At random there is no
 * line: every round has an order of its own. At its left the stack's keys: Back and Next (the step before or after, at
 * once), GO (the next step now; it starts a sequence whose fader is down, and lets a paused one go on) and Pause; and
 * Learn: while it blinks the first GO starts the sequence at its first step, which then holds each step until GO, and
 * that GO makes the time it stood its wait; the step Learn holds grows with the time.
 */
@Component({
  imports: [LampButton],
  selector: 'lm-sequence-timeline',
  styleUrl: './sequence-timeline.css',
  templateUrl: './sequence-timeline.html',
})
export class SequenceTimeline {
  protected readonly store = inject(DeskStore);

  /** The memory whose sequence it shows. */
  readonly memory = input.required<number>();
  /** Its steps. */
  readonly steps = input.required<readonly TimedStep[]>();
  /** Its own speed, 1 at 1×: its times are divided by it. */
  readonly speed = input(1);
  /** True while it is played once: at the end of its round it stands, its last step on. */
  readonly once = input(false);
  /** True while it is played at random: no order, so no line and no Learn. */
  readonly random = input(false);
  /** True while the stack is live: nothing that is stored can be changed, so no Learn. */
  readonly locked = input(false);
  /** The right edge of a step dragged: its new wait, by its place in the list (from 0), in tenths of a second. */
  readonly waitChange = output<{ readonly index: number; readonly wait: number }>();

  /** The drag of an edge going on, and the wait it gives now; null while none is dragged. */
  private readonly edge = signal<(EdgeDrag & { readonly wait: number }) | null>(null);
  /** True where the edges of the steps can be dragged: not while the stack is live, nor while Learn times them. */
  protected readonly edges = computed(() => !this.locked() && !this.learning());

  /** True while this sequence is being learned. */
  protected readonly learning = computed(() => this.store.playback().sequenceLearning?.memory === this.memory());

  /** True while it is paused: Pause holds it where it is. */
  protected readonly paused = computed(() => this.store.playback().sequencesPaused?.includes(this.memory()) ?? false);

  /** The step Learn holds, from 1; 0 while it is not learned. */
  private readonly heldStep = computed(() => (this.learning() ? (this.store.playback().sequenceLearning?.step ?? 0) : 0));

  /** How far into its round the sequence is, in its seconds; null while it does not run. */
  private readonly time = computed(() => this.store.playback().sequenceTimes?.[this.memory()] ?? null);

  /** The steps that are played, each with where it starts and how long it lasts; the step Learn holds as long as it stands. */
  protected readonly played = computed(() => {
    const time = this.time();
    const held = this.heldStep();
    const edge = this.edge();
    let start = 0;
    return this.steps().flatMap((each, index) => {
      if (each.disabled) return [];
      const place = index + 1;
      const step = edge?.place === place ? { ...each, wait: edge.wait } : each;
      const length = place === held && time !== null ? Math.max(stepLength(step), time - start) : stepLength(step);
      const block = { step, place, start, length };
      start += length;
      return [block];
    });
  });

  /** How long a round lasts, in seconds of the sequence (its steps' own times). */
  protected readonly length = computed(() => this.played().reduce((sum, block) => sum + block.length, 0));

  /**
   * How fast the sequence's time runs now, as the desk runs it (Desk.SpeedOf): its own speed, and while Rate is lit
   * one step a beat times that (the presses of GO time it while Learn blinks, not the beat).
   */
  private readonly pace = computed(() => {
    const own = this.speed();
    if (!this.store.rateOn() || this.learning()) return own;
    const played = this.steps().filter((step) => !step.disabled);
    const average = played.length === 0 ? 1 : played.reduce((sum, step) => sum + stepLength(step), 0) / played.length;
    return own * average * (this.store.bpm() / 60);
  });

  /** A time of the sequence in the seconds it really takes. */
  private real(time: number): number {
    return time / (this.pace() || 1);
  }

  protected readonly blocks = computed<readonly TimelineBlock[]>(() => {
    // while an edge is dragged, the scale it began at (or the longer round): the edge stays under the pointer
    const total = Math.max(this.edge()?.scale ?? 0, this.length()) || 1;
    const playback = this.store.playback();
    const on = new Set(playback.sequenceOn?.[this.memory()] ?? []);
    const current = playback.sequenceSteps[this.memory()] ?? 0;
    const held = this.heldStep();
    const pace = this.pace() || 1;
    return this.played().map(({ step, place, start, length }) => {
      const cue = step.cue ?? `${place}.0`;
      const lasts =
        Math.abs(pace - 1) < 0.005
          ? timelineSeconds(length)
          : `${timelineSeconds(length / pace)} at ${pace.toFixed(2)}× (${timelineSeconds(length)} at 1×)`;
      return {
        place,
        cue,
        left: (start / total) * 100,
        width: (length / total) * 100,
        title: `Step ${cue}: ${lasts}`,
        on: on.has(place) || current === place,
        held: place === held,
      };
    });
  });

  /** Where the line stands, in per cent of the round; null while the sequence does not run, and at random. */
  protected readonly playhead = computed(() => {
    const time = this.time();
    if (time === null || this.random()) return null;
    return (Math.min(time, this.length()) / (this.length() || 1)) * 100;
  });

  protected readonly lengthText = computed(() => timelineSeconds(this.real(this.length())));

  /** True while the sequence runs (its fader is up): the timeline says where it is, and Back, Pause and Next work. */
  protected readonly running = computed(() => this.time() !== null);

  /** True while a sequence played once stands at the end of its round. */
  private readonly finished = computed(() => this.once() && (this.time() ?? 0) >= this.length() - 0.01);

  /** True while it goes on by itself: it runs, is not paused, and has not come to the end of a round played once. */
  protected readonly moving = computed(() => this.running() && !this.paused() && !this.finished());

  /** True while GO is Stop: the sequence goes on by itself, and is not learned (GO goes through it then). */
  protected readonly stops = computed(() => this.moving() && !this.learning());

  /** Why Back, Pause and Next cannot be pressed, as their tooltip. */
  protected readonly moveNote = computed(() => {
    if (this.learning()) return 'While Learn blinks, GO goes through the sequence';
    if (!this.running()) return 'The sequence does not run: GO starts it';
    return null;
  });

  /** What GO does now, as its tooltip. */
  protected readonly goNote = computed(() => {
    if (this.learning()) {
      return (this.store.playback().sequenceLearning?.step ?? 0) === 0
        ? 'Starts the sequence at its first step'
        : 'The step that stands gets the time it stood, and the next one starts';
    }
    if (!this.running()) return 'Starts the sequence: its fader to full';
    if (this.paused()) return 'Goes on';
    if (this.stops()) return 'Stops the sequence: its fader to zero';
    return 'Starts it again, at its first step';
  });

  /**
   * Where the sequence is in its round, before its length: "1.3 /". While it does not run, the length itself, hidden,
   * so that the room it takes, and so the track, stay as they are when it starts.
   */
  protected readonly nowText = computed(() => {
    const total = this.real(this.length());
    const time = this.time();
    return timelineNow(time === null ? total : this.real(Math.min(time, this.length())), total);
  });

  /** The room for it, in widths of a digit: as wide as it gets in this round, so that the track does not move. */
  protected readonly nowRoom = computed(() => timelineNow(this.real(this.length()), this.real(this.length())).length);

  /** What a screen reader hears of the timeline. */
  protected readonly said = computed(() => {
    const blocks = this.blocks();
    if (blocks.length === 0) return 'No step is played';
    const steps = blocks.length === 1 ? `step ${blocks[0].cue}` : `steps ${blocks[0].cue} to ${blocks[blocks.length - 1].cue}`;
    const on = blocks.find((block) => block.held) ?? blocks.find((block) => block.on);
    return `A round of ${this.lengthText()}: ${steps}${on ? `, now step ${on.cue}` : ''}`;
  });

  /** Where the pointer is over the track: its share of the width, and the time of the round there; null elsewhere. */
  protected readonly aim = signal<{ part: number; time: string } | null>(null);

  /** The pointer over the track: the time of the round where it points shows there, in the seconds it really takes. */
  protected onPointerMove(event: PointerEvent): void {
    if (this.edge()) return; // the edge says its wait
    const total = this.real(this.length());
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (total <= 0 || box.width <= 0) {
      this.aim.set(null);
      return;
    }
    const part = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    this.aim.set({ part, time: timelineSeconds(part * total) });
  }

  protected onPointerLeave(): void {
    if (!this.edge()) this.aim.set(null);
  }

  /**
   * A press on the right edge of a step: a drag sideways makes its wait longer or shorter, in tenths of a second of
   * the sequence's own time (as the table writes it), and the wait shows over the edge while it moves.
   */
  protected onEdgeDown(event: PointerEvent, place: number): void {
    const step = this.steps()[place - 1];
    const track = (event.currentTarget as HTMLElement).closest('.track')?.getBoundingClientRect();
    if (!step || !track || track.width <= 0 || event.button !== 0 || !this.edges()) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    const scale = this.length();
    this.edge.set({ place, from: step.wait, x: event.clientX, perPixel: scale / track.width, scale, wait: step.wait });
    this.showWait();
  }

  protected onEdgeMove(event: PointerEvent): void {
    const edge = this.edge();
    if (!edge) return;
    const wait = Math.min(MAX_STEP_SECONDS, Math.max(0, Math.round((edge.from + (event.clientX - edge.x) * edge.perPixel) * 10) / 10));
    if (wait !== edge.wait) this.edge.set({ ...edge, wait });
    this.showWait();
  }

  /** The edge let go: the step gets its new wait. Lost (a window over it, Esc): nothing changes. */
  protected onEdgeUp(): void {
    const edge = this.edge();
    this.edge.set(null);
    this.aim.set(null);
    if (edge && edge.wait !== edge.from) this.waitChange.emit({ index: edge.place - 1, wait: edge.wait });
  }

  protected onEdgeLost(): void {
    if (!this.edge()) return;
    this.edge.set(null);
    this.aim.set(null);
  }

  // over the edge dragged: "Wait 1.5 s"
  private showWait(): void {
    const edge = this.edge();
    const block = edge && this.played().find((each) => each.place === edge.place);
    if (!edge || !block) return;
    const total = Math.max(edge.scale, this.length()) || 1;
    const part = Math.min(1, (block.start + block.length) / total);
    this.aim.set({ part, time: `Wait ${timelineSeconds(edge.wait)}` });
  }

  /** Why Learn cannot be pressed, as its tooltip; empty when it can. */
  protected readonly learnNote = computed(() => {
    if (this.locked()) return 'Nothing can be learned while the stack is live';
    if (this.random()) return 'At random the sequence has no order to learn its times in';
    if (this.played().length === 0) return 'The sequence has no step that is played';
    return '';
  });

  protected toggleLearn(): void {
    this.store.learnSequence(this.memory(), !this.learning());
  }

  /** GO, or Stop while the sequence goes on by itself: its fader to zero, as its key does from full. */
  protected go(): void {
    if (this.stops()) this.store.setMemoryLevel(this.memory(), 0);
    else this.store.sequenceGo(this.memory());
  }

  protected back(): void {
    this.store.sequenceBack(this.memory());
  }

  protected pause(): void {
    this.store.sequencePause(this.memory());
  }

  protected next(): void {
    this.store.sequenceNext(this.memory());
  }
}
