const DOT = 7;

/** One row of labels, side by side around the middle of its points and inside the plot. */
function placeRow(points, y, { width, left, right }) {
  const room = points.length * width;
  const middle = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const start = Math.max(left, Math.min(right - room, middle - room / 2));
  return points.map((point, index) => ({ key: point.key, x: start + width * (index + 0.5), y, linked: points.length > 1 }));
}

function placeGroup(points, options) {
  const { height, floor } = options;
  const ys = points.map((point) => point.y);
  const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
  const below = (list) => Math.max(...list.map((point) => point.y)) + DOT + height + (list.length > 1 ? 6 : 0);
  const above = (list) => Math.min(...list.map((point) => point.y)) - DOT - (list.length > 1 ? 11 : 5);
  let upper = points.filter((point) => point.y <= middle);
  let lower = points.filter((point) => point.y > middle);
  // No room underneath: everything goes on top.
  if (lower.length > 0 && below(lower) > floor) [upper, lower] = [points, []];
  const labels = [...placeRow(upper, above(upper), options), ...(lower.length ? placeRow(lower, below(lower), options) : [])];
  const xs = [...labels.flatMap(({ x }) => [x - options.width / 2, x + options.width / 2]), ...points.flatMap(({ x }) => [x - DOT, x + DOT])];
  return { points, labels, from: Math.min(...xs), to: Math.max(...xs) };
}

/**
 * Where to write the value of each point, so that no two values overlap. A point on its own has
 * its value above it. Points close together share rows above and below them; `linked` labels
 * need a line to their point. `points` are { key, x, y } in order of x. Options: the `width` and
 * `height` of a label, and the `left`, `right` and `floor` of the plot. `y` is the text's baseline.
 */
export function placeLabels(points, options) {
  const groups = [];
  for (const point of points) {
    let group = placeGroup([point], options);
    while (groups.length > 0 && groups.at(-1).to > group.from) group = placeGroup([...groups.pop().points, ...group.points], options);
    groups.push(group);
  }
  const labels = new Map(groups.flatMap((group) => group.labels.map((label) => [label.key, label])));
  return points.map((point) => ({ ...point, label: labels.get(point.key) }));
}
