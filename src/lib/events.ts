export type EventId = "222" | "333" | "444" | "555" | "666" | "777" | "333oh" | "333bf" | "444bf" | "555bf";

export interface EventInfo {
  id: EventId;
  name: string;
  short: string;
  size: number;
  method: string;
  blind?: boolean;
}

export const EVENTS: EventInfo[] = [
  { id: "222", name: "2x2x2 Cube", short: "2x2", size: 2, method: "Random state" },
  { id: "333", name: "3x3x3 Cube", short: "3x3", size: 3, method: "Random state" },
  { id: "444", name: "4x4x4 Cube", short: "4x4", size: 4, method: "Random state" },
  { id: "555", name: "5x5x5 Cube", short: "5x5", size: 5, method: "Random moves, 60" },
  { id: "666", name: "6x6x6 Cube", short: "6x6", size: 6, method: "Random moves, 80" },
  { id: "777", name: "7x7x7 Cube", short: "7x7", size: 7, method: "Random moves, 100" },
  { id: "333oh", name: "3x3x3 One-Handed", short: "OH", size: 3, method: "Random state" },
  { id: "333bf", name: "3x3x3 Blindfolded", short: "3BLD", size: 3, method: "Random state and orientation", blind: true },
  { id: "444bf", name: "4x4x4 Blindfolded", short: "4BLD", size: 4, method: "Random state and orientation", blind: true },
  { id: "555bf", name: "5x5x5 Blindfolded", short: "5BLD", size: 5, method: "Random moves and orientation", blind: true },
];

export const eventInfo = (id: EventId) => EVENTS.find((e) => e.id === id)!;
