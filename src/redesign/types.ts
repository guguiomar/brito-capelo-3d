// Shared design-state types for the "Redesenhar" mode, consumed by the canvas engine
// (App.tsx) and the three.js POV walk renderer (src/walk/*).

export type Apt = "atual" | "novo";
export type StyleKey = "escandinavo" | "japandi" | "midcentury" | "industrial" | "mediterraneo";
export type PresetKey = StyleKey | "original";
export type FloorKey = "carvalho" | "madeiraclara" | "microcimento" | "ladrilho";
export type TimeKey = "dia" | "entardecer" | "noite";
export type SofaVariant = "modular" | "reto" | "arredondado";
export type TableVariant = "retangular" | "redondo" | "fino";
export type BedVariant = "estofada" | "baixa" | "pes";
export type ArtSetKey = "abstrato" | "linhas" | "campos" | "organico" | "geometrico" | "mono";

// "" (empty string) is a sentinel meaning "use the original look" — this guarantees the
// default state renders pixel-identical to the pre-redesign app in both renderers.
export type WallColor = string;

export type DesignState = {
  apt: Apt;
  tab: "atual" | "novo" | "pov";
  preset: PresetKey;
  wall: WallColor; // "" = original per-apartment neutral wall
  wallRooms: Record<string, WallColor>; // per-room override, keyed by Room.id
  floor: FloorKey | ""; // "" = original per-room category colour, no finish pattern
  sofa: SofaVariant;
  table: TableVariant;
  bed: BedVariant;
  art: ArtSetKey;
  artOn: boolean;
  time: TimeKey;
};

export function defaultDesign(apt: Apt): DesignState {
  return {
    apt,
    tab: apt,
    preset: "original",
    wall: "",
    wallRooms: {},
    floor: "",
    sofa: "modular",
    table: "retangular",
    bed: "estofada",
    art: "abstrato",
    artOn: false,
    time: "dia"
  };
}

export function isRedesignActive(d: DesignState): boolean {
  return d.preset !== "original" || d.wall !== "" || Object.keys(d.wallRooms).length > 0 || d.floor !== "" ||
    d.sofa !== "modular" || d.table !== "retangular" || d.bed !== "estofada" || d.artOn || d.time !== "dia";
}
