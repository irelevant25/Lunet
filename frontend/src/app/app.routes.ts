import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { MainView } from './main/main-view/main-view';

/**
 * The views of the desk, chosen with the links in the top bar. The main view is part of the
 * page from the start; the other one is fetched when it is first opened.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', component: MainView, title: 'Lunet' },
  {
    path: 'console',
    loadComponent: () =>
      import('./console/console-view/console-view').then((file) => file.ConsoleView),
    title: 'Lunet: console',
  },
  {
    path: 'memories',
    loadComponent: () =>
      import('./memories/memories-view/memories-view').then((file) => file.MemoriesView),
    title: 'Lunet: memories',
  },
  {
    path: 'sequences',
    loadComponent: () =>
      import('./sequences/sequences-view/sequences-view').then((file) => file.SequencesView),
    title: 'Lunet: sequences',
  },
  {
    path: 'effects',
    loadComponent: () =>
      import('./effects/effects-view/effects-view').then((file) => file.EffectsView),
    title: 'Lunet: effects',
  },
  {
    path: 'sounds',
    loadComponent: () => import('./sounds/sounds-view/sounds-view').then((file) => file.SoundsView),
    title: 'Lunet: sounds',
  },
  {
    path: 'stack',
    loadComponent: () => import('./stack/stack-view/stack-view').then((file) => file.StackView),
    title: 'Lunet: stack',
  },
  {
    // the stack on paper, opened from the Stack view
    path: 'cue-sheet',
    loadComponent: () => import('./stack/cue-sheet/cue-sheet').then((file) => file.CueSheet),
    title: 'Lunet: cue sheet',
  },
  {
    path: 'patch',
    loadComponent: () => import('./patch/patch-view/patch-view').then((file) => file.PatchView),
    title: 'Lunet: patch',
  },
  {
    path: 'stage',
    loadComponent: () => import('./stage/stage-view/stage-view').then((file) => file.StageView),
    title: 'Lunet: stage',
  },
  {
    path: 'fixtures',
    loadComponent: () =>
      import('./fixtures/fixtures-view/fixtures-view').then((file) => file.FixturesView),
    title: 'Lunet: fixtures',
  },
  {
    path: 'notes',
    loadComponent: () => import('./notes/notes-view/notes-view').then((file) => file.NotesView),
    title: 'Lunet: notes',
  },
  {
    path: 'settings',
    loadComponent: () =>
      import('./settings/settings-view/settings-view').then((file) => file.SettingsView),
    title: 'Lunet: settings',
  },
  // The keyboard shortcuts had a view of their own until 2026-11-24, MIDI until 2026-11-28; they are tabs
  // of Settings now.
  {
    path: 'keyboard',
    redirectTo: () => inject(Router).createUrlTree(['/settings'], { fragment: 'keyboard' }),
  },
  {
    path: 'midi',
    redirectTo: () => inject(Router).createUrlTree(['/settings'], { fragment: 'midi' }),
  },
  { path: '**', redirectTo: '' },
];
