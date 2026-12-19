import { Component, computed, input } from '@angular/core';
import { glyphOf } from '../effect-glyphs';
import { EffectKind } from '../effects';

/**
 * The small picture of a shape (effect-glyphs.ts): the path of a movement, a strip of what the others do to the
 * light. It only shows: whatever holds it says the shape in words.
 */
@Component({
  host: { 'aria-hidden': 'true', '[style.background]': 'glyph().background ?? null' },
  selector: 'lm-effect-glyph',
  styleUrl: './effect-glyph.css',
  templateUrl: './effect-glyph.html',
})
export class EffectGlyph {
  readonly kind = input.required<EffectKind>();
  readonly shape = input.required<string>();

  protected readonly glyph = computed(() => glyphOf(this.kind(), this.shape()));
}
