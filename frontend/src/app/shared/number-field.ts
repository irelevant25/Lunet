import { Directive, input } from '@angular/core';

/**
 * A field of a number, typed as text (the review's V10): the browser's own number fields took a comma only in some of
 * its languages, and the wheel changed one that had the focus while the page was scrolled. The field gets the number
 * keyboard on a phone, and a comma typed for the decimal point becomes a dot, so that every number of the page is
 * typed the one way the tables of steps take them ("1,5"). ↑ and ↓ step it by its step (1 at first) within its min and
 * max, as the browser's field did. Its component reads the value as ever and puts it back when it is no number.
 */
@Directive({
  selector: 'input[lmNumberField]',
  host: {
    type: 'text',
    autocomplete: 'off',
    '[attr.inputmode]': 'whole() ? "numeric" : "decimal"',
    '(input)': 'onInput($event)',
    '(keydown.arrowup)': 'stepBy($event, 1)',
    '(keydown.arrowdown)': 'stepBy($event, -1)',
  },
})
export class NumberField {
  /** True for a field of whole numbers: the keyboard without a decimal point. */
  readonly whole = input(false, { alias: 'lmNumberField', transform: (value: unknown) => value === 'whole' });

  /** ↑ or ↓: one step up or down, within the field's limits, taken as a change at once. */
  protected stepBy(event: Event, direction: 1 | -1): void {
    const field = event.target as HTMLInputElement;
    const now = Number(field.value.replace(',', '.'));
    if (field.value.trim() === '' || !Number.isFinite(now)) return;
    event.preventDefault();
    const step = Number(field.step) > 0 ? Number(field.step) : 1;
    const low = field.min === '' ? -Infinity : Number(field.min);
    const high = field.max === '' ? Infinity : Number(field.max);
    const next = Math.min(high, Math.max(low, Math.round((now + direction * step) / step) * step));
    field.value = String(Number(next.toFixed(6)));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  protected onInput(event: Event): void {
    const field = event.target as HTMLInputElement;
    if (!field.value.includes(',')) return;
    const caret = field.selectionStart;
    field.value = field.value.replace(/,/g, '.');
    if (caret !== null) field.setSelectionRange(caret, caret);
  }
}
