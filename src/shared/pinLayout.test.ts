import { describe, expect, it } from 'vitest';
import { alignPins, nudgePins, snapPin, spacePins, type PinAt } from './pinLayout';

const pins: PinAt[] = [{ id: 'a', x: 20, y: 7 }, { id: 'b', x: 22, y: 30 }, { id: 'c', x: 21, y: 40 }, { id: 'd', x: 19.5, y: 76 }];

describe('lining pins up and spacing them', () => {
  it('aligns across and down', () => {
    expect(alignPins(pins, 'left').map((p) => p.x)).toEqual([19.5, 19.5, 19.5, 19.5]);
    expect(alignPins(pins, 'right').map((p) => p.x)).toEqual([22, 22, 22, 22]);
    expect(alignPins(pins, 'centre').map((p) => p.x)).toEqual([20.8, 20.8, 20.8, 20.8]);
    expect(alignPins(pins, 'top').map((p) => p.y)).toEqual([7, 7, 7, 7]);
    expect(alignPins(pins, 'bottom').map((p) => p.y)).toEqual([70, 70, 70, 70]); // kept on the plan
    expect(alignPins(pins, 'left').map((p) => p.y)).toEqual(pins.map((p) => p.y)); // the other way untouched
  });
  it('spaces evenly between the two ends, keeping their order', () => {
    const shuffled = [pins[2], pins[0], pins[1]]; // c, a, b
    const out = spacePins(shuffled, 'y');
    expect(out.map((p) => p.id)).toEqual(['c', 'a', 'b']);
    expect(Object.fromEntries(out.map((p) => [p.id, p.y]))).toEqual({ a: 7, b: 23.5, c: 40 });
    expect(spacePins(pins.slice(0, 2), 'y')).toEqual(pins.slice(0, 2)); // two pins: nothing between
  });
  it('nudges a group without pushing any pin off the plan', () => {
    const out = nudgePins([{ id: 'a', x: 98, y: 10 }, { id: 'b', x: 50, y: 20 }], 5, -15);
    expect(out).toEqual([{ id: 'a', x: 100, y: 0 }, { id: 'b', x: 52, y: 10 }]);
  });
});

describe('snapping a dragged pin', () => {
  const column = [{ x: 21, y: 10 }, { x: 21, y: 20 }, { x: 21, y: 30 }, { x: 79, y: 15 }];
  it('snaps to a pin’s line, and shows the guide', () => {
    const s = snapPin(21.8, 52, column);
    expect(s.x).toBe(21);
    expect(s.vx).toEqual({ x: 21, y1: 10, y2: 52 });
    expect(snapPin(78.4, 15.9, column)).toMatchObject({ x: 79, y: 15, hy: { y: 15 } });
    expect(snapPin(40, 50, column)).toEqual({ x: 40, y: 50 }); // nothing close
  });
  it('snaps to the gap the line already has (even spacing), and marks the equal gaps', () => {
    const s = snapPin(21.5, 40.8, column);
    expect(s).toMatchObject({ x: 21, y: 40 });
    expect(s.gaps).toEqual({ axis: 'y', at: 21, spans: [[10, 20], [20, 30], [30, 40]] });
    expect(snapPin(20.6, 5.5, column).y).toBe(5.5); // a 5 gap isn't one the column has: stays put
  });
});
