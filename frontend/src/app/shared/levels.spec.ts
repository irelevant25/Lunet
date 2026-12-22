import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NumberField } from './number-field';
import { levelFrom } from './levels';

describe('a level typed', () => {
  it('is 0 to 255, or a per cent of full with its sign, a comma for the point', () => {
    expect(levelFrom('128')).toBe(128);
    expect(levelFrom(' 0 ')).toBe(0);
    expect(levelFrom('50%')).toBe(128);
    expect(levelFrom('100 %')).toBe(255);
    expect(levelFrom('12,5%')).toBe(32);
    expect(levelFrom('256')).toBeNull();
    expect(levelFrom('101%')).toBeNull();
    expect(levelFrom('half')).toBeNull();
    expect(levelFrom('1.5')).toBeNull(); // a level is whole
  });
});


@Component({
  imports: [NumberField],
  template: `<input lmNumberField min="0" max="10" step="0.5" value="9.5" (change)="changed = $any($event.target).value" />`,
})
class Host {
  changed = '';
}

describe('a field of a number', () => {
  it('is text, turns a comma into a dot as it is typed, and ↑ and ↓ step it within its limits', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const field = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    expect(field.type).toBe('text');
    expect(field.getAttribute('inputmode')).toBe('decimal');
    field.value = '1,5';
    field.dispatchEvent(new Event('input'));
    expect(field.value).toBe('1.5');
    field.value = '9.5';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect([field.value, fixture.componentInstance.changed]).toEqual(['10', '10']);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    expect(field.value).toBe('10'); // at its max
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(field.value).toBe('9.5');
  });
});
