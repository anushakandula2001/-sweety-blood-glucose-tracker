import { describe, expect, it } from 'vitest';
import { placeLabels } from './labels.js';

const options = { width: 34, height: 11, left: 0, right: 480, floor: 150 };
const place = (...points) => placeLabels(points.map(([x, y], key) => ({ key, x, y })), options);

describe('placeLabels', () => {
  it('writes a value above a point that has room', () => {
    const [first, second] = place([100, 80], [300, 60]);
    expect(first.label).toMatchObject({ x: 100, linked: false });
    expect(first.label.y).toBeLessThan(80);
    expect(second.label.x).toBe(300);
  });

  it('never lets two values overlap or leave the plot', () => {
    // Four readings at every mix of distances, heights and places, including the same minute.
    for (const start of [2, 200, 440]) {
      for (const gaps of [[0, 0, 0], [3, 3, 3], [12, 30, 5], [40, 8, 20], [60, 2, 33]]) {
        for (const ys of [[80, 80, 80, 80], [100, 98, 60, 62], [140, 60, 140, 60], [145, 146, 147, 148]]) {
          let x = start;
          const points = ys.map((y, index) => [(x = Math.min(478, x + (gaps[index - 1] ?? 0))), y]);
          const labels = place(...points).map(({ label }) => label);
          labels.forEach((a, index) => {
            expect(a.x).toBeGreaterThanOrEqual(17);
            expect(a.x).toBeLessThanOrEqual(463);
            for (const b of labels.slice(index + 1)) {
              expect(Math.abs(a.x - b.x) >= 33.9 || Math.abs(a.y - b.y) >= 11, JSON.stringify({ points, labels })).toBe(true);
            }
          });
        }
      }
    }
  });
});
