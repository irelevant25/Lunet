import { computed } from '@angular/core';
import {
  BoxPlan,
  BoxSettingsView,
  DEFAULT_STAGE_HEIGHT,
  EMPTY_STAGE,
  FoundNode,
  InputPlan,
  InputView,
  NetworkChoice,
  NO_HISTORY,
  OutputPlan,
  ProjectInfo,
  ProjectList,
  StagePlan,
  StartOptions,
} from '../desk-types';
import type { LanReach, QlcKindSent } from '../hub-contract';
import { IDLE } from '../function-mode';
import { FAULT_MS, RECOVERED_NOTICE_MS } from './desk-store-helpers';
import { DeskStoreStack } from './desk-store-stack';

/**
 * A layer of DeskStore: the project and what goes with it: the stage plan and its picture, the
 * universes, boxes and outputs, the autosave, undo and redo, LAN, the project's files, Import and
 * Export, and the notes of the project.
 */
export abstract class DeskStoreProject extends DeskStoreStack {
  /**
   * The note under the key of a fixture, or of a group, on the Fixtures page. It belongs to the
   * stage plan, which goes to the desk program whole.
   */
  setLightNote(lightId: number, note: string): void {
    const plan = this.stage();
    if ((plan.lights.find((light) => light.id === lightId)?.note ?? '') === note) return;
    this.setStage({
      ...plan,
      lights: plan.lights.map((light) => (light.id === lightId ? { ...light, note } : light)),
    });
  }

  setGroupNote(groupId: number, note: string): void {
    const plan = this.stage();
    if ((plan.groups.find((group) => group.id === groupId)?.note ?? '') === note) return;
    this.setStage({
      ...plan,
      groups: plan.groups.map((group) => (group.id === groupId ? { ...group, note } : group)),
    });
  }

  /**
   * Takes the stage plan as the owner edited it: shown at once, and sent whole. The desk
   * program answers every page with the plan as it keeps it; if it refuses, the page says why
   * and fetches the plan it has.
   */
  setStage(plan: StagePlan): void {
    this.stage.set(plan);
    this.connection.invoke('SetStage', plan).catch((error: Error) => {
      this.say(error.message);
      void this.fetchStage();
    });
  }

  /**
   * Puts a picture under the plan (a data URL of a JPEG, PNG or WebP image), or takes it away
   * (null). Shown at once; the desk program answers every page with the plan, which names it.
   */
  setStagePicture(picture: string | null): void {
    this.stagePicture.set(picture);
    this.connection.invoke('SetStagePicture', picture).catch((error: Error) => {
      this.say(error.message);
      this.stagePictureId = null; // fetched again with the plan
      void this.fetchStage();
    });
  }

  /**
   * How many universes the project has, 1 to 8. The desk program refuses fewer while a step, a
   * light of the plan or an independent key uses a channel of a universe that would go; the page
   * then says why. The whole desk comes back with the new number of channels.
   */
  setUniverses(universes: number): void {
    if (this.live() || universes === this.universes()) return;
    this.run('SetUniverses', universes);
  }

  /**
   * The project's list of boxes as the Boxes window changed it: a box added by hand, an output
   * given another universe, a box taken out; an empty list for automatic. The desk program
   * answers every page with the boxes as they are then. Rejects with its message when it refuses
   * the list (an address that is none, a box listed twice, the stack live).
   */
  async setBoxes(boxes: readonly BoxPlan[]): Promise<void> {
    await this.connection.invoke('SetBoxes', boxes);
  }

  /**
   * A box's settings of its own, kept in the box: they go to it, and its next ping says them back to every page. Not
   * a step of Undo: they are the box's, not the project's.
   */
  setBoxSettings(address: string, settings: BoxSettingsView): void {
    this.run('SetBoxSettings', address, settings);
  }

  /** What the PC's network adapters say of the boxes: two boxes at one number, a box's cable without an address. */
  async fetchBoxNotes(): Promise<string[]> {
    try {
      return await this.connection.invoke('GetBoxNotes');
    } catch {
      return []; // a desk program of before them, or a page on the LAN that may not ask
    }
  }

  /** The look a box sends now goes into its preset 1, for its quiet setting to go to. */
  storeBoxLook(address: string): void {
    this.run('StoreBoxLook', address);
  }

  /**
   * The project's outputs besides its boxes as the Outputs window changed them: an Art-Net node,
   * sACN or a USB interface added, a port changed, an output taken out. The desk program answers
   * every page with the outputs and their states. Rejects with its message when it refuses the
   * list (an address that is none, an output listed twice, Art-Net to a dmxbox, the stack live).
   */
  async setOutputs(outputs: readonly OutputPlan[]): Promise<void> {
    await this.connection.invoke('SetOutputs', outputs);
  }

  /**
   * The project's inputs, with whether levels come and from whom; null when the desk program did not answer (or is
   * one of before them), so that a page keeps what it shows rather than an empty list it could send back.
   */
  async fetchInputs(): Promise<InputView[] | null> {
    try {
      const views = (await this.connection.invoke('GetInputs')) ?? [];
      return views.map((view) => ({
        ...view,
        plan: { kind: view.plan.kind === 'sacn' ? 'sacn' : 'artnet', address: view.plan.address, universe: view.plan.universe },
      }));
    } catch {
      return null;
    }
  }

  /**
   * The project's inputs as the Outputs tab changed them: one added, given another address or universe, or taken out.
   * One step of Undo. Rejects with the desk's message when it refuses the list (an input twice, an address that is none).
   */
  async setInputs(inputs: readonly InputPlan[]): Promise<void> {
    await this.connection.invoke(
      'SetInputs',
      inputs.map((input) => ({ kind: input.kind, address: input.address, universe: input.universe })),
    );
  }

  /**
   * Asks the Art-Net nodes on the PC's networks to answer: those that did, after a second and a
   * half. The answer comes as a stream (DeskConnection.ask), so the page's other calls go on meanwhile.
   */
  async findArtNetNodes(): Promise<FoundNode[]> {
    return (await this.connection.ask('FindArtNetNodes')) ?? [];
  }

  /** The serial ports of the PC, for a DMX USB interface; none from a desk program without outputs. */
  async serialPorts(): Promise<string[]> {
    try {
      return (await this.connection.invoke('GetSerialPorts')) ?? [];
    } catch {
      return [];
    }
  }

  /** The networks of the PC a broadcast or a multicast can go out on. */
  async networks(): Promise<NetworkChoice[]> {
    try {
      return (await this.connection.invoke('GetNetworks')) ?? [];
    } catch {
      return [];
    }
  }

  /** Switches the autosave and sets how often it keeps the work (on the PC only). */
  setAutosave(on: boolean, seconds: number): void {
    this.autosave.set({ on, seconds });
    this.connection
      .invoke('SetAutosave', on, seconds)
      .then((options) => {
        if (options) this.autosave.set(options);
      })
      .catch((error: Error) => this.say(error.message));
  }

  /**
   * Undo: what the project holds goes back to how it was before its last change. Memories,
   * sequences, the stack, notes and the independent keys count; the faders and Clear do not.
   * While the stack is live it works for what was changed while it is (Update, the text of a cue, a cue skipped).
   */
  undo(): void {
    this.moveInHistory('Undo', 'Undone');
  }

  /** Redo: a change that was undone is made again. */
  redo(): void {
    this.moveInHistory('Redo', 'Redone');
  }

  /** True while the next step of undo waits for the stack to be switched off: it was made before it went live. */
  readonly undoWaits = computed(() => this.live() && this.history().undoLive !== true);
  /** The same for redo. */
  readonly redoWaits = computed(() => this.live() && this.history().redoLive !== true);

  protected moveInHistory(method: 'Undo' | 'Redo', done: string): void {
    if (method === 'Undo' ? this.undoWaits() : this.redoWaits()) return;
    // Fader moves of just before reach the desk first: a memory may be stored again by redo.
    this.flushOutbox();
    this.connection
      .invoke(method)
      .then((what) => this.say(`${done}: ${what}.`))
      .catch((error: Error) => this.say(error.message));
  }

  /**
   * Lets other devices in the network use the desk (with the password), or cuts them off.
   * Only a page on the PC itself can do this.
   */
  setLan(on: boolean): void {
    const lan = this.lan();
    if (!lan?.local || lan.on === on) return;
    // Lit at once. The desk answers with the address and the password a moment later.
    this.lan.set({ ...lan, on, password: on ? lan.password : null });
    this.run('SetLanAccess', on);
  }

  /**
   * Chooses the address of this PC at which devices in the network may come in, or lets the
   * desk choose by itself (null). The devices that are connected connect again.
   */
  setLanAddress(address: string | null): void {
    if (!this.lan()?.local) return;
    this.run('SetLanAddress', address);
  }

  /**
   * Makes the typed text the LAN password: every device has to give the new one. Resolves when
   * the desk took it; rejects with the desk's message (too short, other characters) when it did not.
   */
  async setLanPassword(password: string): Promise<void> {
    await this.connection.invoke('SetLanPassword', password);
  }

  /** Makes a new random LAN password. */
  newLanPassword(): void {
    if (!this.lan()?.local) return;
    this.run('NewLanPassword');
  }

  /**
   * Whether phones and tablets can reach the desk, as Windows has it: the network they come in through and
   * Windows Firewall. Null on another device than the PC; rejects when the desk program cannot answer.
   */
  async checkLanReach(): Promise<LanReach | null> {
    if (!this.lan()?.local) return null;
    return this.connection.invoke('GetLanReach');
  }

  /**
   * Asks Windows to let phones and tablets in to the desk program: Windows asks the owner on the PC first.
   * Resolves with the check after it; rejects with the desk's message (the owner said no).
   */
  async allowLanInFirewall(): Promise<LanReach> {
    // a stream of one: Windows' question stays open as long as the owner takes, and the page goes on meanwhile
    const reach = await this.connection.ask('AllowLanInFirewall');
    if (!reach) throw new Error('The desk program gave no answer.');
    return reach;
  }

  /** The devices that gave the LAN password, asked anew (the LAN tab on the PC); then the desk program tells each change. */
  async loadLanDevices(): Promise<void> {
    try {
      this.lanDevices.set((await this.connection.invoke('GetLanDevices')) ?? []);
    } catch {
      this.lanDevices.set([]); // another device, or a desk program from before the list
    }
  }

  /** Cuts one device off: it loses the desk and gives the password again; the others stay in. */
  async cutLanDevice(id: string): Promise<void> {
    try {
      this.lanDevices.set((await this.connection.invoke('CutLanDevice', id)) ?? []);
    } catch (error) {
      this.say(error instanceof Error ? error.message : String(error));
    }
  }

  /** Takes the desk program's rules out of Windows Firewall again (Windows asks the owner on the PC first). */
  async takeBackFromFirewall(): Promise<LanReach> {
    const reach = await this.connection.ask('TakeBackFromFirewall');
    if (!reach) throw new Error('The desk program gave no answer.');
    return reach;
  }

  /** Opens Windows' settings of the network phones and tablets come in through, on the PC. */
  openNetworkSettings(): void {
    if (!this.lan()?.local) return;
    this.run('OpenNetworkSettings');
  }

  listProjects(): Promise<ProjectList> {
    return this.connection.invoke('GetProjects');
  }

  /**
   * Saves the project under a name in the projects folder; null saves it to the file it has, wherever that is. A sound
   * whose file the desk program does not have is not in the file: the notice names it, for longer.
   */
  async saveProject(name: string | null): Promise<void> {
    // Save, Load and their kind answer as streams of one: they run beside the page's other calls, so its faders and
    // keys go on while a gigabyte of sounds is written
    const saved = await this.connection.ask('SaveProject', name);
    const missing = saved?.missing ?? [];
    this.takeProject(saved && { name: saved.name, path: saved.path, unsaved: saved.unsaved });
    const said = `Project "${name ?? this.project().name}" saved`;
    if (missing.length > 0) this.say(`${said} without the files of these sounds: ${missing.join(', ')}`, FAULT_MS);
    else this.say(said);
  }

  // The project the desk program answers with; none, of a stream that ended without its item, changes nothing.
  private takeProject(project: ProjectInfo | null | undefined): void {
    if (project) this.project.set(project);
  }

  /** Starts an empty project: no memories, no notes, every fader at zero. */
  async newProject(): Promise<void> {
    this.mode.set(IDLE);
    this.dropOutbox();
    this.project.set(await this.connection.invoke('NewProject'));
  }

  async loadProject(name: string): Promise<void> {
    this.mode.set(IDLE);
    this.takeProject(await this.connection.ask('LoadProject', name));
  }

  /** Opens one of the examples that come with the desk program, as loading does; the example itself stays as it is. */
  async loadExample(name: string): Promise<void> {
    this.mode.set(IDLE);
    this.takeProject(await this.connection.ask('LoadExample', name));
  }

  /** Brings an earlier version of a project back (its path as the list gives it): as that project, not saved. */
  async loadEarlierVersion(path: string): Promise<void> {
    this.mode.set(IDLE);
    this.takeProject(await this.connection.ask('LoadEarlierVersion', path));
  }

  /** Loads one of the recent projects, wherever its file is (its path as the list gives it). */
  async loadRecentProject(path: string): Promise<void> {
    this.mode.set(IDLE);
    this.takeProject(await this.connection.ask('LoadRecentProject', path));
  }

  /**
   * Opens a project file from anywhere on the PC: Windows' Open window shows on the PC, and this answers when it
   * closes. The project keeps that file. False when the window was closed without a file.
   */
  async openProjectFile(): Promise<boolean> {
    const project = await this.connection.ask('OpenProjectFile');
    if (!project) return false;
    this.mode.set(IDLE);
    this.project.set(project);
    return true;
  }

  /** The open project as its file says it, for Export. Nothing changes. */
  exportProject(): Promise<string> {
    return this.connection.invoke('ExportProject');
  }

  /**
   * Opens a project file from this device (Import) in place of the open project, as loading does.
   * The project is called `name` and has no file in the projects folder until it is saved.
   */
  async importProjectFile(name: string, text: string): Promise<void> {
    this.mode.set(IDLE);
    this.dropOutbox();
    this.project.set(await this.connection.invoke('ImportProjectFile', name, text));
  }

  /**
   * Puts a stage from a file of this device (Import) in place of the project's: its lights, groups and picture.
   * Resolves with a sentence for each part that names lights or groups the new plan does not have.
   */
  async importStage(text: string): Promise<readonly string[]> {
    return (await this.connection.invoke('ImportStage', text)) ?? [];
  }

  /**
   * Takes parts of a project from a file of this device (Import) into the open project, in place of its own: one
   * step of undo; the faders, the name and the file of the project stay. Resolves with a sentence for each part
   * that names lights or groups the patch does not have.
   */
  async importProjectParts(text: string, parts: readonly string[]): Promise<readonly string[]> {
    return (await this.connection.invoke('ImportProjectParts', text, [...parts])) ?? [];
  }

  /**
   * The notes as the Notes view wrote them: shown here at once, and kept by the desk program,
   * which tells the other pages. `projectNumber` is the project they were written for. Rejects with the desk
   * program's message when it refuses them (while the stack is live, when they are too long, or when another
   * project was opened meanwhile).
   */
  async setNotes(notes: string, projectNumber: number): Promise<void> {
    this.notes.set(notes);
    try {
      await this.connection.invoke('SetNotes', notes, projectNumber);
    } catch (error) {
      void this.fetchNotes(); // the notes the desk program keeps, in place of those it refused
      throw error;
    }
  }

  /**
   * Opens the show of a theatre console, from a file in the USITT ASCII format, as a project in
   * place of the open one, as loading does. Gives back what the desk made of it, sentence by sentence.
   */
  async importShow(fileName: string, text: string): Promise<string[]> {
    this.mode.set(IDLE);
    const answer = await this.connection.invoke('ImportProject', fileName, text);
    this.project.set(answer.project);
    return answer.report;
  }

  /**
   * Opens a workspace of QLC+ (.qxw) as a project in place of the open one, as loading does, with
   * the kinds of lights the page found for its fixtures. Gives back what the desk made of it, sentence by sentence.
   */
  async importQlcWorkspace(fileName: string, text: string, kinds: readonly QlcKindSent[]): Promise<string[]> {
    this.mode.set(IDLE);
    const answer = await this.connection.invoke('ImportQlcWorkspace', fileName, text, kinds);
    this.project.set(answer.project);
    return answer.report;
  }

  protected async fetchLan(): Promise<void> {
    try {
      this.lan.set((await this.connection.invoke('GetLanAccess')) ?? null);
    } catch {
      // A desk program from before LAN does not know the question. Then the page has no LAN key. A connection that went
      // meanwhile says nothing of it: the page still knows whether it is on the PC, and what it says of the lost desk
      // goes by that.
      if (this.connection.online()) this.lan.set(null);
    }
  }

  protected async fetchHistory(): Promise<void> {
    try {
      this.history.set((await this.connection.invoke('GetHistory')) ?? NO_HISTORY);
    } catch {
      // A desk program from before undo: nothing can be undone.
      this.history.set(NO_HISTORY);
    }
  }

  /** Sets what the desk program does as it starts (on the PC only). */
  setStartOptions(options: StartOptions): void {
    const before = this.startOptions();
    this.startOptions.set(options);
    this.connection
      .invoke('SetStartOptions', options)
      .then((set) => {
        if (set) this.startOptions.set(set);
      })
      .catch((error: Error) => {
        this.startOptions.set(before); // refused (parked channels mistyped): as they were
        this.say(error.message);
      });
  }

  /** The show that stopped continues where it stood. */
  continueShow(): void {
    this.connection.invoke('ContinueShow').catch((error: Error) => this.say(error.message));
  }

  /** The show that stopped does not continue: the desk goes on clean. */
  startClean(): void {
    this.connection.invoke('StartClean').catch((error: Error) => this.say(error.message));
  }

  protected async fetchStartOptions(): Promise<void> {
    try {
      this.startOptions.set((await this.connection.invoke('GetStartOptions')) ?? null);
    } catch {
      // A desk program from before the start options.
      this.startOptions.set(null);
    }
  }

  protected async fetchRecovery(): Promise<void> {
    try {
      this.recovery.set((await this.connection.invoke('GetRecovery')) ?? null);
    } catch {
      // A desk program from before the way back into a show.
      this.recovery.set(null);
    }
  }

  protected async fetchAutosave(): Promise<void> {
    try {
      this.autosave.set((await this.connection.invoke('GetAutosave')) ?? null);
    } catch {
      // A desk program from before the autosave options.
      this.autosave.set(null);
    }
  }

  // Once per page: unsaved work that the desk program brought back at its start.
  protected async tellRecovered(): Promise<void> {
    if (this.recoveryTold) return;
    try {
      const kept = await this.connection.invoke('GetRecovered');
      if (!kept) return;
      this.recoveryTold = true;
      this.say(
        `The work that was not saved when the desk program stopped (${kept.slice(11, 16)}) is back. ` +
          'Save it, or load the project again to drop it.',
        RECOVERED_NOTICE_MS,
      );
    } catch {
      // A desk program from before the autosave.
    }
  }

  protected async fetchNotes(): Promise<void> {
    try {
      this.notes.set((await this.connection.invoke('GetNotes')) ?? '');
      this.notesKnown.set(true);
    } catch {
      // A desk program from before notes. The Notes view says so. A connection that went meanwhile says nothing of the
      // notes: they stay as they are, also under the hands of someone who writes them, until the whole desk comes again.
      if (!this.connection.online()) return;
      this.notes.set('');
      this.notesKnown.set(false);
    }
  }

  protected async fetchStage(): Promise<void> {
    try {
      this.takeStage((await this.connection.invoke('GetStage')) ?? EMPTY_STAGE);
      this.stageKnown.set(true);
    } catch {
      // A desk program from before stage plans. The Stage view says so.
      this.takeStage(EMPTY_STAGE);
      this.stageKnown.set(false);
    }
  }

  // The plan as the desk program keeps it, with the picture it names: fetched when that is another one.
  protected takeStage(plan: StagePlan): void {
    // Every light with its list of places, each with its shape and size.
    const filled: StagePlan = {
      ...EMPTY_STAGE,
      ...plan,
      lights: (plan.lights ?? []).map((light) => ({
        ...light,
        places: (light.places ?? []).map((place) => ({
          ...place,
          shape: place.shape ?? 'round',
          width: place.width ?? 1,
          depth: place.depth ?? 1,
        })),
      })),
      types: plan.types ?? [],
      groups: plan.groups ?? [],
      stageHeight: plan.stageHeight ?? DEFAULT_STAGE_HEIGHT,
      trusses: plan.trusses ?? [],
    };
    this.stage.set(filled);
    if (filled.pictureId === this.stagePictureId) return;

    this.stagePictureId = filled.pictureId;
    if (filled.pictureId === null) {
      this.stagePicture.set(null);
      return;
    }
    const wanted = filled.pictureId;
    this.connection
      .invoke('GetStagePicture')
      .then((picture) => {
        if (this.stagePictureId === wanted) this.stagePicture.set(picture ?? null);
      })
      .catch(() => this.stagePicture.set(null));
  }
}
