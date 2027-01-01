import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CubeScene } from "../three/CubeScene";
import { FACES, netState, parseMove, type Face } from "../lib/cube";
import { Icon } from "./Icons";

interface Props {
  size: number;
  moves: string[];
  /** number of scramble moves applied to the model */
  step: number;
  onStep: (n: number) => void;
  paused?: boolean;
}

export function CubeViewer({ size, moves, step, onStep, paused = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<CubeScene | null>(null);
  const shown = useRef({ step: -1, moves: [] as string[], size: 0 });
  const [playing, setPlaying] = useState(false);
  const [modified, setModified] = useState(false);
  const [tab, setTab] = useState<"3d" | "net">("3d");
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    try {
      scene.current = new CubeScene(host.current!);
    } catch {
      setUnsupported(true);
      setTab("net");
      return;
    }
    scene.current.onUserTurn = () => {
      setModified(true);
      setPlaying(false);
    };
    shown.current = { step: -1, moves: [], size: 0 };
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const restore = useCallback(() => {
    scene.current?.setState(size, moves.slice(0, step));
    setModified(false);
  }, [size, moves, step]);

  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    const prev = shown.current;
    const same = prev.moves === moves && prev.size === size && !modified;
    shown.current = { step, moves, size };
    if (same && prev.step === step) return;
    if (same && Math.abs(step - prev.step) === 1) {
      const forward = step > prev.step;
      const t = parseMove(moves[forward ? prev.step : step], size)!;
      s.animate(forward ? t : { ...t, q: -t.q }, playing ? 230 : 280);
    } else {
      s.setState(size, moves.slice(0, step));
      setModified(false);
    }
    // `modified` is read only to decide whether an incremental animation is valid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, moves, step]);

  useEffect(() => {
    if (!scene.current) return;
    scene.current.paused = paused;
    scene.current.invalidate();
    if (paused) setPlaying(false);
  }, [paused]);

  useEffect(() => {
    if (!playing) return;
    if (step >= moves.length) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => onStep(step + 1), step === 0 ? 150 : size > 4 ? 250 : 420);
    return () => clearTimeout(id);
  }, [playing, step, moves, onStep, size]);

  const net = useMemo(() => netState(size, moves.slice(0, step)), [size, moves, step]);
  const go = (n: number) => {
    setPlaying(false);
    onStep(Math.max(0, Math.min(moves.length, n)));
    if (modified) restore();
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-3">
        <h2 className="label">Scrambled state</h2>
        <div className="seg">
          {(["3d", "net"] as const).map((k) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)} disabled={k === "3d" && unsupported}>
              {k === "3d" ? "3D" : "Net"}
            </button>
          ))}
        </div>
      </div>
      <div className="relative min-h-[290px] flex-1">
        <div ref={host} className={`absolute inset-0 ${tab === "3d" ? "" : "invisible"}`} />
        {tab === "net" && (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="grid w-full max-w-[340px] grid-cols-4 gap-1.5">
              {(["", "U", "", "", "L", "F", "R", "B", "", "D", "", ""] as (Face | "")[]).map((f, i) =>
                f ? (
                  <div key={i} className="grid aspect-square gap-px" style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }} aria-label={`${f} face`}>
                    {net[f].map((c, j) => (
                      <span key={j} className="rounded-[1px]" style={{ background: c }} />
                    ))}
                  </div>
                ) : (
                  <div key={i} />
                ),
              )}
            </div>
          </div>
        )}
        {modified && tab === "3d" && (
          <button className="btn absolute left-1/2 top-2 -translate-x-1/2 border-amber-400/40 text-amber-200" onClick={restore}>
            Cube turned by hand. Restore scramble
          </button>
        )}
        {tab === "3d" && (
          <button className="icon-btn absolute bottom-2 right-3" onClick={() => scene.current?.resetView()} title="Reset view">
            <Icon name="target" />
          </button>
        )}
      </div>
      <div className="space-y-2 border-t border-white/5 px-4 py-3">
        <div className="flex items-center gap-1">
          <button className="icon-btn" title="Solved state" onClick={() => go(0)}><Icon name="first" /></button>
          <button className="icon-btn" title="Previous move" onClick={() => go(step - 1)}><Icon name="prev" /></button>
          <button
            className="icon-btn bg-white/10"
            title={playing ? "Pause" : "Play scramble"}
            onClick={() => {
              if (modified) restore();
              if (!playing && step >= moves.length) onStep(0);
              setPlaying(!playing);
            }}
          >
            <Icon name={playing ? "pause" : "play"} />
          </button>
          <button className="icon-btn" title="Next move" onClick={() => go(step + 1)}><Icon name="next" /></button>
          <button className="icon-btn" title="Full scramble" onClick={() => go(moves.length)}><Icon name="last" /></button>
          <input
            type="range"
            aria-label="Scramble position"
            className="ml-2 min-w-0 flex-1 accent-lime-300"
            min={0}
            max={moves.length}
            value={step}
            onChange={(e) => go(Number(e.target.value))}
            onPointerUp={(e) => e.currentTarget.blur()}
          />
          <span className="w-14 text-right font-mono text-xs text-zinc-400">{step}/{moves.length}</span>
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-500">
          Hold <b style={{ color: FACES.U.color }}>white</b> on top and <b style={{ color: FACES.F.color }}>green</b> in front.
          Drag the background to orbit, drag a sticker to turn its layer, scroll to zoom.
        </p>
      </div>
    </div>
  );
}
