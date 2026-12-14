import { useState, useEffect, useRef, useMemo, Suspense, lazy } from "react";
import { Page, Section, Text, Segmented, Select, Toggle, Button, Table, Grid, Metrics, ColumnSeries, Callout, Properties, useTheme } from "./ui";
import type { Apt, BedVariant, DesignState, SofaVariant, TableVariant } from "./redesign/types";
import { defaultDesign, isRedesignActive } from "./redesign/types";
import { copyCurrentUrl, decodeDesign, encodeDesign } from "./redesign/state";
import { STYLE_PRESETS, FLOOR_COLORS } from "./redesign/presets";
import { ART_SETS, sampleCanvasColors } from "./redesign/art";
import { pickFramePlacements, seedFor } from "./redesign/placement";
import type { WallCandidate } from "./redesign/placement";
import RedesignPanel from "./redesign/Panel";

const Walk = lazy(() => import("./walk/Walk"));

export type Rect = [number, number, number, number];
export type RType = "sala" | "quarto" | "cozinha" | "is" | "circ" | "ext";
export type Side = "N" | "S" | "W" | "E";
export type FurnKind = "sofa" | "table" | "bed" | "chair";
export type F = { x: number; z: number; w: number; d: number; h: number; y0: number; c: string; a?: number; decal?: boolean; kind?: FurnKind };
export type SwapSlot =
  | { kind: "sofa"; x: number; z: number; side: Side }
  | { kind: "table"; x: number; z: number; vert: boolean; len: number; wid: number; n: number }
  | { kind: "bed"; x: number; z: number; w: number; side: Side };
export type Room = { id: string; name: string; type: RType; area: number; dims?: string; rects: Rect[]; furn: F[]; open?: string[]; swap?: SwapSlot[] };
type WallMode = "full" | "low" | "off";
export type Tab = "atual" | "novo" | "overlay" | "areas" | "pov";
type CamKind = "persp" | "iso" | "top" | "center";

export const C = {
  wood: "#B4865A", woodL: "#D7B78F", linen: "#F1ECE3", duvet: "#C8B79C", fabric: "#8F99A3", fabricD: "#6E7882",
  white: "#F5F3EF", dark: "#3D3E41", steel: "#BDC3C8", counter: "#E3DDD3", water: "#9CCADB", glass: "#BFE2EC",
  plant: "#6E9460", pot: "#A8846A", rug: "#CDBA9C", rug2: "#BCC5CB", black: "#26272A", robe: "#E7DFD3", out: "#9A7B5E"
};

export function bx(x: number, z: number, w: number, d: number, h: number, c: string, y0 = 0, a?: number): F { return { x, z, w, d, h, y0, c, a }; }
export function decal(x: number, z: number, w: number, d: number, c: string): F { return { x, z, w, d, h: 0.01, y0: 0, c, decal: true }; }
type Part = [number, number, number, number, number, number, string];
export function orient(x: number, z: number, W: number, L: number, side: Side, parts: Part[]): F[] {
  const vert = side === "N" || side === "S";
  const fw = vert ? W : L, fd = vert ? L : W;
  return parts.map((p: Part): F => {
    const [u, v, uw, vl, h, y0, c] = p;
    if (side === "N") return bx(x + u, z + v, uw, vl, h, c, y0);
    if (side === "S") return bx(x + W - u - uw, z + fd - v - vl, uw, vl, h, c, y0);
    if (side === "W") return bx(x + v, z + W - u - uw, vl, uw, h, c, y0);
    return bx(x + fw - v - vl, z + u, vl, uw, h, c, y0);
  });
}
function bed(x: number, z: number, W: number, side: Side): F[] {
  const L = 2.0;
  const parts: Part[] = [[0, 0, W, L, 0.3, 0, C.wood], [0.03, 0.05, W - 0.06, L - 0.08, 0.22, 0.3, C.linen], [0, 0, W, 0.07, 1.0, 0, C.wood], [0.03, 0.78, W - 0.06, L - 0.84, 0.05, 0.52, C.duvet]];
  const n = W >= 1.3 ? 2 : 1; const pw = (W - 0.2 - (n - 1) * 0.08) / n;
  for (let i = 0; i < n; i++) parts.push([0.1 + i * (pw + 0.08), 0.12, pw, 0.36, 0.12, 0.52, C.white]);
  return orient(x, z, W, L, side, parts).map((f) => ({ ...f, kind: "bed" as FurnKind }));
}
export function nightstand(x: number, z: number): F { return bx(x, z, 0.44, 0.4, 0.5, C.woodL); }
export function robe(x: number, z: number, w: number, d: number): F { return bx(x, z, w, d, 2.2, C.robe); }
function sofaL(x: number, z: number, side: Side): F[] {
  return orient(x, z, 2.6, 1.7, side, [[0, 0, 2.6, 0.95, 0.42, 0, C.fabric], [0, 0, 2.6, 0.22, 0.42, 0.42, C.fabricD], [2.42, 0, 0.18, 0.95, 0.2, 0.42, C.fabricD], [0, 0.95, 0.9, 0.75, 0.42, 0, C.fabric]]).map((f) => ({ ...f, kind: "sofa" as FurnKind }));
}
export function desk(x: number, z: number, side: Side): F[] {
  return orient(x, z, 1.2, 1.25, side, [[0, 0, 1.2, 0.6, 0.04, 0.72, C.woodL], [0.02, 0.02, 0.05, 0.56, 0.72, 0, C.dark], [1.13, 0.02, 0.05, 0.56, 0.72, 0, C.dark], [0.36, 0.72, 0.48, 0.46, 0.46, 0, C.fabricD], [0.36, 1.12, 0.48, 0.06, 0.45, 0.46, C.fabricD]]);
}
export function chairB(x: number, z: number, back: Side, c: string = C.fabricD): F[] {
  const s = 0.44, t = 0.06; const out: F[] = [bx(x, z, s, s, 0.45, c)];
  if (back === "N") out.push(bx(x, z, s, t, 0.45, c, 0.45));
  if (back === "S") out.push(bx(x, z + s - t, s, t, 0.45, c, 0.45));
  if (back === "W") out.push(bx(x, z, t, s, 0.45, c, 0.45));
  if (back === "E") out.push(bx(x + s - t, z, t, s, 0.45, c, 0.45));
  return out.map((f) => ({ ...f, kind: "chair" as FurnKind }));
}
export function armchair(x: number, z: number, back: Side): F[] {
  const s = 0.75, t = 0.16; const out: F[] = [bx(x, z, s, s, 0.42, C.fabric)];
  if (back === "N") out.push(bx(x, z, s, t, 0.38, C.fabricD, 0.42));
  if (back === "S") out.push(bx(x, z + s - t, s, t, 0.38, C.fabricD, 0.42));
  if (back === "W") out.push(bx(x, z, t, s, 0.38, C.fabricD, 0.42));
  if (back === "E") out.push(bx(x + s - t, z, t, s, 0.38, C.fabricD, 0.42));
  return out;
}
function dining(x: number, z: number, vert: boolean, len = 2.0, wid = 1.0, n = 3, top: string = C.woodL, chair: string = C.fabricD): F[] {
  const tw = vert ? wid : len, td = vert ? len : wid;
  const out: F[] = [{ ...bx(x, z, tw, td, 0.05, top, 0.7), kind: "table" as FurnKind }];
  const legs: [number, number][] = [[0.04, 0.04], [tw - 0.1, 0.04], [0.04, td - 0.1], [tw - 0.1, td - 0.1]];
  for (const lg of legs) out.push({ ...bx(x + lg[0], z + lg[1], 0.06, 0.06, 0.7, C.dark), kind: "table" as FurnKind });
  for (let i = 0; i < n; i++) {
    const p = (i + 0.5) * (len / n) - 0.22;
    if (vert) { out.push(...chairB(x - 0.5, z + p, "W", chair)); out.push(...chairB(x + tw + 0.06, z + p, "E", chair)); }
    else { out.push(...chairB(x + p, z - 0.5, "N", chair)); out.push(...chairB(x + p, z + td + 0.06, "S", chair)); }
  }
  return out;
}
export function bathtub(x: number, z: number, vert: boolean, wd = 0.75): F[] {
  const w = vert ? wd : 1.7, d = vert ? 1.7 : wd;
  return [bx(x, z, w, d, 0.55, C.white), bx(x + 0.08, z + 0.08, w - 0.16, d - 0.16, 0.01, C.water, 0.55)];
}
export function shower(x: number, z: number, glass: Side): F[] {
  const out: F[] = [bx(x, z, 0.9, 0.9, 0.05, C.white), bx(x + 0.4, z + 0.4, 0.1, 0.1, 0.005, C.dark, 0.05)];
  if (glass === "N") out.push(bx(x, z - 0.02, 0.9, 0.02, 1.95, C.glass, 0.05, 0.35));
  if (glass === "S") out.push(bx(x, z + 0.9, 0.9, 0.02, 1.95, C.glass, 0.05, 0.35));
  if (glass === "W") out.push(bx(x - 0.02, z, 0.02, 0.9, 1.95, C.glass, 0.05, 0.35));
  if (glass === "E") out.push(bx(x + 0.9, z, 0.02, 0.9, 1.95, C.glass, 0.05, 0.35));
  return out;
}
export function vanity(x: number, z: number, w: number, d: number): F[] {
  return [bx(x, z, w, d, 0.8, C.wood), bx(x + 0.08, z + 0.08, w - 0.16, d - 0.16, 0.06, C.white, 0.8)];
}
export function toilet(x: number, z: number, side: Side): F[] {
  return orient(x, z, 0.38, 0.66, side, [[0, 0, 0.38, 0.18, 0.8, 0, C.white], [0.03, 0.18, 0.32, 0.48, 0.4, 0, C.white]]);
}
export function planter(x: number, z: number, w: number, d: number): F[] {
  return [bx(x, z, w, d, 0.45, C.pot), bx(x + 0.04, z + 0.04, w - 0.08, d - 0.08, 0.3, C.plant, 0.45)];
}
export function lounger(x: number, z: number, side: Side): F[] {
  return orient(x, z, 0.65, 1.85, side, [[0, 0, 0.65, 1.85, 0.3, 0, C.out], [0.04, 0.04, 0.57, 0.55, 0.32, 0.3, C.linen], [0.04, 0.6, 0.57, 1.2, 0.05, 0.3, C.linen]]);
}

// ---------------- ATUAL: Av. Menéres, Piso 3 (T2) — posições esquemáticas, áreas e cotas da planta
export const ATUAL: Room[] = [
  { id: "a-coz", name: "Cozinha", type: "cozinha", area: 9.0, rects: [[0, 0, 3.0, 3.0]], furn: [
    bx(0.1, 0.1, 2.2, 0.6, 0.9, C.counter), bx(2.3, 0.1, 0.62, 0.65, 1.9, C.steel), bx(0.1, 0.7, 0.6, 1.9, 0.9, C.counter),
    bx(0.9, 0.2, 0.6, 0.4, 0.01, C.water, 0.9), bx(0.17, 1.4, 0.46, 0.6, 0.01, C.black, 0.9), bx(0.1, 0.1, 2.2, 0.35, 0.7, C.white, 1.5),
    bx(1.55, 1.55, 0.8, 0.8, 0.04, C.woodL, 0.72), bx(1.9, 1.9, 0.1, 0.1, 0.72, C.dark), ...chairB(1.73, 2.42, "S"), ...chairB(2.42, 1.73, "E")] },
  { id: "a-lav", name: "Lavandaria", type: "cozinha", area: 4.0, rects: [[3.0, 0, 4.6, 2.5]], furn: [
    bx(3.12, 0.12, 0.6, 0.6, 0.85, C.white), bx(3.12, 0.12, 0.6, 0.6, 0.85, C.white, 0.87), bx(3.12, 0.8, 0.6, 1.2, 0.9, C.counter),
    bx(3.2, 1.1, 0.42, 0.5, 0.01, C.water, 0.9), bx(4.0, 0.12, 0.5, 0.45, 2.0, C.robe)] },
  { id: "a-var", name: "Varanda", type: "ext", area: 7.3, dims: "6,100 × 1,196 m", rects: [[4.6, 0, 10.7, 1.196]], furn: [
    ...planter(4.78, 0.1, 1.2, 0.35), ...planter(9.35, 0.1, 1.2, 0.35), bx(6.9, 0.3, 0.7, 0.6, 0.04, C.woodL, 0.72), bx(7.21, 0.56, 0.08, 0.08, 0.72, C.dark),
    ...chairB(6.4, 0.38, "W", C.out), ...chairB(7.66, 0.38, "E", C.out)] },
  { id: "a-sala", name: "Sala", type: "sala", area: 30.0, dims: "6,025 × 4,985 m", rects: [[4.6, 1.196, 10.625, 6.181]], furn: [
    decal(8.0, 2.55, 2.1, 2.5, C.rug), ...sofaL(7.7, 2.4, "W"), bx(8.85, 2.7, 0.6, 1.0, 0.4, C.woodL),
    bx(10.12, 2.7, 0.4, 2.0, 0.45, C.wood), bx(10.36, 3.0, 0.05, 1.4, 0.8, C.black, 0.55),
    ...dining(5.35, 2.3, true), bx(5.0, 5.65, 1.8, 0.45, 0.75, C.wood), ...planter(10.0, 5.55, 0.45, 0.45)],
    swap: [{ kind: "sofa", x: 7.7, z: 2.4, side: "W" }, { kind: "table", x: 5.35, z: 2.3, vert: true, len: 2.0, wid: 1.0, n: 3 }] },
  { id: "a-hall", name: "Hall", type: "circ", area: 6.2, dims: "5,375 × 1,15 m", rects: [[0, 3.0, 1.15, 8.375]], open: ["a-dist"], furn: [
    bx(0.1, 3.5, 0.35, 1.2, 0.9, C.woodL), bx(0.1, 6.2, 0.4, 1.0, 0.45, C.wood)] },
  { id: "a-dist", name: "Distribuidor", type: "circ", area: 4.4, rects: [[1.15, 3.0, 4.6, 4.275]], open: ["a-hall"], furn: [robe(1.4, 3.1, 1.4, 0.4)] },
  { id: "a-q1", name: "Quarto 1", type: "quarto", area: 9.3, dims: "3,433 × 2,700 m", rects: [[1.15, 4.275, 4.583, 6.975]], furn: [
    ...bed(1.25, 4.92, 1.4, "W"), nightstand(1.25, 4.47), nightstand(1.25, 6.36), robe(3.92, 4.45, 0.58, 1.9)],
    swap: [{ kind: "bed", x: 1.25, z: 4.92, w: 1.4, side: "W" }] },
  { id: "a-isb", name: "IS c/ banheira", type: "is", area: 3.3, dims: "1,975 × 1,65 m", rects: [[4.6, 6.181, 6.25, 8.156]], furn: [
    ...bathtub(5.4, 6.3, true), ...vanity(4.7, 6.3, 0.45, 0.7), ...toilet(4.7, 7.3, "W")] },
  { id: "a-isd", name: "IS c/ duche", type: "is", area: 3.7, dims: "2,253 × 1,65 m", rects: [[6.25, 6.181, 7.9, 8.434]], furn: [
    ...shower(6.9, 7.44, "N"), ...vanity(6.95, 6.29, 0.8, 0.45), ...toilet(6.35, 6.95, "W")] },
  { id: "a-q2", name: "Quarto 2", type: "quarto", area: 9.2, dims: "3,433 × 2,677 m", rects: [[7.9, 6.181, 10.577, 9.614]], furn: [
    robe(8.0, 6.28, 2.45, 0.58), ...bed(8.64, 7.52, 1.4, "S"), nightstand(8.15, 9.08), bx(10.08, 9.08, 0.4, 0.4, 0.5, C.woodL)],
    swap: [{ kind: "bed", x: 8.64, z: 7.52, w: 1.4, side: "S" }] }
];

// ---------------- NOVO: Brito Capelo 1023, 3L-T4, Piso 3 — posições da planta comercial (≈43 px/m)
export const NOVO: Room[] = [
  { id: "n-iss", name: "IS suite", type: "is", area: 3.7, rects: [[0, 0, 1.5, 2.5]], furn: [
    ...shower(0.1, 0.1, "E"), ...vanity(0.1, 1.12, 0.45, 0.75), ...toilet(0.1, 1.98, "W")] },
  { id: "n-sp", name: "Suite principal", type: "quarto", area: 18.6, rects: [[1.5, 0, 3.45, 2.5], [0, 2.5, 3.45, 6.5]], furn: [
    robe(1.62, 0.1, 1.75, 0.6), ...bed(0.1, 3.55, 1.6, "W"), nightstand(0.1, 3.08), nightstand(0.1, 5.2), ...desk(2.12, 5.17, "E"), ...armchair(2.55, 2.7, "E")],
    swap: [{ kind: "bed", x: 0.1, z: 3.55, w: 1.6, side: "W" }] },
  { id: "n-circ", name: "Circulação", type: "circ", area: 12.8, rects: [[3.45, 0, 13.15, 1.28]], open: ["n-hall"], furn: [decal(4.6, 0.3, 7.6, 0.68, C.rug2)] },
  { id: "n-q1", name: "Quarto 1", type: "quarto", area: 13.5, rects: [[3.45, 1.28, 6.0, 6.5]], furn: [
    robe(3.55, 1.38, 2.35, 0.6), ...bed(3.55, 2.6, 1.4, "W"), nightstand(3.55, 2.13), nightstand(3.55, 4.05), ...desk(4.6, 5.17, "S")],
    swap: [{ kind: "bed", x: 3.55, z: 2.6, w: 1.4, side: "W" }] },
  { id: "n-q2", name: "Quarto 2", type: "quarto", area: 10.3, rects: [[6.0, 1.28, 8.75, 5.03]], furn: [
    robe(6.1, 1.38, 2.55, 0.6), ...bed(6.1, 2.75, 1.4, "W"), nightstand(6.1, 2.3), nightstand(6.1, 4.2)],
    swap: [{ kind: "bed", x: 6.1, z: 2.75, w: 1.4, side: "W" }] },
  { id: "n-is2", name: "IS 2", type: "is", area: 4.1, rects: [[8.75, 1.28, 10.35, 3.84]], furn: [
    ...vanity(8.85, 1.4, 0.45, 0.75), ...toilet(9.6, 1.45, "E"), ...shower(9.35, 2.83, "N")] },
  { id: "n-is3", name: "IS 3", type: "is", area: 4.0, rects: [[8.75, 3.84, 10.35, 6.34]], furn: [
    ...bathtub(8.85, 3.95, true, 0.72), ...vanity(9.78, 3.95, 0.47, 0.75), ...toilet(9.6, 5.5, "E")] },
  { id: "n-s2", name: "Suite 2", type: "quarto", area: 14.6, rects: [[10.35, 1.28, 13.15, 6.5]], furn: [
    robe(10.45, 1.38, 2.6, 0.6), ...bed(11.05, 3.05, 1.6, "E"), nightstand(12.6, 2.6), nightstand(12.6, 4.7), ...desk(10.45, 5.17, "S")],
    swap: [{ kind: "bed", x: 11.05, z: 3.05, w: 1.6, side: "E" }] },
  { id: "n-hall", name: "Hall", type: "circ", area: 8.5, rects: [[13.15, 0, 18.45, 1.6]], open: ["n-sala", "n-circ"], furn: [
    bx(14.6, 0.1, 1.4, 0.38, 0.85, C.woodL), robe(16.95, 0.1, 1.4, 0.62)] },
  { id: "n-ise", name: "IS entrada", type: "is", area: 2.4, rects: [[18.45, 0, 19.95, 1.6]], furn: [
    ...vanity(18.55, 0.1, 0.55, 0.42), ...toilet(19.35, 0.1, "N")] },
  { id: "n-sala", name: "Sala", type: "sala", area: 29.0, rects: [[13.15, 1.6, 19.05, 6.5]], open: ["n-coz", "n-hall"], furn: [
    decal(13.85, 2.3, 2.4, 2.8, C.rug), bx(13.25, 2.9, 0.42, 2.0, 0.45, C.wood), bx(13.43, 3.25, 0.05, 1.3, 0.8, C.black, 0.55),
    ...sofaL(14.85, 2.1, "E"), bx(14.1, 3.4, 0.6, 1.0, 0.4, C.woodL), ...armchair(14.05, 5.4, "S"), ...armchair(15.0, 5.4, "S"),
    ...dining(17.35, 2.5, true), ...planter(18.4, 5.8, 0.5, 0.5)],
    swap: [{ kind: "sofa", x: 14.85, z: 2.1, side: "E" }, { kind: "table", x: 17.35, z: 2.5, vert: true, len: 2.0, wid: 1.0, n: 3 }] },
  { id: "n-coz", name: "Cozinha", type: "cozinha", area: 12.7, rects: [[19.05, 1.6, 21.65, 6.5]], open: ["n-sala"], furn: [
    bx(20.97, 2.35, 0.6, 4.05, 0.9, C.counter), bx(20.92, 1.7, 0.65, 0.65, 1.9, C.steel), bx(21.07, 3.0, 0.4, 0.6, 0.01, C.water, 0.9),
    bx(21.02, 4.6, 0.5, 0.6, 0.01, C.black, 0.9), bx(21.22, 2.35, 0.35, 3.8, 0.7, C.white, 1.5), bx(19.45, 2.9, 0.8, 2.2, 0.9, C.counter),
    bx(19.45, 2.9, 0.8, 2.2, 0.03, C.white, 0.9), bx(19.12, 3.35, 0.3, 0.3, 0.65, C.dark), bx(19.12, 4.25, 0.3, 0.3, 0.65, C.dark)] },
  { id: "n-var", name: "Varanda", type: "ext", area: 14.0, rects: [[0, 6.5, 13.15, 7.25], [6.0, 5.03, 8.75, 6.5]], furn: [
    ...planter(0.3, 6.86, 1.4, 0.3), ...planter(4.0, 6.86, 1.4, 0.3), ...planter(9.5, 6.86, 1.4, 0.3), ...lounger(1.95, 6.56, "W"), ...lounger(11.1, 6.56, "E"),
    bx(7.0, 5.4, 0.75, 0.75, 0.04, C.woodL, 0.72), bx(7.33, 5.73, 0.08, 0.08, 0.72, C.dark), ...chairB(6.5, 5.55, "W", C.out), ...chairB(7.82, 5.55, "E", C.out)] },
  { id: "n-pat", name: "Pátio", type: "ext", area: 27.9, rects: [[13.15, 6.5, 17.95, 12.31]], furn: [
    decal(14.2, 7.3, 2.9, 2.3, C.rug2), ...dining(14.65, 7.95, false, 1.8, 0.9, 3, C.woodL, C.out), ...lounger(13.4, 10.1, "N"), ...lounger(14.3, 10.1, "N"),
    ...planter(17.45, 7.0, 0.38, 1.6), ...planter(17.45, 9.5, 0.38, 1.6), ...planter(13.3, 6.65, 0.6, 0.6)] }
];

export const TYPE_COL: Record<RType, [string, string]> = {
  sala: ["#E9D5B3", "#6A5B44"], quarto: ["#CDD8C2", "#4C5948"], cozinha: ["#EDC6A8", "#6E5040"],
  is: ["#C2D6DE", "#425961"], circ: ["#DDD8CF", "#56524C"], ext: ["#BCCB9F", "#4E5A3C"]
};
const TYPE_NAME: Record<RType, string> = { sala: "Sala", quarto: "Quartos e suites", cozinha: "Cozinha e lavandaria", is: "Casas de banho", circ: "Hall e circulação", ext: "Exterior" };
const AMB = "#E07B2E", AMB_LINE = "#D0531B", TEAL = "#23827E", SEL = "#3D7FD9";

const rgbCache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let v = rgbCache.get(hex);
  if (!v) { const h = hex.replace("#", ""); v = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; rgbCache.set(hex, v); }
  return v;
}
function rgba(hex: string, a = 1, f = 1): string {
  const v = rgb(hex);
  return "rgba(" + Math.min(255, Math.round(v[0] * f)) + "," + Math.min(255, Math.round(v[1] * f)) + "," + Math.min(255, Math.round(v[2] * f)) + "," + a + ")";
}
function mix(a: string, b: string, t: number): string {
  const A = rgb(a), B = rgb(b); const h = (n: number) => Math.round(n).toString(16).padStart(2, "0");
  return "#" + h(A[0] + (B[0] - A[0]) * t) + h(A[1] + (B[1] - A[1]) * t) + h(A[2] + (B[2] - A[2]) * t);
}
export const f1 = (n: number) => n.toFixed(1).replace(".", ",");
export const f2 = (n: number) => n.toFixed(2).replace(".", ",");
const sgn = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + f1(Math.abs(n));
const pct = (a: number, b: number) => a > 0 ? (b >= a ? "+" : "−") + Math.round(Math.abs(b - a) / a * 100) + "%" : "—";
export function bbox(rs: Rect[]): Rect {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of rs) { a = Math.min(a, r[0]); b = Math.min(b, r[1]); c = Math.max(c, r[2]); d = Math.max(d, r[3]); }
  return [a, b, c, d];
}
export function biggest(rs: Rect[]): Rect {
  let best = rs[0] as Rect;
  for (const r of rs) if ((r[2] - r[0]) * (r[3] - r[1]) > (best[2] - best[0]) * (best[3] - best[1])) best = r;
  return best;
}
function dimsOf(room: Room): string {
  if (room.dims) return room.dims;
  const b = bbox(room.rects);
  return "≈" + f2(b[2] - b[0]) + " × " + f2(b[3] - b[1]) + " m" + (room.rects.length > 1 ? " (envolvente)" : "");
}

// ---------------- geometry
export type Seg = { x0: number; z0: number; x1: number; z1: number; side: Side };
const eq = (p: number, q: number) => Math.abs(p - q) < 1e-3;
function sub(iv: [number, number][], a: number, b: number): [number, number][] {
  const out: [number, number][] = [];
  for (const s of iv) {
    if (b <= s[0] || a >= s[1]) { out.push(s); continue; }
    if (a > s[0]) out.push([s[0], a]);
    if (b < s[1]) out.push([b, s[1]]);
  }
  return out;
}
export function edgeSegs(room: Room, all: Room[], withOpen: boolean): Seg[] {
  const out: Seg[] = []; const extra: Rect[] = [];
  if (withOpen) for (const o of all) {
    if (o.id === room.id) continue;
    if (room.open && room.open.indexOf(o.id) >= 0) extra.push(...o.rects);
    if (room.type === "ext" && o.type !== "ext") extra.push(...o.rects);
  }
  room.rects.forEach((r: Rect, i: number) => {
    const others: Rect[] = [...room.rects.filter((_q: Rect, j: number) => j !== i), ...extra];
    let iv: [number, number][] = [[r[0], r[2]]];
    for (const o of others) if (eq(o[3], r[1])) iv = sub(iv, o[0], o[2]);
    for (const s of iv) if (s[1] - s[0] > 0.03) out.push({ x0: s[0], z0: r[1], x1: s[1], z1: r[1], side: "N" });
    iv = [[r[0], r[2]]];
    for (const o of others) if (eq(o[1], r[3])) iv = sub(iv, o[0], o[2]);
    for (const s of iv) if (s[1] - s[0] > 0.03) out.push({ x0: s[0], z0: r[3], x1: s[1], z1: r[3], side: "S" });
    iv = [[r[1], r[3]]];
    for (const o of others) if (eq(o[2], r[0])) iv = sub(iv, o[1], o[3]);
    for (const s of iv) if (s[1] - s[0] > 0.03) out.push({ x0: r[0], z0: s[0], x1: r[0], z1: s[1], side: "W" });
    iv = [[r[1], r[3]]];
    for (const o of others) if (eq(o[0], r[2])) iv = sub(iv, o[1], o[3]);
    for (const s of iv) if (s[1] - s[0] > 0.03) out.push({ x0: r[2], z0: s[0], x1: r[2], z1: s[1], side: "E" });
  });
  return out;
}
function wallRects(room: Room, all: Room[]): Rect[] {
  const t = 0.09; const out: Rect[] = [];
  for (const s of edgeSegs(room, all, true)) {
    let r: Rect;
    if (s.side === "N") r = [s.x0, s.z0, s.x1, s.z0 + t];
    else if (s.side === "S") r = [s.x0, s.z0 - t, s.x1, s.z0];
    else if (s.side === "W") r = [s.x0, s.z0, s.x0 + t, s.z1];
    else r = [s.x0 - t, s.z0, s.x0, s.z1];
    const horiz = s.side === "N" || s.side === "S";
    const len = horiz ? r[2] - r[0] : r[3] - r[1];
    const n = Math.max(1, Math.ceil(len / 1.0));
    for (let i = 0; i < n; i++) {
      if (horiz) out.push([r[0] + len * i / n, r[1], r[0] + len * (i + 1) / n, r[3]]);
      else out.push([r[0], r[1] + len * i / n, r[2], r[1] + len * (i + 1) / n]);
    }
  }
  return out;
}
type XF = (r: Rect) => Rect;
const ID: XF = (r: Rect) => r;
function makeXF(rects: Rect[], rot: boolean, align: "corner" | "center"): XF {
  const rotR = (r: Rect): Rect => rot ? [-r[3], r[0], -r[1], r[2]] : r;
  const bb = bbox(rects.map(rotR));
  const ox = align === "corner" ? bb[0] : (bb[0] + bb[2]) / 2, oz = align === "corner" ? bb[1] : (bb[1] + bb[3]) / 2;
  return (r: Rect): Rect => { const q = rotR(r); return [q[0] - ox, q[1] - oz, q[2] - ox, q[3] - oz]; };
}
function xfSeg(s: Seg, xf: XF): [number, number, number, number] {
  const a = xf([s.x0, s.z0, s.x0, s.z0]), b = xf([s.x1, s.z1, s.x1, s.z1]);
  return [a[0], a[1], b[0], b[1]];
}

// ---------------- scene
type Box = { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number; c: string; a: number; edge: boolean };
type FloorQ = { r: Rect; y: number; c: string; a: number; stroke: string; sw: number; layer: number };
type Line3 = { a: [number, number, number]; b: [number, number, number]; c: string; w: number; dash: number[] };
export type Disc = { cx: number; cz: number; y: number; r: number; c: string; a: number; edge: boolean };
export type Glow = { x: number; y: number; z: number; r: number; c: string };
type Label = { x: number; z: number; t1: string; t2: string; pri: number; sw?: string };
type Pick = { key: string; rects: Rect[]; y: number };
type Scene = { floors: FloorQ[]; slabs: Box[]; boxes: Box[]; lines: Line3[]; discs: Disc[]; glows: Glow[]; labels: Label[]; picks: Pick[]; bbox: Rect };
type Style = "type" | "novo" | "atual" | "redesign";
export type RedesignBundle = {
  wallColor: (roomId: string) => string;
  floorBase: (room: Room) => string;
  floorLines: (room: Room) => { a: [number, number, number]; b: [number, number, number]; c: string }[];
  furniture: (room: Room) => { boxes: F[]; discs: Disc[] };
  frames: (room: Room) => F[];
  glows: Glow[];
  bg: string | null;
  overlay: { c: string; a: number } | null;
};
type AddOpts = { walls: WallMode; furn: boolean; labels: boolean; dark: boolean; sel: string | null; style: Style; xf: XF; prefix: string; redesign?: RedesignBundle; artOn?: boolean };

function emptyScene(): Scene { return { floors: [], slabs: [], boxes: [], lines: [], discs: [], glows: [], labels: [], picks: [], bbox: [0, 0, 1, 1] }; }
function finish(s: Scene): Scene { const all: Rect[] = s.floors.map((f: FloorQ) => f.r); s.bbox = all.length ? bbox(all) : [0, 0, 1, 1]; return s; }
function addRooms(s: Scene, rooms: Room[], all: Room[], o: AddOpts) {
  const H = o.walls === "full" ? 2.6 : o.walls === "low" ? 1.0 : 0;
  const at = o.style === "atual";
  const rd = o.style === "redesign" ? o.redesign : undefined;
  const yF = at ? 0.03 : 0;
  const wallC = at ? AMB : o.style === "novo" ? (o.dark ? "#4A6462" : "#E3EEEC") : (o.dark ? "#5E5B57" : "#F5F2EC");
  const slabC = o.dark ? "#2B2927" : "#CEC6BA";
  if (rd) { s.glows.push(...rd.glows); }
  for (const room of rooms) {
    let base = rd ? rd.floorBase(room) : o.style === "type" ? TYPE_COL[room.type][o.dark ? 1 : 0] : o.style === "novo" ? (o.dark ? "#2E605C" : "#A4D4CE") : AMB;
    if (o.sel === room.id) base = mix(base, SEL, 0.45);
    const rects = room.rects.map(o.xf);
    for (const r of rects) {
      if (!at) s.slabs.push({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], y0: -0.15, y1: 0, c: slabC, a: 1, edge: false });
      s.floors.push({ r, y: yF, c: base, a: at ? 0.32 : 1, stroke: o.sel === room.id ? SEL : (o.dark ? "rgba(0,0,0,0.45)" : "rgba(80,70,60,0.28)"), sw: o.sel === room.id ? 2.2 : 0.8, layer: at ? 2 : 0 });
    }
    if (rd) for (const ln of rd.floorLines(room)) s.lines.push({ a: ln.a, b: ln.b, c: ln.c, w: 1, dash: [] });
    if (H > 0) for (const w of wallRects(room, all)) {
      const r = o.xf(w); const ext = room.type === "ext";
      const paint = rd && !ext ? rd.wallColor(room.id) : wallC;
      s.boxes.push({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], y0: yF, y1: yF + (ext ? Math.min(1.0, H) : H), c: ext ? (at ? AMB : C.glass) : paint, a: at ? 0.26 : ext ? 0.55 : 1, edge: !at });
    }
    const furnList = rd ? rd.furniture(room) : { boxes: room.furn, discs: [] as Disc[] };
    if (o.furn) {
      for (const f of furnList.boxes) {
        const r = o.xf([f.x, f.z, f.x + f.w, f.z + f.d]);
        const col = at ? AMB : o.dark ? mix(f.c, "#000000", 0.22) : f.c;
        if (f.decal) s.floors.push({ r, y: yF + 0.004, c: col, a: at ? 0.25 : 0.85, stroke: "rgba(0,0,0,0)", sw: 0, layer: at ? 2.5 : 0.5 });
        else s.boxes.push({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], y0: f.y0 + yF, y1: f.y0 + f.h + yF, c: col, a: at ? 0.55 : (f.a ?? 1), edge: !at });
      }
      for (const d of furnList.discs) s.discs.push({ ...d, cx: d.cx, cz: d.cz, y: d.y + yF });
    }
    if (rd && o.artOn) for (const f of rd.frames(room)) {
      const r = o.xf([f.x, f.z, f.x + f.w, f.z + f.d]);
      s.boxes.push({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], y0: f.y0 + yF, y1: f.y0 + f.h + yF, c: f.c, a: f.a ?? 1, edge: false });
    }
    if (at) for (const sg of edgeSegs(room, [room], false)) {
      const q = xfSeg(sg, o.xf);
      s.lines.push({ a: [q[0], 0.06, q[1]], b: [q[2], 0.06, q[3]], c: AMB_LINE, w: 2.4, dash: [8, 5] });
      if (H > 0 && room.type !== "ext") s.lines.push({ a: [q[0], H + 0.03, q[1]], b: [q[2], H + 0.03, q[3]], c: AMB_LINE, w: 1.4, dash: [4, 4] });
    }
    if (o.style === "novo") for (const sg of edgeSegs(room, [room], false)) {
      const q = xfSeg(sg, o.xf);
      s.lines.push({ a: [q[0], 0.02, q[1]], b: [q[2], 0.02, q[3]], c: TEAL, w: 1.6, dash: [] });
    }
    s.picks.push({ key: room.id, rects, y: yF });
    if (o.labels) { const b = biggest(rects); s.labels.push({ x: (b[0] + b[2]) / 2, z: (b[1] + b[3]) / 2 + (at ? 0.35 : 0), t1: o.prefix + room.name, t2: f1(room.area) + " m²", pri: room.area, sw: at ? AMB : o.style === "novo" ? TEAL : undefined }); }
  }
}

// ---------------- Redesenhar: canvas-engine glue (shared state lives in src/redesign/*)
type Palette = { fabric: string; fabricD: string; wood: string; woodL: string; metal: string; accent: string };
function resolvePalette(d: DesignState): Palette {
  if (d.preset === "original") return { fabric: C.fabric, fabricD: C.fabricD, wood: C.wood, woodL: C.woodL, metal: C.dark, accent: C.rug };
  const p = STYLE_PRESETS[d.preset];
  return { fabric: p.fabric, fabricD: p.fabricDark, wood: p.wood, woodL: p.woodLight, metal: p.metal, accent: p.accent };
}
function orientPoint(x: number, z: number, W: number, L: number, side: Side, u: number, v: number): [number, number] {
  const vert = side === "N" || side === "S"; const fw = vert ? W : L;
  if (side === "N") return [x + u, z + v];
  if (side === "S") return [x + W - u, z + L - v];
  if (side === "W") return [x + v, z + W - u];
  return [x + fw - v, z + u];
}
function sofaVariant(x: number, z: number, side: Side, variant: SofaVariant, fabric: string, fabricD: string): F[] {
  if (variant === "reto") {
    const parts: Part[] = [[0, 0, 2.6, 0.95, 0.42, 0, fabric], [0, 0, 2.6, 0.2, 0.5, 0.42, fabricD], [0, 0, 0.18, 0.95, 0.46, 0, fabricD], [2.42, 0, 0.18, 0.95, 0.46, 0, fabricD]];
    return orient(x, z, 2.6, 0.95, side, parts).map((f) => ({ ...f, kind: "sofa" as FurnKind }));
  }
  const parts: Part[] = [[0, 0, 1.8, 0.92, 0.4, 0, fabric], [0, 0, 1.8, 0.22, 0.5, 0.4, fabricD], [0, 0, 0.22, 0.92, 0.44, 0, fabricD], [1.58, 0, 0.22, 0.92, 0.44, 0, fabricD]];
  return orient(x, z, 1.8, 0.92, side, parts).map((f) => ({ ...f, kind: "sofa" as FurnKind }));
}
function tableVariant(slot: { x: number; z: number; vert: boolean; len: number; wid: number }, variant: TableVariant, wood: string, metal: string): { boxes: F[]; discs: Disc[] } {
  const { x, z, vert, len, wid } = slot;
  const tw = vert ? wid : len, td = vert ? len : wid;
  if (variant === "redondo") {
    const r = Math.min(tw, td) / 2, cx = x + tw / 2, cz = z + td / 2;
    const legW = Math.max(0.12, r * 0.4);
    const boxes: F[] = [{ ...bx(cx - legW / 2, cz - legW / 2, legW, legW, 0.68, metal), kind: "table" as FurnKind }];
    return { boxes, discs: [{ cx, cz, y: 0.7, r, c: wood, a: 1, edge: true }] };
  }
  const boxes: F[] = [{ ...bx(x, z, tw, td, 0.025, wood, 0.72), kind: "table" as FurnKind }];
  const legs: [number, number][] = [[0.03, 0.03], [tw - 0.07, 0.03], [0.03, td - 0.07], [tw - 0.07, td - 0.07]];
  for (const lg of legs) boxes.push({ ...bx(x + lg[0], z + lg[1], 0.04, 0.04, 0.72, metal), kind: "table" as FurnKind });
  return { boxes, discs: [] };
}
function bedVariant(x: number, z: number, W: number, side: Side, variant: BedVariant, wood: string, woodL: string, linen: string, duvet: string): F[] {
  const L = 2.0;
  let parts: Part[];
  if (variant === "baixa") {
    parts = [[0, 0, W, L, 0.2, 0, wood], [0.03, 0.05, W - 0.06, L - 0.08, 0.16, 0.2, linen], [0.03, 0.72, W - 0.06, L - 0.78, 0.05, 0.36, duvet]];
  } else {
    parts = [
      [0, 0, W, L, 0.14, 0.12, wood], [0.03, 0.05, W - 0.06, L - 0.08, 0.2, 0.26, linen], [0, 0, W, 0.06, 0.58, 0.12, woodL],
      [0.03, 0.72, W - 0.06, L - 0.78, 0.05, 0.48, duvet],
      [0.02, 0.02, 0.07, 0.07, 0.12, 0, woodL], [W - 0.09, 0.02, 0.07, 0.07, 0.12, 0, woodL], [0.02, L - 0.09, 0.07, 0.07, 0.12, 0, woodL], [W - 0.09, L - 0.09, 0.07, 0.07, 0.12, 0, woodL]
    ];
  }
  return orient(x, z, W, L, side, parts).map((f) => ({ ...f, kind: "bed" as FurnKind }));
}
const SUBST_KEYS: [string, keyof Palette][] = [[C.fabric, "fabric"], [C.fabricD, "fabricD"], [C.wood, "wood"], [C.woodL, "woodL"], [C.dark, "metal"], [C.rug, "accent"], [C.rug2, "accent"], [C.robe, "woodL"]];
function substColor(c: string, pal: Palette): string {
  for (const [from, key] of SUBST_KEYS) if (c === from) return pal[key];
  if (c === C.linen) return mix(pal.woodL, "#FFFFFF", 0.72);
  if (c === C.duvet) return mix(pal.accent, "#FFFFFF", 0.55);
  return c;
}
function frameBoxes(p: { roomId: string; cx: number; cz: number; side: Side; width: number; height: number }, bgC: string, accentC: string): F[] {
  const inset = 0.045, t = 0.03;
  const y0 = Math.max(0.55, 1.55 - p.height / 2);
  const border = "#2B2420";
  if (p.side === "N" || p.side === "S") {
    const z0 = p.side === "N" ? p.cz + inset : p.cz - inset - t;
    return [
      bx(p.cx - p.width / 2 - 0.03, z0, p.width + 0.06, t, p.height + 0.06, border, y0 - 0.03),
      bx(p.cx - p.width / 2, z0 + (p.side === "N" ? 0.004 : -0.004), p.width, t * 0.4, p.height, bgC, y0),
      bx(p.cx - p.width / 2 + p.width * 0.12, z0 + (p.side === "N" ? 0.006 : -0.006), p.width * 0.76, t * 0.3, p.height * 0.76, accentC, y0 + p.height * 0.12)
    ];
  }
  const x0 = p.side === "W" ? p.cx + inset : p.cx - inset - t;
  return [
    bx(x0, p.cz - p.width / 2 - 0.03, t, p.width + 0.06, p.height + 0.06, border, y0 - 0.03),
    bx(x0 + (p.side === "W" ? 0.004 : -0.004), p.cz - p.width / 2, t * 0.4, p.width, p.height, bgC, y0),
    bx(x0 + (p.side === "W" ? 0.006 : -0.006), p.cz - p.width / 2 + p.width * 0.12, t * 0.3, p.width * 0.76, p.height * 0.76, accentC, y0 + p.height * 0.12)
  ];
}
const TIME_OVERLAY: Record<DesignState["time"], { bg: string | null; overlay: { c: string; a: number } | null; lamp: boolean }> = {
  dia: { bg: null, overlay: null, lamp: false },
  entardecer: { bg: "#E8905A", overlay: { c: "#E8905A", a: 0.1 }, lamp: true },
  noite: { bg: "#141A2C", overlay: { c: "#0C1020", a: 0.4 }, lamp: true }
};

export function buildRedesignBundle(rooms: Room[], design: DesignState, dark: boolean, customArt?: { bg: string; accent: string } | null): RedesignBundle {
  const pal = resolvePalette(design);
  const art = customArt ?? ART_SETS[design.art];
  const legacyWall = dark ? "#5E5B57" : "#F5F2EC";
  const wallColor = (roomId: string) => design.wallRooms[roomId] || design.wall || legacyWall;
  const floorBase = (room: Room) => {
    if (room.type === "ext") return TYPE_COL.ext[dark ? 1 : 0];
    if (!design.floor) return TYPE_COL[room.type][dark ? 1 : 0];
    return FLOOR_COLORS[design.floor];
  };
  const floorLines = (room: Room): { a: [number, number, number]; b: [number, number, number]; c: string }[] => {
    if (!design.floor || room.type === "ext") return [];
    const out: { a: [number, number, number]; b: [number, number, number]; c: string }[] = [];
    const base = FLOOR_COLORS[design.floor];
    if (design.floor === "ladrilho") {
      const lineC = mix(base, "#000000", 0.22);
      for (const r of room.rects) {
        for (let x = Math.ceil(r[0] / 0.5) * 0.5; x < r[2]; x += 0.5) out.push({ a: [x, 0.006, r[1]], b: [x, 0.006, r[3]], c: lineC });
        for (let z = Math.ceil(r[1] / 0.5) * 0.5; z < r[3]; z += 0.5) out.push({ a: [r[0], 0.006, z], b: [r[2], 0.006, z], c: lineC });
      }
    } else if (design.floor === "carvalho" || design.floor === "madeiraclara") {
      const lineC = mix(base, "#000000", 0.16);
      for (const r of room.rects) for (let x = Math.ceil(r[0] / 0.16) * 0.16; x < r[2]; x += 0.16) out.push({ a: [x, 0.006, r[1]], b: [x, 0.006, r[3]], c: lineC });
    }
    return out;
  };
  const furniture = (room: Room): { boxes: F[]; discs: Disc[] } => {
    const sofaSwap = design.sofa !== "modular" && room.swap?.some((s) => s.kind === "sofa");
    const tableSwap = design.table !== "retangular" && room.swap?.some((s) => s.kind === "table");
    const bedSwap = design.bed !== "estofada" && room.swap?.some((s) => s.kind === "bed");
    const boxes: F[] = []; const discs: Disc[] = [];
    for (const f of room.furn) {
      if (f.kind === "sofa" && sofaSwap) continue;
      if (f.kind === "table" && tableSwap) continue;
      if (f.kind === "bed" && bedSwap) continue;
      boxes.push({ ...f, c: substColor(f.c, pal) });
    }
    if (room.swap) for (const slot of room.swap) {
      if (slot.kind === "sofa" && sofaSwap) boxes.push(...sofaVariant(slot.x, slot.z, slot.side, design.sofa, pal.fabric, pal.fabricD));
      if (slot.kind === "table" && tableSwap) { const r = tableVariant(slot, design.table, pal.wood, pal.metal); boxes.push(...r.boxes); discs.push(...r.discs); }
      if (slot.kind === "bed" && bedSwap) boxes.push(...bedVariant(slot.x, slot.z, slot.w, slot.side, design.bed, pal.wood, pal.woodL, substColor(C.linen, pal), substColor(C.duvet, pal)));
    }
    return { boxes, discs };
  };
  const framesByRoom = new Map<string, F[]>();
  if (design.artOn) {
    const candidates: WallCandidate[] = [];
    for (const room of rooms) {
      if (room.type !== "sala" && room.type !== "quarto") continue;
      for (const seg of edgeSegs(room, rooms, true)) candidates.push({ roomId: room.id, x0: seg.x0, z0: seg.z0, x1: seg.x1, z1: seg.z1, side: seg.side });
    }
    const placements = pickFramePlacements(candidates, 8);
    placements.forEach((p, i) => {
      const seed = seedFor(p.roomId, i);
      const t = (seed % 97) / 97;
      const accent = mix(art.accent, art.bg, 0.15 + t * 0.1);
      const list = framesByRoom.get(p.roomId) ?? [];
      list.push(...frameBoxes(p, art.bg, accent));
      framesByRoom.set(p.roomId, list);
    });
  }
  const frames = (room: Room) => framesByRoom.get(room.id) ?? [];
  const glows: Glow[] = [];
  const tcfg = TIME_OVERLAY[design.time];
  if (tcfg.lamp) for (const room of rooms) if (room.swap) for (const slot of room.swap) {
    if (slot.kind === "bed") glows.push({ x: slot.x + slot.w / 2, y: 0.95, z: slot.z - 0.25, r: 1.1, c: "#F4B36A" });
    if (slot.kind === "sofa") glows.push({ x: slot.x, y: 0.9, z: slot.z, r: 1.3, c: "#F4B36A" });
  }
  return { wallColor, floorBase, floorLines, furniture, frames, glows, bg: tcfg.bg, overlay: tcfg.overlay };
}

export function redesignActiveStyle(design: DesignState): boolean { return isRedesignActive(design); }

// ---------------- 2D plan
type PlanRoom = { rects: Rect[]; edges: [number, number, number, number][]; furn: Rect[]; name: string; area: number; fill?: string };
type PlanGroup = { rooms: PlanRoom[]; fill: string; fillA: number; stroke: string; dash: boolean; label: string; dim: "tl" | "br"; dy: number; names: boolean };
type PlanData = { groups: PlanGroup[] };
function planRooms(rooms: Room[], xf: XF, furn: boolean, typeFill: boolean, dark: boolean): PlanRoom[] {
  return rooms.map((r: Room): PlanRoom => ({
    rects: r.rects.map(xf), edges: edgeSegs(r, [r], false).map((s: Seg) => xfSeg(s, xf)),
    furn: furn ? r.furn.filter((f: F) => !f.decal && f.h > 0.02).map((f: F) => xf([f.x, f.z, f.x + f.w, f.z + f.d])) : [],
    name: r.name, area: r.area, fill: typeFill ? TYPE_COL[r.type][dark ? 1 : 0] : undefined
  }));
}

// ---------------- engine
type Cam = { az: number; el: number; dist: number; tx: number; tz: number; ortho: boolean };
type Th = { bg: string; grid: string; grid5: string; text: string; text2: string; labelBg: string; labelLine: string; font: string; dark: boolean; edge: string; timeOverlay?: { c: string; a: number } | null };
type V3 = [number, number, number];
const FACES: { n: V3; s: number; k: number }[] = [
  { n: [0, 1, 0], s: 1, k: 0 }, { n: [0, 0, -1], s: 0.72, k: 1 }, { n: [0, 0, 1], s: 0.88, k: 2 }, { n: [-1, 0, 0], s: 0.8, k: 3 }, { n: [1, 0, 0], s: 0.93, k: 4 }
];
function faceVerts(b: Box, k: number): V3[] {
  if (k === 0) return [[b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]];
  if (k === 1) return [[b.x0, b.y0, b.z0], [b.x1, b.y0, b.z0], [b.x1, b.y1, b.z0], [b.x0, b.y1, b.z0]];
  if (k === 2) return [[b.x0, b.y0, b.z1], [b.x1, b.y0, b.z1], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1]];
  if (k === 3) return [[b.x0, b.y0, b.z0], [b.x0, b.y0, b.z1], [b.x0, b.y1, b.z1], [b.x0, b.y1, b.z0]];
  return [[b.x1, b.y0, b.z0], [b.x1, b.y0, b.z1], [b.x1, b.y1, b.z1], [b.x1, b.y1, b.z0]];
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const wrapPi = (a: number) => { let x = a % (Math.PI * 2); if (x > Math.PI) x -= Math.PI * 2; if (x < -Math.PI) x += Math.PI * 2; return x; };

type Engine = { attach: (cv: HTMLCanvasElement, wrap: HTMLDivElement) => void; detach: () => void; set: (scene: Scene | null, plan: PlanData | null, key: string, th: Th, onPick: ((k: string | null) => void) | null) => void; preset: (k: CamKind) => void };

function createEngine(): Engine {
  const E = {
    cv: null as HTMLCanvasElement | null, ctx: null as CanvasRenderingContext2D | null, w: 800, h: 520, dpr: 1,
    cam: { az: 0.55, el: 0.62, dist: 30, tx: 0, tz: 0, ortho: false } as Cam,
    goal: { az: 0.55, el: 0.62, dist: 30, tx: 0, tz: 0, ortho: false } as Cam,
    raf: 0, scene: null as Scene | null, plan: null as PlanData | null, th: null as Th | null, key: "", fitted: false,
    onPick: null as ((k: string | null) => void) | null, pz: 1, px: 0, py: 0, cleanups: [] as (() => void)[]
  };
  const focal = () => E.h * 1.1;
  function request() { if (!E.raf) E.raf = requestAnimationFrame(frame); }
  function frame() {
    E.raf = 0; const c = E.cam, g = E.goal; let moving = false;
    const keys: ("az" | "el" | "dist" | "tx" | "tz")[] = ["az", "el", "dist", "tx", "tz"];
    for (const p of keys) {
      const d = g[p] - c[p]; const eps = p === "dist" ? c.dist * 1e-4 : 1e-4;
      if (Math.abs(d) > eps) { c[p] = c[p] + d * 0.2; moving = true; } else c[p] = g[p];
    }
    c.ortho = g.ortho; draw(); if (moving) request();
  }
  function fitGoal(bb: Rect, immediate: boolean) {
    const g = E.goal; g.tx = (bb[0] + bb[2]) / 2; g.tz = (bb[1] + bb[3]) / 2;
    const rad = Math.hypot(bb[2] - bb[0], bb[3] - bb[1]) / 2 + 0.5;
    const tanHalf = Math.min(E.w, E.h) / 2 / focal();
    g.dist = rad / tanHalf * 1.08;
    if (immediate) Object.assign(E.cam, g);
  }
  function setAz(a: number) { E.goal.az = E.cam.az + wrapPi(a - E.cam.az); }
  function basis() {
    const c = E.cam; const ca = Math.cos(c.az), sa = Math.sin(c.az), ce = Math.cos(c.el), se = Math.sin(c.el);
    const ty = 0.6; const px = c.tx + c.dist * ce * sa, py = ty + c.dist * se, pz = c.tz + c.dist * ce * ca;
    const fx = -ce * sa, fy = -se, fz = -ce * ca, rx = ca, rz = -sa, ux = -sa * se, uy = ce, uz = -ca * se;
    const fo = focal(), cx = E.w / 2, cy = E.h / 2, ko = fo / c.dist; const ortho = c.ortho;
    const P = (x: number, y: number, z: number): V3 => {
      const dx = x - px, dy = y - py, dz = z - pz;
      const vx = dx * rx + dz * rz, vy = dx * ux + dy * uy + dz * uz, vz = dx * fx + dy * fy + dz * fz;
      const k = ortho ? ko : fo / Math.max(vz, 0.01);
      return [cx + vx * k, cy - vy * k, vz];
    };
    return { P, px, py, pz, fx, fy, fz, ortho };
  }
  function draw() {
    const ctx = E.ctx, th = E.th; if (!ctx || !th) return;
    ctx.setTransform(E.dpr, 0, 0, E.dpr, 0, 0);
    ctx.fillStyle = (!E.plan && th.timeOverlay) ? mix(th.bg, th.timeOverlay.c, Math.min(0.55, th.timeOverlay.a * 1.6)) : th.bg;
    ctx.fillRect(0, 0, E.w, E.h);
    if (E.plan) drawPlan(ctx, th, E.plan); else if (E.scene) draw3D(ctx, th, E.scene);
  }
  function poly(ctx: CanvasRenderingContext2D, pts: V3[]) {
    ctx.beginPath(); ctx.moveTo(pts[0]![0], pts[0]![1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
    ctx.closePath();
  }
  function draw3D(ctx: CanvasRenderingContext2D, th: Th, sc: Scene) {
    const B = basis(); const P = B.P; const persp = !B.ortho;
    const okPts = (pts: V3[]) => !persp || pts.every((p: V3) => p[2] > 0.05);
    // ground grid
    const bb = sc.bbox; const gx0 = Math.floor(bb[0]) - 2, gx1 = Math.ceil(bb[2]) + 2, gz0 = Math.floor(bb[1]) - 2, gz1 = Math.ceil(bb[3]) + 2;
    ctx.lineWidth = 1;
    for (let x = gx0; x <= gx1; x++) { const a = P(x, -0.16, gz0), b = P(x, -0.16, gz1); if (persp && (a[2] < 0.05 || b[2] < 0.05)) continue; ctx.strokeStyle = x % 5 === 0 ? th.grid5 : th.grid; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    for (let z = gz0; z <= gz1; z++) { const a = P(gx0, -0.16, z), b = P(gx1, -0.16, z); if (persp && (a[2] < 0.05 || b[2] < 0.05)) continue; ctx.strokeStyle = z % 5 === 0 ? th.grid5 : th.grid; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    const visible = (n: V3, vs: V3[]) => {
      if (!persp) return n[0] * B.fx + n[1] * B.fy + n[2] * B.fz < 0;
      let cx = 0, cy = 0, cz = 0; for (const v of vs) { cx += v[0]; cy += v[1]; cz += v[2]; }
      cx /= 4; cy /= 4; cz /= 4;
      return (cx - B.px) * n[0] + (cy - B.py) * n[1] + (cz - B.pz) * n[2] < 0;
    };
    const drawBoxes = (list: Box[], top: boolean) => {
      const items = list.map((b: Box) => ({ b, d: P((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2)[2] }));
      items.sort((p: { d: number }, q: { d: number }) => q.d - p.d);
      for (const it of items) {
        const b = it.b;
        for (const f of FACES) {
          if (f.k === 0 && !top) continue;
          const vs = faceVerts(b, f.k);
          if (!visible(f.n, vs)) continue;
          const pts = vs.map((v: V3) => P(v[0], v[1], v[2]));
          if (!okPts(pts)) continue;
          poly(ctx, pts); ctx.fillStyle = rgba(b.c, b.a, f.s); ctx.fill();
          if (b.edge) { ctx.strokeStyle = th.edge; ctx.lineWidth = 0.6; ctx.stroke(); }
        }
      }
    };
    drawBoxes(sc.slabs, false);
    const floors = [...sc.floors].sort((p: FloorQ, q: FloorQ) => p.layer - q.layer);
    for (const f of floors) {
      const r = f.r; const pts = [P(r[0], f.y, r[1]), P(r[2], f.y, r[1]), P(r[2], f.y, r[3]), P(r[0], f.y, r[3])];
      if (!okPts(pts)) continue;
      poly(ctx, pts); ctx.fillStyle = rgba(f.c, f.a); ctx.fill();
      if (f.sw > 0) { ctx.strokeStyle = f.stroke; ctx.lineWidth = f.sw; ctx.stroke(); }
    }
    drawBoxes(sc.boxes, true);
    if (sc.discs.length) {
      const N = 18;
      const items = sc.discs.map((d: Disc) => ({ d, dist: P(d.cx, d.y, d.cz)[2] }));
      items.sort((p: { dist: number }, q: { dist: number }) => q.dist - p.dist);
      for (const it of items) {
        const d = it.d;
        const pts: V3[] = [];
        for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; pts.push(P(d.cx + Math.cos(a) * d.r, d.y, d.cz + Math.sin(a) * d.r)); }
        if (!okPts(pts)) continue;
        poly(ctx, pts); ctx.fillStyle = rgba(d.c, d.a, 0.95); ctx.fill();
        if (d.edge) { ctx.strokeStyle = th.edge; ctx.lineWidth = 0.6; ctx.stroke(); }
      }
    }
    for (const l of sc.lines) {
      const a = P(l.a[0], l.a[1], l.a[2]), b = P(l.b[0], l.b[1], l.b[2]);
      if (persp && (a[2] < 0.05 || b[2] < 0.05)) continue;
      ctx.setLineDash(l.dash); ctx.strokeStyle = l.c; ctx.lineWidth = l.w; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    ctx.setLineDash([]);
    if (th.timeOverlay && th.timeOverlay.a > 0) { ctx.fillStyle = rgba(th.timeOverlay.c, th.timeOverlay.a); ctx.fillRect(0, 0, E.w, E.h); }
    for (const g of sc.glows) {
      const c0 = P(g.x, g.y, g.z); if (persp && c0[2] < 0.05) continue;
      const c1 = P(g.x + g.r, g.y, g.z);
      const screenR = Math.max(10, Math.hypot(c1[0] - c0[0], c1[1] - c0[1]));
      const grad = ctx.createRadialGradient(c0[0], c0[1], 0, c0[0], c0[1], screenR);
      grad.addColorStop(0, rgba(g.c, 0.5)); grad.addColorStop(1, rgba(g.c, 0));
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(c0[0], c0[1], screenR, 0, Math.PI * 2); ctx.fill();
    }
    const placed: [number, number, number, number][] = [];
    const labels = [...sc.labels].sort((p: Label, q: Label) => q.pri - p.pri);
    for (const lb of labels) {
      const p = P(lb.x, 0.1, lb.z); if (persp && p[2] < 0.05) continue;
      ctx.font = "600 12px " + th.font; const w1 = ctx.measureText(lb.t1).width;
      ctx.font = "400 11px " + th.font; const w2 = ctx.measureText(lb.t2).width;
      const sw = lb.sw ? 12 : 0; const W = Math.max(w1 + sw, w2) + 16, H = 36;
      const x = p[0] - W / 2, y = p[1] - H / 2;
      if (placed.some((q: [number, number, number, number]) => x < q[2] && x + W > q[0] && y < q[3] && y + H > q[1])) continue;
      placed.push([x - 2, y - 2, x + W + 2, y + H + 2]);
      ctx.globalAlpha = 0.93; ctx.fillStyle = th.labelBg; ctx.beginPath(); ctx.roundRect(x, y, W, H, 8); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = th.labelLine; ctx.lineWidth = 1; ctx.stroke();
      if (lb.sw) { ctx.fillStyle = lb.sw; ctx.fillRect(x + 8, y + 9, 8, 8); }
      ctx.fillStyle = th.text; ctx.font = "600 12px " + th.font; ctx.textBaseline = "middle"; ctx.textAlign = "left";
      ctx.fillText(lb.t1, x + 8 + sw, y + 13);
      ctx.fillStyle = th.text2; ctx.font = "400 11px " + th.font; ctx.fillText(lb.t2, x + 8, y + 27);
    }
  }
  function drawPlan(ctx: CanvasRenderingContext2D, th: Th, pd: PlanData) {
    const w = E.w, h = E.h; const all: Rect[] = [];
    for (const g of pd.groups) for (const r of g.rooms) all.push(...r.rects);
    if (!all.length) return;
    const bb = bbox(all); const m = 70;
    const s0 = Math.min((w - 2 * m) / (bb[2] - bb[0]), (h - 2 * m) / (bb[3] - bb[1])); const s = s0 * E.pz;
    const ox = w / 2 - (bb[0] + bb[2]) / 2 * s + E.px, oy = h / 2 - (bb[1] + bb[3]) / 2 * s + E.py;
    const X = (x: number) => ox + x * s, Y = (z: number) => oy + z * s;
    ctx.lineWidth = 1;
    const gx0 = Math.floor(-ox / s), gx1 = Math.ceil((w - ox) / s), gz0 = Math.floor(-oy / s), gz1 = Math.ceil((h - oy) / s);
    if (gx1 - gx0 < 400) for (let x = gx0; x <= gx1; x++) { ctx.strokeStyle = x % 5 === 0 ? th.grid5 : th.grid; ctx.beginPath(); ctx.moveTo(X(x), 0); ctx.lineTo(X(x), h); ctx.stroke(); }
    if (gz1 - gz0 < 400) for (let z = gz0; z <= gz1; z++) { ctx.strokeStyle = z % 5 === 0 ? th.grid5 : th.grid; ctx.beginPath(); ctx.moveTo(0, Y(z)); ctx.lineTo(w, Y(z)); ctx.stroke(); }
    for (const g of pd.groups) {
      for (const r of g.rooms) {
        ctx.fillStyle = rgba(r.fill ?? g.fill, r.fill ? 1 : g.fillA);
        for (const q of r.rects) ctx.fillRect(X(q[0]), Y(q[1]), (q[2] - q[0]) * s, (q[3] - q[1]) * s);
        for (const q of r.furn) {
          ctx.fillStyle = th.dark ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.7)";
          ctx.fillRect(X(q[0]), Y(q[1]), (q[2] - q[0]) * s, (q[3] - q[1]) * s);
          ctx.strokeStyle = rgba(g.stroke, 0.75); ctx.lineWidth = 1; ctx.strokeRect(X(q[0]), Y(q[1]), (q[2] - q[0]) * s, (q[3] - q[1]) * s);
        }
      }
      ctx.setLineDash(g.dash ? [9, 5] : []); ctx.strokeStyle = g.stroke; ctx.lineWidth = g.dash ? 2.4 : 2;
      for (const r of g.rooms) for (const e of r.edges) { ctx.beginPath(); ctx.moveTo(X(e[0]), Y(e[1])); ctx.lineTo(X(e[2]), Y(e[3])); ctx.stroke(); }
      ctx.setLineDash([]);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const g of pd.groups) if (g.names) for (const r of g.rooms) {
      const b = biggest(r.rects); const cx = X((b[0] + b[2]) / 2), cy = Y((b[1] + b[3]) / 2) + g.dy;
      if ((b[2] - b[0]) * s < 44) continue;
      ctx.fillStyle = th.text; ctx.font = "600 12px " + th.font; ctx.fillText(r.name, cx, cy - 7);
      ctx.fillStyle = th.text2; ctx.font = "400 11px " + th.font; ctx.fillText(f1(r.area) + " m²", cx, cy + 8);
    }
    const dimH = (x0: number, x1: number, y: number, col: string, tick: number) => {
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(X(x0), y); ctx.lineTo(X(x1), y); ctx.stroke();
      for (const xx of [x0, x1]) { ctx.beginPath(); ctx.moveTo(X(xx) - 4, y + 4); ctx.lineTo(X(xx) + 4, y - 4); ctx.stroke(); ctx.beginPath(); ctx.moveTo(X(xx), y - tick); ctx.lineTo(X(xx), y + tick); ctx.stroke(); }
      const t = f2(x1 - x0) + " m"; ctx.font = "600 11px " + th.font; const tw = ctx.measureText(t).width + 10;
      ctx.fillStyle = th.bg; ctx.fillRect((X(x0) + X(x1)) / 2 - tw / 2, y - 8, tw, 16); ctx.fillStyle = col; ctx.fillText(t, (X(x0) + X(x1)) / 2, y);
    };
    const dimV = (z0: number, z1: number, x: number, col: string, tick: number) => {
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, Y(z0)); ctx.lineTo(x, Y(z1)); ctx.stroke();
      for (const zz of [z0, z1]) { ctx.beginPath(); ctx.moveTo(x - 4, Y(zz) + 4); ctx.lineTo(x + 4, Y(zz) - 4); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - tick, Y(zz)); ctx.lineTo(x + tick, Y(zz)); ctx.stroke(); }
      const t = f2(z1 - z0) + " m"; ctx.font = "600 11px " + th.font; const tw = ctx.measureText(t).width + 10;
      ctx.save(); ctx.translate(x, (Y(z0) + Y(z1)) / 2); ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = th.bg; ctx.fillRect(-tw / 2, -8, tw, 16); ctx.fillStyle = col; ctx.fillText(t, 0, 0); ctx.restore();
    };
    for (const g of pd.groups) {
      const rs: Rect[] = []; for (const r of g.rooms) rs.push(...r.rects); const gb = bbox(rs);
      const col = g.stroke;
      if (g.dim === "tl") { dimH(gb[0], gb[2], Y(gb[1]) - 22, col, 5); dimV(gb[1], gb[3], X(gb[0]) - 22, col, 5); }
      else { dimH(gb[0], gb[2], Y(gb[3]) + 22, col, 5); dimV(gb[1], gb[3], X(gb[2]) + 22, col, 5); }
      if (g.label) {
        ctx.font = "600 12px " + th.font; ctx.textAlign = "left"; ctx.fillStyle = th.text;
        const lx = X(gb[0]), ly = g.dim === "tl" ? Y(gb[1]) - 44 : Y(gb[3]) + 44;
        ctx.fillStyle = col; ctx.fillRect(lx, ly - 4, 8, 8); ctx.fillStyle = th.text; ctx.fillText(g.label, lx + 13, ly);
        ctx.textAlign = "center";
      }
    }
    // scale bar + north
    const sx = 16, sy = h - 18; ctx.strokeStyle = th.text2; ctx.fillStyle = th.text2; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 5 * s, sy); ctx.stroke();
    for (let i = 0; i <= 5; i++) { ctx.beginPath(); ctx.moveTo(sx + i * s, sy - (i % 5 === 0 ? 5 : 3)); ctx.lineTo(sx + i * s, sy); ctx.stroke(); }
    ctx.font = "400 11px " + th.font; ctx.textAlign = "left"; ctx.fillText("5 m · grelha 1 × 1 m", sx + 5 * s + 8, sy - 2);
    const nx = w - 24, ny = 26; ctx.beginPath(); ctx.moveTo(nx, ny - 12); ctx.lineTo(nx - 6, ny + 4); ctx.lineTo(nx + 6, ny + 4); ctx.closePath(); ctx.fill();
    ctx.textAlign = "center"; ctx.fillText("N", nx, ny + 15);
  }
  function zoomBy(f: number) {
    if (E.plan) E.pz = clamp(E.pz / f, 0.4, 8);
    else { E.cam.dist = clamp(E.cam.dist * f, 1.5, 160); E.goal.dist = E.cam.dist; }
    request();
  }
  function pan(dx: number, dy: number) {
    const c = E.cam; const k = focal() / c.dist; const sa = Math.sin(c.az), ca = Math.cos(c.az), se = Math.max(Math.sin(c.el), 0.35);
    c.tx -= ca * dx / k; c.tz -= -sa * dx / k;
    c.tx += -sa * dy / k / se; c.tz += -ca * dy / k / se;
  }
  function pick(clientX: number, clientY: number) {
    const cv = E.cv, sc = E.scene; if (!cv || !sc || !E.onPick) return;
    const rc = cv.getBoundingClientRect(); const x = clientX - rc.left, y = clientY - rc.top;
    const P = basis().P; let hit: string | null = null;
    for (const pk of sc.picks) for (const r of pk.rects) {
      const pts = [P(r[0], pk.y, r[1]), P(r[2], pk.y, r[1]), P(r[2], pk.y, r[3]), P(r[0], pk.y, r[3])];
      let inside = false;
      for (let i = 0, j = 3; i < 4; j = i++) {
        const a = pts[i]!, b = pts[j]!;
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      if (inside) hit = pk.key;
    }
    E.onPick(hit);
  }
  return {
    attach(cv: HTMLCanvasElement, wrap: HTMLDivElement) {
      E.cv = cv; E.ctx = cv.getContext("2d");
      const resize = () => {
        const w = Math.max(280, wrap.clientWidth); const h = Math.round(clamp(w * 0.6, 340, 620));
        const first = E.w !== w || E.h !== h; E.w = w; E.h = h; E.dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = Math.round(w * E.dpr); cv.height = Math.round(h * E.dpr); cv.style.width = w + "px"; cv.style.height = h + "px";
        if (first && E.scene && !E.fitted) { fitGoal(E.scene.bbox, true); E.fitted = true; }
        draw();
      };
      resize();
      let ro: ResizeObserver | null = null;
      if (typeof ResizeObserver !== "undefined") { ro = new ResizeObserver(() => resize()); ro.observe(wrap); }
      else { window.addEventListener("resize", resize); }
      const ptrs = new Map<number, { x: number; y: number }>(); let mode: "orbit" | "pan" = "orbit"; let moved = 0; let pinch0 = 0;
      const down = (e: PointerEvent) => {
        cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        mode = e.button === 2 || e.shiftKey ? "pan" : "orbit"; moved = 0;
        if (ptrs.size === 2) { const v = [...ptrs.values()]; pinch0 = Math.hypot(v[0]!.x - v[1]!.x, v[0]!.y - v[1]!.y); }
      };
      const move = (e: PointerEvent) => {
        const p = ptrs.get(e.pointerId); if (!p) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
        if (ptrs.size >= 2) { const v = [...ptrs.values()]; const d = Math.hypot(v[0]!.x - v[1]!.x, v[0]!.y - v[1]!.y); if (pinch0 > 0 && d > 0) zoomBy(pinch0 / d); pinch0 = d; return; }
        if (E.plan) { E.px += dx; E.py += dy; request(); return; }
        if (mode === "orbit") { E.cam.az -= dx * 0.008; E.cam.el = clamp(E.cam.el + dy * 0.006, 0.1, 1.5607); }
        else pan(dx, dy);
        Object.assign(E.goal, E.cam); request();
      };
      const up = (e: PointerEvent) => {
        const single = ptrs.size === 1; ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = 0;
        if (single && moved < 5 && !E.plan) pick(e.clientX, e.clientY);
      };
      const wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(Math.exp(e.deltaY * 0.0012)); };
      const ctxm = (e: MouseEvent) => e.preventDefault();
      cv.addEventListener("pointerdown", down); cv.addEventListener("pointermove", move); cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      cv.addEventListener("wheel", wheel, { passive: false }); cv.addEventListener("contextmenu", ctxm);
      E.cleanups = [() => { cv.removeEventListener("pointerdown", down); cv.removeEventListener("pointermove", move); cv.removeEventListener("pointerup", up); cv.removeEventListener("pointercancel", up); cv.removeEventListener("wheel", wheel); cv.removeEventListener("contextmenu", ctxm); if (ro) ro.disconnect(); else window.removeEventListener("resize", resize); }];
    },
    detach() { for (const c of E.cleanups) c(); E.cleanups = []; if (E.raf) cancelAnimationFrame(E.raf); E.raf = 0; },
    set(scene: Scene | null, plan: PlanData | null, key: string, th: Th, onPick: ((k: string | null) => void) | null) {
      E.scene = scene; E.plan = plan; E.th = th; E.onPick = onPick;
      if (key !== E.key) {
        const firstTime = E.key === ""; E.key = key; E.pz = 1; E.px = 0; E.py = 0;
        if (scene) { fitGoal(scene.bbox, firstTime || !E.fitted); E.fitted = true; }
      }
      request();
    },
    preset(k: CamKind) {
      const g = E.goal;
      if (E.plan) { E.pz = 1; E.px = 0; E.py = 0; request(); return; }
      if (k === "persp") { setAz(0.55); g.el = 0.62; g.ortho = false; }
      else if (k === "iso") { setAz(Math.PI / 4); g.el = 0.6155; g.ortho = true; }
      else if (k === "top") { setAz(0); g.el = 1.5607; g.ortho = true; }
      if (E.scene) fitGoal(E.scene.bbox, false);
      E.cam.ortho = g.ortho; request();
    }
  };
}

function Viewer(props: { scene: Scene | null; plan: PlanData | null; sceneKey: string; cmd: { k: CamKind; n: number }; onPick?: (k: string | null) => void; timeOverlay?: { c: string; a: number } | null }) {
  const theme = useTheme();
  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const eng = useRef<Engine | null>(null);
  if (!eng.current) eng.current = createEngine();
  const dark = theme.kind === "dark";
  const th: Th = {
    bg: theme.bg.subtle, grid: dark ? "rgba(255,255,255,0.05)" : "rgba(70,55,40,0.07)", grid5: dark ? "rgba(255,255,255,0.12)" : "rgba(70,55,40,0.16)",
    text: theme.text.primary, text2: theme.text.secondary, labelBg: theme.bg.elevated, labelLine: theme.border.default, font: theme.font.family, dark,
    edge: dark ? "rgba(0,0,0,0.4)" : "rgba(70,60,50,0.2)", timeOverlay: props.timeOverlay ?? null
  };
  useEffect(() => {
    const e = eng.current; const cv = cvRef.current, wr = wrapRef.current;
    if (e && cv && wr) e.attach(cv, wr);
    return () => { if (e) e.detach(); };
  }, []);
  useEffect(() => { if (eng.current) eng.current.set(props.scene, props.plan, props.sceneKey, th, props.onPick ?? null); });
  const lastCmd = useRef(props.cmd.n);
  useEffect(() => { if (props.cmd.n !== lastCmd.current) { lastCmd.current = props.cmd.n; if (eng.current) eng.current.preset(props.cmd.k); } }, [props.cmd.n, props.cmd.k]);
  return (
    <div ref={wrapRef} style={{ width: "100%", border: "1px solid " + theme.border.default, borderRadius: 16, overflow: "hidden", background: theme.bg.subtle }}>
      <canvas ref={cvRef} style={{ display: "block", touchAction: "none", cursor: "grab" }} />
    </div>
  );
}

function Swatches(props: { items: { c: string; label: string; dash?: boolean }[] }) {
  const theme = useTheme();
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", alignItems: "center", fontSize: theme.font.caption.fontSize, color: theme.text.secondary }}>
      {props.items.map((it: { c: string; label: string; dash?: boolean }) => (
        <span key={it.label} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 12, height: 12, borderRadius: 3, background: it.dash ? "transparent" : it.c, border: it.dash ? "2px dashed " + it.c : "1px solid " + theme.border.default, boxSizing: "border-box" }} />
          {it.label}
        </span>
      ))}
    </div>
  );
}

function Row(props: { children?: any }) {
  return <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>{props.children}</div>;
}

function Hint(props: { text: string }) {
  const theme = useTheme();
  return <div style={{ fontSize: theme.font.caption.fontSize, lineHeight: theme.font.caption.lineHeight, color: theme.text.tertiary }}>{props.text}</div>;
}

const SUM = (rs: Room[]) => rs.reduce((a: number, r: Room) => a + r.area, 0);
const PRESETS: { label: string; a: string; n: string }[] = [
  { label: "Sala vs Sala", a: "a-sala", n: "n-sala" },
  { label: "Cozinha vs Cozinha", a: "a-coz", n: "n-coz" },
  { label: "Quarto Atual vs Suite principal", a: "a-q1", n: "n-sp" },
  { label: "Quarto Atual vs Suite 2", a: "a-q1", n: "n-s2" },
  { label: "Quarto Atual vs Quarto 13,5", a: "a-q1", n: "n-q1" },
  { label: "Quarto Atual vs Quarto 10,3", a: "a-q1", n: "n-q2" },
  { label: "Varanda vs Pátio", a: "a-var", n: "n-pat" },
  { label: "Varanda vs Varanda", a: "a-var", n: "n-var" },
  { label: "Apartamento inteiro", a: "all", n: "all" }
];

function initialTab(): Tab {
  const sp = new URLSearchParams(window.location.search);
  if (sp.get("mode") === "pov") return "pov";
  const t = sp.get("t");
  return t === "atual" || t === "novo" || t === "areas" ? (t as Tab) : "overlay";
}
function initialDesignFor(apt: Apt): DesignState {
  const sp = new URLSearchParams(window.location.search);
  if (sp.get("t") !== apt) return defaultDesign(apt);
  return decodeDesign(sp.get("d"), apt);
}

export default function App() {
  const theme = useTheme();
  const dark = theme.kind === "dark";
  const [tab, setTab] = useState<Tab>(initialTab);
  const [walls, setWalls] = useState<WallMode>("low");
  const [labels, setLabels] = useState(true);
  const [furn, setFurn] = useState<"com" | "sem">("com");
  const [cmd, setCmd] = useState<{ k: CamKind; n: number }>({ k: "persp", n: 0 });
  const [view, setView] = useState<CamKind>("persp");
  const [sel, setSel] = useState<string | null>(null);
  const [pa, setPa] = useState("a-q1");
  const [pn, setPn] = useState("n-sp");
  const [ofurn, setOfurn] = useState<"both" | "novo" | "atual">("both");
  const [align, setAlign] = useState<"corner" | "center">("corner");
  const [rot, setRot] = useState(false);
  const [ovista, setOvista] = useState<"3d" | "2d">("3d");
  const [designAtual, setDesignAtual] = useState<DesignState>(() => initialDesignFor("atual"));
  const [designNovo, setDesignNovo] = useState<DesignState>(() => initialDesignFor("novo"));
  const [customArtAtual, setCustomArtAtual] = useState<{ canvas: HTMLCanvasElement; bg: string; accent: string } | null>(null);
  const [customArtNovo, setCustomArtNovo] = useState<{ canvas: HTMLCanvasElement; bg: string; accent: string } | null>(null);
  const hasF = furn === "com";
  const cam = (k: CamKind) => { if (k !== "center") setView(k); setCmd({ k, n: cmd.n + 1 }); };
  const changeTab = (t: Tab) => {
    setTab(t); setSel(null);
    if (t === "pov") { const sp = new URLSearchParams(window.location.search); sp.delete("t"); sp.delete("d"); history.replaceState(null, "", "?" + sp.toString()); }
  };
  const design = tab === "atual" ? designAtual : designNovo;
  const setDesign = tab === "atual" ? setDesignAtual : setDesignNovo;
  const customArt = tab === "atual" ? customArtAtual : customArtNovo;
  const setCustomArt = tab === "atual" ? setCustomArtAtual : setCustomArtNovo;

  useEffect(() => {
    if (tab === "pov") return;
    const sp = new URLSearchParams(window.location.search);
    sp.delete("mode");
    if (tab === "atual" || tab === "novo") { sp.set("t", tab); sp.set("d", encodeDesign(tab === "atual" ? designAtual : designNovo)); }
    else { sp.delete("t"); sp.delete("d"); }
    const qs = sp.toString();
    history.replaceState(null, "", qs ? "?" + qs : location.pathname);
  }, [tab, designAtual, designNovo]);

  const redesign = useMemo(() => {
    if (tab !== "atual" && tab !== "novo") return undefined;
    if (!isRedesignActive(design)) return undefined;
    const rooms = tab === "atual" ? ATUAL : NOVO;
    return buildRedesignBundle(rooms, design, dark, customArt ? { bg: customArt.bg, accent: customArt.accent } : null);
  }, [tab, design, dark, customArt]);

  const aptScene = useMemo(() => {
    if (tab !== "atual" && tab !== "novo") return null;
    const rooms = tab === "atual" ? ATUAL : NOVO;
    const s = emptyScene();
    addRooms(s, rooms, rooms, { walls, furn: hasF, labels, dark, sel, style: redesign ? "redesign" : "type", xf: ID, prefix: "", redesign, artOn: design.artOn });
    return finish(s);
  }, [tab, walls, hasF, labels, dark, sel, redesign, design.artOn]);

  const ov = useMemo(() => {
    const aRooms = pa === "all" ? ATUAL : ATUAL.filter((r: Room) => r.id === pa);
    const nRooms = pn === "all" ? NOVO : NOVO.filter((r: Room) => r.id === pn);
    const xa = makeXF(aRooms.flatMap((r: Room) => r.rects), rot, align);
    const xn = makeXF(nRooms.flatMap((r: Room) => r.rects), false, align);
    const fN = hasF && ofurn !== "atual", fA = hasF && ofurn !== "novo";
    const s = emptyScene();
    addRooms(s, nRooms, nRooms, { walls, furn: fN, labels, dark, sel: null, style: "novo", xf: xn, prefix: "Novo · " });
    addRooms(s, aRooms, aRooms, { walls, furn: fA, labels, dark, sel: null, style: "atual", xf: xa, prefix: "Atual · " });
    const plan: PlanData = { groups: [
      { rooms: planRooms(nRooms, xn, fN, false, dark), fill: dark ? "#2E605C" : "#A4D4CE", fillA: dark ? 0.9 : 0.85, stroke: TEAL, dash: false, label: "Novo", dim: "tl", dy: -10, names: labels },
      { rooms: planRooms(aRooms, xa, fA, false, dark), fill: AMB, fillA: 0.28, stroke: AMB_LINE, dash: true, label: "Atual", dim: "br", dy: 26, names: labels }
    ] };
    const ba = bbox(aRooms.flatMap((r: Room) => r.rects).map(xa)), bn = bbox(nRooms.flatMap((r: Room) => r.rects).map(xn));
    return { scene: finish(s), plan, aRooms, nRooms, ba, bn };
  }, [pa, pn, rot, align, hasF, ofurn, walls, labels, dark]);

  const sidePlan = useMemo((): PlanData => {
    const nb = bbox(NOVO.flatMap((r: Room) => r.rects));
    const off = nb[3] + 3.2;
    const xa: XF = (r: Rect) => [r[0], r[1] + off, r[2], r[3] + off];
    const st = dark ? "#B8AEA2" : "#6B6259";
    return { groups: [
      { rooms: planRooms(NOVO, ID, false, true, dark), fill: "#000000", fillA: 1, stroke: st, dash: false, label: "Novo · Brito Capelo 1023 · 3L-T4", dim: "tl", dy: 0, names: true },
      { rooms: planRooms(ATUAL, xa, false, true, dark), fill: "#000000", fillA: 1, stroke: st, dash: false, label: "Atual · Av. Menéres · T2", dim: "br", dy: 0, names: true }
    ] };
  }, [dark]);

  const camButtons = (
    <Row>
      <Button label="Perspetiva" variant={view === "persp" ? "primary" : "quiet"} onClick={() => cam("persp")} />
      <Button label="Isométrica" variant={view === "iso" ? "primary" : "quiet"} onClick={() => cam("iso")} />
      <Button label="Planta (Topo)" variant={view === "top" ? "primary" : "quiet"} onClick={() => cam("top")} />
      <Button label="Centrar" variant="quiet" onClick={() => cam("center")} />
    </Row>
  );
  const sceneControls = (
    <Row>
      <Segmented<"com" | "sem"> options={[{ value: "com", label: "Com mobília" }, { value: "sem", label: "Sem mobília" }]} value={furn} onChange={setFurn} />
      <Segmented<WallMode> options={[{ value: "full", label: "Paredes cheias" }, { value: "low", label: "Baixas" }, { value: "off", label: "Sem paredes" }]} value={walls} onChange={setWalls} />
      <Toggle label="Etiquetas" value={labels} onChange={setLabels} />
    </Row>
  );
  const typeLegend = <Swatches items={(Object.keys(TYPE_NAME) as RType[]).map((k: RType) => ({ c: TYPE_COL[k][dark ? 1 : 0], label: TYPE_NAME[k] }))} />;
  const hint = "Arrastar para rodar · roda do rato ou pinça para zoom · botão direito ou Shift + arrastar para deslocar · clicar numa divisão para ver cotas";

  const renderApt = (which: "atual" | "novo") => {
    const rooms = which === "atual" ? ATUAL : NOVO;
    const selRoom = rooms.find((r: Room) => r.id === sel);
    const isA = which === "atual";
    return (
      <Section heading={isA ? "Atual · Av. Menéres, piso 3 (T2)" : "Novo · Brito Capelo 1023, 3L-T4, piso 3 (T4)"}>
        <Text>{isA
          ? "≈87,5 m² (≈80,2 m² interior + ≈7,3 m² de varanda), 2 quartos e 2 casas de banho. Cozinha e varanda a norte, sala a nascente, hall a poente, quartos e casas de banho a sul."
          : "211 m² de área bruta privativa (165 m² interior + 46 m² exterior), 2 suites + 2 quartos, 4 casas de banho, 3 lugares de garagem e 1 arrumo. Quartos a poente com a varanda por baixo; sala e cozinha a nascente, abertas, com o pátio por baixo da sala."}</Text>
        {sceneControls}
        {camButtons}
        <Viewer scene={aptScene} plan={null} sceneKey={which + (redesign ? "-rd" : "")} cmd={cmd} onPick={(k: string | null) => setSel(k)} timeOverlay={redesign?.overlay ?? null} />
        <Hint text={hint} />
        <RedesignPanel
          design={design}
          onChange={setDesign}
          rooms={rooms.map((r: Room) => ({ id: r.id, name: r.name }))}
          onCopyLink={copyCurrentUrl}
          onReset={() => { setDesign(defaultDesign(which)); setCustomArt(null); }}
          onCustomArt={(cv) => setCustomArt(cv ? { canvas: cv, ...sampleCanvasColors(cv) } : null)}
          hasCustomArt={!!customArt}
        />
        <Text>{selRoom ? "Selecionado: " + selRoom.name + " · " + dimsOf(selRoom) + " · " + f1(selRoom.area) + " m²" : "Clique numa divisão no modelo para a destacar e ver as dimensões e a área."}</Text>
        {typeLegend}
        <Grid columns={2}>
          <Table columns={["Divisão", "Área", "Dimensões"]} align={["start", "end", "end"]} rows={rooms.map((r: Room) => [r.id === sel ? r.name + " (selecionada)" : r.name, f1(r.area) + " m²", dimsOf(r)])} />
          <Properties items={isA ? [
            { label: "Total anunciado", value: "≈87,5 m²" }, { label: "Interior", value: "≈80,2 m² (divisões somam 79,1 m²)" }, { label: "Varanda", value: "≈7,3 m²" },
            { label: "Tipologia", value: "T2 · 2 quartos · 2 IS" }, { label: "Lavandaria", value: "Separada, ≈4,0 m²" },
            { label: "Nota", value: "Disposição reconstituída do modelo do Muse; áreas e cotas da planta, posições esquemáticas." }
          ] : [
            { label: "Área privativa total", value: "211 m²" }, { label: "Área bruta interior", value: "165 m² (divisões somam 134,2 m²)" }, { label: "Exterior", value: "46 m² (varanda 14,0 + pátio 27,9 = 41,9 m²)" },
            { label: "Tipologia", value: "T4 · 2 suites + 2 quartos · 4 IS" }, { label: "Garagem e arrumo", value: "3 lugares + 1 arrumo" },
            { label: "Nota", value: "Posições medidas na planta comercial 3L (≈43 px/m); dimensões ≈, áreas oficiais." }
          ]} />
        </Grid>
      </Section>
    );
  };

  const renderOverlay = () => {
    const aA = SUM(ov.aRooms), aN = SUM(ov.nRooms);
    const wa = ov.ba[2] - ov.ba[0], da = ov.ba[3] - ov.ba[1], wn = ov.bn[2] - ov.bn[0], dn = ov.bn[3] - ov.bn[1];
    const whole = pa === "all" && pn === "all";
    const one = ov.aRooms.length === 1 ? ov.aRooms[0] : undefined;
    const dimA = one && one.dims && !rot ? one.dims : "≈" + f2(wa) + " × " + f2(da) + " m";
    const dimN = "≈" + f2(wn) + " × " + f2(dn) + " m";
    const fits = wa <= wn + 0.01 && da <= dn + 0.01, fitsRot = da <= wn + 0.01 && wa <= dn + 0.01;
    const optsA = [{ value: "all", label: "Apartamento inteiro (T2)" }, ...ATUAL.map((r: Room) => ({ value: r.id, label: r.name + " · " + f1(r.area) + " m²" }))];
    const optsN = [{ value: "all", label: "Apartamento inteiro (T4)" }, ...NOVO.map((r: Room) => ({ value: r.id, label: r.name + " · " + f1(r.area) + " m²" }))];
    return (
      <Section heading="Sobrepor divisões">
        <Text>Escolha um par ou quaisquer duas divisões. O Novo fica por baixo, sólido em azul-petróleo; o Atual vai por cima, em âmbar translúcido com contorno tracejado, para se ver logo onde um ultrapassa o outro.</Text>
        <Row>
          {PRESETS.map((p: { label: string; a: string; n: string }) => (
            <Button key={p.label} label={p.label} variant={pa === p.a && pn === p.n ? "primary" : "quiet"} onClick={() => { setPa(p.a); setPn(p.n); }} />
          ))}
        </Row>
        <Grid columns={2}>
          <Select label="Divisão Atual" options={optsA} value={pa} onChange={setPa} />
          <Select label="Divisão Nova" options={optsN} value={pn} onChange={setPn} />
        </Grid>
        <Row>
          <Segmented<"3d" | "2d"> options={[{ value: "3d", label: "3D sobreposto" }, { value: "2d", label: "Planta 2D com cotas" }]} value={ovista} onChange={setOvista} />
          <Segmented<"corner" | "center"> options={[{ value: "corner", label: "Alinhar ao canto" }, { value: "center", label: "Centrado" }]} value={align} onChange={setAlign} />
          <Button label={rot ? "Atual rodado 90° · repor" : "Rodar Atual 90°"} variant={rot ? "primary" : "quiet"} onClick={() => setRot(!rot)} />
        </Row>
        <Row>
          <Segmented<"com" | "sem"> options={[{ value: "com", label: "Com mobília" }, { value: "sem", label: "Sem mobília" }]} value={furn} onChange={setFurn} />
          {hasF ? <Segmented<"both" | "novo" | "atual"> options={[{ value: "both", label: "Mobília de ambos" }, { value: "novo", label: "Só Novo" }, { value: "atual", label: "Só Atual" }]} value={ofurn} onChange={setOfurn} /> : null}
          {ovista === "3d" ? <Segmented<WallMode> options={[{ value: "full", label: "Paredes cheias" }, { value: "low", label: "Baixas" }, { value: "off", label: "Sem paredes" }]} value={walls} onChange={setWalls} /> : null}
          <Toggle label="Etiquetas" value={labels} onChange={setLabels} />
        </Row>
        {ovista === "3d" ? camButtons : <Row><Button label="Centrar" variant="quiet" onClick={() => cam("center")} /></Row>}
        <Viewer scene={ovista === "3d" ? ov.scene : null} plan={ovista === "2d" ? ov.plan : null} sceneKey={"ov-" + pa + "-" + pn + "-" + align + "-" + rot + "-" + ovista} cmd={cmd} />
        <Hint text={ovista === "3d" ? "Arrastar para rodar · roda do rato ou pinça para zoom · botão direito ou Shift + arrastar para deslocar" : "Arrastar para deslocar · roda do rato para zoom · cotas do Novo em cima e à esquerda, do Atual em baixo e à direita"} />
        <Swatches items={[{ c: dark ? "#2E605C" : "#A4D4CE", label: "Novo (Brito Capelo)" }, { c: AMB_LINE, label: "Atual (Av. Menéres)", dash: true }]} />
        <Text>{whole ? "Áreas pela soma das divisões; os totais anunciados são 87,5 m² e 211 m²." : "Áreas oficiais; dimensões da caixa envolvente de cada divisão."}</Text>
        <Metrics metrics={[
          { value: f1(aA) + " m²", label: "Área Atual", detail: dimA },
          { value: f1(aN) + " m²", label: "Área Nova", detail: dimN },
          { value: sgn(aN - aA) + " m²", label: "Diferença", detail: pct(aA, aN) + (aA > 0 ? " · " + (aN / aA).toFixed(2).replace(".", ",") + "×" : "") },
          { value: fits ? "Cabe" : "Não cabe", label: "O Atual dentro do Novo?", detail: fits ? "Nas duas direções" : fitsRot ? "Cabe se rodar o Atual 90°" : "Excede " + f2(Math.max(wa - wn, 0)) + " m × " + f2(Math.max(da - dn, 0)) + " m" }
        ]} />
      </Section>
    );
  };

  const cats = ["Sala", "Cozinha", "Lavandaria", "Quartos", "Casas de banho", "Hall e circulação", "Exterior"];
  const va = [30.0, 9.0, 4.0, 18.5, 7.0, 10.6, 7.3];
  const vn = [29.0, 12.7, 0, 57.0, 14.2, 21.3, 41.9];
  const notes = ["", "", "", "2 → 4", "2 → 4", "", "varanda → varanda + pátio"];
  const renderAreas = () => (
    <Section heading="Comparação de áreas">
      <Text>O Novo tem mais do dobro da área. O ganho está nos quartos (+38,5 m², de 2 para 4), no exterior (a varanda de 7,3 m² passa a varanda + pátio com 41,9 m²) e nas casas de banho (de 2 para 4). A sala fica praticamente igual e a lavandaria separada desaparece.</Text>
      <ColumnSeries labels={cats} series={[{ name: "Atual", values: va }, { name: "Novo", values: vn }]} unit="m²" format={(v: number) => f1(v) + " m²"} />
      <Table columns={["Divisão", "Atual", "Novo", "Diferença", "Dif. %"]} align={["start", "end", "end", "end", "end"]} rows={[
        ...cats.map((c: string, i: number) => [c + (notes[i] ? " (" + notes[i] + ")" : ""), va[i]! > 0 ? f1(va[i]!) + " m²" : "—", vn[i]! > 0 ? f1(vn[i]!) + " m²" : "—", sgn(vn[i]! - va[i]!) + " m²", vn[i]! > 0 && va[i]! > 0 ? pct(va[i]!, vn[i]!) : "—"]),
        ["Interior (soma das divisões)", "79,1 m²", "134,2 m²", "+55,1 m²", "+70%"],
        ["Exterior (soma das divisões)", "7,3 m²", "41,9 m²", "+34,6 m²", "+474%"],
        ["Total anunciado", "≈87,5 m²", "211,0 m²", "+123,5 m²", "+141%"]
      ]} />
      <Callout lead="Nota sobre áreas">As divisões do Novo somam 134,2 m² interiores e 41,9 m² exteriores, abaixo dos 165 m² e 46 m² da área bruta privativa: a área bruta inclui paredes e quotas de zonas estruturais. As áreas do Atual são úteis, calculadas das cotas da planta, por isso a comparação de totais é indicativa.</Callout>
      <Text>Lado a lado, à mesma escala (grelha de 1 m):</Text>
      <Viewer scene={null} plan={sidePlan} sceneKey="side" cmd={cmd} />
      {typeLegend}
    </Section>
  );

  return (
    <Page title="Atual vs Novo: os dois apartamentos em 3D" summary="Av. Menéres (T2, ≈87,5 m²) contra Brito Capelo 1023 3L-T4 (211 m²): modelos 3D com e sem mobília, divisões sobrepostas e áreas lado a lado." width="wide">
      <Section>
        <Segmented<Tab> options={[{ value: "atual", label: "Atual · T2" }, { value: "novo", label: "Novo · 3L-T4" }, { value: "overlay", label: "Sobrepor divisões" }, { value: "areas", label: "Comparação de áreas" }, { value: "pov", label: "🚶 Visitar (POV)" }]} value={tab} onChange={changeTab} />
      </Section>
      {tab === "atual" ? renderApt("atual") : null}
      {tab === "novo" ? renderApt("novo") : null}
      {tab === "overlay" ? renderOverlay() : null}
      {tab === "areas" ? renderAreas() : null}
      {tab === "pov" ? <Suspense fallback={<Section><Text>A carregar o modelo 3D…</Text></Section>}><Walk /></Suspense> : null}
    </Page>
  );
}
