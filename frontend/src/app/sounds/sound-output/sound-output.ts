import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DeskConnection } from '../../desk/desk-connection';
import { DeskStore } from '../../desk/desk-store';
import { SoundOutput, SoundSetup } from '../sounds';

/**
 * The Sound part of Settings (in the panel of the views in the top bar): the device the desk program
 * plays the sounds on, and its pair of outputs, 1-2, 3-4 and so on: one device at a time, chosen on the
 * PC the desk program runs on (a page elsewhere only says where it is chosen). Windows' default device
 * follows Windows; a device chosen that is not there plays nothing until it is back.
 *
 * Listen on: the device on which what goes out (to a mixing desk, say) plays once more, in stereo, while
 * the key LISTEN of the sound section is lit: headphones, the speakers of the PC. Not on the device of the
 * sound itself, which plays it already. The outputs show only for a device of more than two.
 */
@Component({
  selector: 'lm-sound-output',
  styleUrl: './sound-output.css',
  templateUrl: './sound-output.html',
})
export class SoundOutputPanel {
  private readonly store = inject(DeskStore);
  private readonly connection = inject(DeskConnection);

  /** What the desk program said last; null on a page that is not on the PC (or a desk program without sound). */
  protected readonly output = signal<SoundOutput | null>(null);
  /** False until the first answer came. */
  protected readonly asked = signal(false);

  /** The pairs of outputs of the device in use: "1 and 2", "3 and 4" ... */
  protected readonly pairs = computed(() => {
    const channels = Math.max(2, this.output()?.channels ?? 2);
    return Array.from({ length: Math.floor(channels / 2) }, (_, index) => ({
      value: index + 1,
      text: `${index * 2 + 1} and ${index * 2 + 2} (of ${channels})`,
    }));
  });

  /** True when the device to listen on that was chosen is not among the devices of the PC. */
  protected readonly listenGone = computed(() => {
    const output = this.output();
    return (
      !!output?.listenDevice && !output.devices.some((device) => device.id === output.listenDevice)
    );
  });

  /** One sentence about listening, while it is on; empty while it is off. */
  protected readonly listening = computed(() => {
    const output = this.output();
    if (!output?.listen) return '';
    switch (output.listenState) {
      case 'playing':
        return `Listening on ${output.listenName}.`;
      case 'missing':
        return 'The device to listen on is not there.';
      case 'same':
        return 'The device to listen on is the device of the sound: it plays there already.';
      case 'none':
        return 'This PC has no device to listen on.';
      default:
        return '';
    }
  });

  /** One sentence about the device. */
  protected readonly state = computed(() => {
    const output = this.output();
    if (!output) return '';
    switch (output.state) {
      case 'playing':
        return `Plays on ${output.name}, ${output.channels} outputs.`;
      case 'missing':
        return 'The device chosen is not there: no sound goes out until it is back.';
      case 'none':
        return 'This PC has no device that plays sound.';
      default:
        return 'This desk program plays no sound here: a desk for tests, or a system it cannot play sound on.';
    }
  });

  constructor() {
    // asked once the desk program answers, and again after it came back: a page opened right on this tab
    // (/settings#sound) is not connected yet when the tab is made
    effect(() => {
      if (this.connection.online()) untracked(() => void this.ask());
    });
    // what another page on the PC chose, or a device that came or went
    effect(() => {
      const news = this.store.soundOutputNews();
      if (news) this.output.set(news);
    });
  }

  protected async onDevice(event: Event): Promise<void> {
    await this.change({ device: (event.target as HTMLSelectElement).value });
  }

  protected async onOutputs(event: Event): Promise<void> {
    await this.change({ outputs: Number((event.target as HTMLSelectElement).value) });
  }

  protected async onSoftLimit(event: Event): Promise<void> {
    await this.change({ softLimit: (event.target as HTMLSelectElement).value === 'on' });
  }

  protected async onListenDevice(event: Event): Promise<void> {
    await this.change({ listenDevice: (event.target as HTMLSelectElement).value });
  }

  // The desk program answers only a page on its own PC; another page, or a desk program from before
  // sounds, gets none.
  private async ask(): Promise<void> {
    try {
      this.output.set(
        (await this.connection.invoke('GetSoundOutput')) ?? null,
      );
    } catch {
      this.output.set(null);
    }
    this.asked.set(true);
  }

  private async change(part: Partial<SoundSetup>): Promise<void> {
    const old = this.output();
    if (!old) return;
    const setup: SoundSetup = {
      device: old.device,
      outputs: old.outputs,
      listen: old.listen ?? false,
      listenDevice: old.listenDevice ?? '',
      softLimit: old.softLimit ?? false,
      ...part,
    };
    try {
      this.output.set(
        (await this.connection.invoke('SetSoundOutput', setup)) ?? old,
      );
    } catch (error) {
      this.store.tell((error as Error).message);
      this.output.set({ ...old }); // the fields show what is in use again
    }
  }
}
