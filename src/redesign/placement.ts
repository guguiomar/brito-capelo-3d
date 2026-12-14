import type { Side } from "../App";

// Renderer-agnostic wall-segment candidate for hanging art. Each engine derives its own
// candidates from whatever wall representation it already builds (schematic box walls for
// the canvas engine, precise door-aware wall boxes for the three.js POV scene), then this
// shared picker decides WHERE art goes so both renderers agree on placement.
export type WallCandidate = { roomId: string; x0: number; z0: number; x1: number; z1: number; side: Side };
export type FramePlacement = { roomId: string; cx: number; cz: number; side: Side; width: number; height: number };

const MIN_LEN = 1.1;
const END_INSET = 0.18;
const MAX_PER_ROOM = 2;

function segLen(c: WallCandidate): number {
  return c.side === "N" || c.side === "S" ? c.x1 - c.x0 : c.z1 - c.z0;
}

/** Picks up to `maxTotal` wall segments for framed art: longest segments first, capped per room. */
export function pickFramePlacements(candidates: WallCandidate[], maxTotal: number): FramePlacement[] {
  const usable = candidates.filter((c) => segLen(c) >= MIN_LEN);
  usable.sort((a, b) => segLen(b) - segLen(a));
  const perRoom = new Map<string, number>();
  const out: FramePlacement[] = [];
  for (const c of usable) {
    if (out.length >= maxTotal) break;
    const n = perRoom.get(c.roomId) ?? 0;
    if (n >= MAX_PER_ROOM) continue;
    const len = segLen(c);
    const width = Math.min(1.1, Math.max(0.6, len * 0.42));
    const height = width * (0.8 + ((out.length * 37) % 10) / 50); // slight deterministic variety
    if (c.side === "N" || c.side === "S") {
      const cx = (c.x0 + c.x1) / 2;
      if (cx - width / 2 < c.x0 + END_INSET || cx + width / 2 > c.x1 - END_INSET) continue;
      out.push({ roomId: c.roomId, cx, cz: c.z0, side: c.side, width, height });
    } else {
      const cz = (c.z0 + c.z1) / 2;
      if (cz - width / 2 < c.z0 + END_INSET || cz + width / 2 > c.z1 - END_INSET) continue;
      out.push({ roomId: c.roomId, cx: c.x0, cz, side: c.side, width, height });
    }
    perRoom.set(c.roomId, n + 1);
  }
  return out;
}

export function seedFor(roomId: string, index: number): number {
  let h = 2166136261 ^ index * 16777619;
  for (let i = 0; i < roomId.length; i++) h = (h ^ roomId.charCodeAt(i)) * 16777619 | 0;
  return h >>> 0;
}
