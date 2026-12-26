// The way each arrow takes between two boxes: around the others, and not on
// top of another arrow. Each one tries a few ways and takes the cheapest.

export type Point = { x: number; y: number };
export type Side = "top" | "right" | "bottom" | "left";
export type Box = Point & { width: number; height: number };
export type Route = { sides: [Side, Side]; /** How far from the middle of its side it starts and ends. */ shifts: [number, number]; points: Point[]; label: Point };
type Arrow = { id: string; source: string; target: string; label?: string };
type Rect = { left: number; top: number; right: number; bottom: number };

const OUT: Record<Side, Point> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
const SIDES = Object.keys(OUT) as Side[];
/** Straight out of a box before the first bend, so an arrowhead has room. */
const STUB = 22;
/** Closer than this, two arrows look like one. */
const CLEAR = 12;
/** Where on a side an arrow can be, from its middle. Boxes are wider than they are tall. */
const SHIFTS = { flat: [0, -14, 14], tall: [0, -24, 24, -48, 48] };

/** With more arrows than this, they all leave from the middle of a side. Trying every place would make moving a box jerky. */
const BUSY = 40;
/** How many ways one arrow tries, from the shortest. The rest are long ways around, and a box is dragged through this many times a second. */
const MOST_TRIES = 300;
/**
 * How many ways a whole drawing looks at. A tidy one needs half of this at most. When boxes lie on top of
 * each other there can be a million, and then the arrows that are left only take a direct way. It's a count
 * and not a time, so the server and the browser draw the same.
 */
const MOST_WAYS = 100_000;

const COST = { bend: 30, throughBox: 3000, onArrow: 250, crossing: 60, wordsOnBox: 400, wordsOnWords: 500, wordsOnArrow: 150, shift: 0.5 };

const isFlat = (a: Point, b: Point) => a.y === b.y;
const rectOf = (a: Point, b: Point): Rect => ({ left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: Math.min(a.y, b.y), bottom: Math.max(a.y, b.y) });
const grown = (rect: Rect, by: number): Rect => ({ left: rect.left - by, top: rect.top - by, right: rect.right + by, bottom: rect.bottom + by });
const touch = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const boxRect = (box: Box): Rect => ({ left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height });

function portOf(box: Box, side: Side, shift: number): Point {
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  if (side === "left" || side === "right") return { x: side === "left" ? box.x : box.x + box.width, y: middle.y + shift };
  return { x: middle.x + shift, y: side === "top" ? box.y : box.y + box.height };
}

/** Without the points in the middle of a straight line. Null when it would turn back on itself. */
function tidy(points: Point[]): Point[] | null {
  const out: Point[] = [];
  for (const point of points) {
    const [before, last] = [out.at(-2), out.at(-1)];
    if (last && last.x === point.x && last.y === point.y) continue;
    if (before && last && ((before.x === last.x && last.x === point.x) || (before.y === last.y && last.y === point.y))) {
      if ((last.x - before.x) * (point.x - last.x) + (last.y - before.y) * (point.y - last.y) < 0) return null;
      out.pop();
    }
    out.push(point);
  }
  return out.length > 1 ? out : null;
}

const segmentsOf = (points: Point[]) => points.slice(1).map((point, at) => [points[at]!, point] as const);
const lengthOf = (points: Point[]) => segmentsOf(points).reduce((sum, [a, b]) => sum + Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 0);

/** Words are drawn centered on their point and 14 up (diagram.css). */
function wordsRect(label: string, { x, y }: Point): Rect {
  const half = Math.min(label.length, 80) * 3.5 + 3;
  return { left: x - half, right: x + half, top: y - 24, bottom: y - 4 };
}

/** Every arrow's route by its id. An arrow with an end that isn't there gets none. */
export function routeArrows(arrows: readonly Arrow[], boxes: ReadonlyMap<string, Box>): Map<string, Route> {
  const routes = new Map<string, Route>();
  /** `near` and `at` are the same line with a bit of room, made once because every way is held against them. */
  const laid: { near: Rect; at: Rect; flat: boolean }[] = [];
  const words: Rect[] = [];
  const rects = new Map([...boxes].map(([id, box]) => [id, boxRect(box)]));
  /** The lines next to the boxes around these two, where an arrow can go past them. */
  const lanes = (around: Rect, low: "left" | "top", high: "right" | "bottom") => [
    ...new Set([...rects.values()].filter((rect) => touch(rect, around)).flatMap((rect) => [rect[low] - 64, rect[low] - 36, rect[high] + 36, rect[high] + 64])),
  ];

  const gap = ({ source, target }: Arrow) => {
    const [a, b] = [boxes.get(source)!, boxes.get(target)!];
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  };
  // The nearest go first, so the straight ways go to boxes next to each other.
  const inOrder = arrows.filter(({ source, target }) => source !== target && boxes.has(source) && boxes.has(target)).sort((a, b) => gap(a) - gap(b));

  let looked = 0;
  for (const { id, source, target, label = "" } of inOrder) {
    const direct = looked >= MOST_WAYS;
    const few = direct || inOrder.length > BUSY;
    const shiftsOn = (side: Side) => (few ? [0] : OUT[side].x ? SHIFTS.flat : SHIFTS.tall);
    const ways: { cost: number; sides: [Side, Side]; shifts: [number, number]; points: Point[] }[] = [];
    const [from, to] = [boxes.get(source)!, boxes.get(target)!];
    const [one, two] = [boxRect(from), boxRect(to)];
    const around = grown({ left: Math.min(one.left, two.left), right: Math.max(one.right, two.right), top: Math.min(one.top, two.top), bottom: Math.max(one.bottom, two.bottom) }, 10);
    const [lanesX, lanesY] = direct ? [[], []] : [lanes(around, "left", "right"), lanes(around, "top", "bottom")];
    /** Not the side that looks away from the other box. */
    const sides = (box: Rect, other: Rect) => SIDES.filter((side) => !(side === "left" ? other.left >= box.right : side === "right" ? other.right <= box.left : side === "top" ? other.top >= box.bottom : other.bottom <= box.top));
    for (const out of sides(one, two)) {
      for (const into of sides(two, one)) {
        for (const start of shiftsOn(out)) {
          for (const end of shiftsOn(into)) {
            // On one end, or the same on both, is enough to get off another arrow.
            if (start && end && start !== end) continue;
            const [p, q] = [portOf(from, out, start), portOf(to, into, end)];
            const a = { x: p.x + OUT[out].x * STUB, y: p.y + OUT[out].y * STUB };
            const b = { x: q.x + OUT[into].x * STUB, y: q.y + OUT[into].y * STUB };
            const middles: Point[][] = [[{ x: b.x, y: a.y }], [{ x: a.x, y: b.y }]];
            const halfway = [(a.x + b.x) / 2, (a.y + b.y) / 2] as const;
            for (const x of [halfway[0], halfway[0] - 16, halfway[0] + 16, ...lanesX]) middles.push([{ x, y: a.y }, { x, y: b.y }]);
            for (const y of [halfway[1], halfway[1] - 16, halfway[1] + 16, ...lanesY]) middles.push([{ x: a.x, y }, { x: b.x, y }]);
            for (const middle of middles) {
              const points = tidy([p, a, ...middle, b, q]);
              if (points) ways.push({ cost: lengthOf(points) + (points.length - 2) * COST.bend + (Math.abs(start) + Math.abs(end)) * COST.shift, sides: [out, into], shifts: [start, end], points });
            }
          }
        }
      }
    }
    looked += ways.length;
    ways.sort((a, b) => a.cost - b.cost);

    const others = [...rects].map(([boxId, box]) => grown(box, boxId === source || boxId === target ? -1 : 8));
    let best: { cost: number; route: Route } | null = null;
    for (const way of ways.slice(0, few ? MOST_TRIES / 5 : MOST_TRIES)) {
      if (best && way.cost >= best.cost) break;
      let cost = way.cost;
      const segments = segmentsOf(way.points);
      for (const [a, b] of segments) {
        const [rect, flat] = [rectOf(a, b), isFlat(a, b)];
        const [tight, near, loose] = [grown(rect, 0.5), grown(rect, CLEAR / 2), grown(rect, 1)];
        for (const box of others) if (touch(tight, box)) cost += COST.throughBox;
        for (const other of laid) {
          if (other.flat === flat) cost += touch(near, other.near) ? COST.onArrow : 0;
          else if (touch(tight, other.at)) cost += COST.crossing;
        }
        for (const text of words) if (touch(loose, text)) cost += COST.wordsOnArrow;
        if (best && cost >= best.cost) break;
      }
      if (best && cost >= best.cost) continue;

      // Its words go in the middle of one of its lines: above or under a flat one, and on an upright one.
      const [first, last] = [way.points[0]!, way.points.at(-1)!];
      let place = { cost: label ? Infinity : 0, at: { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 } };
      for (const [a, b] of label ? segments : []) {
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        for (const at of isFlat(a, b) ? [middle, { ...middle, y: middle.y + 28 }] : [{ ...middle, y: middle.y + 14 }]) {
          const rect = wordsRect(label, at);
          let here = isFlat(a, b) ? (at === middle ? 0 : 5) : 10;
          for (const box of rects.values()) if (touch(rect, box)) here += COST.wordsOnBox;
          for (const other of words) if (touch(rect, other)) here += COST.wordsOnWords;
          for (const other of laid) if (touch(rect, other.at)) here += COST.wordsOnArrow;
          // Its own line, where this one isn't on it.
          for (const own of segments) if (own[0] !== a && touch(rect, grown(rectOf(...own), 0.5))) here += 20;
          if (here < place.cost) place = { cost: here, at };
        }
      }
      cost += place.cost;
      if (!best || cost < best.cost) best = { cost, route: { sides: way.sides, shifts: way.shifts, points: way.points, label: place.at } };
    }
    if (!best) continue;
    routes.set(id, best.route);
    for (const [a, b] of segmentsOf(best.route.points)) laid.push({ near: grown(rectOf(a, b), CLEAR / 2 - 0.1), at: grown(rectOf(a, b), 0.5), flat: isFlat(a, b) });
    if (label) words.push(wordsRect(label, best.route.label));
  }
  return routes;
}
