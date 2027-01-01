/** NxNxN move parsing and sticker simulation. Coordinates are doubled: -(n-1) .. n-1 step 2. */
export type Vec = [number, number, number];
export interface Turn {
  axis: 0 | 1 | 2;
  min: number;
  max: number;
  /** quarter turns, right-hand rule about the positive axis */
  q: number;
}

export type Face = "U" | "R" | "F" | "D" | "L" | "B";
export const FACES: Record<Face, { axis: 0 | 1 | 2; sign: 1 | -1; color: string }> = {
  U: { axis: 1, sign: 1, color: "#f4f5f2" },
  R: { axis: 0, sign: 1, color: "#c8102e" },
  F: { axis: 2, sign: 1, color: "#00a650" },
  D: { axis: 1, sign: -1, color: "#ffd500" },
  L: { axis: 0, sign: -1, color: "#ff6a13" },
  B: { axis: 2, sign: -1, color: "#0051ba" },
};

export function parseMove(move: string, n: number): Turn | null {
  const m = /^(\d*)([URFDLBxyz])(w?)(\d?)('?)$/.exec(move);
  if (!m) return null;
  const [, prefix, letter, wide, count, prime] = m;
  const amount = (count ? Number(count) : 1) * (prime ? -1 : 1);
  const edge = n - 1;
  if (letter === "x" || letter === "y" || letter === "z") {
    return { axis: ({ x: 0, y: 1, z: 2 } as const)[letter], min: -edge, max: edge, q: -amount };
  }
  const { axis, sign } = FACES[letter as Face];
  const depth = wide ? Number(prefix || 2) : Number(prefix || 1);
  const inner = edge - 2 * (depth - 1);
  const outer = wide || !prefix ? edge : inner;
  return {
    axis,
    min: sign > 0 ? inner : -outer,
    max: sign > 0 ? outer : -inner,
    q: -sign * amount,
  };
}

export function rotate(v: Vec, axis: number, q: number): Vec {
  let [x, y, z] = v;
  for (let i = 0; i < ((q % 4) + 4) % 4; i++) {
    if (axis === 0) [y, z] = [-z, y];
    else if (axis === 1) [x, z] = [z, -x];
    else [x, y] = [-y, x];
  }
  return [x, y, z];
}

export const splitScramble = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/** Flat net of the scrambled state: face -> n*n colours, row-major as seen in the standard net. */
export function netState(n: number, moves: string[]): Record<Face, string[]> {
  const e = n - 1;
  let stickers: { p: Vec; d: Vec; c: string }[] = [];
  for (const f of Object.values(FACES)) {
    for (let a = -e; a <= e; a += 2)
      for (let b = -e; b <= e; b += 2) {
        const p: Vec = [a, b, 0];
        p.splice(2);
        p.splice(f.axis, 0, f.sign * e);
        const d: Vec = [0, 0, 0];
        d[f.axis] = f.sign;
        stickers.push({ p, d, c: f.color });
      }
  }
  for (const move of moves) {
    const t = parseMove(move, n);
    if (!t) continue;
    stickers = stickers.map((s) =>
      s.p[t.axis] >= t.min && s.p[t.axis] <= t.max
        ? { p: rotate(s.p, t.axis, t.q), d: rotate(s.d, t.axis, t.q), c: s.c }
        : s,
    );
  }
  const out = {} as Record<Face, string[]>;
  for (const name of Object.keys(FACES) as Face[]) {
    const f = FACES[name];
    const grid = new Array<string>(n * n);
    for (const s of stickers) {
      if (s.d[f.axis] !== f.sign) continue;
      const [x, y, z] = s.p;
      const [col, row] =
        name === "U" ? [x, z] : name === "D" ? [x, -z] : name === "F" ? [x, -y]
        : name === "B" ? [-x, -y] : name === "R" ? [-z, -y] : [z, -y];
      grid[((row + e) / 2) * n + (col + e) / 2] = s.c;
    }
    out[name] = grid;
  }
  return out;
}
