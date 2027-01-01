const PATHS: Record<string, string> = {
  first: "M6 5v14M19 5l-9 7 9 7z",
  prev: "M15 5l-7 7 7 7",
  play: "M7 4.5l12 7.5-12 7.5z",
  pause: "M8 5v14M16 5v14",
  next: "M9 5l7 7-7 7",
  last: "M18 5v14M5 5l9 7-9 7z",
  target: "M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 100 6 3 3 0 000-6z",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4.500v5M8 14.500v5",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  plus: "M12 5v14M5 12h14",
  edit: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  close: "M6 6l12 12M18 6L6 18",
  refresh: "M20 11a8 8 0 10-2.3 6.3M20 4v7h-7",
  back: "M9 7l-5 5 5 5M4 12h16",
  sun: "M12 4V2M12 22v-2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41M12 8a4 4 0 100 8 4 4 0 000-8z",
};

export function Icon({ name, className = "h-4 w-4" }: { name: keyof typeof PATHS | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Logo() {
  const faces = [
    { m: "matrix(.866,-.5,.866,.5,2,9)", c: "#f4f5f2" },
    { m: "matrix(.866,.5,0,1,2,9)", c: "#00a650" },
    { m: "matrix(.866,-.5,0,1,15.86,17)", c: "#c8102e" },
  ];
  return (
    <svg viewBox="0 0 32 34" className="h-8 w-8" aria-hidden>
      {faces.map((f) => (
        <g key={f.c} transform={f.m}>
          {[0, 1, 2].flatMap((x) =>
            [0, 1, 2].map((y) => <rect key={`${x}${y}`} x={x * 5.33 + 0.4} y={y * 5.33 + 0.4} width="4.500" height="4.500" rx="0.900" fill={f.c} />),
          )}
        </g>
      ))}
    </svg>
  );
}
