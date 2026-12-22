// Makes the pictures of the guides (src/app/guide/guides.ts): for each view, a desk with the guide's example
// is opened in a browser without a window, the view gets the clicks of its setup, and the numbers and arrows of
// the guide are drawn where its targets are on the page; the picture goes to public/guide/<view>.webp (for a tab
// of Settings, <settings-tab>.webp: settings-lan.webp).
//
// It needs a desk of its own to work with, never the one a show runs on: it loads examples into it. Start a
// test copy of the desk program on another port first (see DEV.md, "Guides"), then, in frontend/:
//   node scripts/guide-pictures.mjs [--desk http://localhost:5081] [--browser <path of Edge or Chrome>] [view ...]
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALL_GUIDES,
  GUIDE_PAGE,
  guideAddress,
  guideName,
  guidePictureSize,
  guideWindowHeight,
} from '../src/app/guide/guides.ts';

const frontend = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(frontend, 'public', 'guide');
// the window the page is shown in, and the room around it in the picture, where numbers can stand too
const { width: WIDTH, height: HEIGHT, margin: MARGIN } = GUIDE_PAGE;

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : fallback;
};
const desk = option('--desk', 'http://localhost:5081').replace(/\/$/, '');
const browserPath = option(
  '--browser',
  [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((path) => existsSync(path)),
);
// a guide is named as its picture: main, sequences, settings-lan; "settings" names every tab of Settings
const wanted = args.length
  ? ALL_GUIDES.filter((guide) => args.includes(guideName(guide)) || args.includes(guide.path))
  : ALL_GUIDES;

if (new URL(desk).port === '5080') {
  console.error(
    'Not the desk of port 5080: that is the one a show runs on, and the pictures load examples. Start a test copy on another port.',
  );
  process.exit(1);
}
if (!browserPath) {
  console.error('No Edge or Chrome found: give one with --browser <path>.');
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// the desk, for loading the examples
const signalR = createRequire(join(frontend, 'package.json'))('@microsoft/signalr');
const hub = new signalR.HubConnectionBuilder()
  .withUrl(`${desk}/hub/desk`)
  .configureLogging(signalR.LogLevel.None)
  .build();
await hub.start();

// a browser of its own, without a window
const profile = mkdtempSync(join(tmpdir(), 'lunet-guide-'));
const port = 9300 + Math.floor(Math.random() * 500);
const browser = spawn(
  browserPath,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    'about:blank',
  ],
  { stdio: 'ignore' },
);
let target;
for (let round = 0; round < 50 && !target; round++) {
  await sleep(200);
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(
      (item) => item.type === 'page',
    );
  } catch {
    // not up yet
  }
}
if (!target) throw new Error('The browser did not answer.');
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
let next = 0;
const waiting = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && waiting.has(message.id)) {
    waiting.get(message.id)(message);
    waiting.delete(message.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const id = ++next;
    waiting.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params }));
  });
const run = async (expression) =>
  (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result
    ?.result?.value;
const open = async (path) => {
  await send('Page.navigate', { url: `${desk}/${path}` });
  await sleep(2500);
};

await send('Page.enable');
await send('Runtime.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', {
  width: WIDTH,
  height: HEIGHT,
  deviceScaleFactor: 1,
  mobile: false,
});

// a device that was set up before: no window of the first start, every view in the top bar
await open('');
await run(
  `localStorage.setItem('lumenet-settings', ${JSON.stringify(JSON.stringify({ hiddenViews: [] }))}); true`,
);

// a method that answers as a stream of one item (LoadExample, Save, Load and the like, since 2026-12-22): that item
const ask = (method, ...values) =>
  new Promise((resolve, reject) => {
    let answer;
    hub.stream(method, ...values).subscribe({ next: (item) => (answer = item), complete: () => resolve(answer), error: reject });
  });

// Waits until the page's window has the size asked for, asking again meanwhile.
async function sized(width, height) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const [w, h] = await run('[innerWidth, innerHeight]');
    if (w === width && h === height) return;
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await sleep(250);
  }
  console.log(`The window did not take the size ${width} × ${height}.`);
}

mkdirSync(out, { recursive: true });
let problems = 0;
for (const guide of wanted) {
  const name = guideName(guide);
  if (await hub.invoke('GetRecovery')) await hub.invoke('StartClean');
  await hub.invoke('SetStackLive', false);
  // LAN off: while it is on, the top bar shows the addresses of this PC (the guide of LAN switches it on)
  await hub.invoke('SetLanAccess', false);
  await ask('LoadExample', guide.setup.example);
  for (const [method, ...values] of guide.setup.calls ?? []) await hub.invoke(method, ...values);
  await send('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: guideWindowHeight(guide),
    deviceScaleFactor: 1,
    mobile: false,
  });
  await open(guideAddress(guide));
  for (const click of guide.setup.clicks ?? []) {
    if (
      !(await run(
        `(() => { const e = document.querySelector(${JSON.stringify(click)}); e?.click(); return !!e; })()`,
      ))
    ) {
      console.log(`${name}: nothing to click at ${click}`);
      problems++;
    }
    await sleep(600);
  }
  // what answers the pointer rather than a click (a light of the stage plan): pressed down and let go
  for (const press of guide.setup.presses ?? []) {
    const pressed = await run(`(() => {
      const e = document.querySelector(${JSON.stringify(press)});
      if (!e) return false;
      const box = e.getBoundingClientRect();
      const at = { bubbles: true, button: 0, pointerId: 1, isPrimary: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
      e.dispatchEvent(new PointerEvent('pointerdown', at));
      e.dispatchEvent(new PointerEvent('pointerup', at));
      return true;
    })()`);
    if (!pressed) {
      console.log(`${name}: nothing to press at ${press}`);
      problems++;
    }
    await sleep(600);
  }
  // and what is clicked after them (the key 3D, once a light of the plan was chosen)
  for (const click of guide.setup.then ?? []) {
    if (
      !(await run(
        `(() => { const e = document.querySelector(${JSON.stringify(click)}); e?.click(); return !!e; })()`,
      ))
    ) {
      console.log(`${name}: nothing to click at ${click}`);
      problems++;
    }
    await sleep(1200);
  }

  // what belongs to this PC (its addresses in the network, its folders) says other words in the picture
  for (const said of guide.setup.texts ?? []) {
    const changed = await run(`(({ target, text, className }) => {
      const e = document.querySelector(target);
      if (!e) return false;
      if (e instanceof HTMLSelectElement) (e.selectedOptions[0] ?? e).textContent = text;
      else if (e instanceof HTMLInputElement && !e.value) e.placeholder = text;
      else if (e instanceof HTMLInputElement) e.value = text;
      else e.textContent = text;
      if (className !== undefined) e.className = className;
      return true;
    })(${JSON.stringify(said)})`);
    if (!changed) {
      console.log(`${name}: nothing to change at ${said.target}`);
      problems++;
    }
  }
  // and words all over the page (the lines of a list to choose from too)
  if (guide.setup.words?.length) {
    await run(`((words) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        for (const [from, to] of words) {
          if (node.textContent.includes(from)) node.textContent = node.textContent.split(from).join(to);
        }
      }
    })(${JSON.stringify(guide.setup.words)})`);
  }

  // the window at the guide's size before anything is measured: a first picture after the browser started was
  // taken at the browser's own size now and then, and came out as tiles
  await sized(WIDTH, guideWindowHeight(guide));

  // where the targets are on the page and where their numbers stand, then the page as it is (without the ?
  // key and notices)
  const { boxes, positions } = await run(
    `(${measure.toString()})(${JSON.stringify({ items: guide.items, margin: MARGIN, crop: guide.crop ?? null })})`,
  );
  boxes.forEach((box, index) => {
    if (box) return;
    console.log(`${name}: number ${index + 1} (${guide.items[index].title}) points at nothing`);
    problems++;
  });
  await sleep(300);
  const page = await send('Page.captureScreenshot', { format: 'png' });

  // the picture: the page inside a margin, the numbers and arrows drawn over both
  await send('Page.navigate', { url: 'about:blank' });
  await sleep(300);
  await send('Emulation.setDeviceMetricsOverride', {
    width: guidePictureSize(guide).width,
    height: guidePictureSize(guide).height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sized(guidePictureSize(guide).width, guidePictureSize(guide).height);
  await run(
    `(${compose.toString()})(${JSON.stringify({ png: page.result.data, items: guide.items, boxes, positions, margin: MARGIN, crop: guide.crop ?? null })})`,
  );
  await sleep(200);
  const picture = await send('Page.captureScreenshot', { format: 'webp', quality: 82 });
  writeFileSync(join(out, `${name}.webp`), Buffer.from(picture.result.data, 'base64'));
  await send('Emulation.setDeviceMetricsOverride', {
    width: WIDTH,
    height: HEIGHT,
    deviceScaleFactor: 1,
    mobile: false,
  });
  console.log(`${name}: public/guide/${name}.webp, ${guide.items.length} numbers`);
}

await hub.invoke('SetLanAccess', false);
socket.close();
// Edge starts itself anew and its other processes outlive the first one, which keep its folder: on Windows every
// process of this browser goes, found by its folder in their command lines (only this run's, never another browser)
browser.kill();
if (process.platform === 'win32') {
  try {
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe' or Name='chrome.exe'\" | " +
          `Where-Object { $_.CommandLine -like '*${profile}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`,
      ],
      { stdio: 'ignore' },
    );
  } catch {
    // what is left keeps its folder, which the loop below says
  }
}
await hub.stop();
// the browser's own folder: it may still hold a file for a moment after it was ended
for (let attempt = 1; ; attempt++) {
  await sleep(500);
  try {
    rmSync(profile, { recursive: true, force: true });
    break;
  } catch (error) {
    if (attempt === 10) {
      console.log(`The browser's folder ${profile} stays: ${error.message}`);
      break;
    }
  }
}
process.exit(problems ? 1 : 0);

/**
 * Runs in the page: hides what does not belong in the picture (the ? key, a notice), measures the box of each
 * number's target (several targets: the box around them all; null where nothing is on the page), and finds
 * where each number stands, in the page's pixels (in the margin when outside the page).
 *
 * A number with a side of its own stands there. Any other one looks for a free place around its target:
 * nearer first, on no text and no control of the page, on no other target and apart from the numbers before
 * it; of the free places, the one whose arrow is shortest and crosses the least text and controls wins. The
 * margin around the page is free; a place there counts as a little farther.
 */
function measure({ items, margin, crop }) {
  const RADIUS = 15;
  const style = document.createElement('style');
  style.textContent = 'lm-guide-key, .notice { display: none !important; }';
  document.head.append(style);

  const visible = (box) => box && box.width > 0 && box.height > 0;
  // the part of the page the picture shows; around it, the margin (also over what of the page it leaves out)
  const area = crop ?? { x: 0, y: 0, width: innerWidth, height: innerHeight };
  const shown = {
    left: area.x,
    top: area.y,
    right: area.x + area.width,
    bottom: area.y + area.height,
  };
  // a target as much of it as the picture shows (a long table ends at the bottom of the window)
  const boxes = items.map((item) => {
    const found = (Array.isArray(item.target) ? item.target : [item.target])
      .map((selector) => document.querySelector(selector)?.getBoundingClientRect())
      .filter(visible);
    if (!found.length) return null;
    const box = {
      left: Math.max(Math.min(...found.map((each) => each.left)), shown.left),
      top: Math.max(Math.min(...found.map((each) => each.top)), shown.top),
      right: Math.min(Math.max(...found.map((each) => each.right)), shown.right),
      bottom: Math.min(Math.max(...found.map((each) => each.bottom)), shown.bottom),
    };
    return box.right > box.left && box.bottom > box.top ? box : null;
  });

  // what a number must not stand on: every text and every control in sight
  const busy = [];
  const inSight = (box) =>
    box.right > 0 && box.bottom > 0 && box.left < innerWidth && box.top < innerHeight;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) if (visible(box) && inSight(box)) busy.push(box);
  }
  // the cells of a table and the lines of a list are taken too, their empty parts as well
  const controls =
    'button, input, select, textarea, a, lm-fader, canvas, svg, img, video, td, th, li, [role="slider"], [contenteditable="true"]';
  for (const element of document.querySelectorAll(controls)) {
    const box = element.getBoundingClientRect();
    if (visible(box) && inSight(box)) busy.push(box);
  }

  const near = (a, b, room) =>
    a.left - room < b.right &&
    a.right + room > b.left &&
    a.top - room < b.bottom &&
    a.bottom + room > b.top;
  const circle = (at) => ({
    left: at.x - RADIUS,
    top: at.y - RADIUS,
    right: at.x + RADIUS,
    bottom: at.y + RADIUS,
  });
  busy.splice(0, busy.length, ...busy.filter((taken) => near(taken, shown, 0)));
  const inPage = (at) =>
    at.x > shown.left && at.y > shown.top && at.x < shown.right && at.y < shown.bottom;
  const arrowEnd = (at, box) => ({
    x: Math.min(Math.max(at.x, box.left), box.right),
    y: Math.min(Math.max(at.y, box.top), box.bottom),
  });
  // does the line from a to b cross the box (Liang-Barsky)?
  const crosses = (a, b, box) => {
    let low = 0;
    let high = 1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    for (const [p, q] of [
      [-dx, a.x - box.left],
      [dx, box.right - a.x],
      [-dy, a.y - box.top],
      [dy, box.bottom - a.y],
    ]) {
      if (p === 0) {
        if (q < 0) return false;
      } else {
        const t = q / p;
        if (p < 0) low = Math.max(low, t);
        else high = Math.min(high, t);
        if (low > high) return false;
      }
    }
    return true;
  };

  const placed = [];
  const positions = items.map((item, index) => {
    const box = boxes[index];
    if (!box) return null;
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    const at = (side, distance, shift) =>
      ({
        above: { x: middle.x + shift, y: box.top - distance },
        below: { x: middle.x + shift, y: box.bottom + distance },
        left: { x: box.left - distance, y: middle.y + shift },
        right: { x: box.right + distance, y: middle.y + shift },
        on: { x: box.right, y: box.top },
      })[side];
    const clamp = (point) => ({
      x: Math.min(
        Math.max(point.x, shown.left - margin + RADIUS + 3),
        shown.right + margin - RADIUS - 3,
      ),
      y: Math.min(
        Math.max(point.y, shown.top - margin + RADIUS + 3),
        shown.bottom + margin - RADIUS - 3,
      ),
    });

    let best = null;
    if (item.side) {
      best = clamp(at(item.side, item.distance ?? 40, item.shift ?? 0));
    } else {
      let score = Infinity;
      const width = box.right - box.left;
      const height = box.bottom - box.top;
      const candidates = [];
      for (const distance of [32, 46, 62, 82, 106, 134, 166]) {
        for (const side of ['above', 'below', 'right', 'left']) {
          const along =
            side === 'above' || side === 'below'
              ? Math.min(width * 0.4, 160)
              : Math.min(height * 0.4, 160);
          for (const shift of [0, -along, along]) candidates.push(clamp(at(side, distance, shift)));
        }
      }
      // the margin: straight out of the page from the target
      candidates.push(
        clamp({ x: middle.x, y: shown.top - margin / 2 }),
        clamp({ x: middle.x, y: shown.bottom + margin / 2 }),
      );
      candidates.push(
        clamp({ x: shown.left - margin / 2, y: middle.y }),
        clamp({ x: shown.right + margin / 2, y: middle.y }),
      );
      for (const candidate of candidates) {
        const round = circle(candidate);
        if (near(round, box, 4)) continue;
        if (
          placed.some(
            (other) => Math.hypot(other.x - candidate.x, other.y - candidate.y) < 2 * RADIUS + 6,
          )
        )
          continue;
        if (boxes.some((other, at) => other && at !== index && near(round, other, 3))) continue;
        if (inPage(candidate) && busy.some((taken) => near(round, taken, 3))) continue;
        const end = arrowEnd(candidate, box);
        const length = Math.hypot(end.x - candidate.x, end.y - candidate.y);
        const crossing =
          busy.filter((taken) => !near(taken, box, -1) && crosses(candidate, end, taken)).length +
          boxes.filter((other, at) => other && at !== index && crosses(candidate, end, other))
            .length;
        const value = length + 45 * crossing + (inPage(candidate) ? 0 : 30);
        if (value < score) {
          score = value;
          best = candidate;
        }
      }
      // nowhere free: straight above it, as a number with a side of its own would stand
      best ??= clamp(at('above', 40, 0));
    }
    placed.push(best);
    return best;
  });
  return { boxes, positions };
}

/**
 * Runs in an empty page as large as the picture: the page's picture inside the margin, and over it each number
 * in a yellow circle where measure placed it, with an arrow to the nearest point of its target (and a frame
 * around the target where the item asks for one). Resolves once the picture of the page has been drawn.
 */
async function compose({ png, items, boxes, positions, margin, crop }) {
  const RADIUS = 15;
  const YELLOW = '#ffd84a';
  const DARK = '#141414';
  document.body.style.cssText = `margin: 0; background: #1b1e24; width: ${innerWidth}px; height: ${innerHeight}px; overflow: hidden;`;
  // the part of the page shown, inside the margin: a point of the page moves by (dx, dy) into the picture
  const area = crop ?? {
    x: 0,
    y: 0,
    width: innerWidth - 2 * margin,
    height: innerHeight - 2 * margin,
  };
  const dx = margin - area.x;
  const dy = margin - area.y;
  const frame = document.createElement('div');
  frame.style.cssText = `position: absolute; left: ${margin}px; top: ${margin}px; width: ${area.width}px; height: ${area.height}px; overflow: hidden; outline: 1px solid #3a3f48;`;
  const image = new Image();
  image.src = `data:image/png;base64,${png}`;
  image.style.cssText = `position: absolute; left: ${-area.x}px; top: ${-area.y}px;`;
  frame.append(image);
  document.body.append(frame);
  await image.decode();

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(innerWidth));
  svg.setAttribute('height', String(innerHeight));
  svg.style.cssText = 'position: absolute; inset: 0;';
  const add = (parent, tag, attributes, text) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    if (text !== undefined) element.textContent = text;
    parent.append(element);
    return element;
  };
  // the head of an arrow
  const marker = add(add(svg, 'defs', {}), 'marker', {
    id: 'head',
    viewBox: '0 0 10 10',
    refX: 8,
    refY: 5,
    markerWidth: 4.5,
    markerHeight: 4.5,
    orient: 'auto-start-reverse',
  });
  add(marker, 'path', { d: 'M0 0 L10 5 L0 10 z', fill: YELLOW, stroke: DARK, 'stroke-width': 1 });

  // frames and arrows first, then all the numbers over them
  const numbers = [];
  items.forEach((item, index) => {
    const page = boxes[index];
    const spot = positions[index];
    if (!page || !spot) return;
    const box = {
      left: page.left + dx,
      top: page.top + dy,
      right: page.right + dx,
      bottom: page.bottom + dy,
    };
    const at = { x: spot.x + dx, y: spot.y + dy };

    if (item.frame) {
      for (const [stroke, width] of [
        [DARK, 4],
        [YELLOW, 2],
      ]) {
        add(svg, 'rect', {
          x: box.left - 3,
          y: box.top - 3,
          width: box.right - box.left + 6,
          height: box.bottom - box.top + 6,
          rx: 5,
          fill: 'none',
          stroke,
          'stroke-width': width,
        });
      }
    }
    if (item.side !== 'on') {
      const gap = item.frame ? 4 : 2;
      const end = {
        x: Math.min(Math.max(at.x, box.left - gap), box.right + gap),
        y: Math.min(Math.max(at.y, box.top - gap), box.bottom + gap),
      };
      const length = Math.hypot(end.x - at.x, end.y - at.y);
      if (length > RADIUS + 6) {
        const start = {
          x: at.x + ((end.x - at.x) * RADIUS) / length,
          y: at.y + ((end.y - at.y) * RADIUS) / length,
        };
        add(svg, 'line', {
          x1: start.x,
          y1: start.y,
          x2: end.x,
          y2: end.y,
          stroke: DARK,
          'stroke-width': 5,
          'stroke-linecap': 'round',
        });
        add(svg, 'line', {
          x1: start.x,
          y1: start.y,
          x2: end.x,
          y2: end.y,
          stroke: YELLOW,
          'stroke-width': 2.5,
          'marker-end': 'url(#head)',
        });
      }
    }
    numbers.push({ at, number: index + 1 });
  });
  for (const { at, number } of numbers) {
    add(svg, 'circle', {
      cx: at.x,
      cy: at.y,
      r: RADIUS,
      fill: YELLOW,
      stroke: DARK,
      'stroke-width': 2,
    });
    add(
      svg,
      'text',
      {
        x: at.x,
        y: at.y + 6,
        'text-anchor': 'middle',
        'font-family': 'system-ui, sans-serif',
        'font-size': 17,
        'font-weight': 700,
        fill: DARK,
      },
      String(number),
    );
  }
  document.body.append(svg);
}
