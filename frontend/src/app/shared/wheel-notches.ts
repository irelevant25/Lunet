/** What browsers report for one notch of a mouse wheel, in pixels (Chrome and Edge: 100 at Windows' usual 3 lines). */
const NOTCH_PX = 100;

/** A turn at least this big is a notch of a wheel, whatever the system's lines per notch: it counts at once. */
const WHEEL_PX = 30;

/** Small turns more than this far apart in time start counting anew. */
const PAUSE_MS = 400;

/**
 * The notches of the wheel a control is turned by. A mouse wheel gives one big turn for each notch, and each is a
 * step. A touchpad or a wheel that spins freely sends dozens of small ones in one gesture: they add up, and every
 * 100 pixels of them are a step, so that a scroll with two fingers over a fader no longer takes it to its end.
 */
export class WheelNotches {
  private rest = 0;
  private at = Number.NEGATIVE_INFINITY;

  /**
   * The steps this turn makes: positive for a turn up or away (it raises), negative for one down, 0 while small
   * turns add up.
   */
  take(event: WheelEvent): number {
    const raw = event.deltaY !== 0 ? event.deltaY : event.deltaX;
    const px = event.deltaMode === 1 ? raw * (NOTCH_PX / 3) : event.deltaMode === 2 ? raw * NOTCH_PX : raw;
    if (px === 0) return 0;
    if (Math.abs(px) >= WHEEL_PX) {
      this.rest = 0;
      return px < 0 ? 1 : -1;
    }

    if (event.timeStamp - this.at > PAUSE_MS || Math.sign(px) !== Math.sign(this.rest)) this.rest = 0;
    this.at = event.timeStamp;
    this.rest += px;
    const notches = Math.trunc(this.rest / NOTCH_PX);
    this.rest -= notches * NOTCH_PX;
    return notches === 0 ? 0 : -notches;
  }
}
