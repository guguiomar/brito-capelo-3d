import type { ArtSetKey } from "./types";

// Deterministic PRNG (mulberry32) so a given seed always draws the same artwork —
// required for shareable URLs to restore an identical look without encoding pixels.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type ArtDef = {
  label: string;
  bg: string;
  accent: string; // flat colour used as a stand-in in the box-only canvas 3D view
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) => void;
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const ART_SETS: Record<ArtSetKey, ArtDef> = {
  abstrato: {
    label: "Formas abstratas", bg: "#F3EFE6", accent: "#C1562C",
    draw(ctx, w, h, seed) {
      const rnd = rng(seed);
      ctx.fillStyle = "#F3EFE6"; ctx.fillRect(0, 0, w, h);
      const palette = ["#C1562C", "#3E6E6B", "#E4C07A", "#2B2420"];
      for (let i = 0; i < 5; i++) {
        const c = palette[Math.floor(rnd() * palette.length)]!;
        ctx.fillStyle = c; ctx.globalAlpha = 0.85;
        const bw = w * (0.25 + rnd() * 0.35), bh = h * (0.2 + rnd() * 0.35);
        const x = rnd() * (w - bw), y = rnd() * (h - bh);
        if (rnd() > 0.5) { ctx.beginPath(); ctx.ellipse(x + bw / 2, y + bh / 2, bw / 2, bh / 2, 0, 0, Math.PI * 2); ctx.fill(); }
        else rr(ctx, x, y, bw, bh, Math.min(bw, bh) * 0.15), ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  },
  linhas: {
    label: "Arte linear", bg: "#F6F3EC", accent: "#2B2420",
    draw(ctx, w, h, seed) {
      const rnd = rng(seed);
      ctx.fillStyle = "#F6F3EC"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#2B2420"; ctx.lineWidth = Math.max(1.5, w * 0.006); ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (let i = 0; i < 3; i++) {
        const y0 = h * (0.2 + i * 0.28 + rnd() * 0.08);
        ctx.beginPath();
        ctx.moveTo(w * 0.1, y0);
        ctx.bezierCurveTo(w * (0.25 + rnd() * 0.15), y0 - h * 0.14, w * (0.55 + rnd() * 0.1), y0 + h * 0.14, w * 0.9, y0);
        ctx.stroke();
      }
      ctx.beginPath(); ctx.ellipse(w * 0.72, h * 0.3, w * 0.09, h * 0.11, 0.3, 0, Math.PI * 2); ctx.stroke();
    }
  },
  campos: {
    label: "Campos de cor", bg: "#EFE7D8", accent: "#8C6A4A",
    draw(ctx, w, h, seed) {
      const rnd = rng(seed);
      const palette = [["#EADFC9", "#C98A4B", "#8C6A4A"], ["#DCE6E0", "#6E8A80", "#2F4A42"], ["#F0DCC9", "#C1562C", "#3E2A1F"]];
      const bands = palette[Math.floor(rnd() * palette.length)]!;
      let y = 0;
      for (let i = 0; i < bands.length; i++) {
        const bh = h / bands.length + (rnd() - 0.5) * h * 0.08;
        ctx.fillStyle = bands[i]!; ctx.fillRect(0, y, w, bh + 2);
        y += bh;
      }
    }
  },
  organico: {
    label: "Traço orgânico", bg: "#F4EEE1", accent: "#2F6E8C",
    draw(ctx, w, h, seed) {
      const rnd = rng(seed);
      ctx.fillStyle = "#F4EEE1"; ctx.fillRect(0, 0, w, h);
      const palette = ["#2F6E8C", "#C9A876", "#9CB89E", "#C1562C"];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = palette[i % palette.length]!; ctx.globalAlpha = 0.8;
        const cx = w * (0.2 + rnd() * 0.6), cy = h * (0.2 + rnd() * 0.6), r = Math.min(w, h) * (0.12 + rnd() * 0.14);
        ctx.beginPath();
        for (let a = 0; a <= 24; a++) {
          const ang = (a / 24) * Math.PI * 2;
          const rr2 = r * (0.78 + 0.22 * Math.sin(ang * 3 + seed + i));
          const px = cx + Math.cos(ang) * rr2, py = cy + Math.sin(ang) * rr2;
          if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  },
  geometrico: {
    label: "Geométrico", bg: "#EEE3C8", accent: "#C1562C",
    draw(ctx, w, h, seed) {
      const rnd = rng(seed);
      ctx.fillStyle = "#EEE3C8"; ctx.fillRect(0, 0, w, h);
      const palette = ["#C1562C", "#3E6E6B", "#2B2420", "#D9A24A"];
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = palette[i % palette.length]!;
        const kind = Math.floor(rnd() * 3);
        const x = rnd() * w, y = rnd() * h, s = Math.min(w, h) * (0.12 + rnd() * 0.16);
        if (kind === 0) { ctx.beginPath(); ctx.arc(x, y, s / 2, 0, Math.PI * 2); ctx.fill(); }
        else if (kind === 1) { ctx.beginPath(); ctx.moveTo(x, y - s / 2); ctx.lineTo(x + s / 2, y + s / 2); ctx.lineTo(x - s / 2, y + s / 2); ctx.closePath(); ctx.fill(); }
        else ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
    }
  },
  mono: {
    label: "Monocromático", bg: "#EFEAE0", accent: "#2B2420",
    draw(ctx, w, h, seed) {
      const rnd = rng(seed);
      ctx.fillStyle = "#EFEAE0"; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#2B2420"; ctx.fillStyle = "#2B2420";
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.9 - i * 0.22;
        const r = Math.min(w, h) * (0.14 + i * 0.1 + rnd() * 0.04);
        ctx.beginPath(); ctx.arc(w * (0.35 + i * 0.1), h * (0.5 + (rnd() - 0.5) * 0.1), r, 0, Math.PI * 2);
        if (i % 2 === 0) ctx.fill(); else ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
};

/** Cheap dominant-colour + a lighter "mat" tone, used as a flat stand-in for uploaded art
 * in the box-only canvas 3D view (which has no texture support). */
export function sampleCanvasColors(cv: HTMLCanvasElement): { bg: string; accent: string } {
  const small = document.createElement("canvas");
  small.width = 8; small.height = 8;
  const ctx = small.getContext("2d")!;
  ctx.drawImage(cv, 0, 0, 8, 8);
  const data = ctx.getImageData(0, 0, 8, 8).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) { r += data[i]!; g += data[i + 1]!; b += data[i + 2]!; n++; }
  r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
  const hex = (v: number) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0");
  const accent = "#" + hex(r) + hex(g) + hex(b);
  const bg = "#" + hex(Math.min(255, r + (255 - r) * 0.6)) + hex(Math.min(255, g + (255 - g) * 0.6)) + hex(Math.min(255, b + (255 - b) * 0.6));
  return { bg, accent };
}

export function makeArtCanvas(key: ArtSetKey, seed: number, size = 256): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = size; cv.height = size;
  const ctx = cv.getContext("2d")!;
  ART_SETS[key].draw(ctx, size, size, seed);
  return cv;
}
