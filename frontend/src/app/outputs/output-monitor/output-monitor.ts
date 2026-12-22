import { Component, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { DeskConnection } from '../../desk/desk-connection';
import type { OutputPortWatch } from '../../desk/hub-contract';
import { UNIVERSE_SIZE } from '../../desk/desk-types';

/** How often the monitor asks what the output sent, in ms. */
const ASK_EVERY_MS = 250;

/** One port as the monitor shows it: its numbers, a line about it, and its 512 levels. */
interface ShownPort {
  readonly port: number;
  readonly said: string;
  readonly levels: readonly number[];
  readonly lit: number;
  readonly highest: number;
}

/**
 * The monitor of an output on the Outputs tab (the review's X3): what it really sent, port by port: the universe, how
 * many times a second it sent (or how long ago it last did) and its 512 levels as they went out, in a grid of 32 by 16.
 * For a dmxbox, what the desk program sent it (the box makes the DMX frames itself). It asks the desk program four times
 * a second while it is shown.
 */
@Component({
  selector: 'lm-output-monitor',
  styleUrl: './output-monitor.css',
  templateUrl: './output-monitor.html',
})
export class OutputMonitor {
  private readonly connection = inject(DeskConnection);

  /** The kind of the output ("artnet", "sacn", "usb", "opendmx"), or "box". */
  readonly kind = input.required<string>();
  /** Where it goes, as the output lists it, or the box's address. */
  readonly target = input.required<string>();

  protected readonly ports = signal<readonly ShownPort[] | null>(null);
  /** For a dmxbox: how long it takes to answer, "Answers in 1.5 ms"; empty for the other outputs. */
  protected readonly answer = signal('');
  protected readonly problem = signal('');

  constructor() {
    let asked = 0;
    effect((onCleanup) => {
      const kind = this.kind();
      const target = this.target();
      this.ports.set(null);
      const ask = async () => {
        const at = ++asked;
        try {
          const watch = await this.connection.invoke('WatchOutput', kind, target);
          if (at === asked) {
            this.ports.set(watch.ports.map(shown));
            this.answer.set(watch.answerMs != null ? `Answers in ${watch.answerMs} ms` : '');
            this.problem.set('');
          }
        } catch (error) {
          if (at === asked) this.problem.set(error instanceof Error ? error.message : String(error));
        }
      };
      void ask();
      const timer = setInterval(() => void ask(), ASK_EVERY_MS);
      onCleanup(() => clearInterval(timer));
    });
    inject(DestroyRef).onDestroy(() => (asked = -1));
  }
}

// A port as the monitor shows it.
function shown(port: OutputPortWatch): ShownPort {
  const levels = new Array<number>(UNIVERSE_SIZE).fill(0);
  port.lit?.channels.forEach((channel, index) => {
    if (channel >= 1 && channel <= UNIVERSE_SIZE) levels[channel - 1] = port.lit?.levels[index] ?? 0;
  });
  const lit = port.lit?.channels.length ?? 0;
  const universe = port.universe ? `U${port.universe}` : 'no universe';
  const rate =
    port.secondsSince > 1.5
      ? `nothing sent for ${Math.round(port.secondsSince)} s`
      : `${port.framesPerSecond} ${port.framesPerSecond === 1 ? 'time' : 'times'} a second`;
  return {
    port: port.port,
    said: `Port ${port.port}, ${universe}: ${rate}, ${lit} ${lit === 1 ? 'channel' : 'channels'} above zero`,
    levels,
    lit,
    highest: Math.max(0, ...levels),
  };
}
