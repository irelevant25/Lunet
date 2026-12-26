// Checks on the TEST copy of the desk (see testdesk.ps1), never on the owner's desk: a headless Edge or Chrome
// driven over the DevTools protocol, and a client of the desk's hub. Use from a script of your own in the scratch
// folder:
//
//   import { desk, openBrowser, openHub, sleep } from 'file:///<repo>/.claude/scripts/cdp.mjs';
//   (a file URL: Node refuses a plain Windows path with a drive letter as the name of a module)
//   const hub = await openHub();                    // StartClean if it asks, the stack not live
//   await hub.ask('LoadExample', '9 A concert');      // Save, Load and the like answer as a stream of one item
//   const page = await openBrowser('profile-a');    // a browser profile of its own, in the scratch folder
//   await page.send('Page.navigate', { url: `${desk}/console` });
//   await page.shot('console.png');                 // into <scratch>/shots
//   page.close(); await hub.stop();
//
// LUNET_DESK picks another test desk (never 5080 or 4200), LUNET_SCRATCH the scratch folder (else lunet-check in
// the temp folder), LUNET_BROWSER the browser.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const scratch = process.env.LUNET_SCRATCH ?? join(tmpdir(), 'lunet-check');
export const desk = process.env.LUNET_DESK ?? 'http://localhost:5081';
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (/:(5080|4200)(\/|$)/.test(desk)) throw new Error(`${desk} is the owner's desk: checks run on a test copy only`);

function browserPath() {
  const found = [
    process.env.LUNET_BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/microsoft-edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((path) => path && existsSync(path));
  if (!found) throw new Error('no Edge or Chrome found: set LUNET_BROWSER');
  return found;
}

/**
 * A headless browser with a page of the given size. `profile` names its user folder in the scratch folder, so
 * that its settings (localStorage) are its own. Returns send, run, shot, middle, click, drag and close.
 *
 * It starts without extensions: programs on a PC install theirs for every profile, a new one too, and their pages
 * and changes would get in front of the page under test, or into a picture of it.
 */
export async function openBrowser(profile, width = 1600, height = 900, port = 9431) {
  mkdirSync(join(scratch, 'shots'), { recursive: true });
  const browser = spawn(
    browserPath(),
    [
      '--headless=new',
      '--disable-gpu',
      '--disable-extensions',
      '--no-first-run',
      '--no-default-browser-check',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(scratch, 'profiles', profile)}`,
      `--window-size=${width},${height}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let target;
  for (let round = 0; round < 60 && !target; round++) {
    await sleep(200);
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((item) => item.type === 'page' && item.url === 'about:blank');
    } catch {
      /* not up yet */
    }
  }
  if (!target) throw new Error(`the browser did not open its DevTools port ${port}`);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  let next = 0;
  const waiting = new Map();
  const listeners = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && waiting.has(message.id)) {
      waiting.get(message.id)(message);
      waiting.delete(message.id);
    } else if (message.method) {
      for (const listener of listeners) listener(message);
    }
  });

  /** A command of the DevTools protocol; resolves with its whole answer. */
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++next;
      waiting.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });

  /** The value of an expression in the page (promises awaited); throws what the page threw. */
  const run = async (expression) => {
    const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (answer.result?.exceptionDetails) throw new Error(JSON.stringify(answer.result.exceptionDetails).slice(0, 400));
    return answer.result?.result?.value;
  };

  const once = (method, ms = 3000) =>
    new Promise((resolve) => {
      const listener = (message) => {
        if (message.method !== method) return;
        listeners.splice(listeners.indexOf(listener), 1);
        resolve(message.params);
      };
      listeners.push(listener);
      setTimeout(() => {
        const at = listeners.indexOf(listener);
        if (at >= 0) listeners.splice(at, 1);
        resolve(null);
      }, ms);
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });

  /** A picture of the page as it is, to <scratch>/shots/<name>. Look at it before it goes anywhere. */
  async function shot(name) {
    const { result } = await send('Page.captureScreenshot', { format: 'png' });
    const file = join(scratch, 'shots', name);
    writeFileSync(file, Buffer.from(result.data, 'base64'));
    return file;
  }

  /** The middle of an element a selector finds (scrolled into sight), in the window's pixels; null for none. */
  async function middle(selector, index = 0) {
    return run(`(() => { const all = document.querySelectorAll(${JSON.stringify(selector)}); const e = all[${index}]; if (!e) return null; e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, width: r.width, height: r.height }; })()`);
  }

  /** A click of the mouse (pointer events too); { ctrl: true } holds Ctrl, { shift: true } Shift. */
  async function click(x, y, keys = {}) {
    const modifiers = (keys.alt ? 1 : 0) | (keys.ctrl ? 2 : 0) | (keys.meta ? 4 : 0) | (keys.shift ? 8 : 0);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1, modifiers });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1, modifiers });
    await sleep(250);
  }

  /**
   * A drag and drop of the page's own (HTML drag events), from one point to another; false when the page started
   * none. A drag that the page follows by pointer events (a frame drawn on a plan) needs mouseMoved events with
   * buttons: 1 instead.
   */
  async function drag(from, to) {
    await send('Input.setInterceptDrags', { enabled: true });
    const intercepted = once('Input.dragIntercepted');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + 8, y: from.y + 8, button: 'left', buttons: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + 16, y: from.y + 16, button: 'left', buttons: 1 });
    const got = await intercepted;
    if (!got) {
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: from.x, y: from.y, button: 'left', buttons: 0, clickCount: 1 });
      await send('Input.setInterceptDrags', { enabled: false });
      return false;
    }
    const data = got.data;
    await send('Input.dispatchDragEvent', { type: 'dragEnter', x: to.x, y: to.y, data });
    await sleep(80);
    await send('Input.dispatchDragEvent', { type: 'dragOver', x: to.x, y: to.y, data });
    await sleep(120);
    await send('Input.dispatchDragEvent', { type: 'dragOver', x: to.x + 1, y: to.y, data });
    await sleep(120);
    await send('Input.dispatchDragEvent', { type: 'drop', x: to.x + 1, y: to.y, data });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', buttons: 0, clickCount: 1 });
    await send('Input.setInterceptDrags', { enabled: false });
    await sleep(400);
    return true;
  }

  // Closing ends the whole browser: the browser is asked to close itself (on Windows the process that was started hands
  // the browser to another one and ends, so killing it alone would leave the browser running), then the started one ends.
  const close = () => {
    try {
      socket.send(JSON.stringify({ id: ++next, method: 'Browser.close' }));
    } catch {
      /* closed already */
    }
    setTimeout(() => {
      socket.close();
      browser.kill();
    }, 300);
  };
  return { browser, send, run, shot, middle, click, drag, close };
}

/** A client of the test desk's hub: a show to continue is started clean, and the stack is not live. */
export async function openHub() {
  const signalR = createRequire(new URL('../../frontend/package.json', import.meta.url))('@microsoft/signalr');
  const hub = new signalR.HubConnectionBuilder().withUrl(`${desk}/hub/desk`).configureLogging(signalR.LogLevel.None).build();
  await hub.start();
  if (await hub.invoke('GetRecovery')) await hub.invoke('StartClean');
  await hub.invoke('SetStackLive', false);
  // a method that answers as a stream of one item (Save, Load, LoadExample and the like): that item
  hub.ask = (method, ...args) =>
    new Promise((resolve, reject) => {
      let answer;
      hub.stream(method, ...args).subscribe({ next: (item) => (answer = item), complete: () => resolve(answer), error: reject });
    });
  return hub;
}
