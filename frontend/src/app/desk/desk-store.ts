import { Service } from '@angular/core';
import { DEFAULT_BPM } from './tempo';
import { DeskState, MEMORY_COUNT, NO_SOLO } from './desk-types';
import type { DeskParts } from './hub-contract';
import { NO_LISTEN } from '../sounds/sounds';
import { DEFAULT_PULSE_LEVEL, NO_SOUND_TO_LIGHT } from '../sounds/sound-to-light';
import { allFalse, FAULT_MS, withItem, zeros } from './store/desk-store-helpers';
import { DeskStoreConsole } from './store/desk-store-console';

/**
 * The state of the desk as this page sees it, and everything the page can do with it.
 *
 * The backend holds the real state. The page changes its own copy at once, so that
 * faders feel direct, and tells the backend. Changes made elsewhere come back as messages.
 *
 * DeskStore is built in layers, one file each in desk/store, the way the desk program's Desk is one
 * class in several files: state, faders, effects, sounds, solo, stack and project, each extending the
 * one before. Here on top: the messages of the backend, and what it sends when the page connects.
 */
@Service()
export class DeskStore extends DeskStoreConsole {
  constructor() {
    super();
    const connection = this.connection;

    // News of a fader this page has just moved itself is older than its move (see sendFader): it does not count.
    connection.on('ChannelChanged', (channel, level) => {
      if (this.faderNewsOld(`channel ${channel}`)) return;
      this.channels.update((levels) => withItem(levels, channel - 1, level));
      this.claimChannel(channel);
    });
    // the channel faders a cue of many lights moves, in one message for a round of the desk's clock
    connection.on('ChannelsChanged', (channels, levels) => this.takeChannels(channels, levels));
    connection.on('MemoryLevelChanged', (memory, level) => {
      if (this.faderNewsOld(`memory ${memory}`)) return;
      this.claimMemory(memory, level);
      this.memoryLevels.update((levels) => withItem(levels, memory - 1, level));
    });
    // one level of a look, from the Memories table of any page: no look is fetched again
    connection.on('MemoryChannelChanged', (memory, channel, level) => this.takeMemoryChannel(memory, channel, level));
    connection.on('MemoryChannelsChanged', (memory, channels, level) => this.takeMemoryChannels(memory, channels, level));
    connection.on('ChannelNoteChanged', (channel, text) =>
      this.channelNotes.update((notes) => withItem(notes, channel - 1, text)),
    );
    connection.on('MemoryNoteChanged', (memory, text) =>
      this.memoryNotes.update((notes) => withItem(notes, memory - 1, text)),
    );
    connection.on('IndependentChanged', (key, channel) =>
      this.independents.update((channels) => withItem(channels, key - 1, channel)),
    );
    connection.on('MemoryIndependentChanged', (key, memory) =>
      this.memoryIndependents.update((memories) => withItem(memories, key - 1, memory)),
    );
    connection.on('MasterChanged', (level) => {
      if (!this.faderNewsOld('master')) this.master.set(level);
    });
    connection.on('BlackoutChanged', (on) => this.blackout.set(on));
    connection.on('DeskChanged', (desk, changed) => this.takeDesk(desk, changed));
    connection.on('BoxesChanged', (boxes) => this.boxes.set(boxes));
    connection.on('OutputsChanged', (outputs) => this.outputs.set(outputs));
    connection.on('ProjectChanged', (project) => this.project.set(project));
    connection.on('StackChanged', (stack) => this.stack.set(stack));
    connection.on('PlaybackChanged', (playback) => this.takePlayback(playback));
    connection.on('LanAccessChanged', (lan) => this.lan.set(lan));
    connection.on('LanDevicesChanged', (devices) => this.lanDevices.set(devices));
    connection.on('HistoryChanged', (history) => this.history.set(history));
    connection.on('RateChanged', (on, bpm) => {
      this.rateOn.set(on);
      this.bpm.set(bpm);
    });
    connection.on('PulseChanged', (on, level, input) => {
      this.pulseOn.set(on);
      this.pulseLevel.set(level);
      this.pulseInput.set(input ?? '');
    });
    connection.on('AutosaveChanged', (options) => this.autosave.set(options));
    connection.on('StartOptionsChanged', (options) => this.startOptions.set(options));
    // A show the desk program kept waits for a choice; once made (none), the page takes the whole desk anew.
    connection.on('RecoveryChanged', (offer) => {
      this.recovery.set(offer ?? null);
      if (!offer) connection.takeAllAgain();
    });
    connection.on('StageChanged', (plan) => this.takeStage(plan));
    connection.on('LightsChanged', (info) => this.lightsInfo.set(info));
    // Work of the desk program in the background failed and goes on: said in the top bar, for longer than a notice.
    connection.on('Fault', (text) => this.say(text, FAULT_MS));
    connection.on('ConsoleChanged', (plan) => this.consolePlan.set(plan));
    connection.on('ConsoleClocksChanged', (clocks) => this.takeConsoleClocks(clocks ?? []));
    connection.on('ConsoleBeatsChanged', (lit) => this.takeConsoleBeats(lit ?? []));
    connection.on('LiveEffectsChanged', (effects) => this.liveEffects.set(effects ?? []));
    connection.on('GivenPresetsChanged', (presets) => this.givenPresets.set(presets ?? []));
    // Only the page that presses the keys gets these: a lit button of the beat flashes on a beat.
    connection.on('ConsoleBeat', (control, down) => this.beatConsole(control, down));
    connection.on('SoloChanged', (solo) => this.solo.set(solo));
    connection.on('NotesChanged', (notes) => this.notes.set(notes ?? ''));
    connection.on('SequenceSpeedChanged', (memory, speed) =>
      this.sequences.update((all) =>
        all[memory] ? { ...all, [memory]: { ...all[memory], speed } } : all,
      ),
    );
    connection.on('EffectsChanged', (effects) => this.takeEffects(effects ?? []));
    connection.on('EffectPlaybackChanged', (playback) =>
      this.takeEffectPlaybacks([playback], false),
    );
    connection.on('SoundsChanged', (sounds) => this.takeSounds(sounds ?? []));
    connection.on('SoundPlaybackChanged', (playback) => this.takeSoundPlaybacks([playback], false));
    connection.on('SoundMasterChanged', (decibels, mute) => {
      this.soundDecibels.set(decibels);
      this.soundMute.set(mute);
    });
    connection.on('SoundOutputChanged', (output) => this.soundOutputNews.set(output));
    connection.on('SoundListenChanged', (listen) => this.listen.set(listen ?? NO_LISTEN));
    connection.on('SoundToLightChanged', (light) =>
      this.takeSoundToLight(light ?? NO_SOUND_TO_LIGHT),
    );
    connection.on('SoundIndependentChanged', (key, sound) =>
      this.soundIndependents.update((sounds) => withItem(sounds, key - 1, sound)),
    );
    connection.on('EffectIndependentChanged', (key, effect) =>
      this.effectIndependents.update((effects) => withItem(effects, key - 1, effect)),
    );

    connection.whenConnected(() => void this.refresh());
    connection.start();

    this.followWindowSize();
  }

  /** Fetches the whole state. Runs on every connect, so a reconnect cannot leave the page out of date. */
  protected async refresh(): Promise<void> {
    try {
      const welcome = await this.connection.invoke('Hello');
      // Another version came back (an update, or run.cmd again): its page is another one too.
      const before = this.version();
      if (before && welcome.version && welcome.version !== before) {
        this.reloadPage();
        return;
      }
      this.version.set(welcome.version);
      this.takeDesk(welcome.desk);
      this.boxes.set(welcome.boxes ?? []);
      this.outputs.set(welcome.outputs ?? []);
      this.listen.set(welcome.listen ?? NO_LISTEN);
      this.takeSoundToLight(welcome.soundToLight ?? NO_SOUND_TO_LIGHT);
      this.project.set(welcome.project);
      this.loaded.set(true);
      void this.fetchLan();
      void this.fetchHistory();
      void this.fetchAutosave();
      void this.fetchStartOptions();
      void this.fetchRecovery();
      void this.tellRecovered();
      void this.fetchConsoleClocks();
      void this.fetchConsoleBeats();
    } catch {
      // The connection dropped again before the answer arrived. The next connect asks again.
    }
  }

  /** Loads the page again, from the desk program that answers now. */
  protected reloadPage(): void {
    location.reload();
  }

  /**
   * The whole desk, and what else of the project changed with it: a page asks only for that again. Clear and Go to cue
   * change none of it, a stored memory its own look. Without `changed` (a connect, a project opened, undo) all of it
   * may be another one.
   */
  protected takeDesk(desk: DeskState, changed?: DeskParts | null): void {
    this.universes.set(desk.universes ?? 1);
    this.projectNumber.set(desk.projectNumber ?? 0);
    this.channels.set(desk.channels);
    this.memoryLevels.set(desk.memoryLevels);
    this.memoryStored.set(desk.memoryStored);
    this.memorySequence.set(desk.memorySequence ?? allFalse(MEMORY_COUNT));
    // An older desk program does not know notes or independent keys and leaves them out.
    // Then the page keeps what it has, instead of falling back to empty notes and keys 1 to 16.
    if (desk.channelNotes) this.channelNotes.set(desk.channelNotes);
    if (desk.memoryNotes) this.memoryNotes.set(desk.memoryNotes);
    if (desk.independents) this.independents.set(desk.independents);
    if (desk.memoryIndependents) this.memoryIndependents.set(desk.memoryIndependents);
    if (desk.effectIndependents) this.effectIndependents.set(desk.effectIndependents);
    if (desk.soundIndependents) this.soundIndependents.set(desk.soundIndependents);
    if (desk.effects) this.takeEffectPlaybacks(desk.effects, true);
    if (desk.sounds) this.takeSoundPlaybacks(desk.sounds, true);
    if (desk.soundDecibels !== undefined) this.soundDecibels.set(desk.soundDecibels);
    if (desk.soundMute !== undefined) this.soundMute.set(desk.soundMute);
    this.master.set(desk.master);
    this.blackout.set(desk.blackout);
    this.bpm.set(desk.bpm ?? DEFAULT_BPM);
    this.rateOn.set(desk.rateOn ?? false);
    this.pulseOn.set(desk.pulseOn ?? false);
    this.liveEffects.set(
      (desk.liveEffects ?? []).map((live) => ({ effect: live.effect, lights: [...live.lights] })),
    );
    this.givenPresets.set(
      (desk.givenPresets ?? []).map((held) => ({ preset: held.preset, lights: [...held.lights] })),
    );
    this.pulseLevel.set(desk.pulseLevel ?? DEFAULT_PULSE_LEVEL);
    this.pulseInput.set(desk.pulseInput ?? '');
    this.solo.set(desk.solo ?? NO_SOLO);
    // The order in which faders took the attributes of the lights; the page counts on from there.
    const channelClaims = desk.channelClaims ?? zeros(desk.channels.length);
    const memoryClaims = desk.memoryClaims ?? zeros(MEMORY_COUNT);
    this.channelClaims.set(channelClaims);
    this.memoryClaims.set(memoryClaims);
    this.claimCount = Math.max(this.claimCount, ...channelClaims, ...memoryClaims);
    if (changed) {
      if (changed.memories.length > 0) void this.fetchLooksOf(changed.memories);
      if (changed.sequences) void this.fetchSequencesAndStack();
      return;
    }
    void this.fetchMemoryLooks();
    void this.fetchSequencesAndStack();
    void this.fetchStage();
    void this.fetchConsole();
    // A project opened, new or taken back has its clocks and buttons of the beat as the desk program says.
    void this.fetchConsoleClocks();
    void this.fetchConsoleBeats();
    void this.fetchNotes();
    void this.fetchEffects();
    void this.fetchSounds();
  }
}
