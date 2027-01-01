import { wrap, type Remote } from "comlink";
// Pre-bundled by scripts/build-worker.mjs so that the single-file build works.
import workerSource from "./generated/solver-worker.js?raw";
import type { EventId } from "./events";

interface Api {
  randomScrambleStringForEvent(event: string): Promise<string>;
  setScramblePrefetchLevel(level: string): Promise<void>;
  setDebugMeasurePerf(v: boolean): Promise<void>;
}

let workerUrl = "";
function createWorker() {
  workerUrl ||= URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
  return new Worker(workerUrl);
}

interface Solver {
  api: Remote<Api>;
  /** rejects if the worker script crashes, so callers never wait forever */
  crashed: Promise<never>;
}
const workers = new Map<string, Solver>();

/** 4x4x4 gets its own worker so its long table build never blocks other events. */
function solverFor(event: EventId): Solver {
  const group = event.startsWith("444") ? "444" : "main";
  let solver = workers.get(group);
  if (!solver) {
    const worker = createWorker();
    const crashed = new Promise<never>((_, reject) => {
      worker.onerror = (e) => {
        workers.delete(group);
        worker.terminate();
        reject(new Error(e.message));
      };
    });
    crashed.catch(() => {});
    const api = wrap<Api>(worker);
    api.setScramblePrefetchLevel("none");
    api.setDebugMeasurePerf(false);
    solver = { api, crashed };
    workers.set(group, solver);
  }
  return solver;
}

const buffer = new Map<EventId, Promise<string>>();

function generate(event: EventId): Promise<string> {
  const { api, crashed } = solverFor(event);
  const p = Promise.race([api.randomScrambleStringForEvent(event), crashed]);
  p.catch(() => buffer.delete(event));
  return p;
}

/** Returns a fresh scramble and immediately prepares the following one. */
export function nextScramble(event: EventId): Promise<string> {
  const current = buffer.get(event) ?? generate(event);
  buffer.delete(event);
  current.then(() => {
    if (!buffer.has(event)) buffer.set(event, generate(event));
  }, () => {});
  return current;
}
