import axe from 'axe-core';
import { ComponentFixture } from '@angular/core/testing';
import { App } from './app';
import { DeskStore } from './desk/desk-store';
import { deskPageHelpers, FakeConnection, startDeskPage } from './testing/desk-page.testing';

/**
 * axe on every view (frontend/CLAUDE.md: the page must pass all AXE checks), as far as a page without layout can be
 * judged: roles, names, labels, ids, the rules of ARIA. Colors and whether a key's name holds what it prints need a
 * real browser: .claude/scripts/axe-views.mjs runs all of axe on the test desk, at the four sizes.
 */
describe('the page for everyone', () => {
  let connection: FakeConnection;
  let fixture: ComponentFixture<App>;
  let page: HTMLElement;
  let store: DeskStore;
  const { show } = deskPageHelpers(() => ({ connection, fixture, page, store }));

  beforeEach(async () => {
    ({ connection, fixture, page, store } = await startDeskPage());
  });

  const views = [
    '/',
    '/console',
    '/memories',
    '/sequences',
    '/stack',
    '/cue-sheet',
    '/patch',
    '/stage',
    '/fixtures',
    '/effects',
    '/sounds',
    '/notes',
    '/settings',
  ];
  for (const view of views) {
    it(`axe finds nothing on ${view === '/' ? 'Main' : view.slice(1)}`, async () => {
      await show(view);
      const result = await axe.run(page, {
        resultTypes: ['violations'],
        rules: { 'color-contrast': { enabled: false } }, // needs layout: on the test desk
      });
      const found = result.violations.flatMap((rule) =>
        rule.nodes.map((node) => `${rule.id}: ${node.target.join(' ')}`),
      );
      expect(found).toEqual([]);
    }, 30_000);
  }
});
