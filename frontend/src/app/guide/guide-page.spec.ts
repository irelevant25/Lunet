import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '../app';
import { Keyboard } from '../desk/keyboard';
import { DeskSettings, SETTINGS_STORAGE_KEY } from '../desk/desk-settings';
import { DeskStore } from '../desk/desk-store';
import { SETTINGS_TABS } from '../settings/settings-tabs';
import { deskPageHelpers, FakeConnection, startDeskPage } from '../testing/desk-page.testing';
import { GUIDES, TOP_BAR_GUIDE, guideLabel, guideOf } from './guides';

describe('the desk page: the guides', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show, button, press, textOf } = deskPageHelpers(() => ({
    connection,
    fixture,
    page,
    store,
  }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  const dialog = () => page.querySelector<HTMLDialogElement>('lm-guide-dialog dialog');
  const tabs = () =>
    [...page.querySelectorAll('lm-guide-dialog [role="tab"]')].map((tab) =>
      tab.textContent?.trim(),
    );
  const picture = () => dialog()?.querySelector('img')?.getAttribute('src');
  // a line for every number of the picture, in its order: its number, then its words
  const lines = () =>
    [...(dialog()?.querySelectorAll('ol > li') ?? [])].map(
      (line) =>
        `${line.querySelector('.number')?.textContent?.trim()}: ` +
        line.querySelector('.what')?.textContent?.replace(/\s+/g, ' ').trim(),
    );
  // a key of the keyboard pressed, as the browser sends it
  const key = async (code: string, key: string): Promise<void> => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true }),
    );
    await fixture.whenStable();
  };
  const pressH = () => key('KeyH', 'h');

  it('every view has a ? key in the corner that opens its guide, with a tab for the top bar', async () => {
    for (const guide of GUIDES) {
      // a guide of the view in 3D shows while the view does (the Stage), the others while it does not
      TestBed.inject(DeskSettings).setStageThreeD(guide.variant?.id === '3d');
      await show(`/${guide.path}${guide.tab ? `#${guide.tab.id}` : ''}`);
      expect(button(guideLabel(guide))).toBeTruthy();
    }
    TestBed.inject(DeskSettings).setStageThreeD(false);

    await show('/sequences');
    await press(button('Guide to the Sequences view'));
    expect(dialog()?.open).toBe(true);
    expect(tabs()).toEqual(['Sequences', 'Top bar']);
    expect(picture()).toBe('guide/sequences.webp');
    expect(textOf('lm-guide-dialog .intro')).toContain(
      'It plays while the fader of its memory is up, here or on Main.',
    );
    expect(lines().length).toBe(guideOf('sequences')?.items.length);
    expect(lines()[0]).toBe('1: Memory fader How much of it plays; up from zero, its sequence starts.');
    expect(lines()[5]).toBe('6: General Clear, Rate (a step a beat), and the tempo with its Tempo key.');
    expect(lines()).toContain(
      '24: + Add step One more step at the end, like the last, on the next channel.',
    );

    // the top bar's guide: a picture of the bar alone
    await press(page.querySelector<HTMLButtonElement>('lm-guide-dialog #guide-tab-1'));
    expect(picture()).toBe('guide/top-bar.webp');
    expect(lines().length).toBe(TOP_BAR_GUIDE.items.length);
    expect(lines()[2]).toBe(
      '3: LAN Lets phones and tablets in the network use the desk, with its password.',
    );

    await press(dialog()?.querySelector<HTMLButtonElement>('.dialog-close') ?? null);
    expect(dialog()?.open).toBe(false);

    // opened again, it shows the view's guide, not the tab chosen last
    await press(button('Guide to the Sequences view'));
    expect(picture()).toBe('guide/sequences.webp');
  }, 20000); // it walks every view: near the usual 5 s alone, past it on a busy PC

  it('H opens the guide of the view shown, and H again closes it; the other shortcuts rest meanwhile', async () => {
    await show('/memories');
    await pressH();
    expect(dialog()?.open).toBe(true);
    expect(tabs()).toEqual(['Memories', 'Top bar']);

    // B is Blackout: not while the guide is open
    const before = connection.calls.length;
    await key('KeyB', 'b');
    expect(connection.calls.length).toBe(before);

    await pressH();
    expect(dialog()?.open).toBe(false);
    await pressH();
    expect(dialog()?.open).toBe(true);
    await pressH();
    expect(dialog()?.open).toBe(false);

    // a key of a MIDI controller that has the guide does the same
    const keyboard = TestBed.inject(Keyboard);
    keyboard.midiKey('guide.open', true);
    keyboard.midiKey('guide.open', false);
    await fixture.whenStable();
    expect(dialog()?.open).toBe(true);
    keyboard.midiKey('guide.open', true);
    await fixture.whenStable();
    expect(dialog()?.open).toBe(false);
  });

  it('every tab of Settings has a guide of its own, and the guide is that of the tab shown', async () => {
    for (const tab of SETTINGS_TABS)
      expect(guideOf('settings', tab.id)?.tab?.title).toBe(tab.label);
    expect(GUIDES.filter((guide) => guide.path === 'settings').length).toBe(SETTINGS_TABS.length);

    await show('/settings');
    await pressH();
    expect(tabs()).toEqual(['Settings: General', 'Top bar']);
    expect(picture()).toBe('guide/settings-general.webp');
    // General names the tabs one by one
    const parts = [...(dialog()?.querySelectorAll('.parts li') ?? [])].map((part) =>
      part.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(parts.length).toBe(10);
    expect(parts[1]).toBe("LAN: phones and tablets in the network, and Windows' firewall.");
    await pressH();

    // another tab: its guide
    await press(page.querySelector<HTMLButtonElement>('#settings-tab-lan'));
    expect(button('Guide to the LAN tab of Settings')).toBeTruthy();
    await pressH();
    expect(tabs()).toEqual(['Settings: LAN', 'Top bar']);
    expect(picture()).toBe('guide/settings-lan.webp');
    expect(lines()[0]).toBe(
      '1: Address and password While LAN is on: what to open on a phone, and the password it asks for.',
    );
    await pressH();

    // the address of the old MIDI view opens its tab, and its guide
    await show('/midi');
    await press(button('Guide to the MIDI tab of Settings'));
    expect(picture()).toBe('guide/settings-midi.webp');
  });

  it('the Stage has a guide of its own in 3D, which the window shows while the Stage shows 3D', async () => {
    await show('/stage');
    await pressH();
    expect(tabs()).toEqual(['Stage', 'Top bar']);
    expect(picture()).toBe('guide/stage.webp');
    await pressH();

    // the key 3D: the guide of the stage in 3D, with its own picture; 2D again: the plan's
    TestBed.inject(DeskSettings).setStageThreeD(true);
    await fixture.whenStable();
    expect(button('Guide to the Stage view in 3D')).toBeTruthy();
    await pressH();
    expect(tabs()).toEqual(['Stage in 3D', 'Top bar']);
    expect(picture()).toBe('guide/stage-3d.webp');
    expect(lines()[0]).toContain('The stage in 3D');
    await pressH();
    TestBed.inject(DeskSettings).setStageThreeD(false);
    await fixture.whenStable();
    expect(button('Guide to the Stage view')).toBeTruthy();
  });

  it('Settings can hide the ? key; H opens the guide all the same', async () => {
    await show('/settings');
    const choice = page.querySelector<HTMLSelectElement>('lm-main-view-panel #guide-key');
    if (!choice) throw new Error('no choice for the ? key');
    expect(choice.title).toBe('H opens the guide of the view either way, and closes it again');
    choice.value = 'hidden';
    choice.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(page.querySelector('lm-guide-key .key')).toBeNull();
    // this device keeps it
    expect(TestBed.inject(DeskSettings).guideKey()).toBe(false);
    expect(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? '{}').guideKey).toBe(false);

    await show('/stack');
    expect(page.querySelector('lm-guide-key .key')).toBeNull();
    await pressH();
    expect(dialog()?.open).toBe(true);
    expect(tabs()).toEqual(['Stack', 'Top bar']);
    await pressH();
    expect(dialog()?.open).toBe(false);

    // without a shortcut for it, the choice says where to give it one
    const settings = TestBed.inject(DeskSettings);
    settings.setShortcuts({ ...settings.shortcuts(), 'guide.open': '' });
    await show('/settings');
    expect(page.querySelector<HTMLSelectElement>('lm-main-view-panel #guide-key')?.title).toBe(
      'The guide has no shortcut now; Keyboard can give it one (Guide to the view)',
    );
  });

  it('a page without a guide has no ? key: the cue sheet', async () => {
    await show('/cue-sheet');
    expect(page.querySelector('lm-guide-key .key')).toBeNull();
    await pressH();
    expect(dialog()?.open).toBe(false);
  });
});
