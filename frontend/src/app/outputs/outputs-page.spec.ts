import { ComponentFixture } from '@angular/core/testing';
import { App } from '../app';
import { DeskStore } from '../desk/desk-store';
import { BoxView, OutputView } from '../desk/desk-types';
import { deskPageHelpers, FakeConnection, startDeskPage } from '../testing/desk-page.testing';

describe('the desk page: universes and outputs', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, press, until, textOf, twoUniverses, choose, wait } = deskPageHelpers(
    () => ({ connection, fixture, page, store }),
  );

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  it('Settings sets the universes of the project', async () => {
    await show('/settings');
    const universes = page.querySelector<HTMLSelectElement>('#universes')!;
    expect(universes.value).toBe('1');
    universes.value = '3';
    universes.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetUniverses')).toEqual([3]);
    expect(universes.value).toBe('1'); // until the desk program has taken it: it may refuse
    connection.emit('DeskChanged', {
      ...twoUniverses(),
      universes: 3,
      channels: new Array<number>(1536).fill(0),
    });
    await fixture.whenStable();
    expect(universes.value).toBe('3');
    expect(page.querySelector('#addresses')).toBeNull(); // the channels are always 1 to 512 in each
  });

  it('the Outputs panel sets what the lights do when Lunet ends, on the PC only', async () => {
    await show('/settings#outputs');
    const exit = page.querySelector<HTMLSelectElement>('#output-exit')!;
    expect(Array.from(exit.options, (option) => option.textContent?.trim())).toEqual([
      'Hold the last look',
      'Fade out in 1 s',
      'Fade out in 2 s',
      'Fade out in 3 s',
      'Fade out in 5 s',
    ]);
    expect(exit.value).toBe('0');

    exit.value = '3';
    exit.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(connection.last('SetStartOptions')).toEqual([
      { openLastProject: true, afterCrash: 'ask', soundFade: 1, exitFade: 3, blackoutFade: 0, parked: '' },
    ]);

    // another page on the PC changed it
    connection.emit('StartOptionsChanged', { openLastProject: true, afterCrash: 'ask', soundFade: 1, exitFade: 5 });
    await fixture.whenStable();
    expect(exit.value).toBe('5');

    // a phone cannot set it, and an older desk program has no such choice
    connection.emit('LanAccessChanged', { ...connection.lan, local: false });
    await fixture.whenStable();
    expect(page.querySelector('#output-exit')).toBeNull();
    connection.emit('LanAccessChanged', { ...connection.lan, local: true });
    connection.emit('StartOptionsChanged', { openLastProject: true, afterCrash: 'ask', soundFade: 1 });
    await fixture.whenStable();
    expect(page.querySelector('#output-exit')).toBeNull();
  });

  it('Monitor of an output shows what it really sends, port by port: how often and its 512 levels', async () => {
    connection.emit('BoxesChanged', [
      { address: '198.51.100.7', connected: true, firmware: '1.0', outputs: 1, universes: [1], kind: 'automatic', model: null },
    ] satisfies BoxView[]);
    connection.outputWatch = {
      ports: [{ port: 1, universe: 1, framesPerSecond: 3.5, secondsSince: 0.2, lit: { channels: [1, 37], levels: [255, 128] } }],
      answerMs: 1.5,
    };
    await show('/settings#outputs');
    const key = page.querySelector<HTMLButtonElement>('lm-outputs-panel button.monitor-key')!;
    expect(key.getAttribute('aria-label')).toMatch(/^Monitor of dmxbox/);
    expect(key.getAttribute('aria-pressed')).toBe('false');
    await press(key);
    await until(() => page.querySelector('lm-output-monitor .said') !== null);
    expect(connection.last('WatchOutput')).toEqual(['box', '198.51.100.7']);
    const said = [...page.querySelectorAll('lm-output-monitor .said')].map((line) => line.textContent?.trim());
    expect(said).toEqual(['Answers in 1.5 ms', 'Port 1, U1: 3.5 times a second, 2 channels above zero']);   // a box answers so fast
    const cells = [...page.querySelectorAll('lm-output-monitor .cell')];
    expect(cells.length).toBe(512);
    expect(cells.filter((cell) => cell.classList.contains('on')).map((cell) => cell.getAttribute('title'))).toEqual([
      'Channel 1: 255',
      'Channel 37: 128',
    ]);

    // it stops: the line says how long ago it sent; Monitor again closes it
    connection.outputWatch = { ports: [{ ...connection.outputWatch.ports[0], framesPerSecond: 0, secondsSince: 4 }], answerMs: null };
    await until(() => [...page.querySelectorAll('lm-output-monitor .said')].some((line) => line.textContent?.includes('nothing sent for 4 s')));
    await press(key);
    expect(page.querySelector('lm-output-monitor')).toBeNull();
  });

  it('Box of a dmxbox that answers opens its settings of its own: what it does when Lunet is quiet, the RDM search', async () => {
    const box: BoxView = {
      address: '10.1.3.1',
      connected: true,
      firmware: '3.3',
      outputs: 1,
      universes: [1],
      kind: 'automatic',
      model: 4,
      settings: { quiet: 'hold', seconds: 10, preset: 1, rdmAtStart: true },
    };
    connection.emit('BoxesChanged', [box]);
    await show('/settings#outputs');
    const key = page.querySelector<HTMLButtonElement>('lm-outputs-panel button[aria-label^="Box settings of"]')!;
    expect(key.getAttribute('aria-pressed')).toBe('false');
    await press(key);
    const quiet = page.querySelector<HTMLSelectElement>('lm-box-settings select')!;
    expect(quiet.value).toBe('hold');

    // each change goes to the box at once, the rest as it is
    quiet.value = 'dark';
    quiet.dispatchEvent(new Event('change'));
    expect(connection.last('SetBoxSettings')).toEqual(['10.1.3.1', { quiet: 'dark', seconds: 10, preset: 1, rdmAtStart: true }]);
    const seconds = page.querySelector<HTMLInputElement>('lm-box-settings input[lmnumberfield]')!;
    seconds.value = '4000';                                                   // more than an hour: put back
    seconds.dispatchEvent(new Event('change'));
    expect(seconds.value).toBe('10');
    seconds.value = '30';
    seconds.dispatchEvent(new Event('change'));
    expect(connection.last('SetBoxSettings')).toEqual(['10.1.3.1', { quiet: 'hold', seconds: 30, preset: 1, rdmAtStart: true }]);
    const search = page.querySelector<HTMLInputElement>('lm-box-settings input[type="checkbox"]')!;
    search.checked = false;
    search.dispatchEvent(new Event('change'));
    expect(connection.last('SetBoxSettings')?.[1]).toMatchObject({ rdmAtStart: false });
    await press(button('Store the look now'));
    expect(connection.last('StoreBoxLook')).toEqual(['10.1.3.1']);

    // a box of before 3.3 has none
    connection.emit('BoxesChanged', [{ ...box, firmware: '3.2', settings: null }]);
    await fixture.whenStable();
    expect(textOf('lm-box-settings .hint')).toContain('keeps no settings of its own');
  });

  it('a box that does not answer says why under its state, and the adapters of the PC say when two boxes share a number', async () => {
    connection.boxNotes = ['Two boxes are set to the number 3 (Ethernet 3 and Ethernet 4): only one of them is reached. Set another number on the switch of one.'];
    connection.emit('BoxesChanged', [
      { address: '10.1.3.1', connected: false, firmware: null, outputs: 1, universes: [1], kind: 'listed', model: 4, failure: 'no answer from 10.1.3.1:7000' },
    ] satisfies BoxView[]);
    await show('/settings#outputs');
    await until(() => [...page.querySelectorAll('lm-outputs-panel .remark')].some((line) => line.textContent?.includes('number 3')));
    expect(page.querySelector('lm-outputs-panel tbody tr small:not(:first-of-type), lm-outputs-panel tbody td small')?.textContent).toContain('no answer from 10.1.3.1:7000');
  });

  it('the top left counts the boxes, and the Outputs panel of Settings says which universe each output of a box plays', async () => {
    const boxes: BoxView[] = [
      {
        address: '192.168.7.1',
        connected: true,
        firmware: '1.0',
        outputs: 1,
        universes: [1],
        kind: 'automatic',
        model: null,
      },
      {
        address: '10.1.3.1',
        connected: true,
        firmware: '1.0',
        outputs: 2,
        universes: [0, 0],
        kind: 'automatic',
        model: null,
      },
    ];
    connection.emit('BoxesChanged', boxes);
    await fixture.whenStable();
    expect(textOf('lm-outputs-status')).toBe('Outputs connected: 2');
    await show('/settings#outputs');
    const rows = () => [...page.querySelectorAll('lm-outputs-panel tbody tr')];
    expect(rows().map((row) => row.querySelector('.name')?.textContent?.trim())).toEqual([
      'dmxbox 0',
      'dmxbox 1',
      'dmxbox 1, output 2',
    ]);
    expect(rows()[1].querySelector('th')?.textContent).toContain(
      '10.1.3.1, switch 3, firmware 1.0',
    );
    expect(rows()[2].textContent).toContain('Output 2');
    expect(textOf('lm-outputs-panel .remark')).toBeUndefined(); // U1, the only universe, is played

    // The second output of the second box plays U1 as well: the boxes become the project's list.
    await choose('select[aria-label="Universe of output 2 of dmxbox 10.1.3.1"]', '1');
    expect(connection.last('SetBoxes')).toEqual([
      [
        { address: '192.168.7.1', universes: [1] },
        { address: '10.1.3.1', universes: [0, 1] },
      ],
    ]);

    // A box added by hand, before it is there.
    connection.emit('BoxesChanged', [
      { ...boxes[0], kind: 'listed' },
      { ...boxes[1], universes: [0, 1], kind: 'listed' },
    ]);
    await fixture.whenStable();
    await choose('#output-kind', 'dmxbox');
    const address = page.querySelector<HTMLInputElement>(
      'lm-outputs-panel form.add input[aria-label="Address"]',
    )!;
    address.value = '10.1.4.1';
    address.dispatchEvent(new Event('input'));
    page.querySelector('lm-outputs-panel form.add')!.dispatchEvent(new Event('submit'));
    await until(() => connection.methods().filter((method) => method === 'SetBoxes').length === 2);
    expect(connection.last('SetBoxes')).toEqual([
      [
        { address: '192.168.7.1', universes: [1] },
        { address: '10.1.3.1', universes: [0, 1] },
        { address: '10.1.4.1', universes: [0] },
      ],
    ]);

    // It does not answer: the top left counts it, and its light is amber. Auto empties the list.
    connection.emit('BoxesChanged', [
      { ...boxes[0], kind: 'listed' },
      { ...boxes[1], universes: [0, 1], kind: 'listed' },
      {
        address: '10.1.4.1',
        connected: false,
        firmware: null,
        outputs: 1,
        universes: [0],
        kind: 'listed',
        model: null,
      },
    ]);
    await fixture.whenStable();
    expect(textOf('lm-outputs-status')).toBe('Outputs connected: 2 of 3');
    expect(page.querySelector('lm-outputs-status p')?.className).toContain('missing');
    expect(rows()[3].querySelector('.state')?.textContent?.trim()).toBe('Not answering');
    expect(textOf('lm-outputs-panel .remark')).toBe(
      '⚠ U1 goes out twice, on dmxbox 192.168.7.1 and dmxbox 10.1.3.1, as a splitter would give it.',
    );
    await press(button('Automatic: the boxes play by themselves'));
    expect(connection.last('SetBoxes')).toEqual([[]]);
  });

  it('the Outputs panel lists the inputs from other consoles: adds them, sets where they come and go, says what comes, takes one out', async () => {
    connection.emit('DeskChanged', twoUniverses());
    await show('/settings#outputs');
    await until(() => page.querySelector('lm-inputs-section') !== null);
    expect(page.querySelector('lm-inputs-section ul')).toBeNull();

    // an Art-Net input: the first free Port-Address, into the first universe no input goes into
    await press(page.querySelector<HTMLButtonElement>('lm-inputs-section .add button'));
    await until(() => page.querySelectorAll('lm-inputs-section li').length === 1);
    expect(connection.last('SetInputs')).toEqual([[{ kind: 'artnet', address: 0, universe: 1 }]]);

    // an sACN input: universe 1, into universe 2
    await choose('lm-inputs-section #input-kind', 'sacn');
    await press(page.querySelector<HTMLButtonElement>('lm-inputs-section .add button'));
    await until(() => page.querySelectorAll('lm-inputs-section li').length === 2);
    expect(connection.last('SetInputs')).toEqual([
      [
        { kind: 'artnet', address: 0, universe: 1 },
        { kind: 'sacn', address: 1, universe: 2 },
      ],
    ]);

    // the Sub-Net of the Art-Net input, and the universe the sACN input goes into
    const subNet = page.querySelector<HTMLInputElement>('lm-inputs-section input[aria-label="Sub-Net of Art-Net 0:0:0"]')!;
    subNet.value = '1';
    subNet.dispatchEvent(new Event('change'));
    await until(() => page.querySelector('lm-inputs-section input[aria-label="Sub-Net of Art-Net 0:1:0"]') !== null);
    await choose('lm-inputs-section select[aria-label="The universe of the project sACN universe 1 goes into"]', '1');
    expect(connection.last('SetInputs')).toEqual([
      [
        { kind: 'artnet', address: 16, universe: 1 },
        { kind: 'sacn', address: 1, universe: 1 },
      ],
    ]);

    // a number out of range is refused, and the field shows the address again
    const net = page.querySelector<HTMLInputElement>('lm-inputs-section input[aria-label="Net of Art-Net 0:1:0"]')!;
    const sent = connection.calls.filter((call) => call.method === 'SetInputs').length;
    net.value = '200';
    net.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(textOf('lm-inputs-section .error')).toBe('The Net is 0 to 127.');
    expect(net.value).toBe('0');
    expect(connection.calls.filter((call) => call.method === 'SetInputs').length).toBe(sent);

    // what comes: the lamp and the sender, read every few seconds
    connection.inputs = [
      { ...connection.inputs[0], receiving: true, from: '192.0.2.5' },
      { ...connection.inputs[1], from: 'House (192.0.2.7)' },
    ];
    await wait(2100);
    expect(textOf('lm-inputs-section li:first-child small')).toBe('From 192.0.2.5');
    expect(textOf('lm-inputs-section li:first-child .state')).toBe('Receiving');
    expect(textOf('lm-inputs-section li:last-child .state')).toBe('Quiet');
    expect(textOf('lm-inputs-section li:last-child small')).toBe('Quiet. Last from House (192.0.2.7)');

    // ✕ takes one out
    await press(page.querySelector<HTMLButtonElement>('lm-inputs-section button[aria-label="Take out sACN universe 1"]'));
    await until(() => page.querySelectorAll('lm-inputs-section li').length === 1);
    expect(connection.last('SetInputs')).toEqual([[{ kind: 'artnet', address: 16, universe: 1 }]]);

    // another device changed the list meanwhile: nothing is sent, and the list as it is now is shown
    const before = connection.calls.filter((call) => call.method === 'SetInputs').length;
    connection.inputs = [
      ...connection.inputs,
      { plan: { kind: 'sacn', address: 9, universe: 2 }, receiving: false, from: null, problem: null },
    ];
    await press(page.querySelector<HTMLButtonElement>('lm-inputs-section button[aria-label="Take out Art-Net 0:1:0"]'));
    await until(() => page.querySelectorAll('lm-inputs-section li').length === 2);
    expect(connection.calls.filter((call) => call.method === 'SetInputs').length).toBe(before);
    expect(textOf('lm-inputs-section .error')).toBe('Another device changed the inputs meanwhile: here they are as they are now.');
  });

  it('the Outputs panel adds no output that is in the list already', async () => {
    connection.emit('OutputsChanged', [
      {
        plan: {
          kind: 'artnet',
          target: '10.0.0.7',
          ports: [{ universe: 1, address: 0 }],
          network: '',
          priority: 100,
        },
        state: 'connected',
        detail: '',
      },
    ]);
    await show('/settings#outputs');
    const address = page.querySelector<HTMLInputElement>(
      'lm-outputs-panel form.add input[aria-label="Address"]',
    )!;
    const add = page.querySelector<HTMLButtonElement>(
      'lm-outputs-panel form.add button[type="submit"]',
    )!;
    address.value = ' 10.0.0.7';
    address.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(add.disabled).toBe(true);
    expect(textOf('lm-outputs-panel form.add + p.remark')).toBe(
      'The Art-Net node at 10.0.0.7 is in the list already.',
    );
    page.querySelector('lm-outputs-panel form.add')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    expect(connection.methods()).not.toContain('SetOutputs');

    address.value = '10.0.0.8';
    address.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(add.disabled).toBe(false);
    expect(page.querySelector('lm-outputs-panel form.add + p.remark')).toBeNull();
  });

  it('a page loaded at Settings asks for the networks and the nodes once it is connected, not before', async () => {
    connection.online.set(false);
    await show('/settings#outputs');
    const asked = (method: string) =>
      connection.calls.filter((call) => call.method === method).length;
    expect(asked('FindArtNetNodes')).toBe(0);
    expect(asked('GetNetworks')).toBe(0);

    connection.start(); // back, and it asks the desk anew
    await fixture.whenStable();
    expect(asked('FindArtNetNodes')).toBe(1);
    expect(asked('GetNetworks')).toBe(1);
    expect(page.querySelector('lm-outputs-panel .error')).toBeNull();
  });

  it('the Outputs panel adds an Art-Net node the search found, sACN and a USB interface, and the top left counts them', async () => {
    connection.foundNodes = [
      {
        ip: '10.0.0.7',
        shortName: 'Node 2',
        longName: 'A node',
        firmware: '1.2',
        ports: [0, 1],
        dmxbox: false,
      },
      {
        ip: '192.168.7.1',
        shortName: 'dmxbox',
        longName: 'dmxbox',
        firmware: '1.0',
        ports: [0],
        dmxbox: true,
      },
    ];
    await show('/settings#outputs');
    // the panel asks for the networks, the serial ports and the nodes at once
    await until(() => page.querySelectorAll('lm-outputs-panel .found li').length === 2);
    expect(connection.calls.map((call) => call.method)).toEqual(
      expect.arrayContaining(['GetNetworks', 'GetSerialPorts', 'FindArtNetNodes']),
    );

    // A dmxbox cannot be added as a node, the other one can.
    expect(page.querySelectorAll('lm-outputs-panel .found li')[1].textContent).toContain(
      'Already played as a dmxbox',
    );
    await press(button('Add Node 2 at 10.0.0.7'));
    const node = {
      kind: 'artnet',
      target: '10.0.0.7',
      ports: [
        { universe: 1, address: 0 },
        { universe: 0, address: 1 },
      ],
      network: '',
      priority: 100,
    };
    expect(connection.last('SetOutputs')).toEqual([[node]]);

    // The desk program answers with the output and its state; the Net of the first port changes.
    const outputs: OutputView[] = [
      { plan: node as OutputView['plan'], state: 'connected', detail: 'Node 2, firmware 1.2' },
    ];
    connection.emit('OutputsChanged', outputs);
    await fixture.whenStable();
    // a line for each port, the node by its name, the kind and the state on its first line
    const rows = [...page.querySelectorAll('lm-outputs-panel tbody tr')];
    expect(rows.map((row) => row.querySelector('.name')?.textContent?.trim())).toEqual([
      'Node 2',
      'Node 2, port 2',
    ]);
    expect(rows[0].querySelector('th small')?.textContent?.trim()).toBe('10.0.0.7, Art-Net');
    expect(rows[0].querySelector('.kind')?.textContent?.trim()).toBe('Art-Net');
    expect(rows[0].querySelector('.state')?.textContent?.trim()).toBe('Connected');
    const net = page.querySelector<HTMLInputElement>(
      'input[aria-label="Net of port 1 of Node 2"]',
    )!;
    net.value = '1';
    net.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect((connection.last('SetOutputs')?.[0] as { ports: unknown }[])[0].ports).toEqual([
      { universe: 1, address: 256 },
      { universe: 0, address: 1 },
    ]);

    // sACN by multicast, and a USB interface at the first free port.
    const add = async (kind: string) => {
      await choose('#output-kind', kind);
      page.querySelector('lm-outputs-panel form.add')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
      await wait(0);
    };
    await add('multicast');
    expect((connection.last('SetOutputs')?.[0] as unknown[])[1]).toEqual({
      kind: 'sacn',
      target: 'multicast',
      ports: [{ universe: 1, address: 1 }],
      network: '',
      priority: 100,
    });
    await add('usb');
    expect((connection.last('SetOutputs')?.[0] as { target: string }[])[1].target).toBe('COM3');

    // An Open DMX USB at a port no interface has: COM3 is the Pro's once the desk program says so.
    const pro = {
      plan: { kind: 'usb', target: 'COM3', ports: [{ universe: 1, address: 0 }], network: '', priority: 100 },
      state: 'connected',
      detail: '',
    } as OutputView;
    connection.emit('OutputsChanged', [outputs[0], pro]);
    await fixture.whenStable();
    await add('opendmx');
    expect((connection.last('SetOutputs')?.[0] as { kind: string; target: string }[])[2]).toEqual(
      expect.objectContaining({ kind: 'opendmx', target: 'COM7' }),
    );

    // The top left counts the outputs that play, and a node that does not answer turns it amber.
    connection.emit('OutputsChanged', [
      outputs[0],
      {
        plan: {
          kind: 'sacn',
          target: 'multicast',
          ports: [{ universe: 1, address: 1 }],
          network: '',
          priority: 100,
        },
        state: 'sending',
        detail: '',
      },
      {
        plan: {
          kind: 'artnet',
          target: '10.0.0.9',
          ports: [{ universe: 1, address: 0 }],
          network: '',
          priority: 100,
        },
        state: 'missing',
        detail: '',
      },
    ]);
    await fixture.whenStable();
    expect(textOf('lm-outputs-status')).toBe('Outputs connected: 2 of 3');
    expect(page.querySelector('lm-outputs-status p')?.className).toContain('missing');
    expect(page.querySelector('lm-outputs-status p')?.getAttribute('title')).toContain(
      'Art-Net 10.0.0.9: not answering (U1 at 0:0:0)',
    );
    expect(textOf('lm-outputs-panel .remark')).toBe(
      '⚠ U1 goes out 3 times, on Art-Net 10.0.0.7, sACN multicast and Art-Net 10.0.0.9, as a splitter would give it.',
    );
  });

  // ---------------------------------------------------------------- undo, solo, rate, project settings, autosave, colors
});
