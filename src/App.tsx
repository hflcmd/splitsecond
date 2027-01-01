import { useCallback, useEffect, useRef, useState } from "react";
import { CubeViewer } from "./components/CubeViewer";
import { Chart, SolveList, StatsPanel } from "./components/Panels";
import { SettingsDialog, SolveDialog, Splits, phaseNames } from "./components/Dialogs";
import { Icon, Logo } from "./components/Icons";
import { EVENTS, eventInfo, type EventId } from "./lib/events";
import { nextScramble } from "./lib/scramble";
import { parseMove, splitScramble } from "./lib/cube";
import { average, formatSolve, formatTime, mean, result, type Penalty, type Solve } from "./lib/stats";
import { DEFAULT_DATA, DEFAULT_SETTINGS, uid, useStored, type Session } from "./lib/store";
import { useTimer, type Finished } from "./lib/useTimer";

interface History { list: string[]; i: number }

export default function App() {
  const [data, setData, saveFailed] = useStored("splitsecond.data", DEFAULT_DATA);
  const [settings, setSettings] = useStored("splitsecond.settings", DEFAULT_SETTINGS);
  const session = data.sessions.find((s) => s.id === data.active) ?? data.sessions[0];
  const event = eventInfo(session.event);
  const solves = session.solves;
  const last = solves.at(-1);

  const [scrambles, setScrambles] = useState<Partial<Record<EventId, History>>>({});
  const [pending, setPending] = useState<Partial<Record<EventId, boolean>>>({});
  const [failed, setFailed] = useState<Partial<Record<EventId, boolean>>>({});
  const requested = useRef(new Set<EventId>());
  const history = scrambles[event.id];
  const loading = !!pending[event.id];
  const scramble = loading ? "" : history?.list[history.i] ?? "";

  const generate = useCallback((id: EventId) => {
    if (requested.current.has(id)) return;
    requested.current.add(id);
    setPending((p) => ({ ...p, [id]: true }));
    setFailed((p) => ({ ...p, [id]: false }));
    nextScramble(id)
      .then((text) => setScrambles((s) => {
        const list = [...(s[id]?.list ?? []), text].slice(-50);
        return { ...s, [id]: { list, i: list.length - 1 } };
      }))
      .catch((e) => {
        console.error(e);
        setFailed((p) => ({ ...p, [id]: true }));
      })
      .finally(() => {
        requested.current.delete(id);
        setPending((p) => ({ ...p, [id]: false }));
      });
  }, []);

  useEffect(() => {
    if (!scrambles[event.id] && !pending[event.id] && !failed[event.id]) generate(event.id);
  }, [event.id, scrambles, pending, failed, generate]);

  const forward = () => {
    if (loading) return;
    if (history && history.i < history.list.length - 1) setScrambles((s) => ({ ...s, [event.id]: { ...history, i: history.i + 1 } }));
    else generate(event.id);
  };
  const back = () => history && history.i > 0 && setScrambles((s) => ({ ...s, [event.id]: { ...history, i: history.i - 1 } }));

  // 3D model: the scramble, or an older one being replayed
  const [replay, setReplay] = useState<string | null>(null);
  const [moves, setMoves] = useState<string[]>([]);
  const [step, setStep] = useState(0);
  const modelText = replay ?? scramble;
  useEffect(() => {
    const m = splitScramble(modelText);
    setMoves(m);
    setStep(m.length);
  }, [modelText, event.size]);
  useEffect(() => setReplay(null), [scramble, session.id]);

  const [openId, setOpenId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [editError, setEditError] = useState("");
  const [deleted, setDeleted] = useState<{ solve: Solve; index: number; session: string } | null>(null);
  const [notice, setNotice] = useState<{ pb: boolean; delay: number } | null>(null);
  const [copied, setCopied] = useState(false);

  const updateSession = useCallback((fn: (s: Session) => Session, id?: string) => {
    setData((d) => ({ ...d, sessions: d.sessions.map((s) => (s.id === (id ?? d.active) ? fn(s) : s)) }));
  }, [setData]);
  const patchSolve = (id: string, p: Partial<Solve>) => updateSession((s) => ({ ...s, solves: s.solves.map((v) => (v.id === id ? { ...v, ...p } : v)) }));
  const remove = (id: string) => {
    const index = solves.findIndex((v) => v.id === id);
    if (index < 0) return;
    setDeleted({ solve: solves[index], index, session: session.id });
    updateSession((s) => ({ ...s, solves: s.solves.filter((v) => v.id !== id) }));
    setOpenId(null);
    setNotice(null);
  };
  const undo = () => {
    if (!deleted) return;
    updateSession((s) => ({ ...s, solves: [...s.solves.slice(0, deleted.index), deleted.solve, ...s.solves.slice(deleted.index)] }), deleted.session);
    setDeleted(null);
  };
  useEffect(() => {
    if (!deleted) return;
    const id = setTimeout(() => setDeleted(null), 6000);
    return () => clearTimeout(id);
  }, [deleted]);

  const onFinish = ({ dispatchDelay, ...f }: Finished) => {
    const solve: Solve = { id: uid(), date: Date.now(), scramble, ...f };
    const best = Math.min(...solves.map(result));
    setNotice({ pb: solves.length > 0 && result(solve) < best, delay: dispatchDelay });
    updateSession((s) => ({ ...s, solves: [...s.solves, solve] }));
    generate(event.id);
  };

  const dialogOpen = showSettings || openId !== null || editing !== null;
  const inspection = settings.inspection && !event.blind;
  const timer = useTimer({
    settings,
    inspection,
    enabled: !!scramble && !dialogOpen,
    idleText: last ? formatSolve(last, settings.decimals) : formatTime(0, settings.decimals),
    onFinish,
  });
  const focus = timer.phase !== "idle" || timer.hold !== "none";
  const bright = settings.brightTimer && timer.phase === "running";

  const shortcuts = useRef<(e: KeyboardEvent) => void>(() => {});
  shortcuts.current = (e) => {
    if (!e.altKey || focus || dialogOpen) return;
    const pen: Record<string, Penalty> = { Digit1: "ok", Digit2: "+2", Digit3: "dnf" };
    if (pen[e.code] && last) patchSolve(last.id, { penalty: pen[e.code] });
    else if (e.code === "KeyZ" && last) remove(last.id);
    else if (e.code === "ArrowRight") forward();
    else if (e.code === "ArrowLeft") back();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => shortcuts.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const setEvent = (id: EventId) => {
    setNotice(null);
    // Each session holds one event: reuse a matching or empty session, otherwise make one.
    setData((d) => {
      const current = d.sessions.find((s) => s.id === d.active)!;
      if (current.event === id) return d;
      const match = d.sessions.find((s) => s.event === id);
      if (match) return { ...d, active: match.id };
      if (!current.solves.length) return { ...d, sessions: d.sessions.map((s) => (s === current ? { ...s, event: id } : s)) };
      const s: Session = { id: uid(), name: `${eventInfo(id).short} session`, event: id, solves: [] };
      return { sessions: [...d.sessions, s], active: s.id };
    });
  };
  const newSession = () => {
    const s: Session = { id: uid(), name: `Session ${data.sessions.length + 1}`, event: event.id, solves: [] };
    setData((d) => ({ sessions: [...d.sessions, s], active: s.id }));
  };
  const renameSession = () => {
    const name = prompt("Session name", session.name)?.trim();
    if (name) updateSession((s) => ({ ...s, name }));
  };
  const deleteSession = () => {
    if (data.sessions.length < 2 || !confirm(`Delete "${session.name}" and its ${solves.length} solves?`)) return;
    setData((d) => {
      const rest = d.sessions.filter((s) => s.id !== session.id);
      return { sessions: rest, active: rest[0].id };
    });
  };

  const submitCustom = () => {
    const list = splitScramble(editing!.replace(/[’‘]/g, "'"));
    const bad = list.find((m) => {
      const t = parseMove(m, event.size);
      return !t || t.min < 1 - event.size || t.max > event.size - 1;
    });
    if (!list.length || bad) return setEditError(bad ? `"${bad}" is not a valid ${event.short} move.` : "Enter at least one move.");
    const items = [...(history?.list ?? []), list.join(" ")];
    setScrambles((s) => ({ ...s, [event.id]: { list: items, i: items.length - 1 } }));
    setEditing(null);
  };

  const opened = solves.findIndex((s) => s.id === openId);
  const values = solves.map(result);
  const ao = (n: number) => (values.length >= n ? formatTime(n === 3 ? mean(values.slice(-n)) : average(values.slice(-n))) : "-");

  const color = bright ? "text-zinc-900" : timer.hold === "holding" ? "text-red-400" : timer.hold === "ready" ? "text-lime-300" : timer.phase === "inspecting" ? "text-amber-300" : "text-zinc-50";
  const trigger = settings.keys === "space" ? "Space" : "both Ctrl keys";
  const hint =
    timer.phase === "running"
      ? settings.phases > 1 ? `Split: ${phaseNames(settings.phases, !!event.blind)[timer.split]}` : "Press any key or tap to stop"
      : timer.hold === "holding" ? "Keep holding"
      : timer.hold === "ready" ? (timer.phase === "idle" && inspection ? "Release to begin inspection" : "Release to start")
      : timer.phase === "inspecting" ? `Inspecting. Hold ${trigger} to get ready`
      : loading || !scramble ? "Preparing scramble"
      : inspection ? `Press ${trigger} to inspect` : `Hold ${trigger}, release to start`;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1800px] flex-col gap-3 p-3 sm:p-4">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex items-center gap-3">
          <Logo />
          <div>
            <h1 className="text-lg font-bold leading-none tracking-tight">Splitsecond</h1>
            <p className="text-[11px] text-zinc-500">Precision speedcubing timer</p>
          </div>
        </div>
        <nav className="seg order-last w-full flex-wrap justify-center lg:order-none lg:w-auto" aria-label="Event">
          {EVENTS.map((e) => (
            <button key={e.id} title={e.name} className={e.id === event.id ? "on" : ""} onClick={(ev) => { ev.currentTarget.blur(); setEvent(e.id); }}>{e.short}</button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <select className="field max-w-[190px]" aria-label="Session" value={session.id} onChange={(e) => { setNotice(null); setData({ ...data, active: e.target.value }); e.target.blur(); }}>
            {data.sessions.map((s) => <option key={s.id} value={s.id}>{s.name} ({eventInfo(s.event).short}, {s.solves.length})</option>)}
          </select>
          <button className="icon-btn" title="New session" onClick={newSession}><Icon name="plus" /></button>
          <button className="icon-btn" title="Rename session" onClick={renameSession}><Icon name="edit" /></button>
          <button className="icon-btn" title="Delete session" onClick={deleteSession} disabled={data.sessions.length < 2}><Icon name="trash" /></button>
          <button
            className={`icon-btn ${settings.brightTimer ? "bg-lime-300/15 text-lime-300" : ""}`}
            title={`Bright screen while solving: ${settings.brightTimer ? "On" : "Off"}`}
            aria-label="Toggle bright screen while solving"
            aria-pressed={settings.brightTimer}
            onClick={(e) => { e.currentTarget.blur(); setSettings((s) => ({ ...s, brightTimer: !s.brightTimer })); }}
          ><Icon name="sun" /></button>
          <button className="icon-btn" title="Settings" onClick={() => setShowSettings(true)}><Icon name="settings" /></button>
        </div>
      </header>

      {saveFailed && <p role="alert" className="card border-red-400/40 px-4 py-2 text-sm text-red-300">Browser storage is unavailable or full. New solves will be lost on reload; export a backup from Settings.</p>}

      <section className="card px-4 py-3" aria-label="Scramble">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h2 className="label">{event.name} scramble</h2>
          <span className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] text-zinc-400">{event.method}</span>
          <div className="ml-auto flex gap-1">
            <button className="icon-btn" title="Previous scramble (Alt+Left)" onClick={back} disabled={!history || history.i === 0}><Icon name="back" /></button>
            <button className="icon-btn" title="Enter a custom scramble" onClick={() => { setEditing(scramble); setEditError(""); }}><Icon name="edit" /></button>
            <button className="icon-btn" title="Copy scramble" disabled={!scramble} onClick={() => navigator.clipboard?.writeText(scramble).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}><Icon name="copy" /></button>
            <button className="icon-btn" title="New scramble (Alt+Right)" onClick={(e) => { e.currentTarget.blur(); forward(); }} disabled={loading}><Icon name="refresh" /></button>
          </div>
          {copied && <span role="status" className="text-xs text-lime-300">Copied</span>}
        </div>
        {editing !== null ? (
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); submitCustom(); }} onKeyDown={(e) => e.key === "Escape" && setEditing(null)}>
            <input autoFocus className="field min-w-0 flex-1 font-mono" value={editing} onChange={(e) => setEditing(e.target.value)} aria-label="Custom scramble" />
            <button className="btn">Use scramble</button>
            <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
            {editError && <p className="w-full text-sm text-red-300">{editError}</p>}
          </form>
        ) : failed[event.id] ? (
          <div className="flex items-center gap-3 text-sm text-red-300">The scramble generator failed to start in this browser.<button className="btn" onClick={() => generate(event.id)}>Retry</button></div>
        ) : !scramble ? (
          <p className="animate-pulse py-1 text-zinc-400" role="status">
            Generating a {event.method.toLowerCase()} scramble{event.size === 4 ? ". The first 4x4 scramble builds solver tables and can take a little while." : ""}
          </p>
        ) : (
          <div className={`flex max-h-40 flex-wrap justify-center gap-x-1 overflow-auto font-mono font-medium ${event.size >= 5 ? "text-sm sm:text-base" : "text-xl sm:text-2xl"}`}>
            {splitScramble(scramble).map((m, i) => (
              <button key={i} title={`Show cube after move ${i + 1}`} onClick={(e) => { e.currentTarget.blur(); setReplay(null); setStep(i + 1); }}
                className={`rounded px-1.5 py-0.5 transition-colors hover:bg-white/10 ${!replay && step === i + 1 && step < moves.length ? "bg-lime-300 !text-black" : !replay && step < moves.length && i >= step ? "text-zinc-600" : ""}`}>
                {m}
              </button>
            ))}
          </div>
        )}
      </section>

      <main className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[320px_minmax(0,1fr)_420px]">
        <div className="flex min-w-0 flex-col gap-3 lg:col-start-1 lg:row-start-1 xl:col-start-2">
          <div
            className={`select-none touch-none flex flex-col items-center justify-center px-4 py-8 text-center ${focus ? `fixed inset-0 z-50 ${bright ? "bg-white" : "bg-[#08090b]"}` : "card relative min-h-[340px] flex-1"}`}
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              if (timer.phase === "running") timer.hit(e.timeStamp);
              else timer.press(e.timeStamp);
            }}
            onPointerUp={(e) => timer.release(e.timeStamp)}
            onPointerCancel={timer.cancelHold}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div ref={timer.display} role="timer" className={`font-mono font-semibold leading-none tracking-tighter tabular-nums text-[clamp(4rem,13vw,9rem)] lg:text-[clamp(4rem,8vw,9rem)] ${color}`} />
            <p className={`mt-4 text-sm ${bright ? "text-zinc-700" : "text-zinc-400"}`}>{hint}</p>
            {!focus && (
              <div className="mt-5 space-y-3">
                <p className="font-mono text-sm text-zinc-300">mo3 {ao(3)}<span className="mx-3 text-zinc-700">|</span>ao5 {ao(5)}<span className="mx-3 text-zinc-700">|</span>ao12 {ao(12)}</p>
                {last && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <div className="seg">
                      {(["ok", "+2", "dnf"] as Penalty[]).map((p) => (
                        <button key={p} className={last.penalty === p ? "on" : ""} onClick={(e) => { e.currentTarget.blur(); patchSolve(last.id, { penalty: p }); }}>{p.toUpperCase()}</button>
                      ))}
                    </div>
                    <button className="btn" onClick={() => setOpenId(last.id)}>Details</button>
                    <button className="icon-btn" title="Delete last solve (Alt+Z)" onClick={() => remove(last.id)}><Icon name="trash" /></button>
                  </div>
                )}
                {last && <Splits solve={last} blind={!!event.blind} decimals={settings.decimals} />}
                {notice?.pb && <p className="text-sm font-semibold uppercase tracking-widest text-lime-300">New personal best</p>}
                {notice && <p className="text-[11px] text-zinc-600">Timed from the input event itself; {notice.delay.toFixed(1)} ms of processing delay excluded.</p>}
              </div>
            )}
          </div>
          <Chart solves={solves} decimals={settings.decimals} />
        </div>

        <div className="card min-h-[450px] overflow-hidden lg:col-start-2 lg:row-start-1 xl:col-start-3">
          {replay && (
            <div className="flex items-center justify-between gap-2 bg-sky-400/10 px-4 py-2 text-xs text-sky-200">
              Showing a past scramble<button className="btn" onClick={() => setReplay(null)}>Back to current</button>
            </div>
          )}
          <div className={replay ? "h-[calc(100%-46px)]" : "h-full"}>
            <CubeViewer size={event.size} moves={moves} step={step} onStep={setStep} paused={focus} />
          </div>
        </div>

        <aside className="flex min-w-0 flex-col gap-3 lg:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-start-1">
          <StatsPanel solves={solves} decimals={settings.decimals} />
          <SolveList key={session.id} solves={solves} decimals={settings.decimals} onOpen={setOpenId} />
        </aside>
      </main>

      {deleted && (
        <div role="status" className="card fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-4 bg-[#1b1e26] px-4 py-2 text-sm shadow-2xl">
          Solve deleted<button className="btn" onClick={undo}>Undo</button>
        </div>
      )}
      {showSettings && <SettingsDialog settings={settings} set={setSettings} data={data} setData={setData} onClose={() => setShowSettings(false)} />}
      {opened >= 0 && (
        <SolveDialog
          solve={solves[opened]}
          number={opened + 1}
          blind={!!event.blind}
          decimals={settings.decimals}
          onClose={() => setOpenId(null)}
          onPenalty={(p) => patchSolve(openId!, { penalty: p })}
          onComment={(comment) => patchSolve(openId!, { comment })}
          onDelete={() => remove(openId!)}
          onReplay={() => { setReplay(solves[opened].scramble); setOpenId(null); }}
        />
      )}
    </div>
  );
}
