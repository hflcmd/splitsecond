import { useCallback, useEffect, useRef, useState } from "react";
import { formatTime, type Penalty } from "./stats";
import type { Settings } from "./store";

export type Phase = "idle" | "inspecting" | "running";
export type Hold = "none" | "holding" | "ready";

export interface Finished {
  ms: number;
  penalty: Penalty;
  splits?: number[];
  inspectionMs?: number;
  dispatchDelay: number;
}

interface Options {
  settings: Settings;
  inspection: boolean;
  /** false while a scramble is generating or a dialog is open */
  enabled: boolean;
  idleText: string;
  onFinish: (f: Finished) => void;
}

const SPLIT_DEBOUNCE = 150;

/**
 * All timing is derived from Event.timeStamp (same monotonic clock as performance.now),
 * so main-thread delays between the physical input and the handler never affect results.
 */
export function useTimer(opts: Options) {
  const o = useRef(opts);
  o.current = opts;
  const [view, setView] = useState<{ phase: Phase; hold: Hold; split: number }>({ phase: "idle", hold: "none", split: 0 });
  const display = useRef<HTMLDivElement>(null);
  const t = useRef({
    phase: "idle" as Phase,
    hold: "none" as Hold,
    pressAt: 0,
    startAt: 0,
    inspectAt: 0,
    inspectionMs: undefined as number | undefined,
    penalty: "ok" as Penalty,
    splits: [] as number[],
    holdTimer: 0,
    raf: 0,
    spoken: 0,
  });

  const sync = useCallback(() => {
    const s = t.current;
    setView({ phase: s.phase, hold: s.hold, split: s.splits.length });
  }, []);

  const paint = useCallback(() => {
    const s = t.current;
    const el = display.current;
    if (!el) return;
    const { settings, idleText } = o.current;
    if (s.phase === "running") {
      el.textContent = settings.hideTime ? "solve" : formatTime(performance.now() - s.startAt, settings.decimals);
    } else if (s.phase === "inspecting") {
      const e = performance.now() - s.inspectAt;
      el.textContent = e >= 17000 ? "DNF" : e >= 15000 ? "+2" : String(Math.ceil((15000 - e) / 1000));
      const call = e >= 12000 ? 12 : e >= 8000 ? 8 : 0;
      if (settings.voice && call > s.spoken && "speechSynthesis" in window) {
        s.spoken = call;
        speechSynthesis.speak(new SpeechSynthesisUtterance(call === 8 ? "8 seconds" : "12 seconds"));
      }
    } else {
      el.textContent = s.hold === "ready" && !o.current.inspection ? formatTime(0, settings.decimals) : idleText;
    }
  }, []);

  const loop = useCallback(() => {
    paint();
    if (t.current.phase !== "idle") t.current.raf = requestAnimationFrame(loop);
  }, [paint]);

  const cancelHold = useCallback(() => {
    clearTimeout(t.current.holdTimer);
    t.current.hold = "none";
    sync();
    paint();
  }, [sync, paint]);

  const abort = useCallback(() => {
    cancelAnimationFrame(t.current.raf);
    t.current.phase = "idle";
    cancelHold();
  }, [cancelHold]);

  const press = useCallback((ts: number) => {
    const s = t.current;
    if (s.phase === "running" || s.hold !== "none") return;
    const { settings, inspection, enabled } = o.current;
    if (!enabled) return;
    s.pressAt = ts;
    // Starting inspection needs no hold; starting the solve does.
    const need = s.phase === "idle" && inspection ? 0 : settings.holdMs;
    s.hold = need ? "holding" : "ready";
    if (need)
      s.holdTimer = window.setTimeout(() => {
        s.hold = "ready";
        sync();
        paint();
      }, need);
    sync();
    paint();
  }, [sync, paint]);

  const release = useCallback((ts: number) => {
    const s = t.current;
    if (s.hold === "none") return;
    const { settings, inspection } = o.current;
    const toInspect = s.phase === "idle" && inspection;
    const armed = toInspect || ts - s.pressAt >= settings.holdMs;
    clearTimeout(s.holdTimer);
    s.hold = "none";
    if (armed && toInspect) {
      s.phase = "inspecting";
      s.inspectAt = ts;
      s.spoken = 0;
      cancelAnimationFrame(s.raf);
      loop();
    } else if (armed) {
      s.inspectionMs = s.phase === "inspecting" ? ts - s.inspectAt : undefined;
      // WCA A3a/A3d: over 15 s is +2, over 17 s is DNF.
      const i = s.inspectionMs ?? 0;
      s.penalty = i > 17000 ? "dnf" : i > 15000 ? "+2" : "ok";
      s.phase = "running";
      s.startAt = ts;
      s.splits = [];
      cancelAnimationFrame(s.raf);
      loop();
    }
    sync();
    paint();
  }, [loop, sync, paint]);

  /** A key press or touch while running: records a split, or stops the timer. */
  const hit = useCallback((ts: number, forceDnf = false) => {
    const s = t.current;
    if (s.phase !== "running") return;
    const elapsed = ts - s.startAt;
    if (!forceDnf && s.splits.length < o.current.settings.phases - 1) {
      if (elapsed - (s.splits.at(-1) ?? 0) >= SPLIT_DEBOUNCE) {
        s.splits.push(elapsed);
        sync();
      }
      return;
    }
    cancelAnimationFrame(s.raf);
    s.phase = "idle";
    if (display.current) display.current.textContent = formatTime(elapsed, o.current.settings.decimals);
    o.current.onFinish({
      ms: elapsed,
      penalty: forceDnf ? "dnf" : s.penalty,
      splits: s.splits.length ? [...s.splits] : undefined,
      inspectionMs: s.inspectionMs,
      dispatchDelay: performance.now() - ts,
    });
    sync();
  }, [sync]);

  useEffect(() => {
    const down = new Set<string>();
    const typing = (e: KeyboardEvent) => (e.target as HTMLElement).closest?.("input, textarea, select, dialog");
    const isTrigger = (code: string) =>
      o.current.settings.keys === "space" ? code === "Space" : code === "ControlLeft" || code === "ControlRight";

    const keydown = (e: KeyboardEvent) => {
      const s = t.current;
      if (s.phase === "running") {
        e.preventDefault();
        if (!e.repeat) hit(e.timeStamp, e.code === "Escape");
        return;
      }
      if (typing(e)) return;
      if (e.code === "Escape") return abort();
      if (!isTrigger(e.code) || e.altKey || e.metaKey) return;
      e.preventDefault();
      down.add(e.code);
      if (e.repeat) return;
      if (o.current.settings.keys === "space" || (down.has("ControlLeft") && down.has("ControlRight"))) press(e.timeStamp);
    };
    const keyup = (e: KeyboardEvent) => {
      down.delete(e.code);
      if (!isTrigger(e.code) || typing(e)) return;
      e.preventDefault();
      release(e.timeStamp);
    };
    const blur = () => {
      down.clear();
      if (t.current.hold !== "none") cancelHold();
    };
    window.addEventListener("keydown", keydown, true);
    window.addEventListener("keyup", keyup, true);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", keydown, true);
      window.removeEventListener("keyup", keyup, true);
      window.removeEventListener("blur", blur);
    };
  }, [press, release, hit, abort, cancelHold]);

  useEffect(() => {
    if (t.current.phase === "idle") paint();
  }, [opts.idleText, opts.settings, opts.inspection, view, paint]);

  return { ...view, display, press, release, hit, abort, cancelHold };
}
