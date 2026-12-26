import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { fileSize } from '../../shared/file-size';
import { SENDING_STOPPED, uploadSoundFile } from '../sound-files';
import { SOUND_FILE_ENDINGS, newSound, timeText } from '../sounds';
import { LampButton } from '../../shared/lamp-button/lamp-button';
import { RecordSection } from '../../shared/record-section/record-section';
import { SoundEditor } from '../sound-editor/sound-editor';
import { SoundMaster } from '../sound-master/sound-master';
import { SoundSection } from '../sound-section/sound-section';
import { SoundWaveStrip } from '../sound-wave/sound-wave';

/**
 * The Sounds view: the sounds with their faders and keys at the top, as on the main view, with Copy
 * and Del beside them and the sound section (MUTE and the volume of all sounds); under them the sound
 * chosen by its name: Play and Pause in one key and Stop, where it is, and its editor (the device the
 * sounds play on is in Settings). An empty number takes files: Choose files…, or files dropped onto the
 * view. Several fill it and the next empty numbers, in the order of their names; none is replaced.
 */
@Component({
  host: {
    '(dragover)': 'onDragOver($event)',
    '(drop)': 'onDrop($event)',
  },
  imports: [LampButton, RecordSection, SoundEditor, SoundMaster, SoundSection, SoundWaveStrip],
  selector: 'lm-sounds-view',
  styleUrl: './sounds-view.css',
  templateUrl: './sounds-view.html',
})
export class SoundsView {
  protected readonly store = inject(DeskStore);
  protected readonly accept = SOUND_FILE_ENDINGS.join(',');

  protected readonly chosen = this.store.chosenSound;
  protected readonly sound = computed(() => this.store.soundsByNumber().get(this.chosen()));
  protected readonly playback = computed(() => this.store.soundPlaybacks().get(this.chosen()));
  /** True while the chosen sound plays, also held by a pause. */
  protected readonly playing = computed(() => this.playback()?.playing ?? false);
  /** True while a pause (of this view, or of the stack) holds it where it is. */
  protected readonly paused = computed(() => this.playing() && this.playback()?.paused === true);
  /** True while it plays and is heard going on: the key says Pause then. */
  protected readonly running = computed(() => this.playing() && !this.paused());

  /** The file that goes to the desk program now, as the page says it; empty while none does. */
  protected readonly sending = signal('');

  // Stops the file on its way (the key Stop): the files after it are not sent either.
  private sendStop: AbortController | null = null;

  /** The key Stop beside the file on its way: it goes no further, nor do the files after it. */
  protected stopSending(): void {
    this.sendStop?.abort();
  }

  private readonly picker = viewChild<ElementRef<HTMLInputElement>>('picker');

  /** One sentence about the sound that is chosen. */
  protected readonly summary = computed(() => {
    if (!this.store.soundsKnown())
      return 'The desk program does not know sounds yet: start the newest Lunet.';
    const sound = this.sound();
    if (!sound)
      return `Sound ${this.chosen()} is empty. Add a file to it, or choose another sound by its name.`;
    const playback = this.playback();
    const state = playback?.missing
      ? 'its file cannot be played'
      : !playback?.playing
        ? 'quiet'
        : playback.fading
          ? 'fading'
          : 'playing';
    return `Sound ${sound.number}, ${sound.name || 'without a name'}: ${sound.file}, ${timeText(sound.seconds)}, ${state}.`;
  });

  /**
   * Play: a sound that does not play starts as its key starts it (in its fade in, from its start); a paused
   * one goes on from where it is. Pause: one that plays stays where it is, silent, until Play.
   */
  protected playOrPause(): void {
    const number = this.chosen();
    if (!this.playing()) this.store.soundControl(number, 'go', 1);
    else this.store.soundControl(number, 'pause', this.paused() ? 0 : 1);
  }

  /** Stop: at once, not in its fade out, and from its start the next time it plays. */
  protected stop(): void {
    if (this.playing()) this.store.soundControl(this.chosen(), 'stop');
  }

  protected pick(): void {
    this.picker()?.nativeElement.click();
  }

  protected async onFiles(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const files = [...(field.files ?? [])];
    field.value = '';
    await this.add(files);
  }

  // Files dragged over the view can be dropped whatever number is chosen: they go to it when it is empty, else to
  // the next empty numbers (see add). While the stack is live nothing is added; the page's guard keeps the browser
  // from opening the file instead (App).
  protected onDragOver(event: DragEvent): void {
    if (!this.store.live() && event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  protected async onDrop(event: DragEvent): Promise<void> {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    if (this.store.live()) {
      this.store.tell('While the stack is live no sound can be added.');
      return;
    }
    await this.add([...(event.dataTransfer.files ?? [])]);
  }

  /**
   * Files become sounds, in the order of their names (2 before 10), under empty numbers only: the
   * chosen number when it is empty, and the next empty numbers after it; no sound is replaced. Each file
   * goes to the desk program first; one it does not take ends the row, and the page says why. A number
   * can get a sound while its file is on its way (from another device, or a project loaded): the file
   * takes the next empty one then. The page says where they went when that is not the chosen number
   * alone.
   */
  private async add(chosen: File[]): Promise<void> {
    if (chosen.length === 0 || this.store.live()) return;
    if (this.sending()) {
      // one sending at a time: say so, rather than leave these out without a word
      this.store.tell('A file is on its way to the desk program: wait until it is in, or stop it, then add these.');
      return;
    }
    const files = [...chosen].sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
    );
    const start = this.chosen();
    let number = this.sound() ? this.nextFree(start) : start;
    if (number === null) {
      this.store.tell(
        'Every sound this device shows has a file: Settings, General can show more sounds.',
      );
      return;
    }
    const added: number[] = [];
    const stop = new AbortController();
    this.sendStop = stop;
    try {
      for (const [index, file] of files.entries()) {
        this.sending.set(
          `${file.name}, ${fileSize(file.size)}` + (files.length > 1 ? ` (${index + 1} of ${files.length})` : ''),
        );
        const info = await uploadSoundFile(file, stop.signal);
        if (info === SENDING_STOPPED) {
          const before = added.length > 0 ? `${addedText(added)} ` : '';
          const after = index + 1 < files.length ? ', and the files after it were not sent.' : '.';
          this.store.tell(`${before}${file.name} was stopped on its way${after}`);
          return;
        }
        if (typeof info === 'string') {
          this.store.tell(info);
          return;
        }
        const free: number | null = this.store.soundsByNumber().has(number) ? this.nextFree(number) : number;
        if (free === null) {
          this.store.tell(leftOutText(added, files.length - index));
          return;
        }
        this.store.setSound(newSound(free, info));
        added.push(free);
        if (index === files.length - 1) break;
        const next = this.nextFree(free);
        if (next === null) {
          this.store.tell(leftOutText(added, files.length - index - 1));
          return;
        }
        number = next;
      }
      if (added.length > 1 || added[0] !== start) this.store.tell(addedText(added));
    } finally {
      this.sending.set('');
      this.sendStop = null;
    }
  }

  // The next number after this one without a sound, going round the numbers this device shows (Settings); null when every one has one.
  private nextFree(after: number): number | null {
    const taken = this.store.soundsByNumber();
    const count = this.store.shownSounds();
    for (let step = 1; step < count; step++) {
      const number = ((after - 1 + step) % count) + 1;
      if (!taken.has(number)) return number;
    }
    return null;
  }
}

/** Where files went: "The file is sound 9 now.", "The 4 files are sounds 3, 5 and 9 to 10 now." */
function addedText(numbers: readonly number[]): string {
  return numbers.length === 1
    ? `The file is sound ${numbers[0]} now.`
    : `The ${numbers.length} files are sounds ${numberList(numbers)} now.`;
}

/** Where files went, if any did, and how many found no empty number: "Every sound shown has a file now: 1 file was left out." */
function leftOutText(added: readonly number[], left: number): string {
  const before = added.length > 0 ? `${addedText(added)} ` : '';
  return `${before}Every sound shown has a file now: ${left} ${left === 1 ? 'file was' : 'files were'} left out.`;
}

/** Numbers as people write them: three or more in a row as "9 to 13", the last after "and". */
function numberList(numbers: readonly number[]): string {
  const parts: string[] = [];
  for (let at = 0; at < numbers.length;) {
    let end = at;
    while (end + 1 < numbers.length && numbers[end + 1] === numbers[end] + 1) end++;
    if (end - at >= 2) {
      parts.push(`${numbers[at]} to ${numbers[end]}`);
      at = end + 1;
    } else {
      parts.push(String(numbers[at]));
      at++;
    }
  }
  return parts.length === 1
    ? parts[0]
    : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
