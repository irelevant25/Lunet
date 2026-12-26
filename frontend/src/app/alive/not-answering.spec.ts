import { ComponentFixture, TestBed } from '@angular/core/testing';
import { App } from '../app';
import { DeskAlive } from '../desk/desk-alive';
import { DeskStore } from '../desk/desk-store';
import { deskPageHelpers, FakeConnection, startDeskPage } from '../testing/desk-page.testing';

describe('the desk page: a desk program that does not respond', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  let alive: DeskAlive;
  const { button, press, until } = deskPageHelpers(() => ({ connection, fixture, page, store }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
    alive = TestBed.inject(DeskAlive);
  });

  const window = () => page.querySelector('lm-not-answering .stuck');
  const text = () => window()?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  /** What a window says, line by line. */
  const lines = (selector: string) =>
    [...page.querySelectorAll(`${selector} h2, ${selector} p`)].map((line) => line.textContent?.replace(/\s+/g, ' ').trim());

  // The page asks at the moment "seconds" from now, as its timer would.
  async function askAt(seconds: number): Promise<void> {
    await alive.ask(Date.now() + seconds * 1000);
    await fixture.whenStable();
  }

  it('after three seconds without an answer the page says so, and counts down with the guard on the PC', async () => {
    connection.network.guard = { port: 5079, token: 'abc' };
    await askAt(0);   // it answers: the page learns where the guard is
    expect(window()).toBeNull();

    const key = button('Export');
    key.focus();
    connection.network.answers = false;
    await askAt(1);
    expect(window()).toBeNull();   // a second is no reason yet
    connection.network.guardState = { state: 'countdown', secondsLeft: 7 };
    await askAt(3.2);
    expect(text()).toContain('The desk program does not respond');
    expect(document.activeElement).toBe(window()); // it takes the focus: the page under it is inert
    expect(text()).toContain('It restarts by itself in 7 s.');
    expect(page.querySelector('.desk')?.hasAttribute('inert')).toBe(true);

    await press(button('Keep waiting'));
    expect(connection.network.asked).toContain('POST http://127.0.0.1:5079/guard/wait?token=abc');
    await press(button('Restart now'));
    expect(connection.network.asked).toContain('POST http://127.0.0.1:5079/guard/restart?token=abc');

    // the guard restarts it: the page waits for it to come back
    connection.network.guardState = { state: 'restarting', secondsLeft: null };
    await askAt(5);
    expect(text()).toContain('It is starting again.');
    connection.online.set(false);
    await askAt(6);
    expect(page.querySelector('.offline h2')?.textContent).toBe('The desk program is starting again');

    connection.start(); // back, and it asks the desk anew
    connection.network.answers = true;
    await askAt(7);
    expect(window()).toBeNull();
    expect(page.querySelector('.desk')?.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(key); // and gives it back
  });

  it('a desk that takes a fifth of a second or more to answer is a slow link: the top bar says so in the version\'s place, until it is quick again', async () => {
    const version = () => page.querySelector('lm-top-bar .title')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(version()).not.toContain('Slow');
    connection.network.answerMs = 230;
    await askAt(0);
    await askAt(1);
    expect(version()).not.toContain('Slow'); // two answers: one late answer is no slow link
    await askAt(2);
    expect(version()).toContain('Slow 230 ms');
    expect(page.querySelector('lm-top-bar .slow')?.getAttribute('title')).toContain('faders may lag');

    // quick again: one quick answer is not enough, two of the last three are
    connection.network.answerMs = 0;
    await askAt(3);
    expect(version()).toContain('Slow');
    await askAt(4);
    expect(version()).not.toContain('Slow');
    expect(version()).toContain('v0.1.0');
  });

  it('a connection that was away counts again only once the desk has answered: until then the page shows the desk of before', async () => {
    const off = () => page.querySelector('.desk')!.hasAttribute('inert');
    const blackOut = () =>
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', key: 'b', bubbles: true, cancelable: true }));
    expect([store.online(), off()]).toEqual([true, false]);

    connection.online.set(false);
    await fixture.whenStable();
    expect(off()).toBe(true);

    // the link is back, and the desk's answer still on its way: no key works yet (B blacks out by its shortcut)
    let answer: () => void = () => undefined;
    connection.helloWait = new Promise((resolve) => (answer = resolve));
    connection.welcome.desk.master = 100;
    connection.start();
    await fixture.whenStable();
    expect([store.online(), off()]).toEqual([false, true]);
    expect(store.master()).toBe(255); // what it was before
    blackOut();
    expect(store.blackout()).toBe(false);

    answer();
    await until(() => store.online());
    expect(off()).toBe(false);
    expect(store.master()).toBe(100);
    blackOut();
    expect(store.blackout()).toBe(true);

    // a show that continued takes the whole desk anew over the same connection: the page stays on
    connection.helloWait = new Promise(() => undefined);
    connection.takeAllAgain();
    await fixture.whenStable();
    expect(off()).toBe(false);
  });

  it('a desk program without a guard only waits, on its PC', async () => {
    connection.network.answers = false;
    await askAt(0);
    await askAt(3.5);
    expect(text()).toContain('Waiting for it to answer.');
    expect(text()).toContain('If it does not answer, restart it on the PC it runs on.');
    expect(window()?.querySelector('button')).toBeNull();

    connection.online.set(false);
    await askAt(10);
    expect(lines('.offline')).toEqual([
      'The desk program is not running',
      'Start Lunet on its PC, and this page connects by itself.',
    ]);
  });

  it('another device says that it does not reach the desk, and sends nobody to start or restart anything', async () => {
    connection.lan = { local: false, on: true, addresses: [], password: null };
    connection.start();
    await until(() => store.lan()?.local === false);
    connection.network.guard = { port: 5079, token: '' };
    await askAt(0);
    connection.network.answers = false;
    connection.network.guard = null; // a phone does not reach the guard of the PC
    await askAt(3.5);
    expect(lines('lm-not-answering .stuck')).toEqual([
      'This device does not reach the desk',
      'Waiting for the desk to answer.',
      'Its Wi-Fi may be weak, and then the desk plays on without it, or the desk program does not respond. This page goes on by itself.',
    ]);
    expect(document.activeElement).toBe(window());
    expect(window()?.querySelector('button')).toBeNull();

    // then the connection counts as lost
    const LOST = [
      'This device does not reach the desk',
      'Its Wi-Fi may be weak, and then the desk plays on without it, or the desk program stopped. This page connects by itself as soon as it can.',
    ];
    connection.online.set(false);
    await askAt(10);
    expect(window()).toBeNull();
    expect(lines('.offline')).toEqual(LOST);

    // back for a moment, and gone again before the desk could say whether this is its PC: it is still no PC
    const answers = connection.invoke.bind(connection);
    connection.invoke = (method, ...args) => {
      if (method !== 'GetLanAccess') return answers(method, ...args);
      connection.online.set(false);
      return Promise.reject(new Error('The connection was lost before the desk answered: look whether it was done.'));
    };
    connection.start();
    await fixture.whenStable();
    expect(lines('.offline')).toEqual(LOST);
  });
});
