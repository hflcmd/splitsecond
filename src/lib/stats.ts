export type Penalty = "ok" | "+2" | "dnf";
export interface Solve {
  id: string;
  /** raw measured milliseconds, without penalty */
  ms: number;
  penalty: Penalty;
  scramble: string;
  date: number;
  /** cumulative phase timestamps in ms (excluding the final stop) */
  splits?: number[];
  inspectionMs?: number;
  comment?: string;
}

/** WCA 9f1: times are truncated to hundredths. Infinity represents DNF. */
export function result(s: Solve): number {
  if (s.penalty === "dnf") return Infinity;
  return Math.floor(s.ms / 10) * 10 + (s.penalty === "+2" ? 2000 : 0);
}

export function formatTime(ms: number, decimals = 2): string {
  if (!Number.isFinite(ms)) return "DNF";
  const unit = 10 ** (3 - decimals);
  const t = Math.floor(ms / unit + 1e-7) * unit;
  const h = Math.floor(t / 3600000);
  const m = Math.floor((t % 3600000) / 60000);
  const s = Math.floor((t % 60000) / 1000);
  const frac = String(Math.floor((t % 1000) / unit)).padStart(decimals, "0");
  const sec = `${m || h ? String(s).padStart(2, "0") : s}${decimals ? "." + frac : ""}`;
  if (h) return `${h}:${String(m).padStart(2, "0")}:${sec}`;
  return m ? `${m}:${sec}` : sec;
}

export function formatSolve(s: Solve, decimals = 2): string {
  if (s.penalty === "dnf") return `DNF(${formatTime(s.ms, decimals)})`;
  return s.penalty === "+2" ? `${formatTime(s.ms + 2000, decimals)}+` : formatTime(s.ms, decimals);
}

/** WCA 9f2: averages and means are rounded to the nearest hundredth. */
const round = (ms: number) => (Number.isFinite(ms) ? Math.round(ms / 10) * 10 : ms);

export const trimCount = (n: number) => Math.ceil(n * 0.05);

export function average(values: number[]): number {
  const n = values.length;
  const cut = trimCount(n);
  const kept = [...values].sort((a, b) => a - b).slice(cut, n - cut);
  return round(kept.reduce((a, b) => a + b, 0) / kept.length);
}

export const mean = (values: number[]) => round(values.reduce((a, b) => a + b, 0) / values.length);

/** Rolling metric ending at every index; null until enough solves exist. */
export function rolling(values: number[], size: number, fn = average): (number | null)[] {
  return values.map((_, i) => (i + 1 >= size ? fn(values.slice(i + 1 - size, i + 1)) : null));
}

export const METRICS = [
  { key: "mo3", size: 3, fn: mean },
  { key: "ao5", size: 5, fn: average },
  { key: "ao12", size: 12, fn: average },
  { key: "ao50", size: 50, fn: average },
  { key: "ao100", size: 100, fn: average },
];

export function sessionSummary(solves: Solve[]) {
  const values = solves.map(result);
  const good = values.filter(Number.isFinite);
  const avg = good.length ? good.reduce((a, b) => a + b, 0) / good.length : null;
  const sorted = [...good].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return {
    count: values.length,
    solved: good.length,
    best: good.length ? sorted[0] : null,
    worst: good.length ? sorted[sorted.length - 1] : null,
    mean: avg,
    median: good.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null,
    sd: avg !== null && good.length > 1
      ? Math.sqrt(good.reduce((a, v) => a + (v - avg) ** 2, 0) / (good.length - 1))
      : null,
  };
}
