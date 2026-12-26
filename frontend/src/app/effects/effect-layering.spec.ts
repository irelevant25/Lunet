import { layerOff, plainShare, withLayerChange, withLayerMoved, withoutLayer } from './effect-layering';
import { newEffect } from './effect-shapes';
import { Effect } from './effects';

describe('the layers of an effect', () => {
  const plan = { lights: [], types: [] };
  /** An effect of a kind and shape, with layers of their own, each at its share of its speed. */
  function anEffect(more: Partial<Effect> = {}, layers: Partial<Effect>[] = []): Effect {
    return {
      ...newEffect(3, 'pixel', plan),
      shape: 'fire',
      name: 'Fire',
      speed: 30,
      fadeIn: 2,
      fadeOut: 1,
      run: 'bounce',
      times: 4,
      ...more,
      layers: layers.map((layer) => ({ ...newEffect(3, 'pixel', plan), name: '', ...layer })),
    };
  }

  it('a change of a layer goes to the layer, and what is the effect\'s to the effect', () => {
    const effect = anEffect({}, [{ shape: 'sparkle' }]);
    const changed = withLayerChange(effect, 1, { size: 40, name: 'Embers', fadeIn: 3 });
    expect([changed.name, changed.fadeIn, changed.size]).toEqual(['Embers', 3, effect.size]);
    expect(changed.layers?.[0]).toMatchObject({ shape: 'sparkle', size: 40, name: '' });
    expect(withLayerChange(effect, 0, { size: 40 }).size).toBe(40);
  });

  it('a layer moved up or down keeps how fast it really runs: the first takes the effect\'s speed', () => {
    const effect = anEffect({ disabled: true }, [
      { shape: 'sparkle', speedFactor: 2, blend: 'add' },
      { shape: 'rain', speedFactor: 0.5 },
    ]);
    // the sparkle (twice the effect's speed) comes first: the effect runs at 60, the fire at half of it
    const moved = withLayerMoved(effect, 1, 0)!;
    expect(moved).toMatchObject({
      number: 3,
      shape: 'sparkle',
      blend: 'add',
      name: 'Sparkle', // the effect was called by its shape: it follows the shape that comes first
      speed: 60,
      speedFactor: 1,
      fadeIn: 2, // the effect's own stay
      fadeOut: 1,
      run: 'bounce',
      times: 8, // as long as before: 8 cycles at twice the speed
    });
    expect(moved.disabled ?? false).toBe(false);
    expect(moved.layers?.map((layer) => [layer.shape, layer.speedFactor, layer.disabled === true])).toEqual([
      ['fire', 0.5, true], // the old layer 1, disabled as it was
      ['rain', 0.25, false],
    ]);
    // a layer has no name, fades, run, times or layers of its own
    expect(moved.layers?.[0]).toMatchObject({ name: '', fadeIn: 0, fadeOut: 0, run: 'loop', times: 0, layers: [] });

    // and back: as it was
    const back = withLayerMoved(moved, 1, 0)!;
    expect([back.shape, back.speed, back.name]).toEqual(['fire', 30, 'Fire']);
    expect(back.layers?.map((layer) => [layer.shape, layer.speedFactor])).toEqual([
      ['sparkle', 2],
      ['rain', 0.5],
    ]);

    // a name of its own stays; on the beat the beats go with the speed
    const named = withLayerMoved(anEffect({ name: 'Hearth', beats: 4 }, [{ speedFactor: 2 }]), 1, 0)!;
    expect([named.name, named.beats, named.speed]).toEqual(['Hearth', 2, 60]);
  });

  it('a layer at 3 times moved up and back again is as it was, its beats and times too', () => {
    const effect = anEffect({ speed: 30, times: 4 }, [{ shape: 'sparkle', speedFactor: 3 }]);
    const up = withLayerMoved(effect, 1, 0)!;
    // the effect runs at the sparkle's 90 BPM, the fire at a third of it, and as long as before: 12 cycles of 90
    expect([up.speed, up.times, up.layers?.[0].speedFactor]).toEqual([90, 12, 0.33]);
    const back = withLayerMoved(up, 1, 0)!;
    expect([back.shape, back.speed, back.times, back.layers?.[0].speedFactor]).toEqual(['fire', 30, 4, 3]);

    // on the beat: 4 beats, a third of them, and 4 again
    const beat = anEffect({ beats: 4 }, [{ speedFactor: 3 }]);
    const third = withLayerMoved(beat, 1, 0)!;
    expect(third.beats).toBe(1.33);
    expect(withLayerMoved(third, 1, 0)?.beats).toBe(4);
    expect(plainShare(0.33)).toBeCloseTo(1 / 3, 10);
    expect(plainShare(0.38)).toBe(0.375);
    expect(plainShare(0.31)).toBe(0.31); // a share of no plain fraction stays
  });

  it('a move that would take a speed out of its range is not possible', () => {
    // the rain would run at a sixteenth of the sparkle
    const far = anEffect({}, [{ speedFactor: 4 }, { speedFactor: 0.25 }]);
    expect(withLayerMoved(far, 1, 0)).toBeNull();
    expect(withLayerMoved(far, 2, 1)).not.toBeNull(); // only the order of layers 2 and 3
    // the effect would run faster than 600 BPM
    expect(withLayerMoved(anEffect({ speed: 300 }, [{ speedFactor: 4 }]), 1, 0)).toBeNull();
    // on the beat its speed is only kept for later: held at 600, and the beats go on
    expect(withLayerMoved(anEffect({ speed: 300, beats: 8 }, [{ speedFactor: 4 }]), 1, 0)).toMatchObject({
      speed: 600,
      beats: 2,
    });
    expect(withLayerMoved(anEffect(), 0, 0)).toBeNull();
    expect(withLayerMoved(anEffect({}, [{}]), 0, 2)).toBeNull();
  });

  it('a layer out: layer 1 out lets the next take its place at the effect\'s speed; the only one takes the effect', () => {
    const effect = anEffect({}, [{ shape: 'sparkle', speedFactor: 2, disabled: true }, { shape: 'rain' }]);
    expect(withoutLayer(effect, 2)?.layers?.map((layer) => layer.shape)).toEqual(['sparkle']);
    const promoted = withoutLayer(effect, 0)!;
    expect(promoted).toMatchObject({ shape: 'sparkle', name: 'Sparkle', speed: 30, speedFactor: 1, disabled: true });
    expect(promoted.layers?.map((layer) => layer.shape)).toEqual(['rain']);
    // an effect left alone is on again
    expect(withoutLayer(anEffect({ disabled: true }, [{}]), 1)).toMatchObject({ layers: [], disabled: false });
    expect(withoutLayer(anEffect(), 0)).toBeNull();
  });

  it('when an effect begins is the effect\'s own: it stays with a layer moved to the top, and with layer 1 out', () => {
    // the layers as the desk keeps them: each begins now, as only the effect begins
    const effect = anEffect({ beats: 4, begin: 'cycle' }, [{ shape: 'sparkle', begin: 'now' }]);
    const moved = withLayerMoved(effect, 1, 0)!;
    expect([moved.shape, moved.begin]).toEqual(['sparkle', 'cycle']);
    expect(moved.layers?.[0]).toMatchObject({ shape: 'fire', begin: 'now' });
    const left = withoutLayer(effect, 0)!;
    expect([left.shape, left.begin]).toEqual(['sparkle', 'cycle']);
    // chosen while a layer is worked on, it goes to the effect
    const chosen = withLayerChange(effect, 1, { begin: 'beat' });
    expect([chosen.begin, chosen.layers?.[0].begin]).toEqual(['beat', 'now']);
    // an effect from before it has none, and gets none
    expect(withLayerMoved(anEffect({}, [{}]), 1, 0)?.begin ?? 'now').toBe('now');
    expect(withoutLayer(anEffect({}, [{}]), 0)?.begin ?? 'now').toBe('now');
  });

  it('an effect alone is never off', () => {
    expect(layerOff(anEffect({ disabled: true }), 0)).toBe(false);
    expect(layerOff(anEffect({ disabled: true }, [{}]), 0)).toBe(true);
    expect(layerOff(anEffect({}, [{ disabled: true }]), 1)).toBe(true);
  });
});
