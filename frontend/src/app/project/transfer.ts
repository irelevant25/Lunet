/**
 * Export and Import: the parts of the desk that go into a file on this device and come back from
 * one. One ZIP, the same kind of file Save writes, holds the parts that were chosen, each a JSON file
 * of its own, and the sound files of the project: the whole project or some of its parts (the
 * memories, the stack, the patch and the stage, the console, the effects, the sounds, the notes,
 * Main's notes and keys, the outputs), the settings of this device, its keyboard shortcuts, and the
 * MIDI controllers of the PC with what their controls do (only the PC takes those out and back). A
 * backup is such a ZIP with every part.
 *
 * The page hands the parts to the desk program as one text, which it packs into the ZIP (each part of
 * the project a project file of its own: SoundPack, ProjectParts), and gets that text back from a ZIP:
 *
 * ```json
 * {
 *   "format": "lumenet-export",
 *   "version": 1,
 *   "name": "Concert",
 *   "project": { "format": "lumenet-project", "version": 22, ... },
 *   "projectParts": ["project"],
 *   "settings": { "channelSize": "auto", "zoom": 1, "colors": {}, ... },
 *   "keyboard": { "shortcuts": { "stack.play": "Space" } },
 *   "midi": { "devices": ["APC mini mk2"], "mappings": [ ... ] }
 * }
 * ```
 *
 * "projectParts" says which parts of the project to take: "project" for all of it, else some of
 * PROJECT_PARTS. Back from a ZIP, "project" holds the parts the ZIP has, and "whole" says whether that
 * is the whole project. Import also takes such a text as a file of its own (Export wrote one before
 * 2026-11-26), a ZIP of before 2026-12-16 (the stage could be in it alone), and a project file of
 * before ("Show.json"): its project. One that an earlier version wrote can also hold "settings" with
 * the shortcuts in them, which were the project's then: they can be taken as the settings and the
 * keyboard of this device.
 */

/** A part of a project: a file of its own in a ZIP, and Import takes it into the open project in place of its own. */
export type ProjectPart = 'memories' | 'stack' | 'stage' | 'console' | 'effects' | 'sounds' | 'notes' | 'main' | 'outputs';

/** The whole project, a part of it, or a part of this device. */
export type TransferPart = 'project' | ProjectPart | 'settings' | 'keyboard' | 'midi';

/** A part as the windows of Export and Import list it. */
export interface TransferPartView {
  readonly part: TransferPart;
  readonly label: string;
  readonly hint: string;
  /** True for a part of the project: it comes with the whole project. */
  readonly ofProject?: boolean;
  /** True for a part that only the PC takes out and back: the MIDI controllers belong to it. */
  readonly pcOnly?: boolean;
}

/** The parts of a project, in the order the windows of Export and Import list them. */
export const PROJECT_PARTS: readonly ProjectPart[] = [
  'memories',
  'stack',
  'stage',
  'console',
  'effects',
  'sounds',
  'notes',
  'main',
  'outputs',
];

/** The parts, in the order the windows of Export and Import list them: the project, its parts, then those of the device. */
export const TRANSFER_PARTS: readonly TransferPartView[] = [
  { part: 'project', label: 'Project', hint: 'the whole project, with every part below' },
  { part: 'memories', label: 'Memories', hint: 'the looks and sequences of the memories, and their names', ofProject: true },
  { part: 'stack', label: 'Stack', hint: 'the cues of the stack', ofProject: true },
  {
    part: 'stage',
    label: 'Patch and stage',
    hint: 'the lights, their kinds and addresses, the groups, the plan and its picture',
    ofProject: true,
  },
  { part: 'console', label: 'Console', hint: 'the pages of the console and its presets', ofProject: true },
  { part: 'effects', label: 'Effects', hint: 'the effects', ofProject: true },
  { part: 'sounds', label: 'Sounds', hint: 'the sounds, with their files', ofProject: true },
  { part: 'notes', label: 'Notes', hint: 'the notes of the show', ofProject: true },
  {
    part: 'main',
    label: "Main's keys",
    hint: 'the notes under the channel faders, and what the independent keys play',
    ofProject: true,
  },
  { part: 'outputs', label: 'Outputs', hint: 'the universes, the boxes and the other outputs', ofProject: true },
  { part: 'settings', label: 'Settings', hint: 'the settings of this device: layout, zoom, colors of the keys, views' },
  { part: 'keyboard', label: 'Keyboard', hint: 'the keyboard shortcuts of this device' },
  { part: 'midi', label: 'MIDI', hint: 'the MIDI controllers of this PC and what their controls do', pcOnly: true },
];

/** What each part of a project is called in a sentence. */
const PART_WORDS: Readonly<Record<ProjectPart, string>> = {
  memories: 'the memories',
  stack: 'the stack',
  stage: 'the patch and the stage',
  console: 'the console',
  effects: 'the effects',
  sounds: 'the sounds',
  notes: 'the notes',
  main: "Main's notes and keys",
  outputs: 'the outputs',
};

/** The properties of a project file each part holds (see ProjectParts in the desk program). */
const PART_KEYS: Readonly<Record<ProjectPart, readonly string[]>> = {
  memories: ['memories', 'memoryNotes', 'sequences'],
  stack: ['stack'],
  stage: ['stage'],
  console: ['console'],
  effects: ['effects'],
  sounds: ['sounds'],
  notes: ['notes'],
  main: ['channelNotes', 'independents', 'memoryIndependents', 'effectIndependents', 'soundIndependents'],
  outputs: ['boxes', 'outputs'],
};

/** Parts in a sentence: "the memories, the console and the sounds". */
export function partsWords(parts: readonly ProjectPart[]): string {
  const said = PROJECT_PARTS.filter((part) => parts.includes(part)).map((part) => PART_WORDS[part]);
  if (said.length <= 1) return said[0] ?? 'nothing';
  // "A and B"; "A, B, and C", and "A, and B" where a part says "and" itself ("the patch and the stage")
  if (said.length === 2 && !said.some((words) => words.includes(' and '))) return `${said[0]} and ${said[1]}`;
  return `${said.slice(0, -1).join(', ')}, and ${said[said.length - 1]}`;
}

/**
 * The parts a project file has something in: a property of the part that is not empty. A stage counts once it has
 * more than its size; the outputs also once there is more than one universe.
 */
export function projectPartsIn(project: Readonly<Record<string, unknown>>): ReadonlySet<ProjectPart> {
  const has = (key: string): boolean => {
    const value = project[key];
    if (key === 'stage' && typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return Object.entries(value).some(([name, inner]) => name !== 'width' && name !== 'depth' && somethingIn(inner));
    }
    return somethingIn(value);
  };
  const universes = typeof project['universes'] === 'number' ? project['universes'] : 1;
  return new Set(
    PROJECT_PARTS.filter((part) => PART_KEYS[part].some(has) || (part === 'outputs' && universes > 1)),
  );
}

// Not null, and no empty list, object or text.
function somethingIn(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') return Object.keys(value).length > 0;
  if (typeof value === 'string') return value.length > 0;
  return true;
}

const FORMAT = 'lumenet-export';
const VERSION = 1;
const PROJECT_FORMAT = 'lumenet-project';

/**
 * Why a part cannot be checked on this page: a part of the PC on a phone or a tablet, or MIDI with a
 * desk program that knows none. Empty when it can.
 */
export function pcPartNote(part: TransferPartView, onPc: boolean, hasMidi: boolean): string {
  if (!part.pcOnly) return '';
  if (!onPc) return 'the MIDI controllers belong to the PC: only the PC takes them out and back';
  return hasMidi ? '' : 'the desk program is older than this page and knows no MIDI';
}

/** What a file of Export is made of: each part as the desk has it. */
export interface ExportParts {
  /** The name of the project. */
  readonly name: string;
  /** The project file, as the desk program writes it; needed for the project and for any part of it. */
  readonly projectFile?: string;
  readonly settings?: unknown;
  readonly shortcuts?: Readonly<Record<string, string>>;
  /** The MIDI setup of the PC, as the desk program gives it: its devices and mappings. */
  readonly midi?: unknown;
}

/** The parts of the project that are chosen: "project" alone for all of it, else those of PROJECT_PARTS. */
export function chosenProjectParts(chosen: ReadonlySet<TransferPart>): readonly ('project' | ProjectPart)[] {
  return chosen.has('project') ? ['project'] : PROJECT_PARTS.filter((part) => chosen.has(part));
}

/** The text of a file of Export with the chosen parts: the project file, and which of its parts go into the ZIP. */
export function exportText(chosen: ReadonlySet<TransferPart>, parts: ExportParts): string {
  const project = parts.projectFile ? (JSON.parse(parts.projectFile) as Record<string, unknown>) : null;
  const ofProject = chosenProjectParts(chosen);
  const file: Record<string, unknown> = { format: FORMAT, version: VERSION, name: parts.name };
  if (ofProject.length > 0 && project) {
    file['project'] = project;
    file['projectParts'] = ofProject;
  }
  if (chosen.has('settings') && parts.settings) file['settings'] = parts.settings;
  if (chosen.has('keyboard') && parts.shortcuts) file['keyboard'] = { shortcuts: parts.shortcuts };
  if (chosen.has('midi') && parts.midi) file['midi'] = parts.midi;
  return JSON.stringify(file, null, 2);
}

/** The name a file of Export gets: after the project, and what it holds. "Concert - project, settings.zip", "Concert - console.zip". */
export function exportFileName(chosen: ReadonlySet<TransferPart>, projectName: string): string {
  const ofProject = chosenProjectParts(chosen);
  const ofDevice = TRANSFER_PARTS.filter((part) => !part.ofProject && part.part !== 'project' && chosen.has(part.part));
  const parts = [...ofProject, ...ofDevice.map((part) => part.part)];
  const base = (ofProject.length > 0 ? projectName : 'Lunet').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Lunet';
  return `${base} - ${parts.join(', ')}.zip`;
}

/** What a file brought for Import holds, by kind: a ZIP of Export, a JSON file, the show of a theatre console, or a workspace of QLC+. */
export type ImportKind = 'zip' | 'json' | 'asc' | 'qxw';

/** What a file is, by its name: a ZIP, the show of a theatre console (.asc, .txt), a workspace of QLC+ (.qxw), else JSON. */
export function importKind(fileName: string): ImportKind {
  if (/\.zip$/i.test(fileName)) return 'zip';
  if (/\.(asc|txt)$/i.test(fileName)) return 'asc';
  if (/\.qxw$/i.test(fileName)) return 'qxw';
  return 'json';
}

/** What a file brings for Import: each part that it has, ready to be taken. */
export interface ImportSource {
  /** What the project is to be called: the name the file gives, else the name of the file. */
  readonly name: string;
  /** The project file, as text: the whole project, or the parts of it the file has; null for none. */
  readonly project: string | null;
  /** True when the project file is the whole project: it can be opened in place of the open one. */
  readonly whole: boolean;
  /** The parts of the project the file has something in. */
  readonly projectParts: ReadonlySet<ProjectPart>;
  /** A stage on its own, as text, from a file of before without the project: it can be taken as the patch and the stage. */
  readonly stage: string | null;
  readonly settings: unknown;
  readonly shortcuts: unknown;
  /** The MIDI setup: an object with the lists "devices" and "mappings", or null. */
  readonly midi: Record<string, unknown> | null;
}

/**
 * What a file chosen for Import has to offer. Throws an error with a message for the user when it
 * is no file of Export and no project file.
 */
export function readImportFile(fileName: string, text: string): ImportSource {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error(`"${fileName}" is no file of Lunet: choose one that Export made, or a project file.`);
  }
  const named = fileName.replace(/\.(json|zip)$/i, '');
  if (typeof file !== 'object' || file === null || Array.isArray(file)) throw notOurs(fileName);
  const content = file as Record<string, unknown>;

  if (content['format'] === PROJECT_FORMAT) {
    // A project file: its project, whole; settings only from an earlier version.
    const earlier = objectOrNull(content['settings']);
    return {
      name: named,
      project: JSON.stringify(content), // without the file's spaces and line ends, most of a large one
      whole: true,
      projectParts: projectPartsIn(content),
      stage: null,
      settings: earlier,
      shortcuts: objectOrNull(earlier?.['shortcuts']),
      midi: null,
    };
  }

  if (content['format'] !== FORMAT) throw notOurs(fileName);
  if (typeof content['version'] !== 'number' || content['version'] > VERSION) {
    throw new Error(`"${fileName}" was made by a newer Lunet: this one cannot read it.`);
  }
  const project = objectOrNull(content['project']);
  const stage = project ? null : objectOrNull(content['stage']);
  return {
    name: typeof content['name'] === 'string' && content['name'].trim() ? content['name'].trim() : named,
    project: project ? JSON.stringify(project) : null,
    whole: project !== null && content['whole'] !== false,
    projectParts: project ? projectPartsIn(project) : new Set<ProjectPart>(),
    stage: stage ? JSON.stringify(stage) : null,
    settings: objectOrNull(content['settings']),
    shortcuts: objectOrNull(objectOrNull(content['keyboard'])?.['shortcuts']),
    midi: midiOrNull(content['midi']),
  };
}

/** The parts a file has, in the order the windows list them. */
export function partsIn(source: ImportSource): ReadonlySet<TransferPart> {
  const has = (part: TransferPart): boolean => {
    switch (part) {
      case 'project':
        return source.project !== null && source.whole;
      case 'settings':
        return source.settings !== null;
      case 'keyboard':
        return source.shortcuts !== null;
      case 'midi':
        return source.midi !== null;
      case 'stage':
        return source.projectParts.has('stage') || source.stage !== null;
      default:
        return source.projectParts.has(part);
    }
  };
  return new Set(TRANSFER_PARTS.filter((part) => has(part.part)).map((part) => part.part));
}

function objectOrNull(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

// A MIDI setup has its devices and its mappings, each a list.
function midiOrNull(value: unknown): Record<string, unknown> | null {
  const midi = objectOrNull(value);
  return midi && Array.isArray(midi['devices']) && Array.isArray(midi['mappings']) ? midi : null;
}

function notOurs(fileName: string): Error {
  return new Error(`"${fileName}" is no file of Lunet: choose one that Export made, or a project file.`);
}
