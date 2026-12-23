// The guides of the views: for each, a picture of the view with numbers and arrows on what one can press or see,
// and beside it what each number is for. The page shows them (the ? key at the bottom right, H at first); the
// pictures are made from a desk by frontend/scripts/guide-pictures.mjs, which reads this file too: so it imports
// nothing, and its TypeScript is only types that Node can strip.

/**
 * The page in a guide's picture: a window of 1600 by 900, with a margin around it where numbers can stand too.
 * The picture is as large as both, or as a guide's part of the page (its crop) and the margin.
 */
export const GUIDE_PAGE = { width: 1600, height: 900, margin: 60 } as const;

/** Where a number stands from what it points at: beside it, with an arrow to it, or on its corner. */
export type GuideSide = 'left' | 'right' | 'above' | 'below' | 'on';

/** One number of a guide: what it points at in the picture, and what that is for. */
export interface GuideItem {
  /** What the number points at, on the page: a CSS selector, or several whose boxes together are meant. */
  readonly target: string | readonly string[];
  /**
   * Where the number stands: beside it with an arrow, or on its corner. Without one, the script that makes the
   * picture finds a free place for it, on no text and no control, with the shortest arrow.
   */
  readonly side?: GuideSide;
  /** With a side: how far from it, in pixels of the picture (40 by default). */
  readonly distance?: number;
  /** With a side: how far along it from the middle, in pixels: to the right or down (negative: left or up). */
  readonly shift?: number;
  /** True for a frame around what it points at: for a group of keys or a row, not for a single key. */
  readonly frame?: boolean;
  readonly title: string;
  /** What it is for, in one short line. */
  readonly text: string;
  /** For a row of keys too close together for a number each (the tabs of Settings): a line for each, under it. */
  readonly parts?: readonly { readonly title: string; readonly text: string }[];
}

/**
 * What the picture of a guide is made with: an example, what the desk is told then (a fader up, the stack live),
 * the address that is opened (the view's own, unless another is given) and what is clicked there.
 */
export interface GuideSetup {
  readonly example: string;
  /** Methods of the desk's hub and their values (as JSON has them), called in order after the example is loaded. */
  readonly calls?: readonly (readonly [string, ...unknown[]])[];
  readonly open?: string;
  /** The window is this high instead of 900 pixels: for a view whose parts do not fit (Settings, General). */
  readonly height?: number;
  readonly clicks?: readonly string[];
  /** What is pressed with the pointer (down and up) after the clicks: a part that answers the pointer, not a click. */
  readonly presses?: readonly string[];
  /** What is clicked after the presses: the key 3D, once a light of the plan was chosen. */
  readonly then?: readonly string[];
  /**
   * What parts of the page say in the picture instead of what the desk shows there: for what belongs to the PC the
   * pictures are made on (its addresses in the network, its folders, a desk for tests without sound).
   */
  readonly texts?: readonly GuideText[];
  /** Words said instead of others wherever the page shows them: " (simulator)" of the simulated devices, none. */
  readonly words?: readonly (readonly [string, string])[];
}

/** What a part of the page says in a guide's picture, instead of what the desk that makes it shows. */
export interface GuideText {
  /** A CSS selector of the part: of a list to choose from, its chosen line says the words; of an empty field, its hint. */
  readonly target: string;
  readonly text: string;
  /** Its classes instead of its own: a line of how something stands, which says all is well where that desk does not. */
  readonly className?: string;
}

export interface Guide {
  /** The path of the view, as in the address ('' for Main); "top-bar" for the guide of the top bar. */
  readonly path: string;
  /** For a tab of Settings, each of which has a guide: its name in the address (/settings#lan), and on the tab. */
  readonly tab?: { readonly id: string; readonly title: string };
  /**
   * For a view with a guide of its own in another way of showing: the Stage in 3D (its name in the picture's file,
   * stage-3d.webp, and how it is said: "in 3D"). The window shows it while the view is shown that way.
   */
  readonly variant?: { readonly id: '3d'; readonly title: string };
  /** The name of the view (Settings for each of its tabs). */
  readonly title: string;
  /** What the view is for, in a sentence or two, over the list. */
  readonly intro: string;
  readonly items: readonly GuideItem[];
  readonly setup: GuideSetup;
  /** The part of the page the picture shows, in its pixels; the whole page without one. */
  readonly crop?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

// a row of a table of steps or cues, for the targets in it: the last cue has room under it for the numbers
const SEQUENCE_ROW = 'lm-sequences-view table.steps tbody tr';
const CUE_ROW = 'lm-stack-view table.steps tbody tr:last-child';

/** The guides of the tabs of Settings: each tab has its own, which the ? key opens while the tab is shown. */
const SETTINGS = { path: 'settings', title: 'Settings' } as const;

// the rows of the tables of Outputs and RDM that the numbers point at: of RDM the last light, which has room
// under it for the numbers
const BOX_ROW = 'lm-outputs-panel tbody tr:nth-child(1)';
const NODE_ROW = 'lm-outputs-panel tbody tr:nth-child(2)';
const RDM_ROW = 'lm-rdm-panel tbody tr:last-child';

/** The address of this PC in the network as the pictures show it: one of a home network, not that of the PC that makes them. */
const LAN_ADDRESS = '192.168.1.20';

const SETTINGS_GUIDES: readonly Guide[] = [
  {
    ...SETTINGS,
    tab: { id: 'general', title: 'General' },
    intro:
      'How this device shows the desk, and what the desk program does as it starts. Each tab of Settings ' +
      'has a guide of its own.',
    // high enough for the whole of the left part, the autosave and the start too
    // high enough for Black out's time and the parked channels at the bottom of the tab
    setup: { example: '1 Looks and cues', height: 1420 },
    items: [
      {
        // in the margin, before the row of tabs
        target: 'lm-settings-view [aria-label="Parts of the settings"]',
        side: 'left',
        distance: 34,
        frame: true,
        title: 'Tabs',
        text: 'The parts of the settings, one at a time:',
        parts: [
          { title: 'General', text: 'how this device shows the desk, and the start.' },
          { title: 'LAN', text: "phones and tablets in the network, and Windows' firewall." },
          { title: 'Sound', text: 'the sound device of the PC, and what PULSE hears.' },
          { title: 'Colors', text: 'the colors of the keys.' },
          { title: 'Keyboard', text: 'shortcuts for the keys of the desk.' },
          { title: 'MIDI', text: 'controllers with faders and keys, OSC and timecode.' },
          { title: 'Outputs', text: 'where the light goes: dmxbox, Art-Net, sACN, DMX USB.' },
          { title: 'RDM', text: 'lights that answer on the cable: their addresses and names.' },
          { title: 'Backup', text: 'copies of everything in a folder of your choice.' },
          { title: 'About', text: 'the version of Lunet, and its updates.' },
        ],
      },
      {
        target: ['lm-main-view-panel .head', 'lm-main-view-panel .field:has(#sound-keys)'],
        frame: true,
        title: 'Main view',
        text: 'Rows of faders, how many of each are shown, the independents; ↺ the usual.',
      },
      {
        // over its field, under the line that parts it from the rows above
        target: 'lm-settings-view #universes',
        side: 'above',
        distance: 22,
        title: 'Universes',
        text: 'How many universes of 512 channels the project has.',
      },
      {
        target: 'lm-settings-view [aria-label="Zoom of the page"]',
        frame: true,
        title: 'Zoom',
        text: 'Everything on the page larger or smaller, on this device.',
      },
      {
        target: 'lm-settings-view #guide-key',
        title: 'The ? key',
        text: 'The ? in the corner, or none; H opens the guides either way.',
      },
      {
        target: [
          'lm-main-view-panel .field:has(#autosave-on)',
          'lm-main-view-panel .field:has(#autosave-every)',
        ],
        frame: true,
        title: 'Autosave',
        text: 'Keeps the work not saved yet, so that a crash does not lose it.',
      },
      {
        target: [
          'lm-main-view-panel .field:has(#start-last)',
          'lm-main-view-panel .field:has(#start-sounds)',
        ],
        frame: true,
        title: 'Start',
        text: 'The last project at start; after a crash in a show, the show goes on.',
      },
      {
        target: ['lm-main-view-panel .field:has(#blackout-fade)', 'lm-main-view-panel .field:has(#parked)'],
        frame: true,
        title: 'Black out and parked channels',
        text: "Black out's time, both ways; channels that stay at a level of their own: 12=150.",
      },
      {
        target: 'lm-settings-view lm-views-panel ul.views',
        frame: true,
        title: 'Views',
        text: 'Which views the top bar shows, and in what order (▲ ▼).',
      },
      {
        target: 'lm-settings-view lm-views-panel button.setup',
        title: 'Setup…',
        text: 'Views and rows of faders for a kind of show, as at the first start.',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'lan', title: 'LAN' },
    intro:
      'Phones and tablets in the same network can use the desk too, with a password. LAN at the top left ' +
      'lets them in.',
    setup: {
      example: '1 Looks and cues',
      calls: [['SetLanAccess', true]],
      // the addresses of the PC that makes the pictures, and its password, are its own
      texts: [
        { target: 'lm-top-bar span.lan strong', text: `${LAN_ADDRESS}:5080` },
        { target: 'lm-top-bar span.lan .password', text: 'R4T8W' },
        { target: '#lan-address', text: `Automatic (${LAN_ADDRESS}:5080)` },
        { target: '#lan-password', text: 'R4T8W' },
        {
          target: '#lan-reach-title + p.hint',
          text: `They come in at ${LAN_ADDRESS}, through Ethernet, in the network "Home".`,
        },
        {
          target: 'lm-lan-panel ul.reach li:nth-child(2) .said',
          text:
            'Windows Firewall was not told about Lunet.exe yet, so it keeps them out. Windows asks when ' +
            'LAN is first lit; Allow tells it now.',
        },
        { target: 'lm-lan-panel .check span[role="status"]', text: 'Checked at 20:15:00.' },
      ],
    },
    items: [
      {
        target: 'lm-top-bar span.lan',
        frame: true,
        title: 'Address and password',
        text: 'While LAN is on: what to open on a phone, and the password it asks for.',
      },
      {
        target: 'lm-lan-panel #lan-address',
        title: 'Address',
        text: 'The address of this PC that phones come in at: any, or one of them.',
      },
      {
        target: 'lm-lan-panel .field:has(#lan-password)',
        frame: true,
        title: 'Password',
        text: 'A new one of your own (Set), or New random; phones give it again.',
      },
      {
        target: 'lm-lan-panel ul.reach',
        frame: true,
        title: 'Phones and tablets',
        text: 'Whether Windows lets them reach this PC: a private network, the firewall.',
      },
      {
        target: 'lm-lan-panel ul.reach button',
        title: 'Allow',
        text: 'Lets them in through Windows Firewall, on private networks; Take back shuts them out again.',
      },
      {
        target: 'lm-lan-panel .check button',
        title: 'Check again',
        text: 'Asks Windows again, after a change of its settings.',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'sound', title: 'Sound' },
    intro:
      'Where the sounds of the desk play: a device of the PC, and headphones to listen on; and what PULSE hears.',
    setup: {
      example: '1 Looks and cues',
      // the desk that makes the pictures has no sound device
      texts: [
        {
          target: 'lm-sound-output p.state',
          text: 'Plays on Speakers, 2 outputs.',
          className: 'state',
        },
      ],
    },
    items: [
      {
        target: 'lm-sound-output #sound-device',
        title: 'Plays on',
        text: "Windows' device, or one of its own; with more than two outputs, which two.",
      },
      {
        target: 'lm-sound-output #sound-listen-device',
        title: 'Listen on',
        text: 'Where LISTEN plays the sounds once more: headphones, the PC.',
      },
      {
        target: 'lm-sound-output #sound-limit',
        title: 'Over full scale',
        text: 'All sounds together too loud: cut, and CLIP lights; or rounded off softly.',
      },
      {
        target: 'lm-sound-output p.state',
        title: 'Now',
        text: 'What the sounds play on now, or what is wrong.',
      },
      {
        target: 'lm-pulse-source #pulse-source',
        title: 'Pulse hears',
        text: 'The music PULSE flashes on: an input of the PC, or what it plays.',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'colors', title: 'Colors' },
    intro:
      'The colors of the keys and faders of the desk, kind by kind and key by key. They belong to this device.',
    setup: { example: '1 Looks and cues', clicks: ['lm-key-colors-panel .color .swatch'] },
    items: [
      {
        target: 'lm-key-colors-panel section.group:first-child',
        frame: true,
        title: 'Kinds',
        text: 'Channels, memories, sequences, effects, sounds: their keys and faders.',
      },
      {
        target: 'lm-key-colors-panel .color .swatch',
        title: 'Color',
        text: 'A press shows the colors to choose from.',
      },
      {
        target: 'lm-key-colors-panel .palette',
        frame: true,
        title: 'Colors',
        text: 'The colors of the desk; Other: any color.',
      },
      {
        target: 'lm-key-colors-panel .color button[title="The usual color"]',
        title: '↺',
        text: 'Its usual color again.',
      },
      {
        target: 'lm-key-colors-panel section.group:nth-child(2)',
        frame: true,
        title: 'Single keys',
        text: 'Blackout, and in the groups under it Clear, GO, Save mem and the rest.',
      },
      {
        target: 'lm-key-colors-panel .head button',
        title: 'All ↺',
        text: 'Every color as it was at first.',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'keyboard', title: 'Keyboard' },
    intro:
      'Shortcuts press the keys of the desk: Space is GO, H opens the guides. They belong to this device.',
    setup: {
      example: '1 Looks and cues',
      clicks: ['lm-keyboard-panel section.kind:first-child button.head'],
    },
    items: [
      {
        target: 'lm-keyboard-panel button.listen',
        title: 'Listen',
        text: 'Shows the desk: a double click on a key finds it here.',
      },
      {
        target: 'lm-keyboard-panel input.search',
        title: 'Find',
        text: 'A key by its name, or by its shortcut.',
      },
      {
        target: 'lm-keyboard-panel section.kind:nth-child(2) button.head',
        title: 'Kinds',
        text: 'The keys of a kind, and in green how many have a shortcut; a press opens it.',
      },
      {
        target: [
          'lm-keyboard-panel tr[data-row="guide.open"] th',
          'lm-keyboard-panel tr[data-row="guide.open"] td.shortcut',
        ],
        frame: true,
        title: 'A key',
        text: 'A key of the desk and its shortcut: H opens the guide.',
      },
      {
        target: 'lm-keyboard-panel tr[data-row="guide.open"] button.set',
        title: 'Set',
        text: 'Then press the new shortcut; Esc stops.',
      },
      {
        target: 'lm-keyboard-panel tr[data-row="guide.open"] button.delete',
        title: '✕',
        text: 'Takes its shortcut away.',
      },
      {
        target: 'lm-keyboard-panel .title-row button.reset',
        title: '↺',
        text: 'Every key its usual shortcut again: a second press does it.',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'midi', title: 'MIDI' },
    intro:
      "MIDI controllers of this PC press the desk's keys and move its faders; other programs can with OSC, " +
      'and timecode brings cues.',
    setup: {
      example: '1 Looks and cues',
      // high enough for the incoming messages; the keys of the stack open, with their controls
      height: 1080,
      clicks: ['lm-midi-targets section.kind:nth-child(6) button.head'],
      // two controllers of the simulators (sim.cmd apc-mini-mk2, x-touch-compact)
      words: [[' (simulator)', '']],
    },
    items: [
      {
        target: 'lm-midi-devices ul.devices',
        frame: true,
        title: 'Devices',
        text: 'The controllers of this PC; ticked, the desk uses one.',
      },
      {
        target: 'lm-midi-devices .preset',
        frame: true,
        title: 'Ready-made mapping',
        text: 'Every control of a known controller at once: Use.',
      },
      {
        target: 'lm-osc-panel',
        frame: true,
        title: 'OSC',
        text: 'Other programs (QLab, TouchOSC) press the same keys; other computers only From the network.',
      },
      {
        target: 'lm-timecode-panel',
        frame: true,
        title: 'Timecode',
        text: 'Cues of the stack come at its times: MIDI or Art-Net timecode.',
      },
      {
        target: 'lm-midi-monitor',
        frame: true,
        title: 'Incoming messages',
        text: 'What the controllers send, as it comes.',
      },
      {
        target: 'lm-midi-targets button.listen',
        title: 'Listen',
        text: 'Shows the desk: a double click on a key or fader finds it here.',
      },
      {
        target: 'lm-midi-targets input.search',
        title: 'Find',
        text: 'A key, a fader or a control by its name.',
      },
      {
        target: 'lm-midi-targets section.kind.open button.head',
        title: 'Kinds',
        text: 'The keys and faders of a kind; in green, how many have a control.',
      },
      {
        // between the name of the key and its controls
        target: 'lm-midi-targets section.kind.open td.control',
        side: 'left',
        distance: 40,
        title: 'Control',
        text: 'The controls of the controllers that work this key.',
      },
      {
        // in the free end of the row of its kind
        target: 'lm-midi-targets section.kind.open button.learn',
        side: 'above',
        distance: 22,
        title: 'Learn',
        text: 'Then press or move the control that is to work it.',
      },
      {
        target: 'lm-midi-targets section.kind.open button.delete',
        side: 'right',
        distance: 30,
        title: '✕',
        text: 'Takes the controls away from it.',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'outputs', title: 'Outputs' },
    intro:
      'Where the light goes: each output plays a universe of the project. The project keeps this list.',
    setup: {
      example: '1 Looks and cues',
      calls: [
        ['SetUniverses', 2],
        [
          'SetOutputs',
          [{ kind: 'artnet', target: '127.0.0.3', ports: [{ universe: 2, address: 0 }] }],
        ],
        ['SetInputs', [{ kind: 'sacn', address: 1, universe: 1 }]],
      ],
      // high enough for the inputs at the bottom of the tab
      height: 1180,
      // a box and a node of the simulators (sim.cmd), at the addresses of a network
      texts: [
        { target: `${BOX_ROW} th small`, text: '10.1.1.1, switch 1, firmware 3.2' },
        { target: `${NODE_ROW} th small`, text: '192.168.1.50, Art-Net' },
        { target: 'lm-outputs-panel section.found li span:nth-child(2)', text: '192.168.1.50' },
      ],
    },
    items: [
      {
        target: `${BOX_ROW} th`,
        title: 'dmxbox',
        text: 'The desk finds a box by itself, on its USB cable.',
      },
      {
        // above the box's kind, left of its state: Monitor and Box stand under the state
        target: `${BOX_ROW} .state`,
        side: 'left',
        distance: 14,
        title: 'State',
        text: 'Connected, in green, or what is wrong.',
      },
      {
        target: `${BOX_ROW} select`,
        side: 'below',
        distance: 22,
        title: 'Plays',
        text: 'The universe the output plays; Off: none.',
      },
      {
        target: `${BOX_ROW} .monitor-key`,
        side: 'right',
        title: 'Monitor',
        text: 'What it really sends: each port, how often, its 512 levels.',
      },
      {
        target: `${BOX_ROW} button[aria-label^="Box settings"]`,
        side: 'right',
        title: 'Box',
        text: "The box's own settings: what it does when Lunet is quiet.",
      },
      {
        target: `${NODE_ROW} th`,
        title: 'Art-Net node',
        text: 'Added by its address, or from the list of those found.',
      },
      {
        target: `${NODE_ROW} .cable`,
        frame: true,
        title: 'On the cable as',
        text: 'Where the node puts the universe: its Port-Address; + Port: one more.',
      },
      {
        target: `${NODE_ROW} button.remove`,
        title: '✕',
        text: 'Takes the output out of the project.',
      },
      {
        target: 'lm-outputs-panel section.found',
        frame: true,
        title: 'Found on the network',
        text: 'The Art-Net nodes that answered; Search again asks once more.',
      },
      {
        target: 'lm-outputs-panel form.add',
        frame: true,
        title: 'Add an output',
        text: 'An Art-Net node, sACN, a DMX USB Pro or an Open DMX, and its ports.',
      },
      {
        target: 'lm-inputs-section',
        frame: true,
        title: 'Inputs from other consoles',
        text: 'Art-Net or sACN of a house desk, mixed in: the higher level wins.',
      },
      {
        target: 'lm-outputs-panel .exit',
        frame: true,
        title: 'When Lunet ends',
        text: 'Every output holds the last look, or the light fades out first (on the PC).',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'rdm', title: 'RDM' },
    intro:
      'A light with RDM tells its dmxbox what it is, and takes its DMX address, mode and name from here.',
    setup: {
      example: '1 Looks and cues',
      texts: [{ target: 'lm-rdm-panel section.box h4', text: 'dmxbox at 10.1.1.1, box 1' }],
    },
    items: [
      {
        target: 'lm-rdm-panel section.box .head',
        frame: true,
        title: 'dmxbox',
        text: 'A box, and how many lights with RDM answer on its DMX line.',
      },
      {
        target: 'lm-rdm-panel section.box .head button',
        title: 'Search',
        text: 'Looks for them again, after a light was plugged in.',
      },
      {
        target: `${RDM_ROW} th`,
        title: 'A light',
        text: 'What it says it is, its maker and its number for RDM.',
      },
      {
        target: `${RDM_ROW} input.address`,
        title: 'Address',
        text: 'Its DMX address, which it takes at once; under it its channels.',
      },
      {
        target: `${RDM_ROW} select`,
        title: 'Mode',
        text: 'How many channels it has, and what they do.',
      },
      {
        target: `${RDM_ROW} input.label`,
        title: 'Name',
        text: 'A name the light keeps in itself.',
      },
      {
        target: `${RDM_ROW} button.identify`,
        title: 'Identify',
        text: 'The light shows where it is, until a second press.',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'backup', title: 'Backup' },
    intro:
      'Copies of everything Export takes, the sounds too, in a folder of your choice. Import brings one back.',
    setup: {
      example: '1 Looks and cues',
      texts: [{ target: '#backup-folder', text: 'G:\\My Drive\\Lunet backups' }],
    },
    items: [
      {
        target: 'lm-backup-panel #backup-folder',
        title: 'Folder',
        text: 'Where the backups go: one that Google Drive or OneDrive syncs goes to the cloud.',
      },
      {
        target: 'lm-backup-panel #backup-on-save',
        title: 'When saved',
        text: 'Every Save of the project makes a backup too.',
      },
      {
        target: 'lm-backup-panel #backup-keep',
        title: 'To keep',
        text: 'How many; the oldest go.',
      },
      {
        target: 'lm-backup-panel button.now',
        side: 'right',
        distance: 32,
        title: 'Back up now',
        text: 'One more backup, at once.',
      },
      {
        target: 'lm-backup-panel .list',
        frame: true,
        title: 'In the folder',
        text: 'The backups by project; a line opens its backups, each with Delete.',
      },
      {
        target: 'lm-backup-panel p.hint a',
        title: 'Google Drive',
        text: 'With Google Drive for desktop, Use its folder puts them in My Drive.',
      },
    ],
  },
  {
    ...SETTINGS,
    tab: { id: 'about', title: 'About' },
    intro: 'The version of Lunet, its updates, and what it is made with.',
    setup: {
      example: '1 Looks and cues',
      // the desk that makes the pictures runs from the source code
      texts: [
        {
          target: 'lm-about-panel p.version + p',
          text: 'This is the newest version.',
          className: 'done',
        },
      ],
    },
    items: [
      {
        // the lines are as wide as the panel: the numbers at their words
        target: 'lm-about-panel p.version strong',
        side: 'right',
        distance: 30,
        title: 'Version',
        text: 'The version of Lunet that runs.',
      },
      {
        target: 'lm-about-panel p.version + p',
        side: 'left',
        distance: 40,
        title: 'Update',
        text: 'A newer Lunet: what it brings, and Update to it, which takes a few seconds.',
      },
      {
        target: 'lm-about-panel ul.parts',
        frame: true,
        title: 'Made with',
        text: 'The parts Lunet is made with, and their licenses.',
      },
    ],
  },
];

/** The guides of the views, in the order of the top bar. */
export const GUIDES: readonly Guide[] = [
  {
    path: '',
    title: 'Main',
    intro:
      'The desk itself: a fader for every channel and every memory, the stack at the top right, and the keys a ' +
      'show needs at the right.',
    setup: { example: '1 Looks and cues', calls: [['SetStackLive', true]] },
    items: [
      {
        target: 'lm-channel-section lm-fader-strip lm-fader',
        title: 'Channel fader',
        text: "One channel's level, 0 to 255; the number on top says it.",
      },
      {
        target: 'lm-main-view [data-action="channel.1"]',
        title: 'Channel key',
        text: 'Its channel to full, or back to zero; lit while it is up.',
      },
      {
        target: [
          'lm-main-view [aria-label="Note for Channel 1 (U1)"]',
          'lm-main-view [aria-label="Note for Channel 1 (U1), second line"]',
        ],
        title: 'Note',
        text: 'Two lines of your own: what the channel is.',
      },
      {
        // from the margin above, past the end of the links and before the project's name
        target: 'lm-main-view nav[aria-label="Channel pages"]',
        side: 'above',
        distance: 112,
        shift: -70,
        frame: true,
        title: 'Channel pages',
        text: 'The next channels, 32 at a time.',
      },
      {
        target: 'lm-memory-section lm-fader-strip lm-fader',
        title: 'Memory fader',
        text: 'Brings a stored look up, or runs a sequence.',
      },
      {
        target: 'lm-main-view [data-action="memory.1"]',
        title: 'Memory key',
        text: 'Red: it holds a look; red and yellow: a sequence. A press: to full.',
      },
      {
        target: 'lm-main-view lm-memory-section button.name-show',
        title: 'Memory name',
        text: 'One line, shown in two under the key; a press changes it.',
      },
      {
        target: 'lm-main-view nav[aria-label="Memory pages"]',
        frame: true,
        title: 'Memory pages',
        text: 'The next memories.',
      },
      {
        // in the free part of the header of the stack's section
        target: 'lm-stack-section [aria-label="Stack keys"]',
        side: 'above',
        distance: 14,
        shift: 60,
        frame: true,
        title: 'Stack',
        text: 'Stack takes the show live, GO plays the next cue; Back, Pause, Next.',
      },
      {
        target: 'lm-stack-section ol.roller',
        frame: true,
        title: 'Cues',
        text: 'The cue that is on, in green, among those before and after it.',
      },
      {
        // nothing around it is free: the number on its corner
        target: 'lm-main-view lm-master-section',
        side: 'on',
        frame: true,
        title: 'Master',
        text: 'Blackout puts every light out; the fader dims them all.',
      },
      {
        target: 'lm-main-view [aria-label="Record keys"]',
        frame: true,
        title: 'Record',
        text: 'Save mem, Edit mem, Rec seq, Copy, Del: press one, then a memory key.',
      },
      {
        target: 'lm-main-view lm-general-section',
        frame: true,
        title: 'General',
        text: 'Clear: every fader down. Solo up, Solo down. Rate and Tempo: the beat.',
      },
      {
        target: 'lm-main-view lm-pulse-section',
        frame: true,
        title: 'Pulse',
        text: 'Flashes when the music rises above the level of its fader.',
      },
      {
        target: 'lm-main-view lm-sound-master',
        frame: true,
        title: 'Sound',
        text: 'MUTE, LISTEN (on headphones too), and the volume of all sounds with its meter and CLIP.',
      },
      {
        target: 'lm-main-view lm-independents',
        frame: true,
        title: 'Independents',
        text: 'Keys of their own for channels, memories, effects, sounds; Edit sets them.',
      },
    ],
  },
  {
    path: 'console',
    title: 'Console',
    intro:
      'Pages of controls laid out as you like: buttons, faders, a matrix of colors, knobs and clocks. What they ' +
      'say is your own.',
    setup: {
      example: '9 A concert',
      calls: [
        ['SetMemoryLevel', 11, 255],
        ['SetRate', true, 128],
        ['StartConsoleClocks', 'Looks'],
      ],
      clicks: ['lm-console-view .pages button'],
    },
    items: [
      {
        target: 'lm-console-view .pages',
        frame: true,
        title: 'Pages',
        text: 'One page of the console at a time.',
      },
      {
        target: 'lm-console-view [data-action="master.clear"]',
        title: 'Clear',
        text: 'Every fader to zero.',
      },
      {
        target: 'lm-console-view button.groups',
        title: 'Groups',
        text: 'The buttons of a group switch each other off.',
      },
      {
        target: 'lm-console-view button.presets',
        title: 'Presets',
        text: 'Colors, positions and effects for the lights chosen on a Stage of the console.',
      },
      {
        target: 'lm-console-view [aria-label="Edit the console"]',
        title: 'Edit',
        text: 'Lays the page out: its grid of squares, and adds, moves and sets up the controls.',
      },
      {
        // its box is as wide as the part it heads: the number before its words
        target: 'lm-console-view .label',
        side: 'left',
        distance: 30,
        shift: 24,
        title: 'Label',
        text: 'A heading of your own over a part of the page.',
      },
      {
        target: 'lm-console-view lm-console-matrix',
        frame: true,
        title: 'Matrix',
        text: 'A row for each group of lights, a color in each column.',
      },
      {
        target: 'lm-console-view lm-console-slider',
        frame: true,
        title: 'Faders',
        text: 'The level of what each one drives.',
      },
      {
        target: 'lm-console-view [data-action="console.6"]',
        title: 'Button',
        text: 'A look, an effect, a sequence or a key of the desk; lit while on.',
      },
      {
        target: 'lm-console-view [data-action="console.31"]',
        title: 'Flash',
        text: 'A button that is on only while it is held.',
      },
      {
        target: 'lm-console-view lm-console-knob[aria-label="Tempo"]',
        title: 'Knob',
        text: 'A speed or a level: drag it round, or turn the mouse wheel.',
      },
      {
        target: 'lm-console-view lm-console-clock.running',
        title: 'Clock',
        text: 'Counts up or down, or shows the time; a press starts or stops it.',
      },
    ],
  },
  {
    path: 'memories',
    title: 'Memories',
    intro:
      'What each memory holds: every channel and its level. A look is stored from the faders on Main with Save mem.',
    setup: { example: '1 Looks and cues' },
    items: [
      {
        target: 'lm-memories-view .keys',
        frame: true,
        title: 'Memory keys',
        text: 'The memory you look at; red: it holds a look.',
      },
      {
        target: 'lm-memories-view lm-note-lines',
        title: 'Name',
        text: 'Its name, also under its fader on Main; a double click changes it.',
      },
      {
        target: 'lm-memories-view .summary',
        title: 'What it holds',
        text: 'How many channels it brings above zero.',
      },
      {
        target: 'lm-memories-view table.matrix td[data-channel="1"]',
        title: 'A channel',
        text: 'Its number, its note and its level; a double click, or a digit typed, changes it. Arrows move, a drag chooses several.',
      },
      {
        // under its memory key, where that memory has no note
        target: 'lm-memories-view table.matrix td.up',
        side: 'above',
        distance: 26,
        title: 'Above zero',
        text: 'Green: the memory brings this channel up.',
      },
      {
        target: 'lm-memories-view .rail',
        frame: true,
        title: 'Pages',
        text: 'More memories, a page at a time.',
      },
      {
        target: 'lm-memories-view lm-record-section',
        frame: true,
        title: 'Copy, Del',
        text: 'Copy a look to another memory, or empty a memory.',
      },
    ],
  },
  {
    path: 'sequences',
    title: 'Sequences',
    intro:
      'A memory can hold a sequence: steps that come on one after another, like a chase. It plays while the ' +
      'fader of its memory is up, here or on Main.',
    setup: {
      example: '2 Chases and sequences',
      // high enough for the whole table, Add step too, under the keys and the timeline
      height: 1030,
      calls: [['SetMemoryLevel', 3, 255]],
      clicks: ['lm-sequences-view button[aria-label^="Work on memory 3,"]'],
    },
    items: [
      {
        target: 'lm-sequences-view lm-memory-section lm-fader-strip lm-fader',
        title: 'Memory fader',
        text: 'How much of it plays; up from zero, its sequence starts.',
      },
      {
        target: 'lm-sequences-view [data-action="memory.1"]',
        title: 'Memory key',
        text: 'To full, or back to zero; red and yellow: a sequence. An empty one is chosen.',
      },
      {
        target: 'lm-sequences-view button.note.chooser.chosen',
        title: 'Its name',
        text: 'A press works on it below.',
      },
      {
        target: 'lm-sequences-view nav[aria-label="Memory pages"]',
        frame: true,
        title: 'Pages',
        text: 'More memories, a page at a time.',
      },
      {
        target: 'lm-sequences-view lm-record-section',
        frame: true,
        title: 'Copy, Del',
        text: 'Copy a sequence to another memory, or empty a memory.',
      },
      {
        target: 'lm-sequences-view lm-general-section',
        frame: true,
        title: 'General',
        text: 'Clear, Rate (a step a beat), and the tempo with its Tempo key.',
      },
      {
        target: 'lm-sequences-view .summary',
        title: 'What it holds',
        text: 'The steps, how they play, and the step that runs.',
      },
      {
        target: 'lm-sequences-view .tools .name',
        frame: true,
        title: 'Name',
        text: 'The name of the memory; under its key in two lines.',
      },
      {
        // nothing around it is free: the number on its corner
        target: 'lm-sequences-view [aria-label="How the sequence is played"]',
        side: 'on',
        frame: true,
        title: 'Once, Loop, Random',
        text: 'Played once, round and round, or in a new order every round.',
      },
      {
        target: 'lm-sequences-view [data-action="sequence.template"]',
        title: 'Template',
        text: 'Makes all the steps at once: a fire, a chase or a storm.',
      },
      {
        target: 'lm-sequences-view .speed',
        frame: true,
        title: 'Speed',
        text: 'All its times shorter or longer; a double click brings it back to 1×.',
      },
      {
        target: 'lm-sequences-view [aria-label="Going through the sequence"]',
        frame: true,
        title: 'Back, GO, Pause, Next',
        text: 'As on the stack. GO starts it, and is Stop while it runs; Back, Next at once; Pause holds.',
      },
      {
        target: 'lm-sequences-view [data-action="sequence.learn"]',
        title: 'Learn',
        text: 'Then GO starts the first step, and each GO times the step that stood.',
      },
      {
        target: 'lm-sequences-view lm-sequence-timeline .track',
        frame: true,
        title: 'Timeline',
        text: 'One round: each step as long as it lasts, and where the sequence is. Drag the right edge of a step for its wait.',
      },
      {
        target: `${SEQUENCE_ROW}:first-child`,
        frame: true,
        title: 'A step',
        text: 'One row: something comes up, stays, and goes down again.',
      },
      {
        target: [`${SEQUENCE_ROW}:first-child td.grip`, `${SEQUENCE_ROW}:first-child td.go`],
        frame: true,
        title: 'Drag, number, play',
        text: 'As a cue of the stack:',
        parts: [
          { title: '⠿', text: 'Drag the step to another place.' },
          { title: 'Number', text: '3.5 goes between 3 and 4.' },
          { title: '▶', text: 'Plays the sequence from this step; its memory goes up.' },
        ],
      },
      {
        target: [`${SEQUENCE_ROW}:first-child td.adds`, `${SEQUENCE_ROW}:first-child td.mutes`],
        frame: true,
        title: 'Add, Continue, Mute',
        text: 'On top of what is on; its sound plays on; its sound silent.',
      },
      {
        target: [`${SEQUENCE_ROW}:last-child td.kind`, `${SEQUENCE_ROW}:last-child td.number`],
        frame: true,
        title: 'Kind and number',
        text: 'What comes up: a channel, memory, fixture, group, effect or sound.',
      },
      {
        target: `${SEQUENCE_ROW}:last-child td.note`,
        title: 'Notes',
        text: 'The note under its fader on Main, to read.',
      },
      {
        target: `${SEQUENCE_ROW}:last-child > td:nth-child(10)`,
        title: 'Value',
        text: 'How far it comes up, 0 to 255.',
      },
      {
        target: [
          `${SEQUENCE_ROW}:last-child > td:nth-child(11)`,
          `${SEQUENCE_ROW}:last-child > td:nth-child(13)`,
        ],
        frame: true,
        title: 'Up, Wait, Down',
        text: 'Seconds to come up, to stay, and to go down.',
      },
      {
        target: `${SEQUENCE_ROW}:last-child > td:nth-child(14)`,
        frame: true,
        title: '▲ ▼ + ✕',
        text: 'Move the step up or down, put one after it, or take it out.',
      },
      {
        target: `${SEQUENCE_ROW}:last-child td.skips`,
        title: 'Disabled',
        text: 'The sequence skips the step.',
      },
      {
        target: 'lm-sequences-view [data-action="sequence.add"]',
        title: '+ Add step',
        text: 'One more step at the end, like the last, on the next channel.',
      },
    ],
  },
  {
    path: 'stack',
    title: 'Stack',
    intro:
      'The show, cue by cue: GO plays the next one. A cue brings a channel, a memory, a light, an effect or a ' +
      'sound up, and takes the cue before it down.',
    // high enough for + Add cue under the fourteen cues
    setup: { example: '8 A theatre show', calls: [['SetStackLive', true]], height: 1000 },
    items: [
      {
        target: 'lm-stack-view [data-action="stack.live"]',
        title: 'Stack',
        text: 'Takes the show live: every fader to zero, and the first cue starts.',
      },
      {
        // nothing around them is free: the number on their corner
        target: 'lm-stack-view [aria-label="Going through the stack"]',
        side: 'on',
        frame: true,
        title: 'Back, GO, Pause, Next',
        text: 'GO plays the next cue; Back the one before; Pause holds; Next skips one.',
      },
      {
        // the last row of the table of cues
        target: 'lm-stack-view [data-action="stack.add"]',
        title: '+ Add cue',
        text: 'One more cue at the end, like the last.',
      },
      {
        target: 'lm-stack-view [data-action="stack.learn"]',
        side: 'below',
        distance: 20,
        title: 'Learn',
        text: 'With the music: each GO stores the moment of the sound in its cue.',
      },
      {
        // under its key, beside Learn's: above it, the arrow would cross the stack's sentence
        target: 'lm-stack-view [data-action="stack.update"]',
        side: 'below',
        distance: 20,
        title: 'Update',
        text: 'Live: the channel faders go into the memory of the cue that is on.',
      },
      {
        target: 'lm-stack-view [data-action="stack.goto"]',
        title: 'Go to cue…',
        text: 'A cue by its number, from the keyboard.',
      },
      {
        target: 'lm-stack-view lm-stack-cards',
        frame: true,
        title: 'Where it stands',
        text: 'The cue before, the one that is on, and the one GO brings.',
      },
      {
        target: 'lm-stack-view a.sheet',
        title: 'Cue sheet',
        text: 'The stack on paper, to print.',
      },
      {
        target: 'lm-stack-view lm-master-section',
        frame: true,
        title: 'Master',
        text: 'Blackout, and the level of every light.',
      },
      {
        target: 'lm-stack-view lm-sound-master',
        frame: true,
        title: 'Sound',
        text: 'MUTE, LISTEN, and the volume of all sounds.',
      },
      {
        target: `${CUE_ROW} td.grip`,
        title: 'Drag',
        text: 'Moves a cue to another place.',
      },
      {
        target: `${CUE_ROW} td.cue`,
        title: 'Cue number',
        text: 'Its number: 3.5 goes between 3 and 4.',
      },
      {
        target: `${CUE_ROW} > td:nth-child(3)`,
        title: 'Go to',
        text: 'Straight to this cue.',
      },
      {
        target: `${CUE_ROW} td.withs`,
        title: 'With',
        text: 'Goes with the cue before, on the same GO.',
      },
      {
        target: [`${CUE_ROW} td.adds`, `${CUE_ROW} td.mutes`],
        frame: true,
        title: 'Add, Continue, Mute',
        text: 'On top of what is on; its sound plays on; its sound silent.',
      },
      {
        target: [`${CUE_ROW} td.kind`, `${CUE_ROW} td.number`],
        frame: true,
        title: 'Kind and number',
        text: 'What the cue brings up.',
      },
      {
        target: `${CUE_ROW} td.note`,
        title: 'Notes',
        text: 'What the cue is called on, a text of its own, also while live; empty, the note of what it plays.',
      },
      {
        target: [`${CUE_ROW} > td:nth-child(10)`, `${CUE_ROW} > td:nth-child(13)`],
        frame: true,
        title: 'Value and times',
        text: 'How far up; seconds up, wait (0: it waits for GO) and down.',
      },
      {
        target: `${CUE_ROW} td.move`,
        title: 'Pan/tilt',
        text: 'Seconds for the heads to glide where the cue points them; empty, they jump.',
      },
      {
        target: `${CUE_ROW} td.moment`,
        title: 'At',
        text: 'A moment of a sound: the cue comes then, by itself.',
      },
      {
        target: `${CUE_ROW} > td.row-keys:not(.go)`,
        frame: true,
        title: '▲ ▼ + ✕',
        text: 'Move it, put a cue after it, or take it out.',
      },
      {
        target: `${CUE_ROW} td.skips`,
        title: 'Disabled',
        text: 'The stack passes over it.',
      },
    ],
  },
  {
    path: 'patch',
    title: 'Patch',
    intro:
      'The lights of the rig on their channels: each light a block in its color over the channels it covers, and ' +
      'no light ever covers another. The Stage view then puts them on the plan.',
    setup: {
      example: '3 Patch and stage',
      clicks: ['lm-patch-map .light[data-light="3"]'],
    },
    items: [
      {
        target: 'lm-patch-view [data-action="master.clear"]',
        side: 'left',
        distance: 34,
        title: 'Clear',
        text: 'Every channel fader and memory fader to zero, as on Main.',
      },
      {
        target: 'lm-patch-library .look',
        title: 'Look for newer lists',
        text: 'Asks the internet for newer lists of lights; Lunet keeps them. Built-in lists, beside it while they are in use, goes back.',
      },
      {
        target: 'lm-patch-library .find input',
        title: 'Find a light',
        text: 'Its maker, model or mode, in both lists built into Lunet.',
      },
      {
        target: 'lm-patch-library .list',
        frame: true,
        title: 'Lights',
        text: "Generic ones, the project's, and every maker's: drag one onto an address.",
      },
      {
        target: 'lm-patch-library .pick',
        frame: true,
        title: 'Add',
        text: 'Its mode; Add puts it on the first free channels.',
      },
      {
        target: 'lm-patch-view .universes',
        frame: true,
        title: 'Universes',
        text: 'Each universe of the project; half lit when it has lights.',
      },
      {
        target: 'lm-patch-map .map',
        frame: true,
        title: 'Map',
        text: '512 channels, 32 to a row. A light never covers another, nor runs past 512.',
      },
      {
        target: 'lm-patch-map .light.chosen',
        title: 'A light',
        text: 'A click chooses it, a drag moves it; red where lights share channels.',
      },
      {
        target: 'lm-patch-light .fields',
        frame: true,
        title: 'The light chosen',
        text: 'Its name, mode, address, color, gel and limit (a head: its limits and home); Copy after it, Take out.',
      },
      {
        target: 'lm-patch-light .placed',
        side: 'below',
        distance: 30,
        title: 'On the plan',
        text: 'How often it stands on the plan; a press shows it there, chosen.',
      },
      {
        target: 'lm-patch-faders .ways',
        frame: true,
        title: 'How the faders show',
        text: "Only the chosen light's; each light's colors on one fader, with a color picker; keys numbered in their light. The device keeps them.",
      },
      {
        target: 'lm-patch-faders .strip',
        frame: true,
        title: 'Faders',
        text: 'The channel faders of Main, under the colors of their lights; a mark says what each does (a circle of its color, a square with a picture), and a press on it gives its choices.',
      },
    ],
  },
  {
    path: 'stage',
    title: 'Stage',
    intro:
      'The stage seen from above, or in 3D, every light in the color it gives now at each of its places, with the ' +
      'stack beside it. A light chosen on the plan shows its faders at the right.',
    setup: {
      example: '3 Patch and stage',
      calls: [['SetStackLive', true]],
      // the plan from above, also when the picture of 3D was made just before
      clicks: ['lm-stage-view [data-action="stage.2d"]'],
      presses: ['lm-stage-view .plan .light[data-light="9"]'],
    },
    items: [
      {
        target: 'lm-stage-view lm-stack-keys',
        frame: true,
        title: 'Stack',
        text: 'The keys of the stack, as on the Stack view.',
      },
      {
        target: 'lm-stage-view lm-stack-cards',
        frame: true,
        title: 'Where it stands',
        text: 'The cue before, the one that is on, and the next.',
      },
      {
        target: 'lm-stage-view lm-master-section',
        frame: true,
        title: 'Master',
        text: 'Blackout, and the level of every light.',
      },
      {
        target: 'lm-stage-view lm-sound-master',
        frame: true,
        title: 'Sound',
        text: 'MUTE, LISTEN, and the volume of all sounds.',
      },
      {
        target: 'lm-stage-view table.steps',
        frame: true,
        title: 'Cues',
        text: 'The cues of the stack and their times.',
      },
      {
        target: 'lm-stage-view div.plan',
        frame: true,
        title: 'Plan',
        text: 'The lights in their colors now; a double click: up or down. A frame or Ctrl and a click chooses several.',
      },
      {
        target: 'lm-stage-view .plan .light.selected .fixture',
        title: 'A light',
        text: 'A click shows its faders at the right. A light at several places is one light: all do the same.',
      },
      {
        target: 'lm-stage-view .dimensions',
        frame: true,
        title: '2D, 3D',
        text: 'The plan from above, or the stage in 3D: the lights at their heights, the trusses, the beams in the air; a drag turns it.',
      },
      {
        target: 'lm-stage-view [data-action="master.clear"]',
        title: 'Clear',
        text: 'Every light of the plan to zero.',
      },
      {
        target: 'lm-stage-view [data-action="stage.edit"]',
        side: 'below',
        distance: 31,
        title: 'Edit',
        text: 'Brings the lights of the patch onto the plan, sizes the stage, puts a picture under it; the trusses and each light in 3D.',
      },
      {
        target: [
          'lm-stage-view [data-action="stage.stack"]',
          'lm-stage-view [data-action="stage.panel"]',
        ],
        frame: true,
        title: 'Left panel, Right panel',
        text: "Shows or hides the stack, and the light's faders.",
      },
      {
        target: 'lm-stage-view lm-fixture-panel',
        frame: true,
        title: 'The light',
        text: 'As on Fixtures: its color, where it points, a fader for each channel.',
      },
    ],
  },
  {
    path: 'stage',
    variant: { id: '3d', title: '3D' },
    title: 'Stage',
    intro:
      'The same stage in 3D: the trusses, every light at its height and hung as it is, its beam in the air in the ' +
      'color it gives now. A drag turns the stage, the wheel brings it near.',
    setup: {
      example: '3 Patch and stage',
      calls: [['SetStackLive', true]],
      // a light chosen on the plan (its name stands over it in 3D, its faders at the right), then 3D
      clicks: ['lm-stage-view [data-action="stage.2d"]'],
      presses: ['lm-stage-view .plan .light[data-light="2"]'],
      then: ['lm-stage-view [data-action="stage.3d"]'],
    },
    items: [
      {
        target: 'lm-stage-view lm-stage-3d canvas.gl',
        side: 'on',
        frame: true,
        title: 'The stage in 3D',
        text: 'A drag turns it, Shift and a drag moves it, the wheel zooms; a click chooses a light, a double click: up or down.',
      },
      {
        target: [
          'lm-stage-view lm-stage-3d .tools button:nth-child(1)',
          'lm-stage-view lm-stage-3d .tools button:nth-child(4)',
        ],
        side: 'below',
        distance: 28,
        frame: true,
        title: '3/4, Front, Top, Side',
        text: 'Views ready to go: from the front a little from above, from the audience, from above, from the side.',
      },
      {
        target: [
          'lm-stage-view lm-stage-3d .tools button[aria-label="Zoom in"]',
          'lm-stage-view lm-stage-3d .tools button[aria-label="Zoom out"]',
        ],
        side: 'below',
        distance: 28,
        frame: true,
        title: '+ −',
        text: 'Nearer and farther, as the wheel.',
      },
      {
        target: 'lm-stage-view lm-stage-3d .tools button:nth-child(7)',
        side: 'below',
        distance: 28,
        title: 'Beams',
        text: 'The beams in the air, as haze shows them; the light on the floor and the wall stays.',
      },
      {
        target: 'lm-stage-view lm-stage-3d .room button',
        side: 'below',
        distance: 28,
        title: 'Ambient',
        text: 'A soft light over the stage and the room, to see the rig in the dark; this device keeps it.',
      },
      {
        target: 'lm-stage-view .dimensions',
        frame: true,
        title: '2D, 3D',
        text: 'Back to the plan from above; the stage stays as it was turned.',
      },
      {
        target: 'lm-stage-view [data-action="stage.edit"]',
        side: 'below',
        distance: 31,
        title: 'Edit',
        text: 'In 3D: the trusses, and each light: its height, how it hangs, where it points; handles as in a 3D program.',
      },
      {
        target: [
          'lm-stage-view [data-action="stage.stack"]',
          'lm-stage-view [data-action="stage.panel"]',
        ],
        frame: true,
        title: 'Left panel, Right panel',
        text: "Shows or hides the stack, and the light's faders: the more room for the stage.",
      },
      {
        target: 'lm-stage-view lm-stack-keys',
        frame: true,
        title: 'Stack',
        text: 'The show goes on as on the plan: GO, and the stage shows each cue.',
      },
    ],
  },
  {
    path: 'fixtures',
    title: 'Fixtures',
    intro:
      'A fader for each light of the stage plan and for each group of lights, with its color, and where a moving ' +
      'head points.',
    setup: {
      example: '3 Patch and stage',
      calls: [['SetStackLive', true]],
      clicks: ['lm-fixtures-view lm-fixture-strip button.swatch'],
    },
    items: [
      {
        target: 'lm-fixtures-view lm-fixture-strip button.swatch',
        title: 'Color',
        text: 'The color it gives now; a press shows the light at the right.',
      },
      {
        target: 'lm-fixtures-view lm-fixture-strip lm-fader',
        title: 'Fader',
        text: 'Its intensity: the dimmer, or its colors together.',
      },
      {
        target: 'lm-fixtures-view lm-fixture-strip button.key',
        title: 'Key',
        text: 'Its address; to full, or back to zero.',
      },
      {
        target: [
          'lm-fixtures-view [aria-label="Note for Head left"]',
          'lm-fixtures-view [aria-label="Note for Head left, second line"]',
        ],
        title: 'Name',
        text: 'Its name from the plan, or two lines of your own.',
      },
      {
        target: 'lm-fixtures-view lm-fixture-strip.group',
        frame: true,
        title: 'Group',
        text: 'One fader for all its lights: G1, G2 and so on.',
      },
      {
        target: 'lm-fixtures-view [data-action="master.clear"]',
        side: 'left',
        distance: 34,
        title: 'Clear',
        text: 'Every channel fader and memory fader to zero, as on Main.',
      },
      {
        target: 'lm-fixtures-view [data-action="fixtures.group"]',
        title: 'New group',
        text: 'A group of the light chosen and those ticked with it.',
      },
      {
        target: 'lm-fixtures-view lm-fixture-panel',
        frame: true,
        title: 'The light',
        text: 'Its color, where it points, its wheels, a fader for each channel.',
      },
    ],
  },
  {
    path: 'effects',
    title: 'Effects',
    intro:
      'Effects play patterns on the lights by themselves: chases, rainbows, movements. Each has a fader, and the ' +
      'editor under the faders makes it.',
    // Circle on a circle: heads, so that the map of where they point shows
    setup: { example: '5 Effects', clicks: ['lm-effects-view button.chooser[aria-label^="Edit Effect 13,"]'] },
    items: [
      {
        target: 'lm-effect-section lm-fader-strip lm-fader',
        title: 'Effect fader',
        text: 'How much of it plays; up from zero, it starts.',
      },
      {
        target: 'lm-effects-view [data-action="effect.1"]',
        title: 'Effect key',
        text: 'To full, or back to zero.',
      },
      {
        target: 'lm-effects-view button.note.chooser.chosen',
        title: 'Its name',
        text: 'A press opens it in the editor below.',
      },
      {
        target: 'lm-effects-view nav[aria-label="Effect pages"]',
        frame: true,
        title: 'Pages',
        text: 'More effects, a page at a time.',
      },
      {
        target: 'lm-effects-view lm-record-section',
        frame: true,
        title: 'Copy, Del',
        text: 'Copy an effect to another number, or empty one.',
      },
      {
        target: 'lm-effects-view lm-general-section',
        frame: true,
        title: 'General',
        text: 'Clear, Rate, and the tempo with its Tempo key.',
      },
      {
        target: 'lm-effects-view lm-pulse-section',
        frame: true,
        title: 'Pulse',
        text: 'Flashes when the music rises above the level of its fader.',
      },
      {
        target: 'lm-effects-view [aria-label="The effect"]',
        frame: true,
        title: 'The effect',
        text: 'Its name, speed, fade in and out, and how often it runs.',
      },
      {
        target: 'lm-effects-view lm-effect-layers',
        frame: true,
        title: 'Layers',
        text: 'Layer 1 is its own; + Layer adds one. The eye disables one, ▲ ▼ move it, ✕ takes it out.',
      },
      {
        target: 'lm-effects-view lm-effect-plan canvas.plan',
        side: 'on',
        frame: true,
        title: 'Preview',
        text: 'The whole effect on the stage plan as it plays, or one layer alone.',
      },
      {
        target: ['lm-effects-view lm-effect-plan .map-box', 'lm-effects-view [aria-label="Pan and tilt written"]'],
        frame: true,
        title: 'Pan and tilt',
        text: 'Where the heads point. A press there, or Pan and Tilt, moves the center: from the edge (0–100 %) or from the middle (±50 %).',
      },
      {
        target: 'lm-effects-view lm-effect-live',
        frame: true,
        title: 'Live',
        text: 'Speed, size and spread while it plays; Keep stores them, ↺ goes back.',
      },
      {
        target: 'lm-effects-view lm-effect-layer-fields [role="tablist"]',
        frame: true,
        title: 'Shape, Timing',
        text: 'The layer in two tabs: what it is, and how it runs (speed, direction, spread, order, mixing, start, sound).',
      },
      {
        target: ['lm-effects-view #effect-kind', 'lm-effects-view #effect-shape'],
        frame: true,
        title: 'Kind and shape',
        text: 'Movement, intensity, color or a pattern, and its shape.',
      },
      {
        target: 'lm-effects-view div.lights',
        frame: true,
        title: 'Lights',
        text: 'The lights it plays on: chosen ones, or a group.',
      },
      {
        target: ['lm-effects-view #effect-size', 'lm-effects-view #effect-rotation'],
        frame: true,
        title: 'Size',
        text: 'How big, how wide and high; the knob turns it.',
      },
    ],
  },
  {
    path: 'sounds',
    title: 'Sounds',
    intro:
      'Sounds play from the desk through the PC: each has a fader, a key, and settings of its own.',
    setup: { example: '6 Sounds and cues' },
    items: [
      {
        target: 'lm-sound-section lm-fader-strip lm-fader',
        title: 'Sound fader',
        text: 'Up from zero, it plays; how loud.',
      },
      {
        target: 'lm-sounds-view [data-action="sound.1"]',
        title: 'Sound key',
        text: 'Plays it at full, or stops it.',
      },
      {
        target: 'lm-sounds-view button.note.chooser.chosen',
        title: 'Its name',
        text: 'A press opens it below.',
      },
      {
        target: 'lm-sounds-view nav[aria-label="Sound pages"]',
        frame: true,
        title: 'Pages',
        text: 'More sounds, a page at a time.',
      },
      {
        // the two keys, so that the number stands in the empty part of their column under them
        target: [
          'lm-sounds-view [data-action="record.copy"]',
          'lm-sounds-view [data-action="record.delete"]',
        ],
        frame: true,
        title: 'Copy, Del',
        text: 'Copy a sound to another number, or empty one.',
      },
      {
        target: 'lm-sounds-view lm-sound-master',
        frame: true,
        title: 'Sound',
        text: 'MUTE silences all, LISTEN plays them on headphones too; the volume of all, its meter and CLIP.',
      },
      {
        target: 'lm-sounds-view [aria-label="Playing sound 1"]',
        frame: true,
        title: 'Play, Stop',
        text: 'Plays or pauses this sound, or stops it.',
      },
      {
        target: 'lm-sounds-view lm-sound-wave',
        frame: true,
        title: 'Wave',
        text: 'Where it plays; a double click plays it from there.',
      },
      {
        target: ['lm-sound-editor lm-fader', 'lm-sounds-view #sound-level', 'lm-sound-editor button.match'],
        frame: true,
        title: 'Level',
        text: 'How loud it is, in dB, up to +10; Match makes it as loud as the others.',
      },
      {
        target: ['lm-sounds-view #sound-name', 'lm-sound-editor .pair button.text'],
        frame: true,
        title: 'Name and file',
        text: "Its name; Another file… gives it another, and that file's name.",
      },
      {
        target: [
          'lm-sounds-view [aria-label="Where it starts in its file, seconds"]',
          'lm-sounds-view [aria-label="Where it ends in its file, seconds; empty for the end of the file"]',
        ],
        frame: true,
        title: 'Plays',
        text: 'The part of its file it plays, in seconds.',
      },
      {
        target: 'lm-sounds-view #sound-loop',
        title: 'Loop',
        text: 'Plays again and again.',
      },
      {
        target: ['lm-sounds-view #sound-fade-in', 'lm-sounds-view #sound-fade-out'],
        frame: true,
        title: 'Fade',
        text: 'Seconds to come in, and to go out.',
      },
      {
        target: ['lm-sounds-view [aria-label^="Pan"]', 'lm-sounds-view #sound-pitch'],
        frame: true,
        title: 'Pan, Speed, Pitch',
        text: 'Left or right, faster or slower, higher or lower.',
      },
      {
        target: ['lm-sounds-view [aria-label="Echo, per cent"]', 'lm-sounds-view #sound-room'],
        frame: true,
        title: 'Echo, Reverb',
        text: 'An echo, and the room it sounds in.',
      },
    ],
  },
  {
    path: 'notes',
    title: 'Notes',
    intro: 'The notes of the project: what it is and how to run it. They are saved with it.',
    setup: { example: '9 A concert', clicks: ['lm-notes-view [data-action="notes.edit"]'] },
    items: [
      {
        target: 'lm-notes-view [data-action="notes.edit"]',
        title: 'Edit',
        text: 'Lets you write; off, the notes are only read.',
      },
      {
        target: ['lm-notes-view [aria-label="Bold"]', 'lm-notes-view [aria-label="Underline"]'],
        frame: true,
        title: 'B, U',
        text: 'Bold and underlined text.',
      },
      {
        // in the empty strip at the top of the text, under the tools
        target: 'lm-notes-view [aria-label="Size of the text"]',
        side: 'below',
        distance: 19,
        shift: 22,
        title: 'Size',
        text: 'Normal text, or a heading.',
      },
      {
        target: [
          'lm-notes-view [aria-label="Bulleted list"]',
          'lm-notes-view [aria-label="1. List (numbered)"]',
        ],
        side: 'below',
        distance: 19,
        frame: true,
        title: 'Lists',
        text: 'A list with points, or with numbers.',
      },
      {
        target: 'lm-notes-view [aria-label="Color of the text"]',
        frame: true,
        title: 'Color',
        text: 'The color of the text; A is the usual one.',
      },
      {
        target: 'lm-notes-view div.text',
        frame: true,
        title: 'The notes',
        text: 'What you write, saved with the project.',
      },
    ],
  },
  ...SETTINGS_GUIDES,
];

/** The guide of the top bar, which every view has: a tab of the window of each guide. */
export const TOP_BAR_GUIDE: Guide = {
  path: 'top-bar',
  title: 'Top bar',
  intro: 'On every view: the outputs, LAN, Undo and Redo, the links to the views, and the project.',
  setup: { example: '1 Looks and cues', open: '', calls: [['SetStackLive', true]] },
  crop: { x: 0, y: 0, width: 1600, height: 66 },
  items: [
    {
      target: ['lm-top-bar h1', 'lm-top-bar .version'],
      title: 'Lunet',
      text: 'The desk, and its version.',
    },
    {
      target: 'lm-top-bar lm-outputs-status',
      title: 'Outputs',
      text: 'How many outputs play; Settings, Outputs sets them up.',
    },
    {
      target: 'lm-top-bar [data-action="lan"]',
      title: 'LAN',
      text: 'Lets phones and tablets in the network use the desk, with its password.',
    },
    {
      target: [
        'lm-top-bar [data-action="project.undo"]',
        'lm-top-bar [data-action="project.redo"]',
      ],
      frame: true,
      title: 'Undo, Redo',
      text: 'Takes the last change back, or makes it again.',
    },
    {
      target: 'lm-top-bar nav[aria-label="Views"]',
      frame: true,
      title: 'Views',
      text: 'The views of the desk; LIVE marks the stack while it plays.',
    },
    {
      target: 'lm-top-bar .project .name',
      title: 'Project',
      text: 'Its name, and whether it has changes not saved.',
    },
    {
      target: 'lm-top-bar [data-action="project.new"]',
      title: 'New',
      text: 'An empty project.',
    },
    {
      target: 'lm-top-bar [data-action="project.save"]',
      title: 'Save',
      text: 'Saves the project in its file.',
    },
    {
      target: 'lm-top-bar [data-action="project.load"]',
      title: 'Load',
      text: 'Opens a project: recent ones, the Lunet folder, the examples, a file.',
    },
    {
      target: 'lm-top-bar [data-action="project.import"]',
      title: 'Import',
      text: 'Brings in a project, the show of another desk, or settings.',
    },
    {
      target: 'lm-top-bar [data-action="project.export"]',
      title: 'Export',
      text: 'Takes the project and the settings out, in one ZIP file.',
    },
  ],
};

/** Every guide, the top bar's too: what the script makes pictures of. */
export const ALL_GUIDES: readonly Guide[] = [...GUIDES, TOP_BAR_GUIDE];

/**
 * The guide of a view, by its path; of a tab of Settings, by its name in the address too ("lan"). Undefined for a
 * view without one.
 */
export function guideOf(path: string, tab?: string, variant?: string): Guide | undefined {
  return GUIDES.find((guide) => guide.path === path && guide.tab?.id === tab && guide.variant?.id === variant);
}

/** What a guide is called on its tab of the window: "Sequences", "Settings: LAN". */
export function guideTitle(guide: Guide): string {
  if (guide.variant) return `${guide.title} in ${guide.variant.title}`;
  return guide.tab ? `${guide.title}: ${guide.tab.title}` : guide.title;
}

/** What the ? key that opens a guide says of it: "Guide to the Sequences view", "Guide to the LAN tab of Settings". */
export function guideLabel(guide: Guide): string {
  if (guide.variant) return `Guide to the ${guide.title} view in ${guide.variant.title}`;
  return guide.tab
    ? `Guide to the ${guide.tab.title} tab of ${guide.title}`
    : `Guide to the ${guide.title} view`;
}

/** The name of a guide, as its picture has it and the script that makes it: "main", "sequences", "settings-lan". */
export function guideName(guide: Guide): string {
  return (guide.path || 'main') + (guide.tab ? `-${guide.tab.id}` : '') + (guide.variant ? `-${guide.variant.id}` : '');
}

/** Where the picture of a guide is, among the files of the page. */
export function guidePicture(guide: Guide): string {
  return `guide/${guideName(guide)}.webp`;
}

/** The address its picture is made at: the setup's, or the view's (with its tab: "settings#lan"). */
export function guideAddress(guide: Guide): string {
  return guide.setup.open ?? (guide.tab ? `${guide.path}#${guide.tab.id}` : guide.path);
}

/** How high the window of a guide's picture is: 900 pixels, unless its setup asks for more. */
export function guideWindowHeight(guide: Guide): number {
  return guide.setup.height ?? GUIDE_PAGE.height;
}

/** How large the picture of a guide is: its part of the page (the whole page without a crop) and the margin. */
export function guidePictureSize(guide: Guide): { width: number; height: number } {
  const margin = GUIDE_PAGE.margin;
  return {
    width: (guide.crop?.width ?? GUIDE_PAGE.width) + 2 * margin,
    height: (guide.crop?.height ?? guideWindowHeight(guide)) + 2 * margin,
  };
}
