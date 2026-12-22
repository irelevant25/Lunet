import { InputPlan, OutputView } from '../desk/desk-types';
import { inputRemarks, inputSaid, withInput, withNewInput, withoutInput } from './inputs';

describe('the inputs from other consoles', () => {
  it('are said as consoles show them', () => {
    expect(inputSaid({ kind: 'artnet', address: 0x123, universe: 1 })).toBe('Art-Net 1:2:3');
    expect(inputSaid({ kind: 'sacn', address: 7, universe: 1 })).toBe('sACN universe 7');
  });

  it('a new one takes the first free address of its kind and the first universe no input goes into', () => {
    let inputs = withNewInput([], 'artnet', 2);
    expect(inputs).toEqual([{ kind: 'artnet', address: 0, universe: 1 }]);
    inputs = withNewInput(inputs, 'artnet', 2);
    expect(inputs[1]).toEqual({ kind: 'artnet', address: 1, universe: 2 });
    inputs = withNewInput(inputs, 'sacn', 2);
    expect(inputs[2]).toEqual({ kind: 'sacn', address: 1, universe: 1 }); // every universe has one: the first
  });

  it('change and go one at a time', () => {
    const inputs: InputPlan[] = [
      { kind: 'artnet', address: 0, universe: 1 },
      { kind: 'sacn', address: 3, universe: 1 },
    ];
    expect(withInput(inputs, 1, { universe: 2 })[1]).toEqual({ kind: 'sacn', address: 3, universe: 2 });
    expect(withoutInput(inputs, 0)).toEqual([{ kind: 'sacn', address: 3, universe: 1 }]);
  });

  it('say when one goes into a universe the project has not, or comes in where the desk sends too', () => {
    const outputs: OutputView[] = [
      {
        plan: { kind: 'sacn', target: 'multicast', ports: [{ universe: 1, address: 5 }], network: '', priority: 100 },
        state: 'sending',
        detail: '',
      },
    ];
    expect(
      inputRemarks(
        [
          { kind: 'artnet', address: 5, universe: 3 },
          { kind: 'sacn', address: 5, universe: 1 },
        ],
        outputs,
        2,
      ),
    ).toEqual([
      'Art-Net 0:0:5 goes into universe 3, which the project does not have: it plays nowhere.',
      'sACN universe 5 comes in and goes out too: lights at that address get both consoles. What the desk itself sends is not taken in.',
    ]);
  });
});
