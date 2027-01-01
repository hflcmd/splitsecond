import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Data, Settings } from "../lib/store";
import { formatSolve, formatTime, type Penalty, type Solve } from "../lib/stats";
import { Icon } from "./Icons";

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(92vw,520px)] rounded-2xl border border-white/10 bg-[#14161c] p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="max-h-[85vh] overflow-auto p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function phaseNames(count: number, blind: boolean): string[] {
  if (blind && count === 2) return ["Memo", "Execution"];
  if (!blind && count === 4) return ["Cross", "F2L", "OLL", "PLL"];
  return Array.from({ length: count }, (_, i) => `Phase ${i + 1}`);
}

export function Splits({ solve, blind, decimals }: { solve: Solve; blind: boolean; decimals: number }) {
  if (!solve.splits) return null;
  const marks = [0, ...solve.splits, solve.ms];
  const names = phaseNames(marks.length - 1, blind);
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {names.map((n, i) => (
        <div key={n} className="rounded-lg bg-white/5 px-3 py-1.5 text-center">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">{n}</div>
          <div className="font-mono text-sm">{formatTime(marks[i + 1] - marks[i], decimals)}</div>
          <div className="text-[10px] text-zinc-500">{Math.round(((marks[i + 1] - marks[i]) / solve.ms) * 100)}%</div>
        </div>
      ))}
    </div>
  );
}

export function SolveDialog(props: {
  solve: Solve;
  number: number;
  blind: boolean;
  decimals: number;
  onClose: () => void;
  onPenalty: (p: Penalty) => void;
  onComment: (c: string) => void;
  onDelete: () => void;
  onReplay: () => void;
}) {
  const { solve } = props;
  return (
    <Dialog title={`Solve ${props.number}`} onClose={props.onClose}>
      <p className="text-center font-mono text-5xl font-semibold tabular-nums">{formatSolve(solve, 3)}</p>
      <p className="mt-2 text-center text-xs text-zinc-500">
        {new Date(solve.date).toLocaleString()}
        {solve.inspectionMs !== undefined && `, inspection ${(solve.inspectionMs / 1000).toFixed(2)} s`}
      </p>
      <div className="mt-3"><Splits solve={solve} blind={props.blind} decimals={props.decimals} /></div>
      <p className="mt-4 rounded-lg bg-black/40 p-3 font-mono text-sm leading-relaxed">{solve.scramble}</p>
      <input className="field mt-3 w-full" placeholder="Comment (reconstruction, case, lockups)" value={solve.comment ?? ""} onChange={(e) => props.onComment(e.target.value)} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="seg">
          {(["ok", "+2", "dnf"] as Penalty[]).map((p) => (
            <button key={p} className={solve.penalty === p ? "on" : ""} onClick={() => props.onPenalty(p)}>{p.toUpperCase()}</button>
          ))}
        </div>
        <button className="btn" onClick={props.onReplay}><Icon name="play" />Replay scramble</button>
        <button className="btn ml-auto text-red-300" onClick={props.onDelete}><Icon name="trash" />Delete</button>
      </div>
    </Dialog>
  );
}

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <label className="flex items-center justify-between gap-4 border-t border-white/5 py-3">
      <span>
        <span className="block text-sm">{title}</span>
        <span className="block text-xs text-zinc-500">{hint}</span>
      </span>
      {children}
    </label>
  );
}

function download(name: string, text: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function validData(d: Data): boolean {
  return (
    Array.isArray(d?.sessions) && d.sessions.length > 0 && d.sessions.some((s) => s.id === d.active) &&
    d.sessions.every((s) => typeof s.name === "string" && typeof s.event === "string" && Array.isArray(s.solves) &&
      s.solves.every((v) => Number.isFinite(v.ms) && typeof v.scramble === "string" && ["ok", "+2", "dnf"].includes(v.penalty)))
  );
}

export function SettingsDialog({ settings, set, data, setData, onClose }: {
  settings: Settings;
  set: (s: Settings) => void;
  data: Data;
  setData: (d: Data) => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState("");
  const patch = (p: Partial<Settings>) => set({ ...settings, ...p });
  const check = (k: "inspection" | "voice" | "hideTime" | "brightTimer") => (
    <input type="checkbox" className="h-5 w-5 accent-lime-300" checked={settings[k]} onChange={(e) => patch({ [k]: e.target.checked })} />
  );
  const csv = () => {
    const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = data.sessions.flatMap((s) => s.solves.map((v, i) =>
      [q(s.name), s.event, i + 1, formatSolve(v, 3), Math.round(v.ms), v.penalty, new Date(v.date).toISOString(), q(v.scramble), q(v.comment ?? "")].join(",")));
    download("solves.csv", ["session,event,number,time,raw_ms,penalty,date,scramble,comment", ...rows].join("\n"), "text/csv");
  };
  return (
    <Dialog title="Settings" onClose={onClose}>
      <Row title="WCA inspection" hint="15 s, +2 after 15, DNF after 17. Off for blindfolded.">{check("inspection")}</Row>
      <Row title="Voice calls" hint="Announces 8 and 12 seconds">{check("voice")}</Row>
      <Row title="Hold before start" hint="How long the trigger must be held">
        <select className="field" value={settings.holdMs} onChange={(e) => patch({ holdMs: Number(e.target.value) })}>
          <option value={0}>None</option><option value={150}>0.15 s</option><option value={300}>0.30 s</option><option value={550}>0.55 s (Stackmat)</option>
        </select>
      </Row>
      <Row title="Start trigger" hint="Any key stops the timer. Touch also works.">
        <select className="field" value={settings.keys} onChange={(e) => patch({ keys: e.target.value as Settings["keys"] })}>
          <option value="space">Space bar</option><option value="ctrl">Both Ctrl keys</option>
        </select>
      </Row>
      <Row title="Display precision" hint="Results and averages follow WCA hundredths">
        <select className="field" value={settings.decimals} onChange={(e) => patch({ decimals: Number(e.target.value) as 2 | 3 })}>
          <option value={2}>0.01 s</option><option value={3}>0.001 s</option>
        </select>
      </Row>
      <Row title="Multi-phase splits" hint="Each key press records a phase, the last one stops">
        <select className="field" value={settings.phases} onChange={(e) => patch({ phases: Number(e.target.value) })}>
          <option value={1}>Off</option><option value={2}>2 phases</option><option value={3}>3 phases</option><option value={4}>4 phases (CFOP)</option>
        </select>
      </Row>
      <Row title="Hide time while solving" hint="Avoid watching the clock">{check("hideTime")}</Row>
      <Row title="Bright screen while solving" hint="Floods the screen with white while the timer runs, to illuminate your cube in dark rooms">{check("brightTimer")}</Row>
      <div className="flex flex-wrap gap-2 border-t border-white/5 pt-4">
        <button className="btn" onClick={() => download("splitsecond-backup.json", JSON.stringify(data), "application/json")}>Export backup</button>
        <button className="btn" onClick={csv}>Export CSV</button>
        <label className="btn cursor-pointer">
          Import backup
          <input type="file" accept=".json,application/json" className="sr-only" onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              const d = JSON.parse(await file.text()) as Data;
              if (!validData(d)) throw new Error();
              if (confirm("Replace all current sessions with this backup?")) { setData(d); setMessage("Backup imported."); }
            } catch {
              setMessage("That file is not a valid backup.");
            }
          }} />
        </label>
      </div>
      {message && <p className="mt-2 text-sm text-lime-300" role="status">{message}</p>}
      <p className="mt-4 text-xs leading-relaxed text-zinc-500">
        Shortcuts: Alt+1 OK, Alt+2 +2, Alt+3 DNF, Alt+Z delete last, Alt+Right next scramble, Alt+Left previous scramble, Esc cancels inspection or ends a solve as DNF.
        Accuracy is limited by your keyboard's polling interval (usually 1 to 8 ms) and the browser's clock resolution.
      </p>
    </Dialog>
  );
}
