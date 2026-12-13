import { decibelText, decibelsAt, newSound, newTrack, placeOf, playedShare, quietPlayback } from './sounds';

describe('levels in decibels', () => {
  it('stand on a fader as on a MIDI controller: the gain is the place squared', () => {
    expect(decibelsAt(255)).toBe(0);
    expect(decibelsAt(128)).toBe(-12);
    expect(decibelsAt(1)).toBe(-96.3);
    expect(decibelsAt(0)).toBe(-100);
    expect(placeOf(0)).toBe(255);
    expect(placeOf(-12)).toBe(128);
    expect(placeOf(-100)).toBe(0);
    expect(placeOf(5)).toBe(255); // over 0 dB: the top
  });

  it('are shown to a tenth of a decibel, never as "minus 0"', () => {
    expect(decibelText(0)).toBe('0 dB');
    expect(decibelText(-0.04)).toBe('0 dB');
    expect(decibelText(-12.5)).toBe('-12.5 dB');
    expect(decibelText(-100)).toBe('-100 dB');
    expect(Object.is(decibelsAt(254.9), 0)).toBe(true);
  });
});

describe('how far a playing sound has come, for the bar along its key', () => {
  const file = { hash: 'a'.repeat(32), name: 'rain.wav', seconds: 30, channels: 2, rate: 48000 };
  const playing = (number: number, position: number, length?: number) => ({
    ...quietPlayback(number),
    playing: true,
    level: 255,
    position,
    ...(length === undefined ? {} : { length }),
  });

  it('goes from where the sound starts in its file to where it ends; a sound that goes round, again every round', () => {
    const sound = { ...newSound(1, file), start: 10, end: 20 };
    expect(playedShare(sound, playing(1, 15))).toBe(0.5);
    expect(playedShare(sound, playing(1, 25))).toBe(1); // past its end, as it stops
    expect(playedShare({ ...sound, loop: true }, playing(1, 25))).toBe(0.5); // the second round, half way
    expect(playedShare({ ...sound, end: null }, playing(1, 20))).toBe(0.5); // no end: to the end of the file
    expect(playedShare(sound, quietPlayback(1))).toBeNull(); // quiet: no bar
    expect(playedShare({ ...sound, seconds: 0, end: null }, playing(1, 15))).toBeNull(); // how long: not known
  });

  it('a track of the mixer goes by the length the mixer tells while it plays', () => {
    const track = newTrack(2, 'Show', 'Song.mp3');
    expect(playedShare(track, playing(2, 30, 120))).toBe(0.25);
    expect(playedShare(track, playing(2, 30))).toBeNull(); // the mixer has not told its length yet
  });
});
