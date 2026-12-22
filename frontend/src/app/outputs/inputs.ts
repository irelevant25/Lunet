import { InputKind, InputPlan, MAX_SACN_UNIVERSE, OutputView } from '../desk/desk-types';
import { portAddressText } from './outputs';

/** The most a Port-Address of Art-Net can be: Net 127, Sub-Net 15, Universe 15. */
export const MAX_PORT_ADDRESS = 32767;

/** An input as it is said: "Art-Net 0:0:1", "sACN universe 7". */
export function inputSaid(plan: InputPlan): string {
  return plan.kind === 'artnet' ? `Art-Net ${portAddressText(plan.address)}` : `sACN universe ${plan.address}`;
}

/**
 * The list with one input more, of a kind: at the first address no input of that kind has yet (Art-Net from 0:0:0,
 * sACN from universe 1), into the first universe of the project no input goes into yet (else the first).
 */
export function withNewInput(inputs: readonly InputPlan[], kind: InputKind, universes: number): InputPlan[] {
  const first = kind === 'artnet' ? 0 : 1;
  const last = kind === 'artnet' ? MAX_PORT_ADDRESS : MAX_SACN_UNIVERSE;
  let address = first;
  while (address < last && inputs.some((input) => input.kind === kind && input.address === address)) address++;
  let universe = 1;
  while (universe < universes && inputs.some((input) => input.universe === universe)) universe++;
  if (inputs.some((input) => input.universe === universe)) universe = 1;
  return [...inputs, { kind, address, universe }];
}

/** The list with one input changed. */
export function withInput(inputs: readonly InputPlan[], index: number, change: Partial<InputPlan>): InputPlan[] {
  return inputs.map((input, other) => (other === index ? { ...input, ...change } : input));
}

/** The list without one input. */
export function withoutInput(inputs: readonly InputPlan[], index: number): InputPlan[] {
  return inputs.filter((_, other) => other !== index);
}

/**
 * What needs saying of the inputs: one into a universe the project does not have, and one that comes in at an address
 * the desk also sends to (the lights there get both consoles).
 */
export function inputRemarks(inputs: readonly InputPlan[], outputs: readonly OutputView[], universes: number): string[] {
  const remarks: string[] = [];
  for (const input of inputs) {
    if (input.universe > universes)
      remarks.push(
        `${inputSaid(input)} goes into universe ${input.universe}, which the project does not have: it plays nowhere.`,
      );
    const out = outputs.some(
      (output) =>
        output.plan.kind === input.kind && output.plan.ports.some((port) => port.universe > 0 && port.address === input.address),
    );
    if (out)
      remarks.push(
        `${inputSaid(input)} comes in and goes out too: lights at that address get both consoles. ` +
          (input.kind === 'artnet' ? 'What this PC itself sends there is not taken in.' : 'What the desk itself sends is not taken in.'),
      );
  }
  return remarks;
}
