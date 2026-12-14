import type { ArtSetKey, Apt, BedVariant, DesignState, FloorKey, PresetKey, SofaVariant, StyleKey, TableVariant, TimeKey } from "./types";
import { defaultDesign } from "./types";
import { STYLE_PRESETS } from "./presets";

// Compact codes used in the shareable URL (?d=...). Kept short but readable; URLSearchParams
// handles percent-encoding of the punctuation we use, so no base64 layer is needed.
const PRESET_CODE: Record<PresetKey, string> = { original: "orig", escandinavo: "esc", japandi: "jap", midcentury: "mid", industrial: "ind", mediterraneo: "med" };
const CODE_PRESET: Record<string, PresetKey> = Object.fromEntries(Object.entries(PRESET_CODE).map(([k, v]) => [v, k as PresetKey]));
const FLOOR_CODE: Record<FloorKey | "", string> = { "": "", carvalho: "car", madeiraclara: "mcl", microcimento: "mic", ladrilho: "lad" };
const CODE_FLOOR: Record<string, FloorKey | ""> = { "": "", car: "carvalho", mcl: "madeiraclara", mic: "microcimento", lad: "ladrilho" };
const SOFA_CODE: Record<SofaVariant, string> = { modular: "mod", reto: "ret", arredondado: "arr" };
const CODE_SOFA: Record<string, SofaVariant> = { mod: "modular", ret: "reto", arr: "arredondado" };
const TABLE_CODE: Record<TableVariant, string> = { retangular: "ret", redondo: "red", fino: "fin" };
const CODE_TABLE: Record<string, TableVariant> = { ret: "retangular", red: "redondo", fin: "fino" };
const BED_CODE: Record<BedVariant, string> = { estofada: "est", baixa: "bai", pes: "pes" };
const CODE_BED: Record<string, BedVariant> = { est: "estofada", bai: "baixa", pes: "pes" };
const ART_CODE: Record<ArtSetKey, string> = { abstrato: "abs", linhas: "lin", campos: "cam", organico: "org", geometrico: "geo", mono: "mon" };
const CODE_ART: Record<string, ArtSetKey> = { abs: "abstrato", lin: "linhas", cam: "campos", org: "organico", geo: "geometrico", mon: "mono" };
const TIME_CODE: Record<TimeKey, string> = { dia: "dia", entardecer: "ent", noite: "noi" };
const CODE_TIME: Record<string, TimeKey> = { dia: "dia", ent: "entardecer", noi: "noite" };

const HEX_RE = /^[0-9a-fA-F]{6}$/;

export function encodeDesign(d: DesignState): string {
  const wallRooms = Object.entries(d.wallRooms)
    .filter(([, v]) => HEX_RE.test(v.replace("#", "")))
    .map(([id, v]) => id + ":" + v.replace("#", "").toUpperCase())
    .join(",");
  const parts = [
    d.apt === "novo" ? "n" : "a",
    PRESET_CODE[d.preset] ?? "orig",
    d.wall && HEX_RE.test(d.wall.replace("#", "")) ? d.wall.replace("#", "").toUpperCase() : "",
    FLOOR_CODE[d.floor] ?? "",
    SOFA_CODE[d.sofa] ?? "mod",
    TABLE_CODE[d.table] ?? "ret",
    BED_CODE[d.bed] ?? "est",
    ART_CODE[d.art] ?? "abs",
    d.artOn ? "1" : "0",
    TIME_CODE[d.time] ?? "dia",
    wallRooms
  ];
  return parts.join(".");
}

export function decodeDesign(raw: string | null, apt: Apt): DesignState {
  const base = defaultDesign(apt);
  if (!raw) return base;
  const seg = raw.split(".");
  if (seg.length < 10) return base;
  const [aptC, presetC, wallHex, floorC, sofaC, tableC, bedC, artC, artOnC, timeC, wallRoomsC] = seg;
  const out: DesignState = { ...base };
  out.apt = aptC === "n" ? "novo" : "atual";
  out.tab = out.apt;
  if (presetC && CODE_PRESET[presetC]) out.preset = CODE_PRESET[presetC];
  if (wallHex && HEX_RE.test(wallHex)) out.wall = "#" + wallHex.toUpperCase();
  if (floorC !== undefined && CODE_FLOOR[floorC] !== undefined) out.floor = CODE_FLOOR[floorC];
  if (sofaC && CODE_SOFA[sofaC]) out.sofa = CODE_SOFA[sofaC];
  if (tableC && CODE_TABLE[tableC]) out.table = CODE_TABLE[tableC];
  if (bedC && CODE_BED[bedC]) out.bed = CODE_BED[bedC];
  if (artC && CODE_ART[artC]) out.art = CODE_ART[artC];
  out.artOn = artOnC === "1";
  if (timeC && CODE_TIME[timeC]) out.time = CODE_TIME[timeC];
  if (wallRoomsC) {
    const rooms: Record<string, string> = {};
    for (const pair of wallRoomsC.split(",")) {
      const idx = pair.lastIndexOf(":");
      if (idx <= 0) continue;
      const id = pair.slice(0, idx), hex = pair.slice(idx + 1);
      if (HEX_RE.test(hex)) rooms[id] = "#" + hex.toUpperCase();
    }
    out.wallRooms = rooms;
  }
  return out;
}

export function readDesignFromUrl(apt: Apt): DesignState {
  const sp = new URLSearchParams(window.location.search);
  return decodeDesign(sp.get("d"), apt);
}

export function writeDesignToUrl(d: DesignState, extra?: (sp: URLSearchParams) => void) {
  const sp = new URLSearchParams(window.location.search);
  sp.set("d", encodeDesign(d));
  if (extra) extra(sp);
  history.replaceState(null, "", "?" + sp.toString());
}

export async function copyCurrentUrl(): Promise<void> {
  const url = window.location.href;
  try { await navigator.clipboard.writeText(url); return; } catch { /* fall through to legacy copy */ }
  const ta = document.createElement("textarea");
  ta.value = url; ta.style.position = "fixed"; ta.style.opacity = "0";
  document.body.appendChild(ta); ta.select();
  try { document.execCommand("copy"); } catch { /* ignore */ }
  document.body.removeChild(ta);
}

export function applyPreset(d: DesignState, key: PresetKey): DesignState {
  if (key === "original") return { ...defaultDesign(d.apt), apt: d.apt, tab: d.tab };
  const p = STYLE_PRESETS[key as StyleKey];
  return { ...d, preset: key, wall: p.wall, floor: p.floor, sofa: p.sofa, table: p.table, bed: p.bed, art: p.art, artOn: true, wallRooms: {} };
}
