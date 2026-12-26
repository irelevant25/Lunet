import { DeskStore } from '../desk-store';
import { EMPTY_STAGE } from '../desk-types';
import type { Effect } from '../../effects/effects';
import { startDeskPage } from '../../testing/desk-page.testing';

describe('the number of a new light or group', () => {
  let store: DeskStore;

  beforeEach(async () => {
    ({ store } = await startDeskPage());
    store.stage.set(EMPTY_STAGE);
    store.sequences.set({});
    store.stack.set({ steps: [] });
    store.effects.set([]);
  });

  it('is the next one of an empty stage', () => {
    expect([store.nextLightId(), store.nextGroupId()]).toEqual([1, 1]);
  });

  it('is none that an effect, one of its layers, the console or a preset still names', () => {
    // A light deleted while an effect moved it: the next light patched got its number, and the effect moved that one.
    store.effects.set([
      { number: 1, lights: [2], group: 3, layers: [{ lights: [5], group: 6 }] },
    ] as unknown as Effect[]);
    expect([store.nextLightId(), store.nextGroupId()]).toEqual([6, 7]);

    const target = (kind: 'fixture' | 'group', number: number) => ({ kind, number, key: '', value: 0 });
    store.consolePlan.set({
      pages: [
        {
          name: 'Show',
          columns: 16,
          rows: 10,
          controls: [{ targets: [target('fixture', 8), target('group', 9)] }],
        },
      ],
      groups: [],
      presets: [{ number: 1, name: '', kind: 'position', heads: [{ light: 11, pan: 0, tilt: 0 }] }],
    } as unknown as ReturnType<typeof store.consolePlan>);
    expect([store.nextLightId(), store.nextGroupId()]).toEqual([12, 10]);
  });
});
