import { useEffect, useState } from "react";
import type { EventId } from "./events";
import type { Solve } from "./stats";

export interface Session {
  id: string;
  name: string;
  event: EventId;
  solves: Solve[];
}
export interface Data {
  sessions: Session[];
  active: string;
}
export interface Settings {
  inspection: boolean;
  voice: boolean;
  holdMs: number;
  keys: "space" | "ctrl";
  decimals: 2 | 3;
  hideTime: boolean;
  phases: number;
  brightTimer: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  inspection: true,
  voice: false,
  holdMs: 300,
  keys: "space",
  decimals: 2,
  hideTime: false,
  phases: 1,
  brightTimer: false,
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const DEFAULT_DATA: Data = {
  sessions: [{ id: "default", name: "Session 1", event: "333", solves: [] }],
  active: "default",
};

export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return initial;
      const parsed = JSON.parse(raw);
      return { ...initial, ...parsed };
    } catch {
      return initial;
    }
  });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [key, value]);
  return [value, setValue, failed] as const;
}
