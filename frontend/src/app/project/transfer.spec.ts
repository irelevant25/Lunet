import {
  TRANSFER_PARTS,
  TransferPart,
  exportFileName,
  exportText,
  importKind,
  partsIn,
  partsWords,
  pcPartNote,
  projectPartsIn,
  readImportFile,
} from './transfer';

const PROJECT_FILE = JSON.stringify({
  format: 'lumenet-project',
  version: 4,
  notes: '<b>Doors</b>',
  memories: [],
  stage: { width: 12, depth: 8, lights: [{ name: 'Wash', address: 1, channels: 'RGB', x: 2, y: 2 }] },
});

const chosen = (...parts: TransferPart[]) => new Set<TransferPart>(parts);

describe('Export and Import', () => {
  it('put the chosen parts into one file, and nothing else', () => {
    const parts = { name: 'Concert', projectFile: PROJECT_FILE, settings: { channelSize: 16 }, shortcuts: { 'stack.play': 'Space' } };

    const all = JSON.parse(exportText(chosen('project', 'settings', 'keyboard'), parts));
    expect(all.format).toBe('lumenet-export');
    expect(all.version).toBe(1);
    expect(all.name).toBe('Concert');
    expect(all.project.notes).toBe('<b>Doors</b>');
    expect(all.projectParts).toEqual(['project']);
    expect(all.settings).toEqual({ channelSize: 16 });
    expect(all.keyboard).toEqual({ shortcuts: { 'stack.play': 'Space' } });

    // some parts of the project: the project file goes along, with the parts the desk program puts into the ZIP
    const some = JSON.parse(exportText(chosen('notes', 'stage'), parts));
    expect(Object.keys(some)).toEqual(['format', 'version', 'name', 'project', 'projectParts']);
    expect(some.projectParts).toEqual(['stage', 'notes']);
    // with the whole project, the parts come along
    expect(JSON.parse(exportText(chosen('project', 'console'), parts)).projectParts).toEqual(['project']);
    // a part of the device alone: no project
    expect(Object.keys(JSON.parse(exportText(chosen('keyboard'), parts)))).toEqual(['format', 'version', 'name', 'keyboard']);
  });

  it('name the file, a ZIP, after the project and what it holds', () => {
    expect(exportFileName(chosen('project'), 'Concert')).toBe('Concert - project.zip');
    expect(exportFileName(chosen('project', 'console', 'midi'), 'Concert')).toBe('Concert - project, midi.zip');
    expect(exportFileName(chosen('keyboard', 'stage'), 'A/B: show')).toBe('A-B- show - stage, keyboard.zip');
    expect(exportFileName(chosen('effects', 'console', 'settings'), 'Concert')).toBe('Concert - console, effects, settings.zip');
    expect(exportFileName(chosen('settings', 'keyboard'), 'Concert')).toBe('Lunet - settings, keyboard.zip');
  });

  it('tell a ZIP, the show of a console and JSON by the name of the file', () => {
    expect(importKind('Concert - project.ZIP')).toBe('zip');
    expect(importKind('Hamlet.asc')).toBe('asc');
    expect(importKind('show.TXT')).toBe('asc');
    expect(importKind('Concert - project.json')).toBe('json');
    expect(importKind('Evening')).toBe('json');
  });

  it('read back every part of a file of Export', () => {
    const text = exportText(chosen('project', 'settings', 'keyboard'), {
      name: 'Concert',
      projectFile: PROJECT_FILE,
      settings: { channelSize: 16 },
      shortcuts: { 'stack.play': 'Space' },
    });
    const source = readImportFile('Concert - project.json', text);
    expect(source.name).toBe('Concert');
    expect(source.whole).toBe(true);
    expect(JSON.parse(source.project!).notes).toBe('<b>Doors</b>');
    expect(source.stage).toBeNull(); // the stage is in the project
    expect([...source.projectParts]).toEqual(['stage', 'notes']);
    expect(source.settings).toEqual({ channelSize: 16 });
    expect(source.shortcuts).toEqual({ 'stack.play': 'Space' });
    expect([...partsIn(source)]).toEqual(['project', 'stage', 'notes', 'settings', 'keyboard']);

    // a ZIP of some parts of a project, as the desk program reads it: those parts, no whole project to open
    const some = readImportFile(
      'Concert - notes.zip',
      JSON.stringify({
        format: 'lumenet-export',
        version: 1,
        name: 'Concert',
        whole: false,
        project: { format: 'lumenet-project', version: 22, universes: 1, notes: 'Doors' },
      }),
    );
    expect(some.whole).toBe(false);
    expect([...partsIn(some)]).toEqual(['notes']);

    // a stage alone, from a file of before 2026-12-16: it is taken as the patch and the stage
    const before = readImportFile(
      'Old - stage.zip',
      JSON.stringify({ format: 'lumenet-export', version: 1, name: 'Old', stage: { width: 4, depth: 4, lights: [] } }),
    );
    expect([...partsIn(before)]).toEqual(['stage']);
    expect(JSON.parse(before.stage!).width).toBe(4);

    // the name the file gives; else the name of the file, a ZIP's too
    expect(readImportFile('Night.zip', '{"format":"lumenet-export","version":1}').name).toBe('Night');
  });

  it('take a project file of before, with the settings an earlier version kept in it', () => {
    const earlier = JSON.stringify({ ...JSON.parse(PROJECT_FILE), settings: { channelSize: 8, shortcuts: { 'master.clear': 'KeyC' } } });
    const source = readImportFile('Evening.json', earlier);
    expect(source.name).toBe('Evening');
    expect(source.project).toBe(earlier);
    expect(source.whole).toBe(true);
    expect(source.settings).toMatchObject({ channelSize: 8 });
    expect(source.shortcuts).toEqual({ 'master.clear': 'KeyC' });

    const now = readImportFile('Evening.json', PROJECT_FILE);
    expect([...partsIn(now)]).toEqual(['project', 'stage', 'notes']);
  });

  it('find the parts a project file has something in, and name them', () => {
    const empty = {
      format: 'lumenet-project',
      universes: 1,
      memories: [],
      notes: '',
      stage: { width: 16, depth: 10, lights: [] }, // its size alone is no stage
    };
    expect([...projectPartsIn(empty)]).toEqual([]);
    expect(
      [...projectPartsIn({ ...empty, universes: 2, memories: [{ number: 1 }], effects: [{ number: 3 }], independents: [1, 2] })],
    ).toEqual(['memories', 'effects', 'main', 'outputs']);

    expect(partsWords(['sounds', 'memories'])).toBe('the memories and the sounds');
    expect(partsWords(['console', 'memories', 'sounds'])).toBe('the memories, the console, and the sounds');
    expect(partsWords(['notes', 'stage'])).toBe('the patch and the stage, and the notes');
    expect(partsWords(['main'])).toBe("Main's notes and keys");
  });

  it('say what is wrong with a file they cannot use', () => {
    expect(() => readImportFile('photo.json', '{ not json')).toThrow('"photo.json" is no file of Lunet');
    expect(() => readImportFile('list.json', '[1, 2]')).toThrow('is no file of Lunet');
    expect(() => readImportFile('other.json', '{"format":"something"}')).toThrow('is no file of Lunet');
    expect(() => readImportFile('new.json', '{"format":"lumenet-export","version":2}')).toThrow('made by a newer Lunet');

    const empty = readImportFile('empty.json', '{"format":"lumenet-export","version":1}');
    expect(empty.name).toBe('empty');
    expect(partsIn(empty).size).toBe(0);
  });

  it('take the MIDI of the PC out and back, and only on the PC', () => {
    const midi = {
      devices: ['APC mini mk2'],
      mappings: [{ device: 'APC mini mk2', channel: 1, message: 'note', number: 56, target: 'stack.play' }],
    };
    const text = exportText(chosen('midi'), { name: 'Concert', midi });
    expect(JSON.parse(text).midi).toEqual(midi);
    expect(exportFileName(chosen('midi'), 'Concert')).toBe('Lunet - midi.zip');

    const source = readImportFile('Lunet - midi.json', text);
    expect(source.midi).toEqual(midi);
    expect([...partsIn(source)]).toEqual(['midi']);
    expect(partsIn(readImportFile('Evening.json', PROJECT_FILE)).has('midi')).toBe(false);
    // a MIDI part without its two lists is none
    expect(readImportFile('odd.json', '{"format":"lumenet-export","version":1,"midi":{"devices":"APC"}}').midi).toBeNull();

    // its checkbox: on the PC with a desk program that knows MIDI; the other parts anywhere
    const part = TRANSFER_PARTS.find((found) => found.part === 'midi')!;
    expect(pcPartNote(part, true, true)).toBe('');
    expect(pcPartNote(part, false, true)).toContain('only the PC');
    expect(pcPartNote(part, true, false)).toContain('knows no MIDI');
    expect(pcPartNote(TRANSFER_PARTS[0], false, false)).toBe('');
  });
});
