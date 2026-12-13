import type { Rect } from "../App";
import { TYPE_COL } from "../App";
import type { ApartmentGeom } from "./geom";

type XForm = { s: number; ox: number; oy: number };

function computeTransform(w: number, h: number, bb: Rect): XForm {
  const pad = 12;
  const s = Math.min((w - pad * 2) / Math.max(0.01, bb[2] - bb[0]), (h - pad * 2) / Math.max(0.01, bb[3] - bb[1]));
  return { s, ox: w / 2 - ((bb[0] + bb[2]) / 2) * s, oy: h / 2 - ((bb[1] + bb[3]) / 2) * s };
}

export function canvasToWorld(w: number, h: number, geom: ApartmentGeom, px: number, py: number): { x: number; z: number } {
  const t = computeTransform(w, h, geom.bbox);
  return { x: (px - t.ox) / t.s, z: (py - t.oy) / t.s };
}

export function drawMinimap(
  ctx: CanvasRenderingContext2D, w: number, h: number, geom: ApartmentGeom,
  px: number, pz: number, yaw: number, dark: boolean, selectedRoomId: string | null
) {
  const t = computeTransform(w, h, geom.bbox);
  const X = (x: number) => t.ox + x * t.s, Y = (z: number) => t.oy + z * t.s;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = dark ? "#1C1A17" : "#EFEAE0";
  ctx.fillRect(0, 0, w, h);
  for (const room of geom.rooms) {
    const [light, deep] = TYPE_COL[room.type];
    ctx.fillStyle = room.id === selectedRoomId ? "#3D7FD9" : dark ? deep : light;
    for (const r of room.rects) ctx.fillRect(X(r[0]), Y(r[1]), (r[2] - r[0]) * t.s, (r[3] - r[1]) * t.s);
  }
  ctx.fillStyle = dark ? "rgba(10,9,8,0.9)" : "rgba(60,50,40,0.85)";
  for (const b of geom.wallBoxes) if (b.collide) ctx.fillRect(X(b.x0), Y(b.z0), Math.max(1, (b.x1 - b.x0) * t.s), Math.max(1, (b.z1 - b.z0) * t.s));
  // player view cone + dot
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const cx = X(px), cy = Y(pz), len = 26, spread = 0.5;
  const ang = Math.atan2(fz, fx);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(ang - spread) * len, cy + Math.sin(ang - spread) * len);
  ctx.lineTo(cx + Math.cos(ang + spread) * len, cy + Math.sin(ang + spread) * len);
  ctx.closePath();
  ctx.fillStyle = "rgba(61,127,217,0.35)";
  ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#3D7FD9"; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = "#FFFFFF"; ctx.stroke();
}
