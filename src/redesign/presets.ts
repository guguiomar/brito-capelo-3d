import type { ArtSetKey, BedVariant, FloorKey, SofaVariant, StyleKey, TableVariant, TimeKey } from "./types";

export type StylePreset = {
  key: StyleKey;
  label: string;
  wall: string;
  floor: FloorKey;
  fabric: string; // sofa / soft seating
  fabricDark: string; // sofa trim / chairs
  wood: string; // table tops, shelving
  woodLight: string; // nightstands, secondary wood
  metal: string; // legs, frames
  accent: string; // rug / cushions / artwork accent
  sofa: SofaVariant;
  table: TableVariant;
  bed: BedVariant;
  art: ArtSetKey;
};

export const STYLE_PRESETS: Record<StyleKey, StylePreset> = {
  escandinavo: {
    key: "escandinavo", label: "Escandinavo",
    wall: "#F3F0E9", floor: "madeiraclara",
    fabric: "#DCD7C9", fabricDark: "#B9C4BC", wood: "#D9C19C", woodLight: "#E8DCC4", metal: "#3A3A3E",
    accent: "#8FA897", sofa: "reto", table: "fino", bed: "baixa", art: "linhas"
  },
  japandi: {
    key: "japandi", label: "Japandi",
    wall: "#E8E1D3", floor: "carvalho",
    fabric: "#C9BFA9", fabricDark: "#8C6A4A", wood: "#7A5A3C", woodLight: "#B99B74", metal: "#2B2A27",
    accent: "#425B54", sofa: "reto", table: "retangular", bed: "baixa", art: "mono"
  },
  midcentury: {
    key: "midcentury", label: "Mid-century",
    wall: "#E4D4B4", floor: "carvalho",
    fabric: "#C6803F", fabricDark: "#3E6E6B", wood: "#7A4F32", woodLight: "#A9774E", metal: "#2B2420",
    accent: "#C1562C", sofa: "modular", table: "redondo", bed: "pes", art: "geometrico"
  },
  industrial: {
    key: "industrial", label: "Industrial suave",
    wall: "#CFCAC2", floor: "microcimento",
    fabric: "#5B5E62", fabricDark: "#3A3C3F", wood: "#4A3B30", woodLight: "#6E5A48", metal: "#232527",
    accent: "#9C6B3E", sofa: "reto", table: "fino", bed: "pes", art: "abstrato"
  },
  mediterraneo: {
    key: "mediterraneo", label: "Mediterrâneo",
    wall: "#F5EFE2", floor: "ladrilho",
    fabric: "#E3E6DD", fabricDark: "#C9A876", wood: "#C9A876", woodLight: "#E4D2AC", metal: "#2F6E8C",
    accent: "#2F6E8C", sofa: "arredondado", table: "redondo", bed: "estofada", art: "organico"
  }
};

export const STYLE_ORDER: StyleKey[] = ["escandinavo", "japandi", "midcentury", "industrial", "mediterraneo"];

// 12 curated wall-paint swatches, pt-PT names.
export const WALL_SWATCHES: { c: string; label: string }[] = [
  { c: "#F7F4EC", label: "Branco quente" },
  { c: "#EDE6D6", label: "Areia" },
  { c: "#E4D4B4", label: "Mostarda clara" },
  { c: "#D9C19C", label: "Caramelo" },
  { c: "#C98A4B", label: "Terracota" },
  { c: "#9C6B3E", label: "Canela" },
  { c: "#8C6A4A", label: "Castanho torrado" },
  { c: "#6F7A6A", label: "Verde-sálvia" },
  { c: "#425B54", label: "Verde-escuro" },
  { c: "#8FA8B8", label: "Azul-cinzento" },
  { c: "#2F6E8C", label: "Azul-Mediterrâneo" },
  { c: "#4A4A4E", label: "Grafite" }
];

export const FLOOR_LABELS: Record<FloorKey, string> = {
  carvalho: "Carvalho",
  madeiraclara: "Madeira clara",
  microcimento: "Microcimento",
  ladrilho: "Ladrilho"
};

export const FLOOR_COLORS: Record<FloorKey, string> = {
  carvalho: "#9A6E42",
  madeiraclara: "#D9BD8E",
  microcimento: "#C7C2B8",
  ladrilho: "#D8DCDA"
};

export const SOFA_LABELS: Record<SofaVariant, string> = {
  modular: "Modular (chaise-longue)",
  reto: "Reto (3 lugares)",
  arredondado: "Compacto arredondado"
};

export const TABLE_LABELS: Record<TableVariant, string> = {
  retangular: "Retangular",
  redondo: "Redondo",
  fino: "Tampo fino"
};

export const BED_LABELS: Record<BedVariant, string> = {
  estofada: "Com cabeceira estofada",
  baixa: "Baixa e minimalista",
  pes: "Com pés à vista"
};

export const ART_LABELS: Record<ArtSetKey, string> = {
  abstrato: "Formas abstratas",
  linhas: "Arte linear",
  campos: "Campos de cor",
  organico: "Traço orgânico",
  geometrico: "Geométrico",
  mono: "Monocromático"
};

export const TIME_LABELS: Record<TimeKey, string> = {
  dia: "Dia",
  entardecer: "Entardecer",
  noite: "Noite"
};
