// axe on every view of the page, in a real browser, on the TEST desk only (port 5081, skill test-desk): what the page's
// own test (frontend/src/app/accessibility.spec.ts) cannot judge without layout, the colors and whether a key's name
// holds what it prints, and the rest of axe with it. frontend/CLAUDE.md asks for no AXE violation at all.
//
//   node .claude/scripts/axe-views.mjs                      the views at 1366, 1600, 1920 and on a phone
//   SIZES=1366,phone VIEWS=/,/stack node ...                some of them
//   EXAMPLE="5 Effects" node ...                            another example on the desk first (else "9 A concert")
//
// "/console#edit" is the Console view laid out (Edit lit, two controls chosen with Ctrl and a click): it is among the
// views at first.
//
// In Git Bash put MSYS_NO_PATHCONV=1 before VIEWS: it turns "/patch" into a path of Windows otherwise.
//
// It prints each rule that fails with where and a few of its places, writes them all to <scratch>/axe-views.json,
// and ends with exit code 1 while anything fails. The page must be built into the test desk's page folder first.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { desk, openBrowser, openHub, scratch, sleep } from './cdp.mjs';

const axe = readFileSync(new URL('../../frontend/node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const hub = await openHub();
await hub.ask('LoadExample', process.env.EXAMPLE ?? '9 A concert');
await hub.stop();

const all = [
  { name: '1366', width: 1366, height: 768 },
  { name: '1600', width: 1600, height: 900 },
  { name: '1920', width: 1920, height: 1080 },
  { name: 'phone', width: 390, height: 844, phone: true },
];
const sizes = all.filter((size) => (process.env.SIZES ?? '1366,1600,1920,phone').split(',').includes(size.name));
const views = (
  process.env.VIEWS ??
  '/,/console,/console#edit,/memories,/sequences,/stack,/cue-sheet,/patch,/stage,/fixtures,/effects,/sounds,/notes,/settings'
).split(',');

const failed = {};
for (const size of sizes) {
  const browser = await openBrowser(`axe-${size.name}`, size.width, size.height, 9660 + all.indexOf(size) * 3);
  try {
    if (size.phone) {
      await browser.send('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: 2, mobile: true });
      await browser.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    }
    await browser.send('Page.navigate', { url: `${desk}/` });
    await sleep(3500);
    // the first start's window, on a browser profile of its own: Later
    await browser.run(`[...document.querySelectorAll('lm-welcome-dialog button')].find(b => b.textContent.trim().toLowerCase() === 'later')?.click()`);
    await sleep(300);
    await browser.run(axe);
    for (const view of views) {
      const [path, state] = view.split('#');
      await browser.run(`(() => { const link = [...document.querySelectorAll('a[href]')].find(a => a.getAttribute('href') === ${JSON.stringify(path)});
        if (link) link.click(); else { history.pushState(null, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate')); } })()`);
      await sleep(1500);
      if (state === 'edit') {
        // Edit lit, a control chosen by a click and one more by Ctrl and a click
        await browser.run(`document.querySelector('button[aria-label="Edit the console"]')?.click()`);
        await sleep(500);
        for (const [index, ctrl] of [[0, false], [1, true]]) {
          const at = await browser.middle('lm-console-view .place', index);
          if (at) await browser.click(at.x, at.y, { ctrl });
          await sleep(300);
        }
      }
      const rules = await browser.run(`axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact,
        nodes: v.nodes.map(n => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\\n').slice(1, 2).join('').trim().slice(0, 160)) })))`);
      if (state === 'edit') await browser.run(`document.querySelector('button[aria-label="Edit the console"]')?.click()`);
      for (const rule of rules ?? []) {
        failed[rule.id] ??= { impact: rule.impact, where: {}, places: [] };
        failed[rule.id].where[`${size.name} ${view}`] = rule.nodes.length;
        failed[rule.id].places.push(...rule.nodes.map((node) => `${size.name} ${view}: ${node}`));
      }
    }
  } finally {
    browser.close();
    await sleep(800);
  }
}

const file = join(scratch, 'axe-views.json');
writeFileSync(file, JSON.stringify(failed, null, 1));
const ids = Object.keys(failed);
for (const id of ids) {
  const rule = failed[id];
  console.log(`${id} (${rule.impact}): ${rule.places.length} at ${JSON.stringify(rule.where)}`);
  for (const place of rule.places.slice(0, 5)) console.log(`   ${place}`);
}
console.log(ids.length === 0 ? 'axe finds nothing on the views.' : `axe finds ${ids.length} kinds of problem; all of them in ${file}`);
process.exitCode = ids.length === 0 ? 0 : 1;
