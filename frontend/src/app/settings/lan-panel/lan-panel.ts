import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DeskStore } from '../../desk/desk-store';
import { lanAddressInUse } from '../../desk/desk-types';
import type { LanDeviceView, LanReach } from '../../desk/hub-contract';

/**
 * The LAN tab of Settings: while LAN is on, the address of this PC that phones and tablets come in
 * at, and the password they give. LAN belongs to the desk program: only the PC changes it, and the
 * LAN key at the top left switches it on and off. Under it, on the PC, whether phones and tablets can
 * reach it as Windows has it: a private or public network, and Windows Firewall (whose question when
 * the desk starts is easily missed), with Allow and Windows' network settings.
 */
@Component({
  imports: [DatePipe],
  selector: 'lm-lan-panel',
  styleUrl: './lan-panel.css',
  templateUrl: './lan-panel.html',
  host: { '(window:focus)': 'checkReach()' },
})
export class LanPanel {
  protected readonly store = inject(DeskStore);

  /** How phones and tablets reach this PC, as Windows has it; null until the desk program answered. */
  protected readonly reach = signal<LanReach | null>(null);
  /** True while the desk program asks Windows how they reach it. */
  protected readonly checking = signal(false);
  /** When Windows was asked last, and what went wrong then (empty when nothing did); null before. */
  protected readonly checked = signal<{ at: Date; problem: string } | null>(null);
  /** True while Windows is asked to let them in (its question waits on the PC). */
  protected readonly allowing = signal(false);
  protected readonly reachProblem = signal('');
  protected readonly reachDone = signal('');
  /** A check was asked for while one ran: once more after it, as things may have changed meanwhile. */
  private checkAgain = false;

  /** The devices that gave the password, each with Cut off. */
  protected readonly devices = this.store.lanDevices;

  constructor() {
    // Asked when the tab opens, and again when LAN changes (another address, on or off).
    effect(() => {
      if (this.lan()) {
        untracked(() => {
          this.checkReach();
          void this.store.loadLanDevices();
        });
      }
    });
  }

  /** Cuts one device off: it loses the desk and gives the password again. */
  protected cut(device: LanDeviceView): void {
    void this.store.cutLanDevice(device.id);
  }

  /**
   * Asks the desk program again (Check again): after a change in Windows' settings, the window comes back
   * and asks by itself. Beside the key it says "Checking…", then when it was checked.
   */
  protected async checkReach(): Promise<void> {
    if (!this.lan()) return;
    if (this.checking()) {
      this.checkAgain = true;
      return;
    }
    this.checking.set(true);
    try {
      const reach = await this.store.checkLanReach();
      if (reach) this.reach.set(reach);
      this.checked.set({ at: new Date(), problem: '' });
    } catch (error) {
      this.checked.set({ at: new Date(), problem: plainMessage(error) });
    } finally {
      this.checking.set(false);
    }
    if (this.checkAgain) {
      this.checkAgain = false;
      await this.checkReach();
    }
  }

  /** Asks Windows to let phones and tablets in; Windows asks the owner on the PC first. */
  protected async allow(): Promise<void> {
    this.reachProblem.set('');
    this.reachDone.set('');
    this.allowing.set(true);
    try {
      const reach = await this.store.allowLanInFirewall();
      this.reach.set(reach);
      if (reach.firewall === 'allowed') this.reachDone.set('Windows Firewall lets them in now.');
      else
        this.reachProblem.set(
          'Windows Firewall still keeps them out. Try it in Windows Security, Firewall.',
        );
    } catch (error) {
      this.reachProblem.set(plainMessage(error));
    } finally {
      this.allowing.set(false);
    }
  }

  /** Takes the desk program's rules out of Windows Firewall again; Windows asks the owner on the PC first. */
  protected async takeBack(): Promise<void> {
    this.reachProblem.set('');
    this.reachDone.set('');
    this.allowing.set(true);
    try {
      const reach = await this.store.takeBackFromFirewall();
      this.reach.set(reach);
      this.reachDone.set(
        reach.firewall === 'allowed'
          ? 'Windows Firewall still lets them in: a rule of its own does.'
          : 'Windows Firewall keeps them out again.',
      );
    } catch (error) {
      this.reachProblem.set(plainMessage(error));
    } finally {
      this.allowing.set(false);
    }
  }

  protected openNetworkSettings(): void {
    this.store.openNetworkSettings();
  }

  /** LAN as the desk program has it, for a page on the PC; null on another device and with an older desk program. */
  protected readonly lan = computed(() => {
    const lan = this.store.lan();
    return lan?.local ? lan : null;
  });

  /** The address phones use now. */
  protected readonly addressInUse = computed(() => {
    const lan = this.lan();
    return lan ? lanAddressInUse(lan) : null;
  });

  /** True while an address is chosen that this PC does not have now. */
  protected readonly chosenGone = computed(() => {
    const lan = this.lan();
    return !!lan?.chosen && !lan.addresses.some((address) => address.split(':')[0] === lan.chosen);
  });

  protected readonly passwordProblem = signal('');
  protected readonly passwordDone = signal('');

  protected onAddress(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.store.setLanAddress(value === '' ? null : value);
  }

  protected async setPassword(field: HTMLInputElement): Promise<void> {
    this.passwordProblem.set('');
    this.passwordDone.set('');
    try {
      await this.store.setLanPassword(field.value);
      field.value = '';
      this.passwordDone.set('The new password is set. Every phone and tablet has to give it now.');
    } catch (error) {
      this.passwordProblem.set(plainMessage(error));
    }
  }

  protected newPassword(): void {
    this.passwordProblem.set('');
    this.passwordDone.set('A new password is made. Every phone and tablet has to give it now.');
    this.store.newLanPassword();
  }
}

/** The desk's own sentence from a refusal, without what SignalR puts before it. */
function plainMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/^.*HubException: /, '');
}
