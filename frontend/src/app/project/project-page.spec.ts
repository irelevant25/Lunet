import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '../app';
import { DeskSettings } from '../desk/desk-settings';
import { DeskStore } from '../desk/desk-store';
import { deskPageHelpers, FakeConnection, LIVE, startDeskPage } from '../testing/desk-page.testing';

describe('the desk page: the project', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, buttonIn, press, stackStands, pick, check, until, textOf, aSound } =
    deskPageHelpers(() => ({ connection, fixture, page, store }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  /** Whether a part in the window of Import or Export is checked. */
  function checked(dialog: 'lm-import-dialog' | 'lm-export-dialog', label: string): boolean {
    return [...page.querySelectorAll<HTMLLabelElement>(`${dialog} .parts label`)]
      .find((item) => item.textContent?.trim().startsWith(label))!
      .querySelector('input')!.checked;
  }

  it('a new project is asked for from the backend and unfinished functions are dropped', async () => {
    await press(button('Copy memory'));
    await store.newProject();
    await fixture.whenStable();
    expect(connection.methods()).toContain('NewProject');
    expect(button('Copy memory').getAttribute('aria-pressed')).toBe('false');
    expect(button('New project')).toBeTruthy();
  });

  it('the outputs, LAN, Undo and Redo stand at the top left; New, Save, Load, Import and Export at the right', () => {
    const labels = (selector: string) =>
      [...page.querySelectorAll(`lm-top-bar ${selector} button`)].map(
        (key) => key.getAttribute('aria-label') ?? key.textContent?.trim(),
      );
    expect(labels('.left')).toEqual(['LAN', 'Undo', 'Redo']);
    expect(textOf('lm-top-bar .left lm-outputs-status')).toBe('Outputs connected: 0'); // a line of text: Settings has the outputs
    expect(labels('.project')).toEqual([
      'New project',
      'Save project',
      'Load project',
      'Import',
      'Export',
    ]);
  });

  // ---------------------------------------------------------------- universes and boxes

  it('undo and redo say what they would do, and do it', async () => {
    expect(button('Undo').disabled).toBe(true); // nothing to undo yet
    expect(button('Redo').disabled).toBe(true);

    connection.emit('HistoryChanged', { undo: 'storing memory 4', redo: null });
    await fixture.whenStable();
    expect(button('Undo').disabled).toBe(false);
    expect(button('Undo').title).toBe('Undo storing memory 4');

    await press(button('Undo'));
    await until(() => store.notice() !== '');
    expect(connection.methods()).toEqual(['Undo']);
    expect(store.notice()).toBe('Undone: storing memory 4.');

    // Ctrl + Z is the usual shortcut; Ctrl + Y for redo.
    connection.emit('HistoryChanged', { undo: null, redo: 'storing memory 4' });
    await fixture.whenStable();
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        code: 'KeyY',
        key: 'y',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    await fixture.whenStable();
    expect(connection.methods()).toEqual(['Undo', 'Redo']);

    // A live stack locks what is stored, and undo with it.
    connection.emit('HistoryChanged', { undo: 'storing memory 4', redo: null });
    await stackStands(LIVE);
    expect(button('Undo').disabled).toBe(true);
    expect(button('Undo').title).toContain('when Stack is off');
    store.undo(); // by its shortcut
    expect(connection.methods()).toEqual(['Undo', 'Redo']);

    // What was changed while it is live (Update, the text of a cue) can be taken back while it is.
    connection.emit('HistoryChanged', {
      undo: 'an update of the memory of the cue that is on',
      redo: null,
      undoLive: true,
    });
    await fixture.whenStable();
    expect(button('Undo').disabled).toBe(false);
    await press(button('Undo'));
    expect(connection.methods()).toEqual(['Undo', 'Redo', 'Undo']);
  });

  it('says once that the work which was not saved when the desk program stopped is back', async () => {
    connection.recovered = '2026-11-20T18:42:05+01:00';
    connection.start(); // connects again
    await until(() => store.notice() !== '');
    expect(store.notice()).toContain('(18:42) is back');
  });

  /** The parts the window of Import lists for the file, and whether each can be checked. */
  function offered(): [string, boolean][] {
    return [...page.querySelectorAll<HTMLLabelElement>('lm-import-dialog .parts label')].map(
      (item) => [
        [...item.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE)
          .map((node) => node.textContent)
          .join('')
          .trim(),
        !item.querySelector('input')!.disabled,
      ],
    );
  }

  it('import: a show file (.ASC) becomes the project, and the window says what became of it', async () => {
    connection.emit('ProjectChanged', { name: 'Untitled', path: null, unsaved: true });
    await press(button('Import'));
    const dialog = page.querySelector<HTMLDialogElement>('lm-import-dialog dialog');
    expect(dialog?.open).toBe(true);
    // the file first: no parts before it
    expect(page.querySelector('lm-import-dialog .parts')).toBeNull();
    expect(textOf('lm-import-dialog .file-name')).toBe('No file chosen');
    expect(button('Import the file').disabled).toBe(true);
    expect(
      page.querySelector<HTMLInputElement>('lm-import-dialog input[type="file"]')?.accept,
    ).toBe('.zip,.json,.asc,.txt,.qxw');

    // .ASC is a file of its own: taken whole
    await pick(new File(['Cue 1\nChan 1 FL\n'], 'Hamlet.asc'));
    expect(textOf('lm-import-dialog .file-name')).toBe('Hamlet.asc');
    expect(page.querySelector('lm-import-dialog .parts')).toBeNull();
    expect(page.querySelector('lm-import-dialog')?.textContent).toContain(
      'The show of a theatre console (USITT ASCII)',
    );
    expect(page.querySelector('lm-import-dialog')?.textContent).toContain(
      'The open project has changes that are not saved.',
    );
    await press(button('Import the file'));
    await until(() => page.querySelector('lm-import-dialog .report') !== null);

    expect(connection.last('ImportProject')).toEqual(['Hamlet.asc', 'Cue 1\nChan 1 FL\n']);
    const report = [...page.querySelectorAll('lm-import-dialog .report p')].map((line) =>
      line.textContent?.trim(),
    );
    expect(report).toEqual(connection.importAnswer.report);
    expect(textOf('lm-top-bar .name strong')).toBe('Hamlet');

    // OK closes the window; Import again starts with no file.
    await press(buttonIn('lm-import-dialog', 'OK'));
    expect(dialog?.open).toBe(false);
    await press(button('Import'));
    expect(textOf('lm-import-dialog .file-name')).toBe('No file chosen');
    expect(page.querySelector('lm-import-dialog')?.textContent).not.toContain('USITT');
    await press(page.querySelector<HTMLButtonElement>('lm-import-dialog .actions button')); // Cancel
    expect(dialog?.open).toBe(false);

    // saving offers the name of the show file
    await press(button('Save project'));
    expect(page.querySelector<HTMLInputElement>('#project-name')?.value).toBe('Hamlet');
  });

  it('import: a workspace of QLC+ finds its kinds of fixtures in the library and in files added, then becomes the project', async () => {
    // QLC+'s library as the desk program carries it (here a pretend one): the list, and a light with its channels
    const answers: Record<string, unknown> = {
      '/api/library': {
        info: { listed: 1765400000000, ofl: 0, qlc: 1, downloaded: false },
        lights: [{ library: 'qlcplus', source: 'qlcplus:Maker/Maker-Spot.qxf', maker: 'Maker', model: 'Spot', category: 'Moving Head', modes: [{ name: '3 Channel', channels: 3 }] }],
      },
      '/api/library/light?source=qlcplus%3AMaker%2FMaker-Spot.qxf': {
        library: 'qlcplus',
        source: 'qlcplus:Maker/Maker-Spot.qxf',
        maker: 'Maker',
        model: 'Spot',
        categories: ['Moving Head'],
        modes: [
          {
            name: '3 Channel',
            channels: [
              { name: 'Pan', code: 'P', ranges: [] },
              { name: 'Tilt', code: 'T', ranges: [] },
              { name: 'Dimmer', code: 'D', ranges: [] },
            ],
          },
        ],
      },
    };
    const workspace = `<?xml version="1.0" encoding="UTF-8"?>
      <!DOCTYPE Workspace>
      <Workspace xmlns="http://www.qlcplus.org/Workspace">
       <Engine>
        <Fixture><Manufacturer>Maker</Manufacturer><Model>Spot</Model><Mode>3 Channel</Mode><ID>0</ID><Name>Spot</Name><Universe>0</Universe><Address>0</Address><Channels>3</Channels></Fixture>
        <Fixture><Manufacturer>Other</Manufacturer><Model>Hazer</Model><Mode>2ch</Mode><ID>1</ID><Name>Hazer</Name><Universe>0</Universe><Address>9</Address><Channels>2</Channels></Fixture>
        <Fixture><Manufacturer>Generic</Manufacturer><Model>Generic</Model><Mode>1 Channel</Mode><ID>2</ID><Name>Par</Name><Universe>0</Universe><Address>19</Address><Channels>1</Channels></Fixture>
       </Engine>
      </Workspace>`;
    const hazer = `<FixtureDefinition><Manufacturer>Other</Manufacturer><Model>Hazer</Model>
        <Channel Name="Fog"><Group Byte="0">Effect</Group></Channel><Channel Name="Fan"><Group Byte="0">Speed</Group></Channel>
        <Mode Name="2ch"><Channel Number="0">Fog</Channel><Channel Number="1">Fan</Channel></Mode></FixtureDefinition>`;
    localStorage.clear();
    vi.stubGlobal('fetch', async (url: string) => ({
      ok: url in answers,
      status: url in answers ? 200 : 404,
      json: async () => answers[url],
    }));
    try {
      await press(button('Import'));
      await pick(new File([workspace], 'Club.qxw'));
      await until(() => textOf('lm-import-dialog .hint[role="status"]')?.includes('Kinds found') === true);

      // The spot is in the library; the hazer is not, and its file can be added.
      expect(textOf('lm-import-dialog .hint[role="status"]')).toBe(
        "3 fixtures. Kinds found in QLC+'s fixture library or in the files added: 1 of 2.",
      );
      expect(page.querySelector('lm-import-dialog')?.textContent).toContain('Not found: Other Hazer (2ch).');
      expect(button('Import the file').disabled).toBe(false);

      const files = page.querySelector<HTMLInputElement>('lm-import-dialog input[type="file"][multiple]')!;
      expect(files.accept).toBe('.qxf');
      await press(button('Add fixture files'));
      Object.defineProperty(files, 'files', { value: [new File([hazer], 'Other-Hazer.qxf')], configurable: true });
      files.dispatchEvent(new Event('change'));
      await until(() => textOf('lm-import-dialog .hint[role="status"]')?.includes('2 of 2') === true);
      expect(page.querySelector('lm-import-dialog')?.textContent).not.toContain('Not found');
      expect(page.querySelector('lm-import-dialog')?.textContent).toContain('1 file added');

      await press(button('Import the file'));
      await until(() => page.querySelector('lm-import-dialog .report') !== null);
    } finally {
      vi.unstubAllGlobals();
      localStorage.clear();
    }

    const [name, text, kinds] = connection.last('ImportQlcWorkspace') as unknown as [
      string,
      string,
      { manufacturer: string; type: { source: string; channels: { code: string }[] } }[],
    ];
    expect([name, text]).toEqual(['Club.qxw', workspace]);
    expect(kinds.map((kind) => [kind.manufacturer, kind.type.source, kind.type.channels.map((channel) => channel.code).join('')])).toEqual([
      ['Other', 'qxf:Other-Hazer.qxf', 'XX'],
      ['Maker', 'qlcplus:Maker/Maker-Spot.qxf', 'PTD'],
    ]);
    expect([...page.querySelectorAll('lm-import-dialog .report p')].map((line) => line.textContent?.trim())).toEqual(
      connection.importAnswer.report,
    );
  });

  it('import says why the desk refused a file, and another one can be tried', async () => {
    connection.importRefusal = '"notes.txt" has no cues, submasters or groups.';
    await press(button('Import'));
    await pick(new File(['Dear diary,'], 'notes.txt'));
    await press(button('Import the file'));
    await until(() => page.querySelector('lm-import-dialog .error') !== null);

    expect(textOf('lm-import-dialog .error')).toBe(
      '"notes.txt" has no cues, submasters or groups.',
    );
    expect(page.querySelector<HTMLDialogElement>('lm-import-dialog dialog')?.open).toBe(true);
    expect(button('Import the file').disabled).toBe(false);

    // a file that is no file of Lunet says so as it is chosen
    await pick(new File(['{ not json'], 'photo.json'));
    await until(() => textOf('lm-import-dialog .error')?.includes('photo.json') === true);
    expect(textOf('lm-import-dialog .error')).toContain('"photo.json" is no file of Lunet');
    expect(button('Import the file').disabled).toBe(true);
  });

  it('import takes no file larger than the desk takes, and sends nothing', async () => {
    await press(button('Import'));
    const file = new File(['Cue 1'], 'huge.asc');
    Object.defineProperty(file, 'size', { value: 17 * 1024 * 1024 });
    await pick(file);

    expect(textOf('lm-import-dialog .error')).toBe(
      '"huge.asc" has 17.0 MB. A file can have up to 16.0 MB.',
    );
    expect(button('Import the file').disabled).toBe(true);
    expect(connection.methods()).not.toContain('ImportProject');
  });

  it('import measures the text of a project, without the spaces of its file, and says when it is too large', async () => {
    const project = JSON.parse(connection.projectFile) as Record<string, unknown>;
    await press(button('Import'));

    // most of a saved file is spaces and line ends: 20 MB of them are no trouble
    await pick(new File([JSON.stringify(project), ' '.repeat(20 * 1024 * 1024)], 'spaces.json'));
    await until(() => page.querySelector('lm-import-dialog .parts') !== null);
    expect(textOf('lm-import-dialog .error')).toBeFalsy();

    // the desk program takes a message of 32 MB: a larger one closed the connection, without a word
    const notes = 'x'.repeat(17 * 1024 * 1024);
    await pick(new File([JSON.stringify({ ...project, notes })], 'huge.json'));
    await until(() => textOf('lm-import-dialog .error')?.includes('huge.json') === true);
    expect(textOf('lm-import-dialog .error')).toBe(
      'The project in "huge.json" is too large to import: 17.0 MB without its sounds, and up to 16.0 MB fit. On the PC, Load opens such a file (Open file).',
    );
    expect(button('Import the file').disabled).toBe(true);
    expect(connection.methods()).not.toContain('ImportProjectFile');
  });

  it('import lists the parts of the file, and takes those that are checked', async () => {
    const file = JSON.stringify({
      format: 'lumenet-export',
      version: 1,
      name: 'Concert',
      project: JSON.parse(connection.projectFile),
      settings: { channelRows: 1, colors: { play: '#123456' } },
      keyboard: { shortcuts: { 'stack.play': 'Space' } },
    });
    await press(button('Import'));
    await pick(new File([file], 'Concert - project, settings, keyboard.json'));
    await until(() => page.querySelector('lm-import-dialog .parts') !== null);
    // the parts of the file, none checked; one it does not have cannot be
    expect(offered()).toEqual([
      ['Project', true],
      ['Memories', false],
      ['Stack', false],
      ['Patch and stage', true],
      ['Console', false],
      ['Effects', false],
      ['Sounds', false],
      ['Notes', true],
      ["Main's keys", false],
      ['Outputs', false],
      ['Settings', true],
      ['Keyboard', true],
      ['MIDI', false],
    ]);
    expect(textOf('lm-import-dialog .parts label:last-child small')).toBe('not in this file');
    expect(button('Import the file').disabled).toBe(true);

    // the whole project takes its parts along: they are checked, and cannot be unchecked
    await check('lm-import-dialog', 'Project');
    expect(checked('lm-import-dialog', 'Notes')).toBe(true);
    expect(offered().find(([part]) => part === 'Notes')?.[1]).toBe(false);
    await check('lm-import-dialog', 'Settings');
    await check('lm-import-dialog', 'Keyboard');
    await press(button('Import the file'));
    await until(() => page.querySelector('lm-import-dialog .report') !== null);

    expect(connection.last('ImportProjectFile')).toEqual([
      'Concert',
      JSON.stringify(JSON.parse(connection.projectFile)),
    ]);
    expect(textOf('lm-top-bar .name strong')).toBe('Concert');
    const settings = TestBed.inject(DeskSettings);
    expect(settings.channelRows()).toBe(1);
    expect(settings.colors()).toEqual({ play: '#123456' });
    expect(settings.shortcuts()['stack.play']).toBe('Space');
    expect(
      [...page.querySelectorAll('lm-import-dialog .report p')].map((line) =>
        line.textContent?.trim(),
      ),
    ).toEqual([
      'The project "Concert" is open. Save keeps it in the projects folder.',
      'The settings of this device are those of the file.',
      'The keyboard shortcuts of this device are those of the file.',
    ]);

    // A project file: its parts, each into the open project in place of its own.
    await press(buttonIn('lm-import-dialog', 'OK'));
    await press(button('Import'));
    await pick(new File([connection.projectFile], 'Evening.json'));
    await until(() => page.querySelector('lm-import-dialog .parts') !== null);
    expect(offered().filter(([, can]) => can).map(([part]) => part)).toEqual(['Project', 'Patch and stage', 'Notes']);
    await check('lm-import-dialog', 'Patch and stage');
    await check('lm-import-dialog', 'Notes');
    expect(textOf('lm-import-dialog')).not.toContain('Importing a project drops them');
    await press(button('Import the file'));
    await until(() => page.querySelector('lm-import-dialog .report') !== null);
    expect(connection.last('ImportProjectParts')).toEqual([connection.projectFile, ['stage', 'notes']]);
    expect(textOf('lm-import-dialog .report')).toBe(
      'Taken into the open project: the patch and the stage, and the notes. Undo takes it back.',
    );

    // A stage alone, from a file of before: taken as the patch and the stage.
    await press(buttonIn('lm-import-dialog', 'OK'));
    await press(button('Import'));
    const stageAlone = { format: 'lumenet-export', version: 1, name: 'Old', stage: { width: 4, depth: 4, lights: [{ name: 'Par' }] } };
    await pick(new File([JSON.stringify(stageAlone)], 'Old - stage.json'));
    await until(() => page.querySelector('lm-import-dialog .parts') !== null);
    expect(offered().filter(([, can]) => can).map(([part]) => part)).toEqual(['Patch and stage']);
    await check('lm-import-dialog', 'Patch and stage');
    await press(button('Import the file'));
    await until(() => page.querySelector('lm-import-dialog .report') !== null);
    expect(JSON.parse(connection.last('ImportStage')![0] as string).lights.length).toBe(1);
    expect(textOf('lm-import-dialog .report')).toContain('The stage is that of the file, with 1 light.');
  });

  it('export puts the checked parts into one ZIP on this device', async () => {
    const chunks: Uint8Array[] = [];
    let suggested = '';
    let askedBeforeWindow: unknown[] | undefined;
    (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker = async (options: {
      suggestedName: string;
    }) => {
      suggested = options.suggestedName;
      // the window opens while the press still counts: the desk is asked after
      askedBeforeWindow = connection.last('ExportProject');
      return {
        name: options.suggestedName,
        createWritable: async () =>
          new WritableStream<Uint8Array>({ write: (chunk) => void chunks.push(chunk) }),
      };
    };
    const asked: { url: string; body: unknown }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      asked.push({ url, body: init?.body });
      return new Response(new Uint8Array([80, 75, 3, 4]), { status: 200 });
    }) as typeof fetch;
    try {
      TestBed.inject(DeskSettings).setShortcuts({ 'stack.play': 'Space' });
      await press(button('Export'));
      const dialog = page.querySelector<HTMLDialogElement>('lm-export-dialog dialog');
      expect(dialog?.open).toBe(true);
      expect(
        ['Project', 'Patch and stage', 'Notes', 'Settings', 'Keyboard'].map((part) =>
          checked('lm-export-dialog', part),
        ),
      ).toEqual([false, false, false, false, false]);
      expect(button('Export the file').disabled).toBe(true);

      // the whole project takes its parts along, checked; unchecked, each part can be taken alone
      await check('lm-export-dialog', 'Project');
      expect(checked('lm-export-dialog', 'Notes')).toBe(true);
      await check('lm-export-dialog', 'Project');
      expect(checked('lm-export-dialog', 'Notes')).toBe(false);

      await check('lm-export-dialog', 'Patch and stage');
      await check('lm-export-dialog', 'Keyboard');
      await press(button('Export the file'));
      await until(
        () => chunks.length > 0 && page.querySelector('lm-export-dialog .report') !== null,
      );

      // the desk program packs the parts it is given, each a file of its own
      expect(suggested).toBe('Untitled - stage, keyboard.zip');
      expect(askedBeforeWindow).toBeUndefined();
      expect(connection.last('ExportProject')).toEqual([]);
      expect(asked[0].url).toBe('/api/export/pack?name=Untitled%20-%20stage%2C%20keyboard');
      const text = JSON.parse(asked[0].body as string);
      expect(Object.keys(text)).toEqual(['format', 'version', 'name', 'project', 'projectParts', 'keyboard']);
      expect(text.projectParts).toEqual(['stage']);
      expect(text.project.stage.lights[0].name).toBe('Wash');
      expect(text.keyboard.shortcuts['stack.play']).toBe('Space');
      expect([...chunks[0]]).toEqual([80, 75, 3, 4]);
      expect(textOf('lm-export-dialog .report')).toContain(
        'Saved as "Untitled - stage, keyboard.zip"',
      );
      await press(buttonIn('lm-export-dialog', 'OK'));
      expect(dialog?.open).toBe(false);
    } finally {
      globalThis.fetch = realFetch;
      delete (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    }
  });

  it('Export takes the sounds of the project along, and Import takes such a ZIP', async () => {
    connection.emit('SoundsChanged', [aSound(1)]);
    const chunks: Uint8Array[] = [];
    (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker = async (options: {
      suggestedName: string;
    }) => ({
      name: options.suggestedName,
      createWritable: async () =>
        new WritableStream<Uint8Array>({ write: (chunk) => void chunks.push(chunk) }),
    });
    const asked: { url: string; body: unknown }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      asked.push({ url, body: init?.body });
      if (url.startsWith('/api/export/pack'))
        return new Response(new Uint8Array([80, 75, 3, 4]), { status: 200 });
      // the desk program took the sounds of the ZIP, all but one, and gives back its parts
      const exported = {
        format: 'lumenet-export',
        version: 1,
        name: 'Concert',
        project: JSON.parse(connection.projectFile),
      };
      return new Response(
        JSON.stringify({ text: JSON.stringify(exported), leftOut: ['notes.wav'] }),
        { status: 200 },
      );
    }) as typeof fetch;
    try {
      await press(button('Export'));
      await check('lm-export-dialog', 'Project');
      await press(button('Export the file'));
      await until(
        () => chunks.length > 0 && page.querySelector('lm-export-dialog .report') !== null,
      );
      expect(asked[0].url).toBe('/api/export/pack?name=Untitled%20-%20project');
      expect(JSON.parse(asked[0].body as string).project.format).toBe('lumenet-project');
      await press(buttonIn('lm-export-dialog', 'OK'));

      // a ZIP goes to the desk program as it is chosen, whatever its size: it takes it in pieces
      await press(button('Import'));
      const zip = new File([new Uint8Array([80, 75, 3, 4])], 'Concert - project.zip');
      Object.defineProperty(zip, 'size', { value: 90 * 1024 * 1024 });
      await pick(zip);
      await until(() => page.querySelector('lm-import-dialog .parts') !== null);
      expect(asked[1]).toEqual({ url: '/api/import/unpack', body: zip });
      expect(
        offered()
          .filter(([, can]) => can)
          .map(([part]) => part),
      ).toEqual(['Project', 'Patch and stage', 'Notes']);
      await check('lm-import-dialog', 'Project');
      await press(button('Import the file'));
      await until(() => page.querySelector('lm-import-dialog .report') !== null);
      expect(asked.length).toBe(2); // the ZIP was sent once
      expect(connection.last('ImportProjectFile')).toEqual([
        'Concert',
        JSON.stringify(JSON.parse(connection.projectFile)),
      ]);
      expect(
        [...page.querySelectorAll('lm-import-dialog .report p')].map((line) =>
          line.textContent?.trim(),
        ),
      ).toEqual([
        'These sound files of the ZIP could not be taken (damaged, or no sounds the desk program can play): notes.wav.',
        'The project "Concert" is open. Save keeps it in the projects folder.',
      ]);
    } finally {
      globalThis.fetch = realFetch;
      delete (globalThis as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    }
  });

  it('Notes: the notes of the project are read, written while Edit is lit, and kept by the desk program', async () => {
    connection.notes =
      '<div><b>Cue 1</b> at the bell</div><script>alert(1)</script><img src="x" onerror="alert(1)">';
    connection.emit('DeskChanged', connection.welcome.desk);
    await show('/notes');
    await until(() => page.querySelector('lm-notes-view .text b') !== null);
    const text = page.querySelector<HTMLElement>('lm-notes-view .text')!;
    const edit = button('Edit the notes');

    // Read: only the marks of the notes are shown, and nothing can be changed.
    expect(text.innerHTML).toBe('<div><b>Cue 1</b> at the bell</div>');
    expect(text.getAttribute('contenteditable')).toBe('false');
    expect(edit.className).toContain('level-1');
    expect(edit.getAttribute('aria-pressed')).toBe('false');
    for (const tool of [
      'Bold',
      'Underline',
      'Bulleted list',
      '1. List (numbered)',
      'Usual color',
      'Red',
    ])
      expect(button(tool).disabled).toBe(true);

    // Edit: full, the text can be written in, and the tool keys work on it with the browser's editor.
    const commands: unknown[][] = [];
    const editor = document as unknown as { execCommand: (...args: unknown[]) => boolean };
    editor.execCommand = (...args: unknown[]) => commands.push(args) > 0;
    try {
      await press(edit);
      expect(edit.className).toContain('level-3');
      expect(text.getAttribute('contenteditable')).toBe('true');
      expect(button('Bold').disabled).toBe(false);
      await press(button('Bold'));
      await press(button('Red'));
      expect(commands).toContainEqual(['bold', false, undefined]);
      expect(commands).toContainEqual(['foreColor', false, '#ff5247']);
    } finally {
      delete (editor as { execCommand?: unknown }).execCommand;
    }

    // What is written goes to the desk program, made into the marks of the notes; Edit goes faint again.
    text.innerHTML =
      '<div><b>Cue 1</b> at the bell</div><div>Cue 2 <u>after the song</u><span>!</span></div>';
    text.dispatchEvent(new Event('input'));
    await press(edit);
    expect(connection.last('SetNotes')).toEqual([
      '<div><b>Cue 1</b> at the bell</div><div>Cue 2 <u>after the song</u>!</div>',
      0, // the project they were written for
    ]);
    expect(text.getAttribute('contenteditable')).toBe('false');
    expect(edit.className).toContain('level-1');

    // Edit on, then the notes change elsewhere (another project opened, Undo, another device): Edit goes off
    // without sending, and the view shows them. What was written never goes into the project opened meanwhile.
    await press(edit);
    text.innerHTML = '<div>Written for the old show</div>';
    text.dispatchEvent(new Event('input'));
    const sent = connection.calls.filter((call) => call.method === 'SetNotes').length;
    connection.emit('NotesChanged', '<div>The notes of the other show</div>');
    await fixture.whenStable();
    expect(text.getAttribute('contenteditable')).toBe('false');
    expect(text.innerHTML).toBe('<div>The notes of the other show</div>');
    expect(textOf('lm-notes-view .error')).toContain('changed elsewhere');
    await new Promise((resolve) => setTimeout(resolve, 700)); // past the moment it would have gone
    expect(connection.calls.filter((call) => call.method === 'SetNotes').length).toBe(sent);

    // Notes from another page come in; while the stack is live, Edit is locked, and a writer is stopped.
    connection.emit('NotesChanged', '<ul><li>Doors at 7</li></ul>');
    await fixture.whenStable();
    expect(text.innerHTML).toBe('<ul><li>Doors at 7</li></ul>');
    await press(edit);
    await stackStands(LIVE);
    expect(text.getAttribute('contenteditable')).toBe('false');
    expect(edit.disabled).toBe(true);
  });

  /**
   * The Notes view with Edit lit, in a show with these notes: its text, and what happens to it. The typing rests at
   * once here, not after the 0.6 s it has in the view.
   */
  async function editNotes(notes: string) {
    const timer = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void, ms?: number) =>
      timer(run, ms === 600 ? 0 : ms)) as typeof setTimeout);
    connection.notes = notes;
    connection.emit('DeskChanged', connection.welcome.desk);
    await show('/notes');
    await until(() => store.notes() === notes);
    await press(button('Edit the notes'));
    const text = page.querySelector<HTMLElement>('lm-notes-view .text')!;
    const sent = () => connection.calls.filter((call) => call.method === 'SetNotes').map((call) => call.args[0]);
    return {
      text,
      sent,
      edited: () => text.getAttribute('contenteditable') === 'true',
      /** A text written in place of what is there, until it goes to the desk program. */
      write: async (html: string) => {
        const before = sent().length;
        text.innerHTML = html;
        text.dispatchEvent(new Event('input'));
        await until(() => sent().length > before);
        expect(sent().slice(before)).toEqual([html]);
      },
    };
  }

  afterEach(() => vi.restoreAllMocks());

  it('Notes: New, or Undo back to a text this page sent before, ends Edit: what was written never goes into the next show', async () => {
    const [line, more] = ['<div>A line of the old show</div>', '<div>A line of the old show, and more</div>'];
    // the whole desk comes, as after New and Undo, with these notes
    const comes = async (notes: string) => {
      connection.notes = notes;
      connection.emit('DeskChanged', connection.welcome.desk);
      await until(() => store.notes() === notes);
      await fixture.whenStable();
    };

    // a show begun without notes, a line written and kept, then New: a show without notes again
    const { text, sent, edited, write } = await editNotes('');
    await write(line);
    expect(edited()).toBe(true);
    await comes('');
    expect(edited()).toBe(false);
    expect(text.innerHTML).toBe('');
    expect(textOf('lm-notes-view .error')).toContain('changed elsewhere');

    // two texts written, then Undo: the first is there again
    await press(button('Edit the notes'));
    expect(page.querySelector('lm-notes-view .error')).toBeNull();
    await write(line);
    await write(more);
    expect(edited()).toBe(true);
    await comes(line);
    expect(edited()).toBe(false);
    expect(text.innerHTML).toBe(line);

    // nothing more goes, also not when the view is left
    await show('/sounds');
    expect(sent()).toEqual([line, line, more]);
  });

  it('Notes: another project ends Edit before its notes are here, also when they are the same, and what was not sent yet stays out', async () => {
    const { text, sent, edited } = await editNotes('');
    vi.mocked(globalThis.setTimeout).mockRestore(); // typing rests only after its 0.6 s again
    text.innerHTML = '<div>Not sent yet</div>';
    text.dispatchEvent(new Event('input'));
    expect(edited()).toBe(true);

    // New on another device: a show without notes too, and the desk has not said its notes yet
    connection.welcome.desk.projectNumber = 7;
    const answers = connection.invoke.bind(connection);
    connection.invoke = (method, ...args) => (method === 'GetNotes' ? new Promise<never>(() => undefined) : answers(method, ...args));
    connection.emit('DeskChanged', connection.welcome.desk);
    await fixture.whenStable();
    expect(edited()).toBe(false);
    expect(textOf('lm-notes-view .error')).toContain('changed elsewhere');
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(sent()).toEqual([]);

    // Edit again: what is written now goes with the number of the project that is open
    await press(button('Edit the notes'));
    text.innerHTML = '<div>For the new show</div>';
    text.dispatchEvent(new Event('input'));
    await press(button('Edit the notes'));
    expect(connection.last('SetNotes')).toEqual(['<div>For the new show</div>', 7]);
  });

  it('Notes: Edit stays on while its own texts come back, when the desk refuses one, and when the connection goes meanwhile', async () => {
    const [found, line, more, long] = ['Doors at 7', 'One line', 'One line, and more', 'Far too long'].map((words) => `<div>${words}</div>`);
    const { text, edited, write } = await editNotes(found);

    // two texts on their way: the desk sends the first back to every page after the second was sent
    let answer = () => undefined as void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    connection.takesNotes = () => answered;
    await write(line);
    await write(more);
    for (const back of [line, more]) {
      connection.emit('NotesChanged', back);
      await fixture.whenStable();
      expect(edited()).toBe(true);
    }
    answer();
    await fixture.whenStable();
    expect(edited()).toBe(true);

    // refused: the notes are the desk's again, the text stays to be made shorter, and the page says why
    connection.takesNotes = () => Promise.reject(new Error('The notes are too long.'));
    await write(long);
    await until(() => textOf('lm-notes-view .error') === 'The notes are too long.');
    expect(store.notes()).toBe(more);
    expect([edited(), text.innerHTML]).toEqual([true, long]);

    // the connection goes while a text is on its way: every call fails until it is back
    const invoke = connection.invoke.bind(connection);
    connection.invoke = (method, ...args) =>
      connection.online() ? invoke(method, ...args) : Promise.reject(new Error('Not connected.'));
    connection.takesNotes = async () => {
      connection.online.set(false);
      throw new Error('The connection was lost.');
    };
    await write(line);
    expect([edited(), text.innerHTML]).toEqual([true, line]);

    // back, with the notes as the desk has them: what is written goes with the next letter
    connection.takesNotes = () => Promise.resolve();
    connection.start();
    await until(() => store.notes() === more);
    expect([edited(), text.innerHTML]).toEqual([true, line]);
    await write(line);
    expect(connection.notes).toBe(line);
    expect(edited()).toBe(true);
  });

  it('Load shows the examples in a tab of their own; one opens as a project without a file', async () => {
    await press(button('Load project'));
    await until(() => page.querySelector('lm-project-dialog #load-tab-examples') !== null);
    expect(tabs()).toEqual(['Lunet folder', 'Examples']); // no recent projects yet: no tab for them
    expect(
      page.querySelector('lm-project-dialog #load-tab-folder')?.getAttribute('aria-selected'),
    ).toBe('true');
    expect(textOf('lm-project-dialog #load-list')).toBe('No projects yet. Save one first.');

    await press(page.querySelector<HTMLButtonElement>('lm-project-dialog #load-tab-examples'));
    const examples = [...page.querySelectorAll('lm-project-dialog #load-list button')];
    expect(examples.map((entry) => entry.textContent?.trim())).toEqual([
      '1 Looks and cues',
      '9 A concert',
    ]);

    await press(examples[1] as HTMLButtonElement);
    await press(page.querySelector<HTMLButtonElement>('lm-project-dialog button[type="submit"]'));
    await until(() => connection.methods().includes('LoadExample'));
    expect(connection.last('LoadExample')).toEqual(['9 A concert']);
    expect(connection.methods()).not.toContain('LoadProject');
    expect(textOf('lm-top-bar .name strong')).toBe('9 A concert');
  });

  /** The tabs of the Load window, as they read. */
  function tabs(): string[] {
    return [...page.querySelectorAll('lm-project-dialog [role="tab"]')].map(
      (tab) => tab.textContent?.trim() ?? '',
    );
  }

  it('Load has a tab of the earlier versions Save kept, and one comes back as its project', async () => {
    connection.projectList = {
      ...connection.projectList,
      projects: [{ name: 'Hamlet', path: 'C:\\Lunet\\Hamlet.zip', modified: '2026-12-01T18:00:00Z' }],
      earlier: [
        { name: 'Hamlet', path: 'C:\\Lunet\\Earlier versions\\Hamlet\\Hamlet 2026-11-30 17-00-00.zip', modified: '2026-11-30T17:00:00Z' },
      ],
    };
    await press(button('Load project'));
    await until(() => tabs().length === 3);
    expect(tabs()).toEqual(['Lunet folder', 'Earlier', 'Examples']);

    await press([...page.querySelectorAll<HTMLButtonElement>('lm-project-dialog [role="tab"]')].find((tab) => tab.textContent?.trim() === 'Earlier')!);
    const versions = [...page.querySelectorAll<HTMLButtonElement>('lm-project-dialog #load-list button')];
    expect(versions.map((entry) => entry.querySelector('.project-name')?.textContent?.trim())).toEqual(['Hamlet']);
    await press(versions[0]);
    await press(page.querySelector<HTMLButtonElement>('lm-project-dialog button[type="submit"]'));
    await until(() => connection.methods().includes('LoadEarlierVersion'));
    expect(connection.last('LoadEarlierVersion')).toEqual(['C:\\Lunet\\Earlier versions\\Hamlet\\Hamlet 2026-11-30 17-00-00.zip']);
  });

  it('Load shows the recent projects first, from anywhere, and on the PC opens a file through Windows', async () => {
    connection.projectList = {
      ...connection.projectList,
      projects: [
        { name: 'Hamlet', path: 'C:\\Lunet\\Hamlet.json', modified: '2026-12-01T18:00:00Z' },
      ],
      recent: [
        { name: 'Concert', path: 'E:\\Shows\\Concert.json', modified: '2026-12-07T20:00:00Z' },
        { name: 'Hamlet', path: 'C:\\Lunet\\Hamlet.json', modified: '2026-12-01T18:00:00Z' },
      ],
      canOpenFile: true,
    };
    await press(button('Load project'));
    await until(() => tabs().length === 3);
    expect(tabs()).toEqual(['Recent', 'Lunet folder', 'Examples']);
    const recent = [...page.querySelectorAll('lm-project-dialog #load-list button')];
    expect(recent.map((entry) => entry.querySelector('.where')?.textContent?.trim())).toEqual([
      'E:\\Shows',
      'C:\\Lunet',
    ]);

    // one from a USB stick: it loads by its path, and keeps its file
    await press(recent[0] as HTMLButtonElement);
    await press(page.querySelector<HTMLButtonElement>('lm-project-dialog button[type="submit"]'));
    await until(() => connection.methods().includes('LoadRecentProject'));
    expect(connection.last('LoadRecentProject')).toEqual(['E:\\Shows\\Concert.json']);
    expect(textOf('lm-top-bar .name strong')).toBe('Concert');

    // Open file: only Windows' Open window, on the PC; the page says nothing more while it is open.
    // Cancel there leaves the window open, a file loads and closes it
    await press(button('Load project'));
    await until(() => tabs().length === 3);
    const said = textOf('lm-project-dialog form');
    let answer: (file: string | null) => void = () => undefined;
    connection.openedFile = new Promise((resolve) => (answer = resolve));
    await press(button('Open a project file from anywhere on this PC'));
    expect(connection.methods()).toContain('OpenProjectFile');
    expect(button('Open a project file from anywhere on this PC').disabled).toBe(true);
    expect(textOf('lm-project-dialog form')).toBe(said);
    answer(null); // Cancel
    await until(() => !button('Open a project file from anywhere on this PC').disabled);
    expect(page.querySelector('lm-project-dialog dialog')?.hasAttribute('open')).toBe(true);
    connection.openedFile = 'D:\\Downloads\\Tour 2027.json';
    await press(button('Open a project file from anywhere on this PC'));
    await until(
      () => page.querySelector('lm-project-dialog dialog')?.hasAttribute('open') === false,
    );
    expect(textOf('lm-top-bar .name strong')).toBe('Tour 2027');
  });

  it('a Save or a Load that works says so in its window; one that fails after the window was closed is said at the foot, and its end closes no window opened anew', async () => {
    connection.projectList = {
      ...connection.projectList,
      projects: [{ name: 'Hamlet', path: 'C:\\Lunet\\Hamlet.zip', modified: '2026-12-01T18:00:00Z' }],
    };
    // the desk program answers when the test lets it
    const works: { method: string; ends: (project: unknown) => void; fails: (reason: string) => void }[] = [];
    const ask = connection.ask.bind(connection);
    connection.ask = (method, ...args) =>
      method === 'SaveProject' || method === 'LoadProject'
        ? new Promise((resolve, reject) =>
            works.push({ method, ends: resolve, fails: (reason) => reject(new Error(reason)) }),
          )
        : ask(method, ...args);
    const dialog = () => page.querySelector<HTMLDialogElement>('lm-project-dialog dialog')!;
    const confirmKey = () => page.querySelector<HTMLButtonElement>('lm-project-dialog button[type="submit"]')!;
    const working = () => textOf('lm-project-dialog [role="status"]');
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await fixture.whenStable();
    };
    const save = async (name: string) => {
      await press(button('Save project'));
      const field = page.querySelector<HTMLInputElement>('#project-name')!;
      field.value = name;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await press(confirmKey());
    };
    const FULL = 'The project could not be saved as C:\\Lunet\\Show.zip. The disk is full.';

    // it fails while its window is open: the window says why, as before
    await save('Show');
    expect(working()).toBe('Saving…');
    expect(confirmKey().disabled).toBe(true);
    works[0].fails(FULL);
    await settle();
    expect(working()).toBeUndefined();
    expect(textOf('lm-project-dialog .error')).toBe(FULL);
    expect(store.notice()).toBe('');

    // closed meanwhile: the reason is said at the foot, and the next window knows nothing of it
    await press(confirmKey());
    await press(buttonIn('lm-project-dialog', 'Close the window'));
    works[1].fails(FULL);
    await settle();
    expect(dialog().open).toBe(false);
    expect(textOf('.notice')).toBe(`Save project: ${FULL}`);

    // opened anew for something else while a save works: the end of the save leaves that window as it is
    await save('Show');
    await press(buttonIn('lm-project-dialog', 'Close the window'));
    await press(button('Load project'));
    await until(() => page.querySelector('lm-project-dialog #load-list button') !== null);
    expect(page.querySelector('lm-project-dialog .error')).toBeNull();
    await press(page.querySelector<HTMLButtonElement>('lm-project-dialog #load-list button'));
    await press(confirmKey());
    expect(works.map((work) => work.method)).toEqual(['SaveProject', 'SaveProject', 'SaveProject', 'LoadProject']);
    works[2].ends({ name: 'Show', path: 'C:\\Lunet\\Show.zip', unsaved: false });
    await settle();
    expect(store.notice()).toBe('Project "Show" saved');
    expect(dialog().open).toBe(true);
    expect(working()).toBe('Loading…'); // its own work goes on
    expect(confirmKey().disabled).toBe(true);
    works[3].ends({ name: 'Hamlet', path: 'C:\\Lunet\\Hamlet.zip', unsaved: false });
    await settle();
    expect(dialog().open).toBe(false);
    expect(textOf('lm-top-bar .name strong')).toBe('Hamlet');
  });

  it('a file chosen in Windows after the page\'s window was closed loads, and closes no window opened anew; one that cannot be opened is said at the foot', async () => {
    connection.projectList = { ...connection.projectList, canOpenFile: true };
    const OPEN = 'Open a project file from anywhere on this PC';
    const dialog = () => page.querySelector<HTMLDialogElement>('lm-project-dialog dialog')!;
    const openFile = async () => {
      let chosen: (file: string) => void = () => undefined;
      let refused: (error: Error) => void = () => undefined;
      connection.openedFile = new Promise((resolve, reject) => {
        chosen = resolve;
        refused = reject;
      });
      await press(button('Load project'));
      await until(() => page.querySelector('lm-project-dialog .open-file') !== null);
      await press(button(OPEN));
      await press(buttonIn('lm-project-dialog', 'Close the window'));
      return { chosen, refused };
    };

    let file = await openFile();
    await press(button('Save project'));
    file.chosen('D:\\Downloads\\Tour 2027.zip');
    await until(() => textOf('lm-top-bar .name strong') === 'Tour 2027.zip');
    expect(dialog().open).toBe(true);
    await press(buttonIn('lm-project-dialog', 'Close the window'));

    file = await openFile();
    file.refused(new Error('song.zip is no project file.'));
    await until(() => store.notice() !== '');
    expect(textOf('.notice')).toBe('Load project: song.zip is no project file.');
  });

  it('Load has no Open file on another device than the PC', async () => {
    connection.projectList = { ...connection.projectList, canOpenFile: false };
    await press(button('Load project'));
    await until(() => tabs().length > 0);
    expect(page.querySelector('lm-project-dialog .open-file')).toBeNull();
  });

  it('Save writes a project from elsewhere back to its file, and under another name into the projects folder', async () => {
    connection.emit('ProjectChanged', {
      name: 'Concert',
      path: 'E:\\Shows\\Concert.json',
      unsaved: true,
    });
    await until(() => textOf('lm-top-bar .name strong') === 'Concert');

    await press(button('Save project'));
    await until(() => (textOf('lm-project-dialog .hint') ?? '').startsWith('Saves to'));
    expect(textOf('lm-project-dialog .hint')).toBe(
      'Saves to E:\\Shows\\Concert.json. Another name saves a copy in C:\\Lunet.',
    );
    await press(page.querySelector<HTMLButtonElement>('lm-project-dialog button[type="submit"]'));
    await until(() => connection.methods().includes('SaveProject'));
    expect(connection.last('SaveProject')).toEqual([null]);

    // the desk program answers with the project, still in its file on the stick
    connection.emit('ProjectChanged', {
      name: 'Concert',
      path: 'E:\\Shows\\Concert.json',
      unsaved: false,
    });
    await press(button('Save project'));
    const name = page.querySelector<HTMLInputElement>('#project-name')!;
    await until(() => name.value === 'Concert');
    name.value = 'Concert copy';
    name.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(textOf('lm-project-dialog .hint')).toBe('Projects are stored in C:\\Lunet');
    await press(page.querySelector<HTMLButtonElement>('lm-project-dialog button[type="submit"]'));
    await until(() => connection.last('SaveProject')?.[0] === 'Concert copy');
  });

  it('a save that went without the files of some sounds names them in a longer notice', async () => {
    connection.savedWithout = ['rain.wav', 'bell.mp3'];
    await store.saveProject('Show');
    expect(store.notice()).toBe('Project "Show" saved without the files of these sounds: rain.wav, bell.mp3');
    expect(store.project()).toEqual({ name: 'Show', path: 'C:\\Lunet\\Show.json', unsaved: false }); // no list kept with it
  });

  it('LAN lit shows the address and the password under the box light; off shows neither', async () => {
    const line = () => page.querySelector('lm-top-bar .lan');
    expect(button('LAN').getAttribute('aria-pressed')).toBe('false');
    expect(button('LAN').className).toContain('level-1');
    expect(line()).toBeNull();

    await press(button('LAN'));
    expect(connection.last('SetLanAccess')).toEqual([true]);
    expect(button('LAN').className).toContain('level-3'); // lit at once

    // the desk answers with the password
    connection.emit('LanAccessChanged', { ...connection.lan, on: true, password: 'K7M2Q' });
    await fixture.whenStable();
    expect(line()?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'LAN 192.168.1.20:5080 Password K7M2Q',
    );
    expect(line()?.getAttribute('title')).toContain('open http://192.168.1.20:5080');

    await press(button('LAN'));
    expect(connection.last('SetLanAccess')).toEqual([false]);
    expect(line()).toBeNull(); // the password goes at once
    expect(button('LAN').getAttribute('aria-pressed')).toBe('false');
  });

  it('a page on a phone has no LAN key and shows no password', async () => {
    connection.emit('LanAccessChanged', { local: false, on: true, addresses: [], password: null });
    await fixture.whenStable();

    expect(page.querySelector('button[aria-label="LAN"]')).toBeNull();
    expect(page.querySelector('lm-top-bar .lan')).toBeNull();
  });
});
