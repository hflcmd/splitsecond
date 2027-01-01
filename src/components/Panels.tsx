import { memo, useMemo, useState } from "react";
import { METRICS, formatSolve, formatTime, average, result, rolling, sessionSummary, type Solve } from "../lib/stats";

const show = (v: number | null | undefined, d: number) => (v === null || v === undefined ? "-" : formatTime(v, d));

export const StatsPanel = memo(function StatsPanel({ solves, decimals }: { solves: Solve[]; decimals: number }) {
  const { sum, rows, bpa, wpa } = useMemo(() => {
    const values = solves.map(result);
    const single = { key: "single", cur: values.at(-1) ?? null, best: values.length ? values.reduce((a, b) => Math.min(a, b)) : null };
    const rows = [single, ...METRICS.map((m) => {
      const r = rolling(values, m.size, m.fn);
      const done = r.filter((v): v is number => v !== null);
      return { key: m.key, cur: r.at(-1) ?? null, best: done.length ? done.reduce((a, b) => Math.min(a, b)) : null };
    })];
    const last4 = values.slice(-4);
    return {
      sum: sessionSummary(solves),
      rows,
      bpa: last4.length === 4 ? average([...last4, 0]) : null,
      wpa: last4.length === 4 ? average([...last4, Infinity]) : null,
    };
  }, [solves]);

  return (
    <section className="card p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="label">Session statistics</h2>
        <span className="font-mono text-xs text-zinc-400">{sum.solved}/{sum.count} solved</span>
      </div>
      <table className="w-full font-mono text-sm tabular-nums">
        <thead className="text-[10px] uppercase tracking-wider text-zinc-500">
          <tr><th className="text-left font-medium" /><th className="text-right font-medium">Current</th><th className="text-right font-medium">Best</th></tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-white/5">
              <td className="py-1 text-zinc-400">{r.key}</td>
              <td className="text-right">{show(r.cur, decimals)}</td>
              <td className="text-right text-lime-300">{show(r.best, decimals)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-white/5 text-center">
        {([
          ["Mean", show(sum.mean, decimals)],
          ["Median", show(sum.median, decimals)],
          ["Std dev", show(sum.sd, 2)],
          ["Worst", show(sum.worst, decimals)],
          ["Next BPA", show(bpa, decimals)],
          ["Next WPA", show(wpa, decimals)],
        ]).map(([k, v]) => (
          <div key={k} className="bg-[#111318] py-2" title={k === "Next BPA" ? "Best possible ao5 after your next solve" : k === "Next WPA" ? "Worst possible ao5 after your next solve" : undefined}>
            <dt className="text-[10px] uppercase tracking-wider text-zinc-500">{k}</dt>
            <dd className="font-mono text-sm">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
});

export const SolveList = memo(function SolveList({ solves, decimals, onOpen }: { solves: Solve[]; decimals: number; onOpen: (id: string) => void }) {
  const [limit, setLimit] = useState(100);
  const { ao5, ao12 } = useMemo(() => {
    const v = solves.map(result);
    return { ao5: rolling(v, 5), ao12: rolling(v, 12) };
  }, [solves]);
  const rows = [];
  for (let i = solves.length - 1; i >= 0 && rows.length < limit; i--) {
    const s = solves[i];
    rows.push(
      <tr key={s.id} tabIndex={0} onClick={() => onOpen(s.id)} onKeyDown={(e) => e.key === "Enter" && onOpen(s.id)} className="cursor-pointer border-t border-white/5 hover:bg-white/5">
        <td className="py-1.5 pl-4 text-zinc-500">{i + 1}</td>
        <td className={`text-right ${s.penalty === "dnf" ? "text-red-400" : s.penalty === "+2" ? "text-amber-300" : ""}`}>{formatSolve(s, decimals)}</td>
        <td className="text-right text-zinc-400">{show(ao5[i], 2)}</td>
        <td className="pr-4 text-right text-zinc-400">{show(ao12[i], 2)}</td>
      </tr>,
    );
  }
  return (
    <section className="card flex min-h-[220px] flex-1 flex-col overflow-hidden">
      <h2 className="label px-4 pb-2 pt-4">Solves</h2>
      <div className="max-h-[420px] min-h-0 flex-1 overflow-auto xl:max-h-none xl:basis-0">
        {solves.length === 0 ? (
          <p className="px-4 py-6 text-sm text-zinc-500">No solves yet. Your times for this session will appear here.</p>
        ) : (
          <table className="w-full font-mono text-sm tabular-nums">
            <thead className="sticky top-0 bg-[#111318] text-[10px] uppercase tracking-wider text-zinc-500">
              <tr><th className="pl-4 text-left font-medium">No.</th><th className="text-right font-medium">Time</th><th className="text-right font-medium">ao5</th><th className="pr-4 text-right font-medium">ao12</th></tr>
            </thead>
            <tbody>{rows}</tbody>
          </table>
        )}
        {solves.length > limit && <button className="btn m-3" onClick={() => setLimit(limit + 200)}>Show older solves</button>}
      </div>
    </section>
  );
});

export const Chart = memo(function Chart({ solves, decimals }: { solves: Solve[]; decimals: number }) {
  const [mode, setMode] = useState<"trend" | "dist">("trend");
  const data = useMemo(() => {
    const values = solves.map(result);
    const from = Math.max(0, values.length - 200);
    return {
      from,
      single: values.slice(from),
      ao5: rolling(values, 5).slice(from),
      ao12: rolling(values, 12).slice(from),
      good: values.filter(Number.isFinite),
    };
  }, [solves]);

  const W = 800, H = 150;
  let body;
  if (data.good.length < 2) {
    body = <div className="flex h-full items-center justify-center text-sm text-zinc-500">Complete two solves to see your progress.</div>;
  } else if (mode === "trend") {
    const shown = data.single.filter(Number.isFinite);
    const lo = Math.min(...shown, ...data.good.slice(-200));
    const hi = Math.max(...shown, ...data.good.slice(-200));
    const pad = (hi - lo) * 0.08 || 500;
    const x = (i: number) => (data.single.length < 2 ? W / 2 : (i / (data.single.length - 1)) * W);
    const y = (v: number) => H - ((v - lo + pad) / (hi - lo + 2 * pad)) * H;
    const path = (arr: (number | null)[]) => {
      let pen = false;
      return arr.map((v, i) => {
        if (v === null || !Number.isFinite(v)) { pen = false; return ""; }
        const cmd = `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
        return cmd;
      }).join("");
    };
    body = (
      <>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible">
          {[0.25, 0.5, 0.75].map((k) => <line key={k} x1="0" x2={W} y1={H * k} y2={H * k} stroke="#ffffff10" vectorEffect="non-scaling-stroke" />)}
          {([[data.single, "#71717a", 1], [data.ao5, "#bef264", 2], [data.ao12, "#38bdf8", 2]] as const).map(([d, c, w]) => (
            <path key={c} d={path(d)} fill="none" stroke={c} strokeWidth={w} vectorEffect="non-scaling-stroke" />
          ))}
          {data.single.map((v, i) => Number.isFinite(v) && (
            <path key={i} d={`M${x(i)},${y(v)}h0.01`} stroke="#d4d4d8" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke">
              <title>{`#${data.from + i + 1}: ${formatTime(v, decimals)}`}</title>
            </path>
          ))}
        </svg>
        <span className="absolute left-0 top-0 font-mono text-[10px] text-zinc-500">{formatTime(hi, 2)}</span>
        <span className="absolute bottom-0 left-0 font-mono text-[10px] text-zinc-500">{formatTime(lo, 2)}</span>
      </>
    );
  } else {
    const lo = Math.min(...data.good), hi = Math.max(...data.good);
    const bins = Math.min(20, Math.max(5, Math.ceil(Math.sqrt(data.good.length))));
    const width = (hi - lo) / bins || 1;
    const counts = new Array<number>(bins).fill(0);
    for (const v of data.good) counts[Math.min(bins - 1, Math.floor((v - lo) / width))]++;
    const top = Math.max(...counts);
    body = (
      <div className="flex h-full items-end gap-1">
        {counts.map((c, i) => (
          <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${formatTime(lo + i * width)} to ${formatTime(lo + (i + 1) * width)}: ${c}`}>
            <span className="font-mono text-[10px] text-zinc-400">{c || ""}</span>
            <div className="w-full rounded-t bg-lime-300/70" style={{ height: `${(c / top) * 70}%` }} />
            <span className="hidden font-mono text-[9px] text-zinc-500 sm:block">{formatTime(lo + i * width, 1)}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="label">{mode === "trend" ? "Progress, last 200" : "Time distribution"}</h2>
        <div className="flex items-center gap-3 text-[11px] text-zinc-400">
          {mode === "trend" && <><span><i className="key bg-zinc-400" />single</span><span><i className="key bg-lime-300" />ao5</span><span><i className="key bg-sky-400" />ao12</span></>}
          <div className="seg">
            <button className={mode === "trend" ? "on" : ""} onClick={() => setMode("trend")}>Trend</button>
            <button className={mode === "dist" ? "on" : ""} onClick={() => setMode("dist")}>Distribution</button>
          </div>
        </div>
      </div>
      <div className="relative h-[150px]">{body}</div>
    </section>
  );
});

