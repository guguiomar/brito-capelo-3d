import * as THREE from "three";
import type { ApartmentGeom } from "./geom";
import { WALL_H, WALL_T, DOOR_H } from "./geom";
import type { RedesignBundle, Disc, F } from "../App";
import { buildRedesignBundle } from "../App";
import type { DesignState, FloorKey } from "../redesign/types";
import { ART_SETS } from "../redesign/art";

/** Warm 3D floor finishes by room type — distinct from the 2D floor-plan palette in App.tsx (TYPE_COL). */
const FLOOR_COL: Record<string, number> = {
  sala: 0xC9A06C, quarto: 0xCBA474, cozinha: 0xE8E2D4, is: 0xDFE7E6, circ: 0xD6C6A0, ext: 0xCFC7AC
};

export type SceneBundle = {
  scene: THREE.Scene;
  floorsGroup: THREE.Group;
  ceilingsGroup: THREE.Group;
  furnitureGroup: THREE.Group;
  wallsGroup: THREE.Group;
  shadowsEnabled: boolean;
  dispose(): void;
};

function disposeObject(o: THREE.Object3D) {
  o.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => { const mm = m as THREE.MeshStandardMaterial; mm.map?.dispose(); m.dispose(); }); else { const mm = mat as THREE.MeshStandardMaterial; mm?.map?.dispose(); mat?.dispose(); }
  });
}

function hexToInt(hex: string): number { return parseInt(hex.replace("#", ""), 16); }

function buildFloorTexture(finish: FloorKey, baseHex: string): THREE.CanvasTexture {
  const size = 256;
  const cv = document.createElement("canvas"); cv.width = size; cv.height = size;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = baseHex; ctx.fillRect(0, 0, size, size);
  if (finish === "ladrilho") {
    ctx.strokeStyle = "rgba(0,0,0,0.16)"; ctx.lineWidth = 3;
    const n = 4;
    for (let i = 1; i < n; i++) { const p = (i / n) * size; ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke(); }
  } else if (finish === "carvalho" || finish === "madeiraclara") {
    const dark = finish === "carvalho";
    for (let i = 0; i < 8; i++) {
      const y = (i / 8) * size;
      ctx.fillStyle = i % 2 === 0 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.04)";
      ctx.fillRect(0, y, size, size / 8);
      ctx.strokeStyle = dark ? "rgba(40,24,12,0.25)" : "rgba(60,40,20,0.18)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    }
  } else if (finish === "microcimento") {
    const imgData = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < imgData.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 14;
      imgData.data[i] = Math.max(0, Math.min(255, imgData.data[i]! + n));
      imgData.data[i + 1] = Math.max(0, Math.min(255, imgData.data[i + 1]! + n));
      imgData.data[i + 2] = Math.max(0, Math.min(255, imgData.data[i + 2]! + n));
    }
    ctx.putImageData(imgData, 0, 0);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const rep = finish === "carvalho" || finish === "madeiraclara" ? 2 : 5;
  tex.repeat.set(rep, rep);
  return tex;
}

const TIME_LIGHT: Record<DesignState["time"], { bg: number; hemiSky: number; hemiGround: number; hemiI: number; dirC: number; dirI: number; dirPos: [number, number, number]; ambC: number; ambI: number; shadow: boolean }> = {
  dia: { bg: 0xBFE0F5, hemiSky: 0xfff6e4, hemiGround: 0x6b5f4e, hemiI: 1.5, dirC: 0xfff2da, dirI: 1.4, dirPos: [7, 11, 5], ambC: 0xfff8ef, ambI: 0.55, shadow: true },
  entardecer: { bg: 0xF0B98A, hemiSky: 0xffe6c8, hemiGround: 0x6a5a4a, hemiI: 1.25, dirC: 0xffc48a, dirI: 1.0, dirPos: [10, 5, 2], ambC: 0xffeedd, ambI: 0.5, shadow: true },
  noite: { bg: 0x141A2C, hemiSky: 0x3a4a66, hemiGround: 0x14121a, hemiI: 0.4, dirC: 0x6677aa, dirI: 0.18, dirPos: [-6, 9, -4], ambC: 0x222840, ambI: 0.28, shadow: false }
};

function addFurnBox(group: THREE.Group, f: F, shadow: boolean) {
  const a = f.a ?? 1;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(f.w, f.h, f.d), new THREE.MeshStandardMaterial({ color: f.c, roughness: 0.85, transparent: a < 1, opacity: a }));
  mesh.position.set(f.x + f.w / 2, f.y0 + f.h / 2, f.z + f.d / 2);
  mesh.castShadow = shadow; mesh.receiveShadow = shadow;
  group.add(mesh);
}
function addDisc(group: THREE.Group, d: Disc, shadow: boolean) {
  const geo = new THREE.CylinderGeometry(d.r, d.r, 0.04, 24);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: d.c, roughness: 0.75 }));
  mesh.position.set(d.cx, d.y, d.cz);
  mesh.castShadow = shadow; mesh.receiveShadow = shadow;
  group.add(mesh);
}

export type CustomArt = { canvas: HTMLCanvasElement; bg: string; accent: string };

/** Builds the three.js POV scene. `design`, when provided and active, re-skins walls, floors,
 * furniture (via the same renderer-agnostic bundle the canvas 3D view uses) and adds art + lighting. */
export function buildApartmentScene(geom: ApartmentGeom, design?: DesignState | null, customArt?: CustomArt | null, lowEnd?: boolean): SceneBundle {
  const scene = new THREE.Scene();
  const tcfg = TIME_LIGHT[design?.time ?? "dia"];
  scene.background = new THREE.Color(tcfg.bg);
  const shadowsOn = tcfg.shadow && !lowEnd;

  const hemi = new THREE.HemisphereLight(tcfg.hemiSky, tcfg.hemiGround, tcfg.hemiI);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(tcfg.dirC, tcfg.dirI);
  dir.position.set(...tcfg.dirPos);
  dir.castShadow = shadowsOn;
  if (shadowsOn) {
    dir.shadow.mapSize.set(1024, 1024);
    const d = 10;
    dir.shadow.camera.left = -d; dir.shadow.camera.right = d; dir.shadow.camera.top = d; dir.shadow.camera.bottom = -d;
    dir.shadow.camera.far = 30; dir.shadow.bias = -0.0015;
  }
  scene.add(dir);
  scene.add(new THREE.AmbientLight(tcfg.ambC, tcfg.ambI));

  const rd: RedesignBundle | null = design ? buildRedesignBundle(geom.rooms, design, false, customArt ? { bg: customArt.bg, accent: customArt.accent } : null) : null;

  const wallMatCache = new Map<string, THREE.MeshStandardMaterial>();
  const wallMatFor = (hex: string) => {
    let m = wallMatCache.get(hex);
    if (!m) { m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, metalness: 0.02 }); wallMatCache.set(hex, m); }
    return m;
  };
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xD8D0BE, roughness: 0.82 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 0.5 });
  const legacyWallHex = "#EFE9DF";
  const wallsGroup = new THREE.Group(); wallsGroup.name = "walls";
  for (const b of geom.wallBoxes) {
    const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0;
    const isParapet = b.y1 <= 1.01 && b.y0 === 0;
    let mat: THREE.MeshStandardMaterial;
    if (isParapet) mat = parapetMat;
    else if (rd && b.roomId) mat = wallMatFor(rd.wallColor(b.roomId));
    else mat = wallMatFor(legacyWallHex);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2);
    mesh.receiveShadow = shadowsOn; mesh.castShadow = shadowsOn;
    wallsGroup.add(mesh);
  }
  const trim = 0.05, ft = WALL_T + 0.03;
  for (const dw of geom.doorways) {
    const vert = dw.side === "W" || dw.side === "E";
    if (!vert) {
      const left = new THREE.Mesh(new THREE.BoxGeometry(trim, DOOR_H, ft), frameMat.clone());
      left.position.set(dw.lo, DOOR_H / 2, dw.coord);
      const right = new THREE.Mesh(new THREE.BoxGeometry(trim, DOOR_H, ft), frameMat.clone());
      right.position.set(dw.hi, DOOR_H / 2, dw.coord);
      const top = new THREE.Mesh(new THREE.BoxGeometry(dw.hi - dw.lo, trim, ft), frameMat.clone());
      top.position.set((dw.lo + dw.hi) / 2, DOOR_H, dw.coord);
      wallsGroup.add(left, right, top);
    } else {
      const left = new THREE.Mesh(new THREE.BoxGeometry(ft, DOOR_H, trim), frameMat.clone());
      left.position.set(dw.coord, DOOR_H / 2, dw.lo);
      const right = new THREE.Mesh(new THREE.BoxGeometry(ft, DOOR_H, trim), frameMat.clone());
      right.position.set(dw.coord, DOOR_H / 2, dw.hi);
      const top = new THREE.Mesh(new THREE.BoxGeometry(ft, trim, dw.hi - dw.lo), frameMat.clone());
      top.position.set(dw.coord, DOOR_H, (dw.lo + dw.hi) / 2);
      wallsGroup.add(left, right, top);
    }
  }
  scene.add(wallsGroup);

  const floorsGroup = new THREE.Group(), ceilingsGroup = new THREE.Group();
  const floorTexCache = new Map<string, THREE.CanvasTexture>();
  for (const room of geom.rooms) {
    const baseHex = rd ? rd.floorBase(room) : "#" + FLOOR_COL[room.type]!.toString(16).padStart(6, "0");
    let floorMat: THREE.MeshStandardMaterial;
    if (rd && design && design.floor && room.type !== "ext") {
      const key = design.floor + baseHex;
      let tex = floorTexCache.get(key);
      if (!tex) { tex = buildFloorTexture(design.floor, baseHex); floorTexCache.set(key, tex); }
      floorMat = new THREE.MeshStandardMaterial({ map: tex, roughness: design.floor === "microcimento" ? 0.5 : 0.8 });
    } else {
      floorMat = new THREE.MeshStandardMaterial({ color: rd ? hexToInt(baseHex) : (FLOOR_COL[room.type] ?? 0xD6C6A0), roughness: room.type === "is" || room.type === "cozinha" ? 0.45 : 0.85 });
    }
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, roughness: 1 });
    for (const r of room.rects) {
      const w = r[2] - r[0], d = r[3] - r[1];
      const floor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), floorMat);
      floor.position.set((r[0] + r[2]) / 2, -0.03, (r[1] + r[3]) / 2);
      floor.receiveShadow = shadowsOn;
      floorsGroup.add(floor);
      if (room.type !== "ext") {
        const ceil = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), ceilMat);
        ceil.position.set((r[0] + r[2]) / 2, WALL_H + 0.03, (r[1] + r[3]) / 2);
        ceilingsGroup.add(ceil);
      }
    }
  }
  scene.add(floorsGroup);
  scene.add(ceilingsGroup);

  const furnitureGroup = new THREE.Group();
  for (const room of geom.rooms) {
    const list = rd ? rd.furniture(room) : { boxes: room.furn, discs: [] as Disc[] };
    for (const f of list.boxes) {
      if (f.decal) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(f.w, f.d), new THREE.MeshStandardMaterial({ color: f.c, roughness: 1, transparent: true, opacity: 0.85 }));
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(f.x + f.w / 2, 0.005, f.z + f.d / 2);
        furnitureGroup.add(mesh);
      } else addFurnBox(furnitureGroup, f, shadowsOn);
    }
    for (const d of list.discs) addDisc(furnitureGroup, d, shadowsOn);
  }
  // framed art: use the shared placement + frame hardware from the bundle, but texture the
  // picture itself with a real canvas (procedural pattern, or the user's uploaded image).
  const artTextures: THREE.CanvasTexture[] = [];
  if (rd && design?.artOn) {
    for (const room of geom.rooms) {
      const frames = rd.frames(room);
      // frames() emits 3 boxes per artwork: [border, mat/background, picture]; texture only the picture.
      for (let i = 0; i < frames.length; i += 3) {
        const border = frames[i], matBox = frames[i + 1], pic = frames[i + 2];
        if (!border || !matBox || !pic) continue;
        // only hang art where the precise POV geometry really has a tall wall behind it
        const vert = border.d > border.w; // W/E-side frame: thin in x, long in z
        const len = vert ? border.d : border.w;
        let onWall = true;
        for (let k = 0; k <= 4 && onWall; k++) {
          const px = vert ? border.x + border.w / 2 : border.x + (len * k) / 4;
          const pz = vert ? border.z + (len * k) / 4 : border.z + border.d / 2;
          onWall = geom.wallBoxes.some((wb) => wb.y1 >= border.y0 + border.h + 0.05 && px >= wb.x0 - 0.1 && px <= wb.x1 + 0.1 && pz >= wb.z0 - 0.1 && pz <= wb.z1 + 0.1);
        }
        if (!onWall) continue;
        addFurnBox(furnitureGroup, border, shadowsOn);
        const planeW = vert ? matBox.d : matBox.w, planeH = matBox.h;
        let tex: THREE.CanvasTexture;
        if (customArt) tex = new THREE.CanvasTexture(customArt.canvas);
        else {
          const c = document.createElement("canvas"); c.width = 256; c.height = 256;
          const ctx = c.getContext("2d")!;
          ART_SETS[design.art].draw(ctx, 256, 256, (i * 97 + room.id.length * 13 + room.id.charCodeAt(0)) >>> 0);
          tex = new THREE.CanvasTexture(c);
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        artTextures.push(tex);
        const cy = matBox.y0 + matBox.h / 2;
        // one plane on each face of the frame box (the one facing the wall is hidden inside it)
        for (const dirn of [1, -1]) {
          const picMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.FrontSide });
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(planeW, planeH), picMat);
          if (vert) {
            mesh.rotation.y = dirn * Math.PI / 2;
            mesh.position.set(border.x + border.w / 2 + dirn * (border.w / 2 + 0.003), cy, border.z + border.d / 2);
          } else {
            mesh.rotation.y = dirn === 1 ? 0 : Math.PI;
            mesh.position.set(border.x + border.w / 2, cy, border.z + border.d / 2 + dirn * (border.d / 2 + 0.003));
          }
          furnitureGroup.add(mesh);
        }
      }
    }
  }
  scene.add(furnitureGroup);

  if (rd) for (const g of rd.glows) {
    const light = new THREE.PointLight(hexToInt(g.c), design?.time === "noite" ? 1.1 : 0.55, g.r * 3.2, 2);
    light.position.set(g.x, g.y, g.z);
    scene.add(light);
  }

  return {
    scene, floorsGroup, ceilingsGroup, furnitureGroup, wallsGroup, shadowsEnabled: shadowsOn,
    dispose() {
      disposeObject(wallsGroup); disposeObject(floorsGroup); disposeObject(ceilingsGroup); disposeObject(furnitureGroup);
      for (const m of wallMatCache.values()) m.dispose();
      for (const t of floorTexCache.values()) t.dispose();
      for (const t of artTextures) t.dispose();
      parapetMat.dispose(); frameMat.dispose();
    }
  };
}
