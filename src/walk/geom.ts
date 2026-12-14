import type { Rect, Room, Side, Seg } from "../App";
import { edgeSegs, bbox, biggest } from "../App";

export const WALL_H = 2.65;
export const PARAPET_H = 1.0;
export const DOOR_W = 0.9;
export const DOOR_H = 2.1;
export const WALL_T = 0.12;
export const PLAYER_R = 0.25;
const HALF_T = WALL_T / 2;

export type AABB = { x0: number; z0: number; x1: number; z1: number };
export type WallBox = AABB & { y0: number; y1: number; collide: boolean; roomId?: string };
export type Doorway = { side: Side; coord: number; lo: number; hi: number };
export type FurnitureBox = AABB;

function isOpenPair(a: Room, b: Room): boolean {
  if (a.id === b.id) return true;
  if ((a.open && a.open.indexOf(b.id) >= 0) || (b.open && b.open.indexOf(a.id) >= 0)) return true;
  if ((a.type === "ext") !== (b.type === "ext")) return true;
  return false;
}

type RawSeg = Seg & { roomId: string };
function collectSegs(rooms: Room[]): RawSeg[] {
  const out: RawSeg[] = [];
  for (const r of rooms) for (const s of edgeSegs(r, [r], false)) out.push({ ...s, roomId: r.id });
  return out;
}

function sub1(iv: [number, number][], a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  for (const s of iv) {
    if (b <= s[0] || a >= s[1]) { out.push(s); continue; }
    if (a > s[0]) out.push([s[0], a]);
    if (b < s[1]) out.push([b, s[1]]);
  }
  return out;
}

const OPP: Record<Side, Side> = { N: "S", S: "N", W: "E", E: "W" };
const eq = (p: number, q: number) => Math.abs(p - q) < 1e-3;

function wallBox(side: Side, coord: number, lo: number, hi: number, y0: number, y1: number, collide: boolean): WallBox {
  const horiz = side === "N" || side === "S";
  return horiz
    ? { x0: lo, z0: coord - HALF_T, x1: hi, z1: coord + HALF_T, y0, y1, collide }
    : { x0: coord - HALF_T, z0: lo, x1: coord + HALF_T, z1: hi, y0, y1, collide };
}

/** Builds wall boxes (solid, parapet, door jambs/lintel) and the list of door openings, from room rect adjacency. */
export function buildWallsAndDoors(rooms: Room[]): { boxes: WallBox[]; doorways: Doorway[] } {
  const segs = collectSegs(rooms);
  const byRoom = new Map(rooms.map((r) => [r.id, r] as const));
  const boxes: WallBox[] = [];
  const doorways: Doorway[] = [];
  for (const s of segs) {
    const room = byRoom.get(s.roomId)!;
    const horiz = s.side === "N" || s.side === "S";
    const coord = horiz ? s.z0 : s.x0;
    const [slo, shi] = horiz ? [s.x0, s.x1] : [s.z0, s.z1];
    let range: [number, number][] = [[slo, shi]];
    const matches: { lo: number; hi: number; other: Room }[] = [];
    for (const o of segs) {
      if (o.roomId === s.roomId) continue;
      if (o.side !== OPP[s.side]) continue;
      const oc = horiz ? o.z0 : o.x0;
      if (!eq(oc, coord)) continue;
      const [olo, ohi] = horiz ? [o.x0, o.x1] : [o.z0, o.z1];
      const lo = Math.max(olo, slo), hi = Math.min(ohi, shi);
      if (hi - lo > 0.02) matches.push({ lo, hi, other: byRoom.get(o.roomId)! });
    }
    for (const m of matches) range = sub1(range, m.lo, m.hi);
    const extH = room.type === "ext" ? PARAPET_H : WALL_H;
    for (const r of range) if (r[1] - r[0] > 0.03) boxes.push({ ...wallBox(s.side, coord, r[0], r[1], 0, extH, true), roomId: s.roomId });
    // shared partitions are only emitted once, from the canonical N/W side of the pair
    if (s.side !== "N" && s.side !== "W") continue;
    for (const m of matches) {
      if (isOpenPair(room, m.other)) continue;
      const len = m.hi - m.lo;
      if (len >= DOOR_W + 0.3) {
        const c = (m.lo + m.hi) / 2, dl = c - DOOR_W / 2, dh = c + DOOR_W / 2;
        if (dl - m.lo > 0.02) boxes.push({ ...wallBox(s.side, coord, m.lo, dl, 0, WALL_H, true), roomId: s.roomId });
        if (m.hi - dh > 0.02) boxes.push({ ...wallBox(s.side, coord, dh, m.hi, 0, WALL_H, true), roomId: s.roomId });
        boxes.push({ ...wallBox(s.side, coord, dl, dh, DOOR_H, WALL_H, false), roomId: s.roomId });
        doorways.push({ side: s.side, coord, lo: dl, hi: dh });
      } else {
        boxes.push({ ...wallBox(s.side, coord, m.lo, m.hi, 0, WALL_H, true), roomId: s.roomId });
      }
    }
  }
  return { boxes, doorways };
}

function overlapsAABB(a: AABB, b: AABB): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
}

/** A clear-path box reaching from a doorway into the rooms on both sides, so furniture never seals off the only door. */
function doorClearance(dw: Doorway, reach = 0.55): AABB {
  return dw.side === "N" || dw.side === "S"
    ? { x0: dw.lo, x1: dw.hi, z0: dw.coord - reach, z1: dw.coord + reach }
    : { z0: dw.lo, z1: dw.hi, x0: dw.coord - reach, x1: dw.coord + reach };
}

export function furnitureBoxes(rooms: Room[], doorways: Doorway[] = []): FurnitureBox[] {
  const clear = doorways.map((d) => doorClearance(d));
  const out: FurnitureBox[] = [];
  for (const r of rooms) for (const f of r.furn) {
    if (f.decal || f.h <= 0.3) continue;
    const box: FurnitureBox = { x0: f.x, z0: f.z, x1: f.x + f.w, z1: f.z + f.d };
    if (clear.some((c) => overlapsAABB(box, c))) continue;
    out.push(box);
  }
  return out;
}

/** Pushes (x,z) out of any AABB (expanded by radius r) it overlaps, sliding along the shallowest axis. */
export function resolveMove(x: number, z: number, colliders: AABB[], r: number): { x: number; z: number } {
  for (let pass = 0; pass < 3; pass++) {
    for (const b of colliders) {
      const ex0 = b.x0 - r, ex1 = b.x1 + r, ez0 = b.z0 - r, ez1 = b.z1 + r;
      if (x > ex0 && x < ex1 && z > ez0 && z < ez1) {
        const dL = x - ex0, dR = ex1 - x, dT = z - ez0, dB = ez1 - z;
        const m = Math.min(dL, dR, dT, dB);
        if (m === dL) x = ex0; else if (m === dR) x = ex1; else if (m === dT) z = ez0; else z = ez1;
      }
    }
  }
  return { x, z };
}

export function roomAtPoint(rooms: Room[], x: number, z: number): Room | null {
  for (const r of rooms) for (const rect of r.rects) if (x >= rect[0] && x <= rect[2] && z >= rect[1] && z <= rect[3]) return r;
  return null;
}

export function entranceRoom(rooms: Room[]): Room {
  const byName = (re: RegExp) => rooms.find((r) => re.test(r.name));
  return byName(/hall/i) ?? byName(/entrada/i) ?? byName(/circula/i) ?? rooms.find((r) => r.type === "circ") ?? rooms[0]!;
}

/** Midpoint of the entrance room's widest open (wall-less) boundary with a neighbour — the real way further into the flat. */
function openGapTarget(ent: Room, rooms: Room[]): { x: number; z: number } | null {
  const segs = collectSegs(rooms);
  let best: { x: number; z: number; len: number } | null = null;
  for (const s of segs) {
    if (s.roomId !== ent.id) continue;
    const horiz = s.side === "N" || s.side === "S";
    const coord = horiz ? s.z0 : s.x0;
    const [slo, shi] = horiz ? [s.x0, s.x1] : [s.z0, s.z1];
    for (const o of segs) {
      if (o.roomId === ent.id || o.side !== OPP[s.side]) continue;
      const oc = horiz ? o.z0 : o.x0;
      if (!eq(oc, coord)) continue;
      const [olo, ohi] = horiz ? [o.x0, o.x1] : [o.z0, o.z1];
      const lo = Math.max(olo, slo), hi = Math.min(ohi, shi), len = hi - lo;
      if (len <= 0.05) continue;
      const other = rooms.find((r) => r.id === o.roomId)!;
      if (!isOpenPair(ent, other)) continue;
      if (!best || len > best.len) best = horiz ? { x: (lo + hi) / 2, z: coord, len } : { x: coord, z: (lo + hi) / 2, len };
    }
  }
  return best ? { x: best.x, z: best.z } : null;
}

/** Closest distance from (x,z) to the nearest collidable wall box (0 if inside/touching one). */
function nearestWallClearance(x: number, z: number, boxes: WallBox[]): number {
  let best = Infinity;
  for (const b of boxes) {
    if (!b.collide) continue;
    const dx = Math.max(b.x0 - x, 0, x - b.x1);
    const dz = Math.max(b.z0 - z, 0, z - b.z1);
    const d = Math.hypot(dx, dz);
    if (d < best) best = d;
  }
  return best;
}

// generous target clearance from walls (comfortably above the 0.8 m minimum asked for) so the
// 3rd-person camera, which retreats behind the spawn-facing direction, also has room to back away
const SPAWN_TARGET_CLEARANCE = 1.8;

/**
 * yaw follows three.js's rotation.y convention directly: an object/camera with
 * rotation.y = yaw faces world direction (-sin(yaw), 0, -cos(yaw)).
 */
export function spawnPose(rooms: Room[], wallBoxes: WallBox[]): { x: number; z: number; yaw: number } {
  const ent = entranceRoom(rooms);
  const rect = biggest(ent.rects);
  const x0 = (rect[0] + rect[2]) / 2, z0 = (rect[1] + rect[3]) / 2;
  const gap = openGapTarget(ent, rooms);
  let tx: number, tz: number;
  if (gap) { tx = gap.x; tz = gap.z; } else {
    const bb = bbox(rooms.flatMap((r) => r.rects));
    tx = (bb[0] + bb[2]) / 2; tz = (bb[1] + bb[3]) / 2;
  }
  const dx = tx - x0, dz = tz - z0;
  const dist = Math.hypot(dx, dz);
  const yaw = dist > 0.01 ? Math.atan2(-dx, -dz) : 0;
  // walk the spawn point from the room centre toward the open doorway, picking the point with
  // the most clearance from walls (capped at SPAWN_TARGET_CLEARANCE) so the character never starts
  // flush against a wall and the 3rd-person camera has room to back away without clipping
  let x = x0, z = z0;
  if (dist > 0.01) {
    const ux = dx / dist, uz = dz / dist;
    const maxT = dist * 0.85, steps = 16;
    let bestClear = nearestWallClearance(x0, z0, wallBoxes), bestX = x0, bestZ = z0;
    for (let i = 1; i <= steps; i++) {
      const t = (maxT * i) / steps;
      const cx = x0 + ux * t, cz = z0 + uz * t;
      const clear = nearestWallClearance(cx, cz, wallBoxes);
      if (clear > bestClear) { bestClear = clear; bestX = cx; bestZ = cz; }
      if (clear >= SPAWN_TARGET_CLEARANCE) { bestX = cx; bestZ = cz; break; }
    }
    x = bestX; z = bestZ;
  }
  return { x, z, yaw };
}

export function teleportPoint(rooms: Room[], roomId: string, furniture: FurnitureBox[] | null): { x: number; z: number } {
  const room = rooms.find((r) => r.id === roomId);
  if (!room) return { x: 0, z: 0 };
  const rect = biggest(room.rects);
  const inset = PLAYER_R + 0.12;
  const x0 = Math.min(rect[0] + inset, (rect[0] + rect[2]) / 2), x1 = Math.max(rect[2] - inset, (rect[0] + rect[2]) / 2);
  const z0 = Math.min(rect[1] + inset, (rect[1] + rect[3]) / 2), z1 = Math.max(rect[3] - inset, (rect[1] + rect[3]) / 2);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (!furniture || !furniture.length) return { x: cx, z: cz };
  const free = (x: number, z: number) =>
    !furniture.some((f) => x > f.x0 - PLAYER_R && x < f.x1 + PLAYER_R && z > f.z0 - PLAYER_R && z < f.z1 + PLAYER_R);
  if (free(cx, cz)) return { x: cx, z: cz };
  const maxRing = Math.max(1, Math.ceil(Math.max(x1 - x0, z1 - z0) / 0.3));
  for (let ring = 1; ring <= maxRing; ring++) {
    for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
      const x = cx + i * 0.3, z = cz + j * 0.3;
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (free(x, z)) return { x, z };
    }
  }
  return { x: cx, z: cz };
}

export type ApartmentGeom = {
  rooms: Room[];
  wallBoxes: WallBox[];
  doorways: Doorway[];
  furniture: FurnitureBox[];
  bbox: Rect;
  spawn: { x: number; z: number; yaw: number };
};

export function buildApartment(rooms: Room[]): ApartmentGeom {
  const { boxes, doorways } = buildWallsAndDoors(rooms);
  return {
    rooms,
    wallBoxes: boxes,
    doorways,
    furniture: furnitureBoxes(rooms, doorways),
    bbox: bbox(rooms.flatMap((r) => r.rects)),
    spawn: spawnPose(rooms, boxes)
  };
}

export function wallColliders(g: ApartmentGeom): AABB[] {
  return g.wallBoxes.filter((b) => b.collide);
}

/** 2D ray-vs-AABB slab test: how far (clamped to [0.6, desired]) a camera can sit along (dirX,dirZ) before a wall blocks it. */
export function rayClampDistance(px: number, pz: number, dirX: number, dirZ: number, desired: number, boxes: AABB[], margin = 0.3): number {
  let limit = desired;
  for (const b of boxes) {
    let tmin = -Infinity, tmax = Infinity, blocked = false;
    if (Math.abs(dirX) < 1e-6) { if (px <= b.x0 || px >= b.x1) continue; } else {
      const t1 = (b.x0 - px) / dirX, t2 = (b.x1 - px) / dirX;
      tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2)); blocked = true;
    }
    if (Math.abs(dirZ) < 1e-6) { if (pz <= b.z0 || pz >= b.z1) continue; } else {
      const t1 = (b.z0 - pz) / dirZ, t2 = (b.z1 - pz) / dirZ;
      tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2)); blocked = true;
    }
    if (blocked && tmin <= tmax && tmax > 0 && tmin > 0) limit = Math.min(limit, tmin);
  }
  return Math.max(0.6, limit - margin);
}
