// The contract of the desk program's hub (/hub/desk), WRITTEN BY THE DESK PROGRAM'S TESTS: do not
// change it by hand. After a change of the hub or of what goes over it, run
//   dotnet test backend/DmxBox.sln --filter TypeScriptContract -e LUNET_WRITE_CONTRACT=1
// and the page's build says where the page has to follow. A type named with "Sent" at its end
// is the form a page sends: it may leave out what the desk program fills in by itself.

/** The methods a page calls on the hub, with their parameters and their answers. */
export interface DeskHubMethods {
  AddSequenceStep(memory: number, step: StepSent): void;
  AddSequenceStepAfter(memory: number, after: number, step: StepSent): number;
  AddStackStep(step: StepSent): number;
  AddStackStepAfter(afterId: number, step: StepSent): number;
  ClaimMidi(): void;
  Clear(): void;
  ClearUnusedSounds(): SoundStoreView;
  ContinueShow(): void;
  CopyEffect(from: number, to: number): void;
  CopyMemory(from: number, to: number): void;
  CopySound(from: number, to: number): void;
  CutLanDevice(id: string): LanDeviceView[];
  DeleteBackup(file: string): BackupView;
  DeleteEffect(number: number): void;
  DeleteMemory(memory: number): void;
  DeleteSequenceStep(memory: number, cue: string): void;
  DeleteSound(number: number): void;
  DeleteStackStep(id: number): void;
  ExportProject(): string;
  GetAutosave(): AutosaveOptions;
  GetBackup(): BackupView;
  GetBackupList(): BackupProjectView[];
  GetBoxNotes(): string[];
  GetBoxes(): BoxView[];
  GetConsole(): ConsolePlan;
  GetConsoleBeats(): number[];
  GetConsoleClocks(): ConsoleClock[];
  GetEffects(): Effect[];
  GetHistory(): HistoryState;
  GetInputs(): InputView[];
  GetLanAccess(): LanState;
  GetLanDevices(): LanDeviceView[];
  GetLanReach(): LanReach;
  GetLightsInfo(): LightsInfo;
  GetMemories(): Record<number, number[]>;
  GetMemoriesOf(memories: readonly number[]): Record<number, number[]>;
  GetMidi(): MidiState;
  GetMidiSetup(): MidiSetup;
  GetNetworks(): NetworkChoice[];
  GetNotes(): string;
  GetOutputs(): OutputView[];
  GetPlayback(): Playback;
  GetProjects(): ProjectList;
  GetRdmBoxes(): RdmBoxView[];
  GetRdmLight(box: string, id: string): RdmLightView;
  GetRecovered(): string | null;
  GetRecovery(): RecoveryView | null;
  GetSequences(): Record<number, Sequence>;
  GetSerialPorts(): string[];
  GetSoundInputs(): SoundInputChoice[];
  GetSoundOutput(): SoundOutputView;
  GetSoundStore(): SoundStoreView;
  GetSoundToLight(): SoundToLightView;
  GetSounds(): Sound[];
  GetStack(): StackState;
  GetStage(): StagePlan;
  GetStagePicture(): string | null;
  GetStartOptions(): StartOptions;
  GiveLights(lights: readonly number[], part: string, channels: readonly number[], levels: readonly number[], seconds: number, preset: number): void;
  GiveLiveEffect(effect: number, lights: readonly number[]): void;
  Hello(): HelloAnswer;
  HoldFlash(button: number, back: readonly FlashReturn[]): void;
  HoldSolo(up: boolean, target: string, number: number, held: boolean): void;
  ImportProject(fileName: string, text: string): ImportAnswer;
  ImportProjectFile(name: string, text: string): ProjectInfo;
  ImportProjectParts(text: string, parts: readonly string[]): string[];
  ImportQlcWorkspace(fileName: string, text: string, kinds: readonly QlcKindSent[]): ImportAnswer;
  ImportStage(text: string): string[];
  KeepEffect(number: number): void;
  LearnMidi(target: string | null): MidiState;
  LearnSequence(memory: number, on: boolean): void;
  LetFlashGo(button: number): void;
  LoadMemory(memory: number): void;
  MatchSoundLevel(number: number): Sound;
  MoveSequenceStep(memory: number, step: number, after: number | null): void;
  MoveStackStep(id: number, afterId: number | null): void;
  NewLanPassword(): void;
  NewProject(): ProjectInfo;
  OpenNetworkSettings(): void;
  PlaySequenceFrom(memory: number, step: number): void;
  PressConsoleClock(id: number): void;
  PreviewEffectLights(effect: EffectSent): EffectLightsPreview;
  PutBackCleared(): boolean;
  Redo(): string;
  ReleaseLights(lights: readonly number[], seconds: number): void;
  RenumberSequenceStep(memory: number, step: number, cue: string): void;
  RenumberStackStep(id: number, cue: string): void;
  ReportMidiFaders(faders: readonly MidiFaderPosition[]): void;
  ReportMidiLamps(lamps: readonly MidiLamp[]): void;
  ReportMidiPages(pages: MidiPagesSent): void;
  ResetConsoleClock(id: number): void;
  SaveMemory(memory: number): void;
  SearchRdm(box: string): void;
  SeekSound(number: number, seconds: number): SoundPlayback;
  SequenceBack(memory: number): void;
  SequenceGo(memory: number): void;
  SequenceNext(memory: number): void;
  SequencePause(memory: number): void;
  SetAutosave(on: boolean, seconds: number): AutosaveOptions;
  SetBackup(setup: BackupSetup): BackupView;
  SetBlackout(on: boolean): void;
  SetBoxSettings(address: string, settings: BoxSettingsView): void;
  SetBoxes(boxes: readonly BoxPlan[]): void;
  SetChannel(channel: number, value: number): number;
  SetChannelNote(channel: number, text: string): void;
  SetConsole(plan: ConsolePlanSent): void;
  SetConsoleBeat(id: number, on: boolean): void;
  SetEffect(effect: EffectSent): Effect;
  SetEffectControl(number: number, control: string, value: number): EffectPlayback;
  SetEffectIndependent(index: number, effect: number): void;
  SetIndependent(index: number, channel: number): void;
  SetInputs(inputs: readonly InputPlanSent[]): void;
  SetLanAccess(on: boolean): void;
  SetLanAddress(address: string | null): void;
  SetLanPassword(password: string): void;
  SetMaster(value: number): number;
  SetMemoryChannel(memory: number, channel: number, value: number): void;
  SetMemoryChannels(memory: number, channels: readonly number[], value: number): void;
  SetMemoryIndependent(index: number, memory: number): void;
  SetMemoryLevel(memory: number, value: number): number;
  SetMemoryNote(memory: number, text: string): void;
  SetMidiDevice(name: string, use: boolean): MidiState;
  SetMidiMappings(mappings: readonly MidiMappingSent[]): MidiState;
  SetMidiSetup(setup: MidiSetupSent): MidiState;
  SetNotes(notes: string, projectNumber: number): void;
  SetOsc(on: boolean, port: number): MidiState;
  SetOscNetwork(network: boolean, senders: string): MidiState;
  SetOutputs(outputs: readonly OutputPlanSent[]): void;
  SetPulse(on: boolean): void;
  SetPulseInput(input: string): void;
  SetPulseLevel(level: number): void;
  SetRate(on: boolean, bpm: number): void;
  SetRdmLight(box: string, id: string, change: RdmLightChangeSent): RdmLightView;
  SetSequence(memory: number, sequence: SequenceSent): void;
  SetSequenceSpeed(memory: number, speed: number): void;
  SetSequenceStepDisabled(memory: number, step: number, disabled: boolean): void;
  SetSound(sound: SoundSent): Sound;
  SetSoundControl(number: number, control: string, value: number): SoundPlayback;
  SetSoundIndependent(index: number, sound: number): void;
  SetSoundInput(input: string, on: boolean): SoundToLightView;
  SetSoundListen(listen: boolean): ListenView;
  SetSoundMute(mute: boolean): void;
  SetSoundOutput(setup: SoundSetupSent): SoundOutputView;
  SetSoundToLight(on: boolean): SoundToLightView;
  SetSoundVolume(decibels: number): void;
  SetStackLearning(on: boolean): void;
  SetStackLive(on: boolean): void;
  SetStackStepAt(id: number, at: SoundTime | null): void;
  SetStackStepDisabled(id: number, disabled: boolean): void;
  SetStackStepMuted(id: number, muted: boolean): void;
  SetStackStepText(id: number, text: string | null): void;
  SetStage(plan: StagePlanSent): void;
  SetStagePicture(picture: string | null): void;
  SetStartOptions(options: StartOptionsSent): StartOptions;
  SetTimecode(source: string): MidiState;
  SetUniverses(universes: number): void;
  StackGoTo(id: number): void;
  StackNext(): void;
  StackPause(): void;
  StackPlay(): void;
  StackPrevious(): void;
  StartClean(): void;
  StartConsoleClocks(group: string): void;
  StopLiveEffects(lights: readonly number[]): void;
  StoreBoxLook(address: string): void;
  StoreStageLook(memory: number, name: string, plan: ConsolePlanSent): void;
  TapTempo(bpm: number | null, first: boolean): void;
  Undo(): string;
  UpdateCueMemory(): CueUpdated;
  UpdateSequenceStep(memory: number, cue: string, step: StepSent): void;
  UpdateStackStep(id: number, step: StepSent): void;
  UseBuiltInLights(): LightsInfo;
  UseMidiPreset(preset: string, device: string): MidiState;
  WatchMidi(on: boolean): MidiMonitorLine[];
  WatchOutput(kind: string, target: string): OutputWatch;
}

/** The methods that answer as a stream: the page takes their last item. */
export interface DeskHubStreams {
  AllowLanInFirewall(): LanReach;
  CheckUpdate(): UpdateInfo;
  FindArtNetNodes(): FoundNode[];
  InstallUpdate(): UpdateStep;
  LoadEarlierVersion(path: string): ProjectInfo;
  LoadExample(name: string): ProjectInfo;
  LoadProject(name: string): ProjectInfo;
  LoadRecentProject(path: string): ProjectInfo;
  OpenProjectFile(): ProjectInfo | null;
  SaveProject(name: string | null): ProjectInfo;
  TakeBackFromFirewall(): LanReach;
  UpdateLights(): LightsStep;
}

/** What the desk program sends to the pages on its own (IDeskClient). */
export interface DeskClientEvents {
  AutosaveChanged(options: AutosaveOptions): void;
  BlackoutChanged(on: boolean): void;
  BoxesChanged(boxes: BoxView[]): void;
  ChannelChanged(channel: number, value: number): void;
  ChannelNoteChanged(channel: number, text: string): void;
  ChannelsChanged(channels: number[], values: number[]): void;
  ConsoleBeat(control: number, down: boolean): void;
  ConsoleBeatsChanged(lit: number[]): void;
  ConsoleChanged(plan: ConsolePlan): void;
  ConsoleClocksChanged(clocks: ConsoleClock[]): void;
  DeskChanged(desk: DeskState, changed: DeskParts | null): void;
  EffectIndependentChanged(index: number, effect: number): void;
  EffectPlaybackChanged(playback: EffectPlayback): void;
  EffectsChanged(effects: Effect[]): void;
  Fault(text: string): void;
  GivenPresetsChanged(presets: GivenPresetView[]): void;
  HistoryChanged(history: HistoryState): void;
  IndependentChanged(index: number, channel: number): void;
  LanAccessChanged(lan: LanState): void;
  LanDevicesChanged(devices: LanDeviceView[]): void;
  LightsChanged(info: LightsInfo): void;
  LiveEffectsChanged(effects: LiveEffectView[]): void;
  MasterChanged(value: number): void;
  MemoryChannelChanged(memory: number, channel: number, value: number): void;
  MemoryChannelsChanged(memory: number, channels: number[], value: number): void;
  MemoryIndependentChanged(index: number, memory: number): void;
  MemoryLevelChanged(memory: number, value: number): void;
  MemoryNoteChanged(memory: number, text: string): void;
  MidiChanged(state: MidiState): void;
  MidiFader(fader: string, position: number): void;
  MidiKey(key: string, down: boolean): void;
  MidiMessages(lines: MidiMonitorLine[]): void;
  MidiRole(role: MidiRole): void;
  NotesChanged(notes: string): void;
  OutputsChanged(outputs: OutputView[]): void;
  PlaybackChanged(playback: Playback): void;
  ProjectChanged(project: ProjectInfo): void;
  PulseChanged(on: boolean, level: number, input: string): void;
  RateChanged(on: boolean, bpm: number): void;
  RecoveryChanged(offer: RecoveryView | null): void;
  SequenceSpeedChanged(memory: number, speed: number): void;
  SoloChanged(solo: SoloState): void;
  SoundIndependentChanged(index: number, sound: number): void;
  SoundListenChanged(listen: ListenView): void;
  SoundMasterChanged(decibels: number, mute: boolean): void;
  SoundOutputChanged(output: SoundOutputView): void;
  SoundPlaybackChanged(playback: SoundPlayback): void;
  SoundToLightChanged(light: SoundToLightView): void;
  SoundsChanged(sounds: Sound[]): void;
  StackChanged(stack: StackState): void;
  StageChanged(plan: StagePlan): void;
  StartOptionsChanged(options: StartOptions): void;
}

export interface AutosaveOptions {
  readonly on: boolean;
  readonly seconds: number;
}

export interface BackupFileView {
  readonly file: string;
  readonly bytes: number;
  readonly at: number;
}

export interface BackupProjectView {
  readonly project: string;
  readonly bytes: number;
  readonly backups: BackupFileView[];
}

export interface BackupSetup {
  readonly folder: string;
  readonly onSave: boolean;
  readonly keep: number;
}

export interface BackupView {
  readonly folder: string;
  readonly onSave: boolean;
  readonly keep: number;
  readonly last: string | null;
  readonly lastAt: number | null;
  readonly count: number;
  readonly problem: string | null;
  readonly googleDrive: string | null;
}

export interface BoxPlan {
  readonly address: string;
  readonly universes: number[];
}

export interface BoxSettingsView {
  readonly quiet: string;
  readonly seconds: number;
  readonly preset: number;
  readonly rdmAtStart: boolean;
}

export interface BoxView {
  readonly address: string;
  readonly connected: boolean;
  readonly firmware: string | null;
  readonly outputs: number;
  readonly universes: number[];
  readonly kind: 'automatic' | 'listed' | 'new';
  readonly model: number | null;
  readonly settings: BoxSettingsView | null;
  readonly failure: string | null;
}

export interface ChannelCurve {
  readonly channel: number;
  readonly kind: string;
  readonly percent: number;
}

export interface ChannelCurveSent {
  readonly channel: number;
  readonly kind: string;
  readonly percent?: number;
}

export interface ChannelLevels {
  readonly channels: number[];
  readonly levels: number[];
}

export interface ConsoleClock {
  readonly id: number;
  readonly seconds: number;
  readonly paused: boolean;
}

export interface ConsoleControl {
  readonly id: number;
  readonly kind: 'button' | 'matrix' | 'slider' | 'knob' | 'pad' | 'clock' | 'label' | 'music' | 'stage';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
  readonly color: string;
  readonly mode: 'toggle' | 'flash' | 'solo' | 'beat';
  readonly every: number;
  readonly music: number;
  readonly input: string;
  readonly tempo: boolean;
  readonly bars: number;
  readonly group: string;
  readonly targets: ConsoleTarget[];
  readonly colors: ConsoleSwatch[];
  readonly show: 'time' | 'since' | 'countdown';
  readonly seconds: number;
  readonly click: boolean;
  readonly hold: boolean;
  readonly size: 'small' | 'medium' | 'large';
  readonly units: string;
}

export interface ConsoleControlSent {
  readonly id: number;
  readonly kind: 'button' | 'matrix' | 'slider' | 'knob' | 'pad' | 'clock' | 'label' | 'music' | 'stage';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly label?: string;
  readonly color?: string;
  readonly mode?: 'toggle' | 'flash' | 'solo' | 'beat';
  readonly every?: number;
  readonly music?: number;
  readonly input?: string;
  readonly tempo?: boolean;
  readonly bars?: number;
  readonly group?: string;
  readonly targets?: readonly ConsoleTargetSent[];
  readonly colors?: readonly ConsoleSwatch[];
  readonly show?: 'time' | 'since' | 'countdown';
  readonly seconds?: number;
  readonly click?: boolean;
  readonly hold?: boolean;
  readonly size?: 'small' | 'medium' | 'large';
  readonly units?: string;
}

export interface ConsolePage {
  readonly name: string;
  readonly controls: ConsoleControl[];
  readonly columns: number;
  readonly rows: number;
}

export interface ConsolePageSent {
  readonly name: string;
  readonly controls: readonly ConsoleControlSent[];
  readonly columns?: number;
  readonly rows?: number;
}

export interface ConsolePlan {
  readonly pages: ConsolePage[];
  readonly revision?: number;
  readonly groups: string[];
  readonly presets: ConsolePreset[];
}

export interface ConsolePlanSent {
  readonly pages: readonly ConsolePageSent[];
  readonly revision?: number;
  readonly groups?: readonly string[];
  readonly presets?: readonly ConsolePresetSent[];
}

export interface ConsolePreset {
  readonly number: number;
  readonly name: string;
  readonly kind: string;
  readonly color: string;
  readonly pan: number;
  readonly tilt: number;
  readonly effect: number;
  readonly heads: PresetHead[];
  readonly time: number;
}

export interface ConsolePresetSent {
  readonly number: number;
  readonly name: string;
  readonly kind: string;
  readonly color?: string;
  readonly pan?: number;
  readonly tilt?: number;
  readonly effect?: number;
  readonly heads?: readonly PresetHead[];
  readonly time?: number;
}

export interface ConsoleSwatch {
  readonly name: string;
  readonly color: string;
}

export interface ConsoleTarget {
  readonly kind: 'memory' | 'channel' | 'group' | 'fixture' | 'effect' | 'sound' | 'key' | 'page' | 'preset' | 'master' | 'rate' | 'sequence' | 'effect-speed' | 'effect-size' | 'effect-spread' | 'sound-volume';
  readonly number: number;
  readonly key: string;
  readonly value: number;
}

export interface ConsoleTargetSent {
  readonly kind: 'memory' | 'channel' | 'group' | 'fixture' | 'effect' | 'sound' | 'key' | 'page' | 'preset' | 'master' | 'rate' | 'sequence' | 'effect-speed' | 'effect-size' | 'effect-spread' | 'sound-volume';
  readonly number: number;
  readonly key?: string;
  readonly value?: number;
}

export interface CueUpdated {
  readonly memory: number;
  readonly channels: number;
}

export interface DeskParts {
  readonly memories: number[];
  readonly sequences: boolean;
}

export interface DeskState {
  readonly channels: number[];
  readonly memoryLevels: number[];
  readonly memoryStored: boolean[];
  readonly master: number;
  readonly blackout: boolean;
  readonly channelNotes: string[];
  readonly memoryNotes: string[];
  readonly independents: number[];
  readonly memorySequence: boolean[];
  readonly memoryIndependents: number[];
  readonly bpm: number;
  readonly rateOn: boolean;
  readonly solo: SoloState;
  readonly channelClaims: number[];
  readonly memoryClaims: number[];
  readonly universes: number;
  readonly projectNumber: number;
  readonly effectIndependents: number[];
  readonly soundIndependents: number[];
  readonly effects: EffectPlayback[];
  readonly sounds: SoundPlayback[];
  readonly soundDecibels: number;
  readonly soundMute: boolean;
  readonly pulseOn: boolean;
  readonly pulseLevel: number;
  readonly pulseInput: string;
  readonly liveEffects: LiveEffectView[];
  readonly givenPresets: GivenPresetView[];
}

export interface Effect {
  readonly number: number;
  readonly name: string;
  readonly kind: 'movement' | 'intensity' | 'color' | 'pixel';
  readonly shape: string;
  readonly group: number | null;
  readonly lights: number[];
  readonly speed: number;
  readonly beats: number | null;
  readonly size: number;
  readonly spread: number;
  readonly direction: 'forward' | 'back';
  readonly order: 'address' | 'left' | 'center' | 'random';
  readonly blocks: number;
  readonly wings: number;
  readonly fadeIn: number;
  readonly fadeOut: number;
  readonly duty: number;
  readonly colors: string[];
  readonly centerPan: number | null;
  readonly centerTilt: number | null;
  readonly angle: number;
  readonly pointX: number | null;
  readonly pointY: number | null;
  readonly seed: number;
  readonly blend: '' | 'add' | 'mask' | 'subtract';
  readonly width: number;
  readonly height: number;
  readonly rotation: number;
  readonly panSwings: number;
  readonly tiltSwings: number;
  readonly points: number[];
  readonly smooth: boolean;
  readonly run: 'loop' | 'bounce';
  readonly times: number;
  readonly begin: 'now' | 'beat' | 'cycle';
  readonly offset: number;
  readonly attribute: '' | 'zoom' | 'focus' | 'iris' | 'gobo' | 'goborotation' | 'prism' | 'strobe' | 'temperature' | 'frost';
  readonly low: number;
  readonly high: number;
  readonly layers: Effect[];
  readonly speedFactor: number;
  readonly follows: '' | 'level' | 'bass' | 'mid' | 'treble' | 'beat';
  readonly input: string;
  readonly changes: 'level' | 'size' | 'spread';
  readonly depth: number;
  readonly disabled: boolean;
}

export interface EffectLevels {
  readonly channels: number[];
  readonly levels: number[];
}

export interface EffectLightsPreview {
  readonly frames: number;
  readonly channels: number[];
  readonly values: number[][];
  readonly cycles: number;
  readonly heads: number[];
  readonly aims: number[][];
}

export interface EffectPlayback {
  readonly number: number;
  readonly running: boolean;
  readonly level: number;
  readonly speed: number;
  readonly size: number;
  readonly spread: number;
  readonly played: number;
  readonly fading: boolean;
  readonly phase: number;
  readonly bpm: number;
  readonly beats: number | null;
  readonly changed: boolean;
}

export interface EffectSent {
  readonly number: number;
  readonly name: string;
  readonly kind: 'movement' | 'intensity' | 'color' | 'pixel';
  readonly shape: string;
  readonly group?: number | null;
  readonly lights?: readonly number[];
  readonly speed?: number;
  readonly beats?: number | null;
  readonly size?: number;
  readonly spread?: number;
  readonly direction?: 'forward' | 'back';
  readonly order?: 'address' | 'left' | 'center' | 'random';
  readonly blocks?: number;
  readonly wings?: number;
  readonly fadeIn?: number;
  readonly fadeOut?: number;
  readonly duty?: number;
  readonly colors?: readonly string[];
  readonly centerPan?: number | null;
  readonly centerTilt?: number | null;
  readonly angle?: number;
  readonly pointX?: number | null;
  readonly pointY?: number | null;
  readonly seed?: number;
  readonly blend?: '' | 'add' | 'mask' | 'subtract';
  readonly width?: number;
  readonly height?: number;
  readonly rotation?: number;
  readonly panSwings?: number;
  readonly tiltSwings?: number;
  readonly points?: readonly number[];
  readonly smooth?: boolean;
  readonly run?: 'loop' | 'bounce';
  readonly times?: number;
  readonly begin?: 'now' | 'beat' | 'cycle';
  readonly offset?: number;
  readonly attribute?: '' | 'zoom' | 'focus' | 'iris' | 'gobo' | 'goborotation' | 'prism' | 'strobe' | 'temperature' | 'frost';
  readonly low?: number;
  readonly high?: number;
  readonly layers?: readonly EffectSent[];
  readonly speedFactor?: number;
  readonly follows?: '' | 'level' | 'bass' | 'mid' | 'treble' | 'beat';
  readonly input?: string;
  readonly changes?: 'level' | 'size' | 'spread';
  readonly depth?: number;
  readonly disabled?: boolean;
}

export interface FixtureChannel {
  readonly name: string;
  readonly code: string;
  readonly fine: number | null;
  readonly ranges: FixtureRange[];
  readonly top: number | null;
}

export interface FixtureChannelSent {
  readonly name: string;
  readonly code: string;
  readonly fine?: number | null;
  readonly ranges?: readonly FixtureRangeSent[];
  readonly top?: number | null;
}

export interface FixtureRange {
  readonly from: number;
  readonly to: number;
  readonly label: string;
  readonly color: string | null;
}

export interface FixtureRangeSent {
  readonly from: number;
  readonly to: number;
  readonly label: string;
  readonly color?: string | null;
}

export interface FixtureType {
  readonly id: number;
  readonly maker: string;
  readonly model: string;
  readonly mode: string;
  readonly source: string;
  readonly channels: FixtureChannel[];
  readonly codes: string;
}

export interface FixtureTypeSent {
  readonly id: number;
  readonly maker: string;
  readonly model: string;
  readonly mode: string;
  readonly source: string;
  readonly channels: readonly FixtureChannelSent[];
  readonly codes?: string;
}

export interface FlashReturn {
  readonly kind: string;
  readonly number: number;
  readonly held: number;
  readonly before: number;
}

export interface FoundNode {
  readonly ip: string;
  readonly shortName: string;
  readonly longName: string;
  readonly firmware: string;
  readonly ports: number[];
  readonly dmxbox: boolean;
}

export interface GivenPresetView {
  readonly preset: number;
  readonly lights: number[];
}

export interface HeldAttributes {
  readonly channels: number[];
  readonly levels: number[];
  readonly memories: number[];
}

export interface HelloAnswer {
  readonly version: string;
  readonly desk: DeskState;
  readonly boxes: BoxView[];
  readonly project: ProjectInfo;
  readonly outputs: OutputView[];
  readonly listen: ListenView;
  readonly soundToLight: SoundToLightView;
}

export interface HistoryState {
  readonly undo: string | null;
  readonly redo: string | null;
  readonly undoLive?: boolean;
  readonly redoLive?: boolean;
}

export interface ImportAnswer {
  readonly project: ProjectInfo;
  readonly report: string[];
}

export interface InputPlan {
  readonly kind: string;
  readonly address: number;
  readonly universe: number;
  readonly said: string;
  readonly identity: string;
}

export interface InputPlanSent {
  readonly kind: string;
  readonly address: number;
  readonly universe: number;
  readonly said?: string;
  readonly identity?: string;
}

export interface InputView {
  readonly plan: InputPlan;
  readonly receiving: boolean;
  readonly from: string | null;
  readonly problem: string | null;
}

export interface LanDeviceView {
  readonly id: string;
  readonly name: string;
  readonly address: string;
  readonly since: number;
  readonly lastSeen: number;
  readonly connections: number;
}

export interface LanReach {
  readonly known: boolean;
  readonly adapter: string | null;
  readonly address: string | null;
  readonly network: string | null;
  readonly category: string | null;
  readonly firewall: string | null;
  readonly program: string;
  readonly canAllow: boolean;
}

export interface LanState {
  readonly local: boolean;
  readonly on: boolean;
  readonly addresses: string[];
  readonly password: string | null;
  readonly chosen: string | null;
}

export interface LightGroup {
  readonly id: number;
  readonly name: string;
  readonly lights: number[];
  readonly note: string;
}

export interface LightGroupSent {
  readonly id: number;
  readonly name: string;
  readonly lights: readonly number[];
  readonly note?: string;
}

export interface LightsInfo {
  readonly listed: number;
  readonly ofl: number;
  readonly qlc: number;
  readonly downloaded: boolean;
}

export interface LightsStep {
  readonly done: number;
  readonly total: number;
  readonly info: LightsInfo | null;
  readonly said: string | null;
}

export interface ListenView {
  readonly listen: boolean;
  readonly state: '' | 'playing' | 'missing' | 'none' | 'off' | 'same';
}

export interface LiveEffectView {
  readonly effect: number;
  readonly lights: number[];
}

export interface MidiDeviceView {
  readonly name: string;
  readonly input: boolean;
  readonly output: boolean;
  readonly used: boolean;
  readonly state: 'open' | 'missing' | 'failed' | 'unused';
  readonly problem: string | null;
  readonly simulated: boolean;
}

export interface MidiFaderPosition {
  readonly fader: string;
  readonly position: number;
}

export interface MidiLamp {
  readonly key: string;
  readonly level: number;
  readonly blink: boolean;
}

export interface MidiLight {
  readonly value: number;
  readonly channel: number;
}

export interface MidiLightSent {
  readonly value: number;
  readonly channel?: number;
}

export interface MidiLights {
  readonly off: MidiLight;
  readonly half: MidiLight;
  readonly full: MidiLight;
  readonly blink: MidiLight | null;
  readonly number: number | null;
}

export interface MidiLightsSent {
  readonly off: MidiLightSent;
  readonly half: MidiLightSent;
  readonly full: MidiLightSent;
  readonly blink?: MidiLightSent | null;
  readonly number?: number | null;
}

export interface MidiMapping {
  readonly device: string;
  readonly channel: number;
  readonly message: 'note' | 'cc' | 'cc14' | 'pitchbend' | 'program' | 'dmx';
  readonly number: number;
  readonly target: string;
  readonly mode: 'absolute' | 'relative-twos' | 'relative-offset' | 'relative-sign';
  readonly pickup: boolean;
  readonly feedback: boolean;
  readonly lights: MidiLights | null;
}

export interface MidiMappingSent {
  readonly device?: string;
  readonly channel?: number;
  readonly message?: 'note' | 'cc' | 'cc14' | 'pitchbend' | 'program' | 'dmx';
  readonly number?: number;
  readonly target?: string;
  readonly mode?: 'absolute' | 'relative-twos' | 'relative-offset' | 'relative-sign';
  readonly pickup?: boolean;
  readonly feedback?: boolean;
  readonly lights?: MidiLightsSent | null;
}

export interface MidiMonitorLine {
  readonly at: number;
  readonly device: string;
  readonly message: string;
  readonly target: string | null;
  readonly result: string;
  readonly value: number | null;
  readonly desk: number | null;
  readonly reason: string | null;
}

export interface MidiPagesSent {
  readonly firstChannel: number;
  readonly channelsPerPage: number;
  readonly firstMemory: number;
  readonly memoriesPerPage: number;
  readonly firstEffect: number;
  readonly effectsPerPage: number;
  readonly keysOwn?: boolean;
}

export interface MidiPresetView {
  readonly id: string;
  readonly name: string;
  readonly device: string;
  readonly about: string;
}

export interface MidiRole {
  readonly controls: boolean;
  readonly keys: string[];
}

export interface MidiSetup {
  readonly devices: string[];
  readonly mappings: MidiMapping[];
}

export interface MidiSetupSent {
  readonly devices: readonly string[];
  readonly mappings: readonly MidiMappingSent[];
}

export interface MidiState {
  readonly works: boolean;
  readonly devices: MidiDeviceView[];
  readonly mappings: MidiMapping[];
  readonly learning: string | null;
  readonly presets: MidiPresetView[];
  readonly osc: OscView;
  readonly timecode: TimecodeView;
}

export interface NetworkChoice {
  readonly network: string;
  readonly address: string;
  readonly adapter: string;
  readonly router: boolean;
}

export interface OscView {
  readonly on: boolean;
  readonly port: number;
  readonly state: 'off' | 'listening' | 'failed';
  readonly problem: string | null;
  readonly network: boolean;
  readonly senders: string;
}

export interface OutputPlan {
  readonly kind: 'artnet' | 'sacn' | 'usb' | 'opendmx';
  readonly target: string;
  readonly ports: OutputPort[];
  readonly network: string;
  readonly priority: number;
}

export interface OutputPlanSent {
  readonly kind: 'artnet' | 'sacn' | 'usb' | 'opendmx';
  readonly target: string;
  readonly ports: readonly OutputPort[];
  readonly network?: string;
  readonly priority?: number;
}

export interface OutputPort {
  readonly universe: number;
  readonly address: number;
}

export interface OutputPortWatch {
  readonly port: number;
  readonly universe: number;
  readonly framesPerSecond: number;
  readonly secondsSince: number;
  readonly lit: ChannelLevels | null;
}

export interface OutputView {
  readonly plan: OutputPlan;
  readonly state: 'connected' | 'missing' | 'sending' | 'conflict';
  readonly detail: string;
}

export interface OutputWatch {
  readonly ports: OutputPortWatch[];
  readonly answerMs: number | null;
}

export interface Playback {
  readonly sequenceSteps: Record<number, number>;
  readonly stack: StackPlayback;
  readonly sequenceLevels?: ChannelLevels | null;
  readonly sequenceOn: Record<number, number[]>;
  readonly sequenceTimes: Record<number, number>;
  readonly sequenceLearning?: SequenceLearnView | null;
  readonly sequencesPaused?: number[] | null;
  readonly sequenceAttributes?: number[] | null;
  readonly attributes?: HeldAttributes | null;
  readonly crossfade?: StackCrossfade | null;
  readonly effects: EffectPlayback[];
  readonly effectLevels?: EffectLevels | null;
  readonly sounds: SoundPlayback[];
  readonly partial?: boolean;
  readonly timecode?: string | null;
  readonly soundMeter?: SoundMeter | null;
}

export interface PresetHead {
  readonly light: number;
  readonly pan: number;
  readonly tilt: number;
}

export interface ProjectEntry {
  readonly name: string;
  readonly path: string;
  readonly modified: string;
}

export interface ProjectInfo {
  readonly name: string;
  readonly path: string | null;
  readonly unsaved: boolean;
  readonly missing?: string[] | null;
}

export interface ProjectList {
  readonly folder: string;
  readonly projects: ProjectEntry[];
  readonly examples: string[];
  readonly recent: ProjectEntry[];
  readonly canOpenFile: boolean;
  readonly about: string[];
  readonly earlier: ProjectEntry[];
}

export interface QlcKindSent {
  readonly manufacturer: string;
  readonly model: string;
  readonly mode: string;
  readonly type: FixtureTypeSent;
}

export interface RdmBoxView {
  readonly address: string;
  readonly number: number | null;
  readonly rdm: boolean;
  readonly searching: boolean;
  readonly lights: string[];
  readonly error: string | null;
}

export interface RdmLightChangeSent {
  readonly label?: string | null;
  readonly address?: number | null;
  readonly mode?: number | null;
  readonly identify?: boolean | null;
}

export interface RdmLightView {
  readonly box: string;
  readonly id: string;
  readonly maker: string;
  readonly model: string;
  readonly label: string;
  readonly address: number;
  readonly channels: number;
  readonly mode: number;
  readonly modes: RdmModeView[];
  readonly identify: boolean;
  readonly error: string | null;
}

export interface RdmModeView {
  readonly channels: number;
  readonly name: string;
}

export interface RecoveryView {
  readonly project: string;
  readonly cue: string | null;
  readonly kept: string;
  readonly problem: string | null;
}

export interface Sequence {
  readonly loop: boolean;
  readonly steps: Step[];
  readonly random: boolean;
  readonly speed: number;
}

export interface SequenceLearnView {
  readonly memory: number;
  readonly step: number;
}

export interface SequenceSent {
  readonly loop: boolean;
  readonly steps: readonly StepSent[];
  readonly random?: boolean;
  readonly speed?: number;
}

export interface SoloKey {
  readonly target: 'channel' | 'memory';
  readonly number: number;
}

export interface SoloState {
  readonly up: SoloKey[];
  readonly down: SoloKey[];
}

export interface Sound {
  readonly number: number;
  readonly name: string;
  readonly file: string;
  readonly hash: string;
  readonly seconds: number;
  readonly start: number;
  readonly end: number | null;
  readonly loop: boolean;
  readonly decibels: number;
  readonly fadeIn: number;
  readonly fadeOut: number;
  readonly pan: number;
  readonly speed: number;
  readonly pitch: number;
  readonly echo: number;
  readonly echoTime: number;
  readonly echoRepeats: number;
  readonly reverb: number;
  readonly room: number;
}

export interface SoundDevice {
  readonly id: string;
  readonly name: string;
  readonly channels: number;
}

export interface SoundInputChoice {
  readonly name: string;
  readonly default: boolean;
  readonly output: boolean;
}

export interface SoundInputView {
  readonly input: string;
  readonly name: string;
  readonly on: boolean;
  readonly state: 'listening' | 'missing' | 'failed';
  readonly problem: string | null;
  readonly level: number;
  readonly bass: number;
  readonly mid: number;
  readonly treble: number;
  readonly bands: number[];
  readonly beats: number;
  readonly bpm: number | null;
  readonly pulses?: number;
}

export interface SoundMeter {
  readonly peak: number;
  readonly clipping: boolean;
}

export interface SoundOutputView {
  readonly devices: SoundDevice[];
  readonly device: string;
  readonly outputs: number;
  readonly state: 'playing' | 'missing' | 'none' | 'off';
  readonly name: string;
  readonly channels: number;
  readonly listen: boolean;
  readonly listenDevice: string;
  readonly listenState: '' | 'playing' | 'missing' | 'none' | 'off' | 'same';
  readonly listenName: string;
  readonly softLimit: boolean;
}

export interface SoundPlayback {
  readonly number: number;
  readonly playing: boolean;
  readonly level: number;
  readonly fading: boolean;
  readonly played: number;
  readonly position: number;
  readonly missing: boolean;
  readonly paused?: boolean;
  readonly muted?: boolean;
}

export interface SoundSent {
  readonly number: number;
  readonly name: string;
  readonly file: string;
  readonly hash: string;
  readonly seconds?: number;
  readonly start?: number;
  readonly end?: number | null;
  readonly loop?: boolean;
  readonly decibels?: number;
  readonly fadeIn?: number;
  readonly fadeOut?: number;
  readonly pan?: number;
  readonly speed?: number;
  readonly pitch?: number;
  readonly echo?: number;
  readonly echoTime?: number;
  readonly echoRepeats?: number;
  readonly reverb?: number;
  readonly room?: number;
}

export interface SoundSetupSent {
  readonly device?: string;
  readonly outputs?: number;
  readonly softLimit?: boolean;
  readonly music?: number | null;
  readonly listen?: boolean;
  readonly listenDevice?: string;
  readonly pulseInput?: string;
}

export interface SoundStoreView {
  readonly files: number;
  readonly bytes: number;
}

export interface SoundTime {
  readonly sound: number;
  readonly seconds: number;
}

export interface SoundToLightView {
  readonly inputs: SoundInputView[];
  readonly pulse?: SoundInputView | null;
}

export interface StackCrossfade {
  readonly channels: number[];
  readonly memories: number[];
  readonly lit?: ChannelLevels | null;
}

export interface StackPlayback {
  readonly currentId: number | null;
  readonly nextId: number | null;
  readonly state: 'idle' | 'fading' | 'waiting' | 'holding';
  readonly paused: boolean;
  readonly remaining: number;
  readonly live: boolean;
  readonly on: number[];
  readonly learning?: boolean;
}

export interface StackState {
  readonly steps: StackStep[];
}

export interface StackStep {
  readonly id: number;
  readonly cue: string;
  readonly target: 'channel' | 'memory' | 'fixture' | 'group' | 'release' | 'effect' | 'sound';
  readonly number: number;
  readonly value: number;
  readonly up: number;
  readonly wait: number;
  readonly down: number;
  readonly color?: string | null;
  readonly add?: boolean;
  readonly continue?: boolean;
  readonly disabled?: boolean;
  readonly muted?: boolean;
  readonly at?: SoundTime | null;
  readonly move?: number | null;
  readonly with?: boolean;
  readonly text?: string | null;
}

export interface StageLight {
  readonly id: number;
  readonly name: string;
  readonly address: number;
  readonly channels: string;
  readonly color: string | null;
  readonly places: StagePlace[];
  readonly type: number | null;
  readonly limit: number;
  readonly panLow: number;
  readonly panHigh: number;
  readonly tiltLow: number;
  readonly tiltHigh: number;
  readonly homePan: number;
  readonly homeTilt: number;
  readonly panInvert?: boolean;
  readonly tiltInvert?: boolean;
  readonly swapPanTilt?: boolean;
  readonly curves: ChannelCurve[];
  readonly beam: number;
  readonly panRange: number;
  readonly tiltRange: number;
  readonly note: string;
  readonly mark: number;
}

export interface StageLightSent {
  readonly id: number;
  readonly name: string;
  readonly address: number;
  readonly channels: string;
  readonly color: string | null;
  readonly places?: readonly StagePlaceSent[];
  readonly type?: number | null;
  readonly limit?: number;
  readonly panLow?: number;
  readonly panHigh?: number;
  readonly tiltLow?: number;
  readonly tiltHigh?: number;
  readonly homePan?: number;
  readonly homeTilt?: number;
  readonly panInvert?: boolean;
  readonly tiltInvert?: boolean;
  readonly swapPanTilt?: boolean;
  readonly curves?: readonly ChannelCurveSent[];
  readonly beam?: number;
  readonly panRange?: number;
  readonly tiltRange?: number;
  readonly note?: string;
  readonly mark?: number;
}

export interface StagePlace {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly shape: 'round' | 'square';
  readonly width: number;
  readonly depth: number;
  readonly height: number | null;
  readonly hang: 'hanging' | 'sideways' | 'upright' | null;
  readonly tilt: number | null;
  readonly stand: boolean;
  readonly truss: number | null;
}

export interface StagePlaceSent {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly shape?: 'round' | 'square';
  readonly width?: number;
  readonly depth?: number;
  readonly height?: number | null;
  readonly hang?: 'hanging' | 'sideways' | 'upright' | null;
  readonly tilt?: number | null;
  readonly stand?: boolean;
  readonly truss?: number | null;
}

export interface StagePlan {
  readonly width: number;
  readonly depth: number;
  readonly lights: StageLight[];
  readonly revision?: number;
  readonly pictureId: string | null;
  readonly pictureOpacity: number;
  readonly pictureOver: 'stage' | 'plan';
  readonly types: FixtureType[];
  readonly groups: LightGroup[];
  readonly stageHeight: number;
  readonly trusses: Truss[];
}

export interface StagePlanSent {
  readonly width: number;
  readonly depth: number;
  readonly lights: readonly StageLightSent[];
  readonly revision?: number;
  readonly pictureId?: string | null;
  readonly pictureOpacity?: number;
  readonly pictureOver?: 'stage' | 'plan';
  readonly types?: readonly FixtureTypeSent[];
  readonly groups?: readonly LightGroupSent[];
  readonly stageHeight?: number;
  readonly trusses?: readonly TrussSent[];
}

export interface StartOptions {
  readonly openLastProject: boolean;
  readonly afterCrash: 'ask' | 'continue' | 'clean';
  readonly soundFade: number;
  readonly blackoutFade: number;
  readonly parked: string;
  readonly exitFade: number;
}

export interface StartOptionsSent {
  readonly openLastProject: boolean;
  readonly afterCrash: 'ask' | 'continue' | 'clean';
  readonly soundFade: number;
  readonly blackoutFade?: number;
  readonly parked?: string;
  readonly exitFade?: number;
}

export interface Step {
  readonly target: 'channel' | 'memory' | 'fixture' | 'group' | 'release' | 'effect' | 'sound';
  readonly number: number;
  readonly value: number;
  readonly up: number;
  readonly wait: number;
  readonly down: number;
  readonly color?: string | null;
  readonly cue?: string | null;
  readonly add?: boolean;
  readonly continue?: boolean;
  readonly disabled?: boolean;
  readonly muted?: boolean;
  readonly at?: SoundTime | null;
  readonly move?: number | null;
  readonly text?: string | null;
  readonly with?: boolean;
}

export interface StepSent {
  readonly target: 'channel' | 'memory' | 'fixture' | 'group' | 'release' | 'effect' | 'sound';
  readonly number: number;
  readonly value: number;
  readonly up: number;
  readonly wait: number;
  readonly down: number;
  readonly color?: string | null;
  readonly cue?: string | null;
  readonly add?: boolean;
  readonly continue?: boolean;
  readonly disabled?: boolean;
  readonly muted?: boolean;
  readonly at?: SoundTime | null;
  readonly move?: number | null;
  readonly text?: string | null;
  readonly with?: boolean;
}

export interface TimecodeView {
  readonly source: 'off' | 'midi' | 'artnet';
  readonly state: 'off' | 'listening' | 'failed';
  readonly problem: string | null;
  readonly port: number;
  readonly sender: string | null;
}

export interface Truss {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly name: string;
  readonly length: number;
  readonly height: number;
  readonly support: 'chains' | 'towers' | 'floor' | 'upright';
}

export interface TrussSent {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly name?: string;
  readonly length?: number;
  readonly height?: number;
  readonly support?: 'chains' | 'towers' | 'floor' | 'upright';
}

export interface UpdateInfo {
  readonly current: string;
  readonly latest: string | null;
  readonly newer: boolean;
  readonly notes: string | null;
  readonly published: number | null;
  readonly size: number | null;
  readonly canUpdate: boolean;
  readonly why: string | null;
  readonly problem: string | null;
}

export interface UpdateStep {
  readonly percent: number;
  readonly version: string | null;
}
